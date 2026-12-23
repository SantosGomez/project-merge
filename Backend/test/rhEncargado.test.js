const assert = require('node:assert');
const { describe, test, before, after, mock } = require('node:test');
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
const RhModel = require('../src/models/RhModel');
const NotificacionModel = require('../src/models/NotificacionModel');
const bitacora = require('../src/utils/bitacoraSeguridad');

/**
 * Rebanadas 156 y 157: área de la persona, encargado y su visto bueno antes de Recursos Humanos.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
let areasConClave = [];
/** Áreas de prueba que se pueden elegir en los datos de la persona (rebanada 163). */
const AREA_LARGA = 'zz_test_' + 'x'.repeat(72);

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

function enDias(dias) {
  const hoy = new Date();
  return formatearFechaISO(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias));
}

/** Cada permiso usa un día distinto, para que no se traslapen. */
let diaLibre = 100;
const permiso = () => {
  const dia = enDias((diaLibre += 1));
  return { fecha_inicio: dia, fecha_fin: dia, tipo_motivo: 'salud', motivo: 'Descripción reservada' };
};

const darRolRh = (id, rol) =>
  query(
    "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
    [id, rol],
  );

async function nuevaCuenta(clave, rolGeneral, rolRh) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
  if (rolRh) await darRolRh(cuentas[clave].id, rolRh);
  tokens[clave] = await iniciarSesion(servidor.puerto, cuentas[clave].correo, cuentas[clave].password);
}

const fijarEncargado = (persona, encargado) =>
  query('UPDATE usuarios SET encargado_id = ? WHERE id = ?', [encargado ? cuentas[encargado].id : null, cuentas[persona].id]);

/** Pide un permiso a nombre de `quien` y devuelve la solicitud creada. */
async function crear(quien, cuerpo = permiso()) {
  const r = await pedir(quien, 'POST', '/rh/solicitudes', cuerpo);
  assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
  return r.body.solicitud;
}

const visto = (quien, id, decision = 'aprobar', motivo) =>
  pedir(quien, 'PATCH', `/rh/solicitudes/${id}/visto-bueno`, { decision, motivo_rechazo: motivo });
const resolver = (quien, id, decision = 'aprobar', motivo) =>
  pedir(quien, 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision, motivo_rechazo: motivo });
const cambiarEncargado = (quien, id, encargadoId) =>
  pedir(quien, 'PATCH', `/rh/solicitudes/${id}/encargado`, { encargado_id: encargadoId });
const guardarDatos = (quien, persona, cuerpo) =>
  pedir(quien, 'PATCH', `/rh/vacaciones/empleados/${cuentas[persona].id}/datos`, cuerpo);

const fila = async (id) => (await query('SELECT * FROM rh_solicitudes WHERE id = ?', [id]))[0];

/** Ejecuta `accion` y devuelve los avisos que generó a las cuentas de prueba: `[{ clave, mensaje, ruta }]`. */
async function avisosDe(accion) {
  const simulacro = mock.method(NotificacionModel, 'crear', async () => {});
  try {
    await accion();
    const claves = new Map(Object.entries(cuentas).map(([clave, c]) => [c.id, clave]));
    return simulacro.mock.calls
      .map((llamada) => llamada.arguments[0])
      .filter((a) => claves.has(a.usuarioId))
      .map((a) => ({ clave: claves.get(a.usuarioId), mensaje: a.mensaje, ruta: a.ruta }));
  } finally {
    simulacro.mock.restore();
  }
}

