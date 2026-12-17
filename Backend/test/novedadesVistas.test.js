const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * Pruebas de integración de GET/PUT /auth/novedades-vistas: la última versión de novedades
 * que la persona ya vio vive en `usuarios.ultima_version_vista` (sin ella el popup se repetiría
 * al cambiar de equipo). Requiere MariaDB en marcha. Solo usa y borra cuentas `zz_test_`.
 */

let servidor;
let contador;
let auxiliar;

async function testCuentaNuevaNoHaVistoNada() {
  const token = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
  const respuesta = await peticion(servidor.puerto, 'GET', '/auth/novedades-vistas', null, token);

  assert.strictEqual(respuesta.statusCode, 200);
  assert.deepStrictEqual(respuesta.body, { version: null });
}

async function testGuardaLaVersionVistaYLaDevuelve() {
  const token = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
  const guardado = await peticion(servidor.puerto, 'PUT', '/auth/novedades-vistas', { version: '2.1.0' }, token);
  assert.strictEqual(guardado.statusCode, 200);
  assert.deepStrictEqual(guardado.body, { version: '2.1.0' });

  const leido = await peticion(servidor.puerto, 'GET', '/auth/novedades-vistas', null, token);
  assert.deepStrictEqual(leido.body, { version: '2.1.0' });

  const filas = await query('SELECT ultima_version_vista FROM usuarios WHERE id = ?', [contador.id]);
  assert.strictEqual(filas[0].ultima_version_vista, '2.1.0');
}

async function testCadaCuentaGuardaLaSuya() {
  const token = await iniciarSesion(servidor.puerto, auxiliar.correo, auxiliar.password);
  const respuesta = await peticion(servidor.puerto, 'GET', '/auth/novedades-vistas', null, token);
  assert.deepStrictEqual(respuesta.body, { version: null }, 'lo que vio el contador no cuenta para el auxiliar');
}

async function testRechazaVersionesInvalidas() {
  const token = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
  const invalidas = [undefined, null, '', '2.1', 'abc', '2.1.0; DROP TABLE usuarios', 210, ['2.1.0'], '1'.repeat(30)];
  for (const version of invalidas) {
    const respuesta = await peticion(servidor.puerto, 'PUT', '/auth/novedades-vistas', { version }, token);
    assert.strictEqual(respuesta.statusCode, 400, `debe rechazar ${JSON.stringify(version)}`);
    assert.match(respuesta.body.mensaje, /sobre versión de novedades/, 'el error sigue el formato de tres partes');
  }
  const leido = await peticion(servidor.puerto, 'GET', '/auth/novedades-vistas', null, token);
  assert.deepStrictEqual(leido.body, { version: '2.1.0' }, 'una versión inválida no pisa la guardada');
}

async function testSinTokenResponde401() {
  assert.strictEqual((await peticion(servidor.puerto, 'GET', '/auth/novedades-vistas')).statusCode, 401);
  assert.strictEqual(
    (await peticion(servidor.puerto, 'PUT', '/auth/novedades-vistas', { version: '2.1.0' })).statusCode,
    401
  );
}

describe('GET/PUT /auth/novedades-vistas', () => {
  before(async () => {
    await prepararBaseDeDatos();
    contador = await crearUsuarioDePrueba('contador');
    auxiliar = await crearUsuarioDePrueba('auxiliar');
    servidor = await iniciarServidor();
  });

  after(async () => {
    await servidor.cerrar();
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('una cuenta nueva no ha visto ninguna versión', testCuentaNuevaNoHaVistoNada);
  test('guarda la versión vista y la devuelve', testGuardaLaVersionVistaYLaDevuelve);
  test('cada cuenta guarda la suya', testCadaCuentaGuardaLaSuya);
  test('rechaza versiones inválidas con 400 y no pisa la guardada', testRechazaVersionesInvalidas);
  test('sin token responde 401', testSinTokenResponde401);
});
