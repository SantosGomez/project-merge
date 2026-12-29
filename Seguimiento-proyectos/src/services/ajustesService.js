// Servicio de Ajustes: catálogo de clientes (lectura, alta, edición y contadores) y cuentas que
// pueden llevar clientes. Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.

import { api as apiPorDefecto, crearErrorInesperado } from './api.js'
import { erroresDeContactos, limpiarContactos } from '../utils/datosCliente.js'

const MAX_CLAVE = 4
const MAX_NOMBRE = 150
const MAX_TELEFONO = 20
const MAX_RESPONSABLE = 80
const FORMA_RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/
const FORMA_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Ayuda que acompaña a todo selector de contadores: el primero de la lista es el principal. */
export const EXPLICACION_PRINCIPAL = 'El principal es quien aparece sugerido en Recepción.'

const recortar = (valor) => String(valor ?? '').trim()
/** Un dato opcional vacío viaja como null. */
const opcional = (valor) => recortar(valor) || null
const normalizarClave = (valor) => recortar(valor).toUpperCase()
const normalizarRfc = (valor) => opcional(valor)?.toUpperCase() ?? null

/**
 * El responsable del contacto se pide a una empresa (persona moral) con correo o teléfono principal (rebanada 182).
 * @param {{ tipo_persona?: string|null, email?: string, telefono?: string }} datos
 */
export const necesitaResponsable = ({ tipo_persona: tipoPersona, email, telefono }) =>
  tipoPersona === 'moral' && Boolean(opcional(email) || opcional(telefono))

/**
 * Valida el formulario del cliente con las mismas reglas del backend (clave obligatoria; RFC, correo
 * y teléfono opcionales pero válidos si se escriben).
 * @param {{ clave: string, nombre: string, rfc?: string, email?: string, telefono?: string }} datos
 * @param {{ claveObligatoria?: boolean, tipoObligatorio?: boolean }} [opciones] - Con `false` se acepta la clave vacía (un cliente
 * antiguo sin clave puede editarse sin asignarla; el backend solo la pide si se envía).
 * `tipoObligatorio` pide elegir persona física o moral (rebanada 170; desde la 182, también al editar).
 * @returns {{ valido: boolean, errores: Object<string, string|Object> }} Textos listos para mostrar junto al campo;
 * en `contactos`, uno por renglón.
 */
export const validarClienteCatalogo = (
  { clave, nombre, rfc, email, telefono, responsable, tipo_persona: tipoPersona, contactos = [] },
  { claveObligatoria = true, tipoObligatorio = false } = {},
) => {
  const errores = {}
  const claveLimpia = normalizarClave(clave)
  if (claveLimpia === '') {
    if (claveObligatoria)
      errores.clave = 'Escribe la clave de carpeta del cliente (hasta 4 caracteres, sin espacios).'
  } else if (claveLimpia.length > MAX_CLAVE || /\s/.test(claveLimpia)) {
    errores.clave = `La clave debe tener como máximo ${MAX_CLAVE} caracteres y sin espacios.`
  }

  const nombreLimpio = recortar(nombre)
  if (nombreLimpio === '') {
    errores.nombre = 'Escribe la razón social o el nombre del cliente.'
  } else if (nombreLimpio.length > MAX_NOMBRE) {
    errores.nombre = `La razón social supera los ${MAX_NOMBRE} caracteres. Escribe una más corta.`
  }

  const rfcLimpio = normalizarRfc(rfc)
  if (rfcLimpio !== null && !FORMA_RFC.test(rfcLimpio)) {
    errores.rfc =
      'El RFC debe tener 12 o 13 caracteres, como ABC010101XY1. Corrígelo o déjalo vacío.'
  }

  const correo = opcional(email)
  if (correo !== null && (correo.length > MAX_NOMBRE || !FORMA_CORREO.test(correo))) {
    errores.email =
      'Escribe un correo con formato válido, como contacto@empresa.com, o déjalo vacío.'
  }

  const telefonoLimpio = opcional(telefono)
  if (telefonoLimpio !== null && telefonoLimpio.length > MAX_TELEFONO) {
    errores.telefono = `El teléfono no puede superar los ${MAX_TELEFONO} caracteres.`
  }

  const nombreResponsable = recortar(responsable)
  if (nombreResponsable.length > MAX_RESPONSABLE) {
    errores.responsable = `El nombre no puede superar los ${MAX_RESPONSABLE} caracteres.`
  } else if (
    nombreResponsable === '' &&
    necesitaResponsable({ tipo_persona: tipoPersona, email, telefono })
  ) {
    errores.responsable = 'Escribe el nombre del responsable que atiende este correo o teléfono.'
  }

  if (tipoObligatorio && !tipoPersona)
    errores.tipo_persona = 'Elige si el cliente es persona física o persona moral.'

  const deContactos = erroresDeContactos(contactos, email)
  if (Object.keys(deContactos).length > 0) errores.contactos = deContactos

  return { valido: Object.keys(errores).length === 0, errores }
}