const destinatarios = (avisos) => avisos.map((a) => a.clave).sort();

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await nuevaCuenta('administrador', 'administrador', null);
  await nuevaCuenta('rh', 'administrativo', 'rh');
  await nuevaCuenta('jefeRh', 'administrativo', 'rh');
  await nuevaCuenta('jefe', 'contador', 'empleado');
  await nuevaCuenta('otroJefe', 'contador', 'empleado');
  await nuevaCuenta('ana', 'auxiliar', 'empleado');
  await nuevaCuenta('beto', 'auxiliar', 'empleado');
  await nuevaCuenta('sinModulo', 'contador', null);
  await fijarEncargado('ana', 'jefe');
  // 163: estas pruebas parten de áreas sin encargado; el que hubiera se devuelve al terminar.
  areasConClave = await query('SELECT id, encargado_id FROM rh_areas WHERE clave IS NOT NULL');
  await query('UPDATE rh_areas SET encargado_id = NULL WHERE clave IS NOT NULL');
  await query("INSERT INTO rh_areas (nombre) VALUES ('zz_test_nominas'), (?), ('zz_test_privada')", [AREA_LARGA]);
});

after(async () => {
  for (const a of areasConClave) await query('UPDATE rh_areas SET encargado_id = ? WHERE id = ?', [a.encargado_id, a.id]);
  for (const c of Object.values(cuentas)) {
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [c.id]);
  }
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('la campana sabe qué pantalla abrir (158)', () => {
  const avisosDeCampana = async (quien) => (await pedir(quien, 'GET', '/notificaciones')).body.notificaciones;

  test('el aviso guarda su ruta y GET /notificaciones la devuelve', async () => {
    await crear('ana');
    const alJefe = (await avisosDeCampana('jefe')).find((n) => n.mensaje.includes(cuentas.ana.nombre));
    assert.strictEqual(alJefe.ruta, '/rh/mis-solicitudes?tab=autorizar');
    await crear('beto');
    const aRh = (await avisosDeCampana('rh')).find((n) => n.mensaje.includes(cuentas.beto.nombre));
    assert.strictEqual(aRh.ruta, '/rh/aprobaciones');
  });

  test('un aviso sin ruta la trae en null, y la migración se repite sin perder las guardadas', async () => {
    await NotificacionModel.crear({ usuarioId: cuentas.otroJefe.id, casoId: null, mensaje: 'zz_test_ sin ruta' });
    await NotificacionModel.crear({ usuarioId: cuentas.otroJefe.id, casoId: null, mensaje: 'zz_test_ con ruta', ruta: '/rh/aprobaciones' });
    await seedDatabase({ cuentasDemo: false });
    const avisos = await avisosDeCampana('otroJefe');
    assert.strictEqual(avisos.find((n) => n.mensaje === 'zz_test_ sin ruta').ruta, null);
    assert.strictEqual(avisos.find((n) => n.mensaje === 'zz_test_ con ruta').ruta, '/rh/aprobaciones');
  });
});

describe('migración (156 y 157)', () => {
  test('se puede repetir y deja las columnas y las llaves', async () => {
    await seedDatabase({ cuentasDemo: false });
    await seedDatabase({ cuentasDemo: false });
    const columnas = await query(
      `SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME) AS c FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME IN ('area', 'encargado_id', 'encargado_resuelto_en')
          AND TABLE_NAME IN ('usuarios', 'rh_solicitudes') ORDER BY c`,
    );
    assert.deepStrictEqual(
      columnas.map((f) => f.c),
      ['rh_solicitudes.encargado_id', 'rh_solicitudes.encargado_resuelto_en', 'usuarios.area', 'usuarios.encargado_id'],
    );
    const llaves = await query(
      `SELECT TABLE_NAME AS t, DELETE_RULE AS regla FROM information_schema.REFERENTIAL_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME IN ('fk_usuarios_encargado', 'fk_rh_solicitudes_encargado')`,
    );
    assert.strictEqual(llaves.length, 2);
    assert.ok(llaves.every((l) => l.regla === 'SET NULL'));
  });
});

describe('crear con encargado', () => {
  test('copia el encargado, trae área y nombres, y avisa solo al encargado', async () => {
    await query("UPDATE usuarios SET area = 'zz_test_fiscal' WHERE id = ?", [cuentas.ana.id]);
    let s;
    const avisos = await avisosDe(async () => {
      s = await crear('ana');
    });
    assert.strictEqual(s.paso, 'encargado');
    assert.strictEqual(s.encargado_id, cuentas.jefe.id);
    assert.strictEqual(s.nombre_encargado, cuentas.jefe.nombre);
    assert.strictEqual(s.encargado_resuelto_en, null);
    assert.strictEqual(s.nombre_solicitante, cuentas.ana.nombre);
    assert.strictEqual(s.area, 'zz_test_fiscal');
    assert.deepStrictEqual(destinatarios(avisos), ['jefe']);
    assert.strictEqual(avisos[0].ruta, '/rh/mis-solicitudes?tab=autorizar');
    assert.doesNotMatch(avisos[0].mensaje, /Descripción reservada|salud/i);

    for (const [quien, ruta] of [
      ['ana', '/rh/solicitudes/mias'],
      ['rh', '/rh/solicitudes?estado=pendiente'],
      ['jefe', '/rh/solicitudes/mi-equipo?estado=pendiente'],
    ]) {
      const r = await pedir(quien, 'GET', ruta);
      const vista = r.body.solicitudes.find((x) => x.id === s.id);
      assert.deepStrictEqual(
        [vista.paso, vista.area, vista.nombre_solicitante, vista.nombre_encargado],
        ['encargado', 'zz_test_fiscal', cuentas.ana.nombre, cuentas.jefe.nombre],
        ruta,
      );
    }
  });

  test('las vacaciones también pasan por el encargado', async () => {
    await query('UPDATE usuarios SET fecha_ingreso = ? WHERE id = ?', [enDias(-800), cuentas.ana.id]);
    let lunes = 7;
    while (new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + lunes).getDay() !== 1) lunes += 1;
    const s = await crear('ana', { tipo: 'vacaciones', fecha_inicio: enDias(lunes), fecha_fin: enDias(lunes) });
    assert.strictEqual(s.paso, 'encargado');
    assert.strictEqual(s.encargado_id, cuentas.jefe.id);
  });

  test('sin encargado va directo a RH y avisa a RH, no a quien la pidió', async () => {
    let s;
    const avisos = await avisosDe(async () => {
      s = await crear('beto');
    });
    assert.strictEqual(s.paso, 'rh');
    assert.strictEqual(s.encargado_id, null);
    assert.deepStrictEqual(destinatarios(avisos), ['administrador', 'jefeRh', 'rh']);
    assert.ok(avisos.every((a) => a.ruta === '/rh/aprobaciones'));
    const propias = await avisosDe(() => crear('rh'));
    assert.deepStrictEqual(destinatarios(propias), ['administrador', 'jefeRh']);
  });

  test('un encargado sin acceso al módulo o borrado no se copia: va directo a RH', async () => {
    await fijarEncargado('beto', 'sinModulo');
    const s = await crear('beto');
    assert.strictEqual(s.paso, 'rh');
    assert.strictEqual(s.encargado_id, null);

    const temporal = await crearUsuarioDePrueba('contador');
    await darRolRh(temporal.id, 'empleado');
    await query('UPDATE usuarios SET encargado_id = ? WHERE id = ?', [temporal.id, cuentas.beto.id]);
    const esperando = await crear('beto');
    assert.strictEqual(esperando.paso, 'encargado');
    await query('DELETE FROM usuarios WHERE id = ?', [temporal.id]);
    const r = await pedir('beto', 'GET', '/rh/solicitudes/mias');
    assert.strictEqual(r.body.solicitudes.find((x) => x.id === esperando.id).paso, 'rh');
    await fijarEncargado('beto', null);
  });
});

