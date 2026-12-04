import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  armarAvisoRecepcion,
  armarAvisoEntrega,
  destinatarioDelAviso,
  formatearFechaLimite,
} from "./avisosCorreo.mjs";

describe("formatearFechaLimite", () => {
  test("pasa AAAA-MM-DDTHH:mm:ss a DD-MM-AAAA HH:mm sin tocar la zona horaria", () => {
    assert.equal(formatearFechaLimite("2026-10-20T14:30:00"), "20-10-2026 14:30");
    assert.equal(formatearFechaLimite("2026-01-01 09:05:00"), "01-01-2026 09:05");
  });
  test("un valor de solo día sale sin hora, y uno vacío o inválido sale vacío", () => {
    assert.equal(formatearFechaLimite("2026-10-20"), "20-10-2026");
    assert.equal(formatearFechaLimite(null), "");
    assert.equal(formatearFechaLimite("mañana"), "");
  });
});

describe("armarAvisoRecepcion", () => {
  const base = {
    folio: "DCA-2026-0007",
    cliente: "ACME SA",
    periodo: "2026-10",
    asunto: "Facturas de octubre",
    prioridad: "ALTA",
    fechaLimite: "2026-10-20T14:30:00",
    observaciones: "NOTA INTERNA SECRETA",
  };

  test("arma asunto, categoría, detalles y botón hacia Direccionamiento", () => {
    const aviso = armarAvisoRecepcion(base);
    assert.equal(aviso.asunto, "Documentación recibida: ACME SA");
    assert.equal(aviso.categoria, "Documentos");
    assert.equal(aviso.ruta, "/documentos/direccionamiento");
    assert.equal(aviso.textoBoton, "Ver en Direccionamiento");
    assert.deepEqual(aviso.detalles, [
      { etiqueta: "Folio", valor: "DCA-2026-0007" },
      { etiqueta: "Cliente", valor: "ACME SA" },
      { etiqueta: "Periodo", valor: "2026-10" },
      { etiqueta: "Asunto", valor: "Facturas de octubre" },
      { etiqueta: "Prioridad", valor: "Alta" },
      { etiqueta: "Fecha límite", valor: "20-10-2026 14:30" },
    ]);
  });

  test("sin fecha límite no sale esa fila, y las observaciones nunca van", () => {
    const aviso = armarAvisoRecepcion({ ...base, fechaLimite: null });
    assert.equal(aviso.detalles.some((d) => d.etiqueta === "Fecha límite"), false);
    assert.equal(JSON.stringify(aviso).includes("SECRETA"), false);
  });
});

describe("armarAvisoEntrega", () => {
  test("arma asunto, detalles con quién entregó y botón hacia el Dashboard", () => {
    const aviso = armarAvisoEntrega({
      folio: "DCA-2026-0007",
      cliente: "ACME SA",
      periodo: "2026-10",
      entregadoPor: "Rosa Pérez",
      observaciones: "NOTA DE ENTREGA",
    });
    assert.equal(aviso.asunto, "Documentación entregada: ACME SA");
    assert.equal(aviso.categoria, "Documentos");
    assert.equal(aviso.ruta, "/documentos/dashboard");
    assert.equal(aviso.textoBoton, "Ver en Documentos");
    assert.deepEqual(aviso.detalles, [
      { etiqueta: "Folio", valor: "DCA-2026-0007" },
      { etiqueta: "Cliente", valor: "ACME SA" },
      { etiqueta: "Periodo", valor: "2026-10" },
      { etiqueta: "Entregó", valor: "Rosa Pérez" },
    ]);
    assert.equal(JSON.stringify(aviso).includes("NOTA DE ENTREGA"), false);
  });
});

describe("destinatarioDelAviso", () => {
  test("usa el contador del documento; si falta, el principal del cliente; si no hay, nadie", () => {
    assert.equal(destinatarioDelAviso({ contadorId: 13, principalDelCliente: 4, usuarioId: 1 }), 13);
    assert.equal(destinatarioDelAviso({ contadorId: null, principalDelCliente: 4, usuarioId: 1 }), 4);
    assert.equal(destinatarioDelAviso({ contadorId: null, principalDelCliente: null, usuarioId: 1 }), null);
  });
  test("no avisa a quien hizo la operación", () => {
    assert.equal(destinatarioDelAviso({ contadorId: 13, principalDelCliente: 4, usuarioId: 13 }), null);
    assert.equal(destinatarioDelAviso({ contadorId: null, principalDelCliente: 4, usuarioId: 4 }), null);
  });
});
