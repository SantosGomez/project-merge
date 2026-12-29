const assert = require('node:assert');
const { describe, test, before, after, afterEach } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearClienteDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query, conTransaccion } = require('../src/config/db');
const { formatearFechaISO } = require('../src/utils/dateUtils');
const CumplimientoModel = require('../src/models/CumplimientoModel');

/**
 * Rebanada 124: historial de cambios por celda (`cumplimientos_historial`). Se escribe una fila solo cuando algo cambió
 * de verdad, en la misma transacción que el guardado (celda individual y edición masiva). GET /cumplimientos/historial
 * lo lee con el mismo alcance de las rutas de celda. Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`.
 */

const PERIODO = '2026-05';
const HOY = formatearFechaISO(new Date());

let servidor;
const cuentas = {};
const tokens = {};
let iva;
let diot;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const guardar = (quien, clienteId, obligacionId, datos) =>
  pedir(quien, 'PUT', `/cumplimientos/clientes/${clienteId}/obligaciones/${obligacionId}/${PERIODO}`, datos);
const historial = (quien, clienteId, obligacionId = iva.id, periodo = PERIODO) =>
  pedir(quien, 'GET', `/cumplimientos/historial?cliente_id=${clienteId}&obligacion_id=${obligacionId}&periodo=${periodo}`);
const filas = (clienteId) =>
  query('SELECT * FROM cumplimientos_historial WHERE cliente_id = ? ORDER BY id ASC', [clienteId]);

async function clienteDe(quien, obligaciones = [iva]) {
  const cliente = await crearClienteDePrueba(cuentas[quien].id);
  for (const o of obligaciones) {
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, o.id]);
  }
  return cliente;
}

before(async () => {
  await prepararBaseDeDatos();
  const [base] = await query('SELECT DATABASE() AS base');
  assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
  servidor = await iniciarServidor();
  const roles = { administrador: 'administrador', contador: 'contador', contadorOtro: 'contador', sistemas: 'usuarios_de_sistema' };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  const catalogo = (await pedir('administrador', 'GET', '/cumplimientos/obligaciones')).body.obligaciones;
  iva = catalogo.find((o) => o.nombre === 'Pagos Definitivos de IVA');
  diot = catalogo.find((o) => o.nombre === 'DIOT');
});

afterEach(async () => {
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
});

after(async () => {
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  const [{ total }] = await query(
    `SELECT COUNT(*) AS total FROM cumplimientos_historial h
     WHERE h.usuario_id IN (SELECT id FROM usuarios WHERE nombre LIKE 'zz\\_test\\_%')
        OR h.cliente_id IN (SELECT id FROM clientes WHERE nombre LIKE 'zz\\_test\\_%')`,
  );
  assert.strictEqual(Number(total), 0, 'no deben quedar filas de historial de prueba');
  await cerrarBaseDeDatos();
});

