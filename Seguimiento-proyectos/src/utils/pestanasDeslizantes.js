/*
 * Píldora deslizante para un `q-tabs`: `v-pestanas-deslizantes` (junto con la clase global
 * `pestanas-deslizantes` de `app.scss`) agrega detrás de las pestañas dos capas: las barras (una
 * arriba y otra abajo), que siempre marcan la pestaña activa (`.q-tab--active`), y el fondo, que con
 * mouse se asoma bajo la pestaña de debajo del puntero y vuelve a la activa al salir. Las dos se
 * deslizan al cambiar de pestaña. El `q-tabs`
 * conserva su teclado, su accesibilidad y su desplazamiento horizontal: la píldora va dentro de
 * `.q-tabs__content`, así se desplaza con las pestañas. La animación es de CSS (`left`/`width`) y se
 * apaga con «reducir movimiento».
 */

const px = (valor) => `${Math.round(valor)}px`

/**
 * Posición de la píldora para una pestaña.
 * @param {{ offsetLeft: number, offsetWidth: number } | null} pestana - elemento `.q-tab`.
 * @returns {{ left: number, width: number } | null} null si no hay pestaña o está oculta.
 */
export const posicionDePildora = (pestana) => {
  if (!pestana || pestana.offsetWidth <= 0) return null
  return { left: pestana.offsetLeft, width: pestana.offsetWidth }
}

/**
 * Pestaña bajo la que va la píldora: la que tiene el mouse encima o, si no hay, la activa.
 * @param {{ activa: *, bajoElMouse: * }} pestanas
 * @returns {*} la pestaña destino.
 */
export const destinoDePildora = ({ activa, bajoElMouse }) => bajoElMouse ?? activa

/**
 * Posiciones del fondo (sigue al mouse) y de las barras (siempre en la activa, nunca desaparecen).
 * @param {{ activa: *, bajoElMouse: * }} pestanas - elementos `.q-tab`.
 * @returns {{ fondo: { left: number, width: number } | null, barras: { left: number, width: number } | null }}
 */
export const posicionesDePestanas = ({ activa, bajoElMouse }) => ({
  fondo: posicionDePildora(destinoDePildora({ activa, bajoElMouse })),
  barras: posicionDePildora(activa),
})

const crearCapa = (clase) => {
  const capa = document.createElement('span')
  capa.className = clase
  capa.setAttribute('aria-hidden', 'true')
  return capa
}

const ubicar = (capa, posicion) => {
  capa.style.left = px(posicion.left)
  capa.style.width = px(posicion.width)
}

export const vPestanasDeslizantes = {
  mounted(el) {
    const contenido = el.querySelector('.q-tabs__content')
    if (!contenido) return

    const pildora = crearCapa('pestanas-deslizantes__pildora')
    const barras = crearCapa('pestanas-deslizantes__barras')
    contenido.prepend(pildora, barras)

    let bajoElMouse = null
    let cuadro = 0

    const colocar = () => {
      const activa = contenido.querySelector('.q-tab--active')
      const { fondo, barras: posicionBarras } = posicionesDePestanas({ activa, bajoElMouse })
      if (!fondo || !posicionBarras) {
        el.classList.remove('pestanas-deslizantes--colocada')
        return
      }
      ubicar(pildora, fondo)
      ubicar(barras, posicionBarras)
      pildora.classList.toggle(
        'pestanas-deslizantes__pildora--vista-previa',
        bajoElMouse !== null && bajoElMouse !== activa,
      )
      if (!el.classList.contains('pestanas-deslizantes--colocada')) {
        el.classList.add('pestanas-deslizantes--colocada')
        // La primera vez se coloca sin animar; desde el siguiente cuadro ya se desliza.
        cuadro = requestAnimationFrame(() => el.classList.add('pestanas-deslizantes--animada'))
      }
    }

    // Se observa el contenido, no la raíz: las clases que se ponen en la raíz no vuelven a disparar esto.
    const alCambiar = new MutationObserver(colocar)
    alCambiar.observe(contenido, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class'],
    })
    const alRedimensionar =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(colocar)
    alRedimensionar?.observe(contenido)

    const alEntrar = (evento) => {
      if (evento.pointerType !== 'mouse') return
      const pestana = evento.target.closest('.q-tab')
      if (!pestana || pestana === bajoElMouse) return
      bajoElMouse = pestana
      colocar()
    }
    const alSalir = () => {
      if (bajoElMouse === null) return
      bajoElMouse = null
      colocar()
    }
    contenido.addEventListener('pointerover', alEntrar)
    contenido.addEventListener('pointerleave', alSalir)

    colocar()

    el._pestanasDeslizantes = () => {
      alCambiar.disconnect()
      alRedimensionar?.disconnect()
      cancelAnimationFrame(cuadro)
      contenido.removeEventListener('pointerover', alEntrar)
      contenido.removeEventListener('pointerleave', alSalir)
      pildora.remove()
      barras.remove()
      el.classList.remove('pestanas-deslizantes--colocada', 'pestanas-deslizantes--animada')
    }
  },
  unmounted(el) {
    el._pestanasDeslizantes?.()
    delete el._pestanasDeslizantes
  },
}