describe('visto bueno', () => {
  test('quien no es el encargado guardado recibe el mismo 404 que con una inexistente', async () => {
    const s = await crear('ana');
    const inexistente = await visto('otroJefe', 999999999);
    assert.strictEqual(inexistente.statusCode, 404);
    for (const quien of ['otroJefe', 'ana', 'rh', 'administrador']) {
      for (const decision of ['aprobar', 'rechazar']) {
        const r = await visto(quien, s.id, decision, 'No');
        assert.strictEqual(r.statusCode, 404, `${quien} ${decision}`);
        assert.deepStrictEqual(r.body, inexistente.body);
      }
    }
    assert.strictEqual((await fila(s.id)).encargado_resuelto_en, null);
  });

  test('un encargado empleado no puede resolver ni ver las solicitudes ajenas', async () => {
    const s = await crear('ana');
    assert.strictEqual((await resolver('jefe', s.id)).statusCode, 403);
    assert.strictEqual((await pedir('jefe', 'GET', '/rh/solicitudes?estado=pendiente')).statusCode, 403);
    assert.strictEqual((await cambiarEncargado('jefe', s.id, null)).statusCode, 403);
    assert.strictEqual((await pedir('jefe', 'GET', '/rh/vacaciones/empleados')).statusCode, 403);
    const equipo = await pedir('jefe', 'GET', '/rh/solicitudes/mi-equipo?estado=pendiente');
    assert.strictEqual(equipo.body.es_encargado, true);
    assert.ok(equipo.body.solicitudes.every((x) => x.encargado_id === cuentas.jefe.id));
  });

  test('mientras espera al encargado, RH no aprueba ni rechaza (409)', async () => {
    const s = await crear('ana');
    for (const quien of ['rh', 'administrador']) {
      for (const decision of ['aprobar', 'rechazar']) {
        const r = await resolver(quien, s.id, decision, 'No');
        assert.strictEqual(r.statusCode, 409, `${quien} ${decision}`);
      }
    }
    assert.strictEqual((await fila(s.id)).estado, 'pendiente');
  });

  test('al autorizar sigue pendiente en RH, avisa a RH y a quien pidió, y RH la aprueba', async () => {
    const s = await crear('ana');
    let r;
    const avisos = await avisosDe(async () => {
      r = await visto('jefe', s.id);
    });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.solicitud.estado, 'pendiente');
    assert.strictEqual(r.body.solicitud.paso, 'rh');
    assert.match(r.body.solicitud.encargado_resuelto_en, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    assert.deepStrictEqual(destinatarios(avisos), ['administrador', 'ana', 'jefeRh', 'rh']);
    assert.match(avisos.find((a) => a.clave === 'ana').mensaje, /Falta la aprobación de Recursos Humanos/);
    assert.doesNotMatch(avisos.map((a) => a.mensaje).join(' '), /Descripción reservada|salud/i);
    assert.strictEqual((await visto('jefe', s.id)).statusCode, 409);
    assert.strictEqual((await visto('jefe', s.id, 'rechazar', 'Tarde')).statusCode, 409);

    const final = await resolver('rh', s.id);
    assert.strictEqual(final.statusCode, 200);
    assert.deepStrictEqual(
      [final.body.solicitud.estado, final.body.solicitud.paso, final.body.solicitud.resuelto_por],
      ['aprobada', null, cuentas.rh.id],
    );
  });

  test('rechazar exige motivo y la deja rechazada por el encargado', async () => {
    const s = await crear('ana');
    assert.strictEqual((await visto('jefe', s.id, 'rechazar')).statusCode, 400);
    assert.strictEqual((await visto('jefe', s.id, 'rechazar', 'x'.repeat(501))).statusCode, 400);
    assert.strictEqual((await visto('jefe', s.id, 'quizá')).statusCode, 400);
    let r;
    const avisos = await avisosDe(async () => {
      r = await visto('jefe', s.id, 'rechazar', 'Hay cierre');
    });
    assert.strictEqual(r.statusCode, 200);
    const x = r.body.solicitud;
    assert.deepStrictEqual(
      [x.estado, x.paso, x.resuelto_por, x.motivo_rechazo, x.encargado_resuelto_en],
      ['rechazada', null, cuentas.jefe.id, 'Hay cierre', null],
    );
    assert.deepStrictEqual(destinatarios(avisos), ['ana']);
    const historial = await pedir('jefe', 'GET', '/rh/solicitudes/mi-equipo?estado=historial');
    assert.ok(historial.body.solicitudes.some((v) => v.id === s.id));
  });

  test('el UPDATE de resolver tampoco deja pasar a RH mientras espera al encargado', async () => {
    const s = await crear('ana');
    const cuando = '2026-12-22 10:00:00';
    assert.strictEqual(await RhModel.resolverPendiente(s.id, cuentas.rh.id, 'aprobada', null, cuando), false);
    assert.strictEqual((await fila(s.id)).estado, 'pendiente');
    assert.strictEqual(await RhModel.resolverPendiente(s.id, cuentas.jefe.id, 'aprobada', null, cuando), true);
  });

  test('con dos respuestas a la vez solo una gana', async () => {
    for (let i = 0; i < 3; i += 1) {
      const s = await crear('ana');
      const [a, b] = await Promise.all([visto('jefe', s.id), visto('jefe', s.id, 'rechazar', 'No')]);
      assert.deepStrictEqual([a.statusCode, b.statusCode].sort(), [200, 409]);
      const guardada = await fila(s.id);
      assert.strictEqual(guardada.estado, a.statusCode === 200 ? 'pendiente' : 'rechazada');
      assert.strictEqual(guardada.encargado_resuelto_en !== null, a.statusCode === 200);
    }
  });

  test('un encargado que además es RH resuelve de una sola vez, por cualquiera de las dos rutas', async () => {
    await fijarEncargado('beto', 'jefeRh');
    try {
      const porVisto = await crear('beto');
      let r;
      const avisos = await avisosDe(async () => {
        r = await visto('jefeRh', porVisto.id);
      });
      const porResolver = await crear('beto');
      const r2 = await resolver('jefeRh', porResolver.id);
      for (const respuesta of [r, r2]) {
        assert.strictEqual(respuesta.statusCode, 200, JSON.stringify(respuesta.body));
        const x = respuesta.body.solicitud;
        assert.deepStrictEqual([x.estado, x.paso, x.resuelto_por], ['aprobada', null, cuentas.jefeRh.id]);
        assert.ok(x.encargado_resuelto_en);
        assert.ok(x.resuelto_en);
      }
      assert.deepStrictEqual(destinatarios(avisos), ['beto']);
    } finally {
      await fijarEncargado('beto', null);
    }
  });

  test('el saldo de vacaciones se revisa en la aprobación final', async () => {
    await query('UPDATE usuarios SET fecha_ingreso = ? WHERE id = ?', [enDias(-800), cuentas.beto.id]);
    let lunes = 7;
    while (new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + lunes).getDay() !== 1) lunes += 1;
    const pedirVacaciones = (semana) =>
      crear('beto', { tipo: 'vacaciones', fecha_inicio: enDias(lunes + 7 * semana), fecha_fin: enDias(lunes + 7 * semana) });
    await fijarEncargado('beto', 'jefeRh');
    const porEncargadoRh = await pedirVacaciones(0);
    await fijarEncargado('beto', 'jefe');
    const porEmpleado = await pedirVacaciones(1);
    await fijarEncargado('beto', null);
    await query('UPDATE usuarios SET fecha_ingreso = NULL WHERE id = ?', [cuentas.beto.id]);

    const r = await visto('jefeRh', porEncargadoRh.id);
    assert.strictEqual(r.statusCode, 409);
    assert.match(r.body.mensaje, /saldo/);
    assert.strictEqual((await fila(porEncargadoRh.id)).encargado_resuelto_en, null);
    assert.strictEqual((await visto('jefe', porEmpleado.id)).statusCode, 200);
    assert.strictEqual((await resolver('rh', porEmpleado.id)).statusCode, 409);
  });

  test('si el aviso falla, el visto bueno se queda guardado', async () => {
    const s = await crear('ana');
    const restaurar = bitacora.configurarSalida(() => {});
    const simulacro = mock.method(NotificacionModel, 'crear', async () => {
      throw new Error('falla simulada');
    });
    try {
      assert.strictEqual((await visto('jefe', s.id)).statusCode, 200);
    } finally {
      simulacro.mock.restore();
      restaurar();
    }
    assert.ok((await fila(s.id)).encargado_resuelto_en);
  });
});

