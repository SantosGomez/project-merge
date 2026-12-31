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
const { formatearFechaISO } = require('../src/utils/dateUtils');
const bitacora = require('../src/utils/bitacoraSeguridad');

/**
 * Rebanada 141: fecha de ingreso, saldo de vacaciones según la LFT y solicitudes de vacaciones.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`; la política vuelve a la LFT.
 */

let servidor;
const cuentas = {};
const tokens = {};
const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

const hoy = new Date();
const iso = (fecha) => formatearFechaISO(fecha);
/** Fecha de hace `n` años exactos (el aniversario cae hoy) más `extraDias`. */
const hace = (anios, extraDias = 0) =>
  iso(new Date(hoy.getFullYear() - anios, hoy.getMonth(), hoy.getDate() + extraDias));
/** Un lunes futuro (el de dentro de `semanas` semanas contando desde el próximo lunes). */
function lunes(semanas = 0) {
  const base = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const hastaLunes = ((8 - base.getDay()) % 7) || 7;
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + hastaLunes + semanas * 7);
}
const sumar = (fecha, dias) => new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + dias);
/** Cuerpo de vacaciones: `habiles` días de lunes a viernes seguidos (máximo 5) desde el lunes de la semana `semanas`. */
const vacaciones = (semanas, habiles = 5, extra = {}) => ({
  tipo: 'vacaciones',
  fecha_inicio: iso(lunes(semanas)),
  fecha_fin: iso(sumar(lunes(semanas), habiles - 1)),
  ...extra,
});

async function fijarIngreso(clave, fecha) {
  await query('UPDATE usuarios SET fecha_ingreso = ? WHERE id = ?', [fecha, cuentas[clave].id]);
}

async function nuevaCuenta(clave, rolGeneral, rolRh) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
  // Área sin encargado: el que RH ponga en «Contabilidad fiscal» de esta base no cambia la prueba.
  await query("UPDATE usuarios SET area = 'zz_test_sin_encargado' WHERE id = ?", [cuentas[clave].id]);
  if (rolRh) {
    await query(
      "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
      [cuentas[clave].id, rolRh],
    );
  }
  tokens[clave] = await iniciarSesion(servidor.puerto, cuentas[clave].correo, cuentas[clave].password);
}

async function saldo(quien) {
  const r = await pedir(quien, 'GET', '/rh/vacaciones/saldo');
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  return r.body.saldo;
}

/** Pide vacaciones y devuelve el id. */
async function pedirVacaciones(quien, cuerpo) {
  const r = await pedir(quien, 'POST', '/rh/solicitudes', cuerpo);
  assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
  return r.body.solicitud.id;
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await nuevaCuenta('rh', 'administrativo', 'rh');
  await nuevaCuenta('rh2', 'administrativo', 'rh');
  await nuevaCuenta('ana', 'auxiliar', 'empleado');
  await nuevaCuenta('beto', 'contador', 'empleado');
  await nuevaCuenta('carla', 'contador', 'empleado');
  await nuevaCuenta('sinModulo', 'contador', null);
});

