const assert = require('node:assert');
const { describe, test, before, after, afterEach } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, crearClienteDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const { seedDatabase } = require('../src/utils/seed');
const { listarTablero } = require('../src/models/CumplimientoModel');
const { calcularFechaLimite } = require('../src/utils/fechaLimiteCumplimiento');
const { consolidarClientes } = require('../src/utils/consolidarClientesRepetidos');

/**
 * Rebanada 148: empresas de transporte. «Estímulos» cada mes y «Avisos» una vez al año, en marzo (periodo de febrero).
 * Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_` (y el periodo 2099-02).
 */

const ESTIMULOS = 'Estímulos de transporte';
const AVISOS = 'Avisos de transporte';
const FEBRERO = '2026-02';
const MARZO = '2026-03';
const PERIODO_GENERADO = '2099-02';
const AYER = '2020-01-01';

let servidor;
const cuentas = {};
const tokens = {};
let catalogo;
let secuencia = 0;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const id = (nombre) => catalogo.find((o) => o.nombre === nombre).id;
const claveNueva = () => `W${Math.random().toString(36).slice(2, 5)}`.toUpperCase();
const nombreNuevo = () => `zz_test_ transporte ${Date.now().toString(36)} ${(secuencia += 1)}`;
const obligacionesDe = async (clienteId) =>
  (
    await query(
      `SELECT o.nombre FROM cliente_obligaciones co JOIN cumplimiento_obligaciones o ON o.id = co.obligacion_id
       WHERE co.cliente_id = ? ORDER BY o.nombre`,
      [clienteId]
    )
  ).map((f) => f.nombre);

async function alta(extra = {}, quien = 'administrador', ruta = '/ajustes/clientes') {
  const r = await pedir(quien, 'POST', ruta, { clave: claveNueva(), nombre: nombreNuevo(), ...extra });
  assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
  return r.body.cliente;
}

async function editar(cliente, cambios, quien = 'administrador', ruta = '/ajustes/clientes') {
  const r = await pedir(quien, 'PATCH', `${ruta}/${cliente.id}`, cambios);
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  return r.body.cliente;
}

const capturar = (clienteId, nombre, periodo, fecha) =>
  query("INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite) VALUES (?, ?, ?, 'pendiente', ?)", [
    clienteId,
    id(nombre),
    periodo,
    fecha,
  ]);

/** Cliente de transporte del contador, con una celda vencida de «Avisos» en febrero y otra (huérfana) en marzo. */
async function clienteConAvisos() {
  const cliente = await crearClienteDePrueba(cuentas.contador.id);
  await query('UPDATE clientes SET email = ? WHERE id = ?', ['zz_test_t@ejemplo.com', cliente.id]);
  await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, id(AVISOS)]);
  await capturar(cliente.id, AVISOS, FEBRERO, AYER);
  await capturar(cliente.id, AVISOS, MARZO, AYER);
  return cliente;
}

const borrarDatos = async () => {
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_%'`);
  await query('DELETE FROM cumplimientos WHERE periodo = ?', [PERIODO_GENERADO]);
};

before(async () => {
  await prepararBaseDeDatos();
  const [base] = await query('SELECT DATABASE() AS base');
  assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
  servidor = await iniciarServidor();
  for (const [quien, rol] of Object.entries({ administrador: 'administrador', contador: 'contador' })) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'cartera_clientes', 'edicion')", [
    cuentas.contador.id,
  ]);
  catalogo = (await pedir('administrador', 'GET', '/cumplimientos/obligaciones')).body.obligaciones;
});

afterEach(borrarDatos);

