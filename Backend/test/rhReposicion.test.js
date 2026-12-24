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
 * Rebanada 164: el encargado o Recursos Humanos confirman que se repusieron las horas.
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

async function nuevaCuenta(clave, rolGeneral, rolRh) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
  // Área sin encargado: el que RH ponga en las áreas de esta base no cambia la prueba.
  await query("UPDATE usuarios SET area = 'zz_test_sin_encargado' WHERE id = ?", [cuentas[clave].id]);
  await query(
    "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
    [cuentas[clave].id, rolRh],
  );
  tokens[clave] = await iniciarSesion(servidor.puerto, cuentas[clave].correo, cuentas[clave].password);
}

const conNivel = (quien, seccion, nivel) =>
  query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', ?, ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, seccion, nivel],
  );
const sinExcepciones = (quien) => query('DELETE FROM usuario_permisos WHERE usuario_id = ?', [cuentas[quien].id]);

/** Solicitud guardada directo en la base: por horas, aprobada y con la reposición en `repone` (null si no lleva). */
async function guardar(quien, { estado = 'aprobada', repone = enDias(0), encargado = 'jefe' } = {}) {
  const r = await query(
    `INSERT INTO rh_solicitudes (usuario_id, encargado_id, fecha_inicio, fecha_fin, hora_inicio, hora_fin, motivo, tipo_motivo,
       estado, reposicion_fecha, reposicion_hora_inicio, reposicion_hora_fin)
     VALUES (?, ?, ?, ?, '09:00', '11:00', 'zz_test_ reposición', 'salud', ?, ?, ?, ?)`,
    [
      cuentas[quien].id,
      encargado ? cuentas[encargado].id : null,
      enDias(-1),
      enDias(-1),
      estado,
      repone,
      repone && '17:00',
      repone && '19:00',
    ],
  );
  return r.insertId;
}

const marcar = (quien, id, cumplida = true) => pedir(quien, 'PATCH', `/rh/solicitudes/${id}/reposicion`, { cumplida });
const fila = async (id) => (await query('SELECT * FROM rh_solicitudes WHERE id = ?', [id]))[0];

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await nuevaCuenta('rh', 'administrativo', 'rh');
  await nuevaCuenta('otroRh', 'administrativo', 'rh');
  await nuevaCuenta('jefe', 'contador', 'empleado');
  await nuevaCuenta('ajeno', 'contador', 'empleado');
  await nuevaCuenta('ana', 'auxiliar', 'empleado');
});

