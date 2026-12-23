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
 * Rebanada 163: áreas, encargado automático, aprobación de un administrador y equipos.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`; el encargado de las áreas con
 * clave se presta a las cuentas de prueba y se devuelve al terminar.
 */

let servidor;
const cuentas = {};
const tokens = {};
const areas = {};
let originales = [];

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

async function nuevaCuenta(clave, rolGeneral, rolRh) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
  if (rolRh) {
    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', ?)", [cuentas[clave].id, rolRh]);
  }
  tokens[clave] = await iniciarSesion(servidor.puerto, cuentas[clave].correo, cuentas[clave].password);
}

const idDe = (clave) => (clave ? cuentas[clave].id : null);
const fijarManual = (persona, encargado) =>
  query('UPDATE usuarios SET encargado_id = ? WHERE id = ?', [idDe(encargado), idDe(persona)]);
const fijarArea = (persona, area) => query('UPDATE usuarios SET area = ? WHERE id = ?', [area, idDe(persona)]);
const encargadoDeArea = (area, encargado) =>
  query('UPDATE rh_areas SET encargado_id = ? WHERE id = ?', [idDe(encargado), areas[area].id]);
const apoyaA = async (auxiliar, ...contadores) => {
  await query('DELETE FROM contador_auxiliar WHERE auxiliar_id = ?', [idDe(auxiliar)]);
  for (const contador of contadores) {
    await query('INSERT INTO contador_auxiliar (contador_id, auxiliar_id, asignado_en) VALUES (?, ?, NOW())', [
      idDe(contador),
      idDe(auxiliar),
    ]);
  }
};

async function crear(quien, cuerpo = permiso()) {
  const r = await pedir(quien, 'POST', '/rh/solicitudes', cuerpo);
  assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
  return r.body.solicitud;
}

const visto = (quien, id, decision = 'aprobar') =>
  pedir(quien, 'PATCH', `/rh/solicitudes/${id}/visto-bueno`, { decision, motivo_rechazo: 'No' });
const resolver = (quien, id, decision = 'aprobar') =>
  pedir(quien, 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision, motivo_rechazo: 'No' });
const fila = async (id) => (await query('SELECT * FROM rh_solicitudes WHERE id = ?', [id]))[0];
const areaEnBd = async (id) => (await query('SELECT * FROM rh_areas WHERE id = ?', [id]))[0];

const personaEnLista = async (clave) => {
  const r = await pedir('rh', 'GET', '/rh/vacaciones/empleados');
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  return r.body.empleados.find((e) => e.id === idDe(clave));
};

const resumen = (e) => (e.encargado ? [e.encargado.id, e.encargado.origen, e.encargado.con_acceso] : null);
const de = (clave, origen, conAcceso = true) => [idDe(clave), origen, conAcceso];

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

async function areaDeClave(clave) {
  return (await query('SELECT id, nombre, encargado_id, clave FROM rh_areas WHERE clave = ?', [clave]).catch(() => []))[0];
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  for (const [clave, general, rh] of [
    ['admin', 'administrador', null],
    ['admin2', 'administrador', null],
    ['rh', 'administrativo', 'rh'],
    ['jefeRh', 'administrativo', 'rh'],
    ['conta', 'contador', 'empleado'],
    ['otroConta', 'contador', 'empleado'],
    ['jefaConta', 'contador', 'empleado'],
    ['jefaSis', 'usuarios_de_sistema', 'empleado'],
    ['jefaArea', 'administrativo', 'empleado'],
    ['aux', 'auxiliar', 'empleado'],
    ['aux2', 'auxiliar', 'empleado'],
    ['deArea', 'administrativo', 'empleado'],
    ['sistemas', 'usuarios_de_sistema', 'empleado'],
    ['suelta', 'recepcionista', 'empleado'],
    ['sinModulo', 'contador', null],
  ]) {
    await nuevaCuenta(clave, general, rh);
  }
  areas.contabilidad = await areaDeClave('contabilidad');
  areas.sistemas = await areaDeClave('sistemas');
  originales = [areas.contabilidad, areas.sistemas].filter(Boolean);
  if (originales.length === 2) {
    await encargadoDeArea('contabilidad', 'jefaConta');
    await encargadoDeArea('sistemas', 'jefaSis');
    const insertada = await query('INSERT INTO rh_areas (nombre, encargado_id) VALUES (?, ?)', ['zz_test_area', idDe('jefaArea')]);
    areas.propia = { id: insertada.insertId, nombre: 'zz_test_area' };
  }
});

after(async () => {
  for (const area of originales) {
    await query('UPDATE rh_areas SET nombre = ?, encargado_id = ? WHERE id = ?', [area.nombre, area.encargado_id, area.id]);
  }
  for (const c of Object.values(cuentas)) {
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [c.id]);
    await query('DELETE FROM contador_auxiliar WHERE auxiliar_id = ?', [c.id]);
  }
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('migración (163)', () => {
  test('crea rh_areas con las dos claves y la llave del encargado', async () => {
    const columnas = await query(
      `SELECT CONCAT(COLUMN_NAME, ' ', COLUMN_TYPE, ' ', IS_NULLABLE) AS c FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rh_areas' ORDER BY ORDINAL_POSITION`,
    );
    assert.deepStrictEqual(
      columnas.map((f) => f.c),
      ['id int(11) NO', 'nombre varchar(80) NO', 'encargado_id int(11) YES', 'clave varchar(20) YES'],
    );
    const [llave] = await query(
      `SELECT DELETE_RULE AS regla FROM information_schema.REFERENTIAL_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_rh_areas_encargado'`,
    );
    assert.strictEqual(llave.regla, 'SET NULL');
    assert.ok(areas.contabilidad && areas.sistemas);
  });

  test('repetirla no revive áreas, no pisa encargados y agrega las escritas en las cuentas', async () => {
    await query("UPDATE rh_areas SET nombre = 'zz_test_renombrada' WHERE nombre = 'Mantenimiento'");
    try {
      await fijarArea('deArea', 'zz_test_escrita');
      await seedDatabase({ cuentasDemo: false });
      await seedDatabase({ cuentasDemo: false });
      assert.strictEqual((await query("SELECT id FROM rh_areas WHERE nombre = 'Mantenimiento'")).length, 0);
      const escritas = await query("SELECT encargado_id, clave FROM rh_areas WHERE nombre = 'zz_test_escrita'");
      assert.deepStrictEqual(escritas.map((a) => ({ ...a })), [{ encargado_id: null, clave: null }]);
      assert.strictEqual((await areaEnBd(areas.contabilidad.id)).encargado_id, idDe('jefaConta'));
      assert.strictEqual((await areaEnBd(areas.propia.id)).encargado_id, idDe('jefaArea'));
    } finally {
      await query("UPDATE rh_areas SET nombre = 'Mantenimiento' WHERE nombre = 'zz_test_renombrada'");
      await fijarArea('deArea', null);
    }
  });
});

