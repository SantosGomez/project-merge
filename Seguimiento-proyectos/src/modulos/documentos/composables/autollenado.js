// Autollenado del formulario de recepción: repite la última recepción real del
// cliente (la manda `GET /doc/clientes/frecuentes` en `ultima`).
//
// ⚠️ El autollenado NUNCA toca `periodo`, `archivos`, `observaciones` ni las
// firmas: esos son de cada entrega.

/**
 * Los campos del formulario que sí se autollenan. Es la lista de la que tira
 * `aplicarUltimaRecepcion`; todo lo que no esté aquí se respeta.
 */
export const CAMPOS_AUTOLLENADO = Object.freeze([
  'empresaDca',
  'asunto',
  'departamento',
  'tiposDocumento',
  'prioridad',
  'contadorAsignado',
  'viaEntrega',
  'numCarpetas',
  'notificarCorreo',
])

// Vía de entrega guardada (ENUM del servidor) → opción del formulario.
const VIA_DEL_FORMULARIO = Object.freeze({
  DIGITAL: 'Digital',
  PRESENCIAL: 'Físico',
  CORREO: 'Correo Electrónico',
})

/**
 * Vuelca la última recepción del cliente sobre el formulario. Solo usa los valores
 * que siguen en los catálogos actuales: una empresa, departamento, tipo o contador
 * que ya no existe se deja como estaba para que la persona lo elija.
 *
 * @param {object | null | undefined} ultima - `ultima` del cliente frecuente.
 * @param {Record<string, unknown>} form - Formulario reactivo de la recepción.
 * @param {{ empresas?: Array<{nombre: string}>, departamentos?: Array<{nombre: string}>,
 *   tiposDocumento?: Array<{nombre: string}>, contadores?: Array<{id: number}> }} catalogos
 * @returns {boolean} `true` si había una recepción que repetir; `false` si no.
 */
export const aplicarUltimaRecepcion = (ultima, form, catalogos = {}) => {
  if (!ultima || !form) return false
  const existe = (lista, nombre) => (lista ?? []).some((x) => x.nombre === nombre)

  if (existe(catalogos.empresas, ultima.empresa)) form.empresaDca = ultima.empresa
  if (ultima.asunto) form.asunto = ultima.asunto
  if (existe(catalogos.departamentos, ultima.departamento)) form.departamento = ultima.departamento
  const tipos = (ultima.tiposDocumento ?? []).filter((n) => existe(catalogos.tiposDocumento, n))
  if (tipos.length) form.tiposDocumento = [...tipos]
  if (ultima.prioridad) form.prioridad = ultima.prioridad
  if ((catalogos.contadores ?? []).some((c) => c.id === ultima.contadorId)) {
    form.contadorAsignado = ultima.contadorId
  }
  if (VIA_DEL_FORMULARIO[ultima.viaEntrega]) form.viaEntrega = VIA_DEL_FORMULARIO[ultima.viaEntrega]
  form.numCarpetas = ultima.numCarpetas ?? null
  form.notificarCorreo = Boolean(ultima.notificarCorreo)
  return true
}

const PRIORIDAD_VISIBLE = Object.freeze({
  BAJA: 'Baja',
  MEDIA: 'Media',
  ALTA: 'Alta',
  URGENTE: 'Urgente',
})

/**
 * Una línea con lo esencial de la última recepción, para proponerla debajo del
 * campo del cliente: «Asunto · Tipos · Prioridad · Vía». Omite lo que falte.
 *
 * @param {object | null | undefined} ultima - `ultima` del cliente frecuente.
 * @returns {string}
 */
export const resumenUltimaRecepcion = (ultima) => {
  if (!ultima) return ''
  return [
    ultima.asunto,
    (ultima.tiposDocumento ?? []).join(', '),
    PRIORIDAD_VISIBLE[ultima.prioridad],
    VIA_DEL_FORMULARIO[ultima.viaEntrega] === 'Correo Electrónico'
      ? 'Correo electrónico'
      : VIA_DEL_FORMULARIO[ultima.viaEntrega],
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * Contador que se propone al elegir un cliente: su contador habitual, siempre
 * que siga en el catálogo de contadores de documentos. Si no, `null` y la
 * persona lo elige a mano.
 *
 * @param {{ contadorId?: number | null } | undefined} cliente - Cliente del catálogo.
 * @param {Array<{ id: number }>} contadores - Catálogo de contadores.
 * @returns {number | null}
 */
export const contadorPropuesto = (cliente, contadores) => {
  const habitual = cliente?.contadorId
  if (habitual == null) return null
  return contadores.some((c) => c.id === habitual) ? habitual : null
}
