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
