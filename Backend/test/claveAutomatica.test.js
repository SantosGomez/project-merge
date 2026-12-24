const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, test, before, beforeEach, after } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const { siguienteClave, clavesDeCarpetas } = require('../src/utils/claveCliente');

/**
 * Rebanada 168: la clave de carpeta se asigna sola al dar de alta un cliente (cartera propia y Ajustes).
 * Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

let servidor;
let carpeta;
const carpetaAnterior = process.env.CARPETA_ADJUNTOS;
const cuentas = {};
const tokens = {};
let secuencia = 0;

const nombreNuevo = () => `zz_test_ clave ${Date.now().toString(36)} ${(secuencia += 1)}`;
const alta = (quien, ruta, cuerpo = {}) => peticion(servidor.puerto, 'POST', ruta, { nombre: nombreNuevo(), ...cuerpo }, tokens[quien]);
const esperada = async () => siguienteClave((await query('SELECT clave FROM clientes WHERE clave IS NOT NULL')).map((f) => f.clave));

describe('siguienteClave', () => {
  test('sigue la numeración con cuatro dígitos y no usa huecos anteriores a la 0151', () => {
    assert.strictEqual(siguienteClave(['0001', '0023', '0025', '0151', '0152']), '0153');
    assert.strictEqual(siguienteClave([]), '0151');
  });

  test('se salta las ocupadas, también las escritas sin ceros, y no brinca por una clave alta', () => {
    assert.strictEqual(siguienteClave(['0151', '0152', '153', '154', '0155', '0156', '0200']), '0157');
    assert.strictEqual(siguienteClave(['0151', '0152', '0154']), '0153');
  });

  test('ignora las claves que no son números', () => {
    assert.strictEqual(siguienteClave(['ZT01', 'ACME', '1E3', '0151']), '0152');
  });

  test('sin claves libres avisa en lugar de devolver una de cinco dígitos', () => {
    const todas = Array.from({ length: 9999 }, (_, i) => String(i + 1));
    assert.throws(() => siguienteClave(todas), /claves libres/);
  });
});

describe('alta de clientes sin escribir la clave', () => {
  before(async () => {
    carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'delgrow-claves-'));
    await prepararBaseDeDatos();
    servidor = await iniciarServidor();
    for (const rol of ['administrador', 'contador']) {
      cuentas[rol] = await crearUsuarioDePrueba(rol);
      tokens[rol] = await iniciarSesion(servidor.puerto, cuentas[rol].correo, cuentas[rol].password);
    }
    await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'cartera_clientes', 'edicion')", [
      cuentas.contador.id,
    ]);
  });

  beforeEach(() => {
    process.env.CARPETA_ADJUNTOS = carpeta;
  });

  after(async () => {
    if (carpetaAnterior === undefined) delete process.env.CARPETA_ADJUNTOS;
    else process.env.CARPETA_ADJUNTOS = carpetaAnterior;
    fs.rmSync(carpeta, { recursive: true, force: true });
    await servidor.cerrar();
    await query("DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_%'");
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('en la cartera propia recibe la siguiente clave', async () => {
    const clave = await esperada();
    const r = await alta('contador', '/clientes/propio');
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    assert.strictEqual(r.body.cliente.clave, clave);
    assert.match(clave, /^\d{4}$/);
  });

  test('en la cartera propia una clave escrita no cuenta: la decide el servidor', async () => {
    const clave = await esperada();
    const r = await alta('contador', '/clientes/propio', { clave: 'ZK01' });
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    assert.strictEqual(r.body.cliente.clave, clave);
  });

  test('en Ajustes: vacía se asigna sola; escrita se respeta', async () => {
    for (const cuerpo of [{}, { clave: '' }, { clave: '  ' }]) {
      const clave = await esperada();
      const r = await alta('administrador', '/ajustes/clientes', cuerpo);
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.cliente.clave, clave);
    }
    const escrita = await alta('administrador', '/ajustes/clientes', { clave: 'zk02' });
    assert.strictEqual(escrita.body.cliente.clave, 'ZK02', JSON.stringify(escrita.body));
  });

  test('varias altas a la vez reciben claves distintas', async () => {
    const respuestas = await Promise.all(
      Array.from({ length: 8 }, (_, i) => (i % 2 ? alta('contador', '/clientes/propio') : alta('administrador', '/ajustes/clientes')))
    );
    for (const r of respuestas) assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    assert.strictEqual(new Set(respuestas.map((r) => r.body.cliente.clave)).size, 8);
  });

  test('un nombre repetido se rechaza (409) y no gasta la clave', async () => {
    const nombre = nombreNuevo();
    assert.strictEqual((await alta('contador', '/clientes/propio', { nombre })).statusCode, 201);
    const clave = await esperada();
    assert.strictEqual((await alta('contador', '/clientes/propio', { nombre })).statusCode, 409);
    assert.strictEqual(await esperada(), clave);
  });

  test('no reutiliza una clave que ya tiene carpeta, para no mezclar documentos de dos clientes', async () => {
    const conCarpeta = await esperada();
    fs.mkdirSync(path.join(carpeta, `${conCarpeta} CLIENTE ANTERIOR`));
    fs.writeFileSync(path.join(carpeta, '9998 no es carpeta.txt'), '');
    assert.deepStrictEqual(await clavesDeCarpetas(), [conCarpeta]);
    const r = await alta('contador', '/clientes/propio');
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    assert.strictEqual(Number(r.body.cliente.clave) > Number(conCarpeta), true, r.body.cliente.clave);
  });

  test('si la carpeta compartida no responde, el alta funciona igual', async () => {
    process.env.CARPETA_ADJUNTOS = path.join(carpeta, 'no-existe');
    assert.deepStrictEqual(await clavesDeCarpetas(), []);
    assert.strictEqual((await alta('contador', '/clientes/propio')).statusCode, 201);
  });
});
