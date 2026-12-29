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
const { query } = require('../src/config/db');
const { asignarAuxiliar } = require('../src/models/AuxiliarModel');
const { semaforoDeCumplimiento } = require('../src/utils/semaforoCumplimiento');

/**
 * Rebanada 104c: vista del administrador del tablero. `contadorId` y `semaforo` en GET /cumplimientos, bloque
 * `totales` (solo con alcance total) y GET /cumplimientos/contadores.
 * Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

const PERIODO = '2026-05';
let servidor;
const cuentas = {};
const tokens = {};
let obligaciones;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

function fechaLocal(desplazamientoDias) {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() + desplazamientoDias);
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

async function fijar(quien, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'cumplimientos', ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, nivel],
  );
}

async function restablecer() {
  const ids = Object.values(cuentas).map((c) => c.id);
  await query(
    `DELETE FROM usuario_permisos WHERE seccion = 'cumplimientos' AND usuario_id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
  // Cada prueba parte sin clientes de estos contadores (sus filas de cumplimientos y obligaciones caen en cascada).
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
}

/** Crea un cliente de prueba del contador con las obligaciones indicadas (por posición en el catálogo). */
async function clienteConObligaciones(contadorId, posiciones, opciones) {
  const cliente = await crearClienteDePrueba(contadorId, opciones);
  for (const posicion of posiciones) {
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, obligaciones[posicion].id]);
  }
  return cliente;
}

const capturar = (cliente, posicion, estado, fechaLimite, periodo = PERIODO) =>
  query('INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite) VALUES (?, ?, ?, ?, ?)', [
    cliente.id,
    obligaciones[posicion].id,
    periodo,
    estado,
    fechaLimite,
  ]);

const ids = (r) => r.body.clientes.map((c) => c.id).sort((a, b) => a - b);
const ordenados = (...lista) => lista.map((c) => c.id).sort((a, b) => a - b);