after(async () => {
  await query(
    'DELETE FROM rh_solicitudes WHERE usuario_id IN (?, ?, ?, ?, ?, ?)',
    Object.values(cuentas).map((c) => c.id),
  );
  // La política vuelve a la tabla de la ley aunque una prueba la haya cambiado.
  await query(
    `UPDATE rh_vacaciones_politica SET dias = CASE anios_desde
       WHEN 1 THEN 12 WHEN 2 THEN 14 WHEN 3 THEN 16 WHEN 4 THEN 18 WHEN 5 THEN 20 WHEN 6 THEN 22
       WHEN 11 THEN 24 WHEN 16 THEN 26 WHEN 21 THEN 28 WHEN 26 THEN 30 WHEN 31 THEN 32 END`,
  );
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('estructura', () => {
  test('la política queda sembrada con la tabla de la ley', async () => {
    const filas = await query('SELECT anios_desde, dias FROM rh_vacaciones_politica ORDER BY anios_desde');
    assert.deepStrictEqual(
      filas.map((f) => [f.anios_desde, f.dias]),
      [[1, 12], [2, 14], [3, 16], [4, 18], [5, 20], [6, 22], [11, 24], [16, 26], [21, 28], [26, 30], [31, 32]],
    );
  });
});

describe('permisos por rol', () => {
  test('quien no tiene el módulo recibe 403 en las rutas nuevas', async () => {
    for (const [metodo, ruta] of [
      ['GET', '/rh/vacaciones/saldo'],
      ['GET', '/rh/vacaciones/empleados'],
      ['PATCH', `/rh/vacaciones/empleados/${cuentas.ana.id}/ingreso`],
      ['GET', '/rh/vacaciones/politica'],
      ['PATCH', '/rh/vacaciones/politica/1'],
    ]) {
      assert.strictEqual((await pedir('sinModulo', metodo, ruta, {})).statusCode, 403, `${metodo} ${ruta}`);
    }
  });

  test('un empleado ve su saldo, pero no los empleados, la política ni cambia ingresos', async () => {
    assert.strictEqual((await pedir('ana', 'GET', '/rh/vacaciones/saldo')).statusCode, 200);
    assert.strictEqual((await pedir('ana', 'GET', '/rh/vacaciones/empleados')).statusCode, 403);
    assert.strictEqual((await pedir('ana', 'GET', '/rh/vacaciones/politica')).statusCode, 403);
    const r = await pedir('ana', 'PATCH', `/rh/vacaciones/empleados/${cuentas.ana.id}/ingreso`, { fecha_ingreso: hace(2) });
    assert.strictEqual(r.statusCode, 403);
    assert.strictEqual((await pedir('ana', 'PATCH', '/rh/vacaciones/politica/1', { dias: 15 })).statusCode, 403);
    const [{ fecha_ingreso: f }] = await query('SELECT fecha_ingreso FROM usuarios WHERE id = ?', [cuentas.ana.id]);
    assert.strictEqual(f, null);
  });

  test('RH sí ve y edita', async () => {
    assert.strictEqual((await pedir('rh', 'GET', '/rh/vacaciones/empleados')).statusCode, 200);
    assert.strictEqual((await pedir('rh', 'GET', '/rh/vacaciones/politica')).statusCode, 200);
  });

  test('con vacaciones_ajustes en solo lectura RH consulta pero no cambia', async () => {
    await query(
      "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', 'vacaciones_ajustes', 'lectura') ON DUPLICATE KEY UPDATE nivel = 'lectura'",
      [cuentas.rh2.id],
    );
    try {
      assert.strictEqual((await pedir('rh2', 'GET', '/rh/vacaciones/empleados')).statusCode, 200);
      assert.strictEqual((await pedir('rh2', 'GET', '/rh/vacaciones/politica')).statusCode, 200);
      const r = await pedir('rh2', 'PATCH', `/rh/vacaciones/empleados/${cuentas.ana.id}/ingreso`, { fecha_ingreso: hace(2) });
      assert.strictEqual(r.statusCode, 403);
      assert.strictEqual((await pedir('rh2', 'PATCH', '/rh/vacaciones/politica/1', { dias: 15 })).statusCode, 403);
    } finally {
      await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'rh'", [cuentas.rh2.id]);
    }
  });
});

describe('fecha de ingreso', () => {
  test('RH la captura y el empleado la ve en su saldo', async () => {
    const r = await pedir('rh', 'PATCH', `/rh/vacaciones/empleados/${cuentas.carla.id}/ingreso`, { fecha_ingreso: hace(5) });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const s = await saldo('carla');
    assert.strictEqual(s.fecha_ingreso, hace(5));
    assert.strictEqual(s.anios_cumplidos, 5);
    // Con periodos anuales los de 1 a 3 años atrás ya caducaron (18 meses): solo siguen vigentes el 4 y el 5.
    assert.strictEqual(s.ganados, 18 + 20);
    // El año 1 trae 6 días si su aniversario es anterior a 2023 (rebanada 165): depende del día en que corra.
    assert.strictEqual(s.caducados, (hace(4) < '2023-01-01' ? 6 : 12) + 14 + 16);
    assert.strictEqual(s.disponibles, 38);
    assert.strictEqual(s.periodos.length, 5);
    assert.strictEqual(s.proximo_aniversario.dias, 22);
  });

  test('valida: formato, futura, antes de 1950, persona inexistente; y se puede limpiar', async () => {
    const ruta = `/rh/vacaciones/empleados/${cuentas.carla.id}/ingreso`;
    assert.strictEqual((await pedir('rh', 'PATCH', ruta, { fecha_ingreso: '2020-02-31' })).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', ruta, { fecha_ingreso: '21-12-2020' })).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', ruta, { fecha_ingreso: iso(sumar(hoy, 1)) })).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', ruta, { fecha_ingreso: '1949-12-31' })).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', ruta, {})).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', '/rh/vacaciones/empleados/999999999/ingreso', { fecha_ingreso: hace(1) })).statusCode, 404);
    assert.strictEqual((await pedir('rh', 'PATCH', ruta, { fecha_ingreso: null })).statusCode, 200);
    assert.strictEqual((await saldo('carla')).fecha_ingreso, null);
    await pedir('rh', 'PATCH', ruta, { fecha_ingreso: hace(5) });
  });

  test('la lista de empleados trae nombre, ingreso y saldo resumido', async () => {
    const r = await pedir('rh', 'GET', '/rh/vacaciones/empleados');
    const carla = r.body.empleados.find((e) => e.id === cuentas.carla.id);
    assert.strictEqual(carla.nombre, cuentas.carla.nombre);
    assert.strictEqual(carla.fecha_ingreso, hace(5));
    assert.strictEqual(carla.ganados, 38);
    assert.strictEqual(carla.disponibles, 38);
    assert.ok(!r.body.empleados.some((e) => e.id === cuentas.sinModulo.id), 'quien no tiene el módulo no sale');
  });

  test('registra el cambio en la bitácora sin la fecha', async () => {
    const eventos = [];
    const original = bitacora.registrar;
    bitacora.registrar = (evento, req, extra) => {
      eventos.push({ evento, extra });
      return original(evento, req, extra);
    };
    try {
      await pedir('rh', 'PATCH', `/rh/vacaciones/empleados/${cuentas.carla.id}/ingreso`, { fecha_ingreso: hace(5) });
    } finally {
      bitacora.registrar = original;
    }
    const e = eventos.find((x) => x.evento === 'rh_ingreso_actualizado');
    assert.ok(e, 'debe registrar rh_ingreso_actualizado');
    assert.strictEqual(e.extra.usuario_id, cuentas.carla.id);
    assert.ok(!JSON.stringify(e.extra).includes(hace(5)));
  });
});

