const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearClienteDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * Rebanada 122: GET /cumplimientos acepta `orden` (`nombre` por omisión o `fecha_limite`). Con `fecha_limite` cada cliente
 * se ordena por la fecha límite más cercana de sus obligaciones abiertas del mes (pendiente o en_proceso, con fecha);
 * sin ninguna van al final y el empate se desempata por nombre. Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`.
 * Solo usa y borra datos `zz_test_`.
 */

// Mes pasado: no se generan celdas automáticas (solo se generan en el mes en curso).
const PERIODO = '2026-05';
const PREFIJO = 'zz_test_cliente_orden_';

let servidor;
const cuentas = {};
const tokens = {};
const clientes = {};
let catalogo;

const pedir = (quien, ruta) => peticion(servidor.puerto, 'GET', ruta, undefined, tokens[quien]);
const idObligacion = (nombre) => catalogo.find((o) => o.nombre === nombre).id;
const nombresDe = (r) => r.body.clientes.map((c) => c.nombre.slice(PREFIJO.length));
const ruta = (extra = '') => `/cumplimientos?periodo=${PERIODO}&limite=100&q=${PREFIJO}${extra}`;

async function crearCliente(letra, celdas) {
  const cliente = await crearClienteDePrueba(cuentas.contador.id);
  await query('UPDATE clientes SET nombre = ? WHERE id = ?', [`${PREFIJO}${letra}`, cliente.id]);
  for (const nombre of ['Pagos Definitivos de IVA', 'DIOT', 'Pagos Provisionales de ISR']) {
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, idObligacion(nombre)]);
  }
  for (const [nombre, estado, fecha] of celdas) {
    await query('INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite) VALUES (?, ?, ?, ?, ?)', [
      cliente.id,
      idObligacion(nombre),
      PERIODO,
      estado,
      fecha,
    ]);
  }
  clientes[letra] = cliente;
}

before(async () => {
  await prepararBaseDeDatos();
  const [base] = await query('SELECT DATABASE() AS base');
  assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
  servidor = await iniciarServidor();
  for (const rol of ['administrador', 'contador']) {
    cuentas[rol] = await crearUsuarioDePrueba(rol);
    tokens[rol] = await iniciarSesion(servidor.puerto, cuentas[rol].correo, cuentas[rol].password);
  }
  catalogo = (await pedir('administrador', '/cumplimientos/obligaciones')).body.obligaciones;

  // a: la más cercana es 10 de junio (IVA); la de ISR es posterior.
  await crearCliente('a', [['Pagos Provisionales de ISR', 'pendiente', '2026-06-20'], ['Pagos Definitivos de IVA', 'pendiente', '2026-06-10']]);
  // b: la fecha más temprana (1 de junio) ya está presentada y no cuenta; queda la del 15 de junio en proceso.
  await crearCliente('b', [['Pagos Provisionales de ISR', 'presentado', '2026-06-01'], ['Pagos Definitivos de IVA', 'en_proceso', '2026-06-15']]);
  // c: obligación abierta sin fecha, no cuenta.
  await crearCliente('c', [['Pagos Definitivos de IVA', 'en_proceso', null]]);
  // d: solo celdas cumplidas o que no aplican.
  await crearCliente('d', [['Pagos Provisionales de ISR', 'pagado', '2026-06-02'], ['DIOT', 'no_aplica', '2026-06-03']]);
  // e: empata con «a» el 10 de junio.
  await crearCliente('e', [['DIOT', 'pendiente', '2026-06-10']]);
});

after(async () => {
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('GET /cumplimientos?orden=', () => {
  test('sin orden se ordena por nombre', async () => {
    const r = await pedir('administrador', ruta());
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(nombresDe(r), ['a', 'b', 'c', 'd', 'e']);
  });

  test('orden=nombre es igual que sin orden', async () => {
    const r = await pedir('administrador', ruta('&orden=nombre'));
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(nombresDe(r), ['a', 'b', 'c', 'd', 'e']);
  });

  test('orden=fecha_limite usa la fecha abierta más cercana, desempata por nombre y deja al final a los que no tienen', async () => {
    const r = await pedir('administrador', ruta('&orden=fecha_limite'));
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    // a y e el 10; b el 15 (su celda del 1 está presentada); c y d sin fecha abierta, por nombre.
    assert.deepStrictEqual(nombresDe(r), ['a', 'e', 'b', 'c', 'd']);
    assert.strictEqual(r.body.total, 5);
  });

  test('la paginación respeta el orden por fecha límite', async () => {
    const primera = await pedir('administrador', ruta('&orden=fecha_limite').replace('limite=100', 'limite=2'));
    const segunda = await pedir('administrador', ruta('&orden=fecha_limite&pagina=2').replace('limite=100', 'limite=2'));
    assert.deepStrictEqual(nombresDe(primera), ['a', 'e']);
    assert.deepStrictEqual(nombresDe(segunda), ['b', 'c']);
  });

  test('conserva los filtros: con el semáforo «vencido» solo salen los que tienen alguna obligación vencida', async () => {
    const r = await pedir('administrador', ruta('&orden=fecha_limite&semaforo=vencido'));
    assert.strictEqual(r.statusCode, 200);
    // Todas las fechas de prueba están en el pasado: vencidas abiertas tienen a, b y e.
    assert.deepStrictEqual(nombresDe(r), ['a', 'e', 'b']);
  });

  test('el contador lo usa dentro de su cartera', async () => {
    const r = await pedir('contador', ruta('&orden=fecha_limite'));
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(nombresDe(r), ['a', 'e', 'b', 'c', 'd']);
  });

  for (const invalido of ['fecha', 'FECHA_LIMITE', '', 'nombre;DROP']) {
    test(`orden inválido «${invalido}» responde 400 en tres partes`, async () => {
      const r = await pedir('administrador', ruta(`&orden=${encodeURIComponent(invalido)}`));
      assert.strictEqual(r.statusCode, 400, JSON.stringify(r.body));
      assert.match(r.body.mensaje, /^.+ sobre .+: .+/, JSON.stringify(r.body));
      assert.match(r.body.mensaje, /orden/);
    });
  }
});
