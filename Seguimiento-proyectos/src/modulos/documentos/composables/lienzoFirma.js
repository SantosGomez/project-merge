// Cálculos y fábrica del lienzo de firma. `medidasDelLienzo` y `posicionEnLienzo` no tocan el DOM;
// `crearLienzoFirma` sí, pero recibe el observador y la densidad de píxeles inyectables para poder
// probarla en `node --test` con dobles.

/**
 * Tamaño interno del lienzo (en píxeles del dispositivo) a partir de su tamaño en
 * pantalla. Un `dpr` inválido o ausente cuenta como 1.
 */
export function medidasDelLienzo({ anchoCss, altoCss, dpr }) {
  const escala = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  return {
    ancho: Math.round(anchoCss * escala),
    alto: Math.round(altoCss * escala),
    escala,
  }
}

/** Posición del puntero en coordenadas CSS relativas a la esquina del lienzo. */
export function posicionEnLienzo(rect, evento) {
  return { x: evento.clientX - rect.left, y: evento.clientY - rect.top }
}

/**
 * Tinta de la firma tomada de la paleta que Quasar publica en `:root`: el color primario y, si
 * faltara, el texto de `$dg-colores`. Recibe el estilo ya calculado para poder probarla.
 */
export function tintaDePaleta(estilo) {
  return (
    estilo.getPropertyValue('--q-primary').trim() || estilo.getPropertyValue('--dg-texto').trim()
  )
}

/**
 * Lienzo de firma con trazos guardados en coordenadas CSS para repintarlos cuando cambia el
 * tamaño (giro de pantalla, ajuste de columnas) sin perder la firma. Un toque sin movimiento deja
 * un punto y el segundo dedo no escribe.
 *
 * `canvas` y `vacia` son refs de Vue; `tinta` devuelve el color del trazo; `alDibujar` se llama al
 * empezar a firmar (para quitar un error de campo). `Observador` y `leerDpr` se inyectan en las
 * pruebas.
 */
export function crearLienzoFirma({
  canvas,
  vacia,
  alDibujar,
  tinta,
  Observador = globalThis.ResizeObserver,
  leerDpr = () => globalThis.window?.devicePixelRatio ?? 1,
}) {
  let ctx = null
  let trazos = []
  let trazoActual = null
  let punteroActivo = null

  const pintarTrazo = (puntos) => {
    if (puntos.length === 1) {
      // Un toque sin movimiento: un punto del grosor de la línea
      ctx.beginPath()
      ctx.arc(puntos[0].x, puntos[0].y, ctx.lineWidth / 2, 0, Math.PI * 2)
      ctx.fillStyle = ctx.strokeStyle
      ctx.fill()
      return
    }
    ctx.beginPath()
    ctx.moveTo(puntos[0].x, puntos[0].y)
    for (const p of puntos.slice(1)) ctx.lineTo(p.x, p.y)
    ctx.stroke()
  }

  const repintar = () => {
    if (!ctx || !canvas.value) return
    ctx.clearRect(0, 0, canvas.value.width, canvas.value.height)
    trazos.forEach(pintarTrazo)
  }

  const ajustar = () => {
    const elemento = canvas.value
    if (!elemento) return
    const medidas = medidasDelLienzo({
      anchoCss: elemento.clientWidth,
      altoCss: elemento.clientHeight,
      dpr: leerDpr(),
    })
    if (medidas.ancho === 0 || medidas.alto === 0) return
    elemento.width = medidas.ancho
    elemento.height = medidas.alto
    ctx.setTransform(medidas.escala, 0, 0, medidas.escala, 0, 0)
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = typeof tinta === 'function' ? tinta() : tinta
    repintar()
  }

  const iniciar = () => {
    const elemento = canvas.value
    if (!elemento || !Observador) return null
    ctx = elemento.getContext('2d')
    ajustar()
    const observador = new Observador(ajustar)
    observador.observe(elemento)
    return observador
  }

  const posicion = (evento) => posicionEnLienzo(canvas.value.getBoundingClientRect(), evento)

  const empezar = (evento) => {
    if (evento.pointerType === 'mouse' && evento.button !== 0) return
    // Segundo dedo o segundo lápiz: solo escribe el puntero principal.
    if (evento.pointerType !== 'mouse' && evento.isPrimary === false) return
    try {
      canvas.value.setPointerCapture(evento.pointerId)
    } catch {
      // El puntero ya no está activo: el trazo se dibuja igual, solo sin captura.
    }
    punteroActivo = evento.pointerId
    trazoActual = [posicion(evento)]
    trazos.push(trazoActual)
    vacia.value = false
    alDibujar?.()
    pintarTrazo(trazoActual)
  }

  // Los movimientos y la liberación de otro dedo no deben dibujar ni cortar el trazo en curso.
  const esDeOtroPuntero = (evento) =>
    evento?.pointerId !== undefined && punteroActivo !== null && evento.pointerId !== punteroActivo

  const dibujar = (evento) => {
    if (!trazoActual || esDeOtroPuntero(evento)) return
    const anterior = trazoActual[trazoActual.length - 1]
    const actual = posicion(evento)
    trazoActual.push(actual)
    // El primer segmento reemplaza al punto inicial: se repinta el trazo entero
    if (trazoActual.length === 2) {
      repintar()
    } else {
      ctx.beginPath()
      ctx.moveTo(anterior.x, anterior.y)
      ctx.lineTo(actual.x, actual.y)
      ctx.stroke()
    }
  }

  const terminar = (evento) => {
    if (esDeOtroPuntero(evento)) return
    trazoActual = null
    punteroActivo = null
  }

  const limpiar = () => {
    trazos = []
    trazoActual = null
    punteroActivo = null
    vacia.value = true
    if (ctx && canvas.value) ctx.clearRect(0, 0, canvas.value.width, canvas.value.height)
  }

  return { iniciar, empezar, dibujar, terminar, limpiar }
}
