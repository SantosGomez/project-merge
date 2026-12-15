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
const { calcularFechaLimite } = require('../src/utils/fechaLimiteCumplimiento');

/**
 * Rebanada 120: al abrir el tablero del mes en curso se crean las celdas que faltan con la fecha límite propuesta
 * (`dia_limite` del catálogo). Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

const hoy = new Date();
const MES_ACTUAL = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
const MES_PASADO = '2026-05';
const DIAS_INICIALES = {
  'Pago provisional de ISR': 17,
  'IVA mensual': 17,
  DIOT: 17,
  'Retenciones de ISR/IVA enteradas': 17,
  'Cuotas IMSS (SUA)': 17,
};

let servidor;
const cuentas = {};
const tokens = {};
let catalogo;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const porNombre = (nombre) => catalogo.find((o) => o.nombre === nombre);
const filasDe = (clienteId, periodo) =>
  query(
    `SELECT obligacion_id, estado, DATE_FORMAT(fecha_limite, '%Y-%m-%d') AS fecha_limite
     FROM cumplimientos WHERE cliente_id = ? AND periodo = ? ORDER BY obligacion_id`,
    [clienteId, periodo],
  );

async function clienteCon(nombresDeObligaciones, opciones) {
  const cliente = await crearClienteDePrueba(cuentas.contador.id, opciones);
  for (const nombre of nombresDeObligaciones) {
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, porNombre(nombre).id]);
  }
  return cliente;
}

before(async () => {
  await prepararBaseDeDatos();
  const [base] = await query('SELECT DATABASE() AS base');
  assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
  servidor = await iniciarServidor();
  for (const [quien, rol] of Object.entries({ administrador: 'administrador', contador: 'contador' })) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  catalogo = (await pedir('administrador', 'GET', '/cumplimientos/obligaciones')).body.obligaciones;
});

afterEach(() => query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`));

after(async () => {
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('catálogo con dia_limite', () => {
  test('las obligaciones de pago del día 17 traen su día y las demás quedan sin día', async () => {
    const filas = await query('SELECT nombre, dia_limite FROM cumplimiento_obligaciones');
    for (const fila of filas) {
      const esperado = DIAS_INICIALES[fila.nombre] ?? null;
      assert.strictEqual(fila.dia_limite, esperado, fila.nombre);
    }
  });
});

describe('GET /cumplimientos del mes en curso', () => {
  test('crea las celdas faltantes con la fecha límite calculada y deja sin fila las obligaciones sin día', async () => {
    const cliente = await clienteCon(['Pago provisional de ISR', 'Buzón tributario y opinión de cumplimiento']);
    const r = await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_ACTUAL}&limite=100`);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const celdas = r.body.clientes.find((c) => c.id === cliente.id).obligaciones;
    const isr = celdas.find((c) => c.nombre === 'Pago provisional de ISR');
    const buzon = celdas.find((c) => c.nombre.startsWith('Buzón'));
    assert.strictEqual(isr.fecha_limite, calcularFechaLimite(MES_ACTUAL, 17));
    assert.strictEqual(isr.estado, 'pendiente');
    assert.strictEqual(buzon.fecha_limite, null);
    const filas = await filasDe(cliente.id, MES_ACTUAL);
    assert.deepStrictEqual(filas.map((f) => f.obligacion_id), [porNombre('Pago provisional de ISR').id]);
  });

  test('no pisa lo capturado: ni una fecha corregida ni una celda ya cumplida', async () => {
    const cliente = await clienteCon(['Pago provisional de ISR', 'IVA mensual']);
    await query(
      `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite) VALUES (?, ?, ?, 'pendiente', '2099-01-05')`,
      [cliente.id, porNombre('Pago provisional de ISR').id, MES_ACTUAL],
    );
    await query(
      `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite) VALUES (?, ?, ?, 'presentado', NULL)`,
      [cliente.id, porNombre('IVA mensual').id, MES_ACTUAL],
    );
    await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_ACTUAL}&limite=100`);
    const filas = await filasDe(cliente.id, MES_ACTUAL);
    const isr = filas.find((f) => f.obligacion_id === porNombre('Pago provisional de ISR').id);
    const iva = filas.find((f) => f.obligacion_id === porNombre('IVA mensual').id);
    assert.strictEqual(isr.fecha_limite, '2099-01-05');
    assert.strictEqual(iva.estado, 'presentado');
    assert.strictEqual(iva.fecha_limite, null);
  });

  test('es repetible: abrir el mes dos veces no duplica ni cambia nada', async () => {
    const cliente = await clienteCon(['DIOT']);
    await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_ACTUAL}&limite=100`);
    const primera = await filasDe(cliente.id, MES_ACTUAL);
    await pedir('administrador', 'GET', `/cumplimientos?periodo=${MES_ACTUAL}&limite=100`);
    assert.deepStrictEqual(await filasDe(cliente.id, MES_ACTUAL), primera);
    assert.strictEqual(primera.length, 1);
  });

  test('un cliente inactivo no recibe celdas', async () => {
    const cliente = await clienteCon(['DIOT']);
    await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
    await pedir('administrador', 'GET', `/cumplimientos?periodo=${MES_ACTUAL}&limite=100`);
    assert.deepStrictEqual(await filasDe(cliente.id, MES_ACTUAL), []);
  });

  test('los totales ya no cuentan esas celdas como «sin fecha»', async () => {
    await clienteCon(['Pago provisional de ISR', 'Buzón tributario y opinión de cumplimiento']);
    const r = await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_ACTUAL}&limite=1`);
    // ISR tiene fecha propuesta (queda en plazo); el buzón sigue sin fecha.
    assert.deepStrictEqual(r.body.totales, { vencidos: 0, porVencer: 0, sinFecha: 1, pendientes: 2, cumplidos: 0 });
  });
});

describe('GET /cumplimientos de otro mes', () => {
  test('no crea celdas en un mes que no es el actual', async () => {
    const cliente = await clienteCon(['Pago provisional de ISR']);
    const r = await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_PASADO}&limite=100`);
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(await filasDe(cliente.id, MES_PASADO), []);
    const celda = r.body.clientes.find((c) => c.id === cliente.id).obligaciones[0];
    assert.strictEqual(celda.fecha_limite, null);
  });
});