before(async () => {
  await prepararBaseDeDatos();
  const [base] = await query('SELECT DATABASE() AS base');
  assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
  servidor = await iniciarServidor();
  const roles = {
    administrador: 'administrador',
    sistemas: 'usuarios_de_sistema',
    contadorA: 'contador',
    contadorB: 'contador',
    contadorSinClientes: 'contador',
    auxiliar: 'auxiliar',
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  await asignarAuxiliar(cuentas.contadorA.id, cuentas.auxiliar.id);
  // Rebanada 148: sin las anuales, que solo existen en su mes (mayo no lo es).
  // Rebanada 187: las separadas empiezan en 2026-12; el periodo de estas pruebas es anterior.
  obligaciones = (await pedir('administrador', 'GET', '/cumplimientos/obligaciones')).body.obligaciones.filter((o) => !o.mes_entrega && !o.desde);
});

afterEach(restablecer);

after(async () => {
  await restablecer();
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('GET /cumplimientos?contadorId=', () => {
  test('el administrador filtra los clientes por contador asignado y el total sigue al filtro', async () => {
    const deA = await clienteConObligaciones(cuentas.contadorA.id, [0]);
    const deA2 = await clienteConObligaciones(cuentas.contadorA.id, [0]);
    const deB = await clienteConObligaciones(cuentas.contadorB.id, [0]);
    const r = await pedir('administrador', 'GET', `/cumplimientos?periodo=${PERIODO}&limite=100&contadorId=${cuentas.contadorA.id}`);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(ids(r), ordenados(deA, deA2));
    assert.strictEqual(r.body.total, 2);
    const sinFiltro = await pedir('administrador', 'GET', `/cumplimientos?periodo=${PERIODO}&limite=100&q=zz_test_cliente`);
    assert.ok(ids(sinFiltro).includes(deB.id));
  });

  test('un cliente con varios contadores sale con cualquiera de ellos', async () => {
    const compartido = await clienteConObligaciones(cuentas.contadorA.id, [0]);
    await query('INSERT INTO cliente_contador (cliente_id, usuario_id, asignado_en) VALUES (?, ?, NOW(3))', [compartido.id, cuentas.contadorB.id]);
    const porB = await pedir('administrador', 'GET', `/cumplimientos?periodo=${PERIODO}&limite=100&contadorId=${cuentas.contadorB.id}`);
    assert.deepStrictEqual(ids(porB), ordenados(compartido));
  });

  test('un contadorId sin clientes da lista vacía; uno que no es un entero positivo da 400 de tres partes', async () => {
    const vacio = await pedir('administrador', 'GET', `/cumplimientos?periodo=${PERIODO}&contadorId=${cuentas.contadorSinClientes.id}`);
    assert.strictEqual(vacio.statusCode, 200);
    assert.deepStrictEqual([vacio.body.total, vacio.body.clientes], [0, []]);
    for (const malo of ['abc', '0', '-3', '1.5', '', '1e3', '7,8']) {
      const r = await pedir('administrador', 'GET', `/cumplimientos?periodo=${PERIODO}&contadorId=${encodeURIComponent(malo)}`);
      assert.strictEqual(r.statusCode, 400, `contadorId=${malo}`);
      assert.match(r.body.mensaje, / sobre .+: .+/);
    }
  });

  test('el contador y el auxiliar con excepción reciben 403 con contadorId y no se abre ningún cliente ajeno', async () => {
    const ajeno = await clienteConObligaciones(cuentas.contadorB.id, [0]);
    await fijar('auxiliar', 'lectura');
    for (const [quien, contadorId] of [
      ['contadorA', cuentas.contadorB.id],
      ['contadorA', cuentas.contadorA.id],
      ['auxiliar', cuentas.contadorB.id],
      ['auxiliar', cuentas.contadorA.id],
    ]) {
      const r = await pedir(quien, 'GET', `/cumplimientos?periodo=${PERIODO}&limite=100&contadorId=${contadorId}`);
      assert.strictEqual(r.statusCode, 403, `${quien} con contadorId=${contadorId}`);
      assert.match(r.body.mensaje, / sobre .+: .+/);
      assert.strictEqual(r.body.clientes, undefined);
      assert.ok(!JSON.stringify(r.body).includes(ajeno.nombre));
    }
  });
});

describe('GET /cumplimientos: totales', () => {
  /** Arma el escenario del contador A (ver los comentarios de cada celda) y devuelve sus clientes. */
  async function escenarioDeA() {
    const c1 = await clienteConObligaciones(cuentas.contadorA.id, [0, 1, 2, 3, 4, 5]);
    await capturar(c1, 0, 'presentado', fechaLocal(-10)); // cumplido (la fecha pasada no lo vence)
    await capturar(c1, 1, 'pagado', null); // cumplido
    await capturar(c1, 2, 'en_proceso', fechaLocal(-1)); // vencido
    await capturar(c1, 3, 'pendiente', fechaLocal(0)); // vence pronto (hoy)
    await capturar(c1, 4, 'no_aplica', fechaLocal(-5)); // no cuenta en nada
    // posición 5 sin fila: pendiente sin fecha
    const c2 = await clienteConObligaciones(cuentas.contadorA.id, [0, 1]);
    await capturar(c2, 0, 'pendiente', fechaLocal(3)); // vence pronto (último día)
    await capturar(c2, 1, 'pendiente', fechaLocal(4)); // en tiempo: solo pendiente
    const c3 = await clienteConObligaciones(cuentas.contadorA.id, [0]); // sin fila: pendiente sin fecha
    await capturar(c3, 1, 'pendiente', fechaLocal(-2)); // obligación que ya no aplica al cliente: no cuenta
    await capturar(c3, 0, 'pendiente', fechaLocal(-2), '2026-06'); // otro mes: no cuenta
    const inactivo = await clienteConObligaciones(cuentas.contadorA.id, [0], { activo: false });
    await capturar(inactivo, 0, 'pendiente', fechaLocal(-3)); // cliente inactivo: no cuenta
    return { c1, c2, c3, inactivo };
  }

  const URL_A = () => `/cumplimientos?periodo=${PERIODO}&limite=100&contadorId=${cuentas.contadorA.id}`;

  test('cuenta obligaciones (celdas), no clientes, con la regla del semáforo y sin los no aplica ni inactivos', async () => {
    await escenarioDeA();
    const r = await pedir('administrador', 'GET', URL_A());
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(r.body.totales, { vencidos: 1, porVencer: 2, sinFecha: 2, pendientes: 6, cumplidos: 2 });
  });

  test('no dependen de la página, de la búsqueda ni del filtro «semaforo»', async () => {
    await escenarioDeA();
    const esperado = { vencidos: 1, porVencer: 2, sinFecha: 2, pendientes: 6, cumplidos: 2 };
    for (const extra of ['&limite=1&pagina=2', '&q=zz_test_nada_que_coincida', '&semaforo=vencido']) {
      const r = await pedir('administrador', 'GET', `${URL_A()}${extra}`);
      assert.deepStrictEqual(r.body.totales, esperado, extra);
    }
  });

  test('con otro contador solo cuentan sus clientes, y el mes cambia el resultado', async () => {
    await escenarioDeA();
    const deB = await clienteConObligaciones(cuentas.contadorB.id, [0]);
    await capturar(deB, 0, 'pendiente', fechaLocal(-7));
    const r = await pedir('administrador', 'GET', `/cumplimientos?periodo=${PERIODO}&contadorId=${cuentas.contadorB.id}`);
    assert.deepStrictEqual(r.body.totales, { vencidos: 1, porVencer: 0, sinFecha: 0, pendientes: 1, cumplidos: 0 });
    const junio = await pedir('administrador', 'GET', `/cumplimientos?periodo=2026-06&contadorId=${cuentas.contadorB.id}`);
    assert.deepStrictEqual(junio.body.totales, { vencidos: 0, porVencer: 0, sinFecha: 1, pendientes: 1, cumplidos: 0 });
  });

  test('coinciden con la regla de semaforoCumplimiento.js celda por celda (de -5 a +6 días y todos los estados)', async () => {
    const estados = ['pendiente', 'en_proceso', 'presentado', 'pagado', 'no_aplica'];
    const cliente = await clienteConObligaciones(cuentas.contadorB.id, [0, 1, 2, 3, 4, 5, 6]);
    const esperado = { vencidos: 0, porVencer: 0, sinFecha: 0, pendientes: 0, cumplidos: 0 };
    const hoy = new Date();
    const casos = [];
    for (const estado of estados) for (let dias = -5; dias <= 6; dias += 1) casos.push({ estado, fecha_limite: fechaLocal(dias) });
    for (const estado of estados) casos.push({ estado, fecha_limite: null });
    // Cada cliente nuevo aguanta siete obligaciones: se reparten las celdas entre clientes del contador B.
    const clientes = [cliente];
    for (let i = 0; i < casos.length; i += 7) {
      const destino = i === 0 ? cliente : await clienteConObligaciones(cuentas.contadorB.id, [0, 1, 2, 3, 4, 5, 6]);
      if (i > 0) clientes.push(destino);
      for (const [posicion, caso] of casos.slice(i, i + 7).entries()) {
        await capturar(destino, posicion, caso.estado, caso.fecha_limite);
      }
    }
    // Las celdas sin fila de los clientes con huecos cuentan como pendiente sin fecha.
    for (const cliente2 of clientes) {
      const capturadas = await query('SELECT COUNT(*) AS n FROM cumplimientos WHERE cliente_id = ?', [cliente2.id]);
      const sinFila = 7 - Number(capturadas[0].n);
      esperado.sinFecha += sinFila;
      esperado.pendientes += sinFila;
    }
    for (const caso of casos) {
      const { clave } = semaforoDeCumplimiento(caso, hoy);
      if (clave === 'cumplido') esperado.cumplidos += 1;
      if (clave === 'neutro') continue;
      if (clave !== 'cumplido') esperado.pendientes += 1;
      if (clave === 'vencido') esperado.vencidos += 1;
      if (clave === 'vence-pronto') esperado.porVencer += 1;
      if (clave === 'sin-fecha') esperado.sinFecha += 1;
    }
    const r = await pedir('administrador', 'GET', `/cumplimientos?periodo=${PERIODO}&limite=1&contadorId=${cuentas.contadorB.id}`);
    assert.deepStrictEqual(r.body.totales, esperado);
  });

  test('rebanada 117: el contador y el auxiliar reciben `totales` de su propio alcance, sin contar clientes ajenos', async () => {
    await escenarioDeA();
    const deB = await clienteConObligaciones(cuentas.contadorB.id, [0]);
    await capturar(deB, 0, 'pendiente', fechaLocal(-7));
    await fijar('auxiliar', 'lectura');
    const esperadoA = { vencidos: 1, porVencer: 2, sinFecha: 2, pendientes: 6, cumplidos: 2 };
    // El auxiliar de A ve la cartera de su contador; B solo la suya.
    for (const quien of ['contadorA', 'auxiliar']) {
      const r = await pedir(quien, 'GET', `/cumplimientos?periodo=${PERIODO}&limite=1`);
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.deepStrictEqual(r.body.totales, esperadoA, quien);
    }
    const b = await pedir('contadorB', 'GET', `/cumplimientos?periodo=${PERIODO}&limite=1`);
    assert.deepStrictEqual(b.body.totales, { vencidos: 1, porVencer: 0, sinFecha: 0, pendientes: 1, cumplidos: 0 });
    const admin = await pedir('administrador', 'GET', `/cumplimientos?periodo=${PERIODO}&limite=1`);
    assert.deepStrictEqual(Object.keys(admin.body.totales).sort(), ['cumplidos', 'pendientes', 'porVencer', 'sinFecha', 'vencidos']);
  });

  test('rebanada 117: los totales del contador no dependen de la búsqueda ni del filtro «semaforo»', async () => {
    await escenarioDeA();
    const esperado = { vencidos: 1, porVencer: 2, sinFecha: 2, pendientes: 6, cumplidos: 2 };
    for (const extra of ['&q=zz_test_nada_que_coincida', '&semaforo=vencido']) {
      const r = await pedir('contadorA', 'GET', `/cumplimientos?periodo=${PERIODO}&limite=100${extra}`);
      assert.deepStrictEqual(r.body.totales, esperado, extra);
    }
  });
});

describe('GET /cumplimientos?semaforo=', () => {
  test('«vencido» y «vence-pronto» dejan solo a los clientes con alguna celda en ese estado', async () => {
    const vencido = await clienteConObligaciones(cuentas.contadorA.id, [0, 1]);
    await capturar(vencido, 0, 'pendiente', fechaLocal(-1));
    const pronto = await clienteConObligaciones(cuentas.contadorA.id, [0]);
    await capturar(pronto, 0, 'en_proceso', fechaLocal(2));
    const tranquilo = await clienteConObligaciones(cuentas.contadorA.id, [0]);
    await capturar(tranquilo, 0, 'pendiente', fechaLocal(10));
    const cumplido = await clienteConObligaciones(cuentas.contadorA.id, [0]);
    await capturar(cumplido, 0, 'presentado', fechaLocal(-9));
    const noAplica = await clienteConObligaciones(cuentas.contadorA.id, [0]);
    await capturar(noAplica, 0, 'no_aplica', fechaLocal(-9));
    const base = `/cumplimientos?periodo=${PERIODO}&limite=100&contadorId=${cuentas.contadorA.id}`;

    const vencidos = await pedir('administrador', 'GET', `${base}&semaforo=vencido`);
    assert.strictEqual(vencidos.statusCode, 200, JSON.stringify(vencidos.body));
    assert.deepStrictEqual(ids(vencidos), ordenados(vencido));
    assert.strictEqual(vencidos.body.total, 1);
    // El cliente sale completo: con todas sus obligaciones, no solo la vencida.
    assert.strictEqual(vencidos.body.clientes[0].obligaciones.length, 2);

    const porVencer = await pedir('administrador', 'GET', `${base}&semaforo=vence-pronto`);
    assert.deepStrictEqual(ids(porVencer), ordenados(pronto));
  });

  test('funciona también para el contador sobre su propia cartera, sin ver otras', async () => {
    const mio = await clienteConObligaciones(cuentas.contadorA.id, [0]);
    await capturar(mio, 0, 'pendiente', fechaLocal(-1));
    const ajeno = await clienteConObligaciones(cuentas.contadorB.id, [0]);
    await capturar(ajeno, 0, 'pendiente', fechaLocal(-1));
    const r = await pedir('contadorA', 'GET', `/cumplimientos?periodo=${PERIODO}&limite=100&semaforo=vencido`);
    assert.strictEqual(r.statusCode, 200);
    assert.ok(ids(r).includes(mio.id));
    assert.ok(!ids(r).includes(ajeno.id));
  });

  test('un valor desconocido da 400 de tres partes', async () => {
    for (const malo of ['atrasado', 'todos', '']) {
      const r = await pedir('administrador', 'GET', `/cumplimientos?periodo=${PERIODO}&semaforo=${malo}`);
      assert.strictEqual(r.statusCode, 400, malo);
      assert.match(r.body.mensaje, / sobre .+: .+/);
    }
  });
});

describe('GET /cumplimientos/contadores', () => {
  test('el administrador recibe los contadores con clientes activos (id y nombre), sin los que no tienen', async () => {
    await clienteConObligaciones(cuentas.contadorA.id, [0]);
    await clienteConObligaciones(cuentas.contadorB.id, [0], { activo: false });
    const r = await pedir('administrador', 'GET', '/cumplimientos/contadores');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const lista = r.body.contadores;
    assert.deepStrictEqual(Object.keys(lista[0]).sort(), ['id', 'nombre']);
    const idsLista = lista.map((c) => c.id);
    assert.ok(idsLista.includes(cuentas.contadorA.id));
    assert.ok(!idsLista.includes(cuentas.contadorB.id), 'solo tiene un cliente inactivo');
    assert.ok(!idsLista.includes(cuentas.contadorSinClientes.id));
    assert.strictEqual(lista.find((c) => c.id === cuentas.contadorA.id).nombre, cuentas.contadorA.nombre);
  });

  test('el contador, el auxiliar con excepción y sistemas reciben 403', async () => {
    await fijar('auxiliar', 'edicion');
    for (const quien of ['contadorA', 'auxiliar', 'sistemas']) {
      const r = await pedir(quien, 'GET', '/cumplimientos/contadores');
      assert.strictEqual(r.statusCode, 403, quien);
    }
  });
});
