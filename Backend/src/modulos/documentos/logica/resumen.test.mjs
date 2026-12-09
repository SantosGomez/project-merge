import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { armarResumen, diasHabilesDesde } from './resumen.mjs';

// «Hoy» fijo: miércoles 2026-12-09.
const HOY = '2026-12-09';

const doc = (extra) => ({
  id: 1,
  folio: 'F-1',
  cliente: 'Cliente Uno',
  estado: 'EN_PROCESO',
  fechaRecepcion: '2026-12-02',
  fechaLimite: '2026-12-20',
  contadorId: 7,
  contador: 'Ana',
  ...extra,
});

describe('diasHabilesDesde', () => {
  test('cuenta de lunes a miércoles como 2 días hábiles', () => {
    assert.equal(diasHabilesDesde('2026-12-07', '2026-12-09'), 2);
  });
  test('no cuenta sábado ni domingo', () => {
    // viernes 4 -> lunes 7: solo cuenta el lunes
    assert.equal(diasHabilesDesde('2026-12-04', '2026-12-07'), 1);
  });
  test('el mismo día son 0', () => {
    assert.equal(diasHabilesDesde(HOY, HOY), 0);
  });
});

describe('armarResumen: cifras clave', () => {
  const docs = [
    doc({ id: 1, estado: 'RECEPCIONADO', fechaRecepcion: '2026-12-08', contadorId: null, contador: null }),
    doc({ id: 2, estado: 'EN_PROCESO', fechaLimite: '2026-12-01' }), // vencido
    doc({ id: 3, estado: 'PENDIENTE_CLIENTE', fechaLimite: '2026-12-10' }), // por vencer
    doc({ id: 4, estado: 'COMPLETADO', fechaLimite: '2026-12-05' }), // vencido: aún sin entregar al cliente
    doc({ id: 5, estado: 'COMPLETADO', fechaLimite: '2026-12-30' }),
    doc({ id: 6, estado: 'ENTREGADO_CLIENTE', fechaLimite: '2026-12-01' }), // cerrado: no vence
    doc({ id: 7, estado: 'CANCELADO', fechaLimite: '2026-12-01' }),
    doc({ id: 8, estado: 'EN_PROCESO', fechaRecepcion: '2026-11-20', fechaLimite: '2026-12-09' }), // de mes anterior, vence hoy
  ];
  const { cifras } = armarResumen(docs, { hoy: HOY, periodo: '2026-12' });

  test('recibidos del mes solo cuenta lo recibido en el periodo', () => {
    assert.equal(cifras.recibidos, 7);
  });
  test('en trámite: recepcionado, en proceso y pendiente del cliente', () => {
    assert.equal(cifras.enTramite, 4);
  });
  test('completados y entregados al cliente van en cifras separadas', () => {
    assert.equal(cifras.completados, 2);
    assert.equal(cifras.entregados, 1);
  });
  test('vencidos: en trámite o completado sin entregar, con la fecha límite ya pasada', () => {
    assert.equal(cifras.vencidos, 2);
  });
  test('por vencer: en trámite y vence hoy o en los próximos 2 días', () => {
    assert.equal(cifras.porVencer, 2);
  });
});

describe('armarResumen: carga por contador', () => {
  test('agrupa en trámite y vencidos por contador, y manda lo sin contador a «Sin contador»', () => {
    const docs = [
      doc({ id: 1, contadorId: 7, contador: 'Ana', fechaLimite: '2026-12-01' }),
      doc({ id: 2, contadorId: 7, contador: 'Ana', fechaLimite: '2026-12-30' }),
      doc({ id: 3, contadorId: 8, contador: 'Beto', fechaLimite: '2026-12-30' }),
      doc({ id: 4, contadorId: null, contador: null, estado: 'RECEPCIONADO', fechaRecepcion: '2026-12-08' }),
      doc({ id: 5, contadorId: 8, contador: 'Beto', estado: 'COMPLETADO', fechaLimite: '2026-12-01' }),
    ];
    const { cargaPorContador } = armarResumen(docs, { hoy: HOY, periodo: '2026-12' });
    assert.deepEqual(cargaPorContador, [
      { contadorId: 7, contador: 'Ana', enTramite: 2, vencidos: 1 },
      { contadorId: 8, contador: 'Beto', enTramite: 1, vencidos: 1 },
      { contadorId: null, contador: 'Sin contador', enTramite: 1, vencidos: 0 },
    ]);
  });
});

