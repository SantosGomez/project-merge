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
const { seedDatabase } = require('../src/utils/seed');

/**
 * Rebanada 187: ISR, IVA y cinco retenciones separadas, con vigencia por periodo. La retención anterior llega hasta
 * noviembre de 2026 y las cinco nuevas empiezan en diciembre.
 * Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

const ISR = 'Pagos Provisionales de ISR';
const IVA = 'Pagos Definitivos de IVA';
const ANTERIOR = 'Retenciones de ISR/IVA enteradas';
const IVA_RET = 'Pagos Definitivos de IVA Retenciones';
const NUEVAS = [
  [IVA_RET, 'IVA RET'],
  ['Pagos Definitivos de ISR Retenciones por Sueldos y Salarios', 'ISR RET S&S'],
  ['Pagos Definitivos de ISR Retenciones por Asimilables a Salarios', 'ISR RET ASIM'],
  ['Pagos Definitivos de ISR Retenciones por Servicios Profesionales/RESICO', 'ISR RET SP'],
  ['Pagos Definitivos de ISR Retenciones por Arrendamientos', 'ISR RET ARREND'],
];

let servidor;
const cuentas = {};
const tokens = {};
let catalogo;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const porNombre = (nombre) => catalogo.find((o) => o.nombre === nombre);
const filaDe = async (nombre) =>
  (await query('SELECT id, activo, dia_limite FROM cumplimiento_obligaciones WHERE nombre = ?', [nombre]))[0];
const sembrar = () => seedDatabase({ cuentasDemo: false });

async function clienteCon(nombres) {
  const cliente = await crearClienteDePrueba(cuentas.contador.id);
  for (const nombre of nombres) {
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, porNombre(nombre).id]);
  }
  return cliente;
}

const celdasDe = async (cliente, periodo) => {
  const r = await pedir('contador', 'GET', `/cumplimientos?periodo=${periodo}&limite=100`);
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  return r.body.clientes.find((c) => c.id === cliente.id).obligaciones.map((o) => o.nombre);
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
  catalogo = (await pedir('administrador', 'GET', '/cumplimientos/obligaciones')).body.obligaciones;
});

afterEach(() => query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`));

after(async () => {
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('catálogo', () => {
  test('la parte fiscal va en su orden, con siglas y vigencia', () => {
    const fiscales = catalogo.filter((o) => o.seccion === 'Parte fiscal').map((o) => [o.nombre, o.siglas, o.desde, o.hasta]);
    assert.deepStrictEqual(fiscales, [
      [ISR, 'ISR', null, null],
      [IVA, 'IVA', null, null],
      ...NUEVAS.map(([nombre, siglas]) => [nombre, siglas, '2026-12', null]),
      [ANTERIOR, null, null, '2026-11'],
      ['DIOT', null, null, null],
      ['Balanza de comprobación (contabilidad electrónica)', null, null, null],
    ]);
  });

  test('Ajustes recibe la vigencia', async () => {
    const { obligaciones } = (await pedir('administrador', 'GET', '/ajustes/obligaciones')).body;
    const vigencia = (nombre) => {
      const o = obligaciones.find((fila) => fila.nombre === nombre);
      return [o.desde, o.hasta];
    };
    assert.deepStrictEqual(vigencia(IVA_RET), ['2026-12', null]);
    assert.deepStrictEqual(vigencia(ANTERIOR), [null, '2026-11']);
    assert.deepStrictEqual(vigencia('DIOT'), [null, null]);
  });
});

describe('migración en el seed', () => {
  test('ISR e IVA se renombran en su misma fila y repetir no cambia nada', async (t) => {
    const pares = [
      ['Pago provisional de ISR', ISR],
      ['IVA mensual', IVA],
    ];
    const antes = [];
    for (const [viejo, nuevo] of pares) {
      const { id } = await filaDe(nuevo);
      antes.push({ id, nuevo });
      await query('UPDATE cumplimiento_obligaciones SET nombre = ? WHERE id = ?', [viejo, id]);
    }
    t.after(async () => {
      for (const { id, nuevo } of antes) await query('UPDATE cumplimiento_obligaciones SET nombre = ? WHERE id = ?', [nuevo, id]);
    });
    await sembrar();
    const foto = () => query('SELECT id, nombre, activo, dia_limite FROM cumplimiento_obligaciones ORDER BY id');
    const primera = await foto();
    for (const { id, nuevo } of antes) assert.strictEqual(primera.find((f) => f.id === id).nombre, nuevo);
    await sembrar();
    assert.deepStrictEqual(await foto(), primera);
  });

  test('si ya existen los dos nombres, el viejo queda inactivo', async (t) => {
    const { insertId } = await query("INSERT INTO cumplimiento_obligaciones (nombre) VALUES ('IVA mensual')");
    t.after(() => query('DELETE FROM cumplimiento_obligaciones WHERE id = ?', [insertId]));
    await sembrar();
    assert.strictEqual((await filaDe('IVA mensual')).activo, 0);
    assert.strictEqual((await filaDe(IVA)).activo, 1);
  });

  test('una nueva nace con el día de la anterior, sin asignarse a nadie, y el seed no lo pisa después', async (t) => {
    const original = await filaDe(IVA_RET);
    const anterior = await filaDe(ANTERIOR);
    const provisional = 'zz_test_iva_ret';
    await query('UPDATE cumplimiento_obligaciones SET nombre = ? WHERE id = ?', [provisional, original.id]);
    await query('UPDATE cumplimiento_obligaciones SET dia_limite = 12 WHERE id = ?', [anterior.id]);
    t.after(async () => {
      await query('DELETE FROM cumplimiento_obligaciones WHERE nombre = ? AND id <> ?', [IVA_RET, original.id]);
      await query('UPDATE cumplimiento_obligaciones SET nombre = ? WHERE id = ?', [IVA_RET, original.id]);
      await query('UPDATE cumplimiento_obligaciones SET dia_limite = ? WHERE id = ?', [anterior.dia_limite, anterior.id]);
    });
    await sembrar();
    const creada = await filaDe(IVA_RET);
    assert.strictEqual(creada.dia_limite, 12);
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM cliente_obligaciones WHERE obligacion_id = ?', [creada.id]);
    assert.strictEqual(Number(n), 0);
    await query('UPDATE cumplimiento_obligaciones SET dia_limite = 20 WHERE id = ?', [anterior.id]);
    await sembrar();
    assert.strictEqual((await filaDe(IVA_RET)).dia_limite, 12);
  });
});

describe('vigencia por periodo', () => {
  test('noviembre muestra solo la anterior y diciembre solo la nueva', async () => {
    const cliente = await clienteCon([ANTERIOR, IVA_RET]);
    assert.deepStrictEqual(await celdasDe(cliente, '2026-11'), [ANTERIOR]);
    assert.deepStrictEqual(await celdasDe(cliente, '2026-12'), [IVA_RET]);
  });

  test('fuera de su vigencia no se captura, ni una por una ni en masa', async () => {
    const cliente = await clienteCon([ANTERIOR, IVA_RET]);
    for (const [nombre, periodo] of [
      [ANTERIOR, '2026-12'],
      [IVA_RET, '2026-11'],
    ]) {
      const { id } = porNombre(nombre);
      const celda = await pedir('contador', 'PUT', `/cumplimientos/clientes/${cliente.id}/obligaciones/${id}/${periodo}`, {
        estado: 'en_proceso',
      });
      assert.strictEqual(celda.statusCode, 400, nombre);
      const masivo = await pedir('contador', 'POST', '/cumplimientos/masivo', {
        periodo,
        obligacion_id: id,
        estado: 'presentado',
        cliente_ids: [cliente.id],
      });
      assert.strictEqual(masivo.statusCode, 400, nombre);
    }
    assert.deepStrictEqual(await query('SELECT id FROM cumplimientos WHERE cliente_id = ?', [cliente.id]), []);
  });

  test('«Mi Calendario» no muestra lo guardado fuera de su vigencia', async () => {
    const cliente = await clienteCon([ANTERIOR, IVA_RET]);
    for (const [nombre, periodo] of [
      [ANTERIOR, '2026-12'],
      [IVA_RET, '2026-11'],
      [IVA_RET, '2026-12'],
    ]) {
      await query(
        "INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite) VALUES (?, ?, ?, 'pendiente', '2031-03-05')",
        [cliente.id, porNombre(nombre).id, periodo],
      );
    }
    const r = await pedir('contador', 'GET', '/cumplimientos/calendario?desde=2031-03-01&hasta=2031-03-31');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const guardadas = r.body.vencimientos
      .filter((v) => v.fecha === '2031-03-05')
      .map((v) => [v.periodo, v.clientes.flatMap((c) => c.obligaciones)]);
    assert.deepStrictEqual(guardadas, [['2026-12', [IVA_RET]]]);
  });
});