describe('encargado efectivo', () => {
  test('manual, luego el contador al que apoya, luego su área', async () => {
    await apoyaA('aux', 'conta');
    let e = await personaEnLista('aux');
    assert.deepStrictEqual(resumen(e), de('conta', 'contador'));
    assert.strictEqual(e.encargado.nombre, cuentas.conta.nombre);
    assert.deepStrictEqual([e.area, e.area_efectiva, e.encargado_id], [null, areas.contabilidad.nombre, null]);
    assert.strictEqual(e.requiere_administrador, false);
    assert.strictEqual('encargado_sugerido' in e, false);
    let s = await crear('aux');
    assert.deepStrictEqual([s.encargado_id, s.area, s.requiere_administrador], [idDe('conta'), areas.contabilidad.nombre, false]);

    await apoyaA('aux', 'otroConta');
    assert.strictEqual((await crear('aux')).encargado_id, idDe('otroConta'));

    await fijarManual('aux', 'jefeRh');
    e = await personaEnLista('aux');
    assert.deepStrictEqual(resumen(e), de('jefeRh', 'manual'));
    assert.strictEqual(e.encargado_id, idDe('jefeRh'));
    assert.deepStrictEqual([e.encargado_automatico.id, e.encargado_automatico.origen], [idDe('otroConta'), 'contador']);
    assert.strictEqual((await crear('aux')).encargado_id, idDe('jefeRh'));

    await fijarManual('aux', null);
    await apoyaA('aux');
    assert.deepStrictEqual(resumen(await personaEnLista('aux')), de('jefaConta', 'area'));
    s = await crear('aux');
    assert.strictEqual(s.encargado_id, idDe('jefaConta'));
  });

  test('con varios contadores gana el de menor id', async () => {
    await apoyaA('aux2', 'otroConta', 'conta');
    assert.strictEqual((await crear('aux2')).encargado_id, Math.min(idDe('conta'), idDe('otroConta')));
    await apoyaA('aux2');
  });

  test('el área por rol: contadores y auxiliares, sistemas, y ninguna para los demás; la escrita gana', async () => {
    assert.strictEqual((await crear('conta')).encargado_id, idDe('jefaConta'));
    const s = await crear('sistemas');
    assert.deepStrictEqual([s.encargado_id, s.area], [idDe('jefaSis'), areas.sistemas.nombre]);
    const suelta = await crear('suelta');
    assert.deepStrictEqual([suelta.paso, suelta.area, suelta.encargado_id], ['rh', null, null]);
    assert.strictEqual((await personaEnLista('suelta')).encargado, null);
    await fijarArea('conta', 'zz_test_area');
    try {
      const propia = await crear('conta');
      assert.deepStrictEqual([propia.encargado_id, propia.area], [idDe('jefaArea'), 'zz_test_area']);
    } finally {
      await fijarArea('conta', null);
    }
  });

  test('si quien resulta no tiene acceso al módulo va directo a RH, sin saltar al siguiente', async () => {
    await apoyaA('aux', 'sinModulo');
    try {
      const s = await crear('aux');
      assert.deepStrictEqual([s.paso, s.encargado_id], ['rh', null]);
      assert.deepStrictEqual(resumen(await personaEnLista('aux')), de('sinModulo', 'contador', false));
      const r = await pedir('aux', 'GET', '/rh/equipo');
      assert.strictEqual(r.body.encargado, null);
    } finally {
      await apoyaA('aux');
    }
  });

  test('una encargada de área no tiene encargado automático; el manual sí vale, y nadie es su propio encargado', async () => {
    await apoyaA('aux2', 'conta');
    const insertada = await query('INSERT INTO rh_areas (nombre, encargado_id) VALUES (?, ?)', ['zz_test_de_aux2', idDe('aux2')]);
    try {
      let e = await personaEnLista('aux2');
      assert.deepStrictEqual([e.encargado, e.requiere_administrador], [null, true]);
      assert.strictEqual((await crear('aux2')).paso, 'rh');
      await fijarManual('aux2', 'conta');
      e = await personaEnLista('aux2');
      assert.deepStrictEqual(resumen(e), de('conta', 'manual'));
      await fijarManual('aux2', 'aux2');
      assert.strictEqual((await personaEnLista('aux2')).encargado, null);
    } finally {
      await fijarManual('aux2', null);
      await apoyaA('aux2');
      await query('DELETE FROM rh_areas WHERE id = ?', [insertada.insertId]);
    }
  });
});

