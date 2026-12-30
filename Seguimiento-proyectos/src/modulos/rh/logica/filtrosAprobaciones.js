// Filtros de «Aprobaciones» (rebanada 194): persona, tipo y mes. Sin Vue y sin Quasar.

import { TODOS, cuantosFiltros, opcionesUnicas } from '../../../utils/filtrosLista.js'
import { etiquetaDelMes } from './calendario.js'
import { etiquetaTipoSolicitud } from './vacaciones.js'

/** Un juego nuevo de filtros, todos sin poner. */
export const filtrosDeAprobacionesVacios = () => ({ persona: TODOS, tipo: TODOS, mes: TODOS })

/** Meses (AAAA-MM) que toca una solicitud, del primero al último. */
const mesesDe = ({ fecha_inicio: inicio, fecha_fin: fin }) => {
  const ultimo = (fin || inicio).slice(0, 7)
  const meses = []
  let [anio, mes] = inicio.slice(0, 7).split('-').map(Number)
  for (;;) {
    const clave = `${anio}-${String(mes).padStart(2, '0')}`
    if (clave > ultimo) return meses
    meses.push(clave)
    mes += 1
    if (mes > 12) [anio, mes] = [anio + 1, 1]
  }
}

const tipoDe = (solicitud) => (solicitud.tipo === 'vacaciones' ? 'vacaciones' : 'permiso')

/** Los tres filtros con sus opciones; las personas y los meses salen de las propias solicitudes. */
export const camposDeAprobaciones = (solicitudes) => [
  {
    clave: 'persona',
    etiqueta: 'Persona',
    icono: 'person',
    opciones: [
      { value: TODOS, label: 'Todas' },
      ...opcionesUnicas(
        solicitudes.map((s) => ({ id: s.usuario_id, nombre: s.nombre_solicitante })),
      ),
    ],
  },
  {
    clave: 'tipo',
    etiqueta: 'Tipo',
    icono: 'category',
    opciones: [
      { value: TODOS, label: 'Todos' },
      ...['permiso', 'vacaciones'].map((value) => ({ value, label: etiquetaTipoSolicitud(value) })),
    ],
  },
  {
    clave: 'mes',
    etiqueta: 'Mes',
    icono: 'calendar_month',
    opciones: [
      { value: TODOS, label: 'Todos' },
      ...[...new Set(solicitudes.flatMap(mesesDe))]
        .sort()
        .map((value) => ({ value, label: etiquetaDelMes(value) })),
    ],
  },
]

/** Si la solicitud cumple todos los filtros puestos. Unas vacaciones entre dos meses salen en los dos. */
export const cumpleFiltrosDeAprobaciones = (solicitud, { persona, tipo, mes }) =>
  (persona === TODOS || Number(solicitud.usuario_id) === persona) &&
  (tipo === TODOS || tipoDe(solicitud) === tipo) &&
  (mes === TODOS || mesesDe(solicitud).includes(mes))

/**
 * Con una sola solicitud no hay nada que filtrar, pero si hay un filtro puesto (p. ej. se aprobó la última de ese
 * tipo) la barra sigue a la vista: sin ella la pantalla quedaría en blanco y sin forma de quitarlo.
 */
export const muestraFiltros = (total, filtros) =>
  total > 1 || (total === 1 && cuantosFiltros(filtros) > 0)
