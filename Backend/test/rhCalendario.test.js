const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * Rebanada 143: calendario de ausencias de Recursos Humanos (solo lectura).
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
const pedir = (quien, ruta) => peticion(servidor.puerto, 'GET', ruta, undefined, tokens[quien]);

// Mes fijo y lejano: los datos de prueba no se cruzan con registros reales.
const MES = '2031-05';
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

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await nuevaCuenta('rh', 'administrativo', 'rh');
  await nuevaCuenta('rhSinSalud', 'administrativo', 'rh');
  await nuevaCuenta('ana', 'auxiliar', 'empleado');
  await nuevaCuenta('beto', 'contador', 'empleado');
  await nuevaCuenta('sinModulo', 'contador', null);
  await nuevaCuenta('admin', 'administrador', null);

  await solicitud('ana', 'vacaciones', '2031-05-12', '2031-05-16', 'aprobada');
  await solicitud('beto', 'permiso', '2031-05-20', '2031-05-20', 'aprobada', ['09:00:00', '11:30:00']);
  await solicitud('ana', 'permiso', '2031-05-21', '2031-05-21', 'pendiente');
  await solicitud('beto', 'vacaciones', '2031-05-22', '2031-05-23', 'rechazada');
  await solicitud('beto', 'permiso', '2031-05-26', '2031-05-26', 'cancelada');
  // cruza de abril a mayo y de mayo a junio
  await solicitud('beto', 'vacaciones', '2031-04-28', '2031-05-03', 'aprobada');
  await solicitud('ana', 'vacaciones', '2031-05-29', '2031-06-04', 'aprobada');
  await incapacidad('beto', '2031-05-05', '2031-05-07');

  await query(
    "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', 'incapacidades', 'sin_acceso') ON DUPLICATE KEY UPDATE nivel = 'sin_acceso'",
    [cuentas.rhSinSalud.id],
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
  test('sin el módulo: 403', async () => {
    assert.strictEqual((await pedir('sinModulo', `/rh/calendario?mes=${MES}`)).statusCode, 403);
  });

  test('RH, empleado y administrador consultan', async () => {
    for (const quien of ['rh', 'ana', 'admin']) {
      assert.strictEqual((await pedir(quien, `/rh/calendario?mes=${MES}`)).statusCode, 200, quien);
    }
  });
});

describe('validación del mes', () => {
  test('un mes ausente o mal escrito da 400 con mensaje de tres partes', async () => {
    for (const ruta of [
      '/rh/calendario',
      '/rh/calendario?mes=',
      '/rh/calendario?mes=2031-13',
      '/rh/calendario?mes=2031-00',
      '/rh/calendario?mes=2031-5',
      '/rh/calendario?mes=2031-05-01',
      '/rh/calendario?mes=mayo',
      '/rh/calendario?mes=1999-12',
      '/rh/calendario?mes=2101-01',
      '/rh/calendario?mes=2031-05&mes=2031-06',
    ]) {
      const r = await pedir('rh', ruta);
      assert.strictEqual(r.statusCode, 400, ruta);
      assert.ok(r.body.mensaje, ruta);
    }
  });
});

