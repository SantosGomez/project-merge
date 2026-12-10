// Rebanada 56d: «Mi perfil» vincula clientes del catálogo real. Cubre el servicio de cartera
// (con api inyectada), el diálogo «Vincular clientes» y la sección «Mi cartera de clientes».

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { crearCarteraService } from '../src/services/carteraService.js'
import { textoDeBusqueda } from '../src/utils/carteraClientes.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8')
const plantillaDe = (fuente) => fuente.split('<script')[0]

// Api falsa: registra cada llamada y responde con el manejador recibido.
const crearApiFalsa = (responder) => {
  const llamadas = []
  const registrar = (metodo) => async (url, config) => {
    llamadas.push({ metodo, url, config })
    return responder(metodo, url, config)
  }
  return {
    llamadas,
    get: registrar('get'),
    post: registrar('post'),
    delete: registrar('delete'),
  }
}

describe('carteraService', () => {
  it('listarMiCartera pide GET /clientes/mi-cartera y devuelve la lista', async () => {
    const clientes = [{ id: 1, nombre: 'Ácme', clave: 'C1', activo: true }]
    const api = crearApiFalsa(() => ({ data: { clientes } }))

    assert.deepEqual(await crearCarteraService({ api }).listarMiCartera(), clientes)
    assert.deepEqual(api.llamadas, [
      { metodo: 'get', url: '/clientes/mi-cartera', config: undefined },
    ])
  })

  it('listarMiCartera falla con error de respuesta inesperada si no trae la lista', async () => {
    const api = crearApiFalsa(() => ({ data: {} }))
    await assert.rejects(crearCarteraService({ api }).listarMiCartera(), (error) => {
      assert.equal(error.estado, 'respuesta_inesperada')
      return true
    })
  })

  it('buscarEnCatalogo pide GET /clientes/catalogo con el texto y el límite', async () => {
    const api = crearApiFalsa(() => ({ data: { clientes: [{ id: 2, vinculado: false }] } }))
    const servicio = crearCarteraService({ api })

    const lista = await servicio.buscarEnCatalogo({ q: '  Ácme ', limite: 10 })

    assert.deepEqual(lista, [{ id: 2, vinculado: false }])
    assert.deepEqual(api.llamadas[0], {
      metodo: 'get',
      url: '/clientes/catalogo',
      config: { params: { q: '  Ácme ', limite: 10 } },
    })
  })

  it('buscarEnCatalogo usa el texto vacío y 25 por omisión', async () => {
    const api = crearApiFalsa(() => ({ data: { clientes: [] } }))
    await crearCarteraService({ api }).buscarEnCatalogo()

    assert.deepEqual(api.llamadas[0].config, { params: { q: '', limite: 25 } })
  })

  it('buscarEnCatalogo con todos pide todo el catálogo activo (todos=1, sin límite)', async () => {
    const api = crearApiFalsa(() => ({ data: { clientes: [] } }))
    await crearCarteraService({ api }).buscarEnCatalogo({ todos: true })

    assert.deepEqual(api.llamadas[0].config, { params: { q: '', todos: 1 } })
  })

  it('vincularClientes envía POST /clientes/vinculos y devuelve los conteos', async () => {
    const api = crearApiFalsa(() => ({ data: { vinculados: 2, yaEstaban: 1 } }))

    const resultado = await crearCarteraService({ api }).vincularClientes([4, 5])

    assert.deepEqual(resultado, { vinculados: 2, yaEstaban: 1 })
    assert.deepEqual(api.llamadas[0], {
      metodo: 'post',
      url: '/clientes/vinculos',
      config: { clienteIds: [4, 5] },
    })
  })

  it('vincularClientes falla si la respuesta no trae el número de vinculados', async () => {
    const api = crearApiFalsa(() => ({ data: {} }))
    await assert.rejects(crearCarteraService({ api }).vincularClientes([1]), (error) => {
      assert.equal(error.estado, 'respuesta_inesperada')
      return true
    })
  })

  it('quitarVinculo pide DELETE /clientes/vinculos/:id', async () => {
    const api = crearApiFalsa(() => ({ data: { desvinculado: true } }))

    const resultado = await crearCarteraService({ api }).quitarVinculo(9)

    assert.deepEqual(resultado, { desvinculado: true })
    assert.deepEqual(api.llamadas[0], {
      metodo: 'delete',
      url: '/clientes/vinculos/9',
      config: undefined,
    })
  })

  it('quitarVinculo trata el 404 como ya hecho', async () => {
    const api = crearApiFalsa(() => {
      throw { estado: 'no_encontrado', codigoHttp: 404 }
    })

    assert.deepEqual(await crearCarteraService({ api }).quitarVinculo(9), {
      desvinculado: true,
    })
  })

  it('quitarVinculo propaga los demás errores', async () => {
    const error = { estado: 'red', mensaje: 'No hay conexión' }
    const api = crearApiFalsa(() => {
      throw error
    })

    await assert.rejects(crearCarteraService({ api }).quitarVinculo(9), error)
  })
})

