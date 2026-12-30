// Filtro por responsable de «Proyectos especiales» (rebanada 194). Sin Vue y sin Quasar.

import { opcionesUnicas } from './filtrosLista.js'

/**
 * Agrega a los responsables ya vistos los de los proyectos recién cargados. Los anteriores se conservan: la lista
 * llega filtrada por nombre y estado, y sin esto el responsable elegido desaparecería de las opciones.
 * @param {{ value: number, label: string }[]} vistos
 * @param {Object[]} proyectos
 */
export const conResponsablesDe = (vistos, proyectos) =>
  opcionesUnicas([
    ...vistos.map(({ value, label }) => ({ id: value, nombre: label })),
    ...proyectos.map((p) => ({ id: p.responsable_id, nombre: p.responsable_nombre })),
  ])