after(async () => {
  await borrarDatos();
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('catálogo y seed', () => {
  test('la sección «Transporte» trae primero Avisos (anual, marzo) y luego Estímulos, antes de «Otros»', async () => {
    const transporte = catalogo.filter((o) => o.seccion === 'Transporte');
    assert.deepStrictEqual(
      transporte.map((o) => [o.nombre, o.mes_entrega]),
      [
        [AVISOS, 3],
        [ESTIMULOS, null],
      ]
    );
    assert.deepStrictEqual(
      [...new Set(catalogo.map((o) => o.seccion))],
      ['Parte fiscal', 'Seguro social', 'Transporte', 'Otros']
    );
    const conDia = (await pedir('administrador', 'GET', '/ajustes/obligaciones')).body.obligaciones;
    assert.deepStrictEqual(
      conDia.filter((o) => [AVISOS, ESTIMULOS].includes(o.nombre)).map((o) => [o.nombre, o.dia_limite, o.mes_entrega]).sort(),
      [
        [AVISOS, 17, 3],
        [ESTIMULOS, 17, null],
      ]
    );
  });

  test('sembrar otra vez no duplica ni pisa un día cambiado en Ajustes', async () => {
    try {
      await query('UPDATE cumplimiento_obligaciones SET dia_limite = 20 WHERE nombre = ?', [AVISOS]);
      await seedDatabase({ cuentasDemo: false });
      const filas = await query('SELECT dia_limite, mes_entrega FROM cumplimiento_obligaciones WHERE nombre = ?', [AVISOS]);
      assert.deepStrictEqual(
        filas.map((f) => [f.dia_limite, f.mes_entrega]),
        [[20, 3]]
      );
    } finally {
      await query('UPDATE cumplimiento_obligaciones SET dia_limite = 17 WHERE nombre = ?', [AVISOS]);
    }
  });
});

describe('interruptor «Empresa de transporte»', () => {
  for (const [donde, quien, base] of [
    ['Ajustes', 'administrador', '/ajustes/clientes'],
    ['la cartera propia', 'contador', '/clientes/propio'],
  ]) {
    test(`en ${donde}: se guarda al crear y al editar, y agrega o quita las dos obligaciones`, async () => {
      const normal = await alta({}, quien, base);
      assert.strictEqual(normal.transporte, false);
      assert.deepStrictEqual(await obligacionesDe(normal.id), []);
      const transportista = await alta({ transporte: true }, quien, base);
      assert.strictEqual(transportista.transporte, true);
      assert.deepStrictEqual(await obligacionesDe(transportista.id), [AVISOS, ESTIMULOS]);

      await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [normal.id, id('DIOT')]);
      assert.strictEqual((await editar(normal, { transporte: true }, quien, base)).transporte, true);
      assert.deepStrictEqual(await obligacionesDe(normal.id), [AVISOS, 'DIOT', ESTIMULOS]);
      await capturar(normal.id, ESTIMULOS, MARZO, AYER);

      assert.strictEqual((await editar(normal, { transporte: false }, quien, base)).transporte, false);
      assert.deepStrictEqual(await obligacionesDe(normal.id), ['DIOT']);
      const [{ n }] = await query('SELECT COUNT(*) AS n FROM cumplimientos WHERE cliente_id = ?', [normal.id]);
      assert.strictEqual(Number(n), 1, 'lo capturado se conserva');
    });
  }

  test('volver a guardar sin cambiar el valor no repone una obligación quitada a mano', async () => {
    const cliente = await alta({ transporte: true });
    await query('DELETE FROM cliente_obligaciones WHERE cliente_id = ? AND obligacion_id = ?', [cliente.id, id(AVISOS)]);
    await editar(cliente, { transporte: true, telefono: '5551112222' });
    assert.deepStrictEqual(await obligacionesDe(cliente.id), [ESTIMULOS]);
  });

  test('solo acepta verdadero o falso', async () => {
    const cliente = await alta();
    for (const [quien, base] of [
      ['administrador', '/ajustes/clientes'],
      ['contador', '/clientes/propio'],
    ]) {
      const creado = await pedir(quien, 'POST', base, { clave: claveNueva(), nombre: nombreNuevo(), transporte: 'si' });
      assert.strictEqual(creado.statusCode, 400, JSON.stringify(creado.body));
      assert.match(JSON.stringify(creado.body), /transporte/);
      assert.strictEqual((await pedir(quien, 'PATCH', `${base}/${cliente.id}`, { transporte: 1 })).statusCode, 400);
    }
  });

  test('al fusionar una variante de transporte, el conservado queda de transporte con sus obligaciones', async () => {
    const canonico = `zz_test_ FUSION ${Date.now().toString(36)} SA DE CV`;
    const destino = await alta({ nombre: canonico });
    const insertado = await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en, transporte) VALUES (NULL, ?, 1, NOW(), 1)', [
      canonico.replace(' SA DE CV', ', S.A. de C.V.'),
    ]);
    await consolidarClientes({
      canonicos: [canonico],
      aplicar: true,
      limitarA: [destino.id, insertado.insertId],
      aprobar: async () => true,
      aprobarDesactivar: async () => false,
    });
    const [fila] = await query('SELECT transporte FROM clientes WHERE id = ?', [destino.id]);
    assert.strictEqual(fila.transporte, 1);
    assert.deepStrictEqual(await obligacionesDe(destino.id), [AVISOS, ESTIMULOS]);
  });
});

describe('fecha límite', () => {
  test('las dos nacen con el día 17, sin días por RFC', async () => {
    const cliente = await alta({ transporte: true, rfc: 'ZZT010105AA1' });
    await listarTablero(PERIODO_GENERADO, { id: 0, rol: 'administrador' }, { q: 'zz_test_', pagina: 1, limite: 5 }, new Date(2099, 2, 10));
    const filas = await query("SELECT DATE_FORMAT(fecha_limite, '%Y-%m-%d') AS fecha FROM cumplimientos WHERE cliente_id = ?", [cliente.id]);
    const base = calcularFechaLimite(PERIODO_GENERADO, 17);
    assert.deepStrictEqual(
      filas.map((f) => f.fecha),
      [base, base]
    );
  });

  test('en un periodo que no es febrero no se genera la celda de «Avisos»', async () => {
    const cliente = await alta({ transporte: true });
    try {
      await listarTablero('2099-03', { id: 0, rol: 'administrador' }, { q: 'zz_test_', pagina: 1, limite: 5 }, new Date(2099, 3, 10));
      const filas = await query('SELECT obligacion_id FROM cumplimientos WHERE cliente_id = ?', [cliente.id]);
      assert.deepStrictEqual(
        filas.map((f) => f.obligacion_id),
        [id(ESTIMULOS)]
      );
    } finally {
      await query("DELETE FROM cumplimientos WHERE periodo = '2099-03'");
    }
  });
});

