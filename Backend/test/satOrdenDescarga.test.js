const assert = require('node:assert');
const { describe, test, before, beforeEach, after, mock } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, crearClienteDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const bitacora = require('../src/utils/bitacoraSeguridad');

/**
 * Orden de descarga del SAT desde un servidor sin motor (rebanada 174): la pide un botón o el registro de una e.firma
 * y la recoge la PC del motor con la clave del programa. Requiere MariaDB. Deja `orden_descarga` como la encontró.
 */

const CLAVE = 'zz_test_clave_sat_para_pruebas_0123456789';
const RFC = 'ZZT174174AA1';
const conClave = { 'X-Api-Key': CLAVE };

let servidor;
let admin;
let contador;
let tokenAdmin;
let tokenContador;
let claveAnterior;
let ordenAnterior;

const filaGuardada = async () => (await query("SELECT valor FROM sat_ajustes WHERE clave = 'orden_descarga'"))[0]?.valor;
const guardada = async () => {
  const valor = await filaGuardada();
  return valor === undefined ? null : JSON.parse(valor);
};
const borrarOrden = () => query("DELETE FROM sat_ajustes WHERE clave = 'orden_descarga'");
const sembrar = async (cambios) => {
  await borrarOrden();
  const orden = {
    id: 'zz_test_orden',
    estado: 'pendiente',
    origen: 'manual',
    usuario_id: admin.id,
    pedida_en: new Date().toISOString(),
    iniciada_en: null,
    terminada_en: null,
    mensaje: '',
    ...cambios,
  };
  await query("INSERT INTO sat_ajustes (clave, valor) VALUES ('orden_descarga', ?)", [JSON.stringify(orden)]);
};
const haceMinutos = (n) => new Date(Date.now() - n * 60000).toISOString();

const pedir = (token = tokenAdmin) => peticion(servidor.puerto, 'POST', '/sat/descarga/orden', {}, token);
const consultar = (token = tokenAdmin) => peticion(servidor.puerto, 'GET', '/sat/descarga/orden', undefined, token);
const recoger = (cabeceras = conClave) => peticion(servidor.puerto, 'GET', '/sat/buzon/orden', undefined, null, cabeceras);
const reportar = (cuerpo, cabeceras = conClave) =>
  peticion(servidor.puerto, 'POST', '/sat/buzon/orden/resultado', cuerpo, null, cabeceras);
const revision = () => ({
  rfc: RFC,
  nombre: 'zz_test cliente orden',
  fecha_revision: '2026-12-01 09:00:00',
  csf_ok: true,
  opinion_ok: true,
  opinion: 'positivo',
});
const enviarRevisiones = () => peticion(servidor.puerto, 'POST', '/sat/revisiones', { revisiones: [revision()] }, null, conClave);

async function solicitudPendiente() {
  await query("DELETE FROM sat_solicitudes_efirma WHERE rfc = ?", [RFC]);
  const r = await query("INSERT INTO sat_solicitudes_efirma (rfc, usuario_id, nombre_cliente) VALUES (?, ?, 'zz_test cliente orden')", [RFC, contador.id]);
  return r.insertId;
}
const resultadoEfirma = (id, ok) =>
  peticion(servidor.puerto, 'POST', `/sat/buzon/solicitudes/${id}/resultado`, { ok, mensaje: 'zz_test' }, null, conClave);

before(async () => {
  claveAnterior = process.env.SAT_API_KEY;
  process.env.SAT_API_KEY = CLAVE;
  await prepararBaseDeDatos();
  ordenAnterior = await filaGuardada();
  servidor = await iniciarServidor();
  admin = await crearUsuarioDePrueba('administrador');
  contador = await crearUsuarioDePrueba('contador');
  tokenAdmin = await iniciarSesion(servidor.puerto, admin.correo, admin.password);
  tokenContador = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
});

beforeEach(borrarOrden);