describe('pedir vacaciones', () => {
  test('sin fecha de ingreso responde 400 con un mensaje claro', async () => {
    const r = await pedir('ana', 'POST', '/rh/solicitudes', vacaciones(1));
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, /RH aún no captura tu fecha de ingreso/);
    const s = await saldo('ana');
    assert.strictEqual(s.fecha_ingreso, null);
    assert.strictEqual(s.disponibles, 0);
  });

  test('guarda los días hábiles y el saldo baja; cruzar fin de semana no cuenta sábado ni domingo', async () => {
    await fijarIngreso('ana', hace(2));
    assert.strictEqual((await saldo('ana')).disponibles, 26);
    // jueves a martes: jue, vie, lun, mar = 4 días hábiles
    const jueves = sumar(lunes(1), -4);
    const id = await pedirVacaciones('ana', {
      tipo: 'vacaciones',
      fecha_inicio: iso(jueves),
      fecha_fin: iso(sumar(jueves, 5)),
      motivo: 'Viaje',
    });
    const [fila] = await query('SELECT tipo, dias_habiles, estado FROM rh_solicitudes WHERE id = ?', [id]);
    assert.deepStrictEqual({ ...fila }, { tipo: 'vacaciones', dias_habiles: 4, estado: 'pendiente' });
    const s = await saldo('ana');
    assert.strictEqual(s.pendientes, 4);
    assert.strictEqual(s.disponibles, 22);
    const mias = await pedir('ana', 'GET', '/rh/solicitudes/mias');
    assert.strictEqual(mias.body.solicitudes.find((x) => x.id === id).dias_habiles, 4);
  });

  test('un rango de solo fin de semana, con horas o con tipo inválido responde 400', async () => {
    const sabado = sumar(lunes(2), -2);
    const finDeSemana = await pedir('ana', 'POST', '/rh/solicitudes', {
      tipo: 'vacaciones',
      fecha_inicio: iso(sabado),
      fecha_fin: iso(sumar(sabado, 1)),
    });
    assert.strictEqual(finDeSemana.statusCode, 400);
    const conHoras = await pedir('ana', 'POST', '/rh/solicitudes', vacaciones(2, 1, { hora_inicio: '09:00', hora_fin: '10:00' }));
    assert.strictEqual(conHoras.statusCode, 400);
    const otro = await pedir('ana', 'POST', '/rh/solicitudes', { ...vacaciones(2, 1), tipo: 'incapacidad' });
    assert.strictEqual(otro.statusCode, 400);
  });

  test('no se puede pedir más de lo disponible y las pendientes reservan saldo', async () => {
    await fijarIngreso('beto', hace(1)); // 12 días
    const demasiado = await pedir('beto', 'POST', '/rh/solicitudes', vacaciones(1, 5, { fecha_fin: iso(sumar(lunes(3), 4)) }));
    assert.strictEqual(demasiado.statusCode, 400);
    assert.match(demasiado.body.mensaje, /disponible/i);
    await pedirVacaciones('beto', { ...vacaciones(1), fecha_fin: iso(sumar(lunes(2), 4)) }); // 10 hábiles
    assert.strictEqual((await saldo('beto')).disponibles, 2);
    const otra = await pedir('beto', 'POST', '/rh/solicitudes', vacaciones(5, 3));
    assert.strictEqual(otra.statusCode, 400);
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', vacaciones(5, 2))).statusCode, 201);
    assert.strictEqual((await saldo('beto')).disponibles, 0);
  });

  test('se traslapa con otra de vacaciones pendiente: 409', async () => {
    const r = await pedir('beto', 'POST', '/rh/solicitudes', vacaciones(1, 1));
    assert.strictEqual(r.statusCode, 409);
  });

  test('un permiso del mismo día de unas vacaciones también choca', async () => {
    const r = await pedir('beto', 'POST', '/rh/solicitudes', {
      fecha_inicio: iso(lunes(1)),
      fecha_fin: iso(lunes(1)),
      tipo_motivo: 'salud',
      motivo: 'Cita',
    });
    assert.strictEqual(r.statusCode, 409);
  });

  test('cancelar y rechazar devuelven el saldo; aprobar lo pasa a tomados', async () => {
    await fijarIngreso('carla', hace(2)); // 26
    const a = await pedirVacaciones('carla', vacaciones(1, 5));
    const b = await pedirVacaciones('carla', vacaciones(2, 5));
    const c = await pedirVacaciones('carla', vacaciones(3, 5));
    let s = await saldo('carla');
    assert.deepStrictEqual([s.pendientes, s.tomados, s.disponibles], [15, 0, 11]);

    assert.strictEqual((await pedir('carla', 'PATCH', `/rh/solicitudes/${a}/cancelar`, {})).statusCode, 200);
    s = await saldo('carla');
    assert.deepStrictEqual([s.pendientes, s.tomados, s.disponibles], [10, 0, 16]);

    const rechazo = await pedir('rh', 'PATCH', `/rh/solicitudes/${b}/resolver`, { decision: 'rechazar', motivo_rechazo: 'Cierre de mes' });
    assert.strictEqual(rechazo.statusCode, 200);
    s = await saldo('carla');
    assert.deepStrictEqual([s.pendientes, s.tomados, s.disponibles], [5, 0, 21]);

    const aprobada = await pedir('rh', 'PATCH', `/rh/solicitudes/${c}/resolver`, { decision: 'aprobar' });
    assert.strictEqual(aprobada.statusCode, 200);
    s = await saldo('carla');
    assert.deepStrictEqual([s.pendientes, s.tomados, s.disponibles], [0, 5, 21]);
  });

  test('los avisos dicen «vacaciones» y no «permiso»', async () => {
    const [aviso] = await query(
      "SELECT mensaje FROM notificaciones WHERE usuario_id = ? AND mensaje LIKE '%vacaciones%' ORDER BY id DESC LIMIT 1",
      [cuentas.carla.id],
    );
    assert.match(aviso.mensaje, /^Tus vacaciones del .* (fueron|fue) (aprobadas|rechazadas)/);
    assert.doesNotMatch(aviso.mensaje, /permiso/);
  });

  test('un permiso sigue sin descontar vacaciones ni guardar días hábiles', async () => {
    const antes = await saldo('carla');
    const r = await pedir('carla', 'POST', '/rh/solicitudes', {
      fecha_inicio: iso(lunes(8)),
      fecha_fin: iso(lunes(8)),
      tipo_motivo: 'personal',
      motivo: 'Trámite',
    });
    assert.strictEqual(r.statusCode, 201);
    assert.strictEqual(r.body.solicitud.tipo, 'permiso');
    assert.strictEqual(r.body.solicitud.dias_habiles, null);
    assert.deepStrictEqual(await saldo('carla'), antes);
  });

  test('dos solicitudes simultáneas que juntas exceden el saldo: solo una pasa', async () => {
    await fijarIngreso('ana', hace(1)); // 12 días; se borran sus solicitudes anteriores
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [cuentas.ana.id]);
    const respuestas = await Promise.all([
      pedir('ana', 'POST', '/rh/solicitudes', vacaciones(10, 5)),
      pedir('ana', 'POST', '/rh/solicitudes', vacaciones(12, 5)),
      pedir('ana', 'POST', '/rh/solicitudes', vacaciones(14, 5)),
    ]);
    const codigos = respuestas.map((r) => r.statusCode).sort();
    assert.deepStrictEqual(codigos, [201, 201, 400]);
    assert.strictEqual((await saldo('ana')).disponibles, 2);
  });
});

