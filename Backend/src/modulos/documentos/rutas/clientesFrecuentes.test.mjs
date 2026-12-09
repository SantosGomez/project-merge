import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { rutaClientesFrecuentes } from "./clientesFrecuentes.mjs";

describe("rutaClientesFrecuentes (GET /clientes/frecuentes)", () => {
  test("devuelve los clientes que ya tienen recepciones, con la forma que consume la vista", async () => {
    const filas = [
      { id: 7, clave: "0031", razonSocial: "Comercial Uno SA de CV", rfc: null },
      { id: 3, clave: "0001", razonSocial: "Acme Logística SA de CV", rfc: "ACM010101AB1" },
    ];
    const pool = {
      query: async (sql) => (sql.includes("FROM clientes c") ? [filas] : [[]]),
    };

    const res = await rutaClientesFrecuentes(pool);

    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.clientes,
      filas.map((c) => ({ ...c, ultima: null })),
    );
  });

  test("cada cliente trae su última recepción (tipos sin repetir, el principal primero)", async () => {
    const filas = [{ id: 7, clave: "0031", razonSocial: "Comercial Uno SA de CV", rfc: null }];
    const pool = {
      query: async (sql, params) => {
        if (sql.includes("FROM clientes c")) return [filas];
        if (sql.includes("MAX(id)")) {
          assert.deepEqual(params, [7]);
          return [[{
            clienteId: 7, id: 40, asunto: "Entrega mensual", empresa: "Grupo Delgrow",
            departamento: "Contabilidad", prioridad: "ALTA", contadorId: 13,
            viaEntrega: "PRESENCIAL", notificarCorreo: 1, numCarpetas: 2,
            tipoPrincipal: "Estados de cuenta",
          }]];
        }
        if (sql.includes("FROM documento_tipos")) {
          return [[
            { documentoId: 40, nombre: "Facturas" },
            { documentoId: 40, nombre: "Estados de cuenta" },
          ]];
        }
        return [[]];
      },
    };

    const res = await rutaClientesFrecuentes(pool);

    assert.deepEqual(res.body.clientes[0].ultima, {
      asunto: "Entrega mensual",
      empresa: "Grupo Delgrow",
      departamento: "Contabilidad",
      tiposDocumento: ["Estados de cuenta", "Facturas"],
      prioridad: "ALTA",
      contadorId: 13,
      viaEntrega: "PRESENCIAL",
      notificarCorreo: true,
      numCarpetas: 2,
    });
  });

  test("solo cuenta clientes ACTIVO con al menos un documento registrado", async () => {
    let sqlEjecutada = "";
    const pool = {
      query: async (sql) => {
        sqlEjecutada = sql;
        return [[]];
      },
    };

    await rutaClientesFrecuentes(pool);

    assert.match(sqlEjecutada, /c\.activo = 1/);
    assert.match(sqlEjecutada, /EXISTS\s*\(/i);
    assert.match(sqlEjecutada, /FROM documentos/i);
  });

  test("sin clientes frecuentes devuelve la lista vacía, no un error", async () => {
    const pool = {
      query: async () => [[]],
    };

    const res = await rutaClientesFrecuentes(pool);

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.clientes, []);
  });

  test("si la base no responde devuelve 503 con el motivo, no un 500", async () => {
    const pool = {
      query: async () => {
        const error = new Error("sin base");
        error.code = "ECONNREFUSED";
        throw error;
      },
    };

    const res = await rutaClientesFrecuentes(pool);

    assert.equal(res.status, 503);
    assert.equal(res.body.error, "SIN_CONEXION");
  });
});
