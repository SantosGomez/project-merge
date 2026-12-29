import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { rutaClientes, rutaConsultarCliente } from './clientes.mjs';

const FILA_CLIENTE = {
  id: 5,
  clave: 'A12',
  rfc: 'ACM010101AB1',
  nombre: 'Acme S.A.',
  email: 'contacto@ejemplo.com',
  telefono: '5512345678',
  responsable: 'Ana Prueba',
  tipo_persona: 'moral',
  anual_mes: 3,
  anual_dia: 31,
  activo: 1,
  creado_en: new Date(2026, 0, 5, 9, 30, 15),
  usuario_id: 7,
  contador: 'CP Ana'
};

describe('rutaConsultarCliente', () => {
  const poolExpediente = ({ cliente = FILA_CLIENTE, total = 0, recepciones = [], contactos = [] } = {}) => {
    const llamadas = [];
    return {
      llamadas,
      query: async (sql, params = []) => {
        llamadas.push({ sql, params });
        if (sql.includes('FROM clientes')) return [cliente ? [cliente] : []];
        if (sql.includes('FROM cliente_contactos')) return [contactos];
        if (sql.includes('COUNT(*)')) return [[{ total }]];
        if (sql.includes('FROM documentos')) return [recepciones];
        return [[]];
      }
    };
  };

  test('id no entero o menor que 1 da 400', async () => {
    const pool = poolExpediente();
    for (const malo of [NaN, 0, -3, 1.5]) {
      const r = await rutaConsultarCliente(pool, malo);
      assert.strictEqual(r.status, 400);
      assert.strictEqual(r.body.error, 'DATOS_INVALIDOS');
    }
  });

  test('cliente inexistente da 404', async () => {
    const r = await rutaConsultarCliente(poolExpediente({ cliente: null }), 99);
    assert.strictEqual(r.status, 404);
    assert.strictEqual(r.body.error, 'CLIENTE_NO_ENCONTRADO');
    assert.ok(r.body.mensaje);
  });

  test('devuelve datos del cliente, recepciones y total, con fechas en texto local', async () => {
    const recepciones = [
      { id: 2, folio: 'F-2', tipo: 'Factura', periodo: '2026-10', fechaRecepcion: new Date(2026, 9, 8, 10, 0, 0), estado: 'EN_PROCESO' },
      { id: 1, folio: 'F-1', tipo: 'Nómina', periodo: '2026-09', fechaRecepcion: new Date(2026, 8, 2, 8, 5, 0), estado: 'RECEPCIONADO' }
    ];
    const contactos = [{ tipo: 'correo', valor: 'pagos@ejemplo.com', nombre: 'Pagos' }];
    const pool = poolExpediente({ total: 25, recepciones, contactos });
    const r = await rutaConsultarCliente(pool, 5);

    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.body.cliente, {
      id: 5,
      clave: 'A12',
      rfc: 'ACM010101AB1',
      razonSocial: 'Acme S.A.',
      email: 'contacto@ejemplo.com',
      telefono: '5512345678',
      responsable: 'Ana Prueba',
      tipoPersona: 'moral',
      entregaAnual: '03-31',
      contactos,
      contadorId: 7,
      contador: 'CP Ana',
      contadores: [],
      activo: true,
      estado: 'ACTIVO',
      creadoEn: '2026-01-05 09:30:15'
    });
    assert.strictEqual(r.body.totalRecepciones, 25);
    assert.strictEqual(r.body.recepciones.length, 2);
    assert.deepStrictEqual(r.body.recepciones[0], {
      id: 2,
      folio: 'F-2',
      tipo: 'Factura',
      periodo: '2026-10',
      fechaRecepcion: '2026-10-08 10:00:00',
      estado: 'EN_PROCESO'
    });
  });

  test('pide las recepciones más recientes primero y como máximo 20', async () => {
    const pool = poolExpediente();
    await rutaConsultarCliente(pool, 5);
    const consulta = pool.llamadas.find((l) => l.sql.includes('FROM documentos') && !l.sql.includes('COUNT(*)'));
    assert.match(consulta.sql, /ORDER BY d\.fecha_recepcion DESC, d\.id DESC/);
    assert.match(consulta.sql, /LIMIT 20/);
    assert.deepStrictEqual(consulta.params, [5]);
  });

  test('fechas NULL se devuelven como null, no como 1969-12-31', async () => {
    const pool = poolExpediente({
      cliente: { ...FILA_CLIENTE, creado_en: null },
      total: 1,
      recepciones: [{ id: 1, folio: 'F-1', tipo: 'Nómina', periodo: '2026-09', fechaRecepcion: null, estado: 'RECEPCIONADO' }]
    });
    const r = await rutaConsultarCliente(pool, 5);
    assert.strictEqual(r.body.cliente.creadoEn, null);
    assert.strictEqual(r.body.recepciones[0].fechaRecepcion, null);
  });

  test('cliente sin datos opcionales y dado de baja', async () => {
    const pool = poolExpediente({
      cliente: { ...FILA_CLIENTE, clave: null, rfc: null, email: null, telefono: null, usuario_id: null, contador: null, activo: 0 }
    });
    const r = await rutaConsultarCliente(pool, 5);
    assert.strictEqual(r.body.cliente.activo, false);
    assert.strictEqual(r.body.cliente.estado, 'INACTIVO');
    assert.strictEqual(r.body.cliente.contadorId, null);
    assert.strictEqual(r.body.cliente.contador, null);
    assert.strictEqual(r.body.cliente.rfc, null);
    assert.deepStrictEqual(r.body.recepciones, []);
    assert.strictEqual(r.body.totalRecepciones, 0);
  });
});

