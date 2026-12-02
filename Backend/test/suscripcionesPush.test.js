const assert = require('node:assert');
const { describe, test, before, after, beforeEach } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * Rebanada 44 (Web Push): API de suscripciones push de cada equipo.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`.
 */

let servidor;
let cuentaA;
let cuentaB;
let tokenA;
let tokenB;
let secuencia = 0;

/** Endpoint de prueba con el aspecto de uno de Chrome/FCM; el texto `zz_test_` lo marca como dato de prueba. */
const nuevoEndpoint = () => `https://fcm.googleapis.com/fcm/send/zz_test_${process.pid}_${Date.now()}_${++secuencia}`;
const cuerpoDe = (endpoint) => ({ endpoint, keys: { p256dh: 'zz_test_p256dh', auth: 'zz_test_auth' } });
const filasDe = (endpoint) => query('SELECT * FROM suscripciones_push WHERE endpoint = ?', [endpoint]);

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  cuentaA = await crearUsuarioDePrueba('contador');
  cuentaB = await crearUsuarioDePrueba('contador');
  tokenA = await iniciarSesion(servidor.puerto, cuentaA.correo, cuentaA.password);
  tokenB = await iniciarSesion(servidor.puerto, cuentaB.correo, cuentaB.password);
});

after(async () => {
  await servidor.cerrar();
  try {
    await query("DELETE FROM suscripciones_push WHERE endpoint LIKE '%zz\\_test\\_%'");
  } finally {
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  }
});

describe('GET /push/clave', () => {
  const VARIABLES = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_CONTACTO'];
  const originales = Object.fromEntries(VARIABLES.map((v) => [v, process.env[v]]));
  const restaurar = () => {
    for (const v of VARIABLES) {
      if (originales[v] === undefined) delete process.env[v];
      else process.env[v] = originales[v];
    }
  };
  const configurar = () => {
    process.env.VAPID_PUBLIC_KEY = 'zz_test_clave_publica';
    process.env.VAPID_PRIVATE_KEY = 'zz_test_clave_privada';
    process.env.VAPID_CONTACTO = 'mailto:zz_test@prueba.local';
  };
  beforeEach(restaurar);
  after(restaurar);

  test('entrega la clave pública VAPID a quien tiene sesión', async () => {
    configurar();
    const r = await peticion(servidor.puerto, 'GET', '/push/clave', null, tokenA);
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(r.body, { clave: 'zz_test_clave_publica' });
  });

  test('sin sesión responde 401', async () => {
    configurar();
    const r = await peticion(servidor.puerto, 'GET', '/push/clave');
    assert.strictEqual(r.statusCode, 401);
  });

  test('sin las llaves configuradas responde 503 con el error en tres partes', async () => {
    for (const v of VARIABLES) delete process.env[v];
    const r = await peticion(servidor.puerto, 'GET', '/push/clave', null, tokenA);
    assert.strictEqual(r.statusCode, 503);
    assert.match(r.body.mensaje, / sobre .+: /);
  });
});