after(async () => {
  await servidor.cerrar();
  await borrarOrden();
  if (ordenAnterior !== undefined) {
    await query("INSERT INTO sat_ajustes (clave, valor) VALUES ('orden_descarga', ?)", [ordenAnterior]);
  }
  await query('DELETE FROM sat_solicitudes_efirma WHERE rfc = ?', [RFC]);
  await query('DELETE FROM sat_revisiones WHERE rfc = ?', [RFC]);
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
  if (claveAnterior === undefined) delete process.env.SAT_API_KEY;
  else process.env.SAT_API_KEY = claveAnterior;
});

describe('Orden de descarga SAT: pedirla y consultarla (sesión con «monitoreo» edición)', () => {
  test('sin orden, la consulta responde orden null', async () => {
    const r = await consultar();
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(r.body, { orden: null });
  });

  test('pedirla responde 201 con la orden pública (sin id ni usuario) y queda en la bitácora', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    let r;
    try {
      r = await pedir();
    } finally {
      restaurar();
    }
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    const campos = ['estado', 'iniciada_en', 'mensaje', 'origen', 'pedida_en', 'terminada_en'];
    assert.deepStrictEqual(Object.keys(r.body.orden).sort(), campos);
    assert.strictEqual(r.body.orden.estado, 'pendiente');
    assert.strictEqual(r.body.orden.origen, 'manual');
    assert.deepStrictEqual((await consultar()).body, r.body);
    const orden = await guardada();
    assert.strictEqual(orden.usuario_id, admin.id);
    assert.match(orden.id, /^[0-9a-f-]{36}$/);
    assert.ok(lineas.some((l) => l.includes('sat_descarga_ordenada')));
  });

  test('con una pendiente o una en curso vigente responde 409 y no la cambia', async () => {
    for (const cambios of [{ estado: 'pendiente' }, { estado: 'en_curso', iniciada_en: haceMinutos(59) }]) {
      await sembrar(cambios);
      const antes = await filaGuardada();
      assert.strictEqual((await pedir()).statusCode, 409, cambios.estado);
      assert.strictEqual(await filaGuardada(), antes);
    }
  });

  test('dos pedidos a la vez crean una sola orden', async () => {
    const respuestas = await Promise.all([pedir(), pedir(), pedir()]);
    assert.deepStrictEqual(respuestas.map((r) => r.statusCode).sort(), [201, 409, 409]);
  });

  test('una en curso de más de 60 minutos se informa como sin_respuesta y no bloquea', async () => {
    await sembrar({ estado: 'en_curso', iniciada_en: haceMinutos(61) });
    assert.strictEqual((await consultar()).body.orden.estado, 'sin_respuesta');
    assert.strictEqual((await guardada()).estado, 'en_curso');
    assert.strictEqual((await pedir()).statusCode, 201);
  });

  test('una terminada o con error no bloquea', async () => {
    for (const estado of ['terminada', 'error']) {
      await sembrar({ estado });
      assert.strictEqual((await pedir()).statusCode, 201, estado);
    }
  });

  test('sin permiso 403 y sin sesión 401', async () => {
    assert.strictEqual((await pedir(tokenContador)).statusCode, 403);
    assert.strictEqual((await consultar(tokenContador)).statusCode, 403);
    assert.strictEqual((await pedir(null)).statusCode, 401);
    assert.strictEqual(await filaGuardada(), undefined);
  });
});