describe('qué se muestra', () => {
  test('solo las aprobadas: nunca pendientes, rechazadas ni canceladas', async () => {
    const r = await pedir('rh', `/rh/calendario?mes=${MES}`);
    const fechas = propias(r).map((a) => `${a.tipo} ${a.fecha_inicio}`);
    assert.ok(fechas.includes('vacaciones 2031-05-12'));
    assert.ok(fechas.includes('permiso 2031-05-20'));
    for (const prohibida of ['2031-05-21', '2031-05-22', '2031-05-26']) {
      assert.ok(!fechas.some((f) => f.endsWith(prohibida)), `no debe salir ${prohibida}`);
    }
  });

  test('persona, tipo, fechas y horario; el permiso por horas trae sus horas', async () => {
    const r = await pedir('rh', `/rh/calendario?mes=${MES}`);
    const permiso = propias(r).find((a) => a.tipo === 'permiso');
    assert.deepStrictEqual(permiso, {
      persona: { id: cuentas.beto.id, nombre: cuentas.beto.nombre },
      tipo: 'permiso',
      fecha_inicio: '2031-05-20',
      fecha_fin: '2031-05-20',
      hora_inicio: '09:00',
      hora_fin: '11:30',
    });
    const vacaciones = propias(r).find((a) => a.fecha_inicio === '2031-05-12');
    assert.strictEqual(vacaciones.hora_inicio, null);
    assert.strictEqual(vacaciones.hora_fin, null);
  });

  test('ordenadas por fecha de inicio', async () => {
    const r = await pedir('rh', `/rh/calendario?mes=${MES}`);
    const inicios = propias(r).map((a) => a.fecha_inicio);
    assert.deepStrictEqual(inicios, [...inicios].sort());
  });

  test('las que cruzan de un mes a otro salen en los dos', async () => {
    const abril = propias(await pedir('rh', '/rh/calendario?mes=2031-04')).map((a) => a.fecha_inicio);
    const mayo = propias(await pedir('rh', `/rh/calendario?mes=${MES}`)).map((a) => a.fecha_inicio);
    const junio = propias(await pedir('rh', '/rh/calendario?mes=2031-06')).map((a) => a.fecha_inicio);
    assert.ok(abril.includes('2031-04-28'));
    assert.ok(mayo.includes('2031-04-28'));
    assert.ok(mayo.includes('2031-05-29'));
    assert.ok(junio.includes('2031-05-29'));
    assert.ok(!junio.includes('2031-04-28'));
    assert.ok(!abril.includes('2031-05-29'));
  });

  test('un mes sin ausencias da lista vacía', async () => {
    const r = await pedir('rh', '/rh/calendario?mes=2031-09');
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(propias(r), []);
  });
});

describe('privacidad', () => {
  test('RH y administrador ven la incapacidad como «incapacidad», sin tipo ni folio ni observaciones', async () => {
    for (const quien of ['rh', 'admin']) {
      const r = await pedir(quien, `/rh/calendario?mes=${MES}`);
      const inc = propias(r).filter((a) => a.tipo === 'incapacidad');
      assert.strictEqual(inc.length, 1, quien);
      assert.deepStrictEqual(inc[0], {
        persona: { id: cuentas.beto.id, nombre: cuentas.beto.nombre },
        tipo: 'incapacidad',
        fecha_inicio: '2031-05-05',
        fecha_fin: '2031-05-07',
        hora_inicio: null,
        hora_fin: null,
      });
    }
  });

  test('el empleado no recibe la incapacidad ni como existencia: su respuesta es la de RH sin ellas', async () => {
    const rh = propias(await pedir('rh', `/rh/calendario?mes=${MES}`));
    const empleado = propias(await pedir('ana', `/rh/calendario?mes=${MES}`));
    assert.deepStrictEqual(
      empleado,
      rh.filter((a) => a.tipo !== 'incapacidad'),
    );
    assert.ok(empleado.length > 0);
  });

  test('RH con la sección de incapacidades en «sin acceso» tampoco la recibe', async () => {
    const r = await pedir('rhSinSalud', `/rh/calendario?mes=${MES}`);
    assert.strictEqual(r.statusCode, 200);
    assert.ok(propias(r).every((a) => a.tipo !== 'incapacidad'));
  });

  test('ninguna respuesta lleva motivo, observaciones, folio ni el tipo de incapacidad', async () => {
    for (const quien of ['rh', 'admin', 'ana', 'rhSinSalud']) {
      for (const mes of ['2031-04', MES, '2031-06']) {
        const texto = JSON.stringify((await pedir(quien, `/rh/calendario?mes=${mes}`)).body);
        for (const prohibido of [MOTIVO_SECRETO, OBS_SECRETA, FOLIO_SECRETO, 'motivo', 'observaciones', 'folio', 'riesgo_trabajo', 'enfermedad_general', 'maternidad', 'estado']) {
          assert.ok(!texto.includes(prohibido), `${quien} ${mes}: no debe incluir «${prohibido}»`);
        }
      }
    }
  });
});