describe('POST /push/suscripciones', () => {
  test('guarda la suscripción de la cuenta con sesión', async () => {
    const endpoint = nuevoEndpoint();
    const r = await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(endpoint), tokenA, {
      'User-Agent': 'zz_test_agente',
    });
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    const filas = await filasDe(endpoint);
    assert.strictEqual(filas.length, 1);
    assert.strictEqual(filas[0].usuario_id, cuentaA.id);
    assert.strictEqual(filas[0].p256dh, 'zz_test_p256dh');
    assert.strictEqual(filas[0].auth, 'zz_test_auth');
    assert.strictEqual(filas[0].user_agent, 'zz_test_agente');
  });

  test('es idempotente: repetir el mismo endpoint no crea otra fila y actualiza las claves', async () => {
    const endpoint = nuevoEndpoint();
    await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(endpoint), tokenA);
    const r = await peticion(
      servidor.puerto,
      'POST',
      '/push/suscripciones',
      { endpoint, keys: { p256dh: 'zz_test_otra_p256dh', auth: 'zz_test_otra_auth' } },
      tokenA
    );
    assert.ok([200, 201].includes(r.statusCode), JSON.stringify(r.body));
    const filas = await filasDe(endpoint);
    assert.strictEqual(filas.length, 1);
    assert.strictEqual(filas[0].p256dh, 'zz_test_otra_p256dh');
  });

  test('si el endpoint era de otra cuenta, se reasigna a la actual', async () => {
    const endpoint = nuevoEndpoint();
    await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(endpoint), tokenA);
    await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(endpoint), tokenB);
    const filas = await filasDe(endpoint);
    assert.strictEqual(filas.length, 1);
    assert.strictEqual(filas[0].usuario_id, cuentaB.id);
  });

  test('una cuenta puede tener varios equipos suscritos', async () => {
    const telefono = nuevoEndpoint();
    const computadora = nuevoEndpoint();
    await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(telefono), tokenA);
    await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(computadora), tokenA);
    const filas = await query('SELECT id FROM suscripciones_push WHERE usuario_id = ? AND endpoint IN (?, ?)', [
      cuentaA.id,
      telefono,
      computadora,
    ]);
    assert.strictEqual(filas.length, 2);
  });

  test('sin sesión responde 401 y no guarda nada', async () => {
    const endpoint = nuevoEndpoint();
    const r = await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(endpoint));
    assert.strictEqual(r.statusCode, 401);
    assert.strictEqual((await filasDe(endpoint)).length, 0);
  });

  test('rechaza con 400 y error en tres partes lo que no es una suscripción válida', async () => {
    const malos = [
      {},
      { endpoint: nuevoEndpoint() },
      { endpoint: nuevoEndpoint(), keys: { p256dh: 'x' } },
      { endpoint: nuevoEndpoint(), keys: { auth: 'x' } },
      { endpoint: 12345, keys: { p256dh: 'x', auth: 'y' } },
      { endpoint: 'no-es-una-url', keys: { p256dh: 'x', auth: 'y' } },
      { endpoint: `${nuevoEndpoint()}${'a'.repeat(600)}`, keys: { p256dh: 'x', auth: 'y' } },
      { endpoint: nuevoEndpoint(), keys: { p256dh: 'x'.repeat(300), auth: 'y' } },
    ];
    for (const malo of malos) {
      const r = await peticion(servidor.puerto, 'POST', '/push/suscripciones', malo, tokenA);
      assert.strictEqual(r.statusCode, 400, JSON.stringify(malo).slice(0, 80));
      assert.match(r.body.mensaje, / sobre .+: /);
    }
  });

  test('rechaza endpoints que no son de un servicio push conocido ni usan https (el servidor les enviaría peticiones)', async () => {
    const ajenos = [
      'http://fcm.googleapis.com/fcm/send/zz_test_http',
      'https://127.0.0.1/zz_test_local',
      'https://localhost/zz_test_local',
      'https://fcm.googleapis.com.zz-test-ajeno.example/zz_test',
      'https://servidor-interno.example/zz_test',
    ];
    for (const endpoint of ajenos) {
      const r = await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(endpoint), tokenA);
      assert.strictEqual(r.statusCode, 400, endpoint);
      assert.strictEqual((await filasDe(endpoint)).length, 0);
    }
  });

  test('acepta los servicios push de Chrome, Firefox, Safari y Edge', async () => {
    const buenos = [
      `https://fcm.googleapis.com/fcm/send/zz_test_${Date.now()}_a`,
      `https://updates.push.services.mozilla.com/wpush/v2/zz_test_${Date.now()}_b`,
      `https://web.push.apple.com/zz_test_${Date.now()}_c`,
      `https://wns2-par02p.notify.windows.com/w/?token=zz_test_${Date.now()}_d`,
    ];
    for (const endpoint of buenos) {
      const r = await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(endpoint), tokenA);
      assert.strictEqual(r.statusCode, 201, `${endpoint} → ${JSON.stringify(r.body)}`);
    }
  });
});

describe('DELETE /push/suscripciones', () => {
  test('quita la suscripción del equipo (por endpoint en el cuerpo)', async () => {
    const endpoint = nuevoEndpoint();
    await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(endpoint), tokenA);
    const r = await peticion(servidor.puerto, 'DELETE', '/push/suscripciones', { endpoint }, tokenA);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual((await filasDe(endpoint)).length, 0);
  });

  test('quitar una suscripción que ya no existe también responde 200', async () => {
    const r = await peticion(servidor.puerto, 'DELETE', '/push/suscripciones', { endpoint: nuevoEndpoint() }, tokenA);
    assert.strictEqual(r.statusCode, 200);
  });

  test('una cuenta no puede quitar la suscripción de otra', async () => {
    const endpoint = nuevoEndpoint();
    await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(endpoint), tokenA);
    await peticion(servidor.puerto, 'DELETE', '/push/suscripciones', { endpoint }, tokenB);
    assert.strictEqual((await filasDe(endpoint)).length, 1);
  });

  test('sin sesión responde 401 y sin endpoint responde 400', async () => {
    const sinSesion = await peticion(servidor.puerto, 'DELETE', '/push/suscripciones', { endpoint: nuevoEndpoint() });
    assert.strictEqual(sinSesion.statusCode, 401);
    const sinEndpoint = await peticion(servidor.puerto, 'DELETE', '/push/suscripciones', {}, tokenA);
    assert.strictEqual(sinEndpoint.statusCode, 400);
    assert.match(sinEndpoint.body.mensaje, / sobre .+: /);
  });
});

describe('las suscripciones se borran con su cuenta', () => {
  test('al borrar la cuenta desaparecen sus suscripciones', async () => {
    const cuenta = await crearUsuarioDePrueba('contador');
    const token = await iniciarSesion(servidor.puerto, cuenta.correo, cuenta.password);
    const endpoint = nuevoEndpoint();
    await peticion(servidor.puerto, 'POST', '/push/suscripciones', cuerpoDe(endpoint), token);
    assert.strictEqual((await filasDe(endpoint)).length, 1);
    await query('DELETE FROM sesiones WHERE usuario_id = ?', [cuenta.id]);
    await query('DELETE FROM usuarios WHERE id = ?', [cuenta.id]);
    assert.strictEqual((await filasDe(endpoint)).length, 0);
  });
});
