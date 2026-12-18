// Qué hacer cuando el navegador ya tiene lista una versión nueva de la app (service worker actualizado).
// Al abrir la app se recarga sola, para que la persona use la versión nueva y vea su anuncio desde el primer momento.
// Si la versión llega cuando ya lleva rato trabajando, solo se avisa: recargar a mitad de un formulario perdería lo capturado.

/** Tiempo desde que abrió la app en el que todavía se recarga sin preguntar. */
export const VENTANA_RECARGA_MS = 15000

/** Si ya se recargó hace menos que esto, no se vuelve a recargar (evita recargas en cadena). */
export const PAUSA_ENTRE_RECARGAS_MS = 60000

/**
 * @param {{ msDesdeCarga: number, msDesdeUltimaRecarga: number|null }} datos
 * @returns {'recargar'|'avisar'}
 */
export const accionAlActualizar = ({ msDesdeCarga, msDesdeUltimaRecarga }) => {
  if (msDesdeUltimaRecarga !== null && msDesdeUltimaRecarga < PAUSA_ENTRE_RECARGAS_MS)
    return 'avisar'
  return msDesdeCarga <= VENTANA_RECARGA_MS ? 'recargar' : 'avisar'
}
