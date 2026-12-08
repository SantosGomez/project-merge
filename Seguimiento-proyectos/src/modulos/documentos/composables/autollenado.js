// Autollenado del formulario de recepción a partir de un cliente frecuente.
//
// Los valores por tipo de recepción son datos ficticios de arranque: el Backend
// todavía no tiene la tabla de «tipos de recepción» ni la matriz de plantillas
// por cliente. Cuando exista, esta plantilla se sustituirá por la respuesta del
// servidor sin cambiar la vista.
//
// ⚠️ El autollenado NUNCA toca `periodo`, `archivos` ni las firmas: esos los
// decide la persona en cada entrega.

/** Tipos de recepción acordados para el MVP. */
export const TIPOS_RECEPCION = Object.freeze(['Mensual', 'Trimestral', 'Anual', 'Eventual', 'Otro'])

/**
 * Los campos del formulario que sí se autollenan. Es la lista de la que tira
 * `aplicarPlantilla`; todo lo que no esté aquí se respeta.
 */
export const CAMPOS_AUTOLLENADO = Object.freeze([
  'empresaDca',
  'asunto',
  'departamento',
  'tiposDocumento',
  'prioridad',
  'contadorAsignado',
  'viaEntrega',
  'notificarCorreo',
  'observaciones',
])

/**
 * Valores por defecto por tipo de recepción. Son ficticios: se usan hasta que
 * exista la matriz real por cliente.
 */
export const PLANTILLAS = Object.freeze({
  Mensual: Object.freeze({
    empresaDca: 'DCA Contadores S.C.',
    asunto: 'Documentación mensual recurrente',
    departamento: 'Contabilidad',
    tiposDocumento: ['Declaraciones y acuses'],
    prioridad: 'MEDIA',
    contadorAsignado: null,
    viaEntrega: 'Digital',
    notificarCorreo: true,
    observaciones: 'Recepción mensual programada',
  }),
  Trimestral: Object.freeze({
    empresaDca: 'DCA Contadores S.C.',
    asunto: 'Documentación trimestral recurrente',
    departamento: 'Fiscal',
    tiposDocumento: ['Declaraciones y acuses'],
    prioridad: 'MEDIA',
    contadorAsignado: null,
    viaEntrega: 'Digital',
    notificarCorreo: true,
    observaciones: 'Recepción trimestral programada',
  }),
  Anual: Object.freeze({
    empresaDca: 'DCA Asesores y Consultores',
    asunto: 'Documentación anual recurrente',
    departamento: 'Fiscal',
    tiposDocumento: ['Acta, poder y documentos legales'],
    prioridad: 'ALTA',
    contadorAsignado: null,
    viaEntrega: 'Digital',
    notificarCorreo: true,
    observaciones: 'Recepción anual programada',
  }),
  Eventual: Object.freeze({
    empresaDca: 'DCA Contadores S.C.',
    asunto: 'Documentación eventual',
    departamento: 'Contabilidad',
    tiposDocumento: ['Comprobante de pago o depósito'],
    prioridad: 'BAJA',
    contadorAsignado: null,
    viaEntrega: 'Físico',
    notificarCorreo: false,
    observaciones: 'Entrega eventual',
  }),
  Otro: Object.freeze({
    empresaDca: 'DCA Contadores S.C.',
    asunto: 'Recepción de documentos',
    departamento: 'Contabilidad',
    tiposDocumento: ['Comprobante de pago o depósito'],
    prioridad: 'MEDIA',
    contadorAsignado: null,
    viaEntrega: 'Digital',
    notificarCorreo: false,
    observaciones: '',
  }),
})

/**
 * Vuelca la plantilla del tipo indicado sobre el formulario reactivo.
 *
 * @param {string} tipo - Uno de `TIPOS_RECEPCION`.
 * @param {Record<string, unknown>} form - Formulario reactivo de la recepción.
 * @returns {boolean} `true` si el tipo existe y se aplicó; `false` si no.
 */
export const aplicarPlantilla = (tipo, form) => {
  const plantilla = PLANTILLAS[tipo]
  if (!plantilla || !form) return false

  for (const campo of CAMPOS_AUTOLLENADO) {
    // Las listas se copian: si no, elegir otro tipo en el formulario cambiaría la plantilla.
    form[campo] = Array.isArray(plantilla[campo]) ? [...plantilla[campo]] : plantilla[campo]
  }
  return true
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
