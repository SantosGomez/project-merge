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
const { calcularFechaLimite, fechaLimiteDeCliente, mesDeTrabajo } = require('../src/utils/fechaLimiteCumplimiento');

/**
 * Rebanada 120: al abrir el tablero del mes de trabajo se crean las celdas que faltan con la fecha límite propuesta
 * (`dia_limite` del catálogo). Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

// Rebanada 146: se trabaja el mes anterior (lo de noviembre se entrega en diciembre).
const MES_DE_TRABAJO = mesDeTrabajo();
const hoy = new Date();
const MES_EN_CURSO = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
const MES_PASADO = '2026-05';
const DIAS_INICIALES = {
  'Pagos Provisionales de ISR': 17,
  'Pagos Definitivos de IVA': 17,
  DIOT: 17,
  'Retenciones de ISR/IVA enteradas': 17,
  // Rebanada 187: las separadas nacen con el día de la junta.
  'Pagos Definitivos de IVA Retenciones': 17,
  'Pagos Definitivos de ISR Retenciones por Sueldos y Salarios': 17,
  'Pagos Definitivos de ISR Retenciones por Asimilables a Salarios': 17,
  'Pagos Definitivos de ISR Retenciones por Servicios Profesionales/RESICO': 17,
  'Pagos Definitivos de ISR Retenciones por Arrendamientos': 17,
  'Cuotas IMSS (SUA)': 17,
  // Rebanada 148: las dos de transporte nacen con el día 17.
  'Estímulos de transporte': 17,
  'Avisos de transporte': 17,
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

describe('GET /cumplimientos del mes de trabajo', () => {
  test('crea las celdas faltantes con la fecha límite calculada y deja sin fila las obligaciones sin día', async () => {
    const cliente = await clienteCon(['Pagos Provisionales de ISR', 'ISN (impuesto sobre nómina)']);
    const r = await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_DE_TRABAJO}&limite=100`);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const celdas = r.body.clientes.find((c) => c.id === cliente.id).obligaciones;
    const isr = celdas.find((c) => c.nombre === 'Pagos Provisionales de ISR');
    const isn = celdas.find((c) => c.nombre.startsWith('ISN'));
    assert.strictEqual(isr.fecha_limite, calcularFechaLimite(MES_DE_TRABAJO, 17));
    assert.strictEqual(isr.estado, 'pendiente');
    assert.strictEqual(isn.fecha_limite, null);
    const filas = await filasDe(cliente.id, MES_DE_TRABAJO);
    assert.deepStrictEqual(filas.map((f) => f.obligacion_id), [porNombre('Pagos Provisionales de ISR').id]);
  });

  test('no pisa lo capturado: ni una fecha corregida ni una celda ya cumplida', async () => {
    const cliente = await clienteCon(['Pagos Provisionales de ISR', 'Pagos Definitivos de IVA']);
    await query(
      `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite) VALUES (?, ?, ?, 'pendiente', '2099-01-05')`,
      [cliente.id, porNombre('Pagos Provisionales de ISR').id, MES_DE_TRABAJO],
    );
    await query(
      `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite) VALUES (?, ?, ?, 'presentado', NULL)`,
      [cliente.id, porNombre('Pagos Definitivos de IVA').id, MES_DE_TRABAJO],
    );
    await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_DE_TRABAJO}&limite=100`);
    const filas = await filasDe(cliente.id, MES_DE_TRABAJO);
    const isr = filas.find((f) => f.obligacion_id === porNombre('Pagos Provisionales de ISR').id);
    const iva = filas.find((f) => f.obligacion_id === porNombre('Pagos Definitivos de IVA').id);
    assert.strictEqual(isr.fecha_limite, '2099-01-05');
    assert.strictEqual(iva.estado, 'presentado');
    assert.strictEqual(iva.fecha_limite, null);
  });

  test('es repetible: abrir el mes dos veces no duplica ni cambia nada', async () => {
    const cliente = await clienteCon(['DIOT']);
    await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_DE_TRABAJO}&limite=100`);
    const primera = await filasDe(cliente.id, MES_DE_TRABAJO);
    await pedir('administrador', 'GET', `/cumplimientos?periodo=${MES_DE_TRABAJO}&limite=100`);
    assert.deepStrictEqual(await filasDe(cliente.id, MES_DE_TRABAJO), primera);
    assert.strictEqual(primera.length, 1);
  });

  test('un cliente inactivo no recibe celdas', async () => {
    const cliente = await clienteCon(['DIOT']);
    await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
    await pedir('administrador', 'GET', `/cumplimientos?periodo=${MES_DE_TRABAJO}&limite=100`);
    assert.deepStrictEqual(await filasDe(cliente.id, MES_DE_TRABAJO), []);
  });

  test('los totales ya no cuentan esas celdas como «sin fecha»', async () => {
    await clienteCon(['Pagos Provisionales de ISR', 'ISN (impuesto sobre nómina)']);
    const r = await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_DE_TRABAJO}&limite=1`);
    // ISR tiene fecha propuesta (en plazo o vencida según el día en que corra la prueba); el ISN sigue sin fecha.
    const { sinFecha, pendientes, cumplidos } = r.body.totales;
    assert.deepStrictEqual({ sinFecha, pendientes, cumplidos }, { sinFecha: 1, pendientes: 2, cumplidos: 0 });
  });
});

describe('días adicionales por RFC y empresas dictaminadas (rebanada 146)', () => {
  const RFC = 'ZZT010105AA1'; // sexto dígito 5: tres días hábiles
  const ISR = { nombre: 'Pagos Provisionales de ISR', dia_limite: 17 };
  const BASE = calcularFechaLimite(MES_DE_TRABAJO, 17);
  const CON_DIAS = fechaLimiteDeCliente(MES_DE_TRABAJO, ISR, { rfc: RFC, dictaminada: false });
  const editar = async (cliente, cambios) => {
    const r = await pedir('administrador', 'PATCH', `/ajustes/clientes/${cliente.id}`, cambios);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  };
  const abrir = () => pedir('contador', 'GET', `/cumplimientos?periodo=${MES_DE_TRABAJO}&limite=100`);
  const fechaDe = async (cliente, nombre) =>
    (await filasDe(cliente.id, MES_DE_TRABAJO)).find((f) => f.obligacion_id === porNombre(nombre).id).fecha_limite;

  test('ISR suma los días del RFC y el IMSS se queda en el día 17', async () => {
    assert.notStrictEqual(CON_DIAS, BASE);
    const cliente = await clienteCon(['Pagos Provisionales de ISR', 'Cuotas IMSS (SUA)']);
    await query('UPDATE clientes SET rfc = ? WHERE id = ?', [RFC, cliente.id]);
    await abrir();
    assert.strictEqual(await fechaDe(cliente, 'Pagos Provisionales de ISR'), CON_DIAS);
    assert.strictEqual(await fechaDe(cliente, 'Cuotas IMSS (SUA)'), BASE);
  });

  test('al marcarla dictaminada, la celda sin tocar vuelve al día 17; al quitarla, recupera los días', async () => {
    const cliente = await clienteCon(['DIOT']);
    await query('UPDATE clientes SET rfc = ? WHERE id = ?', [RFC, cliente.id]);
    await abrir();
    assert.strictEqual(await fechaDe(cliente, 'DIOT'), CON_DIAS);
    await editar(cliente, { dictaminada: true });
    const r = await abrir();
    assert.strictEqual(r.body.clientes.find((c) => c.id === cliente.id).dictaminada, true);
    assert.strictEqual(await fechaDe(cliente, 'DIOT'), BASE);
    await editar(cliente, { dictaminada: false });
    await abrir();
    assert.strictEqual(await fechaDe(cliente, 'DIOT'), CON_DIAS);
  });

  test('una celda que alguien guardó conserva su fecha aunque cambie «dictaminada»', async () => {
    const cliente = await clienteCon(['DIOT']);
    await query('UPDATE clientes SET rfc = ? WHERE id = ?', [RFC, cliente.id]);
    const guardada = await pedir('contador', 'PUT', `/cumplimientos/clientes/${cliente.id}/obligaciones/${porNombre('DIOT').id}/${MES_DE_TRABAJO}`, {
      estado: 'pendiente',
      fecha_limite: CON_DIAS,
    });
    assert.strictEqual(guardada.statusCode, 200, JSON.stringify(guardada.body));
    await editar(cliente, { dictaminada: true });
    await abrir();
    assert.strictEqual(await fechaDe(cliente, 'DIOT'), CON_DIAS);
  });

  test('al capturar el RFC después, la celda sin tocar suma los días', async () => {
    const cliente = await clienteCon(['Pagos Definitivos de IVA']);
    await abrir();
    assert.strictEqual(await fechaDe(cliente, 'Pagos Definitivos de IVA'), BASE);
    await editar(cliente, { rfc: RFC });
    assert.strictEqual(await fechaDe(cliente, 'Pagos Definitivos de IVA'), CON_DIAS);
  });

  test('cambiar el día límite en Ajustes no mueve las celdas que ya existen', async () => {
    const cliente = await clienteCon(['DIOT']);
    await abrir();
    const ruta = `/ajustes/obligaciones/${porNombre('DIOT').id}`;
    try {
      for (const dia of [16, 18]) {
        assert.strictEqual((await pedir('administrador', 'PATCH', ruta, { dia_limite: dia })).statusCode, 200);
        await abrir();
        assert.strictEqual(await fechaDe(cliente, 'DIOT'), BASE, String(dia));
      }
    } finally {
      await pedir('administrador', 'PATCH', ruta, { dia_limite: 17 });
    }
  });

  test('la edición masiva crea la celda con la fecha de cada cliente', async () => {
    const normal = await clienteCon(['Pagos Definitivos de IVA']);
    const dictaminada = await clienteCon(['Pagos Definitivos de IVA']);
    await query('UPDATE clientes SET rfc = ? WHERE id IN (?, ?)', [RFC, normal.id, dictaminada.id]);
    await query('UPDATE clientes SET dictaminada = 1 WHERE id = ?', [dictaminada.id]);
    const r = await pedir('contador', 'POST', '/cumplimientos/masivo', {
      periodo: MES_DE_TRABAJO,
      obligacion_id: porNombre('Pagos Definitivos de IVA').id,
      estado: 'presentado',
      cliente_ids: [normal.id, dictaminada.id],
    });
    assert.strictEqual(r.body.actualizados, 2, JSON.stringify(r.body));
    assert.strictEqual(await fechaDe(normal, 'Pagos Definitivos de IVA'), CON_DIAS);
    assert.strictEqual(await fechaDe(dictaminada, 'Pagos Definitivos de IVA'), BASE);
  });
});

describe('GET /cumplimientos de otro mes', () => {
  test('no crea celdas del mes en curso: todavía no toca entregarlo', async () => {
    const cliente = await clienteCon(['Pagos Provisionales de ISR']);
    await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_EN_CURSO}&limite=100`);
    assert.deepStrictEqual(await filasDe(cliente.id, MES_EN_CURSO), []);
  });

  test('no crea celdas en un mes que no es el de trabajo', async () => {
    const cliente = await clienteCon(['Pagos Provisionales de ISR']);
    const r = await pedir('contador', 'GET', `/cumplimientos?periodo=${MES_PASADO}&limite=100`);
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(await filasDe(cliente.id, MES_PASADO), []);
    const celda = r.body.clientes.find((c) => c.id === cliente.id).obligaciones[0];
    assert.strictEqual(celda.fecha_limite, null);
  });
});
