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
