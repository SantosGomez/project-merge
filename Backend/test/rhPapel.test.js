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
const { seedDatabase } = require('../src/utils/seed');
const { formatearFechaISO } = require('../src/utils/dateUtils');

/**
 * Rebanada 162: el pase se imprime y se firma a mano; el servidor ya no pide ni guarda firmas.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

function enDias(dias) {
  const hoy = new Date();
  return formatearFechaISO(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias));
}

/** Cada permiso usa un día distinto, para que no se traslapen. */
let diaLibre = 100;
const permiso = (extra) => {
  const dia = enDias((diaLibre += 1));
  return { fecha_inicio: dia, fecha_fin: dia, tipo_motivo: 'salud', motivo: 'zz_test_ papel', ...extra };
};

async function nuevaCuenta(clave, rolGeneral, rolRh) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
  // Área sin encargado: el que RH ponga en «Contabilidad fiscal» de esta base no cambia la prueba.
  await query("UPDATE usuarios SET area = 'zz_test_sin_encargado' WHERE id = ?", [cuentas[clave].id]);
  await query(
    "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
    [cuentas[clave].id, rolRh],
  );
  tokens[clave] = await iniciarSesion(servidor.puerto, cuentas[clave].correo, cuentas[clave].password);
}

const fijarEncargado = (persona, encargado) =>
  query('UPDATE usuarios SET encargado_id = ? WHERE id = ?', [encargado ? cuentas[encargado].id : null, cuentas[persona].id]);

async function crear(quien, cuerpo = permiso()) {
  const r = await pedir(quien, 'POST', '/rh/solicitudes', cuerpo);
  assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
  return r.body.solicitud.id;
}

const visto = (quien, id, extra) => pedir(quien, 'PATCH', `/rh/solicitudes/${id}/visto-bueno`, { decision: 'aprobar', ...extra });
const resolver = (quien, id, extra) => pedir(quien, 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar', ...extra });
const fila = async (id) => (await query('SELECT * FROM rh_solicitudes WHERE id = ?', [id]))[0];

const existeTabla = async (nombre) =>
  (
    await query('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [nombre])
  )[0].n > 0;

/** Firmas guardadas de una solicitud; en una base nueva la tabla ya no existe. */
const firmasGuardadas = async (id) =>
  (await existeTabla('rh_firmas'))
    ? (await query('SELECT COUNT(*) AS n FROM rh_firmas WHERE solicitud_id = ?', [id]))[0].n
    : 0;

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await nuevaCuenta('rh', 'administrativo', 'rh');
  await nuevaCuenta('jefeRh', 'administrativo', 'rh');
  await nuevaCuenta('jefe', 'contador', 'empleado');
  await nuevaCuenta('ana', 'auxiliar', 'empleado');
  await nuevaCuenta('beto', 'auxiliar', 'empleado');
  await fijarEncargado('ana', 'jefe');
});

after(async () => {
  for (const c of Object.values(cuentas)) {
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [c.id]);
  }
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('pedir, autorizar y aprobar sin firma', () => {
  test('con encargado: queda aprobada, con el nombre del pase y sin firmas guardadas', async () => {
    const id = await crear('ana');
    assert.strictEqual((await visto('jefe', id)).statusCode, 200);
    const r = await resolver('rh', id);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.solicitud.estado, 'aprobada');
    assert.strictEqual((await fila(id)).pase_nombre, cuentas.ana.nombre);
    assert.strictEqual(await firmasGuardadas(id), 0);
  });

  test('sin encargado: la aprueba RH', async () => {
    const id = await crear('beto');
    assert.strictEqual((await resolver('rh', id)).statusCode, 200);
    assert.strictEqual(await firmasGuardadas(id), 0);
  });

  test('el encargado que también es RH la aprueba de una vez por cualquiera de las dos rutas', async () => {
    await fijarEncargado('beto', 'jefeRh');
    try {
      for (const responder of [visto, resolver]) {
        const id = await crear('beto');
        const r = await responder('jefeRh', id);
        assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
        assert.strictEqual(r.body.solicitud.estado, 'aprobada');
        assert.notStrictEqual((await fila(id)).encargado_resuelto_en, null);
        assert.strictEqual(await firmasGuardadas(id), 0);
      }
    } finally {
      await fijarEncargado('beto', null);
    }
  });

  test('una firma inválida se ignora en los tres pasos', async () => {
    for (const firma of ['x', 7, null, {}, `data:image/png;base64,${'A'.repeat(70000)}`]) {
      const id = await crear('ana', permiso({ firma }));
      assert.strictEqual((await visto('jefe', id, { firma })).statusCode, 200);
      assert.strictEqual((await resolver('rh', id, { firma })).statusCode, 200);
      assert.strictEqual(await firmasGuardadas(id), 0);
    }
  });

  test('el pase no trae firmas', async () => {
    const id = await crear('beto');
    await resolver('rh', id);
    const r = await pedir('beto', 'GET', `/rh/solicitudes/${id}/pase`);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual('firmas' in r.body.pase, false);
  });
});

describe('resoluciones simultáneas y 409', () => {
  test('de dos autorizaciones o aprobaciones a la vez solo pasa una', async () => {
    for (let i = 0; i < 3; i += 1) {
      const conEncargado = await crear('ana');
      const vistos = await Promise.all([visto('jefe', conEncargado), visto('jefe', conEncargado)]);
      assert.deepStrictEqual(vistos.map((r) => r.statusCode).sort(), [200, 409]);

      const directa = await crear('beto');
      const resueltas = await Promise.all([resolver('rh', directa), resolver('jefeRh', directa)]);
      assert.deepStrictEqual(resueltas.map((r) => r.statusCode).sort(), [200, 409]);
    }
  });

  test('tras un 409 nada cambia', async () => {
    const id = await crear('ana');
    const sinVisto = await fila(id);
    assert.strictEqual((await resolver('rh', id)).statusCode, 409);
    assert.deepStrictEqual(await fila(id), sinVisto);
    await visto('jefe', id);
    const conVisto = await fila(id);
    assert.strictEqual((await visto('jefe', id)).statusCode, 409);
    assert.deepStrictEqual(await fila(id), conVisto);
    await resolver('rh', id);
    const aprobada = await fila(id);
    assert.strictEqual((await resolver('jefeRh', id)).statusCode, 409);
    assert.strictEqual((await resolver('jefeRh', id, { decision: 'rechazar', motivo_rechazo: 'No' })).statusCode, 409);
    assert.deepStrictEqual(await fila(id), aprobada);
  });
});

describe('migración', () => {
  // La tabla de la rebanada 160 no se borra: se aparta con otro nombre y se regresa, así no se pierden sus filas.
  test('corre sin `rh_firmas` (no la crea) y con ella (no la toca)', async () => {
    const APARTADA = 'zz_test_rh_firmas';
    const habia = await existeTabla('rh_firmas');
    const contar = async () => (await query('SELECT COUNT(*) AS n FROM rh_firmas'))[0].n;
    const antes = habia ? await contar() : 0;
    if (habia) await query(`RENAME TABLE rh_firmas TO ${APARTADA}`);
    try {
      await assert.doesNotReject(seedDatabase({ cuentasDemo: false }));
      assert.strictEqual(await existeTabla('rh_firmas'), false);
    } finally {
      if (habia && !(await existeTabla('rh_firmas'))) await query(`RENAME TABLE ${APARTADA} TO rh_firmas`);
    }
    if (habia) {
      await seedDatabase({ cuentasDemo: false });
      assert.strictEqual(await contar(), antes);
    }
  });
});