/**
 * Datos del formulario ya limpios, como los guarda el backend (clave en mayúsculas; opcionales vacíos en null).
 * @param {{ clave: string, nombre: string, rfc?: string, email?: string, telefono?: string }} datos
 */
export const limpiarDatos = (datos) => ({
  clave: normalizarClave(datos.clave),
  nombre: recortar(datos.nombre),
  rfc: normalizarRfc(datos.rfc),
  email: opcional(datos.email),
  telefono: opcional(datos.telefono),
  // Solo lo llevan las empresas: si deja de serlo, se quita.
  ...(datos.responsable === undefined
    ? {}
    : { responsable: datos.tipo_persona === 'moral' ? opcional(datos.responsable) : null }),
  // Solo viaja si el formulario lo trae (rebanada 146).
  ...(datos.dictaminada === undefined ? {} : { dictaminada: Boolean(datos.dictaminada) }),
  ...(datos.transporte === undefined ? {} : { transporte: Boolean(datos.transporte) }),
  ...(datos.tipo_persona === undefined ? {} : { tipo_persona: datos.tipo_persona }),
  ...(datos.entrega_anual === undefined ? {} : { entrega_anual: datos.entrega_anual }),
  ...(datos.contactos === undefined ? {} : { contactos: limpiarContactos(datos.contactos) }),
})

/**
 * Valores del formulario para un cliente que se edita, o vacíos para uno nuevo. Los contactos van copiados: editar el
 * formulario no cambia la fila de la lista.
 * @param {Object|null} cliente
 */
export const formularioDeCliente = (cliente) => ({
  clave: cliente?.clave ?? '',
  nombre: cliente?.nombre ?? '',
  rfc: cliente?.rfc ?? '',
  tipo_persona: cliente?.tipo_persona ?? null,
  email: cliente?.email ?? '',
  telefono: cliente?.telefono ?? '',
  responsable: cliente?.responsable ?? '',
  contactos: (cliente?.contactos ?? []).map((c) => ({ ...c, nombre: c.nombre ?? '' })),
  dictaminada: cliente?.dictaminada ?? false,
  transporte: cliente?.transporte ?? false,
  entrega_anual: cliente?.entrega_anual ?? null,
})

/** Un error vacío por cada campo que puede tenerlo. */
export const erroresVacios = () =>
  Object.fromEntries(Object.values(CAMPO_POR_SOBRE).map((campo) => [campo, null]))

/**
 * Compara el formulario con el cliente que se abrió y devuelve solo los campos que cambiaron
 * (el PATCH borra un dato opcional con null, así que nunca se reenvía lo que no se tocó).
 * @param {Object} actual - Cliente tal como llegó de la lista.
 * @param {Object} formulario - Valores actuales del formulario.
 * @returns {Object} Solo los campos distintos, normalizados.
 */
export const cambiosDeCliente = (actual, formulario) => {
  const antes = limpiarDatos(actual)
  const despues = limpiarDatos(formulario)
  return Object.fromEntries(
    Object.entries(despues).filter(
      ([campo, valor]) => JSON.stringify(valor) !== JSON.stringify(antes[campo]),
    ),
  )
}

// La parte «sobre X» de los errores del backend (nombre, clave, rfc, correo, teléfono, contadores).
const CAMPO_POR_SOBRE = Object.freeze({
  nombre: 'nombre',
  clave: 'clave',
  rfc: 'rfc',
  correo: 'email',
  telefono: 'telefono',
  'responsable del contacto': 'responsable',
  contadores: 'contadores',
  'tipo de persona': 'tipo_persona',
  'entrega anual': 'entrega_anual',
  contactos: 'contactos',
})

/**
 * Campo del formulario al que se refiere un error del backend (formato «… sobre X: …»).
 * @param {string} mensaje - Mensaje del error.
 * @returns {string|null} El campo (por ejemplo `email`); null si no es de un campo.
 */
export const campoDeErrorCliente = (mensaje) => {
  const sobre = / sobre ([^:]+):/i.exec(String(mensaje ?? ''))
  if (!sobre) return null
  const nombre = sobre[1].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
  return CAMPO_POR_SOBRE[nombre] ?? null
}

/**
 * Opciones del selector de contadores: las cuentas elegibles más las que el cliente ya tiene y dejaron
 * de serlo (se muestran para poder quitarlas; guardarlas daría error).
 * @param {Array<{ id: number, nombre: string, contador_documentos: boolean }>} elegibles
 * @param {Array<{ id: number, nombre: string }>} actuales - Contadores que ya tiene el cliente.
 * @returns {Array<{ value: number, label: string, sinRolDocumentos: boolean, yaNoElegible: boolean }>}
 */
