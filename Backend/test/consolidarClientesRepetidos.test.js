const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { query } = require('../src/config/db');
const {
  NOMBRES_CANONICOS,
  planificarConsolidacion,
  consolidarClientes,
} = require('../src/utils/consolidarClientesRepetidos');

const SUFIJO = Date.now().toString(36);
const canonico = `ZZ TEST ACME ${SUFIJO} SA DE CV`;
const variante = `zz test acme ${SUFIJO}, S.A. de C.V.`;
const canonicoDup = `ZZ TEST ACME DUP ${SUFIJO} SA DE CV`;
const varianteDup = `zz test acme dup ${SUFIJO}, S.A. de C.V.`;
const otro = `ZZ TEST OTRO ${SUFIJO} SA DE CV`;
const folio = `ZZ56E-${SUFIJO}`;

describe('rebanada 56e: consolidar clientes repetidos', () => {
  let conservarId;
  let ajenoId;

  before(prepararBaseDeDatos);

  after(async () => {
    const nombres = [canonico, variante, canonicoDup, varianteDup, otro];
    const marcas = nombres.map(() => '?').join(', ');
    await query('DELETE FROM documentos WHERE folio = ?', [folio]);
    await query(`DELETE FROM casos WHERE cliente IN (${marcas})`, nombres);
    await query(`DELETE FROM cliente_contador WHERE cliente_id IN (SELECT id FROM clientes WHERE nombre IN (${marcas}))`, nombres);
    await query(`DELETE FROM clientes WHERE nombre IN (${marcas})`, nombres);
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('los tres nombres de la carpeta de papelería son la lista canónica', () => {
    assert.deepStrictEqual(NOMBRES_CANONICOS, [
      'ACME TRANSLOGISTICS SA DE CV',
      'BURGOS PLUS GASOLINERAS SA DE CV',
      'STAY FIT SA DE CV',
    ]);
  });

  test('el plan elige el nombre exacto y separa las variantes de los clientes ajenos', () => {
    const ahora = new Date();
    const plan = planificarConsolidacion(
      [
        { id: 1, nombre: canonico, activo: 1, creado_en: ahora, clave: null, con_documentos: 0 },
        { id: 2, nombre: variante, activo: 1, creado_en: ahora, clave: 'A1', con_documentos: 0 },
        { id: 3, nombre: otro, activo: 1, creado_en: ahora, clave: null, con_documentos: 0 },
      ],
      [canonico]
    );
    assert.strictEqual(plan.grupos.length, 1);
    assert.strictEqual(plan.grupos[0].canonico, canonico);
    assert.strictEqual(plan.grupos[0].conservar.id, 1, 'gana el que ya tiene el nombre exacto');
    assert.deepStrictEqual(plan.grupos[0].fusionar.map((f) => f.id), [2]);
    assert.deepStrictEqual(plan.desactivar.map((f) => f.id), [3]);
  });

  test('sin el nombre exacto gana el que tiene documentos, luego el que tiene clave', () => {
    const ahora = new Date();
    const clientes = [
      { id: 1, nombre: variante, activo: 1, creado_en: ahora, clave: 'A1', con_documentos: 0 },
      { id: 2, nombre: `ZZ TEST ACME ${SUFIJO} SA DE CV`, activo: 1, creado_en: ahora, clave: null, con_documentos: 1 },
    ];
    const plan = planificarConsolidacion(clientes, [canonico]);
    assert.strictEqual(plan.grupos[0].conservar.id, 2, 'los documentos pesan más que la clave');
  });

  test('la vista previa no escribe nada', async () => {
    const id = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonico])).insertId;
    const idVariante = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [variante])).insertId;
    try {
      const plan = await consolidarClientes({ canonicos: [canonico], aplicar: false, limitarA: [id, idVariante] });
      assert.strictEqual(plan.grupos.length, 1);
      const filas = await query('SELECT id FROM clientes WHERE id IN (?, ?)', [id, idVariante]);
      assert.strictEqual(filas.length, 2, 'sigue sin tocarse');
    } finally {
      await query('DELETE FROM clientes WHERE id IN (?, ?)', [id, idVariante]);
    }
  });

  test('aplicar fusiona variantes, mueve referencias y desactiva los clientes ajenos', async () => {
    const contador = await crearUsuarioDePrueba('contador');
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonico])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [variante])).insertId;
    const ajeno = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [otro])).insertId;
    conservarId = conservar;
    ajenoId = ajeno;

    await query('INSERT INTO cliente_contador (cliente_id, usuario_id, asignado_en) VALUES (?, ?, NOW(3))', [fusionar, contador.id]);
    await query(
      `INSERT INTO documentos (folio, cliente_id, empresa_id, tipo_doc_id, departamento_id, usuario_recep_id, via_entrega, periodo, asunto)
       VALUES (?, ?, (SELECT id FROM empresas LIMIT 1), (SELECT id FROM tipos_documento LIMIT 1),
               (SELECT id FROM departamentos LIMIT 1), ?, 'CORREO', '2026-11', 'Prueba 56e')`,
      [folio, fusionar, contador.id]
    );
    await query('INSERT INTO casos (contador_id, cliente, estado, prioridad) VALUES (?, ?, ?, ?)', [
      contador.id,
      variante,
      'Pendiente',
      'Media',
    ]);

    const plan = await consolidarClientes({
      canonicos: [canonico],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservar, fusionar, ajeno],
    });
    assert.strictEqual(plan.grupos.length, 1);
    assert.deepStrictEqual(plan.desactivar.map((f) => f.id), [ajeno]);

    const clientes = await query('SELECT id, nombre, activo FROM clientes WHERE id IN (?, ?, ?) ORDER BY id', [
      conservar,
      fusionar,
      ajeno,
    ]);
    assert.strictEqual(clientes.length, 2, 'la variante se borró al fusionarla');
    const [conservado] = clientes.filter((f) => f.id === conservar);
    assert.strictEqual(conservado.nombre, canonico);
    assert.strictEqual(Number(conservado.activo), 1);
    const [desactivado] = clientes.filter((f) => f.id === ajeno);
    assert.strictEqual(Number(desactivado.activo), 0);

    const vinculos = await query('SELECT usuario_id FROM cliente_contador WHERE cliente_id = ?', [conservar]);
    assert.deepStrictEqual(vinculos.map((f) => f.usuario_id), [contador.id], 'el contador se movió al cliente conservado');
    const documentos = await query('SELECT cliente_id FROM documentos WHERE folio = ?', [folio]);
    assert.strictEqual(Number(documentos[0].cliente_id), conservar, 'el documento se movió');
    const casos = await query('SELECT cliente FROM casos WHERE contador_id = ? AND cliente = ?', [contador.id, canonico]);
    assert.strictEqual(casos.length, 1, 'el texto del caso se cambió al nombre canónico');
  });

  test('al chocar dos actividades del mismo tipo y mes gana la que ya estaba hecha', async () => {
    const contador = await crearUsuarioDePrueba('contador');
    const conservar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [canonicoDup])).insertId;
    const fusionar = (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [varianteDup])).insertId;
    const tipo = (await query('INSERT INTO tipos_actividad (usuario_id, nombre, creado_en) VALUES (?, ?, NOW())', [
      contador.id,
      `ZZ TEST TIPO 56E ${SUFIJO}`,
    ])).insertId;

    await query(
      `INSERT INTO actividades_mes (usuario_id, cliente_id, tipo_id, mes, estado)
       VALUES (?, ?, ?, '2026-11', 'pendiente'), (?, ?, ?, '2026-11', 'hecha')`,
      [contador.id, conservar, tipo, contador.id, fusionar, tipo]
    );

    await consolidarClientes({
      canonicos: [canonicoDup],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservar, fusionar],
    });

    const actividades = await query('SELECT cliente_id, estado FROM actividades_mes WHERE tipo_id = ? AND mes = ?', [
      tipo,
      '2026-11',
    ]);
    assert.strictEqual(actividades.length, 1, 'el duplicado se colapsa en una sola fila');
    assert.strictEqual(Number(actividades[0].cliente_id), conservar);
    assert.strictEqual(actividades[0].estado, 'hecha', 'no se pierde que la actividad ya estaba hecha');
  });

  test('correrlo otra vez no cambia nada', async () => {
    const plan = await consolidarClientes({
      canonicos: [canonico],
      aplicar: true,
      aprobar: async () => true,
      limitarA: [conservarId, ajenoId],
    });
    assert.strictEqual(plan.grupos.length, 0);
    assert.strictEqual(plan.desactivar.length, 0);
  });
});