describe('contadores en la ficha y el listado (rebanada 55b)', () => {
  const contadores = [
    { clienteId: 5, id: 7, nombre: 'CP Ana' },
    { clienteId: 5, id: 9, nombre: 'CP Luis' }
  ];
  const poolConContadores = {
    query: async (sql) => {
      if (sql.includes('FROM cliente_contador cc')) return [contadores];
      if (sql.includes('FROM clientes')) return [[{ ...FILA_CLIENTE, razonSocial: 'Acme S.A.', estado: 'ACTIVO', contador: 'CP Ana' }]];
      return [[]];
    }
  };

  test('la ficha trae a todos los contadores y conserva el principal en contadorId y contador', async () => {
    const r = await rutaConsultarCliente(poolConContadores, 5);
    assert.strictEqual(r.body.cliente.contadorId, 7);
    assert.strictEqual(r.body.cliente.contador, 'CP Ana');
    assert.deepStrictEqual(r.body.cliente.contadores, [
      { id: 7, nombre: 'CP Ana' },
      { id: 9, nombre: 'CP Luis' }
    ]);
  });

  test('el listado trae contadores por cliente, vacío si no tiene', async () => {
    const pool = {
      query: async (sql) => {
        if (sql.includes('FROM cliente_contador cc')) return [contadores];
        if (sql.includes('FROM clientes')) {
          return [[
            { id: 5, rfc: 'A', razonSocial: 'Con dos', estado: 'ACTIVO', contador: 'CP Ana' },
            { id: 6, rfc: 'B', razonSocial: 'Sin contador', estado: 'ACTIVO', contador: null }
          ]];
        }
        return [[]];
      }
    };
    const r = await rutaClientes(pool, {});
    assert.deepStrictEqual(r.body.clientes[0].contadores.map((c) => c.id), [7, 9]);
    assert.deepStrictEqual(r.body.clientes[1].contadores, []);
  });
});

