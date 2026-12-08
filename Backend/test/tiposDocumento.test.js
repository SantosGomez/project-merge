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
    assert.ok(TIPOS_DOCUMENTO_ANTERIORES.includes(nombre));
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

  test("un tipo de la maqueta con documentos ligados se conserva", async () => {
    const nombre = "Declaración Mensual";
    const [existente] = await query(
      "SELECT id FROM tipos_documento WHERE nombre = ? LIMIT 1",
      [nombre],
    );
    const tipoId = existente
      ? existente.id
      : (
          await query(
            "INSERT INTO tipos_documento (nombre, descripcion) VALUES (?, ?)",
            [nombre, "prueba"],
          )
        ).insertId;
    const contador = await crearUsuarioDePrueba("contador");
    const { id: clienteId } = await crearClienteDePrueba(contador.id);
    await query(
      `INSERT INTO documentos (folio, cliente_id, empresa_id, tipo_doc_id, departamento_id, usuario_recep_id, via_entrega, periodo, asunto)
       VALUES (?, ?, (SELECT id FROM empresas LIMIT 1), ?, (SELECT id FROM departamentos LIMIT 1), ?, 'CORREO', '2026-11', 'Prueba 96')`,
      [FOLIO, clienteId, tipoId, contador.id],
    );
    await seedDatabase({ cuentasDemo: false });
    const filas = await query("SELECT id FROM tipos_documento WHERE id = ?", [
      tipoId,
    ]);
    assert.strictEqual(
      filas.length,
      1,
      "sigue existiendo porque tiene un documento",
    );
  });
});
