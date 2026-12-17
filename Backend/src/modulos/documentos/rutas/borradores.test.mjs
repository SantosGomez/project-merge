import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  rutaListarBorradores,
  rutaGuardarBorrador,
  rutaEliminarBorrador,
} from "./borradores.mjs";

const fila = (extra = {}) => ({
  id: 5,
  clave: "c7",
  clienteId: 7,
  grupoId: null,
  datos: JSON.stringify({ asunto: "Entrega mensual" }),
  autor: "Ana Contadora",
  actualizadoEn: "2026-12-17 10:00:00",
  ...extra,
});

describe("rutaListarBorradores (GET /borradores)", () => {
  test("lista los borradores de todos, con quién los guardó y los datos ya convertidos", async () => {
    const pool = {
      query: async (sql, params) => {
        assert.match(sql, /FROM documento_borradores/);
        assert.doesNotMatch(sql, /WHERE usuario_id/);
        assert.deepEqual(params ?? [], []);
        return [[fila()]];
      },
    };
    const res = await rutaListarBorradores(pool);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.borradores, [
      {
        id: 5,
        clave: "c7",
        clienteId: 7,
        grupoId: null,
        datos: { asunto: "Entrega mensual" },
        autor: "Ana Contadora",
        actualizadoEn: "2026-12-17 10:00:00",
      },
    ]);
  });

  test("un borrador con datos dañados sale con datos vacíos, no rompe la lista", async () => {
    const pool = { query: async () => [[fila({ datos: "{no es json" })]] };
    const res = await rutaListarBorradores(pool);
    assert.deepEqual(res.body.borradores[0].datos, {});
  });
});

describe("rutaGuardarBorrador (PUT /borradores)", () => {
  const poolCon = ({ existe = true } = {}) => {
    const llamadas = [];
    return {
      llamadas,
      query: async (sql, params) => {
        llamadas.push({ sql, params });
        if (/FROM clientes|FROM grupos_clientes/.test(sql)) return [existe ? [{ id: 1 }] : []];
        if (/INSERT INTO documento_borradores/.test(sql)) return [{ affectedRows: 1 }];
        if (/FROM documento_borradores/.test(sql)) return [[fila()]];
        return [[]];
      },
    };
  };

  test("guarda (o reemplaza) el borrador del cliente sin firmas ni archivos", async () => {
    const pool = poolCon();
    const res = await rutaGuardarBorrador(pool, 13, {
      clienteId: 7,
      datos: { asunto: "Entrega mensual", firmaCliente: "data:image/png;base64,AAA" },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.borrador.clave, "c7");
    const insercion = pool.llamadas.find((l) => /INSERT INTO documento_borradores/.test(l.sql));
    assert.match(insercion.sql, /ON DUPLICATE KEY UPDATE[\s\S]*usuario_id = VALUES\(usuario_id\)/);
    const consulta = pool.llamadas.filter((l) => /FROM documento_borradores/.test(l.sql)).pop();
    assert.deepEqual(consulta.params, ["c7"]);
    assert.deepEqual(insercion.params, [13, "c7", 7, null, JSON.stringify({ asunto: "Entrega mensual" })]);
  });

  test("con grupo, la clave es la del grupo", async () => {
    const pool = poolCon();
    await rutaGuardarBorrador(pool, 13, { clienteId: 7, grupoId: 3, datos: {} });
    const insercion = pool.llamadas.find((l) => /INSERT INTO documento_borradores/.test(l.sql));
    assert.deepEqual(insercion.params.slice(1, 4), ["g3", null, 3]);
  });

  test("sin cliente ni grupo responde 400", async () => {
    const res = await rutaGuardarBorrador(poolCon(), 13, { datos: {} });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "VALIDACION");
  });

  test("un cliente que no existe responde 400 y no guarda", async () => {
    const pool = poolCon({ existe: false });
    const res = await rutaGuardarBorrador(pool, 13, { clienteId: 99, datos: {} });
    assert.equal(res.status, 400);
    assert.ok(!pool.llamadas.some((l) => /INSERT/.test(l.sql)));
  });
});

describe("rutaEliminarBorrador (DELETE /borradores/:id)", () => {
  test("borra el borrador sin importar quién lo guardó (son compartidos)", async () => {
    let params;
    const pool = {
      query: async (sql, p) => {
        assert.match(sql, /DELETE FROM documento_borradores WHERE id = \?$/);
        params = p;
        return [{ affectedRows: 1 }];
      },
    };
    const res = await rutaEliminarBorrador(pool, 5);
    assert.equal(res.status, 204);
    assert.deepEqual(params, [5]);
  });

  test("si no existe responde 404", async () => {
    const pool = { query: async () => [{ affectedRows: 0 }] };
    const res = await rutaEliminarBorrador(pool, 5);
    assert.equal(res.status, 404);
  });
});