describe('diálogo «Vincular clientes»', () => {
  const archivo = '../src/components/VincularClientesDialog.vue'

  it('existe y usa los servicios de cartera', () => {
    assert.ok(existsSync(ruta(archivo)))
    const fuente = leer(archivo)
    assert.match(fuente, /buscarEnCatalogo/)
    assert.match(fuente, /listarMiCartera/)
    assert.match(fuente, /vincularClientes/)
  })

  it('carga todo el catálogo una vez y filtra en pantalla (clave, nombre o RFC)', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /buscarEnCatalogo\(\{ todos: true \}\)/)
    assert.doesNotMatch(fuente, /setTimeout/, 'ya no consulta al servidor al escribir')
    assert.doesNotMatch(fuente, /limite: 25/)
    assert.match(fuente, /filtrarOpcionesClientes/)
    assert.match(fuente, /paginarClientes/)
    assert.match(fuente, /textoRfc/)
    assert.match(fuente, /CLIENTES_POR_PAGINA/)
    assert.match(fuente, /modulos\/documentos\/composables\/clientesVista\.js/)
  })

  it('es una cuadrícula de tarjetas con selección múltiple, contador y pie de acción', () => {
    const fuente = leer(archivo)
    const plantilla = plantillaDe(fuente)
    assert.match(plantilla, /:maximized="\$q\.screen\.lt\.sm"/)
    assert.match(plantilla, /col-12 col-sm-6 col-md-4 col-lg-3/)
    assert.match(plantilla, /:aria-pressed="estaSeleccionado\(cliente\)"/)
    assert.match(plantilla, /<q-pagination/)
    assert.match(fuente, /Mostrando \$\{desde\}–\$\{hasta\} de \$\{total\}/)
    assert.match(plantilla, /seleccionados\.length/)
    assert.match(
      plantilla,
      /Vincular \(\$\{seleccionados\.length\}\)|Vincular \(\{\{ seleccionados\.length \}\}\)/,
    )
    assert.match(plantilla, /Reintentar/)
  })

  it('máximo 50 por vez con aviso, y las tarjetas ya vinculadas no se pueden marcar', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /const MAXIMO_POR_VEZ = 50/)
    assert.match(fuente, /Puedes vincular hasta \$\{MAXIMO_POR_VEZ\} clientes por vez/)
    assert.match(fuente, /:disabled="cliente\.vinculado"/)
  })

  it('textoDeBusqueda: vacío o 2+ caracteres consulta; 1 carácter no; null es vacío', () => {
    assert.equal(textoDeBusqueda(''), '')
    assert.equal(textoDeBusqueda(null), '', 'la «x» del buscador deja el modelo en null')
    assert.equal(textoDeBusqueda(undefined), '')
    assert.equal(textoDeBusqueda('a'), null)
    assert.equal(textoDeBusqueda('  a  '), null)
    assert.equal(textoDeBusqueda('ac'), 'ac')
    assert.equal(textoDeBusqueda('  acme  '), 'acme')
  })

  it('conserva la selección entre búsquedas y páginas', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /const seleccionados = ref\(\[\]\)/)
    assert.doesNotMatch(fuente, /seleccionado: false/, 'una búsqueda nueva no borra la selección')
    assert.match(fuente, /watch\(busqueda, \(\) => \{\s*paginaActual\.value = 1/)
  })

  it('marca los que ya están en la cartera como «Ya en tu cartera»', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /Ya en tu cartera/)
    assert.match(fuente, /listarMiCartera/)
  })

  it('sigue las convenciones de diálogos: descarte, reentrada, foco y movimiento', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(fuente, /@shake="pedirDescartar"/)
    assert.match(fuente, /¿Descartar los cambios\?/)
    assert.match(fuente, /focus: 'cancel'/)
    assert.match(fuente, /dialogo-entra/)
    assert.match(fuente, /dialogo-sale/)
    assert.match(fuente, /guardando\.value = true/)
  })

  it('usa componentes de Quasar y la paleta, sin hexadecimales ni transition: all', () => {
    const fuente = leer(archivo)
    assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(fuente, /transition:\s*all/)
    assert.match(plantillaDe(fuente), /<q-dialog/)
    assert.match(plantillaDe(fuente), /<q-pagination/)
  })
})

