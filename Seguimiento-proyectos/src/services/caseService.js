// Servicio de casos del contador autenticado (RF-15, RF-18 a RF-22, RF-27 a RF-31, RF-36).
// Sin Vue, sin Quasar y sin stores; la api se puede inyectar en pruebas.
//
// Traducción: las pantallas usan códigos internos (`pendiente`, `alta`, ...) y
// el backend usa `Pendiente`, `Alta`, ... Las funciones de actualización aceptan
// el código interno (contrato del plan) y también la forma del backend, por si
// la pantalla ya tradujo antes de llamar; cualquier otro valor produce un error
// de tres partes sin llegar a enviar la petición.
// Las respuestas se traducen con `casoDeBackend`; si no se pueden traducir, se
// lanza el error de tres partes (valor desconocido = respuesta inesperada).

import {
  ESTADOS_ERROR,
  api as apiPorDefecto,
  crearErrorFrontend,
  crearErrorInesperado,
} from './api.js'
import {
  casoDeBackend,
  estadoABackend,
  estadoDeBackend,
  prioridadABackend,
  prioridadDeBackend,
} from '../utils/traduccionBackend.js'
import { fechaADominioBackend } from '../utils/fechasCaso.js'

// Acepta el código interno y la forma del backend; null si no es válido.
const aFormaBackend = (valor, aBackend, deBackend) => {
  const traducido = aBackend(valor)
  if (traducido !== null) {
    return traducido
  }
  return deBackend(valor) === null ? null : valor
}

const prioridadParaEnviar = (prioridad) =>
  aFormaBackend(prioridad, prioridadABackend, prioridadDeBackend)

const estadoParaEnviar = (estado) => aFormaBackend(estado, estadoABackend, estadoDeBackend)

// Lee el caso de la respuesta o lanza el error de tres partes.
const leerCaso = (datos, sobreQue) => {
  const caso = casoDeBackend(datos && datos.caso)
  if (caso === null) {
    throw crearErrorInesperado(sobreQue)
  }
  return caso
}

const errorDePrioridadInvalida = () =>
  crearErrorFrontend(
    ESTADOS_ERROR.DATOS_INVALIDOS,
    'La prioridad no es válida',
    'la prioridad del caso',
    'Elige una prioridad válida: Alta, Media o Baja',
  )

const errorDeEstadoInvalido = () =>
  crearErrorFrontend(
    ESTADOS_ERROR.DATOS_INVALIDOS,
    'El estado no es válido',
    'el estado del caso',
    'Usa uno de estos: Pendiente, En proceso, Finalizado',
  )

const errorDeFechaInvalida = () =>
  crearErrorFrontend(
    ESTADOS_ERROR.DATOS_INVALIDOS,
    'La fecha de inicio no es válida',
    'la fecha de inicio del caso',
    'Usa una fecha real con formato DD-MM-AAAA',
  )

const errorDeVencimientoInvalido = () =>
  crearErrorFrontend(
    ESTADOS_ERROR.DATOS_INVALIDOS,
    'La fecha de vencimiento no es válida',
    'la fecha de vencimiento del caso',
    'Usa una fecha real con formato DD-MM-AAAA',
  )

/**
 * Crea el servicio de casos con api inyectable.
 * @param {Object} [opciones] - inyección para pruebas.
 * @param {Object} [opciones.api] - instancia de axios (o api falsa).
 * @returns {Object} funciones del servicio de casos.
 */
