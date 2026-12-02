const assert = require('node:assert');
const { describe, test, before, after, beforeEach, afterEach } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearCasoDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { query } = require('../src/config/db');
const { enviarPush, configurarPushPrueba } = require('../src/utils/push');
const { generarLlavesVapid } = require('../src/utils/generarLlavesVapid');
const NotificacionModel = require('../src/models/NotificacionModel');
const SuscripcionPushModel = require('../src/models/SuscripcionPushModel');
const bitacora = require('../src/utils/bitacoraSeguridad');

/**
 * Rebanada 44 (Web Push): envío de los avisos a los equipos suscritos.
 * `web-push` se inyecta como falso: nunca se envía nada a un servicio push real.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`.
 */

const VARIABLES = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_CONTACTO'];
let secuencia = 0;
let cuentaA;
let cuentaB;
let respaldo;
let restaurarPush;
let enviados;
let respuesta;

const nuevoEndpoint = () => `https://fcm.googleapis.com/fcm/send/zz_test_${process.pid}_${Date.now()}_${++secuencia}`;
const suscribir = (usuarioId) =>
  SuscripcionPushModel.guardar({
    usuarioId,
    endpoint: nuevoEndpoint(),
    p256dh: 'zz_test_p256dh',
    auth: 'zz_test_auth',
    userAgent: null,
  });
const endpointsDe = async (usuarioId) =>
  (await SuscripcionPushModel.listarDeUsuario(usuarioId)).map((fila) => fila.endpoint);
const esperarHasta = async (condicion, ms = 2000) => {
  const limite = Date.now() + ms;
  while (!condicion() && Date.now() < limite) await new Promise((r) => setTimeout(r, 10));
  assert.ok(condicion(), 'la condición no se cumplió a tiempo');
};

/** `web-push` falso: guarda cada envío y responde según `respuesta` (función o nada = éxito). */
const webpushFalso = {
  async sendNotification(suscripcion, carga, opciones) {
    enviados.push({ suscripcion, carga, opciones });
    if (respuesta) return respuesta(suscripcion);
    return { statusCode: 201 };
  },
};

before(async () => {
  await prepararBaseDeDatos();
  cuentaA = await crearUsuarioDePrueba('contador');
  cuentaB = await crearUsuarioDePrueba('contador');
});

after(async () => {
  try {
    await query("DELETE FROM suscripciones_push WHERE endpoint LIKE '%zz\\_test\\_%'");
  } finally {
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  }
});

beforeEach(() => {
  respaldo = Object.fromEntries(VARIABLES.map((v) => [v, process.env[v]]));
  process.env.VAPID_PUBLIC_KEY = 'zz_test_publica';
  process.env.VAPID_PRIVATE_KEY = 'zz_test_privada';
  process.env.VAPID_CONTACTO = 'mailto:zz_test@prueba.local';
  enviados = [];
  respuesta = null;
  restaurarPush = configurarPushPrueba(webpushFalso);
});

afterEach(async () => {
  restaurarPush();
  for (const v of VARIABLES) {
    if (respaldo[v] === undefined) delete process.env[v];
    else process.env[v] = respaldo[v];
  }
  await query("DELETE FROM suscripciones_push WHERE endpoint LIKE '%zz\\_test\\_%'");
});