describe('aprobar con el saldo cambiado', () => {
  test('si ya no alcanza al aprobar, responde 409 y la solicitud sigue pendiente', async () => {
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [cuentas.beto.id]);
    await fijarIngreso('beto', hace(2)); // 26
    const id = await pedirVacaciones('beto', vacaciones(20, 5));
    await fijarIngreso('beto', hace(1)); // ahora solo le corresponden 12
    await query('UPDATE rh_solicitudes SET dias_habiles = 20 WHERE id = ?', [id]); // simula una solicitud de 20 hábiles
    const r = await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar' });
    assert.strictEqual(r.statusCode, 409);
    assert.match(r.body.mensaje, /saldo/i);
    const [fila] = await query('SELECT estado FROM rh_solicitudes WHERE id = ?', [id]);
    assert.strictEqual(fila.estado, 'pendiente');
    // rechazar sí se puede
    assert.strictEqual(
      (await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'rechazar', motivo_rechazo: 'Sin saldo' })).statusCode,
      200,
    );
  });

  test('cambiar la fecha de ingreso que dejaría el saldo negativo responde 409', async () => {
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [cuentas.beto.id]);
    await fijarIngreso('beto', hace(2)); // 26
    await pedirVacaciones('beto', vacaciones(30, 5));
    const ruta = `/rh/vacaciones/empleados/${cuentas.beto.id}/ingreso`;
    assert.strictEqual((await pedir('rh', 'PATCH', ruta, { fecha_ingreso: hace(1) })).statusCode, 200); // 12 ≥ 5
    await pedirVacaciones('beto', vacaciones(32, 5));
    await pedirVacaciones('beto', vacaciones(34, 2)); // 12 de 12
    assert.strictEqual((await pedir('rh', 'PATCH', ruta, { fecha_ingreso: hace(0, -1) })).statusCode, 409);
    assert.strictEqual((await pedir('rh', 'PATCH', ruta, { fecha_ingreso: null })).statusCode, 409);
    assert.strictEqual((await saldo('beto')).fecha_ingreso, hace(1));
  });
});

