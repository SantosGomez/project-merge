/*
 * Píldora deslizante para un `q-tabs`: `v-pestanas-deslizantes` (junto con la clase global
 * `pestanas-deslizantes` de `app.scss`) agrega detrás de las pestañas una píldora con una barra arriba
 * y otra abajo. Se coloca bajo la pestaña activa (`.q-tab--active`), se desliza al cambiar y, con
 * mouse, sigue a la pestaña que está debajo del puntero y vuelve a la activa al salir. El `q-tabs`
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

export const vPestanasDeslizantes = {
  mounted(el) {
    const contenido = el.querySelector('.q-tabs__content')
    if (!contenido) return

    const pildora = document.createElement('span')
    pildora.className = 'pestanas-deslizantes__pildora'
    pildora.setAttribute('aria-hidden', 'true')
    contenido.prepend(pildora)

    let bajoElMouse = null
    let cuadro = 0

    const colocar = () => {
      const activa = contenido.querySelector('.q-tab--active')
      const posicion = posicionDePildora(destinoDePildora({ activa, bajoElMouse }))
      if (!posicion) {
        el.classList.remove('pestanas-deslizantes--colocada')
        return
      }
      pildora.style.left = px(posicion.left)
      pildora.style.width = px(posicion.width)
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
      el.classList.remove('pestanas-deslizantes--colocada', 'pestanas-deslizantes--animada')
    }
  },
  unmounted(el) {
    el._pestanasDeslizantes?.()
    delete el._pestanasDeslizantes
  },
}