describe('enviarPush', () => {
  test('envía el aviso solo a las suscripciones de esa cuenta, con título, cuerpo y url', async () => {
    await suscribir(cuentaA.id);
    await suscribir(cuentaA.id);
    await suscribir(cuentaB.id);
    const resultado = await enviarPush(cuentaA.id, {
      titulo: 'Seguimiento de Proyectos',
      cuerpo: 'Ana cambió el estado del caso «zz_test».',
      url: '/contador/casos?casoId=7',
    });
    assert.strictEqual(resultado.enviados, 2);
    assert.strictEqual(enviados.length, 2);
    const endpoints = enviados.map((e) => e.suscripcion.endpoint).sort();
    assert.deepStrictEqual(endpoints, (await endpointsDe(cuentaA.id)).sort());
    assert.deepStrictEqual(JSON.parse(enviados[0].carga), {
      titulo: 'Seguimiento de Proyectos',
      cuerpo: 'Ana cambió el estado del caso «zz_test».',
      url: '/contador/casos?casoId=7',
    });
    assert.deepStrictEqual(enviados[0].suscripcion.keys, { p256dh: 'zz_test_p256dh', auth: 'zz_test_auth' });
    assert.deepStrictEqual(enviados[0].opciones.vapidDetails, {
      subject: 'mailto:zz_test@prueba.local',
      publicKey: 'zz_test_publica',
      privateKey: 'zz_test_privada',
    });
  });

  test('sin llaves VAPID se omite sin error y sin tocar el servicio push', async () => {
    await suscribir(cuentaA.id);
    for (const faltante of VARIABLES) {
      const guardada = process.env[faltante];
      delete process.env[faltante];
      const resultado = await enviarPush(cuentaA.id, { titulo: 't', cuerpo: 'c', url: '/' });
      process.env[faltante] = guardada;
      assert.strictEqual(resultado.enviados, 0, faltante);
      assert.strictEqual(resultado.motivo, 'sin_vapid', faltante);
    }
    assert.strictEqual(enviados.length, 0);
  });

  test('sin suscripciones no envía nada', async () => {
    const resultado = await enviarPush(cuentaB.id, { titulo: 't', cuerpo: 'c', url: '/' });
    assert.deepStrictEqual(resultado, { enviados: 0, motivo: 'sin_suscripciones' });
  });

  test('en pruebas, sin el falso inyectado, no usa el servicio real', async () => {
    restaurarPush();
    await suscribir(cuentaA.id);
    const resultado = await enviarPush(cuentaA.id, { titulo: 't', cuerpo: 'c', url: '/' });
    assert.strictEqual(resultado.enviados, 0);
    assert.strictEqual(resultado.motivo, 'entorno_pruebas');
    restaurarPush = configurarPushPrueba(webpushFalso);
  });

  test('si el servicio responde 410 o 404, borra esa suscripción y conserva las demás', async () => {
    for (let i = 0; i < 3; i += 1) await suscribir(cuentaA.id);
    const endpoints = await endpointsDe(cuentaA.id);
    assert.strictEqual(endpoints.length, 3);
    const [gone, noEncontrada, valida] = endpoints;
    respuesta = (suscripcion) => {
      if (suscripcion.endpoint === gone) throw Object.assign(new Error('Gone'), { statusCode: 410 });
      if (suscripcion.endpoint === noEncontrada) throw Object.assign(new Error('Not Found'), { statusCode: 404 });
      return { statusCode: 201 };
    };
    const resultado = await enviarPush(cuentaA.id, { titulo: 't', cuerpo: 'c', url: '/' });
    assert.strictEqual(resultado.enviados, 1);
    assert.deepStrictEqual(await endpointsDe(cuentaA.id), [valida]);
  });

  test('otros fallos del servicio no borran la suscripción y quedan en la bitácora sin datos sensibles', async () => {
    await suscribir(cuentaA.id);
    const [endpoint] = await endpointsDe(cuentaA.id);
    respuesta = () => {
      throw Object.assign(new Error(`Fallo al enviar a ${endpoint}`), { statusCode: 500 });
    };
    const lineas = [];
    const restaurarSalida = bitacora.configurarSalida((linea) => lineas.push(linea));
    try {
      const resultado = await enviarPush(cuentaA.id, { titulo: 't', cuerpo: 'c', url: '/' });
      assert.strictEqual(resultado.enviados, 0);
    } finally {
      restaurarSalida();
    }
    assert.deepStrictEqual(await endpointsDe(cuentaA.id), [endpoint]);
    assert.strictEqual(lineas.length, 1);
    assert.strictEqual(JSON.parse(lineas[0]).nivel, 'error');
    assert.ok(!lineas[0].includes('googleapis'), 'la bitácora no debe guardar el endpoint');
  });
});

