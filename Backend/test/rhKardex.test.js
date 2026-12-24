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
 * Rebanada 165: kardex de vacaciones e historial anterior al sistema.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

const hoy = new Date();
const dia = (anios, meses = 0, dias = 0) => new Date(hoy.getFullYear() + anios, hoy.getMonth() + meses, hoy.getDate() + dias);
const iso = (fecha) => formatearFechaISO(fecha);
/** Lunes de la semana de `fecha`. */
const lunesDe = (fecha) => new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() - ((fecha.getDay() + 6) % 7));
const sumar = (fecha, dias) => new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + dias);
/** Cuerpo del historial: `habiles` días seguidos desde el lunes de hace `semanas` semanas. */
const registro = (semanas, habiles = 5, extra = {}) => {
  const lunes = lunesDe(dia(0, 0, -7 * semanas));
  return { fecha_inicio: iso(lunes), fecha_fin: iso(sumar(lunes, habiles - 1)), dias: habiles, ...extra };
};
/** Ingreso hace 3 años y un día: tres periodos cumplidos. */
const INGRESO = iso(dia(-3, 0, -1));

async function nuevaCuenta(clave, rolGeneral, rolRh) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
  await query("UPDATE usuarios SET area = 'zz_test_sin_encargado' WHERE id = ?", [cuentas[clave].id]);
  if (rolRh) {
    await query(
      "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
      [cuentas[clave].id, rolRh],
    );
  }
  tokens[clave] = await iniciarSesion(servidor.puerto, cuentas[clave].correo, cuentas[clave].password);
}

const fijarIngreso = (clave, fecha) => query('UPDATE usuarios SET fecha_ingreso = ? WHERE id = ?', [fecha, cuentas[clave].id]);
const historialDe = (clave) => `/rh/vacaciones/empleados/${cuentas[clave].id}/historial`;
const kardexDe = (clave) => `/rh/vacaciones/empleados/${cuentas[clave].id}/kardex`;

async function registrar(clave, cuerpo, quien = 'rh') {
  const r = await pedir(quien, 'POST', historialDe(clave), cuerpo);
  assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
  return r.body.id;
}

async function kardex(clave) {
  const r = await pedir('rh', 'GET', kardexDe(clave));
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  return r.body.kardex;
}

async function conBitacora(accion) {
  const eventos = [];
  const original = bitacora.registrar;
  bitacora.registrar = (evento, req, extra) => {
    eventos.push({ evento, extra });
    return original(evento, req, extra);
  };
  try {
    await accion();
  } finally {
    bitacora.registrar = original;
  }
  return eventos;
}

const borrarSolicitudes = () =>
  query('DELETE FROM rh_solicitudes WHERE usuario_id IN (?, ?, ?, ?, ?, ?)', Object.values(cuentas).map((c) => c.id));

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await nuevaCuenta('rh', 'administrativo', 'rh');
  await nuevaCuenta('admin', 'administrador', null);
  await nuevaCuenta('ana', 'auxiliar', 'empleado');
  await nuevaCuenta('beto', 'contador', 'empleado');
  await nuevaCuenta('carla', 'contador', 'empleado');
  await nuevaCuenta('sinModulo', 'contador', null);
});