describe('se escribe al cambiar', () => {
  test('guardar una celda nueva con otro estado escribe una fila con anterior vacío y quien cambió', async () => {
    const c = await clienteDe('contador');
    const r = await guardar('contador', c.id, iva.id, { estado: 'presentado', fecha_limite: '2026-06-17', fecha_cumplimiento: '2026-06-02' });
    assert.strictEqual(r.statusCode, 200);
    const lista = await filas(c.id);
    assert.strictEqual(lista.length, 1);
    const [fila] = lista;
    assert.strictEqual(fila.origen, 'celda');
    assert.strictEqual(fila.estado_anterior, null);
    assert.strictEqual(fila.estado_nuevo, 'presentado');
    assert.strictEqual(Number(fila.usuario_id), cuentas.contador.id);
    assert.strictEqual(fila.periodo, PERIODO);
    assert.strictEqual(fila.cambio_observaciones, 0);
  });

  test('un cambio de estado guarda el estado anterior y el nuevo', async () => {
    const c = await clienteDe('contador');
    await guardar('contador', c.id, iva.id, { estado: 'en_proceso' });
    await guardar('contador', c.id, iva.id, { estado: 'presentado', fecha_cumplimiento: '2026-06-02' });
    const lista = await filas(c.id);
    assert.strictEqual(lista.length, 2);
    assert.strictEqual(lista[1].estado_anterior, 'en_proceso');
    assert.strictEqual(lista[1].estado_nuevo, 'presentado');
  });

  test('guardar lo mismo no escribe nada', async () => {
    const c = await clienteDe('contador');
    await guardar('contador', c.id, iva.id, { estado: 'presentado', fecha_cumplimiento: '2026-06-02', observaciones: 'nota' });
    const antes = (await filas(c.id)).length;
    const r = await guardar('contador', c.id, iva.id, { estado: 'presentado', fecha_cumplimiento: '2026-06-02', observaciones: 'nota' });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual((await filas(c.id)).length, antes);
  });

  test('guardar una celda inexistente como pendiente y sin datos no escribe nada', async () => {
    const c = await clienteDe('contador');
    const r = await guardar('contador', c.id, iva.id, { estado: 'pendiente' });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual((await filas(c.id)).length, 0);
  });

  test('un cambio solo de observaciones marca el indicador y no copia el texto', async () => {
    const c = await clienteDe('contador');
    await guardar('contador', c.id, iva.id, { estado: 'en_proceso', observaciones: 'primera nota' });
    await guardar('contador', c.id, iva.id, { estado: 'en_proceso', observaciones: 'segunda nota' });
    const lista = await filas(c.id);
    assert.strictEqual(lista.length, 2);
    assert.strictEqual(lista[1].cambio_observaciones, 1);
    assert.strictEqual(lista[1].estado_anterior, 'en_proceso');
    assert.strictEqual(lista[1].estado_nuevo, 'en_proceso');
    assert.ok(!JSON.stringify(lista[1]).includes('segunda nota'));
  });

  test('un cambio de fecha de cumplimiento o de fecha límite también se registra', async () => {
    const c = await clienteDe('contador');
    await guardar('contador', c.id, iva.id, { estado: 'presentado', fecha_limite: '2026-06-17', fecha_cumplimiento: '2026-06-01' });
    await guardar('contador', c.id, iva.id, { estado: 'presentado', fecha_limite: '2026-06-17', fecha_cumplimiento: '2026-06-03' });
    await guardar('contador', c.id, iva.id, { estado: 'presentado', fecha_limite: '2026-06-20', fecha_cumplimiento: '2026-06-03' });
    const lista = await filas(c.id);
    assert.strictEqual(lista.length, 3);
    assert.strictEqual(formatearFechaISO(lista[1].fecha_cumplimiento_anterior), '2026-06-01');
    assert.strictEqual(formatearFechaISO(lista[1].fecha_cumplimiento_nueva), '2026-06-03');
    assert.strictEqual(formatearFechaISO(lista[2].fecha_limite_anterior), '2026-06-17');
    assert.strictEqual(formatearFechaISO(lista[2].fecha_limite_nueva), '2026-06-20');
  });

  test('una celda rechazada (no asignada) no escribe historial', async () => {
    const c = await clienteDe('contador', [iva]);
    const r = await guardar('contador', c.id, diot.id, { estado: 'presentado' });
    assert.strictEqual(r.statusCode, 400);
    assert.strictEqual((await filas(c.id)).length, 0);
  });
});

