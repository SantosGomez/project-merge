// Resumen del administrador (rebanada 97): cifras, carga por contador y lista «requieren atención».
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
  const dosAdelante = numeroDeDia(hoy) + DIAS_POR_VENCER;

  for (const d of documentos) {
    const enTramite = EN_TRAMITE.includes(d.estado);
    const atraso = d.fechaLimite && PUEDEN_VENCER.includes(d.estado) ? numeroDeDia(hoy) - numeroDeDia(d.fechaLimite) : 0;
    const vencido = atraso > 0;

    if (d.fechaRecepcion.slice(0, 7) === periodo) cifras.recibidos += 1;
    if (enTramite) cifras.enTramite += 1;
    if (d.estado === 'COMPLETADO') cifras.completados += 1;
    if (d.estado === 'ENTREGADO_CLIENTE') cifras.entregados += 1;
    if (vencido) cifras.vencidos += 1;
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

  return { periodo, cifras, cargaPorContador, requierenAtencion: atencion.slice(0, LIMITE_ATENCION) };
}