describe('armarResumen: requieren atención', () => {
  const docs = [
    doc({ id: 1, folio: 'A', estado: 'EN_PROCESO', fechaLimite: '2026-12-04' }), // vencido 5 días
    doc({ id: 2, folio: 'B', estado: 'RECEPCIONADO', fechaRecepcion: '2026-12-02', fechaLimite: '2026-12-30' }), // 5 hábiles
    doc({ id: 3, folio: 'C', estado: 'RECEPCIONADO', fechaRecepcion: '2026-12-04', fechaLimite: '2026-12-30' }), // 3 hábiles: aún no
    doc({ id: 4, folio: 'D', estado: 'COMPLETADO', fechaLimite: '2026-12-30' }), // sin entregar al cliente
    doc({ id: 5, folio: 'E', estado: 'ENTREGADO_CLIENTE', fechaLimite: '2026-12-01' }),
    doc({ id: 6, folio: 'F', estado: 'RECEPCIONADO', fechaRecepcion: '2026-12-01', fechaLimite: '2026-12-03' }), // vencido gana al atorado
  ];
  const { requierenAtencion } = armarResumen(docs, { hoy: HOY, periodo: '2026-12' });

  test('lista vencidos, atorados y completados sin entregar, con su motivo', () => {
    assert.deepEqual(
      requierenAtencion.map((d) => [d.folio, d.motivo]),
      [
        ['F', 'VENCIDO'],
        ['A', 'VENCIDO'],
        ['B', 'ATORADO'],
        ['D', 'SIN_ENTREGAR_CLIENTE'],
      ],
    );
  });
  test('trae los días: de atraso en vencidos y hábiles en Recepcionado en atorados', () => {
    assert.equal(requierenAtencion.find((d) => d.folio === 'F').dias, 6);
    assert.equal(requierenAtencion.find((d) => d.folio === 'B').dias, 5);
  });
  test('sin documentos, todo en cero y listas vacías', () => {
    const vacio = armarResumen([], { hoy: HOY, periodo: '2026-12' });
    assert.deepEqual(vacio.cifras, { recibidos: 0, enTramite: 0, completados: 0, entregados: 0, vencidos: 0, porVencer: 0 });
    assert.deepEqual(vacio.cargaPorContador, []);
    assert.deepEqual(vacio.requierenAtencion, []);
  });
});

describe('armarResumen: tiempos de atención', () => {
  const con = (id, extra) =>
    doc({ id, fechaRecepcionHora: '2026-12-01 09:00:00', tipo: 'Factura', via: 'PRESENCIAL', ...extra });

  test('promedia los días de cada etapa con un decimal, solo con los documentos que la completaron', () => {
    const docs = [
      con(1, { enProceso: '2026-12-03 09:00:00', completado: '2026-12-05 09:00:00', entregado: '2026-12-06 21:00:00' }),
      con(2, { enProceso: '2026-12-02 09:00:00', completado: null, entregado: null, contadorId: 8, contador: 'Beto' }),
    ];
    const { tiempos } = armarResumen(docs, { hoy: HOY, periodo: '2026-12' });
    const [recepcion, trabajo, entrega] = tiempos;
    assert.equal(recepcion.clave, 'RECEPCION_A_CONTADOR');
    assert.deepEqual([recepcion.promedioDias, recepcion.documentos], [1.5, 2]);
    assert.deepEqual([trabajo.promedioDias, trabajo.documentos], [2, 1]);
    assert.deepEqual([entrega.promedioDias, entrega.documentos], [1.5, 1]);
  });

  test('una etapa sin datos queda en null (nunca 0 ni NaN) y sin desglose', () => {
    const { tiempos } = armarResumen([con(1, {})], { hoy: HOY, periodo: '2026-12' });
    for (const etapa of tiempos) {
      assert.equal(etapa.promedioDias, null);
      assert.equal(etapa.documentos, 0);
      assert.deepEqual(etapa.porContador, []);
    }
  });

  test('desglosa por contador y no cuenta lo recibido en otros meses', () => {
    const docs = [
      con(1, { enProceso: '2026-12-02 09:00:00' }),
      con(2, { enProceso: '2026-12-04 09:00:00', contadorId: 8, contador: 'Beto' }),
      con(3, { enProceso: '2026-12-04 09:00:00', contadorId: 8, contador: 'Beto' }),
      con(4, { enProceso: '2026-12-09 09:00:00', fechaRecepcion: '2026-11-01', fechaRecepcionHora: '2026-11-01 09:00:00' }),
    ];
    const [recepcion] = armarResumen(docs, { hoy: HOY, periodo: '2026-12' }).tiempos;
    assert.deepEqual(recepcion.porContador, [
      { contadorId: 7, contador: 'Ana', promedioDias: 1, documentos: 1 },
      { contadorId: 8, contador: 'Beto', promedioDias: 3, documentos: 2 },
    ]);
    assert.equal(recepcion.promedioDias, 2.3);
  });

  test('un historial anterior a la recepción cuenta 0 días, no negativo', () => {
    const [r] = armarResumen([con(1, { enProceso: '2026-11-30 09:00:00' })], { hoy: HOY, periodo: '2026-12' }).tiempos;
    assert.equal(r.promedioDias, 0);
  });
});

