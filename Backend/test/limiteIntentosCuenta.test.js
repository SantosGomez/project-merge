const assert = require('node:assert');
const crypto = require('node:crypto');
const { describe, test, before, after, beforeEach, afterEach } = require('node:test');
const { crearLimitadorCuenta } = require('../src/middlewares/limiteCuentaMiddleware');
const { crearApp } = require('../src/app');
const { pool, query } = require('../src/config/db');
const { iniciarServidor, peticion } = require('../soporte-pruebas/http');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');

/**
 * Bloqueo por cuenta (S2): 5 intentos fallidos por correo en 15 minutos → 429,
 * exista o no la cuenta. No requiere cuentas reales.
 */

describe('limitador por cuenta (unidad)', () => {
  test('bloquea al quinto fallo y libera al pasar la ventana', () => {
    let ahora = 1000;
    const limitador = crearLimitadorCuenta({ max: 5, ventanaMs: 900000, ahora: () => ahora });
    for (let i = 0; i < 4; i++) limitador.registrarFallo('A@x.mx');
    assert.strictEqual(limitador.bloqueado('a@x.mx'), false);
    limitador.registrarFallo(' a@X.mx ');
    assert.strictEqual(limitador.bloqueado('a@x.mx'), true, 'mayúsculas y espacios cuentan como el mismo correo');
    assert.strictEqual(limitador.bloqueado('otra@x.mx'), false);
    ahora += 900001;
    assert.strictEqual(limitador.bloqueado('a@x.mx'), false);
  });

  test('un inicio de sesión correcto reinicia el contador', () => {
    const limitador = crearLimitadorCuenta({ max: 5, ventanaMs: 900000 });
    for (let i = 0; i < 4; i++) limitador.registrarFallo('b@x.mx');
    limitador.limpiar('b@x.mx');
    limitador.registrarFallo('b@x.mx');
    assert.strictEqual(limitador.bloqueado('b@x.mx'), false);
  });

  test('ignora valores que no son texto', () => {
    const limitador = crearLimitadorCuenta({ max: 1, ventanaMs: 1000 });
    limitador.registrarFallo(undefined);
    limitador.registrarFallo({ a: 1 });
    assert.strictEqual(limitador.bloqueado(undefined), false);
  });
});

describe('POST /auth/login con bloqueo por cuenta', () => {
  let servidor;
  before(async () => {
    servidor = await iniciarServidor(crearApp());
  });
  after(async () => {
    await servidor.cerrar();
  });

  test('al sexto intento sobre un correo inexistente responde 429 en tres partes', async () => {
    const cuerpo = { correo: 'zz_test_no_existe@prueba.local', password: 'ClaveIncorrecta123' };
    for (let i = 0; i < 5; i++) {
      const r = await peticion(servidor.puerto, 'POST', '/auth/login', cuerpo);
      assert.strictEqual(r.statusCode, 401, `intento ${i + 1}`);
    }
    const bloqueado = await peticion(servidor.puerto, 'POST', '/auth/login', cuerpo);
    assert.strictEqual(bloqueado.statusCode, 429);
    assert.match(bloqueado.body.mensaje, /^Demasiados intentos fallidos sobre .+: .+/);
    assert.ok(!/existe|encontr/i.test(bloqueado.body.mensaje), 'no revela si el correo existe');
  });
});

describe('POST /auth/login: el límite cuenta por cuenta, no por texto escrito (rebanada 76)', () => {
  let servidor;
  const entrar = (identificador, password) =>
    peticion(servidor.puerto, 'POST', '/auth/login', { correo: identificador, password });

  /** Cuenta de prueba con alias propio. */
  async function cuentaConAlias() {
    const cuenta = await crearUsuarioDePrueba('contador');
    const alias = `zz_test_alias_${crypto.randomBytes(3).toString('hex')}`;
    await query('UPDATE usuarios SET alias = ? WHERE id = ?', [alias, cuenta.id]);
    return { ...cuenta, alias };
  }

  before(async () => {
    await prepararBaseDeDatos();
  });
  beforeEach(async () => {
    // Un servidor por prueba: el contador y el límite por IP viven en memoria de cada app.
    servidor = await iniciarServidor(crearApp({ limitarLogin: true, limitarPeticiones: false }));
  });
  afterEach(async () => {
    await servidor.cerrar();
  });
  after(async () => {
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('3 fallos con el correo y 2 con el alias bloquean la cuenta con cualquiera de los dos', async () => {
    const cuenta = await cuentaConAlias();
    for (let i = 0; i < 3; i++) assert.strictEqual((await entrar(cuenta.correo, 'Mala12345678')).statusCode, 401);
    for (let i = 0; i < 2; i++) assert.strictEqual((await entrar(cuenta.alias, 'Mala12345678')).statusCode, 401);
    const porCorreo = await entrar(cuenta.correo, cuenta.password);
    assert.strictEqual(porCorreo.statusCode, 429, 'ni con la contraseña correcta entra bloqueada');
    assert.match(porCorreo.body.mensaje, /^Demasiados intentos fallidos sobre .+: .+/);
    assert.strictEqual((await entrar(cuenta.alias.toUpperCase(), cuenta.password)).statusCode, 429);
  });

  test('dos cuentas distintas no se bloquean entre sí', async () => {
    const a = await cuentaConAlias();
    const b = await cuentaConAlias();
    for (let i = 0; i < 5; i++) await entrar(a.correo, 'Mala12345678');
    assert.strictEqual((await entrar(a.alias, a.password)).statusCode, 429);
    assert.strictEqual((await entrar(b.alias, b.password)).statusCode, 200);
  });

  test('un inicio correcto con el alias limpia lo contado con el correo', async () => {
    const cuenta = await cuentaConAlias();
    for (let i = 0; i < 4; i++) await entrar(cuenta.correo, 'Mala12345678');
    assert.strictEqual((await entrar(cuenta.alias, cuenta.password)).statusCode, 200);
    for (let i = 0; i < 4; i++) assert.strictEqual((await entrar(cuenta.correo, 'Mala12345678')).statusCode, 401);
  });

  test('escribir «cuenta:{id}» no suma fallos a esa cuenta (las llaves de texto no chocan con las de cuenta)', async () => {
    const cuenta = await cuentaConAlias();
    // 5 intentos (el tope por cuenta), por debajo del tope de 10 por IP; mayúsculas y espacios incluidos.
    for (let i = 0; i < 5; i++) await entrar(` CUENTA:${cuenta.id} `, 'Mala12345678');
    assert.strictEqual((await entrar(cuenta.correo, cuenta.password)).statusCode, 200);
  });

  test('el 429 de una cuenta que existe es igual al de un texto que no es de ninguna cuenta', async () => {
    const cuenta = await cuentaConAlias();
    for (let i = 0; i < 5; i++) await entrar(cuenta.alias, 'Mala12345678');
    const existente = await entrar(cuenta.correo, 'Mala12345678');
    const inexistente = await iniciarServidor(crearApp({ limitarLogin: true, limitarPeticiones: false }));
    try {
      for (let i = 0; i < 5; i++) {
        await peticion(inexistente.puerto, 'POST', '/auth/login', { correo: 'zz_test_nadie', password: 'x' });
      }
      const sinCuenta = await peticion(inexistente.puerto, 'POST', '/auth/login', {
        correo: 'zz_test_nadie',
        password: 'x',
      });
      assert.strictEqual(existente.statusCode, 429);
      assert.strictEqual(sinCuenta.statusCode, 429);
      assert.deepStrictEqual(existente.body, sinCuenta.body);
    } finally {
      await inexistente.cerrar();
    }
  });
});