export const crearCaseService = (opciones = {}) => {
  const api = opciones.api ?? apiPorDefecto

  /**
   * GET /casos/mis-casos: casos del contador autenticado, ya traducidos (RF-15, RF-27).
   * @returns {Promise<Array<Object>>}
   */
  const getMisCasos = async () => {
    const { data } = await api.get('/casos/mis-casos')
    const casos = data && data.casos
    if (!Array.isArray(casos)) {
      throw crearErrorInesperado('la lista de casos')
    }
    return casos.map((caso) => {
      const traducido = casoDeBackend(caso)
      if (traducido === null) {
        throw crearErrorInesperado('los casos del contador')
      }
      return traducido
    })
  }

  /**
   * Cuerpo de un caso nuevo para la API (registro del contador o asignación del administrador).
   * @returns {Object} cuerpo con la prioridad y las fechas en la forma del backend.
   */
  const cuerpoDeCasoNuevo = (
    clienteId,
    prioridad,
    fechaInicio,
    descripcion,
    observaciones,
    importante,
    fechaVencimiento,
  ) => {
    const prioridadBackend = prioridadParaEnviar(prioridad)
    if (prioridadBackend === null) {
      throw errorDePrioridadInvalida()
    }

    // Cuerpo base: cliente del catálogo (id) y prioridad (siempre enviados)
    const cuerpo = { cliente_id: clienteId, prioridad: prioridadBackend }

    // Campos opcionales: solo se envían si vienen definidos.
    // La fecha se traduce aquí (único lugar): el formulario usa DD-MM-AAAA y la API AAAA-MM-DD.
    if (fechaInicio !== undefined) {
      const fechaBackend = fechaADominioBackend(fechaInicio)
      if (fechaBackend === null) {
        throw errorDeFechaInvalida()
      }
      cuerpo.fecha_inicio = fechaBackend
    }
    if (fechaVencimiento !== undefined) {
      const vencimientoBackend = fechaADominioBackend(fechaVencimiento)
      if (vencimientoBackend === null) {
        throw errorDeVencimientoInvalido()
      }
      cuerpo.fecha_vencimiento = vencimientoBackend
    }
    if (descripcion !== undefined) cuerpo.descripcion = descripcion
    if (observaciones !== undefined) cuerpo.observaciones = observaciones
    if (typeof importante === 'boolean') cuerpo.importante = importante

    return cuerpo
  }

  /**
   * POST /casos: registra un caso con `cliente_id` (cliente del catálogo) y `prioridad` (RF-18 a RF-21).
   * @param {number} clienteId - id del cliente elegido en el selector.
   * @param {string} prioridad - código interno (`alta`) o forma del backend (`Alta`).
   * @param {string} [fechaVencimiento] - vencimiento en DD-MM-AAAA (séptimo argumento, tras importante).
   * @returns {Promise<Object>} caso registrado con estado `pendiente`.
   */
  const crearCaso = async (...datosDelCaso) => {
    const { data } = await api.post('/casos', cuerpoDeCasoNuevo(...datosDelCaso))
    return leerCaso(data, 'el caso registrado')
  }

  /**
   * POST /contadores/:id/casos: el administrador registra un caso a nombre de un contador.
   * El backend avisa al contador. Mismos datos y en el mismo orden que `crearCaso`.
   * @param {number} contadorId - contador que atenderá el caso.
   * @returns {Promise<Object>} caso asignado, ya traducido.
   */
  const asignarCaso = async (contadorId, ...datosDelCaso) => {
    const { data } = await api.post(
      `/contadores/${contadorId}/casos`,
      cuerpoDeCasoNuevo(...datosDelCaso),
    )
    return leerCaso(data, 'el caso asignado')
  }

  /**
   * PATCH /casos/:id: edita un caso propio. Solo se envían los campos editables que vengan
   * informados: estado, prioridad, cliente_id, fecha_inicio y fecha_vencimiento (DD-MM-AAAA), descripcion, observaciones e importante.
   * Cualquier otra clave se ignora; si no queda ningún cambio, no se llama al backend.
   * @param {number|string} id - identificador del caso.
   * @param {{ estado?: string, prioridad?: string, cliente_id?: number, fecha_inicio?: string, fecha_vencimiento?: string,
   *   descripcion?: string, observaciones?: string }} cambios
   * @returns {Promise<Object>} caso actualizado, ya traducido.
   */
  const actualizarCaso = async (id, cambios = {}) => {
    const {
      estado,
      prioridad,
      cliente_id: clienteId,
      fecha_inicio: fechaInicio,
      fecha_vencimiento: fechaVencimiento,
      descripcion,
      observaciones,
      importante,
    } = cambios
    const cuerpo = {}

    if (estado !== undefined) {
      const estadoBackend = estadoParaEnviar(estado)
      if (estadoBackend === null) {
        throw errorDeEstadoInvalido()
      }
      cuerpo.estado = estadoBackend
    }

    if (prioridad !== undefined) {
      const prioridadBackend = prioridadParaEnviar(prioridad)
      if (prioridadBackend === null) {
        throw errorDePrioridadInvalida()
      }
      cuerpo.prioridad = prioridadBackend
    }

    if (fechaInicio !== undefined) {
      const fechaBackend = fechaADominioBackend(fechaInicio)
      if (fechaBackend === null) {
        throw errorDeFechaInvalida()
      }
      cuerpo.fecha_inicio = fechaBackend
    }

    if (fechaVencimiento !== undefined) {
      const vencimientoBackend = fechaADominioBackend(fechaVencimiento)
      if (vencimientoBackend === null) {
        throw errorDeVencimientoInvalido()
      }
      cuerpo.fecha_vencimiento = vencimientoBackend
    }

    if (clienteId !== undefined) cuerpo.cliente_id = clienteId
    if (descripcion !== undefined) cuerpo.descripcion = descripcion
    if (observaciones !== undefined) cuerpo.observaciones = observaciones
    if (typeof importante === 'boolean') cuerpo.importante = importante

    if (Object.keys(cuerpo).length === 0) {
      throw crearErrorFrontend(
        ESTADOS_ERROR.DATOS_INVALIDOS,
        'No se indicó qué cambiar del caso',
        'el caso a actualizar',
        'Cambie al menos un dato del caso antes de guardar',
      )
    }

    const { data } = await api.patch(`/casos/${id}`, cuerpo)
    return leerCaso(data, 'el caso actualizado')
  }

  /**
   * El administrador cambia la prioridad del caso de un contador (PATCH /casos/:id/prioridad).
   * El backend avisa al dueño del caso; el vencimiento no cambia (lo decide el contador).
   * @param {number} id - caso.
   * @param {string} prioridad - 'alta' | 'media' | 'baja'.
   * @returns {Promise<Object>} caso actualizado, ya traducido.
   */
  const cambiarPrioridadComoAdmin = async (id, prioridad) => {
    const prioridadBackend = prioridadParaEnviar(prioridad)
    if (prioridadBackend === null) {
      throw errorDePrioridadInvalida()
    }

    const { data } = await api.patch(`/casos/${id}/prioridad`, { prioridad: prioridadBackend })
    return leerCaso(data, 'el caso con la prioridad nueva')
  }

  /**
   * El contador pasa un caso a él mismo o a uno de sus auxiliares (PATCH /casos/:id/responsable).
   * El backend avisa a quien lo recibe y a quien lo pierde; solo cambia el dueño.
   * @param {number|string} id - caso.
   * @param {number} responsableId - nueva persona responsable.
   * @returns {Promise<Object>} caso actualizado, ya traducido.
   */
  const pasarCaso = async (id, responsableId) => {
    const { data } = await api.patch(`/casos/${id}/responsable`, { responsable_id: responsableId })
    return leerCaso(data, 'el caso pasado')
  }

  return {
    getMisCasos,
    crearCaso,
    asignarCaso,
    actualizarCaso,
    cambiarPrioridadComoAdmin,
    pasarCaso,
  }
}

// Servicio por defecto con la instancia de axios real.
const servicioPorDefecto = crearCaseService()

export const getMisCasos = servicioPorDefecto.getMisCasos
export const crearCaso = servicioPorDefecto.crearCaso
export const asignarCaso = servicioPorDefecto.asignarCaso
export const actualizarCaso = servicioPorDefecto.actualizarCaso
export const cambiarPrioridadComoAdmin = servicioPorDefecto.cambiarPrioridadComoAdmin
export const pasarCaso = servicioPorDefecto.pasarCaso
