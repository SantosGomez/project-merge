// Estado, validación y guardado de la sección «Portales» del formulario de clientes (rebanada 201), comunes a los
// diálogos de Ajustes y de «Mi cartera». La contraseña y el .key se cifran aquí con la llave pública del motor; nada se
// guarda en el navegador y todo se vacía al cerrar.

import { computed, reactive } from 'vue'

import * as satService from '../services/satService.js'
import { aBase64, cifrarPaquete, hayCifradoDisponible } from '../modulos/sat/logica/cifrarEfirma.js'
import { rfcDeCertificado } from '../modulos/sat/logica/rfcDeCertificado.js'
import { fechaParaFormulario } from '../utils/fechasCaso.js'
import { nivelEn } from '../utils/permisos.js'

export const ETIQUETA_ESTADO_ACCESO = Object.freeze({
  pendiente: 'Por recoger',
  guardado: 'Guardado en el equipo del motor',
  error: 'No se pudo guardar: vuelve a capturarlo',
})

/** En el orden en que se muestran. */
const PORTALES = Object.freeze(['sat', 'imss', 'repse', 'infonavit', 'idse'])
/** «2030-05-01…» como 01-05-2030. */
export const fechaDePortal = (texto) => fechaParaFormulario(String(texto).slice(0, 10))

const REGISTRO_PATRONAL = /^[A-Z0-9]\d{10}$/
const CORREO = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/
const RFC_DE_PERSONA_FISICA = /^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/

const normalizarRegistro = (texto) =>
  String(texto ?? '')
    .replace(/[\s-]+/g, '')
    .toUpperCase()

const efirmaVacia = () => ({
  reemplazando: false,
  cer: null,
  key: null,
  contrasena: '',
})

const estadoInicial = () => ({
  requiere: null,
  descargarImss: null,
  descargarSat: true,
  efirmaSat: null,
  accesos: [],
  quitados: [],
  registros: [],
  efirmas: { sat: efirmaVacia(), repse: efirmaVacia(), idse: efirmaVacia() },
  errores: {},
  /** Portal que el servidor rechazó en el último guardado. */
  fallo: null,
  errorCarga: '',
  avisoLlave: '',
  llave: '',
  cargando: false,
})

/** Un renglón cuenta si es un reemplazo o si se escribió algo en él. */
const escrito = (r) => Boolean(r.reemplaza || r.identificador || r.correo || r.contrasena)
const efirmaEscrita = (r) => Boolean(r.reemplazando || r.cer || r.key || r.contrasena)

const bytesDe = async (archivo) => new Uint8Array(await archivo.arrayBuffer())

/**
 * @param {Object} sesion - store de sesión (se leen sus permisos del módulo `sat`).
 * @param {Object} [opciones] - inyección para pruebas: `servicio`, `cifrar` y `hayCifrado`.
 */
