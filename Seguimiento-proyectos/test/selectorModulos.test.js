// Selector de módulos (rebanada 52b): botón «Ajustes» solo para administrador, sistemas y
// recepcionista, tarjetas apagadas con aviso cuando no hay acceso y estilos sin valores sueltos.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

describe('Selector de módulos: botón «Ajustes»', () => {
  const pagina = leer('../src/pages/ModulosPage.vue')

  it('solo se muestra a quien puede abrir Ajustes y lleva texto, tooltip y aria-label', () => {
    const inicio = pagina.indexOf('class="boton-ajustes')
    assert.ok(inicio >= 0, 'falta el botón')
    const boton = pagina.slice(
      pagina.lastIndexOf('<q-btn', inicio),
      pagina.indexOf('</q-btn>', inicio),
    )
    assert.match(boton, /v-if="veAjustes"/)
    assert.match(boton, /aria-label="Ajustes"/)
    assert.match(boton, /@click="abrirAjustes"/)
    assert.match(boton, /<span class="boton-ajustes__texto">Ajustes<\/span>/)
    assert.match(boton, /<q-tooltip>Usuarios y clientes del despacho<\/q-tooltip>/)
    assert.match(
      pagina,
      /const veAjustes = computed\(\(\) => puedeAbrirAjustes\(session\.rol, session\)\)/,
    )
  })

  it('abrirAjustes está definida y navega a la ruta ajustes', () => {
    assert.match(
      pagina,
      /const abrirAjustes = \(\) => \{?[^}]*router\.push\(\{ name: 'ajustes' \}\)/s,
    )
  })

  it('conserva el estilo del usuario: círculo de 45 px que se expande al pasar el mouse, como «Cerrar sesión»', () => {
    assert.match(pagina, /\.boton-ajustes \{[^}]*width: 45px;[^}]*border-radius: 50%/s)
    assert.match(pagina, /\.boton-ajustes__texto \{[^}]*width: 0;[^}]*opacity: 0/s)
    assert.match(
      pagina,
      /\.boton-ajustes:hover,\s*\.boton-ajustes:focus-visible \{[^}]*width: 168px;[^}]*border-radius: 40px/s,
    )
    // En pantallas táctiles no hay hover: ahí el botón se ve abierto, con su texto.
    const tactil = pagina.slice(pagina.indexOf('@media (hover: none)'))
    assert.match(tactil, /\.boton-ajustes \{[^}]*width: 168px/s)
    assert.match(tactil, /\.boton-ajustes__texto \{[^}]*opacity: 1/s)
  })

  it('el fondo del botón «Ajustes» es transparente a propósito (decisión del usuario)', () => {
    // Antes salía transparente por accidente: usaba var(--q-error), que Quasar no define.
    assert.match(pagina, /\.boton-ajustes \{[^}]*background-color: transparent;/s)
    assert.doesNotMatch(pagina, /var\(--q-error\)/, 'Quasar no define --q-error')
  })

  it('el CSS usa solo variables de la paleta que existen y el movimiento reducido tiene todas sus comas', () => {
    // Toda variable --dg-* de la página debe existir: un color de la paleta $dg-colores (que app.scss
    // publica como --dg-{nombre}) o una variable definida en app.scss. Una inexistente deja el estilo sin efecto.
    const variables = leer('../src/css/quasar.variables.scss')
    const mapa = variables.slice(variables.indexOf('$dg-colores: ('))
    const deLaPaleta = [...mapa.slice(0, mapa.indexOf(');')).matchAll(/^\s+([\w-]+):\s*#/gm)].map(
      (m) => `--dg-${m[1]}`,
    )
    const deAppScss = [...leer('../src/css/app.scss').matchAll(/(--dg-[\w-]+)\s*:/g)].map(
      (m) => m[1],
    )
    const existentes = new Set([...deLaPaleta, ...deAppScss])
    const usadas = [...new Set([...pagina.matchAll(/var\((--dg-[\w-]+)/g)].map((m) => m[1]))]
    assert.ok(existentes.has('--dg-texto'), 'no se pudo leer la paleta')
    assert.deepEqual(
      usadas.filter((nombre) => !existentes.has(nombre)),
      [],
      'variables --dg-* que no existen',
    )
    assert.doesNotMatch(
      pagina,
      /outline:[^;]*--dg-anillo-foco/,
      'esa variable es una sombra, no un color',
    )
    assert.equal(
      (pagina.match(/focus-visible \{\s*outline: 3px solid var\(--dg-foco\)/g) ?? []).length,
      3,
      'tarjeta de módulo, botón Ajustes y botón del perfil',
    )
    assert.match(pagina, /\.boton-cerrar-sesion__texto,\s*\.boton-ajustes,\s*\.tarjeta-perfil \{/)
    assert.doesNotMatch(pagina, /transition:\s*all/)
    assert.doesNotMatch(pagina, /#[0-9a-fA-F]{3,8}\b/)
  })

  it('en el celular «Ajustes» y «Cerrar sesión» suben a las esquinas como círculos de solo icono', () => {
    // En el DOM van antes del encabezado (orden del teclado = orden visual en el celular).
    const acciones = pagina.indexOf('class="modulos-page__acciones"')
    assert.ok(acciones >= 0 && acciones < pagina.indexOf('class="modulos-page__encabezado"'))
    assert.ok(
      pagina.indexOf('class="boton-ajustes"', acciones) <
        pagina.indexOf('class="boton-cerrar-sesion"', acciones),
      '«Ajustes» a la izquierda, «Cerrar sesión» a la derecha',
    )
    // En tableta y escritorio siguen al final, con el orden de siempre.
    assert.match(pagina, /\.modulos-page__acciones \{\s*order: 1;[^}]*flex-direction: row-reverse/s)

    const celular = pagina.slice(pagina.indexOf('@media (max-width: 599px)'))
    assert.match(
      celular,
      /\.modulos-page__acciones \{[^}]*position: absolute;[^}]*justify-content: space-between/s,
    )
    assert.match(celular, /\.boton-cerrar-sesion \{\s*margin-left: auto;/)
    assert.match(celular, /\.boton-cerrar-sesion:focus-visible \{\s*width: 45px;/)
    assert.match(
      celular,
      /\.boton-cerrar-sesion:focus-visible \.boton-cerrar-sesion__texto \{[^}]*opacity: 0/s,
    )
  })
})

describe('Selector de módulos: tarjeta de perfil', () => {
  const pagina = leer('../src/pages/ModulosPage.vue')

  it('toda la tarjeta es un enlace a «Mi perfil» y la ven todos los roles', () => {
    assert.match(
      pagina,
      /<RouterLink\s+v-if="session\.tienePerfil"\s+class="tarjeta-perfil boton-presionable"\s+:to="\{ name: 'mi-perfil', query: \{ desde: 'modulos' \} \}"\s+aria-label="Ir a mi perfil"/,
    )
    const inicio = pagina.indexOf('class="tarjeta-perfil boton-presionable"')
    const tarjeta = pagina.slice(inicio, pagina.indexOf('</RouterLink>', inicio))
    assert.match(tarjeta, /<span class="tarjeta-perfil__boton">Ver perfil<\/span>/)
    assert.doesNotMatch(tarjeta, /<q-btn/, 'un botón dentro del enlace sería un control anidado')
  })

  it('muestra el nombre y el rol general con un ícono de avatar y sin hexadecimales', () => {
    assert.match(pagina, /\{\{ nombrePerfil \}\}/)
    assert.match(pagina, /\{\{ rolPerfil \}\}/)
    assert.match(
      pagina,
      /const nombrePerfil = computed\(\(\) => session\.nombreVisible \|\| 'Tu cuenta'\)/,
    )
    assert.match(pagina, /const rolPerfil = computed\(\(\) => formatearRol\(session\.rol\)\)/)
    assert.match(pagina, /<q-icon name="person"/)
    assert.doesNotMatch(pagina, /#[0-9a-fA-F]{3,8}\b/)
  })

  it('en escritorio va fija en la esquina de la pantalla y en horizontal', () => {
    const escritorio = pagina.slice(pagina.indexOf('@media (min-width: 1200px)'))
    assert.match(
      escritorio,
      /\.tarjeta-perfil \{[^}]*position: fixed;[^}]*top: 24px;[^}]*right: 24px;/s,
    )
    assert.match(escritorio, /\.tarjeta-perfil \{[^}]*flex-wrap: nowrap;/s)
  })

  it('en pantallas angostas se queda en el flujo, debajo del saludo', () => {
    assert.match(pagina, /\.tarjeta-perfil \{[^}]*max-width: 340px;/s)
    assert.match(pagina, /\.tarjeta-perfil \{[^}]*flex-wrap: wrap;/s)
    assert.doesNotMatch(pagina, /@media \(max-width: 899px\)/)
  })

  it('responde al hover como las tarjetas de módulo', () => {
    const inicio = pagina.indexOf('.tarjeta-perfil:hover {')
    assert.ok(inicio >= 0, 'falta el hover de la tarjeta de perfil')
    const hover = pagina.slice(inicio, pagina.indexOf('}', inicio))
    assert.match(hover, /transform:\s*translateY\(-4px\)\s*scale\(1\.015\)/)
    assert.match(hover, /border-color:\s*var\(--dg-acento\)/)
    assert.match(hover, /box-shadow:[^;]*0 18px 36px/)
    assert.match(
      pagina,
      /\.tarjeta-perfil:hover \.tarjeta-perfil__avatar \{[^}]*transform:\s*scale\(1\.04\)/s,
    )
  })

  it('respeta el movimiento reducido también en la tarjeta de perfil', () => {
    const reducido = pagina.slice(pagina.indexOf('@media (prefers-reduced-motion: reduce)'))
    assert.match(reducido, /\.tarjeta-perfil__avatar \{\s*transition: none;/)
    assert.match(
      reducido,
      /\.tarjeta-perfil:hover,\s*\.tarjeta-perfil:hover \.tarjeta-perfil__avatar/,
    )
  })
})

describe('Selector de módulos: tarjetas sin acceso', () => {
  const pagina = leer('../src/pages/ModulosPage.vue')

  it('las dos tarjetas se muestran siempre y la que no tiene acceso queda apagada y enfocable', () => {
    assert.match(
      pagina,
      /tieneAccesoSeguimiento\(session\.modulos, session\.rol, session\.permisos\)/,
    )
    assert.match(pagina, /tieneAccesoDocumentos\(session\)/)
    assert.match(pagina, /:aria-disabled="modulo\.tieneAcceso \? undefined : 'true'"/)
    assert.match(pagina, /modulo-tarjeta--sin-acceso/)
    assert.doesNotMatch(pagina, /(?<!aria-)disabled/, 'un botón disabled no recibe foco')
  })

  it('al pulsarla avisa con $q.notify y no navega', () => {
    assert.match(pagina, /\$q\.notify\(/)
    assert.match(pagina, /mensajeSinAccesoModulo\(modulo\.nombre\)/)
    assert.match(pagina, /@click="modulo\.tieneAcceso \? undefined : avisarSinAcceso\(modulo\)"/)
  })
})

describe('Selector de módulos: sesión caducada', () => {
  const pagina = leer('../src/pages/ModulosPage.vue')

  it('muestra la pantalla de sesión cerrada en vez de las tarjetas apagadas', () => {
    assert.match(
      pagina,
      /import AvisoSesionCaducada from '\.\.\/components\/AvisoSesionCaducada\.vue'/,
    )
    assert.match(
      pagina,
      /<div v-if="session\.sesionCaducada" class="modulos-page">\s*<AvisoSesionCaducada \/>/,
    )
    assert.match(
      pagina,
      /<main v-else class="modulos-page">/,
      'las tarjetas, el perfil y los botones quedan fuera con la sesión cerrada',
    )
  })

  it('es la misma pantalla de sesión cerrada que usan las demás vistas', () => {
    // Un componente compartido: no una copia con otro texto en esta pantalla.
    assert.equal((pagina.match(/<AvisoSesionCaducada \/>/g) ?? []).length, 1)
    assert.doesNotMatch(pagina, /Tu sesión se cerró/, 'el texto vive en el componente compartido')
    assert.match(pagina, /const session = useSessionStore\(\)/)
  })
})

describe('Mi perfil abierto desde módulos', () => {
  const layout = leer('../src/layouts/MaquetaLayout.vue')

  it('sin dock ni menú lateral y con botón «Volver» a módulos', () => {
    assert.match(layout, /route\.name === 'mi-perfil' && route\.query\.desde === 'modulos'/)
    assert.match(layout, /session\.autenticado && !perfilDesdeModulos\.value/)
    assert.match(layout, /v-if="!usarDock && !session\.sesionCaducada && !perfilDesdeModulos"/)
    assert.match(layout, /const volverAModulos = \(\) => router\.push\(\{ name: 'modulos' \}\)/)
    assert.equal((layout.match(/label="Volver"/g) ?? []).length, 2, 'escritorio y celular')
  })
})

describe('Selector de módulos: carrusel', () => {
  const pagina = leer('../src/pages/ModulosPage.vue')

  it('los módulos van en una sola fila con ajuste por tarjeta y se mueven con flechas', () => {
    assert.match(pagina, /<div class="modulos-carrusel">/)
    assert.match(pagina, /\.modulos-page__lista \{[^}]*display: flex;/)
    assert.match(pagina, /scroll-snap-type: x mandatory/)
    assert.match(pagina, /scroll-snap-align: start/)
    assert.match(pagina, /aria-label="Ver los módulos anteriores"/)
    assert.match(pagina, /aria-label="Ver los módulos siguientes"/)
  })

  it('las flechas solo salen si no caben todos, se apagan en los extremos y respetan reducir movimiento', () => {
    assert.equal((pagina.match(/v-show="hayDesborde"/g) ?? []).length, 2)
    assert.match(pagina, /:disable="!puedeRetroceder"/)
    assert.match(pagina, /:disable="!puedeAvanzar"/)
    assert.match(pagina, /prefers-reduced-motion: reduce\)'\)\.matches/)
  })

  it('en celular se desliza con el dedo: sin flechas y con la siguiente tarjeta asomando', () => {
    assert.match(
      pagina,
      /@media \(max-width: 599px\) \{\s+\.modulos-carrusel__flecha \{\s+display: none;/,
    )
    assert.match(pagina, /flex-basis: 82%/)
  })
})
