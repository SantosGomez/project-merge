import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { rutaResumen } from './resumen.mjs';

const HOY = new Date(2026, 11, 9, 10, 0, 0); // miércoles 2026-12-09

const baseCon = (filas) => ({
  consultas: [],
  query: async function (sql, params) {
    this.consultas.push({ sql, params });
    return [filas];
  },
});

const fila = (extra) => ({
  id: 1,
  folio: 'F-1',
  cliente: 'Cliente Uno',
  estado: 'EN_PROCESO',
  fechaRecepcion: '2026-12-02',
  fechaLimite: '2026-12-01',
  contadorId: 7,
  contador: 'Ana',
  ...extra,
});

describe('rutaResumen', () => {
  test('arma el resumen con las filas de la base y devuelve 200', async () => {
    const pool = baseCon([fila({ id: 1 }), fila({ id: 2, estado: 'ENTREGADO_CLIENTE' })]);
    const { status, body } = await rutaResumen(pool, { periodo: '2026-12' }, HOY);
    assert.equal(status, 200);
    assert.equal(body.periodo, '2026-12');
    assert.equal(body.cifras.recibidos, 2);
    assert.equal(body.cifras.vencidos, 1);
    assert.equal(body.cargaPorContador[0].contador, 'Ana');
  });

  test('consulta con parámetros (rango del mes y lo vivo de meses anteriores), sin pegar el periodo al SQL', async () => {
    const pool = baseCon([]);
    await rutaResumen(pool, { periodo: '2026-12' }, HOY);
    const { sql, params } = pool.consultas[0];
    assert.deepEqual(params, ['2026-12-01 00:00:00', '2027-01-01 00:00:00', '2026-12-01 00:00:00']);
    assert.ok(!sql.includes('2026'));
    assert.match(sql, /cliente_contador/);
  });

  test('la consulta trae tipo, vía y las primeras veces del historial, y la respuesta suma tiempos, top y volumen', async () => {
    const pool = baseCon([
      fila({ id: 1, tipo: 'Factura', via: 'CORREO', fechaRecepcionHora: '2026-12-02 09:00:00', enProceso: '2026-12-03 09:00:00' }),
    ]);
    const { body } = await rutaResumen(pool, { periodo: '2026-12' }, HOY);
    const { sql } = pool.consultas[0];
    assert.match(sql, /documento_historial/);
    assert.match(sql, /MIN\(h\.created_at\)/);
    assert.match(sql, /tipos_documento/);
    assert.equal(body.tiempos[0].promedioDias, 1);
    assert.equal(body.topClientes.masDocumentos[0].cliente, 'Cliente Uno');
    assert.equal(body.volumen.porTipo[0].tipo, 'Factura');
  });

  test('sin periodo usa el mes en curso', async () => {
    const { body } = await rutaResumen(baseCon([]), {}, HOY);
    assert.equal(body.periodo, '2026-12');
  });

  test('un periodo mal escrito da 400 con { error, mensaje }', async () => {
    for (const periodo of ['2026-13', '26-12', 'diciembre', '2026-12; DROP']) {
      const { status, body } = await rutaResumen(baseCon([]), { periodo }, HOY);
      assert.equal(status, 400, periodo);
      assert.equal(body.error, 'PERIODO_INVALIDO');
      assert.ok(body.mensaje.length > 10);
    }
  });

  test('si la base no responde da 503 con { error, mensaje }', async () => {
    const pool = {
      query: async () => {
        const e = new Error('connect ECONNREFUSED');
        e.code = 'ECONNREFUSED';
        throw e;
      },
    };
    const { status, body } = await rutaResumen(pool, {}, HOY);
    assert.equal(status, 503);
    assert.equal(body.error, 'SIN_CONEXION');
    assert.ok(body.mensaje);
  });
});