export const opcionesDeContadores = (elegibles, actuales = []) => {
  const opciones = elegibles.map((cuenta) => ({
    value: cuenta.id,
    label: cuenta.nombre,
    sinRolDocumentos: !cuenta.contador_documentos,
    yaNoElegible: false,
  }))
  for (const cuenta of actuales) {
    if (!opciones.some((opcion) => opcion.value === cuenta.id)) {
      opciones.push({
        value: cuenta.id,
        label: cuenta.nombre,
        sinRolDocumentos: true,
        yaNoElegible: true,
      })
    }
  }
  return opciones
}

/**
 * Aviso para cuando el principal (el primero de la selección) no tiene rol Contador en Documentos.
 * @param {number[]} seleccion - Ids elegidos, en orden.
 * @param {Array<{ value: number, label: string, sinRolDocumentos: boolean }>} opciones
 * @returns {string|null} El texto del aviso, o null si no hace falta.
 */
export const avisoPrincipalSinRolDocumentos = (seleccion, opciones) => {
  const principal = opciones.find((opcion) => opcion.value === seleccion[0])
  if (!principal?.sinRolDocumentos) return null
  return `${principal.label} no tiene el rol de Contador en Documentos: Recepción no lo propondrá como contador de este cliente. Puedes darle ese rol con «Permisos» en Usuarios o poner de principal a otra persona.`
}

/**
 * Crea el servicio de Ajustes con api inyectable.
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de Ajustes.
 */