describe('Orden de descarga SAT: la recoge la PC del motor (clave del programa)', () => {
  test('sin clave o con clave errónea responde 401, también con sesión', async () => {
    assert.strictEqual((await recoger({})).statusCode, 401);
    assert.strictEqual((await reportar({ id: 'x', ok: true, mensaje: '' }, { 'X-Api-Key': `${CLAVE}x` })).statusCode, 401);
    assert.strictEqual((await peticion(servidor.puerto, 'GET', '/sat/buzon/orden', undefined, tokenAdmin)).statusCode, 401);
  });

  test('solo devuelve el id de una pendiente', async () => {
    assert.deepStrictEqual((await recoger()).body, { orden: null });
    await sembrar({ id: 'zz_test_pendiente' });
    assert.deepStrictEqual((await recoger()).body, { orden: { id: 'zz_test_pendiente' } });
    for (const estado of ['en_curso', 'terminada', 'error']) {
      await sembrar({ estado, iniciada_en: haceMinutos(1) });
      assert.deepStrictEqual((await recoger()).body, { orden: null }, estado);
    }
  });

  test('ok la pasa a en_curso con su hora', async () => {
    await sembrar({ id: 'zz_test_a' });
    const r = await reportar({ id: 'zz_test_a', ok: true, mensaje: 'Descarga iniciada' });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const orden = await guardada();
    assert.strictEqual(orden.estado, 'en_curso');
    assert.ok(Date.parse(orden.iniciada_en));
    assert.strictEqual(orden.terminada_en, null);
    assert.strictEqual(orden.mensaje, 'Descarga iniciada');
  });

  test('si no se pudo lanzar, queda en error con el mensaje', async () => {
    await sembrar({ id: 'zz_test_a' });
    assert.strictEqual((await reportar({ id: 'zz_test_a', ok: false, mensaje: 'No se pudo' })).statusCode, 200);
    const orden = (await consultar()).body.orden;
    assert.strictEqual(orden.estado, 'error');
    assert.strictEqual(orden.mensaje, 'No se pudo');
    assert.ok(Date.parse(orden.terminada_en));
  });

  test('si el lanzamiento falla después de reportarse en curso, la misma orden pasa a error', async () => {
    await sembrar({ id: 'zz_test_a' });
    assert.strictEqual((await reportar({ id: 'zz_test_a', ok: true, mensaje: 'Descarga iniciada' })).statusCode, 200);
    assert.strictEqual((await reportar({ id: 'zz_test_vieja', ok: false, mensaje: 'No se pudo' })).statusCode, 409);
    assert.strictEqual((await reportar({ id: 'zz_test_a', ok: false, mensaje: 'No se pudo' })).statusCode, 200);
    assert.strictEqual((await guardada()).estado, 'error');
  });

  test('datos inválidos dan 400 y no cambian la orden', async () => {
    await sembrar({ id: 'zz_test_a' });
    const antes = await filaGuardada();
    const malos = [{}, { id: 'zz_test_a', ok: 'si', mensaje: '' }, { id: 'zz_test_a', ok: true }, { ok: true, mensaje: '' }, { id: 5, ok: true, mensaje: '' }, { id: 'zz_test_a', ok: true, mensaje: 'x'.repeat(501) }];
    for (const cuerpo of malos) assert.strictEqual((await reportar(cuerpo)).statusCode, 400, JSON.stringify(cuerpo));
    assert.strictEqual(await filaGuardada(), antes);
  });

  test('un id que no es el de la orden pendiente da 409 y no la toca', async () => {
    assert.strictEqual((await reportar({ id: 'zz_test_a', ok: true, mensaje: '' })).statusCode, 409);
    await sembrar({ id: 'zz_test_nueva' });
    assert.strictEqual((await reportar({ id: 'zz_test_vieja', ok: true, mensaje: '' })).statusCode, 409);
    assert.strictEqual((await guardada()).estado, 'pendiente');
    await sembrar({ id: 'zz_test_a', estado: 'terminada' });
    assert.strictEqual((await reportar({ id: 'zz_test_a', ok: true, mensaje: '' })).statusCode, 409);
  });
});

