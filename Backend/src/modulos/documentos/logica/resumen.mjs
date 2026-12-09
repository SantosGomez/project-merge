// Resumen del administrador (rebanadas 97 y 99): cifras, carga por contador, «requieren atención», tiempos,
// clientes con más movimiento y volumen.
//
// Función pura: recibe las filas ya leídas y el día de hoy (nunca llama a `new Date()` sin argumentos).
// Todas las fechas llegan como día `AAAA-MM-DD`.

import { esDiaHabil } from './fechas.mjs';

const EN_TRAMITE = ['RECEPCIONADO', 'EN_PROCESO', 'PENDIENTE_CLIENTE'];
/** Un completado que aún no se entrega al cliente también vence. */
const PUEDEN_VENCER = [...EN_TRAMITE, 'COMPLETADO'];
/** Días hábiles en «Recepcionado» a partir de los cuales un documento se considera atorado. */
const DIAS_ATORADO = 3;
/** Un documento «por vencer» vence hoy o dentro de este número de días. */
const DIAS_POR_VENCER = 2;
const LIMITE_ATENCION = 50;
const UN_DIA = 24 * 60 * 60 * 1000;
const LIMITE_TOP = 5;
const VIAS_FIJAS = ['PRESENCIAL', 'CORREO', 'DIGITAL'];
/** Etapas de los tiempos: de dónde a dónde se mide cada una (campos de la fila). */
const ETAPAS = [
  { clave: 'RECEPCION_A_CONTADOR', desde: 'fechaRecepcionHora', hasta: 'enProceso' },
  { clave: 'CONTADOR_A_COMPLETADO', desde: 'enProceso', hasta: 'completado' },
  { clave: 'COMPLETADO_A_CLIENTE', desde: 'completado', hasta: 'entregado' },
];

const numeroDeDia = (dia) => {
  const [anio, mes, d] = dia.slice(0, 10).split('-').map(Number);
  return Date.UTC(anio, mes - 1, d) / UN_DIA;
};

/**
 * Días hábiles (lunes a viernes) después de `desde` hasta `hasta`, ambos incluidos al final: el día de
 * `desde` no cuenta.
 */
export const diasHabilesDesde = (desde, hasta) => {
  let cuenta = 0;
  for (let n = numeroDeDia(desde) + 1; n <= numeroDeDia(hasta); n += 1) {
    if (esDiaHabil(new Date(n * UN_DIA).toISOString().slice(0, 10))) cuenta += 1;
  }
  return cuenta;
};

/** Milisegundos de `AAAA-MM-DD HH:mm:ss` en hora local (sin pasar por `new Date(texto)`). */
const instante = (texto) => {
  const [a, m, d, h, mi, se] = texto.split(/[- :T]/).map(Number);
  return Date.UTC(a, m - 1, d, h, mi, se || 0);
};

const redondear = (n) => Math.round(n * 10) / 10;

const ordenarPorNombre = (a, b) => a.localeCompare(b, 'es');

/** Promedio de días de cada etapa (general y por contador) con los documentos que ya la completaron. */
function armarTiempos(delMes) {
  return ETAPAS.map(({ clave, desde, hasta }) => {
    const total = { suma: 0, n: 0 };
    const porContador = new Map();
    for (const d of delMes) {
      if (!d[desde] || !d[hasta]) continue;
      const dias = Math.max(0, (instante(d[hasta]) - instante(d[desde])) / UN_DIA);
      const clave2 = d.contadorId ?? null;
      const fila = porContador.get(clave2) ?? { contadorId: clave2, contador: d.contador ?? 'Sin contador', suma: 0, n: 0 };
      fila.suma += dias;
      fila.n += 1;
      porContador.set(clave2, fila);
      total.suma += dias;
      total.n += 1;
    }
    return {
      clave,
      promedioDias: total.n ? redondear(total.suma / total.n) : null,
      documentos: total.n,
      porContador: [...porContador.values()]
        .sort((a, b) => (a.contadorId === null) - (b.contadorId === null) || ordenarPorNombre(a.contador, b.contador))
        .map(({ contadorId, contador, suma, n }) => ({ contadorId, contador, promedioDias: redondear(suma / n), documentos: n })),
    };
  });
}

/**
 * Hasta 5 clientes por documentos recibidos en el mes y hasta 5 por vencidos; con empate, por nombre.
 * Los vencidos cuentan igual que la cifra «Vencidos»: incluyen lo vivo de meses anteriores.
 */
function armarTopClientes(documentos, vencidoPorId, periodo) {
  const clientes = new Map();
  for (const d of documentos) {
    const clave = d.clienteId ?? d.cliente;
    const fila = clientes.get(clave) ?? { clienteId: d.clienteId ?? null, cliente: d.cliente, documentos: 0, vencidos: 0 };
    if (d.fechaRecepcion.slice(0, 7) === periodo) fila.documentos += 1;
    if (vencidoPorId.has(d.id)) fila.vencidos += 1;
    clientes.set(clave, fila);
  }
  const top = (campo) =>
    [...clientes.values()]
      .filter((c) => c[campo] > 0)
      .sort((a, b) => b[campo] - a[campo] || ordenarPorNombre(a.cliente, b.cliente))
      .slice(0, LIMITE_TOP);
  return { masDocumentos: top('documentos'), masVencidos: top('vencidos') };
}

