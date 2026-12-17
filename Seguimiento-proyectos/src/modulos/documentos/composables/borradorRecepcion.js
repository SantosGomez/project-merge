// Borrador de la recepción: lo capturado en el formulario, ligado a un cliente o
// grupo, para retomarlo después. Lo guarda `PUT /doc/borradores`.
//
// ⚠️ Nunca incluye firmas ni archivos: solo los campos de `CAMPOS_BORRADOR`.
// El plazo (`fechaLimiteSla`) se recalcula solo y `recibidoPor` es fijo.

export const CAMPOS_BORRADOR = Object.freeze([
  'empresaDca',
  'cliente',
  'asunto',
  'departamento',
  'tiposDocumento',
  'periodo',
  'prioridad',
  'contadorAsignado',
  'viaEntrega',
  'numCarpetas',
  'notificarCorreo',
  'observaciones',
  'modoGrupo',
  'clientesGrupo',
])

const PRIORIDADES = ['BAJA', 'MEDIA', 'ALTA', 'URGENTE']
const VIAS = ['Digital', 'Físico', 'Correo Electrónico']

/** `g<id>` si hay grupo, `c<id>` si hay cliente y `null` si no se ha elegido nada. */
export const claveDelFormulario = (form) => {
  if (form?.grupoId) return `g${form.grupoId}`
  if (form?.cliente) return `c${form.cliente}`
  return null
}

/** Copia del formulario con solo los campos del borrador. */
export const datosDeBorrador = (form) => {
  const datos = {}
  for (const campo of CAMPOS_BORRADOR) {
    const valor = form[campo]
    datos[campo] = Array.isArray(valor) ? [...valor] : valor
  }
  return datos
}

/**
 * Vuelca el borrador sobre el formulario. Solo usa lo que sigue en los catálogos
 * actuales: una empresa, departamento, tipo o contador que ya no existe se deja
 * como estaba para que la persona lo elija.
 *
 * @param {object | null | undefined} datos - `datos` del borrador.
 * @param {Record<string, unknown>} form - Formulario reactivo de la recepción.
 * @param {object} catalogos - Catálogos de la recepción.
 * @returns {boolean} `true` si había un borrador que traer.
 */
export const aplicarBorrador = (datos, form, catalogos = {}) => {
  if (!datos || !form) return false
  const existe = (lista, nombre) => (lista ?? []).some((x) => x.nombre === nombre)

  if (existe(catalogos.empresas, datos.empresaDca)) form.empresaDca = datos.empresaDca
  if (typeof datos.asunto === 'string') form.asunto = datos.asunto
  if (existe(catalogos.departamentos, datos.departamento)) form.departamento = datos.departamento
  if (Array.isArray(datos.tiposDocumento)) {
    form.tiposDocumento = datos.tiposDocumento.filter((n) => existe(catalogos.tiposDocumento, n))
  }
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(datos.periodo ?? '')) form.periodo = datos.periodo
  if (PRIORIDADES.includes(datos.prioridad)) form.prioridad = datos.prioridad
  if ((catalogos.contadores ?? []).some((c) => c.id === datos.contadorAsignado)) {
    form.contadorAsignado = datos.contadorAsignado
  }
  if (VIAS.includes(datos.viaEntrega)) form.viaEntrega = datos.viaEntrega
  if ('numCarpetas' in datos) form.numCarpetas = datos.numCarpetas ?? null
  if (typeof datos.notificarCorreo === 'boolean') form.notificarCorreo = datos.notificarCorreo
  if (typeof datos.observaciones === 'string') form.observaciones = datos.observaciones

  if (form.grupoId) {
    if (datos.modoGrupo === 'EMPRESAS' || datos.modoGrupo === 'GRUPO')
      form.modoGrupo = datos.modoGrupo
    if (Array.isArray(datos.clientesGrupo)) {
      const delGrupo = (catalogos.clientes ?? []).filter((c) => c.grupoId === form.grupoId)
      form.clientesGrupo = datos.clientesGrupo.filter((id) => delGrupo.some((c) => c.id === id))
    }
  }
  return true
}

/** El borrador de lo que está elegido en el formulario, o `null`. */
export const buscarBorrador = (borradores, form) => {
  const clave = claveDelFormulario(form)
  return clave ? ((borradores ?? []).find((b) => b.clave === clave) ?? null) : null
}

/** Nombre con el que se ve un borrador en el menú: el cliente o el grupo. */
export const etiquetaDeBorrador = (borrador, catalogos = {}) => {
  if (borrador.grupoId) {
    const grupo = (catalogos.grupos ?? []).find((g) => g.id === borrador.grupoId)
    return grupo ? `${grupo.nombre} (grupo)` : 'Grupo que ya no existe'
  }
  const cliente = (catalogos.clientes ?? []).find((c) => c.id === borrador.clienteId)
  if (!cliente) return 'Cliente que ya no existe'
  return cliente.clave ? `${cliente.clave} · ${cliente.razonSocial}` : cliente.razonSocial
}