export const crearAjustesService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  const leerCliente = (data) => {
    if (!data?.cliente) throw crearErrorInesperado('el cliente guardado')
    return data.cliente
  }

  /**
   * GET /ajustes/clientes: todos los clientes del catálogo, activos primero.
   * @returns {Promise<Array<{ id: number, clave: string|null, nombre: string, rfc: string|null,
   * email: string|null, telefono: string|null, activo: boolean, contador_id: number|null,
   * contador_nombre: string|null, contadores: Array<{ id: number, nombre: string }> }>>}
   */
  const listarClientes = async () => {
    const { data } = await api.get('/ajustes/clientes')
    if (!Array.isArray(data?.clientes)) throw crearErrorInesperado('la lista de clientes')
    return data.clientes
  }

  /**
   * GET /ajustes/contadores: cuentas que pueden llevar clientes, por nombre.
   * @returns {Promise<Array<{ id: number, nombre: string, rol: string, contador_documentos: boolean }>>}
   */
  const listarContadoresElegibles = async () => {
    const { data } = await api.get('/ajustes/contadores')
    if (!Array.isArray(data?.contadores)) throw crearErrorInesperado('la lista de contadores')
    return data.contadores
  }

  /**
   * POST /ajustes/clientes: da de alta un cliente; el primero de `contadores` queda como principal.
   * @param {{ clave?: string, nombre: string, rfc?: string, email?: string, telefono?: string,
   * contadores?: number[] }} datos
   * @returns {Promise<Object>} el cliente creado.
   */
  const crearCliente = async (datos) => {
    const { data } = await api.post('/ajustes/clientes', {
      ...limpiarDatos(datos),
      contadores: datos.contadores ?? [],
    })
    return leerCliente(data)
  }

  /**
   * PATCH /ajustes/clientes/:id: cambia solo los campos recibidos (el backend borra un opcional con null).
   * @param {number} id - Id del cliente.
   * @param {Object} cambios - clave, nombre, rfc, email, telefono o activo.
   * @returns {Promise<Object>} el cliente actualizado.
   */
  const editarCliente = async (id, cambios) => {
    const { data } = await api.patch(`/ajustes/clientes/${id}`, cambios)
    return leerCliente(data)
  }

  /**
   * PUT /ajustes/clientes/:id/contadores: reemplaza la lista completa (puede ir vacía); el primero es el principal.
   * @param {number} id - Id del cliente.
   * @param {number[]} contadores - Ids de las cuentas, en orden.
   * @returns {Promise<Object>} el cliente con su nueva lista.
   */
  const reemplazarContadores = async (id, contadores) => {
    const { data } = await api.put(`/ajustes/clientes/${id}/contadores`, { contadores })
    return leerCliente(data)
  }

  /**
   * GET /ajustes/usuarios/permisos: módulos de cada cuenta y si tiene permisos personalizados.
   * @returns {Promise<Array<{ id: number, modulos: Array<{ modulo: string, rol: string|null }>,
   * personalizado: boolean }>>}
   */
  const listarResumenPermisos = async () => {
    const { data } = await api.get('/ajustes/usuarios/permisos')
    if (!Array.isArray(data?.usuarios)) throw crearErrorInesperado('el resumen de permisos')
    return data.usuarios
  }

  /**
   * GET /ajustes/usuarios/:id/permisos: módulos de la cuenta con el nivel de cada sección.
   * @param {number} id - Id de la cuenta.
   * @returns {Promise<{ modulos: Array }>}
   */
  const obtenerPermisosDeCuenta = async (id) => {
    const { data } = await api.get(`/ajustes/usuarios/${id}/permisos`)
    if (!Array.isArray(data?.modulos)) throw crearErrorInesperado('los permisos de la cuenta')
    return data
  }

  /**
   * PUT /ajustes/usuarios/:id/permisos: guarda el rol en Documentos y las secciones que cambiaron.
   * @param {number} id - Id de la cuenta.
   * @param {Array} modulos - `[{ modulo, rol?, secciones: [{ seccion, nivel }] }]`.
   * @returns {Promise<{ modulos: Array }>} El detalle ya guardado.
   */
  const guardarPermisosDeCuenta = async (id, modulos) => {
    const { data } = await api.put(`/ajustes/usuarios/${id}/permisos`, { modulos })
    if (!Array.isArray(data?.modulos)) throw crearErrorInesperado('los permisos guardados')
    return data
  }

  const leerGrupo = (data) => {
    if (!data?.grupo) throw crearErrorInesperado('el grupo guardado')
    return data.grupo
  }

  /**
   * GET /ajustes/grupos: grupos de clientes con sus empresas, activos primero.
   * @returns {Promise<Array<{ id: number, nombre: string, activo: boolean,
   * clientes: Array<{ id: number, nombre: string, clave: string|null }> }>>}
   */
  const listarGrupos = async () => {
    const { data } = await api.get('/ajustes/grupos')
    if (!Array.isArray(data?.grupos)) throw crearErrorInesperado('la lista de grupos')
    return data.grupos
  }

  /**
   * POST /ajustes/grupos: crea un grupo vacío.
   * @param {string} nombre - Nombre del grupo.
   * @returns {Promise<Object>} el grupo creado.
   */
  const crearGrupo = async (nombre) => {
    const { data } = await api.post('/ajustes/grupos', { nombre: recortar(nombre) })
    return leerGrupo(data)
  }

  /**
   * PATCH /ajustes/grupos/:id: cambia solo lo recibido (nombre o activo).
   * @param {number} id - Id del grupo.
   * @param {{ nombre?: string, activo?: boolean }} cambios
   * @returns {Promise<Object>} el grupo actualizado.
   */
  const editarGrupo = async (id, cambios) => {
    const { data } = await api.patch(`/ajustes/grupos/${id}`, cambios)
    return leerGrupo(data)
  }

  /**
   * PUT /ajustes/grupos/:id/clientes: reemplaza la lista completa de empresas del grupo (puede ir vacía).
   * @param {number} id - Id del grupo.
   * @param {number[]} clientes - Ids de los clientes.
   * @returns {Promise<Object>} el grupo con su nueva lista.
   */
  const reemplazarClientesDeGrupo = async (id, clientes) => {
    const { data } = await api.put(`/ajustes/grupos/${id}/clientes`, { clientes })
    return leerGrupo(data)
  }

  return {
    listarClientes,
    listarGrupos,
    crearGrupo,
    editarGrupo,
    reemplazarClientesDeGrupo,
    listarContadoresElegibles,
    listarResumenPermisos,
    obtenerPermisosDeCuenta,
    guardarPermisosDeCuenta,
    crearCliente,
    editarCliente,
    reemplazarContadores,
  }
}

// Servicio por defecto con la instancia de axios real.
const servicioPorDefecto = crearAjustesService()

export const listarClientes = servicioPorDefecto.listarClientes
export const listarContadoresElegibles = servicioPorDefecto.listarContadoresElegibles
export const listarGrupos = servicioPorDefecto.listarGrupos
export const crearGrupo = servicioPorDefecto.crearGrupo
export const editarGrupo = servicioPorDefecto.editarGrupo
export const reemplazarClientesDeGrupo = servicioPorDefecto.reemplazarClientesDeGrupo
export const crearCliente = servicioPorDefecto.crearCliente
export const editarCliente = servicioPorDefecto.editarCliente
export const reemplazarContadores = servicioPorDefecto.reemplazarContadores
export const listarResumenPermisos = servicioPorDefecto.listarResumenPermisos
export const obtenerPermisosDeCuenta = servicioPorDefecto.obtenerPermisosDeCuenta
export const guardarPermisosDeCuenta = servicioPorDefecto.guardarPermisosDeCuenta