describe('Orden de descarga SAT: el registro de una e.firma la pide sola', () => {
  test('una e.firma registrada crea la orden con origen efirma a nombre de quien la subió', async () => {
    assert.strictEqual((await resultadoEfirma(await solicitudPendiente(), true)).statusCode, 200);
    const orden = await guardada();
    assert.strictEqual(orden.estado, 'pendiente');
    assert.strictEqual(orden.origen, 'efirma');
    assert.strictEqual(orden.usuario_id, contador.id);
  });

  test('con la descarga del SAT en «No» (rebanada 208) registra la e.firma sin crear orden', async () => {
    const dueno = await crearClienteDePrueba(contador.id);
    await query('UPDATE clientes SET rfc = ? WHERE id = ?', [RFC, dueno.id]);
    await query('INSERT INTO sat_clientes (cliente_id, descargar) VALUES (?, 0)', [dueno.id]);
    try {
      assert.strictEqual((await resultadoEfirma(await solicitudPendiente(), true)).statusCode, 200);
      assert.strictEqual(await filaGuardada(), undefined);
    } finally {
      await query('UPDATE clientes SET rfc = NULL WHERE id = ?', [dueno.id]);
    }
  });

  test('con error en la e.firma no crea orden', async () => {
    assert.strictEqual((await resultadoEfirma(await solicitudPendiente(), false)).statusCode, 200);
    assert.strictEqual(await filaGuardada(), undefined);
  });

  test('si ya hay una pendiente no hace nada', async () => {
    await sembrar({});
    const antes = await filaGuardada();
    await resultadoEfirma(await solicitudPendiente(), true);
    assert.strictEqual(await filaGuardada(), antes);
  });

  test('si hay una en curso la reemplaza por una pendiente nueva', async () => {
    await sembrar({ estado: 'en_curso', iniciada_en: haceMinutos(2) });
    await resultadoEfirma(await solicitudPendiente(), true);
    const orden = await guardada();
    assert.strictEqual(orden.estado, 'pendiente');
    assert.strictEqual(orden.iniciada_en, null);
    assert.notStrictEqual(orden.id, 'zz_test_orden');
  });

  test('un fallo al crear la orden no hace fallar el resultado de la e.firma y queda en la bitácora', async () => {
    const SatOrdenModel = require('../src/models/SatOrdenModel');
    const id = await solicitudPendiente();
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    const falla = mock.method(SatOrdenModel, 'cambiar', async () => {
      throw new Error('zz_test falla');
    });
    try {
      assert.strictEqual((await resultadoEfirma(id, true)).statusCode, 200);
    } finally {
      falla.mock.restore();
      restaurar();
    }
    assert.ok(lineas.some((l) => l.includes('error_interno')));
    const [fila] = await query('SELECT estado FROM sat_solicitudes_efirma WHERE id = ?', [id]);
    assert.strictEqual(fila.estado, 'registrado');
  });
});

describe('Orden de descarga SAT: los resultados la terminan', () => {
  test('el envío con clave pasa una en curso a terminada', async () => {
    await sembrar({ estado: 'en_curso', iniciada_en: haceMinutos(5) });
    assert.strictEqual((await enviarRevisiones()).statusCode, 200);
    const orden = await guardada();
    assert.strictEqual(orden.estado, 'terminada');
    assert.ok(Date.parse(orden.terminada_en));
  });

  test('no toca una pendiente', async () => {
    await sembrar({});
    const antes = await filaGuardada();
    assert.strictEqual((await enviarRevisiones()).statusCode, 200);
    assert.strictEqual(await filaGuardada(), antes);
  });

  test('la importación desde el navegador no la termina', async () => {
    await sembrar({ estado: 'en_curso', iniciada_en: haceMinutos(5) });
    const r = await peticion(servidor.puerto, 'POST', '/sat/importar/revisiones', { revisiones: [revision()] }, tokenAdmin);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual((await guardada()).estado, 'en_curso');
  });

  test('un fallo al terminarla no hace fallar el envío', async () => {
    const SatOrdenModel = require('../src/models/SatOrdenModel');
    const falla = mock.method(SatOrdenModel, 'cambiar', async () => {
      throw new Error('zz_test falla');
    });
    try {
      assert.strictEqual((await enviarRevisiones()).statusCode, 200);
    } finally {
      falla.mock.restore();
    }
  });
});
