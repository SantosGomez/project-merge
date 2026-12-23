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
const bitacora = require('../src/utils/bitacoraSeguridad');

/**
 * Rebanada 160: cada persona firma su paso del permiso.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`.
 */

const CABECERA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** PNG de mentira con `relleno` bytes después de la cabecera (el backend solo revisa la cabecera). */
const png = (marca, relleno = 20) => Buffer.concat([CABECERA_PNG, Buffer.alloc(relleno, marca)]);
const dataUrl = (bytes) => `data:image/png;base64,${bytes.toString('base64')}`;

const FIRMA_EMPLEADO = png(1);
const FIRMA_ENCARGADO = png(2);
const FIRMA_RH = png(3);

let servidor;
const cuentas = {};
const tokens = {};

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

function enDias(dias) {
  const hoy = new Date();
  return formatearFechaISO(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias));
}

let diaLibre = 100;
const permiso = (extra) => {
  const dia = enDias((diaLibre += 1));
  return { fecha_inicio: dia, fecha_fin: dia, tipo_motivo: 'salud', motivo: 'zz_test_ firmas', firma: dataUrl(FIRMA_EMPLEADO), ...extra };
};

async function nuevaCuenta(clave, rolGeneral, rolRh) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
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
  return r.body.solicitud;
}

const visto = (quien, id, extra = { firma: dataUrl(FIRMA_ENCARGADO) }, decision = 'aprobar') =>
  pedir(quien, 'PATCH', `/rh/solicitudes/${id}/visto-bueno`, { decision, motivo_rechazo: 'No', ...extra });
const resolver = (quien, id, extra = { firma: dataUrl(FIRMA_RH) }, decision = 'aprobar') =>
  pedir(quien, 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision, motivo_rechazo: 'No', ...extra });

/** Firmas guardadas de una solicitud, en el orden de los pasos. */
const firmas = (id) =>
  query(
    `SELECT paso, usuario_id, nombre, imagen, DATE_FORMAT(firmado_en, '%Y-%m-%d %H:%i:%s') AS firmado_en
       FROM rh_firmas WHERE solicitud_id = ? ORDER BY paso`,
    [id],
  );
const resumen = async (id) => (await firmas(id)).map((f) => [f.paso, f.usuario_id, f.nombre, f.imagen.toString('hex')]);
const esperada = (paso, quien, imagen) => [paso, cuentas[quien].id, cuentas[quien].nombre, imagen.toString('hex')];
const fila = async (id) => (await query('SELECT * FROM rh_solicitudes WHERE id = ?', [id]))[0];
const total = async () =>
  (await query('SELECT COUNT(*) AS n FROM rh_solicitudes WHERE usuario_id = ?', [cuentas.ana.id]))[0].n;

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

