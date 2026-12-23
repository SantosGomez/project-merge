// Imagen de la firma de un permiso (rebanada 160). Funciones puras: el lienzo de salida se puede inyectar.

/** Tamaño fijo del PNG que se envía, sin importar la pantalla: queda muy por debajo del tope del servidor. */
export const ANCHO_FIRMA = 480
export const ALTO_FIRMA = 160

/** Dónde dibujar un lienzo de `ancho` × `alto` para que quepa completo y centrado, sin deformarse. */
export const encajeDeFirma = (ancho, alto) => {
  const escala = Math.min(ANCHO_FIRMA / ancho, ALTO_FIRMA / alto)
  const w = Math.round(ancho * escala)
  const h = Math.round(alto * escala)
  return {
    x: Math.round((ANCHO_FIRMA - w) / 2),
    y: Math.round((ALTO_FIRMA - h) / 2),
    ancho: w,
    alto: h,
  }
}

/** @returns {string} La firma del lienzo como data URL PNG de tamaño fijo. */
export const firmaComoPng = (lienzo, crearCanvas = () => document.createElement('canvas')) => {
  const salida = crearCanvas()
  salida.width = ANCHO_FIRMA
  salida.height = ALTO_FIRMA
  const { x, y, ancho, alto } = encajeDeFirma(lienzo.width, lienzo.height)
  salida.getContext('2d').drawImage(lienzo, x, y, ancho, alto)
  return salida.toDataURL('image/png')
}

/** ¿La firma llega más allá del ancho actual del recuadro? `ancho` 0 es un recuadro oculto: no la recorta. */
export const firmaRecortada = (alcance, ancho) => ancho > 0 && alcance > ancho