describe('mi equipo', () => {
  test('separa pendientes (antiguas primero) e historial (recientes primero) y pide un estado', async () => {
    assert.strictEqual((await pedir('jefe', 'GET', '/rh/solicitudes/mi-equipo')).statusCode, 400);
    assert.strictEqual((await pedir('jefe', 'GET', '/rh/solicitudes/mi-equipo?estado=x')).statusCode, 400);
    assert.strictEqual((await pedir('sinModulo', 'GET', '/rh/solicitudes/mi-equipo?estado=pendiente')).statusCode, 403);
    const ids = async (estado) =>
      (await pedir('jefe', 'GET', `/rh/solicitudes/mi-equipo?estado=${estado}`)).body.solicitudes.map((x) => x.id);
    const pendientes = await ids('pendiente');
    const historial = await ids('historial');
    assert.ok(pendientes.length > 1 && historial.length > 1);
    assert.deepStrictEqual(pendientes, [...pendientes].sort((a, b) => a - b));
    assert.deepStrictEqual(historial, [...historial].sort((a, b) => b - a));
    assert.ok(pendientes.every((id) => !historial.includes(id)));
  });

  test('quien no tiene personas ni solicitudes a su cargo no es encargado', async () => {
    const r = await pedir('otroJefe', 'GET', '/rh/solicitudes/mi-equipo?estado=pendiente');
    assert.deepStrictEqual(r.body, { solicitudes: [], es_encargado: false });
  });
});