describe('rutaClientes (T30, RF-7, RF-8)', () => {
  const poolMock = (clientes = [], docs = []) => ({
    query: async (sql, params = []) => {
      if (sql.includes('FROM clientes')) {
        // Filtrar según si incluye estado = 'ACTIVO'
        if (sql.includes("WHERE c.activo = 1")) {
          return [clientes.filter((c) => c.estado === 'ACTIVO')];
        }
        return [clientes];
      }
      if (sql.includes('FROM documentos')) {
        const periodo = params[0];
        return [docs.filter((d) => d.periodo === periodo)];
      }
      return [[]];
    }
  });

  test('devuelve solo clientes activos por omisión', async () => {
    const clientes = [
      { id: 1, rfc: 'ACT1', razonSocial: 'Cliente Activo', estado: 'ACTIVO', contador: 'CP Ana' },
      { id: 2, rfc: 'INA1', razonSocial: 'Cliente Inactivo', estado: 'INACTIVO', contador: null },
      { id: 3, rfc: 'SUS1', razonSocial: 'Cliente Suspendido', estado: 'SUSPENDIDO', contador: null }
    ];
    const pool = poolMock(clientes, []);

    const res = await rutaClientes(pool, { periodo: '2026-10' });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.clientes.length, 1);
    assert.strictEqual(res.body.clientes[0].rfc, 'ACT1');
    assert.strictEqual(res.body.clientes[0].esBaja, false);
  });

  test('incluye clientes dados de baja cuando incluirBaja es true y los marca', async () => {
    const clientes = [
      { id: 1, rfc: 'ACT1', razonSocial: 'Cliente Activo', estado: 'ACTIVO', contador: 'CP Ana' },
      { id: 2, rfc: 'INA1', razonSocial: 'Cliente Inactivo', estado: 'INACTIVO', contador: null },
    ];
    const pool = poolMock(clientes, []);

    const res = await rutaClientes(pool, { periodo: '2026-10', incluirBaja: 'true' });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.clientes.length, 2);

    const inactivo = res.body.clientes.find((c) => c.rfc === 'INA1');
    assert.strictEqual(inactivo.estado, 'INACTIVO');
    assert.strictEqual(inactivo.esBaja, true);
  });

  test('filtra por periodo y calcula el semáforo con documentos del periodo consultado', async () => {
    const clientes = [
      { id: 1, rfc: 'ACT1', razonSocial: 'Cliente Activo', estado: 'ACTIVO', contador: null }
    ];
    const docs = [
      // En 2026-09 tiene completado (verde)
      { clienteId: 1, estado: 'COMPLETADO', fechaLimite: null, periodo: '2026-09' },
      // En 2026-10 tiene cancelado (rojo)
      { clienteId: 1, estado: 'CANCELADO', fechaLimite: null, periodo: '2026-10' }
    ];
    const pool = poolMock(clientes, docs);

    const resSep = await rutaClientes(pool, { periodo: '2026-09' });
    assert.strictEqual(resSep.body.clientes[0].semaforo, 'VERDE');

    const resOct = await rutaClientes(pool, { periodo: '2026-10' });
    assert.strictEqual(resOct.body.clientes[0].semaforo, 'ROJO');
  });

  test('sin documentos en el periodo da semáforo NEUTRO', async () => {
    const clientes = [
      { id: 1, rfc: 'ACT1', razonSocial: 'Cliente Sin Docs', estado: 'ACTIVO', contador: null }
    ];
    const pool = poolMock(clientes, []);

    const res = await rutaClientes(pool, { periodo: '2026-10' });
    assert.strictEqual(res.body.clientes[0].semaforo, 'NEUTRO');
    assert.strictEqual(res.body.clientes[0].totalDocumentos, 0);
  });

  test('búsqueda ignora mayúsculas y acentos (Pérez encuentra perez)', async () => {
    const clientes = [
      { id: 1, rfc: 'PER1', razonSocial: 'Consultores Pérez S.A.', estado: 'ACTIVO', contador: null },
      { id: 2, rfc: 'OTR1', razonSocial: 'Otro Cliente', estado: 'ACTIVO', contador: null }
    ];
    const pool = poolMock(clientes, []);

    const res = await rutaClientes(pool, { periodo: '2026-10', busqueda: 'perez' });
    assert.strictEqual(res.body.clientes.length, 1);
    assert.strictEqual(res.body.clientes[0].id, 1);
  });

  test('búsqueda por RFC ignora guiones y espacios', async () => {
    const clientes = [
      { id: 1, rfc: 'CNO120415AB3', razonSocial: 'Comercializadora', estado: 'ACTIVO', contador: null },
      { id: 2, rfc: 'OTR180920K99', razonSocial: 'Otro', estado: 'ACTIVO', contador: null }
    ];
    const pool = poolMock(clientes, []);

    const res = await rutaClientes(pool, { periodo: '2026-10', busqueda: 'cno-120415-ab3' });
    assert.strictEqual(res.body.clientes.length, 1);
    assert.strictEqual(res.body.clientes[0].id, 1);
  });

  test('la consulta pide la clave y la respuesta la devuelve', async () => {
    let sqlClientes = '';
    const pool = {
      query: async (sql) => {
        if (sql.includes('FROM clientes')) {
          sqlClientes = sql;
          return [[{ id: 1, clave: '0001', rfc: null, razonSocial: 'Acme', estado: 'ACTIVO', contador: null }]];
        }
        return [[]];
      }
    };

    const res = await rutaClientes(pool, { periodo: '2026-10' });
    assert.match(sqlClientes, /c\.clave/);
    assert.strictEqual(res.body.clientes[0].clave, '0001');
  });

  test('búsqueda por clave, y un cliente sin RFC no rompe la búsqueda', async () => {
    const clientes = [
      { id: 1, clave: '0031', rfc: null, razonSocial: 'Comedores', estado: 'ACTIVO', contador: null },
      { id: 2, clave: '0032', rfc: null, razonSocial: 'Kronox', estado: 'ACTIVO', contador: null }
    ];
    const pool = poolMock(clientes, []);

    const res = await rutaClientes(pool, { periodo: '2026-10', busqueda: '0031' });
    assert.strictEqual(res.body.clientes.length, 1);
    assert.strictEqual(res.body.clientes[0].id, 1);
  });
});