describe('firma al pedir', () => {
  test('sin firma, mal formada o demasiado grande responde 400 en tres partes y no guarda nada', async () => {
    const antes = await total();
    const grande = dataUrl(png(1, 46000));
    assert.ok(grande.length > 60000);
    for (const firma of [undefined, null, '', 7, {}, 'data:image/png;base64,AAAA', dataUrl(FIRMA_EMPLEADO).replace('png', 'jpeg'), grande]) {
      const r = await pedir('ana', 'POST', '/rh/solicitudes', permiso({ firma }));
      assert.strictEqual(r.statusCode, 400, String(firma).slice(0, 40));
      assert.match(r.body.mensaje, /firma/i);
    }
    assert.strictEqual(await total(), antes);
  });

  test('guarda el paso empleado con los datos de la sesión, no los del cuerpo', async () => {
    const firma = dataUrl(png(1, 44000));
    assert.ok(firma.length <= 60000);
    const s = await crear('ana', permiso({ firma, usuario_id: cuentas.beto.id, paso: 'rh', nombre: 'Otra persona' }));
    assert.deepStrictEqual(await resumen(s.id), [esperada('empleado', 'ana', png(1, 44000))]);
    assert.match((await firmas(s.id))[0].firmado_en, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  test('el traslape se responde antes que la firma faltante', async () => {
    const cuerpo = permiso();
    await crear('ana', cuerpo);
    const r = await pedir('ana', 'POST', '/rh/solicitudes', { ...cuerpo, firma: undefined });
    assert.strictEqual(r.statusCode, 409);
  });
});

describe('firma al autorizar y aprobar', () => {
  test('el encargado y RH firman cada uno su paso; sin firma no cambia nada', async () => {
    const s = await crear('ana');
    const sinFirma = await visto('jefe', s.id, {});
    assert.strictEqual(sinFirma.statusCode, 400);
    assert.strictEqual((await fila(s.id)).encargado_resuelto_en, null);
    assert.strictEqual((await visto('jefe', s.id)).statusCode, 200);

    assert.strictEqual((await resolver('rh', s.id, { firma: 'x' })).statusCode, 400);
    assert.strictEqual((await fila(s.id)).estado, 'pendiente');
    assert.strictEqual((await resolver('rh', s.id)).statusCode, 200);
    assert.deepStrictEqual(await resumen(s.id), [
      esperada('empleado', 'ana', FIRMA_EMPLEADO),
      esperada('encargado', 'jefe', FIRMA_ENCARGADO),
      esperada('rh', 'rh', FIRMA_RH),
    ]);
  });

  test('rechazar no pide firma ni la guarda', async () => {
    const porEncargado = await crear('ana');
    assert.strictEqual((await visto('jefe', porEncargado.id, {}, 'rechazar')).statusCode, 200);
    const porRh = await crear('beto');
    assert.strictEqual((await resolver('rh', porRh.id, { firma: dataUrl(FIRMA_RH) }, 'rechazar')).statusCode, 200);
    for (const s of [porEncargado, porRh]) assert.strictEqual((await firmas(s.id)).length, 1);
  });

  test('sin encargado queda la firma del empleado y la de RH', async () => {
    const s = await crear('beto');
    assert.strictEqual((await resolver('rh', s.id)).statusCode, 200);
    assert.deepStrictEqual(await resumen(s.id), [esperada('empleado', 'beto', FIRMA_EMPLEADO), esperada('rh', 'rh', FIRMA_RH)]);
  });

  test('un encargado que además es RH firma los dos pasos, por cualquiera de las dos rutas', async () => {
    await fijarEncargado('beto', 'jefeRh');
    try {
      const porVisto = await crear('beto');
      assert.strictEqual((await visto('jefeRh', porVisto.id)).statusCode, 200);
      const porResolver = await crear('beto');
      assert.strictEqual((await resolver('jefeRh', porResolver.id)).statusCode, 200);
      for (const [s, imagen] of [[porVisto, FIRMA_ENCARGADO], [porResolver, FIRMA_RH]]) {
        assert.deepStrictEqual(await resumen(s.id), [
          esperada('empleado', 'beto', FIRMA_EMPLEADO),
          esperada('encargado', 'jefeRh', imagen),
          esperada('rh', 'jefeRh', imagen),
        ]);
      }
    } finally {
      await fijarEncargado('beto', null);
    }
  });

  test('404, 403 y 409 se responden antes que la firma faltante, y no guardan firma', async () => {
    const s = await crear('ana');
    assert.strictEqual((await visto('beto', s.id, {})).statusCode, 404);
    assert.strictEqual((await visto('rh', s.id)).statusCode, 404);
    assert.strictEqual((await resolver('rh', s.id, {})).statusCode, 409);
    assert.strictEqual((await resolver('rh', 999999999, {})).statusCode, 404);
    const propia = await crear('rh');
    assert.strictEqual((await resolver('rh', propia.id, {})).statusCode, 403);
    assert.strictEqual((await firmas(propia.id)).length, 1);
    assert.strictEqual((await visto('jefe', s.id)).statusCode, 200);
    assert.strictEqual((await visto('jefe', s.id, {})).statusCode, 409);
    assert.strictEqual((await resolver('rh', s.id)).statusCode, 200);
    assert.strictEqual((await resolver('jefeRh', s.id, {})).statusCode, 409);
    assert.strictEqual((await resolver('jefeRh', s.id)).statusCode, 409);
    assert.deepStrictEqual((await firmas(s.id)).map((f) => f.paso), ['empleado', 'encargado', 'rh']);
  });

  test('con dos autorizaciones a la vez queda una sola firma', async () => {
    for (let i = 0; i < 3; i += 1) {
      const conEncargado = await crear('ana');
      const vistos = await Promise.all([visto('jefe', conEncargado.id), visto('jefe', conEncargado.id)]);
      assert.deepStrictEqual(vistos.map((r) => r.statusCode).sort(), [200, 409]);
      assert.strictEqual((await firmas(conEncargado.id)).length, 2);

      const directa = await crear('beto');
      const resueltas = await Promise.all([resolver('rh', directa.id), resolver('jefeRh', directa.id)]);
      assert.deepStrictEqual(resueltas.map((r) => r.statusCode).sort(), [200, 409]);
      assert.strictEqual((await firmas(directa.id)).length, 2);
    }
  });

  test('si la firma no se puede guardar, el estado tampoco cambia', async () => {
    const enVisto = await crear('ana');
    const enResolver = await crear('beto');
    for (const [s, paso] of [[enVisto, 'encargado'], [enResolver, 'rh']]) {
      await query(
        "INSERT INTO rh_firmas (solicitud_id, paso, nombre, imagen, firmado_en) VALUES (?, ?, 'zz_test_ ocupado', ?, NOW())",
        [s.id, paso, FIRMA_RH],
      );
    }
    const restaurar = bitacora.configurarSalida(() => {});
    try {
      assert.strictEqual((await visto('jefe', enVisto.id)).statusCode, 503);
      assert.strictEqual((await resolver('rh', enResolver.id)).statusCode, 503);
    } finally {
      restaurar();
    }
    assert.strictEqual((await fila(enVisto.id)).encargado_resuelto_en, null);
    assert.strictEqual((await fila(enResolver.id)).estado, 'pendiente');
  });
});

describe('vacaciones y respuestas', () => {
  test('las vacaciones no piden firma y, si llega, se ignora', async () => {
    await query('UPDATE usuarios SET fecha_ingreso = ? WHERE id = ?', [enDias(-800), cuentas.ana.id]);
    let lunes = 7;
    while (new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + lunes).getDay() !== 1) lunes += 1;
    const vacaciones = (semana, extra) =>
      crear('ana', { tipo: 'vacaciones', fecha_inicio: enDias(lunes + 7 * semana), fecha_fin: enDias(lunes + 7 * semana), ...extra });
    const sin = await vacaciones(30);
    const con = await vacaciones(31, { firma: dataUrl(FIRMA_EMPLEADO) });
    for (const s of [sin, con]) {
      assert.strictEqual((await visto('jefe', s.id, {})).statusCode, 200);
      assert.strictEqual((await resolver('rh', s.id, { firma: dataUrl(FIRMA_RH) })).statusCode, 200);
      assert.strictEqual((await firmas(s.id)).length, 0);
    }
  });

  test('ninguna respuesta devuelve la imagen', async () => {
    const creada = await pedir('ana', 'POST', '/rh/solicitudes', permiso());
    const id = creada.body.solicitud.id;
    const respuestas = [
      creada,
      await visto('jefe', id),
      await resolver('rh', id),
      await pedir('ana', 'GET', '/rh/solicitudes/mias'),
      await pedir('rh', 'GET', '/rh/solicitudes?estado=historial'),
      await pedir('jefe', 'GET', '/rh/solicitudes/mi-equipo?estado=historial'),
      await pedir('ana', 'GET', '/notificaciones'),
    ];
    for (const r of respuestas) {
      assert.ok(r.statusCode < 300);
      assert.doesNotMatch(JSON.stringify(r.body), /data:image|imagen|iVBOR|"firma"/);
    }
  });
});

describe('migración', () => {
  test('se puede repetir sin borrar firmas y deja la llave única y las foráneas', async () => {
    const s = await crear('beto');
    await seedDatabase({ cuentasDemo: false });
    await seedDatabase({ cuentasDemo: false });
    assert.strictEqual((await firmas(s.id)).length, 1);
    const llaves = await query(
      `SELECT REFERENCED_TABLE_NAME AS t, DELETE_RULE AS regla FROM information_schema.REFERENTIAL_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'rh_firmas' ORDER BY t`,
    );
    assert.deepStrictEqual(llaves.map((l) => [l.t, l.regla]), [['rh_solicitudes', 'CASCADE'], ['usuarios', 'SET NULL']]);
    await assert.rejects(
      query("INSERT INTO rh_firmas (solicitud_id, paso, nombre, imagen, firmado_en) VALUES (?, 'empleado', 'zz_test_', ?, NOW())", [s.id, FIRMA_RH]),
      { code: 'ER_DUP_ENTRY' },
    );
  });
});