describe('«Avisos» solo existe en el periodo de febrero', () => {
  const delCliente = (r, cliente) => r.body.clientes.find((c) => c.id === cliente.id);

  test('tablero, totales, filtro por semáforo y resumen por persona', async () => {
    const cliente = await clienteConAvisos();
    for (const [periodo, cuantas] of [
      [FEBRERO, 1],
      [MARZO, 0],
    ]) {
      const tablero = await pedir('contador', 'GET', `/cumplimientos?periodo=${periodo}&limite=100`);
      assert.strictEqual(delCliente(tablero, cliente).obligaciones.length, cuantas, periodo);
      assert.strictEqual(tablero.body.totales.vencidos, cuantas, periodo);
      assert.strictEqual(tablero.body.totales.pendientes, cuantas, periodo);
      const vencidos = await pedir('contador', 'GET', `/cumplimientos?periodo=${periodo}&semaforo=vencido&limite=100`);
      assert.strictEqual(vencidos.body.total, cuantas, periodo);
      const equipo = await pedir('administrador', 'GET', `/cumplimientos/equipo?periodo=${periodo}`);
      const persona = equipo.body.personas.find((p) => p.id === cuentas.contador.id);
      assert.deepStrictEqual([persona.vencidos, persona.pendientes], [cuantas, cuantas], periodo);
    }
  });

  test('el orden por fecha límite ignora la celda de «Avisos» fuera de su mes', async () => {
    const conAvisos = await clienteConAvisos();
    const conIsr = await crearClienteDePrueba(cuentas.contador.id);
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [conIsr.id, id('DIOT')]);
    await capturar(conIsr.id, 'DIOT', MARZO, '2026-04-17');
    const r = await pedir('contador', 'GET', `/cumplimientos?periodo=${MARZO}&orden=fecha_limite&limite=100`);
    assert.deepStrictEqual(
      r.body.clientes.map((c) => c.id),
      [conIsr.id, conAvisos.id]
    );
  });

  test('exportación CSV: la columna sale solo en febrero', async () => {
    await clienteConAvisos();
    const csv = async (periodo) => (await pedir('contador', 'GET', `/cumplimientos/exportar?periodo=${periodo}`)).body;
    assert.match(await csv(FEBRERO), new RegExp(AVISOS));
    const marzo = await csv(MARZO);
    assert.doesNotMatch(marzo, new RegExp(AVISOS));
    assert.match(marzo, new RegExp(ESTIMULOS));
  });

  test('correo al cliente: solo la nombra en febrero', async () => {
    const cliente = await clienteConAvisos();
    const ver = (periodo, extra = '') =>
      pedir('contador', 'GET', `/cumplimientos/clientes/${cliente.id}/notificacion?periodo=${periodo}${extra}`);
    assert.strictEqual((await ver(FEBRERO)).body.aviso.detalles[0].etiqueta, AVISOS);
    assert.strictEqual((await ver(MARZO)).body.aviso, null);
    const una = `&obligacion_id=${id(AVISOS)}&motivo=informacion`;
    assert.strictEqual((await ver(FEBRERO, una)).statusCode, 200);
    assert.strictEqual((await ver(MARZO, una)).statusCode, 404);
  });

  test('captura individual y masiva', async () => {
    const cliente = await clienteConAvisos();
    const celda = (periodo) => `/cumplimientos/clientes/${cliente.id}/obligaciones/${id(AVISOS)}/${periodo}`;
    assert.strictEqual((await pedir('contador', 'PUT', celda(FEBRERO), { estado: 'en_proceso' })).statusCode, 200);
    const fuera = await pedir('contador', 'PUT', celda(MARZO), { estado: 'en_proceso' });
    const sinAsignar = await pedir('contador', 'PUT', `/cumplimientos/clientes/${cliente.id}/obligaciones/${id('DIOT')}/${MARZO}`, {
      estado: 'en_proceso',
    });
    assert.strictEqual(fuera.statusCode, 400);
    assert.deepStrictEqual(fuera.body, sinAsignar.body);
    const masivo = (periodo, obligacionId) =>
      pedir('contador', 'POST', '/cumplimientos/masivo', { periodo, obligacion_id: obligacionId, estado: 'presentado', cliente_ids: [cliente.id] });
    const fueraMasivo = await masivo(MARZO, id(AVISOS));
    assert.strictEqual(fueraMasivo.statusCode, 400);
    assert.deepStrictEqual(fueraMasivo.body, (await masivo(MARZO, 999999999)).body);
    assert.strictEqual((await masivo(FEBRERO, id(AVISOS))).body.actualizados, 1);
  });
});