describe('la solicitud de una encargada de área la aprueba un administrador', () => {
  const esperaAdministrador = (r) => {
    assert.strictEqual(r.statusCode, 403, JSON.stringify(r.body));
    assert.match(r.body.mensaje, / sobre la aprobación: .*administrador/);
  };

  test('RH que no es administrador recibe 403 al aprobar y al rechazar; el administrador aprueba', async () => {
    const s = await crear('jefaArea');
    assert.deepStrictEqual([s.requiere_administrador, s.paso], [true, 'rh']);
    for (const decision of ['aprobar', 'rechazar']) esperaAdministrador(await resolver('rh', s.id, decision));
    assert.strictEqual((await fila(s.id)).estado, 'pendiente');
    const r = await resolver('admin', s.id);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.solicitud.estado, 'aprobada');
    const [guardado] = await query('SELECT pase_area FROM rh_solicitudes WHERE id = ?', [s.id]);
    assert.strictEqual(guardado.pase_area, null);
  });

  test('un encargado con edición en Aprobaciones que no es administrador solo da el visto bueno', async () => {
    await fijarManual('jefaArea', 'jefeRh');
    try {
      const s = await crear('jefaArea');
      let r;
      const avisos = await avisosDe(async () => {
        r = await visto('jefeRh', s.id);
      });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.deepStrictEqual([r.body.solicitud.estado, r.body.solicitud.paso], ['pendiente', 'rh']);
      assert.deepStrictEqual(destinatarios(avisos), ['admin', 'admin2', 'jefaArea']);
      assert.ok(avisos.every((a) => /Falta la aprobación de un administrador/.test(a.mensaje)));
      esperaAdministrador(await resolver('jefeRh', s.id));
      assert.strictEqual((await resolver('admin', s.id)).statusCode, 200);
    } finally {
      await fijarManual('jefaArea', null);
    }
  });

  test('si el encargado es administrador, su autorización la aprueba de una vez', async () => {
    await fijarManual('jefaArea', 'admin');
    try {
      const s = await crear('jefaArea');
      const r = await visto('admin', s.id);
      assert.strictEqual(r.body.solicitud.estado, 'aprobada', JSON.stringify(r.body));
    } finally {
      await fijarManual('jefaArea', null);
    }
  });

  test('un administrador que es encargado de área pide para sí: lo aprueba otro administrador', async () => {
    await encargadoDeArea('propia', 'admin');
    try {
      let s;
      const avisos = await avisosDe(async () => {
        s = await crear('admin');
      });
      assert.strictEqual(s.requiere_administrador, true);
      assert.deepStrictEqual(destinatarios(avisos), ['admin2']);
      assert.strictEqual((await resolver('admin', s.id)).statusCode, 403);
      assert.strictEqual((await resolver('admin2', s.id)).statusCode, 200);
    } finally {
      await encargadoDeArea('propia', 'jefaArea');
    }
  });

  test('los avisos de RH van solo a administradores con Aprobaciones', async () => {
    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', 'empleado')", [idDe('admin2')]);
    try {
      const avisos = await avisosDe(() => crear('jefaArea'));
      assert.deepStrictEqual(destinatarios(avisos), ['admin']);
      assert.match(avisos[0].mensaje, /Falta la aprobación de un administrador/);
      assert.strictEqual(avisos[0].ruta, '/rh/aprobaciones');
      assert.doesNotMatch(avisos[0].mensaje, /Descripción reservada|salud/i);
    } finally {
      await query("DELETE FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'rh'", [idDe('admin2')]);
    }
  });

  test('se calcula al consultar: si deja de ser encargada, RH ya puede aprobarla', async () => {
    const s = await crear('jefaArea');
    await encargadoDeArea('propia', null);
    try {
      assert.strictEqual((await resolver('rh', s.id)).statusCode, 200);
    } finally {
      await encargadoDeArea('propia', 'jefaArea');
    }
  });

  test('en carrera: el UPDATE tampoco deja aprobar a quien no es administrador, por ninguna de las dos rutas', async () => {
    const cuando = '2026-12-23 10:00:00';
    const directa = await crear('jefaArea');
    assert.strictEqual(await RhModel.resolverPendiente(directa.id, idDe('rh'), 'aprobada', null, cuando), false);
    assert.strictEqual(await RhModel.resolverPendiente(directa.id, idDe('rh'), 'rechazada', 'No', cuando), false);
    assert.strictEqual((await fila(directa.id)).estado, 'pendiente');

    await fijarManual('jefaArea', 'jefeRh');
    const conEncargado = await crear('jefaArea');
    // La lectura previa todavía no la ve como encargada (se volvió encargada entre la lectura y el UPDATE).
    const original = RhModel.buscarPorId;
    const simulacro = mock.method(RhModel, 'buscarPorId', async (id, ejecutar) => ({
      ...(await original(id, ejecutar)),
      requiere_administrador: false,
    }));
    try {
      assert.strictEqual((await resolver('rh', directa.id)).statusCode, 409);
      assert.strictEqual((await visto('jefeRh', conEncargado.id)).statusCode, 409);
    } finally {
      simulacro.mock.restore();
      await fijarManual('jefaArea', null);
    }
    for (const id of [directa.id, conEncargado.id]) assert.strictEqual((await fila(id)).estado, 'pendiente');
  });
});