describe('edición masiva', () => {
  const masivo = (quien, ids, extra = {}) =>
    pedir(quien, 'POST', '/cumplimientos/masivo', {
      periodo: PERIODO,
      obligacion_id: iva.id,
      estado: 'presentado',
      fecha_cumplimiento: HOY,
      cliente_ids: ids,
      ...extra,
    });

  test('escribe una fila por cliente con origen masivo', async () => {
    const a = await clienteDe('contador');
    const b = await clienteDe('contador');
    const r = await masivo('contador', [a.id, b.id]);
    assert.strictEqual(r.body.actualizados, 2);
    for (const c of [a, b]) {
      const [fila] = await filas(c.id);
      assert.strictEqual((await filas(c.id)).length, 1);
      assert.strictEqual(fila.origen, 'masivo');
      assert.strictEqual(fila.estado_anterior, null);
      assert.strictEqual(fila.estado_nuevo, 'presentado');
      assert.strictEqual(Number(fila.usuario_id), cuentas.contador.id);
    }
  });

  test('repetirlo no escribe filas nuevas (nada cambió)', async () => {
    const a = await clienteDe('contador');
    await masivo('contador', [a.id]);
    await masivo('contador', [a.id]);
    assert.strictEqual((await filas(a.id)).length, 1);
  });

  test('tras una celda en proceso, el masivo registra En proceso a Presentado', async () => {
    const a = await clienteDe('contador');
    await guardar('contador', a.id, iva.id, { estado: 'en_proceso', fecha_limite: '2026-06-17' });
    await masivo('contador', [a.id]);
    const lista = await filas(a.id);
    assert.strictEqual(lista.length, 2);
    assert.strictEqual(lista[1].origen, 'masivo');
    assert.strictEqual(lista[1].estado_anterior, 'en_proceso');
    assert.strictEqual(lista[1].estado_nuevo, 'presentado');
  });

  test('un cliente omitido no deja historial', async () => {
    const ajeno = await clienteDe('contadorOtro');
    await masivo('contador', [ajeno.id]);
    assert.strictEqual((await filas(ajeno.id)).length, 0);
  });
});

describe('atomicidad', () => {
  test('si falla el guardado de la celda no queda fila de historial ni de celda', async () => {
    const c = await clienteDe('contador');
    // Un usuario que no existe rompe la llave de `actualizado_por`: la transacción completa se revierte.
    await assert.rejects(
      CumplimientoModel.guardarCelda(c.id, iva.id, PERIODO, { estado: 'presentado', fecha_limite: null, fecha_cumplimiento: null, observaciones: null }, {
        id: 999999999,
        rol: 'administrador',
      }),
    );
    assert.strictEqual((await filas(c.id)).length, 0);
    const celdas = await query('SELECT 1 FROM cumplimientos WHERE cliente_id = ?', [c.id]);
    assert.strictEqual(celdas.length, 0);
  });

  test('si falla el masivo no queda historial de ningún cliente', async () => {
    const a = await clienteDe('contador');
    const b = await clienteDe('contador');
    await assert.rejects(
      CumplimientoModel.guardarMasivo(
        { periodo: PERIODO, obligacionId: iva.id, estado: 'presentado', fechaCumplimiento: HOY, clienteIds: [a.id, b.id] },
        { id: 999999999, rol: 'administrador' },
      ),
    );
    assert.strictEqual((await filas(a.id)).length + (await filas(b.id)).length, 0);
  });

  test('el registro comparte la transacción: se revierte si algo falla después', async () => {
    const c = await clienteDe('contador');
    await assert.rejects(
      conTransaccion(async (ejecutar) => {
        await CumplimientoModel.registrarCambioDeCelda(ejecutar, {
          clienteId: c.id,
          obligacionId: iva.id,
          periodo: PERIODO,
          usuarioId: cuentas.contador.id,
          origen: 'celda',
          antes: null,
          despues: { estado: 'presentado', fecha_limite: null, fecha_cumplimiento: null, observaciones: null },
        });
        throw new Error('falla simulada');
      }),
      /falla simulada/,
    );
    assert.strictEqual((await filas(c.id)).length, 0);
  });
});