describe('política de días por antigüedad', () => {
  test('lista los tramos con el mínimo de ley', async () => {
    const r = await pedir('rh', 'GET', '/rh/vacaciones/politica');
    assert.strictEqual(r.statusCode, 200);
    const tramo = r.body.politica.find((t) => t.anios_desde === 6);
    assert.deepStrictEqual({ ...tramo }, { anios_desde: 6, dias: 22, minimo_ley: 22 });
    assert.strictEqual(r.body.politica.length, 11);
  });

  test('rechaza menos del mínimo de ley, más de 60, no enteros y tramos que no existen', async () => {
    assert.strictEqual((await pedir('rh', 'PATCH', '/rh/vacaciones/politica/1', { dias: 11 })).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', '/rh/vacaciones/politica/1', { dias: 61 })).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', '/rh/vacaciones/politica/1', { dias: 12.5 })).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', '/rh/vacaciones/politica/1', { dias: '15' })).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', '/rh/vacaciones/politica/1', {})).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', '/rh/vacaciones/politica/7', { dias: 30 })).statusCode, 404);
    const [{ dias }] = await query('SELECT dias FROM rh_vacaciones_politica WHERE anios_desde = 1');
    assert.strictEqual(dias, 12);
  });

  test('subir un tramo cambia los días ganados', async () => {
    await fijarIngreso('carla', hace(1));
    assert.strictEqual((await saldo('carla')).ganados, 12);
    try {
      assert.strictEqual((await pedir('rh', 'PATCH', '/rh/vacaciones/politica/1', { dias: 15 })).statusCode, 200);
      assert.strictEqual((await saldo('carla')).ganados, 15);
    } finally {
      await query('UPDATE rh_vacaciones_politica SET dias = 12 WHERE anios_desde = 1');
    }
  });
});