describe('cambiar el encargado de una solicitud', () => {
  test('RH la reasigna y avisa al nuevo; null la pasa a RH', async () => {
    const s = await crear('ana');
    let r;
    const avisos = await avisosDe(async () => {
      r = await cambiarEncargado('rh', s.id, cuentas.otroJefe.id);
    });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.solicitud.encargado_id, cuentas.otroJefe.id);
    assert.deepStrictEqual(destinatarios(avisos), ['otroJefe']);
    assert.strictEqual((await visto('jefe', s.id)).statusCode, 404);

    let directo;
    const avisosRh = await avisosDe(async () => {
      directo = await cambiarEncargado('rh', s.id, null);
    });
    assert.strictEqual(directo.body.solicitud.paso, 'rh');
    assert.strictEqual(directo.body.solicitud.encargado_id, null);
    assert.deepStrictEqual(destinatarios(avisosRh), ['administrador', 'jefeRh', 'rh']);
    assert.strictEqual((await cambiarEncargado('rh', s.id, cuentas.jefe.id)).statusCode, 409);
  });

  test('rechaza la propia, hacia quien la pidió, inválidos e inexistentes', async () => {
    const s = await crear('ana');
    for (const invalido of [cuentas.ana.id, cuentas.sinModulo.id, 999999999, 0, 'x', undefined]) {
      const r = await cambiarEncargado('rh', s.id, invalido);
      assert.strictEqual(r.statusCode, 400, String(invalido));
    }
    assert.strictEqual((await fila(s.id)).encargado_id, cuentas.jefe.id);
    assert.strictEqual((await cambiarEncargado('rh', 999999999, null)).statusCode, 404);

    await fijarEncargado('rh', 'jefe');
    try {
      const propia = await crear('rh');
      assert.strictEqual((await cambiarEncargado('rh', propia.id, null)).statusCode, 403);
      assert.strictEqual((await fila(propia.id)).encargado_id, cuentas.jefe.id);
    } finally {
      await fijarEncargado('rh', null);
    }

    await visto('jefe', s.id);
    assert.strictEqual((await cambiarEncargado('rh', s.id, cuentas.otroJefe.id)).statusCode, 409);
  });
});