describe('GET /rh/equipo', () => {
  test('mi encargado y mi gente, sin fechas, saldos ni otros equipos', async () => {
    await apoyaA('aux', 'conta');
    await query('UPDATE usuarios SET fecha_ingreso = ? WHERE id = ?', [enDias(-800), idDe('aux')]);
    try {
      const r = await pedir('conta', 'GET', '/rh/equipo');
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.deepStrictEqual(r.body, {
        encargado: { nombre: cuentas.jefaConta.nombre },
        requiere_administrador: false,
        personas: [{ id: idDe('aux'), nombre: cuentas.aux.nombre, area: areas.contabilidad.nombre }],
      });
      const equipo = await pedir('conta', 'GET', '/rh/solicitudes/mi-equipo?estado=pendiente');
      assert.strictEqual(equipo.body.es_encargado, true);

      const jefa = await pedir('jefaArea', 'GET', '/rh/equipo');
      assert.deepStrictEqual(jefa.body, { encargado: null, requiere_administrador: true, personas: [] });
      const nadie = await pedir('suelta', 'GET', '/rh/equipo');
      assert.deepStrictEqual(nadie.body, { encargado: null, requiere_administrador: false, personas: [] });
      assert.strictEqual((await pedir('sinModulo', 'GET', '/rh/equipo')).statusCode, 403);
    } finally {
      await apoyaA('aux');
      await query('UPDATE usuarios SET fecha_ingreso = NULL WHERE id = ?', [idDe('aux')]);
    }
  });
});