export const usarPortalesCliente = (sesion, opciones = {}) => {
  const servicio = opciones.servicio ?? satService
  const cifrar = opciones.cifrar ?? cifrarPaquete
  const hayCifrado = opciones.hayCifrado ?? hayCifradoDisponible()

  const estado = reactive(estadoInicial())
  const puedeRepse = computed(() => nivelEn(sesion, 'sat', 'repse') === 'edicion')
  const puedeEfirma = computed(() => nivelEn(sesion, 'sat', 'efirma') === 'edicion')
  const puedeImss = computed(() => nivelEn(sesion, 'sat', 'monitoreo') === 'edicion')
  // La consulta del REPSE también dice si ya hay una e.firma en Monitoreo SAT; con «lectura» basta para saberlo.
  const leeRepse = computed(
    () => puedeRepse.value || (puedeEfirma.value && nivelEn(sesion, 'sat', 'repse') === 'lectura'),
  )
  const visible = computed(() => puedeRepse.value || puedeEfirma.value || puedeImss.value)
  const accesosBloqueados = computed(() => !estado.llave)

  // «¿Requiere REPSE?», «¿Descargar opinión del IMSS?» y «¿Descargar constancia y opinión 32-D?» guardados; undefined mientras no se sepa (no se sobrescribe lo que no se pudo leer).
  const guardado = reactive({
    requiere: undefined,
    descargarImss: undefined,
    descargarSat: undefined,
    efirmaSat: false,
  })
  let apertura = 0
  let siguienteClave = 1

  const repseCargado = computed(() => guardado.requiere !== undefined)
  const repseCambio = () => repseCargado.value && estado.requiere !== guardado.requiere
  /** Los campos del SAT esperan a saber si ya hay una e.firma: lo escrito antes se perdería al llegar el dato. */
  const satCargado = computed(
    () => guardado.descargarSat !== undefined && (!leeRepse.value || guardado.efirmaSat),
  )
  const satCambio = () =>
    guardado.descargarSat !== undefined && estado.descargarSat !== guardado.descargarSat
  const imssCargado = computed(() => guardado.descargarImss !== undefined)
  const imssCambio = () => imssCargado.value && estado.descargarImss !== guardado.descargarImss

  /**
   * Si se piden los archivos de una e.firma: al reemplazarla o si no hay una guardada. La de Monitoreo SAT también sirve
   * para el REPSE, que solo pide la suya si lo requiere y no hay una vigente ni escrita allá.
   */
  const pideEfirma = (portal) =>
    (portal !== 'repse' || estado.requiere === true) &&
    (estado.efirmas[portal].reemplazando ||
      (!(portal !== 'idse' && estado.efirmaSat?.vigente) &&
        !(portal === 'repse' && efirmaEscrita(estado.efirmas.sat)) &&
        estado.accesos.every((a) => a.portal !== portal || estado.quitados.includes(a.id))))

  /** Portales con una e.firma escrita y a la vista: lo que se ocultó no se manda. */
  const efirmasPorGuardar = () =>
    Object.keys(estado.efirmas).filter(
      (portal) => pideEfirma(portal) && efirmaEscrita(estado.efirmas[portal]),
    )

  const hayCambios = computed(
    () =>
      repseCambio() ||
      imssCambio() ||
      satCambio() ||
      estado.quitados.length > 0 ||
      estado.registros.some(escrito) ||
      efirmasPorGuardar().length > 0,
  )

  const activos = (portal) =>
    estado.accesos.filter((a) => a.portal === portal && !estado.quitados.includes(a.id))

  /** La e.firma de Monitoreo SAT, que también usan el IMSS y el REPSE; null si no se tiene permiso para saberlo. */
  const situacionEfirma = () => {
    if (efirmaEscrita(estado.efirmas.sat)) return 'escrita'
    if (!leeRepse.value) return null
    if (!estado.efirmaSat) return 'falta'
    return estado.efirmaSat.vigente ? 'vigente' : 'vencida'
  }
  const SIN_EFIRMA = {
    falta: { etiqueta: 'Falta e.firma', tono: 'aviso' },
    vencida: { etiqueta: 'e.firma vencida', tono: 'error' },
  }

  const resumenDeAccesos = (portal) => {
    const accesos = activos(portal)
    if (accesos.length === 0) return { etiqueta: 'Sin capturar', tono: 'neutro' }
    return accesos.some((a) => a.estado === 'error')
      ? { etiqueta: 'No se guardó', tono: 'error' }
      : { etiqueta: 'Capturado', tono: 'exito' }
  }

  const RESUMENES = {
    sat: () => {
      const { descargarSat, efirmaSat } = estado
      const detalle = efirmaSat
        ? `${efirmaSat.vigente ? 'e.firma vigente hasta el' : 'La e.firma venció el'} ${fechaDePortal(efirmaSat.vence)}`
        : 'Constancia y opinión 32-D'
      if (!descargarSat) return { etiqueta: 'No se descarga', tono: 'neutro', detalle }
      return {
        ...(SIN_EFIRMA[situacionEfirma()] ?? { etiqueta: 'Se descarga', tono: 'exito' }),
        detalle,
      }
    },
    imss: () => {
      const detalle = 'Usa la e.firma de Monitoreo SAT'
      if (estado.descargarImss === null) return { etiqueta: 'Por definir', tono: 'aviso', detalle }
      if (!estado.descargarImss) return { etiqueta: 'No se descarga', tono: 'neutro', detalle }
      return {
        ...(SIN_EFIRMA[situacionEfirma()] ?? { etiqueta: 'Se descarga', tono: 'exito' }),
        detalle,
      }
    },
    repse: () => {
      const propia = activos('repse').length > 0 || efirmaEscrita(estado.efirmas.repse)
      const detalle = propia ? 'Usa su propia e.firma' : 'Usa la e.firma de Monitoreo SAT'
      if (estado.requiere === null) return { etiqueta: 'Por definir', tono: 'aviso', detalle }
      if (!estado.requiere) return { etiqueta: 'No requiere', tono: 'neutro', detalle }
      if (activos('repse').length > 0 && resumenDeAccesos('repse').tono === 'error')
        return { ...resumenDeAccesos('repse'), detalle }
      return {
        ...((!propia && SIN_EFIRMA[situacionEfirma()]) || { etiqueta: 'Requiere', tono: 'exito' }),
        detalle,
      }
    },
    infonavit: () => {
      const total = activos('infonavit').length
      return {
        ...resumenDeAccesos('infonavit'),
        detalle:
          total === 0
            ? 'Registros patronales'
            : `${total} ${total === 1 ? 'registro patronal' : 'registros patronales'}`,
      }
    },
    idse: () => ({ ...resumenDeAccesos('idse'), detalle: 'e.firma del representante legal' }),
  }
  /** Lo que dice el renglón de un portal sin abrirlo: `{ etiqueta, tono, detalle }`. */
  const resumenDe = (portal) => RESUMENES[portal]()

  const CAMBIO_DE = { sat: satCambio, imss: imssCambio, repse: repseCambio }
  const sinGuardar = (portal) =>
    Boolean(CAMBIO_DE[portal]?.()) ||
    efirmasPorGuardar().includes(portal) ||
    estado.accesos.some((a) => a.portal === portal && estado.quitados.includes(a.id)) ||
    (portal === 'infonavit' && estado.registros.some(escrito))

  /** El primer portal con un campo por corregir o, si no hay, el que el servidor rechazó. */
  const portalConFallo = computed(() => {
    const conError = Object.keys(estado.errores).map((campo) => campo.split('-')[0])
    return (
      PORTALES.find((p) => conError.includes(p === 'infonavit' ? 'registro' : p)) ?? estado.fallo
    )
  })

  const limpiar = () => {
    apertura += 1
    guardado.requiere = undefined
    guardado.descargarImss = undefined
    guardado.descargarSat = undefined
    guardado.efirmaSat = false
    Object.assign(estado, estadoInicial())
  }

  const cargarLlave = async () => {
    const mia = apertura
    estado.avisoLlave = ''
    if (!hayCifrado) {
      estado.avisoLlave = 'Para capturar accesos abre Delgrow Flow con https.'
      return
    }
    try {
      const llave = await servicio.obtenerLlavePublicaEfirma()
      if (mia === apertura) estado.llave = llave
    } catch (error) {
      if (mia !== apertura) return
      estado.avisoLlave =
        error?.codigoHttp === 503
          ? 'El equipo del motor aún no está conectado: no se pueden capturar accesos. Avisa a sistemas.'
          : (error?.mensaje ?? 'No se pudo consultar la llave del equipo del motor.')
    }
  }

  const cargarDatos = async (clienteId) => {
    const mia = apertura
    estado.cargando = true
    estado.errorCarga = ''
    try {
      // Al reintentar la carga, lo ya leído (y quizá cambiado) no se pisa.
      if (leeRepse.value && !guardado.efirmaSat) {
        const repse = await servicio.obtenerRepseDeCliente(clienteId)
        if (mia !== apertura) return
        if (puedeRepse.value) {
          estado.requiere = repse.requiere
          guardado.requiere = repse.requiere
        }
        estado.efirmaSat = repse.efirma_sat
        guardado.efirmaSat = true
      }
      if (puedeImss.value && !imssCargado.value) {
        const { requiere } = await servicio.obtenerDescargaImss(clienteId)
        if (mia !== apertura) return
        estado.descargarImss = requiere
        guardado.descargarImss = requiere
      }
      if (puedeEfirma.value && guardado.descargarSat === undefined) {
        const { descargar } = await servicio.obtenerDescargaSat(clienteId)
        if (mia !== apertura) return
        estado.descargarSat = descargar
        guardado.descargarSat = descargar
      }
      if (puedeEfirma.value) {
        const accesos = await servicio.listarAccesos(clienteId)
        if (mia === apertura) estado.accesos = accesos
      }
    } catch (error) {
      if (mia === apertura)
        estado.errorCarga = error?.mensaje ?? 'No se pudieron cargar los portales del cliente.'
    } finally {
      if (mia === apertura) estado.cargando = false
    }
  }

  /** Al abrir el diálogo. `clienteId` null es un alta. */
  const abrir = async (clienteId) => {
    limpiar()
    if (!visible.value) return
    if (!clienteId) {
      guardado.requiere = null
      guardado.efirmaSat = true
      if (puedeImss.value) guardado.descargarImss = null
      if (puedeEfirma.value) guardado.descargarSat = true
    }
    await Promise.all([
      clienteId ? cargarDatos(clienteId) : null,
      puedeEfirma.value ? cargarLlave() : null,
    ])
  }

  const agregarRegistro = (acceso) => {
    estado.registros.push({
      clave: `registro-${siguienteClave++}`,
      reemplaza: acceso?.id ?? null,
      identificador: acceso?.identificador ?? '',
      correo: acceso?.correo ?? '',
      contrasena: '',
    })
  }
  const descartarRegistro = (clave) => {
    estado.registros = estado.registros.filter((r) => r.clave !== clave)
  }
  const descartarEfirma = (portal) => {
    estado.efirmas[portal] = efirmaVacia()
  }
  const quitar = (id) => {
    estado.quitados.push(id)
    estado.registros = estado.registros.filter((r) => r.reemplaza !== id)
  }
  const deshacerQuitar = (id) => {
    estado.quitados = estado.quitados.filter((otro) => otro !== id)
  }

  /** @returns {boolean} Si lo escrito se puede guardar; deja los errores en `estado.errores`. */
  const validar = () => {
    const errores = {}
    const vistos = new Set()
    for (const r of estado.registros.filter(escrito)) {
      const identificador = normalizarRegistro(r.identificador)
      if (!REGISTRO_PATRONAL.test(identificador))
        errores[`${r.clave}-identificador`] = 'Escribe los 11 caracteres del registro patronal.'
      else if (vistos.has(identificador))
        errores[`${r.clave}-identificador`] = 'Ese registro patronal ya está en otro renglón.'
      else if (
        r.reemplaza === null &&
        estado.accesos.some(
          (a) =>
            a.portal === 'infonavit' &&
            a.identificador === identificador &&
            !estado.quitados.includes(a.id),
        )
      )
        errores[`${r.clave}-identificador`] =
          'Ese registro patronal ya está guardado: usa «Reemplazar».'
      vistos.add(identificador)
      if (!CORREO.test(r.correo.trim())) errores[`${r.clave}-correo`] = 'Escribe un correo válido.'
      if (!r.contrasena) errores[`${r.clave}-contrasena`] = 'Escribe la contraseña.'
    }
    for (const portal of efirmasPorGuardar()) {
      const { cer, key, contrasena } = estado.efirmas[portal]
      if (!cer) errores[`${portal}-cer`] = 'Selecciona el archivo .cer.'
      if (!key) errores[`${portal}-key`] = 'Selecciona el archivo .key.'
      if (!contrasena) errores[`${portal}-contrasena`] = 'Escribe la contraseña.'
    }
    estado.errores = errores
    return Object.keys(errores).length === 0
  }

  const cifrarParaElMotor = (datos, secreto) =>
    cifrar({ llavePublicaPem: estado.llave, texto: JSON.stringify({ ...datos, ...secreto }) })

  const guardarRegistro = async (clienteId, registro) => {
    const datos = {
      portal: 'infonavit',
      identificador: normalizarRegistro(registro.identificador),
      correo: registro.correo.trim(),
    }
    const cifrado = await cifrarParaElMotor(datos, { contrasena: registro.contrasena })
    await servicio.capturarAcceso(clienteId, { ...datos, ...cifrado })
    descartarRegistro(registro.clave)
  }

  const guardarEfirma = async (clienteId, portal) => {
    const { cer, key, contrasena } = estado.efirmas[portal]
    const [bytesCer, bytesKey] = await Promise.all([bytesDe(cer), bytesDe(key)])
    const rfc = rfcDeCertificado(bytesCer)
    // Que la del SAT o la del REPSE sea de este cliente lo comprueba el servidor, que conoce su RFC guardado.
    if (!rfc || (portal === 'idse' && !RFC_DE_PERSONA_FISICA.test(rfc))) {
      const mensaje =
        portal === 'idse'
          ? 'El .cer no es la e.firma de una persona física: usa la del representante legal.'
          : 'El .cer no es una e.firma válida: usa la de la empresa.'
      estado.errores = { [`${portal}-cer`]: mensaje }
      throw Object.assign(new Error(mensaje), { mensaje })
    }
    if (portal === 'sat') {
      // Va al buzón de Monitoreo SAT, que lleva su propio contrato (rebanada 133).
      const texto = JSON.stringify({ key_b64: aBase64(bytesKey), contrasena })
      const cifrado = await cifrar({ llavePublicaPem: estado.llave, texto })
      const solicitud = await servicio.crearSolicitudEfirma({
        cer_b64: aBase64(bytesCer),
        ...cifrado,
        cliente_id: clienteId,
      })
      estado.efirmaSat = { vence: solicitud.vence_efirma, vigente: true }
      descartarEfirma(portal)
      return
    }
    const datos = { portal, identificador: rfc }
    const cifrado = await cifrarParaElMotor(datos, { contrasena, key_b64: aBase64(bytesKey) })
    await servicio.capturarAcceso(clienteId, { ...datos, cer_b64: aBase64(bytesCer), ...cifrado })
    descartarEfirma(portal)
  }

  /**
   * Manda lo pendiente. Cada cosa que se guarda deja de estar pendiente: reintentar no la repite.
   * @throws El primer error del servidor; lo que falta sigue capturado.
   */
  const guardar = async (clienteId) => {
    if (!hayCambios.value) return
    let huboAccesos = false
    let enCurso = null
    estado.fallo = null
    try {
      if (repseCambio()) {
        enCurso = 'repse'
        const { requiere } = estado
        await servicio.fijarRequiereRepse(clienteId, requiere)
        guardado.requiere = requiere
      }
      if (imssCambio()) {
        enCurso = 'imss'
        const { descargarImss } = estado
        await servicio.fijarDescargaImss(clienteId, descargarImss)
        guardado.descargarImss = descargarImss
      }
      // Antes que la e.firma: al registrarse lanza la descarga, que ya debe respetar la elección.
      if (satCambio()) {
        enCurso = 'sat'
        const { descargarSat } = estado
        await servicio.fijarDescargaSat(clienteId, descargarSat)
        guardado.descargarSat = descargarSat
      }
      for (const id of [...estado.quitados]) {
        enCurso = estado.accesos.find((a) => a.id === id)?.portal ?? null
        try {
          await servicio.quitarAcceso(clienteId, id)
        } catch (error) {
          // Un 404 es que ya se había quitado: no debe atorar lo que falta.
          if (error?.codigoHttp !== 404) throw error
        }
        huboAccesos = true
        deshacerQuitar(id)
        estado.accesos = estado.accesos.filter((a) => a.id !== id)
      }
      const efirmas = efirmasPorGuardar()
      if (efirmas.includes('sat')) {
        enCurso = 'sat'
        await guardarEfirma(clienteId, 'sat')
      }
      if (efirmas.includes('repse')) {
        enCurso = 'repse'
        await guardarEfirma(clienteId, 'repse')
        huboAccesos = true
      }
      for (const registro of estado.registros.filter(escrito)) {
        enCurso = 'infonavit'
        await guardarRegistro(clienteId, registro)
        huboAccesos = true
      }
      if (efirmas.includes('idse')) {
        enCurso = 'idse'
        await guardarEfirma(clienteId, 'idse')
        huboAccesos = true
      }
    } catch (error) {
      estado.fallo = enCurso
      throw error
    } finally {
      // Para que lo ya guardado se vea; un fallo al releer no es un fallo del guardado.
      if (huboAccesos) {
        try {
          estado.accesos = await servicio.listarAccesos(clienteId)
        } catch {
          // Se queda la lista anterior.
        }
      }
    }
  }

  return {
    estado,
    puedeRepse,
    puedeEfirma,
    visible,
    accesosBloqueados,
    hayCambios,
    repseCargado,
    imssCargado,
    satCargado,
    pideEfirma,
    resumenDe,
    sinGuardar,
    portalConFallo,
    efirmaEscrita: (portal) => efirmaEscrita(estado.efirmas[portal]),
    abrir,
    limpiar,
    cargarDatos,
    cargarLlave,
    agregarRegistro,
    descartarRegistro,
    descartarEfirma,
    quitar,
    deshacerQuitar,
    validar,
    guardar,
  }
}
