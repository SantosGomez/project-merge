import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { claveDeBorrador, normalizarDatosBorrador } from "./borradorRecepcion.mjs";

describe("claveDeBorrador", () => {
  test("un cliente se identifica con «c» y su id", () => {
    assert.equal(claveDeBorrador({ clienteId: 7 }), "c7");
  });

  test("un grupo gana sobre el cliente principal", () => {
    assert.equal(claveDeBorrador({ clienteId: 7, grupoId: 3 }), "g3");
  });

  test("sin cliente ni grupo no hay clave", () => {
    assert.equal(claveDeBorrador({}), null);
    assert.equal(claveDeBorrador({ clienteId: "abc" }), null);
    assert.equal(claveDeBorrador({ clienteId: 0 }), null);
  });
});

describe("normalizarDatosBorrador", () => {
  test("conserva los campos de la recepción", () => {
    const datos = {
      empresaDca: "Grupo Delgrow",
      asunto: "Entrega mensual",
      departamento: "Contabilidad",
      tiposDocumento: ["Facturas", "Estados de cuenta"],
      periodo: "2026-12",
      prioridad: "ALTA",
      contadorAsignado: 13,
      viaEntrega: "Físico",
      numCarpetas: 2,
      notificarCorreo: true,
      observaciones: "Falta una factura",
      cliente: 7,
      modoGrupo: "EMPRESAS",
      clientesGrupo: [4, 5],
    };
    assert.deepEqual(normalizarDatosBorrador(datos), datos);
  });

  test("descarta firmas, archivos y cualquier campo desconocido", () => {
    const res = normalizarDatosBorrador({
      asunto: "Hola",
      firmaCliente: "data:image/png;base64,AAA",
      firmaRecepcion: "data:image/png;base64,BBB",
      archivos: [{ name: "a.pdf" }],
      recibidoPor: "otro",
    });
    assert.deepEqual(Object.keys(res), ["asunto"]);
  });

  test("ignora valores de tipo equivocado", () => {
    const res = normalizarDatosBorrador({
      asunto: 5,
      tiposDocumento: "Facturas",
      prioridad: "ENORME",
      contadorAsignado: "x",
      numCarpetas: -1,
      notificarCorreo: "si",
      periodo: "diciembre",
      modoGrupo: "OTRO",
      cliente: "7",
      clientesGrupo: [1, "a", 2.5, -3],
    });
    assert.deepEqual(res, { clientesGrupo: [1] });
  });

  test("recorta textos largos y quita tipos repetidos", () => {
    const res = normalizarDatosBorrador({
      asunto: "a".repeat(400),
      observaciones: "b".repeat(5000),
      tiposDocumento: ["Facturas", "Facturas", ""],
    });
    assert.equal(res.asunto.length, 255);
    assert.equal(res.observaciones.length, 2000);
    assert.deepEqual(res.tiposDocumento, ["Facturas"]);
  });

  test("un borrador sin objeto da un objeto vacío", () => {
    assert.deepEqual(normalizarDatosBorrador(null), {});
    assert.deepEqual(normalizarDatosBorrador("x"), {});
  });
});