describe('armarResumen: clientes con más movimiento', () => {
  const de = (id, cliente, extra) => doc({ id, cliente, clienteId: cliente.length * 100 + id, ...extra });
  const docs = [
    doc({ id: 1, cliente: 'Zeta', clienteId: 1 }),
    doc({ id: 2, cliente: 'Zeta', clienteId: 1, fechaLimite: '2026-12-01' }), // vencido
    doc({ id: 3, cliente: 'Alfa', clienteId: 2 }),
    doc({ id: 4, cliente: 'Alfa', clienteId: 2, fechaLimite: '2026-12-01' }), // vencido
    doc({ id: 5, cliente: 'Beta', clienteId: 3 }),
    doc({ id: 6, cliente: 'Viejo', clienteId: 4, fechaRecepcion: '2026-11-01', fechaLimite: '2026-12-01' }), // de otro mes
  ];
  const { topClientes } = armarResumen(docs, { hoy: HOY, periodo: '2026-12' });

  test('ordena por documentos del mes y, con empate, por nombre', () => {
    assert.deepEqual(
      topClientes.masDocumentos.map((c) => [c.cliente, c.documentos]),
      [['Alfa', 2], ['Zeta', 2], ['Beta', 1]],
    );
  });
  test('los vencidos incluyen a quien tiene al menos uno, también de meses anteriores, igual que la cifra «Vencidos»', () => {
    const { cifras } = armarResumen(docs, { hoy: HOY, periodo: '2026-12' });
    assert.deepEqual(
      topClientes.masVencidos.map((c) => [c.cliente, c.vencidos]),
      [['Alfa', 1], ['Viejo', 1], ['Zeta', 1]],
    );
    assert.equal(
      topClientes.masVencidos.reduce((suma, c) => suma + c.vencidos, 0),
      cifras.vencidos,
    );
  });
  test('un cliente con vencidos de otro mes no suma documentos del mes', () => {
    assert.ok(!topClientes.masDocumentos.some((c) => c.cliente === 'Viejo'));
  });
  test('cada fila trae su clienteId y dos clientes con el mismo nombre no se mezclan', () => {
    const iguales = [
      doc({ id: 1, cliente: 'Mismo Nombre', clienteId: 10 }),
      doc({ id: 2, cliente: 'Mismo Nombre', clienteId: 11 }),
    ];
    const { masDocumentos } = armarResumen(iguales, { hoy: HOY, periodo: '2026-12' }).topClientes;
    assert.deepEqual(masDocumentos.map((c) => [c.clienteId, c.documentos]), [[10, 1], [11, 1]]);
  });
  test('corta en 5', () => {
    const muchos = Array.from({ length: 8 }, (_, i) => de(i + 1, `C${i}`, {}));
    assert.equal(armarResumen(muchos, { hoy: HOY, periodo: '2026-12' }).topClientes.masDocumentos.length, 5);
  });
  test('sin documentos, listas vacías', () => {
    const v = armarResumen([], { hoy: HOY, periodo: '2026-12' });
    assert.deepEqual(v.topClientes, { masDocumentos: [], masVencidos: [] });
  });
});

describe('armarResumen: volumen', () => {
  test('por tipo descendente y por vía con PRESENCIAL, CORREO y DIGITAL siempre presentes', () => {
    const docs = [
      doc({ id: 1, tipo: 'Nómina', via: 'CORREO' }),
      doc({ id: 2, tipo: 'Factura', via: 'CORREO' }),
      doc({ id: 3, tipo: 'Factura', via: 'CORREO' }),
      doc({ id: 4, tipo: 'Factura', via: 'PRESENCIAL', fechaRecepcion: '2026-11-01' }), // otro mes
    ];
    const { volumen } = armarResumen(docs, { hoy: HOY, periodo: '2026-12' });
    assert.deepEqual(volumen.porTipo, [
      { tipo: 'Factura', documentos: 2 },
      { tipo: 'Nómina', documentos: 1 },
    ]);
    assert.deepEqual(volumen.porVia, [
      { via: 'PRESENCIAL', documentos: 0 },
      { via: 'CORREO', documentos: 3 },
      { via: 'DIGITAL', documentos: 0 },
    ]);
  });
  test('una vía distinta (OTRO) se agrega solo si tiene documentos', () => {
    const { volumen } = armarResumen([doc({ id: 1, tipo: 'X', via: 'OTRO' })], { hoy: HOY, periodo: '2026-12' });
    assert.deepEqual(volumen.porVia.map((v) => v.via), ['PRESENCIAL', 'CORREO', 'DIGITAL', 'OTRO']);
  });
});