describe('datos de la persona', () => {
  test('RH guarda área y encargado; las solicitudes ya hechas no cambian', async () => {
    const s = await crear('ana');
    const r = await guardarDatos('rh', 'ana', { area: '  zz_test_nominas  ', encargado_id: cuentas.otroJefe.id });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.ok(r.body.mensaje);
    const [persona] = await query('SELECT area, encargado_id FROM usuarios WHERE id = ?', [cuentas.ana.id]);
    assert.deepStrictEqual({ ...persona }, { area: 'zz_test_nominas', encargado_id: cuentas.otroJefe.id });
    assert.strictEqual((await fila(s.id)).encargado_id, cuentas.jefe.id);

    assert.strictEqual((await guardarDatos('rh', 'ana', { area: '   ', encargado_id: null })).statusCode, 200);
    const [vacia] = await query('SELECT area, encargado_id FROM usuarios WHERE id = ?', [cuentas.ana.id]);
    assert.deepStrictEqual({ ...vacia }, { area: null, encargado_id: null });
    await fijarEncargado('ana', 'jefe');
  });

  test('rechaza datos inválidos, a sí mismo y personas fuera del módulo', async () => {
    const malos = [
      { area: 'x'.repeat(81), encargado_id: null },
      { area: 5, encargado_id: null },
      { area: null },
      { encargado_id: null },
      { area: null, encargado_id: cuentas.ana.id },
      { area: null, encargado_id: cuentas.sinModulo.id },
      { area: null, encargado_id: '3' },
    ];
    for (const cuerpo of malos) {
      assert.strictEqual((await guardarDatos('rh', 'ana', cuerpo)).statusCode, 400, JSON.stringify(cuerpo));
    }
    assert.strictEqual((await guardarDatos('rh', 'sinModulo', { area: null, encargado_id: null })).statusCode, 404);
    assert.strictEqual((await guardarDatos('ana', 'ana', { area: null, encargado_id: null })).statusCode, 403);
    assert.strictEqual((await guardarDatos('rh', 'ana', { area: AREA_LARGA, encargado_id: cuentas.jefe.id })).statusCode, 200);
  });

  test('la lista de personas trae el área y el encargado que resulta, con su origen', async () => {
    await query('INSERT INTO contador_auxiliar (contador_id, auxiliar_id, asignado_en) VALUES (?, ?, NOW()), (?, ?, NOW())', [
      cuentas.otroJefe.id,
      cuentas.beto.id,
      cuentas.otroJefe.id,
      cuentas.ana.id,
    ]);
    const lista = async () => {
      const r = await pedir('rh', 'GET', '/rh/vacaciones/empleados');
      return (clave) => r.body.empleados.find((e) => e.id === cuentas[clave].id);
    };
    let de = await lista();
    assert.strictEqual(de('ana').area, AREA_LARGA);
    assert.strictEqual(de('ana').encargado_id, cuentas.jefe.id);
    assert.deepStrictEqual(de('ana').encargado, {
      id: cuentas.jefe.id,
      nombre: cuentas.jefe.nombre,
      origen: 'manual',
      con_acceso: true,
    });
    assert.deepStrictEqual(de('beto').encargado, {
      id: cuentas.otroJefe.id,
      nombre: cuentas.otroJefe.nombre,
      origen: 'contador',
      con_acceso: true,
    });
    assert.strictEqual(de('beto').encargado_id, null);

    await query("DELETE FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'rh'", [cuentas.otroJefe.id]);
    try {
      de = await lista();
      assert.strictEqual(de('beto').encargado.con_acceso, false);
    } finally {
      await darRolRh(cuentas.otroJefe.id, 'empleado');
    }
  });
});

describe('bitácora', () => {
  test('visto bueno, cambio de encargado y datos quedan sin descripción, motivos ni área', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    try {
      const s = await crear('ana');
      await cambiarEncargado('rh', s.id, cuentas.otroJefe.id);
      await visto('otroJefe', s.id, 'rechazar', 'Razón privada');
      await guardarDatos('rh', 'ana', { area: 'zz_test_privada', encargado_id: cuentas.jefe.id });
    } finally {
      restaurar();
    }
    const texto = lineas.join('\n');
    for (const evento of ['rh_visto_bueno', 'rh_encargado_cambiado', 'rh_datos_persona']) {
      assert.match(texto, new RegExp(evento));
    }
    assert.doesNotMatch(texto, /Descripción reservada|Razón privada|zz_test_privada|salud/);
  });
});
