const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * Rebanada 144: ausencias de RH en «Mi Calendario» (`GET /juntas/ausencias`, solo lectura).
 * Privacidad: el servidor decide qué viaja. Requiere MariaDB (XAMPP, 3306). Solo crea y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
const pedir = (quien, ruta) => peticion(servidor.puerto, 'GET', ruta, undefined, tokens[quien]);

const RANGO = 'desde=2031-05-01&hasta=2031-05-31';
const RUTA = `/juntas/ausencias?${RANGO}`;
const MOTIVO_SECRETO = 'zz_test_motivo_privado';
const OBS_SECRETA = 'zz_test_observacion_de_salud';
const FOLIO_SECRETO = 'ZZ-FOLIO-9';

async function nuevaCuenta(clave, rolGeneral, rolRh) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
  if (rolRh) {
    await query(
      "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
      [cuentas[clave].id, rolRh],
    );
  }
  tokens[clave] = await iniciarSesion(servidor.puerto, cuentas[clave].correo, cuentas[clave].password);
}

const solicitud = (quien, tipo, inicio, fin, estado, horas = [null, null]) =>
  query(
    `INSERT INTO rh_solicitudes (usuario_id, tipo, fecha_inicio, fecha_fin, hora_inicio, hora_fin, motivo, estado, dias_habiles)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [cuentas[quien].id, tipo, inicio, fin, horas[0], horas[1], MOTIVO_SECRETO, estado],
  );

const incapacidad = (quien, inicio, fin) =>
  query(
    `INSERT INTO rh_incapacidades (usuario_id, tipo, fecha_inicio, fecha_fin, folio, observaciones)
     VALUES (?, 'riesgo_trabajo', ?, ?, ?, ?)`,
    [cuentas[quien].id, inicio, fin, FOLIO_SECRETO, OBS_SECRETA],
  );

const idsDePrueba = () => new Set(Object.values(cuentas).map((c) => c.id));
/** Solo las ausencias de las cuentas de esta prueba (la base puede traer otras). */
const propias = (r) => r.body.ausencias.filter((a) => idsDePrueba().has(a.persona.id));
/** Abre, una por una, las agendas de quienes tienen ausencias en esta prueba y junta lo recibido (reglas de detalle). */
async function pedirAgendas(quien, rango = RANGO) {
  const respuestas = await Promise.all(
    ['ana', 'beto', 'celia'].map((de) => pedir(quien, `/juntas/ausencias?${rango}&usuario_id=${cuentas[de].id}`)),
  );
  for (const r of respuestas) assert.strictEqual(r.statusCode, 200, quien);
  return { body: { ausencias: respuestas.flatMap((r) => r.body.ausencias) } };
}
const deQuien = (r, quien) => propias(r).filter((a) => a.persona.id === cuentas[quien].id);

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await nuevaCuenta('rh', 'administrativo', 'rh');
  await nuevaCuenta('rhSinSalud', 'administrativo', 'rh');
  await nuevaCuenta('rhSinCalendario', 'administrativo', 'rh');
  await nuevaCuenta('ana', 'auxiliar', 'empleado');
  await nuevaCuenta('beto', 'contador', 'empleado');
  await nuevaCuenta('celia', 'contador', 'empleado');
  await nuevaCuenta('contadorSinRh', 'contador', null);
  await nuevaCuenta('auxiliarSinRh', 'auxiliar', null);
  await nuevaCuenta('recepcion', 'recepcionista', null);
  await nuevaCuenta('admin', 'administrador', null);
  await nuevaCuenta('sistema', 'usuarios_de_sistema', null);

  await solicitud('ana', 'vacaciones', '2031-05-12', '2031-05-16', 'aprobada');
  await solicitud('beto', 'permiso', '2031-05-20', '2031-05-20', 'aprobada', ['09:00:00', '11:30:00']);
  await solicitud('ana', 'permiso', '2031-05-21', '2031-05-21', 'pendiente');
  await solicitud('beto', 'vacaciones', '2031-05-22', '2031-05-23', 'rechazada');
  await solicitud('beto', 'permiso', '2031-05-26', '2031-05-26', 'cancelada');
  await incapacidad('celia', '2031-05-05', '2031-05-07');

  await query(
    "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', 'incapacidades', 'sin_acceso') ON DUPLICATE KEY UPDATE nivel = 'sin_acceso'",
    [cuentas.rhSinSalud.id],
  );
  await query(
    "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', 'calendario_ausencias', 'sin_acceso') ON DUPLICATE KEY UPDATE nivel = 'sin_acceso'",
    [cuentas.rhSinCalendario.id],
  );
});

after(async () => {
  const ids = Object.values(cuentas).map((c) => c.id);
  const marcas = ids.map(() => '?').join(', ');
  await query(`DELETE FROM rh_incapacidades WHERE usuario_id IN (${marcas})`, ids);
  await query(`DELETE FROM rh_solicitudes WHERE usuario_id IN (${marcas})`, ids);
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('acceso', () => {
  test('sin token 401; todos los roles con calendario la consultan (como GET /juntas)', async () => {
    assert.strictEqual((await peticion(servidor.puerto, 'GET', RUTA)).statusCode, 401);
    for (const quien of ['admin', 'contadorSinRh', 'auxiliarSinRh', 'recepcion', 'rh', 'ana', 'sistema']) {
      assert.strictEqual((await pedir(quien, RUTA)).statusCode, 200, quien);
      assert.strictEqual((await pedir(quien, `/juntas?${RANGO}`)).statusCode, 200, `${quien} juntas`);
    }
  });

  test('la ruta no la captura /juntas/:id', async () => {
    const r = await pedir('contadorSinRh', RUTA);
    assert.ok(Array.isArray(r.body.ausencias));
    assert.strictEqual(r.body.junta, undefined);
  });
});

describe('validación del rango', () => {
  test('rango ausente, mal escrito, invertido, demasiado largo o fuera de años da 400 con mensaje de tres partes', async () => {
    for (const ruta of [
      '/juntas/ausencias',
      '/juntas/ausencias?desde=2031-05-01',
      '/juntas/ausencias?hasta=2031-05-31',
      '/juntas/ausencias?desde=2031-5-01&hasta=2031-05-31',
      '/juntas/ausencias?desde=2031-02-30&hasta=2031-03-01',
      '/juntas/ausencias?desde=2031-05-31&hasta=2031-05-01',
      '/juntas/ausencias?desde=2031-01-01&hasta=2032-03-01',
      '/juntas/ausencias?desde=1999-12-31&hasta=2000-01-02',
      '/juntas/ausencias?desde=2100-12-30&hasta=2101-01-02',
      '/juntas/ausencias?desde=2031-05-01&desde=2031-05-02&hasta=2031-05-31',
    ]) {
      const r = await pedir('contadorSinRh', ruta);
      assert.strictEqual(r.statusCode, 400, ruta);
      assert.ok(r.body.mensaje, ruta);
    }
  });

  test('un año completo (365 días) es válido', async () => {
    assert.strictEqual((await pedir('contadorSinRh', '/juntas/ausencias?desde=2031-01-01&hasta=2031-12-31')).statusCode, 200);
  });
});

describe('propias con detalle', () => {
  test('quien no tiene RH nunca tiene ausencias propias', async () => {
    const r = await pedirAgendas('contadorSinRh');
    assert.deepStrictEqual(r.body.ausencias.filter((a) => a.propia), []);
  });

  test('(a) la propia sale con tipo y horario aunque no tenga lectura en calendario_ausencias', async () => {
    await query(
      "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', 'calendario_ausencias', 'sin_acceso') ON DUPLICATE KEY UPDATE nivel = 'sin_acceso'",
      [cuentas.beto.id],
    );
    try {
      const r = await pedirAgendas('beto');
      const suyas = r.body.ausencias.filter((a) => a.propia);
      assert.deepStrictEqual(suyas, [
        {
          persona: { id: cuentas.beto.id, nombre: cuentas.beto.nombre },
          propia: true,
          tipo: 'permiso',
          fecha_inicio: '2031-05-20',
          fecha_fin: '2031-05-20',
          hora_inicio: '09:00',
          hora_fin: '11:30',
        },
      ]);
      // y las ajenas salen solo como «ausente»
      const deAna = deQuien(r, 'ana');
      assert.strictEqual(deAna.length, 1);
      assert.strictEqual(deAna[0].tipo, 'ausente');
    } finally {
      await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND seccion = 'calendario_ausencias'", [cuentas.beto.id]);
    }
  });
});

describe('ajenas', () => {
  test('(b) con lectura en calendario_ausencias: tipo, fechas y horario', async () => {
    for (const quien of ['rh', 'admin', 'celia']) {
      const r = await pedirAgendas(quien);
      const permiso = deQuien(r, 'beto').find((a) => a.tipo === 'permiso');
      assert.deepStrictEqual(permiso, {
        persona: { id: cuentas.beto.id, nombre: cuentas.beto.nombre },
        propia: false,
        tipo: 'permiso',
        fecha_inicio: '2031-05-20',
        fecha_fin: '2031-05-20',
        hora_inicio: '09:00',
        hora_fin: '11:30',
      }, quien);
      const vacaciones = deQuien(r, 'ana')[0];
      assert.strictEqual(vacaciones.tipo, 'vacaciones', quien);
      assert.strictEqual(vacaciones.hora_inicio, null);
    }
  });

  test('(c) sin RH o sin lectura en calendario_ausencias: solo «ausente», sin tipo ni horas en el JSON', async () => {
    for (const quien of ['contadorSinRh', 'auxiliarSinRh', 'recepcion', 'sistema']) {
      const r = await pedirAgendas(quien);
      const lista = propias(r).filter((a) => !a.propia);
      assert.deepStrictEqual(
        lista.map((a) => [a.persona.id, a.fecha_inicio]).sort(),
        [
          [cuentas.ana.id, '2031-05-12'],
          [cuentas.beto.id, '2031-05-20'],
        ].sort(),
        quien,
      );
      for (const a of lista) {
        assert.deepStrictEqual(
          a,
          { persona: { id: a.persona.id, nombre: a.persona.nombre }, propia: false, tipo: 'ausente', fecha_inicio: a.fecha_inicio, fecha_fin: a.fecha_fin, hora_inicio: null, hora_fin: null },
          quien,
        );
      }
      const texto = JSON.stringify(r.body);
      for (const prohibido of ['vacaciones', 'permiso', '09:00', '11:30', 'incapacidad', 'riesgo_trabajo', MOTIVO_SECRETO, OBS_SECRETA, FOLIO_SECRETO]) {
        assert.ok(!texto.includes(prohibido), `${quien}: no debe aparecer ${prohibido}`);
      }
    }
  });

  test('RH sin lectura en calendario_ausencias pero con incapacidades: «ausente» en vacaciones y permisos, «incapacidad» en lo demás', async () => {
    const r = await pedirAgendas('rhSinCalendario');
    const tipos = Object.fromEntries(propias(r).map((a) => [a.persona.id, a.tipo]));
    assert.deepStrictEqual(tipos, { [cuentas.ana.id]: 'ausente', [cuentas.beto.id]: 'ausente', [cuentas.celia.id]: 'incapacidad' });
    assert.ok(!JSON.stringify(r.body).includes('vacaciones') && !JSON.stringify(r.body).includes('permiso'));
  });

  test('(e) solo aprobadas: nunca pendientes, rechazadas ni canceladas, ni como «ausente»', async () => {
    for (const quien of ['rh', 'contadorSinRh']) {
      const fechas = propias(await pedirAgendas(quien)).map((a) => a.fecha_inicio);
      for (const prohibida of ['2031-05-21', '2031-05-22', '2031-05-26']) {
        assert.ok(!fechas.includes(prohibida), `${quien} no debe ver ${prohibida}`);
      }
    }
  });

  test('nunca viaja el motivo', async () => {
    for (const quien of ['rh', 'ana', 'contadorSinRh']) {
      const texto = JSON.stringify((await pedirAgendas(quien)).body);
      assert.ok(!texto.includes(MOTIVO_SECRETO), quien);
    }
  });
});

describe('(d) incapacidades', () => {
  test('RH y administrador las ven como «incapacidad», sin tipo, folio ni observaciones', async () => {
    for (const quien of ['rh', 'admin']) {
      const r = await pedirAgendas(quien);
      const inc = propias(r).filter((a) => a.tipo === 'incapacidad');
      assert.strictEqual(inc.length, 1, quien);
      assert.deepStrictEqual(inc[0], {
        persona: { id: cuentas.celia.id, nombre: cuentas.celia.nombre },
        propia: false,
        tipo: 'incapacidad',
        fecha_inicio: '2031-05-05',
        fecha_fin: '2031-05-07',
        hora_inicio: null,
        hora_fin: null,
      }, quien);
      const texto = JSON.stringify(r.body);
      for (const prohibido of ['riesgo_trabajo', OBS_SECRETA, FOLIO_SECRETO]) assert.ok(!texto.includes(prohibido), `${quien} ${prohibido}`);
    }
  });

  test('sin lectura en incapacidades (empleado, contador sin RH, RH con la sección sin acceso, recepción, sistema): ni como «ausente»', async () => {
    for (const quien of ['ana', 'beto', 'contadorSinRh', 'auxiliarSinRh', 'recepcion', 'sistema', 'rhSinSalud']) {
      const r = await pedirAgendas(quien);
      assert.ok(!propias(r).some((a) => a.persona.id === cuentas.celia.id), `${quien} no debe saber de la incapacidad`);
    }
  });

  test('la propia incapacidad de un empleado tampoco la recibe (no tiene el permiso)', async () => {
    const r = await pedirAgendas('celia');
    assert.deepStrictEqual(r.body.ausencias.filter((a) => a.propia), []);
    assert.ok(!JSON.stringify(r.body).includes('incapacidad'));
  });
});

describe('rangos', () => {
  test('una ausencia que cruza el rango sale; fuera del rango no', async () => {
    const dentro = propias(await pedirAgendas('rh', 'desde=2031-05-16&hasta=2031-05-17')).map((a) => a.fecha_inicio);
    assert.ok(dentro.includes('2031-05-12'));
    const fuera = propias(await pedirAgendas('rh', 'desde=2031-06-01&hasta=2031-06-30'));
    assert.deepStrictEqual(fuera, []);
  });
});

describe('agenda de otra persona (usuario_id)', () => {
  const de = (quien) => `${RUTA}&usuario_id=${cuentas[quien].id}`;

  test('solo salen las ausencias de esa persona', async () => {
    const r = await pedir('rh', de('ana'));
    assert.strictEqual(r.statusCode, 200);
    assert.ok(r.body.ausencias.length > 0);
    assert.ok(r.body.ausencias.every((a) => a.persona.id === cuentas.ana.id));
  });

  test('con lectura en calendario_ausencias ve el detalle; sin ella, solo «ausente»', async () => {
    const conDetalle = await pedir('rh', de('beto'));
    assert.strictEqual(conDetalle.body.ausencias[0].tipo, 'permiso');
    assert.strictEqual(conDetalle.body.ausencias[0].hora_inicio, '09:00');
    const sinDetalle = await pedir('contadorSinRh', de('beto'));
    assert.deepStrictEqual(sinDetalle.body.ausencias.map((a) => [a.tipo, a.hora_inicio, a.hora_fin, a.propia]), [['ausente', null, null, false]]);
    assert.ok(!JSON.stringify(sinDetalle.body).includes('permiso'));
  });

  test('la propia agenda marca propia y trae detalle', async () => {
    const r = await pedir('ana', de('ana'));
    assert.ok(r.body.ausencias.length > 0);
    assert.ok(r.body.ausencias.every((a) => a.propia === true && a.tipo === 'vacaciones'));
  });

  test('la incapacidad de una persona solo la ve quien lee la sección incapacidades', async () => {
    const rh = await pedir('rh', de('celia'));
    assert.deepStrictEqual(rh.body.ausencias.map((a) => a.tipo), ['incapacidad']);
    for (const quien of ['contadorSinRh', 'beto', 'rhSinSalud']) {
      const r = await pedir(quien, de('celia'));
      assert.deepStrictEqual(r.body.ausencias, [], quien);
    }
  });

  test('una persona sin ausencias da lista vacía', async () => {
    assert.deepStrictEqual((await pedir('rh', de('contadorSinRh'))).body.ausencias, []);
  });

  test('un usuario_id inválido o repetido da 400', async () => {
    for (const malo of ['abc', '0', '-3', '1.5', '1&usuario_id=2']) {
      const r = await pedir('rh', `${RUTA}&usuario_id=${malo}`);
      assert.strictEqual(r.statusCode, 400, malo);
    }
  });
});

describe('«Mi agenda» (sin usuario_id): solo las propias y las del equipo', () => {
  /** Ids de todas las personas que recibe, también las que no son de esta prueba. */
  const personas = async (quien) => {
    const r = await pedir(quien, RUTA);
    assert.strictEqual(r.statusCode, 200, quien);
    return [...new Set(r.body.ausencias.map((a) => a.persona.id))].sort((a, b) => a - b);
  };
  const ids = (...claves) => claves.map((clave) => cuentas[clave].id).sort((a, b) => a - b);

  before(async () => {
    await nuevaCuenta('dora', 'auxiliar', 'empleado');
    await solicitud('dora', 'vacaciones', '2031-05-13', '2031-05-14', 'aprobada');
    for (const auxiliar of ['ana', 'dora']) {
      await query('INSERT INTO contador_auxiliar (contador_id, auxiliar_id, asignado_en) VALUES (?, ?, NOW())', [
        cuentas.beto.id,
        cuentas[auxiliar].id,
      ]);
    }
  });

  after(() => query('DELETE FROM contador_auxiliar WHERE contador_id = ?', [cuentas.beto.id]));

  test('el contador recibe las suyas y las de sus auxiliares; el auxiliar, las de su contador y sus compañeros', async () => {
    for (const quien of ['beto', 'ana', 'dora']) assert.deepStrictEqual(await personas(quien), ids('ana', 'beto', 'dora'), quien);
  });

  test('quien no es del equipo no recibe nada ajeno, aunque pueda ver el calendario de RH', async () => {
    for (const quien of ['celia', 'rh', 'admin', 'contadorSinRh', 'auxiliarSinRh', 'recepcion', 'sistema']) {
      assert.deepStrictEqual(await personas(quien), [], quien);
    }
  });

  test('en el equipo, sin lectura en calendario_ausencias, las ajenas siguen siendo solo «ausente»', async () => {
    await query(
      "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', 'calendario_ausencias', 'sin_acceso')",
      [cuentas.beto.id],
    );
    try {
      const r = await pedir('beto', RUTA);
      assert.deepStrictEqual(deQuien(r, 'ana').map((a) => [a.tipo, a.propia]), [['ausente', false]]);
      assert.deepStrictEqual(deQuien(r, 'beto').map((a) => [a.tipo, a.propia]), [['permiso', true]]);
    } finally {
      await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND seccion = 'calendario_ausencias'", [cuentas.beto.id]);
    }
  });
});
