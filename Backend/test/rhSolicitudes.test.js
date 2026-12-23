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
const { formatearFechaISO } = require('../src/utils/dateUtils');
const NotificacionModel = require('../src/models/NotificacionModel');
const bitacora = require('../src/utils/bitacoraSeguridad');

/**
 * Rebanada 140: solicitudes de permiso (día completo o por horas) con aprobación de RH.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

/** Fecha local AAAA-MM-DD desplazada `dias` días desde hoy (sin `new Date('AAAA-MM-DD')`). */
function enDias(dias) {
  const hoy = new Date();
  return formatearFechaISO(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias));
}

/** Firma mínima (rebanada 160): el backend solo revisa que sea un PNG en data URL. */
const FIRMA = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]).toString('base64')}`;

const diaCompleto = (inicio, fin = inicio, motivo = 'Trámite personal') => ({
  fecha_inicio: inicio,
  fecha_fin: fin,
  tipo_motivo: 'personal',
  motivo,
  firma: FIRMA,
});
const porHoras = (dia, horaInicio, horaFin, motivo = 'Cita médica') => ({
  fecha_inicio: dia,
  fecha_fin: dia,
  hora_inicio: horaInicio,
  hora_fin: horaFin,
  tipo_motivo: 'salud',
  motivo,
  firma: FIRMA,
});
const conReposicion = (cuerpo, fecha, horaInicio, horaFin) => ({
  ...cuerpo,
  reposicion_fecha: fecha,
  reposicion_hora_inicio: horaInicio,
  reposicion_hora_fin: horaFin,
});

async function darRolRh(usuarioId, rol) {
  await query(
    "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
    [usuarioId, rol],
  );
}

async function nuevaCuenta(clave, rolGeneral, rolRh) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
  if (rolRh) await darRolRh(cuentas[clave].id, rolRh);
  tokens[clave] = await iniciarSesion(servidor.puerto, cuentas[clave].correo, cuentas[clave].password);
}

/** Crea una solicitud válida de `quien` y devuelve su id. */
async function crear(quien, cuerpo) {
  const r = await pedir(quien, 'POST', '/rh/solicitudes', cuerpo);
  assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
  return r.body.solicitud.id;
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await nuevaCuenta('administrador', 'administrador', null);
  await nuevaCuenta('rh', 'administrativo', 'rh');
  await nuevaCuenta('ana', 'auxiliar', 'empleado');
  await nuevaCuenta('beto', 'contador', 'empleado');
  await nuevaCuenta('sinModulo', 'contador', null);
});

after(async () => {
  await query(
    'DELETE FROM rh_solicitudes WHERE usuario_id IN (?, ?, ?, ?, ?)',
    Object.values(cuentas).map((c) => c.id),
  );
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('permisos por rol', () => {
  test('quien no tiene el módulo recibe 403 en todas las rutas', async () => {
    assert.strictEqual((await pedir('sinModulo', 'GET', '/rh/solicitudes/mias')).statusCode, 403);
    assert.strictEqual((await pedir('sinModulo', 'POST', '/rh/solicitudes', diaCompleto(enDias(5)))).statusCode, 403);
    assert.strictEqual((await pedir('sinModulo', 'PATCH', '/rh/solicitudes/1/cancelar', {})).statusCode, 403);
    assert.strictEqual((await pedir('sinModulo', 'GET', '/rh/solicitudes?estado=pendiente')).statusCode, 403);
    assert.strictEqual(
      (await pedir('sinModulo', 'PATCH', '/rh/solicitudes/1/resolver', { decision: 'aprobar', firma: FIRMA })).statusCode,
      403,
    );
  });

  test('el empleado no ve las aprobaciones ni resuelve; RH y el administrador sí', async () => {
    const id = await crear('ana', diaCompleto(enDias(200)));
    assert.strictEqual((await pedir('ana', 'GET', '/rh/solicitudes?estado=pendiente')).statusCode, 403);
    const r = await pedir('ana', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar', firma: FIRMA });
    assert.strictEqual(r.statusCode, 403);
    const [fila] = await query('SELECT estado FROM rh_solicitudes WHERE id = ?', [id]);
    assert.strictEqual(fila.estado, 'pendiente');
    assert.strictEqual((await pedir('rh', 'GET', '/rh/solicitudes?estado=pendiente')).statusCode, 200);
    assert.strictEqual((await pedir('administrador', 'GET', '/rh/solicitudes?estado=historial')).statusCode, 200);
  });

  test('con la sección en solo lectura se puede consultar pero no pedir ni cancelar', async () => {
    await query(
      "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', 'mis_solicitudes', 'lectura') ON DUPLICATE KEY UPDATE nivel = 'lectura'",
      [cuentas.beto.id],
    );
    try {
      assert.strictEqual((await pedir('beto', 'GET', '/rh/solicitudes/mias')).statusCode, 200);
      assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', diaCompleto(enDias(210)))).statusCode, 403);
      assert.strictEqual((await pedir('beto', 'PATCH', '/rh/solicitudes/1/cancelar', {})).statusCode, 403);
    } finally {
      await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'rh'", [cuentas.beto.id]);
    }
  });

  test('GET /rh/solicitudes pide un estado válido', async () => {
    assert.strictEqual((await pedir('rh', 'GET', '/rh/solicitudes')).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'GET', '/rh/solicitudes?estado=otra')).statusCode, 400);
  });
});

describe('crear una solicitud', () => {
  test('un permiso de día completo (varios días) se guarda pendiente, a nombre de quien lo pide', async () => {
    const r = await pedir('ana', 'POST', '/rh/solicitudes', {
      ...diaCompleto(enDias(20), enDias(22), '  Mudanza  '),
      usuario_id: cuentas.beto.id,
      estado: 'aprobada',
    });
    assert.strictEqual(r.statusCode, 201);
    const s = r.body.solicitud;
    assert.strictEqual(s.usuario_id, cuentas.ana.id);
    assert.strictEqual(s.tipo, 'permiso');
    assert.strictEqual(s.estado, 'pendiente');
    assert.strictEqual(s.fecha_inicio, enDias(20));
    assert.strictEqual(s.fecha_fin, enDias(22));
    assert.strictEqual(s.hora_inicio, null);
    assert.strictEqual(s.hora_fin, null);
    assert.strictEqual(s.motivo, 'Mudanza');
  });

  test('un permiso por horas guarda las horas como HH:MM', async () => {
    const r = await pedir('ana', 'POST', '/rh/solicitudes', porHoras(enDias(30), '09:00', '11:30'));
    assert.strictEqual(r.statusCode, 201);
    assert.strictEqual(r.body.solicitud.hora_inicio, '09:00');
    assert.strictEqual(r.body.solicitud.hora_fin, '11:30');
    assert.strictEqual(r.body.solicitud.fecha_fin, enDias(30));
  });

  test('rechaza datos no válidos con 400 y no guarda nada', async () => {
    const [{ antes }] = await query('SELECT COUNT(*) AS antes FROM rh_solicitudes WHERE usuario_id = ?', [
      cuentas.beto.id,
    ]);
    const invalidos = {
      'motivo vacío': diaCompleto(enDias(40), enDias(40), '   '),
      'sin motivo': { fecha_inicio: enDias(40), fecha_fin: enDias(40), tipo_motivo: 'personal' },
      'motivo de más de 500 letras': diaCompleto(enDias(40), enDias(40), 'x'.repeat(501)),
      'fecha_fin anterior al inicio': diaCompleto(enDias(41), enDias(40)),
      'fecha inexistente': diaCompleto('2026-02-31'),
      'fecha en otro formato': diaCompleto('31-12-2027'),
      'sin fechas': { motivo: 'Algo', tipo_motivo: 'personal' },
      'horas en varios días': { ...porHoras(enDias(40), '09:00', '10:00'), fecha_fin: enDias(41) },
      'solo hora de inicio': { ...diaCompleto(enDias(40)), hora_inicio: '09:00' },
      'solo hora de fin': { ...diaCompleto(enDias(40)), hora_fin: '10:00' },
      'hora fin igual a la de inicio': porHoras(enDias(40), '09:00', '09:00'),
      'hora fin antes de la de inicio': porHoras(enDias(40), '10:00', '09:00'),
      'hora con formato incorrecto': porHoras(enDias(40), '9h', '10:00'),
      'hora inexistente': porHoras(enDias(40), '09:00', '25:00'),
      'inicio de hace 31 días': diaCompleto(enDias(-31)),
    };
    for (const [nombre, cuerpo] of Object.entries(invalidos)) {
      const r = await pedir('beto', 'POST', '/rh/solicitudes', cuerpo);
      assert.strictEqual(r.statusCode, 400, nombre);
      assert.ok(r.body.mensaje, nombre);
    }
    const [{ despues }] = await query('SELECT COUNT(*) AS despues FROM rh_solicitudes WHERE usuario_id = ?', [
      cuentas.beto.id,
    ]);
    assert.strictEqual(Number(despues), Number(antes));
  });

  test('se acepta un inicio de hace 30 días, pero no uno de hace 31', async () => {
    const r = await pedir('beto', 'POST', '/rh/solicitudes', diaCompleto(enDias(-30)));
    assert.strictEqual(r.statusCode, 201);
  });
});

describe('tipo de motivo y reposición de horas (rebanada 155)', () => {
  test('el tipo de motivo es obligatorio y solo admite los cuatro del pase en papel', async () => {
    const sin = diaCompleto(enDias(240));
    delete sin.tipo_motivo;
    for (const tipo of [undefined, null, '', 'vacaciones', 'Salud', 1, ['salud']]) {
      const r = await pedir('beto', 'POST', '/rh/solicitudes', { ...sin, tipo_motivo: tipo });
      assert.strictEqual(r.statusCode, 400, String(tipo));
      assert.match(r.body.mensaje, /motivo/i);
    }
    for (const [i, tipo] of ['personal', 'salud', 'particular', 'comision'].entries()) {
      const r = await pedir('beto', 'POST', '/rh/solicitudes', { ...sin, ...diaCompleto(enDias(241 + i)), tipo_motivo: tipo });
      assert.strictEqual(r.statusCode, 201, tipo);
      assert.strictEqual(r.body.solicitud.tipo_motivo, tipo);
    }
  });

  test('un permiso por horas guarda la reposición y la devuelve en todos los GET', async () => {
    const dia = enDias(250);
    const id = await crear('ana', conReposicion(porHoras(dia, '09:00', '11:00'), enDias(248), '17:00', '18:30'));
    const esperado = {
      tipo_motivo: 'salud',
      reposicion_fecha: enDias(248),
      reposicion_hora_inicio: '17:00',
      reposicion_hora_fin: '18:30',
    };
    const campos = (s) => Object.fromEntries(Object.keys(esperado).map((c) => [c, s[c]]));
    const mias = await pedir('ana', 'GET', '/rh/solicitudes/mias');
    assert.deepStrictEqual(campos(mias.body.solicitudes.find((s) => s.id === id)), esperado);
    const pendientes = await pedir('rh', 'GET', '/rh/solicitudes?estado=pendiente');
    assert.deepStrictEqual(campos(pendientes.body.solicitudes.find((s) => s.id === id)), esperado);
  });

  test('sin reposición (ausente, null o vacía) los tres campos quedan en null', async () => {
    for (const [i, vacio] of [undefined, null, ''].entries()) {
      const r = await pedir('ana', 'POST', '/rh/solicitudes', conReposicion(porHoras(enDias(251 + i), '09:00', '10:00'), vacio, vacio, vacio));
      assert.strictEqual(r.statusCode, 201, String(vacio));
      assert.strictEqual(r.body.solicitud.reposicion_fecha, null);
      assert.strictEqual(r.body.solicitud.reposicion_hora_inicio, null);
      assert.strictEqual(r.body.solicitud.reposicion_hora_fin, null);
    }
  });

  test('una reposición incompleta, no válida, traslapada o en día completo da 400', async () => {
    const dia = enDias(260);
    const base = porHoras(dia, '09:00', '11:00');
    const otro = enDias(261);
    const invalidas = {
      'solo la fecha': conReposicion(base, otro),
      'sin fecha': conReposicion(base, '', '17:00', '18:00'),
      'sin hora de fin': conReposicion(base, otro, '17:00', ''),
      'fecha inexistente': conReposicion(base, '2027-02-31', '17:00', '18:00'),
      'fecha en otro formato': conReposicion(base, '31-12-2027', '17:00', '18:00'),
      'hora con formato incorrecto': conReposicion(base, otro, '5pm', '18:00'),
      'hora inexistente': conReposicion(base, otro, '17:00', '24:00'),
      'fin igual al inicio': conReposicion(base, otro, '17:00', '17:00'),
      'fin antes del inicio': conReposicion(base, otro, '18:00', '17:00'),
      'traslape al inicio': conReposicion(base, dia, '08:00', '09:30'),
      'traslape al final': conReposicion(base, dia, '10:30', '12:00'),
      'dentro del permiso': conReposicion(base, dia, '09:30', '10:00'),
      'en día completo': conReposicion(diaCompleto(dia), otro, '17:00', '18:00'),
      'en día completo, incompleta': conReposicion(diaCompleto(dia), otro),
    };
    for (const [nombre, cuerpo] of Object.entries(invalidas)) {
      const r = await pedir('ana', 'POST', '/rh/solicitudes', cuerpo);
      assert.strictEqual(r.statusCode, 400, nombre);
      assert.match(r.body.mensaje, /reposici|reponer|repuestas/i, nombre);
    }
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM rh_solicitudes WHERE usuario_id = ? AND fecha_inicio = ?', [cuentas.ana.id, dia]);
    assert.strictEqual(Number(n), 0);
  });

  test('la reposición contigua al permiso el mismo día se acepta, antes o después', async () => {
    for (const [i, [ini, fin]] of [['07:00', '09:00'], ['11:00', '12:00']].entries()) {
      const dia = enDias(262 + i);
      const r = await pedir('ana', 'POST', '/rh/solicitudes', conReposicion(porHoras(dia, '09:00', '11:00'), dia, ini, fin));
      assert.strictEqual(r.statusCode, 201, ini);
    }
  });

  test('las vacaciones no guardan tipo de motivo ni reposición', async () => {
    await query("UPDATE usuarios SET fecha_ingreso = DATE_SUB(CURDATE(), INTERVAL 2 YEAR) WHERE id = ?", [cuentas.ana.id]);
    const d = new Date();
    d.setDate(d.getDate() + 28 + ((8 - d.getDay()) % 7));
    const lunes = formatearFechaISO(d);
    const r = await pedir('ana', 'POST', '/rh/solicitudes', {
      ...conReposicion({ fecha_inicio: lunes, fecha_fin: lunes }, lunes, '17:00', '18:00'),
      tipo: 'vacaciones',
      tipo_motivo: 'salud',
    });
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    assert.strictEqual(r.body.solicitud.tipo_motivo, null);
    assert.strictEqual(r.body.solicitud.reposicion_fecha, null);
  });

  test('el tipo de motivo y la reposición no salen en bitácora, avisos, calendario ni ausencias de juntas', async () => {
    const dia = enDias(270);
    const reposicion = enDias(299);
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    try {
      const id = await crear('ana', conReposicion(porHoras(dia, '09:00', '11:00'), reposicion, '17:45', '19:45'));
      await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar', firma: FIRMA });
    } finally {
      restaurar();
    }
    const avisos = await query('SELECT mensaje FROM notificaciones WHERE usuario_id = ?', [cuentas.ana.id]);
    const calendario = await pedir('rh', 'GET', `/rh/calendario?mes=${dia.slice(0, 7)}`);
    const juntas = await pedir('administrador', 'GET', `/juntas/ausencias?desde=${dia}&hasta=${reposicion}`);
    assert.strictEqual(calendario.statusCode, 200, JSON.stringify(calendario.body));
    assert.strictEqual(juntas.statusCode, 200, JSON.stringify(juntas.body));
    assert.ok(JSON.stringify(calendario.body).includes(dia), 'el permiso aprobado sí sale en el calendario');
    assert.ok(JSON.stringify(juntas.body).includes(dia), 'el permiso aprobado sí sale en las ausencias');
    const texto = lineas.join('\n') + JSON.stringify([avisos, calendario.body, juntas.body]);
    for (const prohibido of ['tipo_motivo', 'reposicion', 'salud', '17:45', '19:45', reposicion.split('-').reverse().join('-')]) {
      assert.ok(!texto.includes(prohibido), prohibido);
    }
  });
});

describe('traslapes con solicitudes pendientes o aprobadas del mismo usuario', () => {
  test('un día completo que toca otro día completo da 409', async () => {
    await crear('beto', diaCompleto(enDias(50), enDias(52)));
    for (const [ini, fin] of [
      [enDias(52), enDias(53)],
      [enDias(49), enDias(50)],
      [enDias(51), enDias(51)],
      [enDias(48), enDias(55)],
    ]) {
      const r = await pedir('beto', 'POST', '/rh/solicitudes', diaCompleto(ini, fin));
      assert.strictEqual(r.statusCode, 409, `${ini} a ${fin}`);
    }
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', diaCompleto(enDias(53), enDias(54)))).statusCode, 201);
  });

  test('las horas se traslapan solo dentro del mismo día y las contiguas no', async () => {
    const dia = enDias(60);
    await crear('beto', porHoras(dia, '09:00', '11:00'));
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', porHoras(dia, '10:00', '12:00'))).statusCode, 409);
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', porHoras(dia, '08:00', '09:30'))).statusCode, 409);
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', porHoras(dia, '09:30', '10:00'))).statusCode, 409);
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', porHoras(dia, '11:00', '12:00'))).statusCode, 201);
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', porHoras(dia, '07:00', '09:00'))).statusCode, 201);
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', porHoras(enDias(61), '09:00', '11:00'))).statusCode, 201);
  });

  test('un permiso por horas y uno de día completo el mismo día se traslapan, en cualquier orden', async () => {
    const dia = enDias(70);
    await crear('beto', porHoras(dia, '09:00', '10:00'));
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', diaCompleto(dia))).statusCode, 409);
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', diaCompleto(enDias(69), enDias(71)))).statusCode, 409);
    const otro = enDias(75);
    await crear('beto', diaCompleto(otro));
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', porHoras(otro, '15:00', '16:00'))).statusCode, 409);
  });

  test('las rechazadas, las canceladas y las de otras personas no estorban', async () => {
    const dia = enDias(80);
    const rechazada = await crear('ana', diaCompleto(dia));
    const cancelada = await crear('ana', diaCompleto(enDias(81)));
    assert.strictEqual((await pedir('rh', 'PATCH', `/rh/solicitudes/${rechazada}/resolver`, { decision: 'rechazar', motivo_rechazo: 'Hay cierre' })).statusCode, 200);
    assert.strictEqual((await pedir('ana', 'PATCH', `/rh/solicitudes/${cancelada}/cancelar`, {})).statusCode, 200);
    assert.strictEqual((await pedir('ana', 'POST', '/rh/solicitudes', diaCompleto(dia, enDias(81)))).statusCode, 201);
    // Beto pide el mismo día que Ana: no hay problema.
    assert.strictEqual((await pedir('beto', 'POST', '/rh/solicitudes', diaCompleto(dia, enDias(81)))).statusCode, 201);
  });

  test('una aprobada sigue estorbando', async () => {
    const dia = enDias(90);
    const id = await crear('ana', diaCompleto(dia));
    assert.strictEqual((await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar', firma: FIRMA })).statusCode, 200);
    assert.strictEqual((await pedir('ana', 'POST', '/rh/solicitudes', diaCompleto(dia))).statusCode, 409);
  });

  test('dos peticiones iguales al mismo tiempo: una se guarda y la otra recibe 409', async () => {
    const cuerpo = diaCompleto(enDias(100));
    const [a, b] = await Promise.all([
      pedir('beto', 'POST', '/rh/solicitudes', cuerpo),
      pedir('beto', 'POST', '/rh/solicitudes', cuerpo),
    ]);
    assert.deepStrictEqual([a.statusCode, b.statusCode].sort(), [201, 409]);
  });
});

describe('mis solicitudes', () => {
  test('GET /rh/solicitudes/mias solo trae las propias, de la más reciente a la más antigua', async () => {
    await crear('ana', diaCompleto(enDias(110)));
    await crear('ana', diaCompleto(enDias(112)));
    const r = await pedir('ana', 'GET', '/rh/solicitudes/mias');
    assert.strictEqual(r.statusCode, 200);
    assert.ok(r.body.solicitudes.length >= 2);
    for (const s of r.body.solicitudes) assert.strictEqual(s.usuario_id, cuentas.ana.id);
    const ids = r.body.solicitudes.map((s) => s.id);
    assert.deepStrictEqual(ids, [...ids].sort((x, y) => y - x));
    const deBeto = await pedir('beto', 'GET', '/rh/solicitudes/mias');
    for (const s of deBeto.body.solicitudes) assert.strictEqual(s.usuario_id, cuentas.beto.id);
    const sinNada = await pedir('rh', 'GET', '/rh/solicitudes/mias');
    for (const s of sinNada.body.solicitudes) assert.strictEqual(s.usuario_id, cuentas.rh.id);
  });

  test('la solicitud rechazada muestra su motivo de rechazo a quien la pidió', async () => {
    const id = await crear('ana', diaCompleto(enDias(115)));
    await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'rechazar', motivo_rechazo: 'Semana de cierre' });
    const r = await pedir('ana', 'GET', '/rh/solicitudes/mias');
    const s = r.body.solicitudes.find((x) => x.id === id);
    assert.strictEqual(s.estado, 'rechazada');
    assert.strictEqual(s.motivo_rechazo, 'Semana de cierre');
  });
});

describe('cancelar', () => {
  test('el dueño cancela su solicitud pendiente', async () => {
    const id = await crear('ana', diaCompleto(enDias(120)));
    const r = await pedir('ana', 'PATCH', `/rh/solicitudes/${id}/cancelar`, {});
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.solicitud.estado, 'cancelada');
  });

  test('la solicitud de otra persona responde 404 y no se toca', async () => {
    const id = await crear('ana', diaCompleto(enDias(125)));
    const r = await pedir('beto', 'PATCH', `/rh/solicitudes/${id}/cancelar`, {});
    assert.strictEqual(r.statusCode, 404);
    const inexistente = await pedir('beto', 'PATCH', '/rh/solicitudes/99999999/cancelar', {});
    assert.strictEqual(inexistente.statusCode, 404);
    assert.strictEqual(inexistente.body.mensaje, r.body.mensaje);
    const [fila] = await query('SELECT estado FROM rh_solicitudes WHERE id = ?', [id]);
    assert.strictEqual(fila.estado, 'pendiente');
  });

  test('una ya resuelta o ya cancelada da 409', async () => {
    const aprobada = await crear('ana', diaCompleto(enDias(130)));
    await pedir('rh', 'PATCH', `/rh/solicitudes/${aprobada}/resolver`, { decision: 'aprobar', firma: FIRMA });
    assert.strictEqual((await pedir('ana', 'PATCH', `/rh/solicitudes/${aprobada}/cancelar`, {})).statusCode, 409);
    const cancelada = await crear('ana', diaCompleto(enDias(131)));
    await pedir('ana', 'PATCH', `/rh/solicitudes/${cancelada}/cancelar`, {});
    assert.strictEqual((await pedir('ana', 'PATCH', `/rh/solicitudes/${cancelada}/cancelar`, {})).statusCode, 409);
  });
});

describe('aprobaciones', () => {
  test('lista pendientes (más antiguas primero) e historial (más recientes primero) con el nombre del solicitante', async () => {
    const primera = await crear('ana', diaCompleto(enDias(140)));
    const segunda = await crear('beto', diaCompleto(enDias(141)));
    const pendientes = await pedir('rh', 'GET', '/rh/solicitudes?estado=pendiente');
    assert.strictEqual(pendientes.statusCode, 200);
    for (const s of pendientes.body.solicitudes) assert.strictEqual(s.estado, 'pendiente');
    const ids = pendientes.body.solicitudes.map((s) => s.id);
    assert.ok(ids.indexOf(primera) !== -1 && ids.indexOf(primera) < ids.indexOf(segunda));
    assert.deepStrictEqual(ids, [...ids].sort((x, y) => x - y));
    const deAna = pendientes.body.solicitudes.find((s) => s.id === primera);
    assert.strictEqual(deAna.nombre_solicitante, cuentas.ana.nombre);

    await pedir('rh', 'PATCH', `/rh/solicitudes/${primera}/resolver`, { decision: 'aprobar', firma: FIRMA });
    await pedir('beto', 'PATCH', `/rh/solicitudes/${segunda}/cancelar`, {});
    const historial = await pedir('administrador', 'GET', '/rh/solicitudes?estado=historial');
    assert.strictEqual(historial.statusCode, 200);
    for (const s of historial.body.solicitudes) assert.notStrictEqual(s.estado, 'pendiente');
    const hist = historial.body.solicitudes.map((s) => s.id);
    assert.ok(hist.includes(primera) && hist.includes(segunda));
    const resuelta = historial.body.solicitudes.find((s) => s.id === primera);
    assert.strictEqual(resuelta.resuelto_por, cuentas.rh.id);
    assert.strictEqual(resuelta.nombre_resuelto_por, cuentas.rh.nombre);
  });

  test('aprobar guarda quién y cuándo, y avisa al solicitante', async () => {
    const id = await crear('ana', diaCompleto(enDias(150), enDias(152)));
    const r = await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar', firma: FIRMA });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.solicitud.estado, 'aprobada');
    const [fila] = await query('SELECT estado, resuelto_por, resuelto_en, motivo_rechazo FROM rh_solicitudes WHERE id = ?', [id]);
    assert.strictEqual(fila.estado, 'aprobada');
    assert.strictEqual(fila.resuelto_por, cuentas.rh.id);
    assert.ok(fila.resuelto_en);
    assert.strictEqual(fila.motivo_rechazo, null);
    const avisos = await query('SELECT mensaje, leida FROM notificaciones WHERE usuario_id = ? ORDER BY id DESC LIMIT 1', [cuentas.ana.id]);
    const [d1, m1, a1] = enDias(150).split('-').reverse();
    const [d2, m2, a2] = enDias(152).split('-').reverse();
    assert.strictEqual(avisos[0].mensaje, `Tu permiso del ${d1}-${m1}-${a1} al ${d2}-${m2}-${a2} fue aprobado.`);
    assert.strictEqual(avisos[0].leida, 0);
  });

  test('rechazar exige motivo y se lo cuenta al solicitante; el aviso de un permiso por horas dice las horas', async () => {
    const dia = enDias(160);
    const id = await crear('ana', porHoras(dia, '09:00', '11:00'));
    const sin = await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'rechazar' });
    assert.strictEqual(sin.statusCode, 400);
    const espacios = await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'rechazar', motivo_rechazo: '   ' });
    assert.strictEqual(espacios.statusCode, 400);
    const largo = await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'rechazar', motivo_rechazo: 'x'.repeat(501) });
    assert.strictEqual(largo.statusCode, 400);
    const [fila0] = await query('SELECT estado FROM rh_solicitudes WHERE id = ?', [id]);
    assert.strictEqual(fila0.estado, 'pendiente');

    const r = await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'rechazar', motivo_rechazo: ' Hay una junta ' });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.solicitud.estado, 'rechazada');
    assert.strictEqual(r.body.solicitud.motivo_rechazo, 'Hay una junta');
    const [d, m, a] = dia.split('-').reverse();
    const avisos = await query('SELECT mensaje FROM notificaciones WHERE usuario_id = ? ORDER BY id DESC LIMIT 1', [cuentas.ana.id]);
    assert.strictEqual(avisos[0].mensaje, `Tu permiso del ${d}-${m}-${a} de 09:00 a 11:00 fue rechazado. Motivo: Hay una junta`);
  });

  test('una decisión que no es aprobar ni rechazar da 400 y un id inexistente da 404', async () => {
    const id = await crear('ana', diaCompleto(enDias(165)));
    assert.strictEqual((await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'quizá' })).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, {})).statusCode, 400);
    assert.strictEqual((await pedir('rh', 'PATCH', '/rh/solicitudes/99999999/resolver', { decision: 'aprobar', firma: FIRMA })).statusCode, 404);
  });

  test('una ya resuelta o cancelada da 409', async () => {
    const id = await crear('ana', diaCompleto(enDias(170)));
    assert.strictEqual((await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar', firma: FIRMA })).statusCode, 200);
    assert.strictEqual((await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'rechazar', motivo_rechazo: 'Tarde' })).statusCode, 409);
    const cancelada = await crear('ana', diaCompleto(enDias(171)));
    await pedir('ana', 'PATCH', `/rh/solicitudes/${cancelada}/cancelar`, {});
    assert.strictEqual((await pedir('rh', 'PATCH', `/rh/solicitudes/${cancelada}/resolver`, { decision: 'aprobar', firma: FIRMA })).statusCode, 409);
  });

  test('dos resoluciones al mismo tiempo: una gana, la otra recibe 409 y solo hay un aviso', async () => {
    const id = await crear('ana', diaCompleto(enDias(180)));
    const antes = await query('SELECT COUNT(*) AS n FROM notificaciones WHERE usuario_id = ?', [cuentas.ana.id]);
    const [a, b] = await Promise.all([
      pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar', firma: FIRMA }),
      pedir('administrador', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'rechazar', motivo_rechazo: 'No procede' }),
    ]);
    assert.deepStrictEqual([a.statusCode, b.statusCode].sort(), [200, 409]);
    const [fila] = await query('SELECT estado FROM rh_solicitudes WHERE id = ?', [id]);
    const ganadora = a.statusCode === 200 ? 'aprobada' : 'rechazada';
    assert.strictEqual(fila.estado, ganadora);
    const despues = await query('SELECT COUNT(*) AS n FROM notificaciones WHERE usuario_id = ?', [cuentas.ana.id]);
    assert.strictEqual(Number(despues[0].n), Number(antes[0].n) + 1);
  });

  test('nadie resuelve su propia solicitud, aunque sea de RH o administrador', async () => {
    for (const quien of ['rh', 'administrador']) {
      const id = await crear(quien, diaCompleto(enDias(190 + (quien === 'rh' ? 0 : 3))));
      const r = await pedir(quien, 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar', firma: FIRMA });
      assert.strictEqual(r.statusCode, 403, quien);
      assert.match(r.body.mensaje, /propia solicitud/);
      const [fila] = await query('SELECT estado FROM rh_solicitudes WHERE id = ?', [id]);
      assert.strictEqual(fila.estado, 'pendiente');
    }
  });

  test('otra persona de RH sí puede resolver la solicitud del administrador', async () => {
    const id = await crear('administrador', diaCompleto(enDias(196)));
    const r = await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar', firma: FIRMA });
    assert.strictEqual(r.statusCode, 200);
  });

  test('si el aviso falla, la resolución se queda guardada y se registra el error', async () => {
    const id = await crear('ana', diaCompleto(enDias(220)));
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    const simulacro = mock.method(NotificacionModel, 'crear', async () => {
      throw new Error('falla simulada');
    });
    try {
      const r = await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'aprobar', firma: FIRMA });
      assert.strictEqual(r.statusCode, 200);
      assert.strictEqual(simulacro.mock.callCount(), 1);
    } finally {
      simulacro.mock.restore();
      restaurar();
    }
    const [fila] = await query('SELECT estado FROM rh_solicitudes WHERE id = ?', [id]);
    assert.strictEqual(fila.estado, 'aprobada');
    assert.ok(lineas.some((l) => l.includes('error_interno')));
  });

  test('crear, cancelar y resolver dejan huella en la bitácora sin el motivo', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    try {
      const id = await crear('ana', diaCompleto(enDias(230), enDias(230), 'Motivo privado'));
      await pedir('rh', 'PATCH', `/rh/solicitudes/${id}/resolver`, { decision: 'rechazar', motivo_rechazo: 'Razón privada' });
      const otro = await crear('ana', diaCompleto(enDias(231)));
      await pedir('ana', 'PATCH', `/rh/solicitudes/${otro}/cancelar`, {});
    } finally {
      restaurar();
    }
    const texto = lineas.join('\n');
    assert.match(texto, /rh_solicitud_creada/);
    assert.match(texto, /rh_solicitud_resuelta/);
    assert.match(texto, /rh_solicitud_cancelada/);
    assert.doesNotMatch(texto, /Motivo privado|Razón privada/);
  });
});
