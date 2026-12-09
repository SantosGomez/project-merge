/**
 * Textos y medidas de la pantalla «Resumen» del administrador (rebanada 97).
 * Función pura: sin Vue ni Quasar.
 */

/** Motivo por el que un documento requiere atención, en una frase para el administrador. */
export const textoDelMotivo = ({ motivo, dias }) => {
  if (motivo === 'VENCIDO') return `Venció hace ${dias} ${dias === 1 ? 'día' : 'días'}`
  if (motivo === 'ATORADO') {
    return `Lleva ${dias} ${dias === 1 ? 'día hábil' : 'días hábiles'} en Recepcionado sin entregarse al contador`
  }
  if (motivo === 'SIN_ENTREGAR_CLIENTE') return 'Completado, pero aún no se entrega al cliente'
  return ''
}

/** Ancho de una barra (0 a 100) respecto de la barra más larga. */
export const porcentajeDeBarra = (valor, maximo) =>
  maximo > 0 ? Math.min(100, Math.round((valor / maximo) * 100)) : 0

/** Promedio de días con coma decimal; sin datos nunca se muestra 0 ni NaN. */
export const textoDePromedio = (dias) => {
  if (dias === null || dias === undefined || Number.isNaN(dias)) return 'Sin datos aún'
  return `${String(dias).replace('.', ',')} ${dias === 1 ? 'día' : 'días'}`
}

const ETAPAS = {
  RECEPCION_A_CONTADOR: {
    titulo: 'Recepción → contador',
    ayuda: 'Días desde que se recibe el documento hasta que se entrega al contador',
  },
  CONTADOR_A_COMPLETADO: {
    titulo: 'Contador → completado',
    ayuda: 'Días desde que el contador recibe el documento hasta que lo completa',
  },
  COMPLETADO_A_CLIENTE: {
    titulo: 'Completado → cliente',
    ayuda: 'Días desde que el trabajo se completa hasta que se entrega al cliente',
  },
}

export const etapaDeTiempo = (clave) => ETAPAS[clave] ?? { titulo: clave, ayuda: '' }

const VIAS = { PRESENCIAL: 'Presencial', CORREO: 'Correo', DIGITAL: 'Digital', OTRO: 'Otra' }

export const nombreDeVia = (via) => VIAS[via] ?? via