after(async () => {
  for (const c of Object.values(cuentas)) {
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [c.id]);
  }
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('quién confirma', () => {
  test('el encargado la marca y la desmarca; queda quién y cuándo', async () => {
    const id = await guardar('ana');
    const r = await marcar('jefe', id);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.solicitud.nombre_reposicion_confirmada_por, cuentas.jefe.nombre);
    assert.match(r.body.solicitud.reposicion_confirmada_en, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    assert.strictEqual((await fila(id)).reposicion_confirmada_por, cuentas.jefe.id);

    const quitada = await marcar('jefe', id, false);
    assert.strictEqual(quitada.statusCode, 200, JSON.stringify(quitada.body));
    assert.strictEqual(quitada.body.solicitud.reposicion_confirmada_en, null);
    const guardada = await fila(id);
    assert.strictEqual(guardada.reposicion_confirmada_por, null);
    assert.strictEqual(guardada.reposicion_confirmada_en, null);
    assert.strictEqual(guardada.estado, 'aprobada');
  });

  test('Recursos Humanos la marca, con encargado o sin él, y puede quitar la del encargado', async () => {
    const sinEncargado = await guardar('ana', { encargado: null });
    assert.strictEqual((await marcar('rh', sinEncargado)).statusCode, 200);
    const id = await guardar('ana');
    assert.strictEqual((await marcar('jefe', id)).statusCode, 200);
    assert.strictEqual((await marcar('rh', id, false)).statusCode, 200);
  });

  test('quien la pidió no la marca: 404, o 403 si es de Recursos Humanos', async () => {
    const id = await guardar('ana');
    assert.strictEqual((await marcar('ana', id)).statusCode, 404);
    const deRh = await guardar('rh', { encargado: null });
    assert.strictEqual((await marcar('rh', deRh)).statusCode, 403);
    assert.strictEqual((await fila(deRh)).reposicion_confirmada_en, null);
    assert.strictEqual((await marcar('otroRh', deRh)).statusCode, 200);
  });

  test('quien no es su encargado recibe lo mismo que con una inexistente', async () => {
    const id = await guardar('ana');
    const ajena = await marcar('ajeno', id);
    const inexistente = await marcar('ajeno', 999999999);
    assert.strictEqual(ajena.statusCode, 404);
    assert.match(ajena.body.mensaje, /No se encontró la solicitud/);
    assert.deepStrictEqual(ajena.body, inexistente.body);
    assert.strictEqual((await marcar('rh', 'abc')).statusCode, 404);
  });

  test('con solo lectura no se puede: ni el encargado ni Recursos Humanos', async () => {
    const id = await guardar('ana');
    try {
      await conNivel('jefe', 'mis_solicitudes', 'lectura');
      assert.strictEqual((await marcar('jefe', id)).statusCode, 403);
      // RH conserva la edición de «Mis solicitudes», que abre la ruta, pero no es el encargado.
      await conNivel('rh', 'aprobaciones', 'lectura');
      assert.strictEqual((await marcar('rh', id)).statusCode, 404);
      assert.strictEqual((await fila(id)).reposicion_confirmada_en, null);
    } finally {
      await sinExcepciones('jefe');
      await sinExcepciones('rh');
    }
  });
});

// Rebanada 166: «Confirmar horas repuestas», que un empleado del módulo recibe por excepción en Ajustes.
describe('con el permiso «Confirmar horas repuestas»', () => {
  const lista = (quien, estado) => pedir(quien, 'GET', `/rh/reposiciones?estado=${estado}`);
  const ids = (r) => r.body.solicitudes.map((s) => s.id);

  before(async () => {
    await nuevaCuenta('recepcion', 'recepcionista', 'empleado');
  });

  test('sin el permiso no abre la lista ni confirma; al quitarlo, tampoco', async () => {
    const id = await guardar('ana');
    assert.strictEqual((await lista('recepcion', 'pendiente')).statusCode, 403);
    assert.strictEqual((await marcar('recepcion', id)).statusCode, 404);
    await conNivel('recepcion', 'reposiciones', 'edicion');
    assert.strictEqual((await lista('recepcion', 'pendiente')).statusCode, 200);
    await sinExcepciones('recepcion');
    assert.strictEqual((await lista('recepcion', 'pendiente')).statusCode, 403);
    assert.strictEqual((await marcar('recepcion', id)).statusCode, 404);
  });

  test('confirma y desmarca la de cualquiera, y la solicitud pasa de una lista a la otra', async () => {
    await conNivel('recepcion', 'reposiciones', 'edicion');
    const id = await guardar('ana');
    assert.ok(ids(await lista('recepcion', 'pendiente')).includes(id));
    assert.ok(!ids(await lista('recepcion', 'historial')).includes(id));

    const r = await marcar('recepcion', id);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual((await fila(id)).reposicion_confirmada_por, cuentas.recepcion.id);
    assert.ok(!ids(await lista('recepcion', 'pendiente')).includes(id));
    assert.ok(ids(await lista('recepcion', 'historial')).includes(id));

    assert.strictEqual((await marcar('recepcion', id, false)).statusCode, 200);
    assert.strictEqual((await fila(id)).reposicion_confirmada_en, null);
  });

  test('basta ese permiso aunque no tenga «Mis solicitudes»', async () => {
    await conNivel('recepcion', 'reposiciones', 'edicion');
    await conNivel('recepcion', 'mis_solicitudes', 'sin_acceso');
    try {
      assert.strictEqual((await marcar('recepcion', await guardar('ana'))).statusCode, 200);
    } finally {
      await sinExcepciones('recepcion');
    }
  });

  test('solo salen permisos aprobados con horas por reponer; lo demás responde como inexistente', async () => {
    await conNivel('recepcion', 'reposiciones', 'edicion');
    const fuera = [await guardar('ana', { repone: null })];
    for (const estado of ['pendiente', 'rechazada', 'cancelada']) fuera.push(await guardar('ana', { estado }));
    const vistas = [...ids(await lista('recepcion', 'pendiente')), ...ids(await lista('recepcion', 'historial'))];
    for (const id of fuera) {
      assert.ok(!vistas.includes(id));
      assert.strictEqual((await marcar('recepcion', id)).statusCode, 404);
    }
  });

  test('la propia no sale ni se puede confirmar', async () => {
    await conNivel('recepcion', 'reposiciones', 'edicion');
    const id = await guardar('recepcion');
    assert.ok(!ids(await lista('recepcion', 'pendiente')).includes(id));
    assert.strictEqual((await marcar('recepcion', id)).statusCode, 403);
    assert.strictEqual((await fila(id)).reposicion_confirmada_en, null);
  });

  test('nunca recibe el motivo ni la descripción del permiso, ni en la lista ni al confirmar', async () => {
    await conNivel('recepcion', 'reposiciones', 'edicion');
    const id = await guardar('ana');
    const enLista = (await lista('recepcion', 'pendiente')).body.solicitudes.find((s) => s.id === id);
    const alConfirmar = (await marcar('recepcion', id)).body.solicitud;
    for (const s of [enLista, alConfirmar]) {
      assert.strictEqual(s.nombre_solicitante, cuentas.ana.nombre);
      assert.strictEqual(s.reposicion_hora_inicio, '17:00');
      for (const campo of ['motivo', 'tipo_motivo', 'motivo_rechazo']) assert.ok(!(campo in s), campo);
    }
  });

  test('no abre las aprobaciones ni el pase, y un estado desconocido da 400', async () => {
    await conNivel('recepcion', 'reposiciones', 'edicion');
    const id = await guardar('ana');
    assert.strictEqual((await pedir('recepcion', 'GET', '/rh/solicitudes?estado=historial')).statusCode, 403);
    assert.strictEqual((await pedir('recepcion', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar' })).statusCode, 403);
    assert.strictEqual((await pedir('recepcion', 'GET', `/rh/solicitudes/${id}/pase`)).statusCode, 404);
    assert.strictEqual((await lista('recepcion', 'todas')).statusCode, 400);
  });
});

describe('cuándo se puede', () => {
  test('antes del día de la reposición, 409; ese día y después, sí', async () => {
    const manana = await guardar('ana', { repone: enDias(1) });
    assert.strictEqual((await marcar('jefe', manana)).statusCode, 409);
    assert.strictEqual((await fila(manana)).reposicion_confirmada_en, null);
    assert.strictEqual((await marcar('jefe', await guardar('ana', { repone: enDias(0) }))).statusCode, 200);
    assert.strictEqual((await marcar('jefe', await guardar('ana', { repone: enDias(-20) }))).statusCode, 200);
  });

  test('sin reposición o sin estar aprobada, 409', async () => {
    assert.strictEqual((await marcar('jefe', await guardar('ana', { repone: null }))).statusCode, 409);
    for (const estado of ['pendiente', 'rechazada', 'cancelada']) {
      assert.strictEqual((await marcar('jefe', await guardar('ana', { estado }))).statusCode, 409, estado);
    }
  });

  test('un valor que no es sí o no, 400', async () => {
    const id = await guardar('ana');
    for (const cumplida of [undefined, null, 1, 'true', {}]) {
      assert.strictEqual((await marcar('jefe', id, cumplida === undefined ? null : cumplida)).statusCode, 400);
    }
    assert.strictEqual((await pedir('jefe', 'PATCH', `/rh/solicitudes/${id}/reposicion`, {})).statusCode, 400);
  });

  test('repetir lo mismo da 409 y conserva a quien confirmó; de dos a la vez solo pasa una', async () => {
    const id = await guardar('ana');
    assert.strictEqual((await marcar('jefe', id, false)).statusCode, 409);
    await marcar('jefe', id);
    assert.strictEqual((await marcar('rh', id)).statusCode, 409);
    assert.strictEqual((await fila(id)).reposicion_confirmada_por, cuentas.jefe.id);

    const otra = await guardar('ana');
    const dos = await Promise.all([marcar('jefe', otra), marcar('rh', otra)]);
    assert.deepStrictEqual(dos.map((r) => r.statusCode).sort(), [200, 409]);
  });
});

describe('dónde se ve', () => {
  test('en las listas de quien la pidió, de su encargado y de Recursos Humanos', async () => {
    const id = await guardar('ana');
    await marcar('jefe', id);
    for (const [quien, ruta] of [
      ['ana', '/rh/solicitudes/mias'],
      ['jefe', '/rh/solicitudes/mi-equipo?estado=historial'],
      ['rh', '/rh/solicitudes?estado=historial'],
    ]) {
      const r = await pedir(quien, 'GET', ruta);
      const solicitud = r.body.solicitudes.find((s) => s.id === id);
      assert.strictEqual(solicitud.nombre_reposicion_confirmada_por, cuentas.jefe.nombre, ruta);
      assert.ok(solicitud.reposicion_confirmada_en, ruta);
    }
  });
});

describe('migración', () => {
  test('se repite sin perder lo confirmado', async () => {
    const id = await guardar('ana');
    assert.strictEqual((await marcar('jefe', id)).statusCode, 200);
    const antes = await fila(id);
    await seedDatabase({ cuentasDemo: false });
    assert.deepStrictEqual(await fila(id), antes);
  });

  test('si se borra la cuenta que confirmó, la confirmación se conserva sin nombre', async () => {
    const [llave] = await query(
      `SELECT r.DELETE_RULE AS regla FROM information_schema.KEY_COLUMN_USAGE k
         JOIN information_schema.REFERENTIAL_CONSTRAINTS r
           ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND r.TABLE_NAME = k.TABLE_NAME
        WHERE k.TABLE_SCHEMA = DATABASE() AND k.TABLE_NAME = 'rh_solicitudes' AND k.COLUMN_NAME = 'reposicion_confirmada_por'`,
    );
    assert.strictEqual(llave?.regla, 'SET NULL');
  });
});
