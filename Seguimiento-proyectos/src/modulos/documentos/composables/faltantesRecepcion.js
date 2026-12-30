/**
 * Texto que dice, junto a «Registrar y generar acuse», qué campos hay que revisar.
 * Función pura: sin imports de Vue ni de Quasar, para que `node --test` la cargue sin dependencias.
 * @param {string[]} etiquetas Etiquetas de los campos con error, en el orden del formulario;
 *   se les quita el asterisco de obligatorio.
 * @returns {string} Cadena vacía si no falta nada.
 */
export const textoFaltantes = (etiquetas) => {
  if (etiquetas.length === 0) return ''
  const nombres = etiquetas.map((etiqueta) => etiqueta.replace(/\s*\*$/, ''))
  const cuantos = nombres.length === 1 ? '1 dato' : `${nombres.length} datos`
  return `Revisa ${cuantos} antes de registrar: ${nombres.join(', ')}.`
}