describe('GET /cumplimientos/historial', () => {
  test('devuelve las entradas más recientes primero con el nombre de quien cambió', async () => {
    const c = await clienteDe('contador');
    await guardar('contador', c.id, iva.id, { estado: 'en_proceso' });
    await guardar('administrador', c.id, iva.id, { estado: 'presentado', fecha_cumplimiento: '2026-06-02' });
    const r = await historial('contador', c.id);
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.historial.length, 2);
    const [nueva, vieja] = r.body.historial;
    assert.strictEqual(nueva.estado_nuevo, 'presentado');
    assert.strictEqual(nueva.estado_anterior, 'en_proceso');
    assert.strictEqual(nueva.usuario_nombre, cuentas.administrador.nombre);
    assert.strictEqual(nueva.origen, 'celda');
    assert.strictEqual(nueva.fecha_cumplimiento_nueva, '2026-06-02');
    assert.match(nueva.creado_en, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    assert.strictEqual(vieja.estado_anterior, null);
    assert.ok(nueva.id > vieja.id);
  });

  test('solo trae la celda pedida (otra obligación u otro mes no se mezclan)', async () => {
    const c = await clienteDe('contador', [iva, diot]);
    await guardar('contador', c.id, iva.id, { estado: 'en_proceso' });
    await guardar('contador', c.id, diot.id, { estado: 'en_proceso' });
    assert.strictEqual((await historial('contador', c.id, iva.id)).body.historial.length, 1);
    assert.strictEqual((await historial('contador', c.id, iva.id, '2026-04')).body.historial.length, 0);
  });

  test('una celda sin cambios responde lista vacía', async () => {
    const c = await clienteDe('contador');
    const r = await historial('contador', c.id);
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(r.body.historial, []);
  });

  test('si quien cambió ya no existe, muestra «Usuario eliminado»', async () => {
    const c = await clienteDe('contador');
    const efimero = await crearUsuarioDePrueba('administrador');
    await query(
      `INSERT INTO cumplimientos_historial (cliente_id, obligacion_id, periodo, usuario_id, origen, estado_anterior, estado_nuevo)
       VALUES (?, ?, ?, ?, 'celda', NULL, 'presentado')`,
      [c.id, iva.id, PERIODO, efimero.id],
    );
    await query('UPDATE cumplimientos_historial SET usuario_id = NULL WHERE cliente_id = ?', [c.id]);
    const r = await historial('contador', c.id);
    assert.strictEqual(r.body.historial[0].usuario_nombre, 'Usuario eliminado');
  });

  test('devuelve como máximo 50 entradas, las más recientes', async () => {
    const c = await clienteDe('contador');
    for (let i = 1; i <= 55; i += 1) {
      await query(
        `INSERT INTO cumplimientos_historial (cliente_id, obligacion_id, periodo, usuario_id, origen, estado_anterior, estado_nuevo)
         VALUES (?, ?, ?, ?, 'celda', 'pendiente', 'en_proceso')`,
        [c.id, iva.id, PERIODO, cuentas.contador.id],
      );
    }
    const r = await historial('contador', c.id);
    assert.strictEqual(r.body.historial.length, 50);
    const ids = r.body.historial.map((e) => e.id);
    assert.deepStrictEqual(ids, [...ids].sort((a, b) => b - a));
  });

  test('alcance: un cliente ajeno responde 404 igual que uno inexistente; el administrador ve todo', async () => {
    const ajeno = await clienteDe('contadorOtro');
    await guardar('contadorOtro', ajeno.id, iva.id, { estado: 'en_proceso' });
    const r = await historial('contador', ajeno.id);
    assert.strictEqual(r.statusCode, 404);
    const inexistente = await historial('contador', 999999999);
    assert.strictEqual(inexistente.statusCode, 404);
    assert.deepStrictEqual(r.body, inexistente.body);
    assert.strictEqual((await historial('administrador', ajeno.id)).body.historial.length, 1);
  });

  test('valida los parámetros con 400', async () => {
    const c = await clienteDe('contador');
    for (const ruta of [
      '/cumplimientos/historial',
      `/cumplimientos/historial?cliente_id=abc&obligacion_id=${iva.id}&periodo=${PERIODO}`,
      `/cumplimientos/historial?cliente_id=${c.id}&obligacion_id=0&periodo=${PERIODO}`,
      `/cumplimientos/historial?cliente_id=${c.id}&obligacion_id=${iva.id}&periodo=2026-13`,
      `/cumplimientos/historial?cliente_id=${c.id}&obligacion_id=${iva.id}`,
    ]) {
      const r = await pedir('contador', 'GET', ruta);
      assert.strictEqual(r.statusCode, 400, ruta);
      assert.ok(r.body.mensaje);
    }
  });

  test('sin sesión 401 y sin permiso en cumplimientos 403', async () => {
    const c = await clienteDe('contador');
    const ruta = `/cumplimientos/historial?cliente_id=${c.id}&obligacion_id=${iva.id}&periodo=${PERIODO}`;
    assert.strictEqual((await peticion(servidor.puerto, 'GET', ruta)).statusCode, 401);
    assert.strictEqual((await pedir('sistemas', 'GET', ruta)).statusCode, 403);
  });
});