describe('vacaciones por periodo anual (rebanada 145)', () => {
  const reiniciar = async (clave, anios) => {
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [cuentas[clave].id]);
    await fijarIngreso(clave, hace(anios));
  };

  test('el saldo trae un periodo por año con su aniversario, su caducidad a 18 meses y lo vigente', async () => {
    await reiniciar('ana', 3);
    const s = await saldo('ana');
    assert.deepStrictEqual(
      s.periodos.map((p) => [p.numero, p.dias, p.desde, p.vigente]),
      [
        [1, 12, hace(2), false],
        [2, 14, hace(1), true],
        [3, 16, hace(0), true],
      ],
    );
    // Si ese mes no tiene el día de hoy (31 de junio), caduca el último día del mes.
    const ultimoDia = new Date(hoy.getFullYear(), hoy.getMonth() - 5, 0).getDate();
    assert.strictEqual(s.periodos[0].caduca, iso(new Date(hoy.getFullYear(), hoy.getMonth() - 6, Math.min(hoy.getDate(), ultimoDia))));
    assert.strictEqual(s.ganados, 14 + 16);
    assert.strictEqual(s.caducados, 12);
    assert.strictEqual(s.disponibles, 30);
  });

  test('descuenta del periodo más antiguo y una solicitud que cruza dos periodos usa los dos', async () => {
    await reiniciar('ana', 2); // periodo 1: 12 días (caduca en 6 meses); periodo 2: 14
    await pedirVacaciones('ana', vacaciones(1, 5));
    await pedirVacaciones('ana', vacaciones(2, 5));
    let s = await saldo('ana');
    assert.deepStrictEqual(s.periodos.map((p) => p.pendientes), [10, 0]);
    await pedirVacaciones('ana', vacaciones(3, 5)); // 2 del periodo 1 y 3 del 2
    s = await saldo('ana');
    assert.deepStrictEqual(s.periodos.map((p) => [p.pendientes, p.disponibles]), [[12, 0], [3, 11]]);
    assert.strictEqual(s.disponibles, 11);
  });

  test('si la solicitud empieza después de que caduca el periodo viejo, usa el siguiente', async () => {
    await reiniciar('ana', 2);
    const id = await pedirVacaciones('ana', vacaciones(30, 5)); // más de 6 meses después: el periodo 1 ya caducó
    const s = await saldo('ana');
    assert.deepStrictEqual(s.periodos.map((p) => p.pendientes), [0, 5]);
    assert.strictEqual(s.disponibles, 12 + 14 - 5);
    assert.ok(id);
  });

  test('una aprobada dentro de un periodo que ya caducó no deja saldo negativo ni se anula', async () => {
    await reiniciar('ana', 3); // el periodo 1 caducó hace 6 meses
    await query(
      `INSERT INTO rh_solicitudes (usuario_id, tipo, fecha_inicio, fecha_fin, dias_habiles, estado)
       VALUES (?, 'vacaciones', ?, ?, 5, 'aprobada')`,
      [cuentas.ana.id, hace(1, 1), hace(1, 7)],
    );
    const s = await saldo('ana');
    assert.strictEqual(s.tomados, 5);
    assert.strictEqual(s.periodos[0].tomados, 5);
    assert.strictEqual(s.caducados, 12 - 5);
    assert.strictEqual(s.disponibles, 30);
  });

  test('aprobar revisa el reparto: 409 cuando ya no cabe en ningún periodo', async () => {
    await reiniciar('ana', 1); // 12 días
    const id = await pedirVacaciones('ana', vacaciones(1, 5));
    await query('UPDATE rh_solicitudes SET dias_habiles = 13 WHERE id = ?', [id]);
    const r = await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar' });
    assert.strictEqual(r.statusCode, 409);
    await query('UPDATE rh_solicitudes SET dias_habiles = 12 WHERE id = ?', [id]);
    assert.strictEqual((await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar' })).statusCode, 200);
  });

  test('pedir con la solicitud nueva dentro de un periodo que caducará antes de empezar solo usa lo vigente ese día', async () => {
    await reiniciar('ana', 2);
    // 12 días del periodo 1 solo valen hasta dentro de 6 meses; una solicitud más allá usa el 2 (14): 15 no caben
    const r = await pedir('ana', 'POST', '/rh/solicitudes', vacaciones(30, 5, { fecha_fin: iso(sumar(lunes(32), 4)) }));
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, /solo tienes 14 disponibles/);
  });

  test('la lista de empleados trae lo vigente y los días caducados', async () => {
    await reiniciar('ana', 3);
    const r = await pedir('rh', 'GET', '/rh/vacaciones/empleados');
    const ana = r.body.empleados.find((e) => e.id === cuentas.ana.id);
    assert.deepStrictEqual([ana.ganados, ana.caducados, ana.disponibles], [30, 12, 30]);
  });

  test('sin fecha de ingreso el saldo sigue en cero y sin periodos', async () => {
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [cuentas.ana.id]);
    await query('UPDATE usuarios SET fecha_ingreso = NULL WHERE id = ?', [cuentas.ana.id]);
    const s = await saldo('ana');
    assert.deepStrictEqual([s.ganados, s.caducados, s.disponibles, s.periodos], [0, 0, 0, []]);
  });
});