describe('NotificacionModel.crear dispara el push', () => {
  test('al crear un aviso se envía el mismo texto a los equipos de esa cuenta', async () => {
    await suscribir(cuentaA.id);
    await NotificacionModel.crear({ usuarioId: cuentaA.id, casoId: null, mensaje: 'zz_test_ aviso sin destino' });
    await esperarHasta(() => enviados.length === 1);
    assert.deepStrictEqual(JSON.parse(enviados[0].carga), {
      titulo: 'Seguimiento de Proyectos',
      cuerpo: 'zz_test_ aviso sin destino',
      url: '/',
    });
  });

  test('la url del push es la misma ruta que usa el correo: caso, junta o la que indique quien avisa', async () => {
    const casoId = await crearCasoDePrueba(cuentaA.id, { cliente: 'zz_test push' });
    await suscribir(cuentaA.id);
    await NotificacionModel.crear({ usuarioId: cuentaA.id, casoId, mensaje: 'zz_test_ caso' });
    await NotificacionModel.crear({
      usuarioId: cuentaA.id,
      casoId: null,
      mensaje: 'zz_test_ chat',
      ruta: '/auditorias/5?chat=1',
    });
    await esperarHasta(() => enviados.length === 2);
    const urls = enviados.map((e) => JSON.parse(e.carga).url);
    assert.deepStrictEqual(urls, [`/contador/casos?casoId=${casoId}`, '/auditorias/5?chat=1']);
  });

  test('un aviso para otra cuenta no llega a los equipos de la primera', async () => {
    await suscribir(cuentaA.id);
    await NotificacionModel.crear({ usuarioId: cuentaB.id, casoId: null, mensaje: 'zz_test_ solo para B' });
    await new Promise((r) => setTimeout(r, 100));
    assert.strictEqual(enviados.length, 0);
  });

  test('no espera al servicio push: crear termina aunque el envío no responda nunca', async () => {
    await suscribir(cuentaA.id);
    respuesta = () => new Promise(() => {});
    const inicio = Date.now();
    await NotificacionModel.crear({ usuarioId: cuentaA.id, casoId: null, mensaje: 'zz_test_ lento' });
    assert.ok(Date.now() - inicio < 1000);
    const [fila] = await query("SELECT id FROM notificaciones WHERE mensaje = 'zz_test_ lento'");
    assert.ok(fila, 'el aviso queda guardado');
  });

  test('si el push falla, crear no se rompe y el aviso queda guardado', async () => {
    await suscribir(cuentaA.id);
    respuesta = () => {
      throw Object.assign(new Error('Servicio caído'), { statusCode: 503 });
    };
    const restaurarSalida = bitacora.configurarSalida(() => {});
    try {
      await NotificacionModel.crear({ usuarioId: cuentaA.id, casoId: null, mensaje: 'zz_test_ push falla' });
      await esperarHasta(() => enviados.length === 1);
    } finally {
      restaurarSalida();
    }
    const [fila] = await query("SELECT id FROM notificaciones WHERE mensaje = 'zz_test_ push falla'");
    assert.ok(fila);
  });
});

describe('generarLlavesVapid', () => {
  test('crea un par de llaves VAPID (pública de 65 bytes y privada de 32, en base64 de URL)', () => {
    const { publica, privada } = generarLlavesVapid();
    assert.strictEqual(Buffer.from(publica, 'base64url').length, 65);
    assert.strictEqual(Buffer.from(privada, 'base64url').length, 32);
    assert.match(publica, /^[A-Za-z0-9_-]+$/);
    assert.match(privada, /^[A-Za-z0-9_-]+$/);
  });
});
