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
const { formatearFechaISO } = require('../src/utils/dateUtils');
const { calcularFechaLimite } = require('../src/utils/fechaLimiteCumplimiento');

/**
 * Rebanada 123: POST /cumplimientos/masivo marca una obligación como presentada o pagada en varios clientes del mes.
 * Solo aplica a clientes del alcance de quien llama con la obligación asignada; el resto se omite con su motivo.
 * Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

// Mes pasado: el tablero no genera celdas automáticas.
const PERIODO = '2026-05';
const HOY = formatearFechaISO(new Date());

let servidor;
const cuentas = {};
const tokens = {};
let catalogo;
let iva;
let diot;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const masivo = (quien, cuerpo) => pedir(quien, 'POST', '/cumplimientos/masivo', cuerpo);
const celda = async (clienteId, obligacionId = iva.id) => {
  const [fila] = await query(
    `SELECT estado, observaciones, actualizado_por,
            DATE_FORMAT(fecha_limite, '%Y-%m-%d') AS fecha_limite, DATE_FORMAT(fecha_cumplimiento, '%Y-%m-%d') AS fecha_cumplimiento
     FROM cumplimientos WHERE cliente_id = ? AND obligacion_id = ? AND periodo = ?`,
    [clienteId, obligacionId, PERIODO],
  );
  return fila;
};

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
  const roles = { administrador: 'administrador', contador: 'contador', contadorOtro: 'contador', auxiliar: 'auxiliar', sistemas: 'usuarios_de_sistema' };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  catalogo = (await pedir('administrador', 'GET', '/cumplimientos/obligaciones')).body.obligaciones;
  iva = catalogo.find((o) => o.nombre === 'Pagos Definitivos de IVA');
  diot = catalogo.find((o) => o.nombre === 'DIOT');
});

afterEach(async () => {
  await query(`DELETE FROM usuario_permisos WHERE seccion = 'cumplimientos' AND usuario_id = ?`, [cuentas.auxiliar.id]);
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
});

after(async () => {
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

const cuerpo = (clientes, extra = {}) => ({
  periodo: PERIODO,
  obligacion_id: iva.id,
  estado: 'presentado',
  fecha_cumplimiento: HOY,
  cliente_ids: clientes.map((c) => c.id),
  ...extra,
});

describe('aplicar a varios clientes', () => {
  test('el contador marca presentado en su cartera; crea la celda con la fecha límite propuesta', async () => {
    const a = await clienteDe('contador');
    const b = await clienteDe('contador');
    const r = await masivo('contador', cuerpo([a, b], { fecha_cumplimiento: '2026-06-02' }));
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.actualizados, 2);
    assert.deepStrictEqual(r.body.omitidos, []);
    for (const cliente of [a, b]) {
      const fila = await celda(cliente.id);
      assert.strictEqual(fila.estado, 'presentado');
      assert.strictEqual(fila.fecha_cumplimiento, '2026-06-02');
      assert.strictEqual(fila.fecha_limite, calcularFechaLimite(PERIODO, 17));
      assert.strictEqual(Number(fila.actualizado_por), cuentas.contador.id);
    }
  });

  test('sin fecha de cumplimiento usa hoy; «pagado» también se acepta', async () => {
    const a = await clienteDe('contador');
    const r = await masivo('contador', { ...cuerpo([a]), estado: 'pagado', fecha_cumplimiento: undefined });
    assert.strictEqual(r.statusCode, 200);
    const fila = await celda(a.id);
    assert.strictEqual(fila.estado, 'pagado');
    assert.strictEqual(fila.fecha_cumplimiento, HOY);
  });

  test('no pisa observaciones ni la fecha límite de una celda que ya existe', async () => {
    const a = await clienteDe('contador');
    await query(
      `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite, observaciones) VALUES (?, ?, ?, 'en_proceso', '2026-06-10', 'zz_test_ nota')`,
      [a.id, iva.id, PERIODO],
    );
    const r = await masivo('contador', cuerpo([a]));
    assert.strictEqual(r.body.actualizados, 1);
    const fila = await celda(a.id);
    assert.strictEqual(fila.estado, 'presentado');
    assert.strictEqual(fila.observaciones, 'zz_test_ nota');
    assert.strictEqual(fila.fecha_limite, '2026-06-10');
  });

  test('es idempotente: repetirlo deja una sola fila con el mismo resultado', async () => {
    const a = await clienteDe('contador');
    await masivo('contador', cuerpo([a]));
    const r = await masivo('contador', cuerpo([a]));
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.actualizados, 1);
    const filas = await query('SELECT 1 FROM cumplimientos WHERE cliente_id = ? AND obligacion_id = ? AND periodo = ?', [a.id, iva.id, PERIODO]);
    assert.strictEqual(filas.length, 1);
  });

  test('solo cambia la obligación elegida', async () => {
    const a = await clienteDe('contador', [iva, diot]);
    await masivo('contador', cuerpo([a]));
    assert.strictEqual(await celda(a.id, diot.id), undefined);
  });
});

describe('omisiones', () => {
  test('omite a quien está fuera del alcance, sin obligación asignada, inactivo o inexistente, con su motivo', async () => {
    const propio = await clienteDe('contador');
    const ajeno = await clienteDe('contadorOtro');
    const sinObligacion = await clienteDe('contador', [diot]);
    const inactivo = await crearClienteDePrueba(cuentas.contador.id, { activo: false });
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [inactivo.id, iva.id]);
    const r = await masivo('contador', {
      ...cuerpo([propio, ajeno, sinObligacion, inactivo]),
      cliente_ids: [propio.id, ajeno.id, sinObligacion.id, inactivo.id, 99999999],
    });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.actualizados, 1);
    const motivo = (id) => r.body.omitidos.find((o) => o.cliente_id === id)?.motivo;
    assert.strictEqual(motivo(ajeno.id), 'fuera_de_alcance');
    assert.strictEqual(motivo(inactivo.id), 'fuera_de_alcance');
    assert.strictEqual(motivo(99999999), 'fuera_de_alcance');
    assert.strictEqual(motivo(sinObligacion.id), 'sin_obligacion');
    assert.strictEqual(r.body.omitidos.length, 4);
    assert.strictEqual(await celda(ajeno.id), undefined);
    assert.strictEqual(await celda(sinObligacion.id), undefined);
    assert.strictEqual((await celda(propio.id)).estado, 'presentado');
  });

  test('el administrador alcanza a todos los clientes activos', async () => {
    const a = await clienteDe('contador');
    const b = await clienteDe('contadorOtro');
    const r = await masivo('administrador', cuerpo([a, b]));
    assert.strictEqual(r.body.actualizados, 2);
  });
});

describe('validaciones', () => {
  const casos = [
    ['periodo sin formato', { periodo: '2026-5' }],
    ['periodo ausente', { periodo: undefined }],
    ['obligación no entera', { obligacion_id: 'abc' }],
    ['obligación ausente', { obligacion_id: undefined }],
    ['estado pendiente', { estado: 'pendiente' }],
    ['estado no_aplica', { estado: 'no_aplica' }],
    ['estado ausente', { estado: undefined }],
    ['fecha no real', { fecha_cumplimiento: '2026-02-31' }],
    ['fecha futura', { fecha_cumplimiento: '2999-01-01' }],
    ['fecha de otro tipo', { fecha_cumplimiento: 20260601 }],
    ['lista vacía', { cliente_ids: [] }],
    ['lista que no es arreglo', { cliente_ids: '1,2' }],
    ['ids no enteros', { cliente_ids: [1, 'x'] }],
    ['ids repetidos', { cliente_ids: [1, 1] }],
    ['más de 500 ids', { cliente_ids: Array.from({ length: 501 }, (_, i) => i + 1) }],
  ];
  for (const [nombre, extra] of casos) {
    test(`400 en tres partes con ${nombre}`, async () => {
      const a = await clienteDe('contador');
      const r = await masivo('contador', cuerpo([a], extra));
      assert.strictEqual(r.statusCode, 400);
      assert.match(r.body.mensaje, / sobre .+: /, 'el mensaje va en tres partes');
      assert.strictEqual((await celda(a.id)), undefined, 'no escribe nada');
    });
  }

  test('una obligación inexistente o inactiva responde 400 y no escribe', async () => {
    const a = await clienteDe('contador');
    const r = await masivo('contador', cuerpo([a], { obligacion_id: 99999999 }));
    assert.strictEqual(r.statusCode, 400);
    assert.strictEqual(await celda(a.id), undefined);
  });
});

describe('permisos', () => {
  test('sin sesión 401; sistemas 403; auxiliar sin excepción 403', async () => {
    const a = await clienteDe('contador');
    const sinSesion = await peticion(servidor.puerto, 'POST', '/cumplimientos/masivo', cuerpo([a]));
    assert.strictEqual(sinSesion.statusCode, 401);
    assert.strictEqual((await masivo('sistemas', cuerpo([a]))).statusCode, 403);
    assert.strictEqual((await masivo('auxiliar', cuerpo([a]))).statusCode, 403);
    assert.strictEqual(await celda(a.id), undefined);
  });

  test('con solo «lectura» da 403 y con «edicion» aplica solo a la cartera visible', async () => {
    const a = await clienteDe('contador');
    const ajeno = await clienteDe('contadorOtro');
    const fijar = (nivel) =>
      query(
        `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'cumplimientos', ?)
         ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
        [cuentas.auxiliar.id, nivel],
      );
    await fijar('lectura');
    assert.strictEqual((await masivo('auxiliar', cuerpo([a]))).statusCode, 403);
    await fijar('edicion');
    const r = await masivo('auxiliar', cuerpo([a, ajeno]));
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.actualizados, 0, 'un auxiliar sin contador no alcanza ninguna cartera');
    assert.strictEqual(r.body.omitidos.length, 2);
  });
});