describe('áreas', () => {
  const listar = async () => {
    const r = await pedir('rh', 'GET', '/rh/areas');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    return r.body.areas;
  };

  test('la lista trae encargado, si tiene acceso y cuántas personas caen en cada área', async () => {
    await fijarArea('deArea', 'zz_test_area');
    try {
      const lista = await listar();
      assert.deepStrictEqual(
        lista.find((a) => a.id === areas.propia.id),
        {
          id: areas.propia.id,
          nombre: 'zz_test_area',
          clave: null,
          encargado_id: idDe('jefaArea'),
          nombre_encargado: cuentas.jefaArea.nombre,
          encargado_con_acceso: true,
          personas: 1,
        },
      );
      const conta = lista.find((a) => a.clave === 'contabilidad');
      assert.ok(conta.personas >= 5);
      await encargadoDeArea('propia', 'sinModulo');
      assert.strictEqual((await listar()).find((a) => a.id === areas.propia.id).encargado_con_acceso, false);
    } finally {
      await encargadoDeArea('propia', 'jefaArea');
      await fijarArea('deArea', null);
    }
  });

  test('agregar y editar validan nombre, repetido y encargado', async () => {
    const crearArea = (cuerpo, quien = 'rh') => pedir(quien, 'POST', '/rh/areas', cuerpo);
    for (const cuerpo of [
      { nombre: '   ', encargado_id: null },
      { nombre: 'zz_test_' + 'x'.repeat(73), encargado_id: null },
      { nombre: 5, encargado_id: null },
      { nombre: 'zz_test_otra' },
      { nombre: 'zz_test_otra', encargado_id: idDe('sinModulo') },
      { nombre: 'zz_test_otra', encargado_id: '3' },
    ]) {
      assert.strictEqual((await crearArea(cuerpo)).statusCode, 400, JSON.stringify(cuerpo));
    }
    assert.strictEqual((await crearArea({ nombre: 'ZZ_TEST_AREA', encargado_id: null })).statusCode, 409);
    assert.strictEqual((await crearArea({ nombre: 'zz_test_otra', encargado_id: null }, 'conta')).statusCode, 403);
    assert.strictEqual((await pedir('conta', 'GET', '/rh/areas')).statusCode, 403);
    const creada = await crearArea({ nombre: '  zz_test_nueva  ', encargado_id: idDe('conta') });
    assert.strictEqual(creada.statusCode, 201, JSON.stringify(creada.body));
    const nueva = (await listar()).find((a) => a.nombre === 'zz_test_nueva');
    assert.strictEqual(nueva.encargado_id, idDe('conta'));

    const editar = (id, cuerpo) => pedir('rh', 'PATCH', `/rh/areas/${id}`, cuerpo);
    assert.strictEqual((await editar(999999999, { nombre: 'zz_test_z', encargado_id: null })).statusCode, 404);
    assert.strictEqual((await editar(nueva.id, { nombre: 'zz_test_area', encargado_id: null })).statusCode, 409);
    assert.strictEqual((await editar(nueva.id, { nombre: '', encargado_id: null })).statusCode, 400);
    assert.strictEqual((await editar(nueva.id, { nombre: 'zz_test_nueva' })).statusCode, 400);
    await fijarArea('deArea', 'zz_test_nueva');
    try {
      assert.strictEqual((await editar(nueva.id, { nombre: 'zz_test_renovada', encargado_id: null })).statusCode, 200);
      const [persona] = await query('SELECT area FROM usuarios WHERE id = ?', [idDe('deArea')]);
      assert.strictEqual(persona.area, 'zz_test_renovada');
      assert.strictEqual((await areaEnBd(nueva.id)).encargado_id, null);

      const borrar = (id) => pedir('rh', 'DELETE', `/rh/areas/${id}`);
      assert.strictEqual((await borrar(nueva.id)).statusCode, 409);
      assert.strictEqual((await borrar(areas.contabilidad.id)).statusCode, 409);
      assert.strictEqual((await borrar(areas.sistemas.id)).statusCode, 409);
      // Quien ya no tiene el módulo no impide borrarla, y se queda sin área.
      await fijarArea('deArea', null);
      await fijarArea('sinModulo', 'zz_test_renovada');
      assert.strictEqual((await borrar(nueva.id)).statusCode, 200);
      const [sinAcceso] = await query('SELECT area FROM usuarios WHERE id = ?', [idDe('sinModulo')]);
      assert.strictEqual(sinAcceso.area, null);
      assert.strictEqual((await borrar(nueva.id)).statusCode, 404);
      await seedDatabase({ cuentasDemo: false });
      assert.strictEqual((await listar()).some((a) => a.nombre === 'zz_test_renovada'), false);
    } finally {
      await fijarArea('deArea', null);
    }
  });

  test('en los datos de la persona el área debe existir y se guarda con su nombre', async () => {
    const guardar = (area) =>
      pedir('rh', 'PATCH', `/rh/vacaciones/empleados/${idDe('deArea')}/datos`, { area, encargado_id: null });
    assert.strictEqual((await guardar('zz_test_no_existe')).statusCode, 400);
    assert.strictEqual((await guardar('  ZZ_TEST_AREA ')).statusCode, 200);
    const [persona] = await query('SELECT area FROM usuarios WHERE id = ?', [idDe('deArea')]);
    assert.strictEqual(persona.area, 'zz_test_area');
    assert.strictEqual((await guardar(null)).statusCode, 200);
  });

  test('la bitácora solo lleva ids', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    try {
      await pedir('rh', 'POST', '/rh/areas', { nombre: 'zz_test_privada', encargado_id: null });
      const { id } = (await listar()).find((a) => a.nombre === 'zz_test_privada');
      await pedir('rh', 'PATCH', `/rh/areas/${id}`, { nombre: 'zz_test_privada2', encargado_id: null });
      await pedir('rh', 'DELETE', `/rh/areas/${id}`);
    } finally {
      restaurar();
    }
    const texto = lineas.join('\n');
    for (const evento of ['rh_area_creada', 'rh_area_cambiada', 'rh_area_borrada']) assert.match(texto, new RegExp(evento));
    assert.doesNotMatch(texto, /privada/);
  });
});
