// Pase de salida (rebanada 156): los datos del papel a partir de una solicitud. Funciones puras.

import { OPCIONES_MOTIVO, resumenDePeriodo, textoDeDuracion } from './solicitudes.js'
import { fechaParaFormulario } from '../../../utils/fechasCaso.js'

const VACIO = '—'

/** El pase solo existe para los permisos aprobados, no para las vacaciones. */
export const puedeDescargarPase = (solicitud) =>
  solicitud.tipo !== 'vacaciones' && solicitud.estado === 'aprobada'

const constancia = (verbo, quien, cuando) =>
  cuando ? `${verbo}${quien ? ` por ${quien}` : ''} el ${fechaParaFormulario(cuando)}` : ''

/**
 * @param {Object} solicitud - El pase de la API (o una solicitud).
 * @returns {Object} Todo lo que se pinta en el pase, en texto; lo que falta sale como «—».
 */
export const datosDelPase = (solicitud) => {
  const porHoras = !!solicitud.hora_inicio
  const {
    reposicion_fecha: dia,
    reposicion_hora_inicio: desde,
    reposicion_hora_fin: hasta,
  } = solicitud
  return {
    nombre: solicitud.nombre || solicitud.nombre_solicitante || VACIO,
    fecha: resumenDePeriodo(solicitud),
    area: solicitud.area || VACIO,
    horaSalida: porHoras ? solicitud.hora_inicio : VACIO,
    horaRetorno: porHoras ? solicitud.hora_fin : VACIO,
    tiempoAusencia: porHoras
      ? textoDeDuracion(solicitud.hora_inicio, solicitud.hora_fin) || VACIO
      : 'Día completo',
    motivos: OPCIONES_MOTIVO.map((m) => ({
      etiqueta: m.label,
      elegido: m.value === solicitud.tipo_motivo,
    })),
    descripcion: solicitud.motivo || VACIO,
    reposicion: dia
      ? {
          fecha: fechaParaFormulario(dia),
          horario: `de ${desde} a ${hasta}`,
          total: textoDeDuracion(desde, hasta) || VACIO,
        }
      : null,
    firmas: [
      { titulo: 'Empleado', constancia: constancia('Solicitada', '', solicitud.creado_en) },
      {
        titulo: 'Encargado de área',
        constancia: solicitud.nombre_encargado
          ? constancia('Autorizada', solicitud.nombre_encargado, solicitud.encargado_resuelto_en)
          : '',
      },
      {
        titulo: 'Encargado de RRHH',
        constancia: constancia('Autorizada', solicitud.nombre_resuelto_por, solicitud.resuelto_en),
      },
    ],
  }
}