after(async () => {
  await borrarSolicitudes();
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('columna', () => {
  test('rh_solicitudes.registro_anterior es obligatoria y empieza en 0', async () => {
    const [columna] = await query("SHOW COLUMNS FROM rh_solicitudes WHERE Field = 'registro_anterior'");
    assert.ok(columna, 'falta la columna');
    assert.deepStrictEqual([columna.Type, columna.Null, columna.Default], ['tinyint(1)', 'NO', '0']);
  });
});

describe('ver el kardex', () => {
  test('cada quien ve el suyo, con persona, ingreso, antigüedad y fecha; el propio no se edita', async () => {
    await fijarIngreso('ana', INGRESO);
    const r = await pedir('ana', 'GET', '/rh/vacaciones/kardex');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const k = r.body.kardex;
    assert.deepStrictEqual(k.persona, { id: cuentas.ana.id, nombre: cuentas.ana.nombre });
    assert.strictEqual(k.fecha_ingreso, INGRESO);
    assert.strictEqual(k.antiguedad.anios, 3);
    assert.strictEqual(k.al, iso(hoy));
    assert.strictEqual(k.puede_editar, false);
    assert.strictEqual(k.renglones[0].tipo, 'ingreso');
    assert.strictEqual(k.totales.saldo - k.totales.pendientes, k.totales.disponibles);
    assert.ok(k.informativos.proporcion >= 0);
  });

  test('nadie con solo «Mis solicitudes» lee el de otra persona', async () => {
    assert.strictEqual((await pedir('beto', 'GET', kardexDe('ana'))).statusCode, 403);
    assert.strictEqual((await pedir('sinModulo', 'GET', '/rh/vacaciones/kardex')).statusCode, 403);
  });

  test('RH y un administrador ven el de otros y pueden editarlo; el suyo no', async () => {
    assert.strictEqual((await kardex('ana')).puede_editar, true);
    assert.strictEqual((await kardex('rh')).puede_editar, false);
    const delAdmin = await pedir('admin', 'GET', kardexDe('ana'));
    assert.strictEqual(delAdmin.body.kardex.puede_editar, true);
  });

  test('con «Ajustes de vacaciones» en solo lectura se ve y no se edita', async () => {
    await query(
      "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', 'vacaciones_ajustes', 'lectura')",
      [cuentas.rh.id],
    );
    try {
      assert.strictEqual((await kardex('ana')).puede_editar, false);
      assert.strictEqual((await pedir('rh', 'POST', historialDe('ana'), registro(4))).statusCode, 403);
      assert.strictEqual((await pedir('rh', 'PATCH', '/rh/vacaciones/historial/1/anular', {})).statusCode, 403);
    } finally {
      await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'rh'", [cuentas.rh.id]);
    }
  });

  test('404 si la cuenta no existe o no tiene el módulo', async () => {
    assert.strictEqual((await pedir('rh', 'GET', '/rh/vacaciones/empleados/999999999/kardex')).statusCode, 404);
    assert.strictEqual((await pedir('rh', 'GET', kardexDe('sinModulo'))).statusCode, 404);
  });

  test('sin fecha de ingreso no hay renglones', async () => {
    const k = await kardex('carla');
    assert.deepStrictEqual([k.fecha_ingreso, k.antiguedad, k.renglones], [null, null, []]);
    assert.deepStrictEqual(k.informativos, { proporcion: null, prima_estimada: null });
  });
});

describe('registrar vacaciones anteriores', () => {
  before(async () => {
    await borrarSolicitudes();
    await fijarIngreso('ana', INGRESO);
  });

  test('queda aprobada, sin encargado ni motivo, a nombre de quien la capturó y sin avisos; la bitácora solo lleva ids', async () => {
    const avisos = async () => (await query('SELECT COUNT(*) AS n FROM notificaciones WHERE usuario_id = ?', [cuentas.ana.id]))[0].n;
    const antes = await avisos();
    let id;
    const cuerpo = registro(10, 5, { dias: 4 }); // con un festivo, y más de 30 días atrás
    const eventos = await conBitacora(async () => {
      id = await registrar('ana', cuerpo);
    });
    const [fila] = await query(
      `SELECT usuario_id, tipo, estado, registro_anterior, encargado_id, motivo, dias_habiles, resuelto_por,
              resuelto_en IS NOT NULL AS resuelta FROM rh_solicitudes WHERE id = ?`,
      [id],
    );
    assert.deepStrictEqual(
      { ...fila, resuelta: Number(fila.resuelta) },
      {
        usuario_id: cuentas.ana.id,
        tipo: 'vacaciones',
        estado: 'aprobada',
        registro_anterior: 1,
        encargado_id: null,
        motivo: '',
        dias_habiles: 4,
        resuelto_por: cuentas.rh.id,
        resuelta: 1,
      },
    );
    assert.strictEqual(await avisos(), antes);
    const evento = eventos.find((e) => e.evento === 'rh_historial_registrado');
    assert.deepStrictEqual(evento.extra, { solicitud_id: id, usuario_id: cuentas.ana.id });

    const k = await kardex('ana');
    const renglon = k.renglones.find((r) => r.id === id);
    assert.deepStrictEqual([renglon.tomadas, renglon.registro_anterior, renglon.fecha_fin], [4, true, cuerpo.fecha_fin]);
    assert.strictEqual(k.totales.tomadas, 4);
    const saldo = await pedir('ana', 'GET', '/rh/vacaciones/saldo');
    assert.strictEqual(saldo.body.saldo.disponibles, k.totales.disponibles);
  });

  test('400: fechas invertidas o futuras, antes del ingreso, sin días hábiles o días de más', async () => {
    for (const cuerpo of [
      {},
      registro(8, 5, { dias: 6 }),
      { fecha_inicio: iso(dia(0, 0, -5)), fecha_fin: iso(dia(0, 0, 1)), dias: 1 },
      registro(4 * 52),
    ]) {
      const r = await pedir('rh', 'POST', historialDe('ana'), cuerpo);
      assert.strictEqual(r.statusCode, 400, JSON.stringify([cuerpo, r.body]));
      assert.ok(r.body.mensaje);
    }
  });

  test('403 la propia, también para un administrador; 404 quien no existe o no tiene el módulo', async () => {
    await fijarIngreso('rh', INGRESO);
    await fijarIngreso('admin', INGRESO);
    assert.strictEqual((await pedir('rh', 'POST', historialDe('rh'), registro(5))).statusCode, 403);
    assert.strictEqual((await pedir('admin', 'POST', historialDe('admin'), registro(5))).statusCode, 403);
    assert.strictEqual((await pedir('rh', 'POST', historialDe('sinModulo'), registro(5))).statusCode, 404);
    assert.strictEqual((await pedir('rh', 'POST', '/rh/vacaciones/empleados/999999999/historial', registro(5))).statusCode, 404);
    assert.strictEqual((await pedir('ana', 'POST', historialDe('beto'), registro(5))).statusCode, 403);
  });

  test('409: sin fecha de ingreso, traslape con una pendiente o aprobada, o no cabe en sus periodos', async () => {
    assert.strictEqual((await pedir('rh', 'POST', historialDe('carla'), registro(5))).statusCode, 409);

    await query(
      `INSERT INTO rh_solicitudes (usuario_id, fecha_inicio, fecha_fin, motivo, estado)
       VALUES (?, ?, ?, 'x', 'pendiente')`,
      [cuentas.ana.id, registro(20).fecha_inicio, registro(20).fecha_inicio],
    );
    assert.strictEqual((await pedir('rh', 'POST', historialDe('ana'), registro(20))).statusCode, 409);
    assert.strictEqual((await pedir('rh', 'POST', historialDe('ana'), registro(10))).statusCode, 409);

    await fijarIngreso('beto', iso(dia(-1, 0, -1))); // un periodo de 12 días
    await registrar('beto', registro(30));
    await registrar('beto', registro(31));
    const r = await pedir('rh', 'POST', historialDe('beto'), registro(32));
    assert.strictEqual(r.statusCode, 409, JSON.stringify(r.body));
    await registrar('beto', registro(32, 2));
  });

  test('dos registros simultáneos que juntos no caben: solo uno pasa', async () => {
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [cuentas.beto.id]);
    await registrar('beto', registro(30));
    const respuestas = await Promise.all([
      pedir('rh', 'POST', historialDe('beto'), registro(31)),
      pedir('rh', 'POST', historialDe('beto'), registro(32)),
      pedir('rh', 'POST', historialDe('beto'), registro(33)),
    ]);
    assert.deepStrictEqual(respuestas.map((r) => r.statusCode).sort(), [201, 409, 409]);
  });
});

describe('dónde sale un registro anterior', () => {
  let id;
  let cuerpo;
  before(async () => {
    await borrarSolicitudes();
    await fijarIngreso('ana', INGRESO);
    cuerpo = registro(12);
    id = await registrar('ana', cuerpo);
    // Con encargado solo para probar que «Por autorizar» tampoco lo muestra.
    await query('UPDATE rh_solicitudes SET encargado_id = ? WHERE id = ?', [cuentas.beto.id, id]);
  });

  test('no sale en «Mis solicitudes», «Aprobaciones» ni «Por autorizar»', async () => {
    for (const [quien, ruta] of [
      ['ana', '/rh/solicitudes/mias'],
      ['rh', '/rh/solicitudes?estado=historial'],
      ['beto', '/rh/solicitudes/mi-equipo?estado=historial'],
    ]) {
      const r = await pedir(quien, 'GET', ruta);
      assert.strictEqual(r.statusCode, 200);
      assert.ok(!r.body.solicitudes.some((s) => s.id === id), ruta);
    }
    await query('UPDATE rh_solicitudes SET encargado_id = NULL WHERE id = ?', [id]);
  });

  test('sí sale en los calendarios de ausencias', async () => {
    const r = await pedir('rh', 'GET', `/rh/calendario?mes=${cuerpo.fecha_inicio.slice(0, 7)}`);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.ok(r.body.ausencias.some((a) => a.persona.id === cuentas.ana.id && a.fecha_inicio === cuerpo.fecha_inicio));
  });

  test('las rutas de solicitudes por id no lo cambian', async () => {
    const foto = async () => ({ ...(await query('SELECT * FROM rh_solicitudes WHERE id = ?', [id]))[0] });
    const antes = await foto();
    for (const [quien, metodo, ruta, datos, codigo] of [
      ['ana', 'GET', 'pase', undefined, 409],
      ['ana', 'PATCH', 'cancelar', {}, 409],
      ['rh', 'PATCH', 'resolver', { decision: 'rechazar', motivo_rechazo: 'x' }, 409],
      ['beto', 'PATCH', 'visto-bueno', { decision: 'aprobar' }, 404],
      ['rh', 'PATCH', 'encargado', { encargado_id: null }, 409],
      ['rh', 'PATCH', 'reposicion', { cumplida: true }, 409],
    ]) {
      const r = await pedir(quien, metodo, `/rh/solicitudes/${id}/${ruta}`, datos);
      assert.strictEqual(r.statusCode, codigo, `${ruta}: ${JSON.stringify(r.body)}`);
    }
    assert.deepStrictEqual(await foto(), antes);
  });
});

describe('anular un registro anterior', () => {
  const anular = (quien, id) => pedir(quien, 'PATCH', `/rh/vacaciones/historial/${id}/anular`, {});

  test('pasa a cancelada sin borrarse, los días vuelven al saldo y la bitácora solo lleva ids; dos veces es 409', async () => {
    await borrarSolicitudes();
    await fijarIngreso('ana', INGRESO);
    const antes = (await kardex('ana')).totales.disponibles;
    const id = await registrar('ana', registro(12));
    const eventos = await conBitacora(async () => {
      assert.strictEqual((await anular('rh', id)).statusCode, 200);
    });
    assert.deepStrictEqual(eventos.find((e) => e.evento === 'rh_historial_anulado').extra, {
      solicitud_id: id,
      usuario_id: cuentas.ana.id,
    });
    const [fila] = await query('SELECT estado FROM rh_solicitudes WHERE id = ?', [id]);
    assert.strictEqual(fila.estado, 'cancelada');
    const k = await kardex('ana');
    assert.strictEqual(k.totales.disponibles, antes);
    assert.ok(!k.renglones.some((r) => r.id === id));
    assert.strictEqual((await anular('rh', id)).statusCode, 409);
  });

  test('404 lo que no es un registro anterior y 403 el propio', async () => {
    const normal = await query(
      "INSERT INTO rh_solicitudes (usuario_id, tipo, fecha_inicio, fecha_fin, motivo, dias_habiles, estado) VALUES (?, 'vacaciones', ?, ?, '', 1, 'aprobada')",
      [cuentas.ana.id, INGRESO, INGRESO],
    );
    assert.strictEqual((await anular('rh', normal.insertId)).statusCode, 404);
    assert.strictEqual((await anular('rh', 999999999)).statusCode, 404);
    assert.strictEqual((await anular('rh', 'abc')).statusCode, 404);
    await fijarIngreso('rh', INGRESO);
    const propio = await registrar('rh', registro(15), 'admin');
    assert.strictEqual((await anular('rh', propio)).statusCode, 403);
    assert.strictEqual((await anular('ana', propio)).statusCode, 403);
    const [fila] = await query('SELECT estado FROM rh_solicitudes WHERE id = ?', [propio]);
    assert.strictEqual(fila.estado, 'aprobada');
  });
});

describe('cambiar la fecha de ingreso con vacaciones ya registradas', () => {
  const cambiarIngreso = (fecha) =>
    pedir('rh', 'PATCH', `/rh/vacaciones/empleados/${cuentas.ana.id}/ingreso`, { fecha_ingreso: fecha });

  test('409 si queda después de unas vacaciones aunque los días quepan; el mismo día o tras anularlas, sí', async () => {
    await borrarSolicitudes();
    await fijarIngreso('ana', INGRESO);
    const cuerpo = registro(130);
    const id = await registrar('ana', cuerpo);
    const posterior = iso(dia(-2, 0, -1));
    const r = await cambiarIngreso(posterior);
    assert.strictEqual(r.statusCode, 409);
    assert.match(r.body.mensaje, /vacaciones registradas antes de esa fecha/);
    assert.strictEqual((await kardex('ana')).fecha_ingreso, INGRESO, 'no cambia');

    assert.strictEqual((await cambiarIngreso(cuerpo.fecha_inicio)).statusCode, 200);
    await pedir('rh', 'PATCH', `/rh/vacaciones/historial/${id}/anular`, {});
    assert.strictEqual((await cambiarIngreso(posterior)).statusCode, 200);
  });
});

// Rebanada 167: importar el kardex de CONTPAQi ya leído en el navegador.
describe('importar un kardex', () => {
  const importar = (clave, cuerpo, quien = 'rh') =>
    pedir(quien, 'POST', kardexDe(clave), { ensayo: false, reemplazar_ingreso: false, fecha_ingreso: INGRESO, registros: [], ...cuerpo });
  const ingresoDe = async (clave) =>
    (await query("SELECT DATE_FORMAT(fecha_ingreso, '%Y-%m-%d') AS f FROM usuarios WHERE id = ?", [cuentas[clave].id]))[0].f;
  const registrosDe = (clave) =>
    query("SELECT id FROM rh_solicitudes WHERE usuario_id = ? AND registro_anterior = 1 AND estado = 'aprobada'", [cuentas[clave].id]);
  const resultados = (r) => r.body.registros.map((x) => x.resultado);

  before(async () => {
    for (const clave of ['importada', 'importada2', 'importada3']) await nuevaCuenta(clave, 'auxiliar', 'empleado');
  });

  test('el ensayo dice qué pasaría y no guarda nada', async () => {
    const r = await importar('importada', { ensayo: true, registros: [registro(20), registro(10, 3)] });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(resultados(r), ['nuevo', 'nuevo']);
    assert.deepStrictEqual(r.body.ingreso, { anterior: null, final: INGRESO });
    assert.strictEqual(r.body.totales.tomadas, 8);
    assert.strictEqual(await ingresoDe('importada'), null);
    assert.strictEqual((await registrosDe('importada')).length, 0);
  });

  test('guarda el ingreso y las vacaciones, en cualquier orden; el resultado es el del ensayo', async () => {
    const registros = [registro(10, 3), registro(20)];
    const ensayo = await importar('importada', { ensayo: true, registros });
    const eventos = await conBitacora(async () => {
      const r = await importar('importada', { registros });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.deepStrictEqual(r.body.totales, ensayo.body.totales);
    });
    assert.strictEqual(await ingresoDe('importada'), INGRESO);
    assert.strictEqual((await registrosDe('importada')).length, 2);
    assert.strictEqual((await kardex('importada')).totales.tomadas, 8);
    const evento = eventos.find((e) => e.evento === 'rh_kardex_importado');
    assert.deepStrictEqual(evento.extra, { usuario_id: cuentas.importada.id, nuevos: 2, cambio_ingreso: true });
  });

  test('importarlo otra vez no duplica nada', async () => {
    const r = await importar('importada', { registros: [registro(20), registro(10, 3)] });
    assert.deepStrictEqual(resultados(r), ['ya_estaba', 'ya_estaba']);
    assert.strictEqual((await registrosDe('importada')).length, 2);
  });

  test('un ingreso distinto del capturado solo se cambia si se pide', async () => {
    const otro = iso(dia(-4, 0, -1));
    const sinPedir = await importar('importada', { fecha_ingreso: otro });
    assert.deepStrictEqual(sinPedir.body.ingreso, { anterior: INGRESO, final: INGRESO });
    assert.strictEqual(await ingresoDe('importada'), INGRESO);
    const pedido = await importar('importada', { fecha_ingreso: otro, reemplazar_ingreso: true });
    assert.deepStrictEqual(pedido.body.ingreso, { anterior: INGRESO, final: otro });
    assert.strictEqual(await ingresoDe('importada'), otro);
  });

  test('lo que no se puede registrar se devuelve con su motivo y lo demás entra', async () => {
    const lunes = lunesDe(dia(0, 0, 14));
    const futura = { fecha_inicio: iso(lunes), fecha_fin: iso(lunes), dias: 1 };
    const antes = { fecha_inicio: iso(dia(-5)), fecha_fin: iso(dia(-5, 0, 6)), dias: 1 };
    const r = await importar('importada2', { registros: [futura, antes, registro(10), registro(10, 2), registro(8, 5, { dias: 9 })] });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(resultados(r), ['rechazado', 'rechazado', 'nuevo', 'rechazado', 'rechazado']);
    for (const x of r.body.registros) assert.strictEqual(Boolean(x.mensaje), x.resultado === 'rechazado');
    assert.strictEqual((await registrosDe('importada2')).length, 1);
  });

  test('si el ingreso nuevo choca con lo registrado, 409 y no se guarda nada', async () => {
    const r = await importar('importada2', { fecha_ingreso: iso(dia(0, 0, -1)), reemplazar_ingreso: true, registros: [registro(30)] });
    assert.strictEqual(r.statusCode, 409);
    assert.strictEqual(await ingresoDe('importada2'), INGRESO);
    assert.strictEqual((await registrosDe('importada2')).length, 1);
  });

  test('datos que no son un kardex, 400', async () => {
    const malos = [
      { fecha_ingreso: '14/12/2020' },
      { fecha_ingreso: null },
      { fecha_ingreso: iso(dia(0, 0, 1)) },
      { registros: null },
      { registros: [null] },
      { registros: Array.from({ length: 401 }, () => registro(10)) },
      { ensayo: undefined },
      { reemplazar_ingreso: 'true' },
    ];
    for (const malo of malos) assert.strictEqual((await importar('importada3', malo)).statusCode, 400, JSON.stringify(malo).slice(0, 80));
    assert.strictEqual(await ingresoDe('importada3'), null);
  });

  test('nadie importa el suyo; sin edición o sin la persona, no se puede', async () => {
    assert.strictEqual((await importar('rh', {})).statusCode, 403);
    assert.strictEqual((await importar('importada3', {}, 'importada')).statusCode, 403);
    const r = await pedir('rh', 'POST', '/rh/vacaciones/empleados/999999999/kardex', {
      ensayo: true,
      reemplazar_ingreso: false,
      fecha_ingreso: INGRESO,
      registros: [],
    });
    assert.strictEqual(r.statusCode, 404);
  });
});