function armarVolumen(delMes) {
  const tipos = new Map();
  const vias = new Map(VIAS_FIJAS.map((via) => [via, 0]));
  for (const d of delMes) {
    const tipo = d.tipo ?? 'Sin tipo';
    tipos.set(tipo, (tipos.get(tipo) ?? 0) + 1);
    if (d.via) vias.set(d.via, (vias.get(d.via) ?? 0) + 1);
  }
  return {
    porTipo: [...tipos].map(([tipo, documentos]) => ({ tipo, documentos })).sort((a, b) => b.documentos - a.documentos || ordenarPorNombre(a.tipo, b.tipo)),
    porVia: [...vias].map(([via, documentos]) => ({ via, documentos })),
  };
}

/**
 * @param {Array<{id:number, folio:string, cliente:string, estado:string, fechaRecepcion:string,
 *   fechaLimite:string|null, contadorId:number|null, contador:string|null}>} documentos
 *   Lo recibido en el mes más lo que sigue vivo de meses anteriores.
 * @param {{hoy: string, periodo: string}} contexto `hoy` como `AAAA-MM-DD`; `periodo` como `AAAA-MM`.
 */
export function armarResumen(documentos, { hoy, periodo }) {
  const cifras = { recibidos: 0, enTramite: 0, completados: 0, entregados: 0, vencidos: 0, porVencer: 0 };
  const carga = new Map();
  const atencion = [];
  const vencidos = new Set();
  const dosAdelante = numeroDeDia(hoy) + DIAS_POR_VENCER;

  for (const d of documentos) {
    const enTramite = EN_TRAMITE.includes(d.estado);
    const atraso = d.fechaLimite && PUEDEN_VENCER.includes(d.estado) ? numeroDeDia(hoy) - numeroDeDia(d.fechaLimite) : 0;
    const vencido = atraso > 0;

    if (d.fechaRecepcion.slice(0, 7) === periodo) cifras.recibidos += 1;
    if (enTramite) cifras.enTramite += 1;
    if (d.estado === 'COMPLETADO') cifras.completados += 1;
    if (d.estado === 'ENTREGADO_CLIENTE') cifras.entregados += 1;
    if (vencido) {
      cifras.vencidos += 1;
      vencidos.add(d.id);
    }
    if (enTramite && d.fechaLimite && numeroDeDia(d.fechaLimite) >= numeroDeDia(hoy) && numeroDeDia(d.fechaLimite) <= dosAdelante) {
      cifras.porVencer += 1;
    }

    if (enTramite || vencido) {
      const clave = d.contadorId ?? null;
      const fila = carga.get(clave) ?? { contadorId: clave, contador: d.contador ?? 'Sin contador', enTramite: 0, vencidos: 0 };
      if (enTramite) fila.enTramite += 1;
      if (vencido) fila.vencidos += 1;
      carga.set(clave, fila);
    }

    const base = { id: d.id, folio: d.folio, cliente: d.cliente, estado: d.estado, contador: d.contador ?? null };
    if (vencido) {
      atencion.push({ ...base, motivo: 'VENCIDO', dias: atraso });
    } else if (d.estado === 'RECEPCIONADO' && diasHabilesDesde(d.fechaRecepcion, hoy) > DIAS_ATORADO) {
      atencion.push({ ...base, motivo: 'ATORADO', dias: diasHabilesDesde(d.fechaRecepcion, hoy) });
    } else if (d.estado === 'COMPLETADO') {
      atencion.push({ ...base, motivo: 'SIN_ENTREGAR_CLIENTE', dias: 0 });
    }
  }

  const orden = { VENCIDO: 0, ATORADO: 1, SIN_ENTREGAR_CLIENTE: 2 };
  atencion.sort((a, b) => orden[a.motivo] - orden[b.motivo] || b.dias - a.dias || a.id - b.id);

  const cargaPorContador = [...carga.values()].sort(
    (a, b) =>
      (a.contadorId === null) - (b.contadorId === null) ||
      b.vencidos - a.vencidos ||
      b.enTramite - a.enTramite ||
      a.contador.localeCompare(b.contador, 'es'),
  );

  // Tiempos y volumen miden solo lo recibido en el mes elegido (el top de clientes ya filtra por mes lo suyo).
  const delMes = documentos.filter((d) => d.fechaRecepcion.slice(0, 7) === periodo);

  return {
    periodo,
    cifras,
    cargaPorContador,
    requierenAtencion: atencion.slice(0, LIMITE_ATENCION),
    tiempos: armarTiempos(delMes),
    topClientes: armarTopClientes(documentos, vencidos, periodo),
    volumen: armarVolumen(delMes),
  };
}