describe('«Mi perfil»: sección «Mi cartera de clientes»', () => {
  const archivo = '../src/pages/ContadorAuxiliaresPage.vue'
  const fuente = leer(archivo)
  const plantilla = plantillaDe(fuente)

  it('lista la cartera real del catálogo y combina las cifras de los casos', () => {
    assert.match(fuente, /listarMiCartera/)
    assert.match(fuente, /combinarCarteraConCasos\(carteraCatalogo\.value, cases\.casos/)
    assert.match(fuente, /filtrarClientes\(cartera\.value/)
  })

  it('solo la ve quien trabaja casos y avisa que solo los casos sin cliente del catálogo se cuentan por nombre', () => {
    assert.match(
      plantilla,
      /<section v-if="session\.trabajaCasos" aria-labelledby="perfil-titulo-cartera">/,
    )
    assert.match(plantilla, /Mi cartera de clientes/)
    const ayuda = plantilla.replace(/\s+/g, ' ')
    assert.match(
      ayuda,
      /Los casos sin cliente del catálogo se cuentan por nombre y pueden no aparecer/,
    )
    assert.doesNotMatch(plantilla, /aproximadas/)
    assert.doesNotMatch(plantilla, /rebanada\s+57/)
  })

  it('ofrece «Vincular clientes» y «Quitar» con control táctil', () => {
    assert.match(plantilla, /label="Vincular clientes"/)
    assert.match(plantilla, /label="Quitar"/)
    assert.match(plantilla, /class="control-touch boton-presionable cartera__vincular"/)
    assert.match(plantilla, /aria-label="Vincular clientes del catálogo a tu cartera"/)
    assert.match(plantilla, /:aria-label="`Quitar a \$\{cliente\.nombre\} de tu cartera`"/)
    assert.match(plantilla, /<VincularClientesDialog/)
  })

  it('muestra clave, inactivo, importante y las cifras de casos', () => {
    assert.match(plantilla, /Sin clave/)
    assert.match(plantilla, /label="Inactivo"/)
    assert.match(plantilla, /Importante/)
    assert.match(plantilla, /textoAbiertos\(cliente\.abiertos\)/)
    assert.match(plantilla, /textoFinalizados\(cliente\.finalizados\)/)
  })

  it('tiene estados de carga, error con reintentar y vacío con la acción de vincular', () => {
    assert.match(plantilla, /<ScreenLoader v-if="carteraCargando"/)
    assert.match(plantilla, /<ErrorState[\s\S]{0,240}@retry="retryCartera"/)
    assert.match(plantilla, /Todavía no tienes clientes en tu cartera/)
    assert.match(plantilla, /Vincula los que atiendes con «Vincular clientes»/)
  })

  it('recarga en silencio tras vincular o quitar, sin presentar el fallo como del guardado', () => {
    assert.match(fuente, /async function recargarCarteraEnSilencio/)
    assert.match(fuente, /await recargarCarteraEnSilencio\(\)/)
    const silencio = fuente.slice(fuente.indexOf('async function recargarCarteraEnSilencio'))
    assert.match(silencio, /catch \{[\s\S]{0,120}Silencioso/)
  })

  it('no deja hexadecimales sueltos en sus estilos', () => {
    const estilos = fuente.slice(fuente.indexOf('<style'))
    assert.doesNotMatch(estilos, /#[0-9a-fA-F]{3,8}\b/)
  })

  // Revisión UI de «Mi perfil»: en celular la fila se aplastaba y las cifras salían pegadas.
  const estilos = fuente.slice(fuente.indexOf('<style'))
  const movil = estilos.slice(estilos.indexOf('@media (max-width: 599px)'))

  it('en celular la fila se parte en dos líneas y el nombre conserva su ancho', () => {
    assert.match(movil, /\.cartera-item \{[^}]*flex-wrap: wrap/)
    assert.match(plantilla, /<q-item-section class="cartera-item__datos">/)
    assert.match(movil, /\.cartera-item__datos \{[^}]*flex: 1 1 100%/)
    assert.doesNotMatch(movil, /\.cartera-item__acciones \{[^}]*width: 100%/)
    assert.match(movil, /\.cartera-item__acciones \{[^}]*flex: 1 1 100%/)
  })

  it('las cifras de casos van en bloques separados con una sola regla', () => {
    const reglas = estilos.match(/\n\.cartera-item__cifras \{[^}]*\}/g) ?? []
    assert.equal(reglas.length, 1)
    assert.match(reglas[0], /display: flex/)
    assert.match(reglas[0], /flex-direction: column/)
  })

  it('«Quitar» de cada fila va en rojo, igual que el botón de la confirmación', () => {
    // Rebanada 92: el rojo lo pone la acción tonal de error, sin `color` en el botón.
    assert.doesNotMatch(
      plantilla,
      /color="dg-texto-secundario"\s+icon="(person_remove|domain_disabled)"/,
    )
    assert.equal(
      (
        plantilla.match(
          /icon="(person_remove|domain_disabled)"\s+label="Quitar"\s+class="accion-tonal accion-tonal--error/g,
        ) ?? []
      ).length,
      2,
    )
    assert.equal((fuente.match(/color: 'dg-error'/g) ?? []).length, 2)
  })

  it('las dos confirmaciones de quitar siguen el mismo criterio: sin datos que perder, no son persistentes', () => {
    const confirmar = fuente.slice(fuente.indexOf('async function confirmarQuitarDeCartera'))
    assert.doesNotMatch(confirmar.slice(0, confirmar.indexOf('.onOk(')), /persistent/)
  })

  it('sin secciones a la derecha no se dibuja la columna vacía y «Mi cuenta» no queda angosta', () => {
    assert.match(plantilla, /<div v-if="hayColumnaDerecha" class="perfil-page__derecha">/)
    assert.match(
      fuente,
      /const hayColumnaDerecha = computed\(\s*\(\) => session\.esContador \|\| session\.esAuxiliar \|\| session\.trabajaCasos,?\s*\)/,
    )
    assert.match(plantilla, /:class="\{ 'perfil-page__cuenta--sola': !hayColumnaDerecha \}"/)
    assert.match(estilos, /\.perfil-page__cuenta--sola \{[^}]*max-width: 560px/)
  })

  it('los avisos de vacío y de error usan H3 dentro de las secciones con H2', () => {
    const vacios = plantilla.match(/<EmptyState[\s\S]*?>/g) ?? []
    const errores = plantilla.match(/<ErrorState[\s\S]*?\/>/g) ?? []
    assert.ok(vacios.length >= 3 && errores.length >= 4)
    for (const etiqueta of [...vacios, ...errores]) assert.match(etiqueta, /:nivel-titulo="3"/)
    for (const archivo of [
      '../src/components/EmptyState.vue',
      '../src/components/ErrorState.vue',
    ]) {
      const componente = leer(archivo)
      assert.match(componente, /<component\s+:is="`h\$\{nivelTitulo\}`"/, archivo)
      assert.match(componente, /nivelTitulo: \{[\s\S]*?default: 2/, archivo)
    }
  })

  it('el buscador no autocompleta ni corrige, y la lista con scroll no arrastra la página', () => {
    const buscador = plantilla.slice(plantilla.indexOf('label="Buscar cliente"') - 200)
    assert.match(buscador.slice(0, 600), /name="buscar-cliente"/)
    assert.match(buscador.slice(0, 600), /autocomplete="off"/)
    assert.match(buscador.slice(0, 600), /spellcheck="false"/)
    assert.match(estilos, /\.cartera__lista--scroll \{[^}]*overscroll-behavior: contain/)
  })

  it('la cabecera deja aire con la lista y los iconos de la cartera son de empresa', () => {
    assert.match(estilos, /\.perfil-seccion__cabecera \{[^}]*margin-bottom: 16px/)
    assert.match(plantilla, /icon-right="add_business"\s+label="Vincular clientes"/)
    assert.match(
      plantilla,
      /icon="domain_disabled"\s+label="Quitar"\s+class="[^"]*cartera-item__quitar"/,
    )
    assert.doesNotMatch(
      plantilla.slice(plantilla.indexOf('perfil-titulo-cartera')),
      /person_(add|remove)/,
    )
  })

  it('en escritorio las cifras y «Quitar» van en una sola línea', () => {
    const escritorio = estilos.slice(
      0,
      estilos.indexOf('@media (max-width: 599px)', estilos.indexOf('.cartera-item__acciones')),
    )
    const regla = escritorio.match(/\n\.cartera-item__acciones \{[^}]*\}/)?.[0] ?? ''
    assert.match(regla, /flex-direction: row/)
    assert.match(regla, /align-items: center/)
  })

  it('al abrir «Vincular clientes» el foco va al buscador', () => {
    const dialogo = plantillaDe(leer('../src/components/VincularClientesDialog.vue'))
    assert.match(dialogo, /<q-input\s+v-model="busqueda"[^>]*\bautofocus\b/)
  })

  it('la ayuda del buscador va como hint fijo, no como tooltip que el foco abre y Esc cierra primero', () => {
    const dialogo = plantillaDe(leer('../src/components/VincularClientesDialog.vue'))
    const buscador = dialogo.slice(
      dialogo.indexOf('v-model="busqueda"'),
      dialogo.indexOf('</q-input>'),
    )
    assert.match(
      buscador,
      /hint="Busca por clave, nombre o RFC; no importan mayúsculas ni acentos\."/,
    )
    assert.doesNotMatch(buscador, /<q-tooltip>/)
  })

  it('la confirmación de quitar nombra al cliente y usa el movimiento de los diálogos', () => {
    const confirmar = fuente.slice(fuente.indexOf('async function confirmarQuitarDeCartera'))
    assert.match(confirmar, /\$q\.dialog\(\{\s*\.\.\.DIALOGO,/)
    assert.match(confirmar, /title: `¿Quitar a «\$\{cliente\.nombre\}» de tu cartera\?`/)
  })
})

describe('«Mi perfil»: detalles menores de la revisión UI', () => {
  const fuente = leer('../src/pages/ContadorAuxiliaresPage.vue')
  const plantilla = plantillaDe(fuente)
  const estilos = fuente.slice(fuente.indexOf('<style'))
  const regla = (selector) => {
    const inicio = estilos.indexOf(`${selector} {`)
    return inicio === -1 ? '' : estilos.slice(inicio, estilos.indexOf('}', inicio))
  }

  it('el subtítulo de la lista de auxiliares va en minúsculas normales, no en versalitas', () => {
    assert.doesNotMatch(regla('.auxiliares-page__lista-titulo'), /text-transform: uppercase/)
  })

  it('el avatar de la cuenta usa la paleta, igual que el de los auxiliares', () => {
    const avatar = regla('.perfil-cuenta__avatar')
    assert.doesNotMatch(avatar, /--q-secondary/)
    assert.match(avatar, /background: var\(--dg-fondo-seleccion\)/)
    assert.match(avatar, /color: var\(--dg-acento\)/)
  })

  it('la lista de auxiliares no redondea más que la tarjeta que la contiene (8 px)', () => {
    assert.match(regla('.auxiliares-page__q-list'), /border-radius: 6px/)
  })

  it('el texto de la cartera enlaza a «Mis casos»', () => {
    const ayuda = plantilla.slice(plantilla.indexOf('cartera__ayuda'))
    assert.match(
      ayuda.slice(0, ayuda.indexOf('</p>')),
      /<router-link[^>]*:to="\{ name: 'contador-casos' \}"[^>]*>«Mis casos»<\/router-link\s*>/,
    )
  })

  it('«Sin casos abiertos» no va en negritas; las cifras con casos sí', () => {
    assert.match(
      plantilla,
      /class="cartera-item__abiertos"\s+:class="\{ 'cartera-item__abiertos--sin': cliente\.abiertos === 0 \}"/,
    )
    assert.match(regla('.cartera-item__abiertos--sin'), /font-weight: 400/)
  })
})

// 2026-12-02 (decisión del usuario, opción A): «Agregar auxiliar» y «Vincular clientes» son la
// misma clase de acción, así que se ven igual (con borde) y van en la cabecera de su tarjeta.
describe('«Mi perfil»: botones de acción de las tarjetas', () => {
  const fuente = leer('../src/pages/ContadorAuxiliaresPage.vue')
  const plantilla = plantillaDe(fuente)
  const estilos = fuente.slice(fuente.indexOf('<style'))
  const boton = (etiqueta) => {
    const fin = plantilla.indexOf(`label="${etiqueta}"`)
    return plantilla.slice(plantilla.lastIndexOf('<q-btn', fin), plantilla.indexOf('</q-btn>', fin))
  }
  const cabeceraDe = (idTitulo) => {
    const inicio = plantilla.lastIndexOf(
      '<div class="perfil-seccion__cabecera',
      plantilla.indexOf(idTitulo),
    )
    return inicio === -1 ? '' : plantilla.slice(inicio, plantilla.indexOf('</p>', inicio))
  }

  it('los dos botones usan el mismo estilo: con borde y color primary', () => {
    for (const etiqueta of ['Agregar auxiliar', 'Vincular clientes']) {
      const btn = boton(etiqueta)
      assert.match(btn, /\boutline\b/, etiqueta)
      assert.doesNotMatch(btn, /\bunelevated\b/, etiqueta)
      assert.match(btn, /color="primary"/, etiqueta)
    }
  })

  it('cada botón va en la cabecera de su tarjeta, junto al título y antes del texto de ayuda', () => {
    const auxiliares = cabeceraDe('id="perfil-titulo-auxiliares"')
    assert.match(
      auxiliares,
      /id="perfil-titulo-auxiliares"[\s\S]*label="Agregar auxiliar"[\s\S]*<p /,
    )
    const cartera = cabeceraDe('id="perfil-titulo-cartera"')
    assert.match(
      cartera,
      /id="perfil-titulo-cartera"[\s\S]*cartera__total[\s\S]*label="Vincular clientes"[\s\S]*<p /,
    )
  })

  it('en celular el botón baja bajo el texto y ocupa todo el ancho', () => {
    const celular = estilos.slice(estilos.indexOf('@media (max-width: 599px)'))
    assert.match(
      celular.slice(0, celular.indexOf('\n}')),
      /\.perfil-seccion__cabecera > \.q-btn \{[^}]*order: 4;[^}]*flex: 1 1 100%/,
    )
  })

  // Idea de Uiverse (EmaCoto/breezy-cobra-71): texto a la izquierda e icono en su propio bloque a
  // la derecha, separado por una línea; al pasar el mouse el bloque cubre el botón.
  it('el icono va a la derecha, en su propio bloque separado por una línea', () => {
    assert.match(boton('Agregar auxiliar'), /icon-right="person_add"/)
    assert.match(boton('Vincular clientes'), /icon-right="add_business"/)
    for (const etiqueta of ['Agregar auxiliar', 'Vincular clientes']) {
      assert.doesNotMatch(boton(etiqueta), /\sicon="/, etiqueta)
    }
    const bloque = estilos.match(
      /\.perfil-seccion__cabecera > \.q-btn :deep\(\.on-right\) \{[^}]*\}/,
    )
    assert.ok(bloque, 'falta la regla del bloque del icono')
    assert.match(bloque[0], /border: 1px solid currentColor/)
    assert.match(bloque[0], /background: var\(--dg-fondo-seleccion\)/)
    assert.match(bloque[0], /position: absolute/)
    assert.match(bloque[0], /width: 44px/)
    assert.match(bloque[0], /transition: width 300ms var\(--dg-curva-salida\)/)
  })

  // 2026-12-02 (decisión del usuario): la animación de breezy-cobra-71. Solo con mouse (en el
  // celular el hover se queda pegado tras un toque), nunca con el foco del teclado (taparía el
  // texto a quien navega con Tab) y sin movimiento si el sistema pide reducirlo.
  it('al pasar el mouse el bloque del icono cubre el botón y el texto se desliza', () => {
    const conMouse = estilos.slice(estilos.indexOf('@media (hover: hover) and (pointer: fine)'))
    assert.ok(conMouse.length > 0, 'falta el bloque @media (hover: hover) and (pointer: fine)')
    const regla = conMouse.slice(0, conMouse.indexOf('\n}'))
    assert.match(regla, /\.q-btn:hover :deep\(\.on-right\) \{[^}]*width: 100%/)
    assert.match(regla, /\.q-btn:hover :deep\(\.block\) \{[^}]*transform: translateX\(/)
    assert.doesNotMatch(
      estilos,
      /\.perfil-seccion__cabecera > \.q-btn:focus[^{]*:deep\(\.on-right\)/,
    )
  })

  it('con movimiento reducido el botón no se anima', () => {
    const reducido = estilos.slice(estilos.indexOf('@media (prefers-reduced-motion: reduce)'))
    assert.ok(reducido.length > 0, 'falta el bloque de movimiento reducido')
    assert.match(
      reducido.slice(0, reducido.indexOf('\n}')),
      /\.perfil-seccion__cabecera > \.q-btn :deep\(\.on-right\),[\s\S]*?transition: none/,
    )
  })
})
