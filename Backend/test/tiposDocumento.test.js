const assert = require("node:assert");
const { describe, test, before, after } = require("node:test");
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearClienteDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require("../soporte-pruebas/bd");
const { seedDatabase } = require("../src/utils/seed");
const { query } = require("../src/config/db");
const {
  TIPOS_DOCUMENTO,
  TIPOS_DOCUMENTO_ANTERIORES,
} = require("../src/config/tiposDocumento");

/**
 * Rebanada 96: catálogo de tipos de documento sacado de los formatos reales de recepción.
 * El seed agrega los 20 tipos sin duplicar y quita los 5 de la maqueta solo si nadie los usa.
 */

const FOLIO = `zz_test_tipo_${Date.now().toString(36)}`;

describe("catálogo de tipos de documento", () => {
  before(async () => {
    await prepararBaseDeDatos();
  });

  after(async () => {
    await query("DELETE FROM documentos WHERE folio = ?", [FOLIO]);
    await seedDatabase({ cuentasDemo: false });
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test("el catálogo tiene los 20 tipos, sin nombres repetidos", () => {
    assert.strictEqual(TIPOS_DOCUMENTO.length, 20);
    const nombres = TIPOS_DOCUMENTO.map((t) => t.nombre);
    assert.strictEqual(new Set(nombres).size, 20);
    assert.ok(nombres.includes("Estado de cuenta bancario"));
    assert.ok(nombres.includes("Otro"));
  });

  test("el seed deja cada tipo una sola vez, aunque se repita", async () => {
    await seedDatabase({ cuentasDemo: false });
    await seedDatabase({ cuentasDemo: false });
    for (const { nombre } of TIPOS_DOCUMENTO) {
      const filas = await query(
        "SELECT id FROM tipos_documento WHERE nombre = ?",
        [nombre],
      );
      assert.strictEqual(filas.length, 1, `${nombre} aparece una vez`);
    }
  });

  test("un tipo de la maqueta que nadie usa se quita", async () => {
    const nombre = "Firma Electrónica (FIEL)";
    assert.ok(nombre in TIPOS_DOCUMENTO_ANTERIORES);
    await query(
      "INSERT INTO tipos_documento (nombre, descripcion) VALUES (?, ?)",
      [nombre, "Archivos .cer y .key"],
    );
    await seedDatabase({ cuentasDemo: false });
    const filas = await query(
      "SELECT id FROM tipos_documento WHERE nombre = ?",
      [nombre],
    );
    assert.strictEqual(filas.length, 0);
  });

  test("un tipo de la maqueta con documentos o requeridos pasa al tipo equivalente y se quita", async () => {
    const asegurarTipo = async (nombre) => {
      const [existente] = await query(
        "SELECT id FROM tipos_documento WHERE nombre = ? LIMIT 1",
        [nombre],
      );
      return existente
        ? existente.id
        : (
            await query(
              "INSERT INTO tipos_documento (nombre, descripcion) VALUES (?, ?)",
              [nombre, "prueba"],
            )
          ).insertId;
    };
    const tipoDocumentoViejo = await asegurarTipo("Declaración Mensual");
    const tipoRequeridoViejo = await asegurarTipo("Comprobante de Pago");
    const contador = await crearUsuarioDePrueba("contador");
    const { id: clienteId } = await crearClienteDePrueba(contador.id);
    const { insertId: documentoId } = await query(
      `INSERT INTO documentos (folio, cliente_id, empresa_id, tipo_doc_id, departamento_id, usuario_recep_id, via_entrega, periodo, asunto)
       VALUES (?, ?, (SELECT id FROM empresas LIMIT 1), ?, (SELECT id FROM departamentos LIMIT 1), ?, 'CORREO', '2026-11', 'Prueba 96')`,
      [FOLIO, clienteId, tipoDocumentoViejo, contador.id],
    );
    const { insertId: requeridoId } = await query(
      "INSERT INTO cliente_doc_requeridos (cliente_id, tipo_doc_id, periodo) VALUES (?, ?, '2026-11')",
      [clienteId, tipoRequeridoViejo],
    );

    await seedDatabase({ cuentasDemo: false });

    const idDe = async (nombre) =>
      (
        await query("SELECT id FROM tipos_documento WHERE nombre = ?", [nombre])
      )[0]?.id;
    const [documento] = await query(
      "SELECT tipo_doc_id FROM documentos WHERE id = ?",
      [documentoId],
    );
    const [requerido] = await query(
      "SELECT tipo_doc_id FROM cliente_doc_requeridos WHERE id = ?",
      [requeridoId],
    );
    assert.strictEqual(
      documento.tipo_doc_id,
      await idDe(TIPOS_DOCUMENTO_ANTERIORES["Declaración Mensual"]),
    );
    assert.strictEqual(
      requerido.tipo_doc_id,
      await idDe(TIPOS_DOCUMENTO_ANTERIORES["Comprobante de Pago"]),
    );
    for (const viejo of Object.keys(TIPOS_DOCUMENTO_ANTERIORES)) {
      assert.strictEqual(await idDe(viejo), undefined, `${viejo} ya no existe`);
    }
  });
});
