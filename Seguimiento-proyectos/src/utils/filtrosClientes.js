// Filtros de la lista de clientes de Ajustes (rebanada 193). Sin Vue y sin Quasar.

import { TODOS, opcionesUnicas } from './filtrosLista.js'

// Valor de «Sin contador» y «Sin grupo».
export const NINGUNO = 'ninguno'

const vacio = (valor) => String(valor ?? '').trim() === ''

/** Datos que se pueden buscar como faltantes, en el orden del menú. */
const DATOS = [
  { value: 'rfc', label: 'Sin RFC' },
  { value: 'clave', label: 'Sin clave' },
  { value: 'tipo_persona', label: 'Sin tipo de persona' },
  { value: 'email', label: 'Sin correo' },
  { value: 'telefono', label: 'Sin teléfono' },
]

/** Un juego nuevo de filtros, todos sin poner. */
export const filtrosVacios = () => ({
  contador: TODOS,
  estado: TODOS,
  faltante: TODOS,
  tipo: TODOS,
  grupo: TODOS,
})

/**
 * Los cinco filtros con sus opciones. Contadores y grupos salen de los propios clientes, así que nunca se
 * ofrece uno que no tenga ninguno.
 * @param {Object[]} clientes - clientes de `GET /ajustes/clientes`.
 * @returns {{ clave: string, etiqueta: string, icono: string, opciones: { value: string|number, label: string }[] }[]}
 */
export const camposDeFiltro = (clientes) => [
  {
    clave: 'contador',
    etiqueta: 'Contador',
    icono: 'person',
    opciones: [
      { value: TODOS, label: 'Todos' },
      { value: NINGUNO, label: 'Sin contador' },
      ...opcionesUnicas(clientes.flatMap((cliente) => cliente.contadores ?? [])),
    ],
  },
  {
    clave: 'estado',
    etiqueta: 'Estado',
    icono: 'toggle_on',
    opciones: [
      { value: TODOS, label: 'Todos' },
      { value: 'activo', label: 'Activos' },
      { value: 'inactivo', label: 'Inactivos' },
    ],
  },
  {
    clave: 'faltante',
    etiqueta: 'Datos faltantes',
    icono: 'rule',
    opciones: [{ value: TODOS, label: 'Sin filtrar' }, ...DATOS],
  },
  {
    clave: 'tipo',
    etiqueta: 'Tipo de persona',
    icono: 'badge',
    opciones: [
      { value: TODOS, label: 'Todos' },
      { value: 'fisica', label: 'Física' },
      { value: 'moral', label: 'Moral' },
      { value: NINGUNO, label: 'Sin definir' },
    ],
  },
  {
    clave: 'grupo',
    etiqueta: 'Grupo',
    icono: 'workspaces',
    opciones: [
      { value: TODOS, label: 'Todos' },
      { value: NINGUNO, label: 'Sin grupo' },
      ...opcionesUnicas(
        clientes
          .filter((cliente) => cliente.grupo_id)
          .map((cliente) => ({ id: cliente.grupo_id, nombre: cliente.grupo_nombre ?? '' })),
      ),
    ],
  },
]

/** Si el cliente cumple todos los filtros puestos. Cuenta cualquiera de sus contadores, no solo el principal. */
export const cumpleFiltros = (cliente, { contador, estado, faltante, tipo, grupo }) => {
  const contadores = cliente.contadores ?? []
  if (contador === NINGUNO && contadores.length > 0) return false
  if (
    contador !== TODOS &&
    contador !== NINGUNO &&
    !contadores.some(({ id }) => Number(id) === contador)
  ) {
    return false
  }
  if (estado !== TODOS && Boolean(cliente.activo) !== (estado === 'activo')) return false
  if (faltante !== TODOS && !vacio(cliente[faltante])) return false
  if (tipo !== TODOS && (cliente.tipo_persona || NINGUNO) !== tipo) return false
  if (grupo !== TODOS && (Number(cliente.grupo_id) || NINGUNO) !== grupo) return false
  return true
}
