// Paleta de colores de la app (migración a Quasar, rebanada 1): los colores viven en
// `quasar.variables.scss` como un mapa `$dg-colores` y `app.scss` los publica como variables CSS
// (`--dg-*`) y como clases de color de Quasar (`text-dg-*`, `bg-dg-*`), para usarlos en
// `color="dg-..."` de los componentes en vez de escribir el hexadecimal en cada archivo.

import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')
const variables = leer('../src/css/quasar.variables.scss')
const appScss = leer('../src/css/app.scss')

/** Colores del mapa `$dg-colores: ( nombre: #rrggbb, ... )`. */
const paleta = () => {
  const bloque = variables.match(/\$dg-colores:\s*\(([\s\S]*?)\);/)?.[1] ?? ''
  return Object.fromEntries(
    [...bloque.matchAll(/([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]),
  )
}

const luminancia = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((inicio) => parseInt(hex.slice(inicio, inicio + 2), 16) / 255)
    .map((canal) => (canal <= 0.03928 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const contraste = (a, b) => {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x)
  return (claro + 0.05) / (oscuro + 0.05)
}

// Colores que ya usan las vistas, agrupados por su papel.
const NOMBRES = [
  'texto',
  'texto-secundario',
  'texto-tenue',
  // Botón «Ajustes» del selector de módulos, sobre el fondo en degradado
  'texto-oscuro',
  'foco',
  'acento',
  'borde',
  'borde-fuerte',
  'borde-discontinuo',
  'superficie',
  'fondo-panel',
  'fondo-suave',
  'fondo-hover',
  'fondo-seleccion',
  // Fondo general en degradado (prueba en «experimento»)
  'degradado-1',
  'degradado-2',
  'error',
  'error-oscuro',
  'error-fondo',
  'exito',
  'exito-fondo',
  'importante',
  'importante-texto',
  'importante-fondo',
  'estado-pendiente',
  'estado-en-proceso',
  'estado-finalizado',
  'prioridad-alta',
  'prioridad-alta-fondo',
  'prioridad-alta-borde',
  'prioridad-media',
  'prioridad-media-fondo',
  'prioridad-media-borde',
  'prioridad-baja',
  'prioridad-baja-fondo',
  'prioridad-baja-borde',
  // Rebanada 2: gris neutro, avisos del login, error de campo y textos sobre el menú oscuro
  'neutro-fondo',
  'neutro-borde',
  'aviso-texto',
  'aviso-fondo',
  'aviso-borde',
  'info-texto',
  'info-fondo',
  'info-borde',
  // Auditorías en «Mi Calendario»
  'auditoria',
  'auditoria-fondo',
  'auditoria-borde',
  'exito-oscuro',
  'exito-borde',
  'error-campo',
  'texto-claro',
  'texto-claro-tenue',
  // Rebanada 3: texto y borde suave del aviso de error de carga (ErrorState)
  'error-texto',
  'error-borde-suave',
  // Rebanada 4: fondo de la tarjeta KPI en alerta (Vencidos)
  'error-fondo-suave',
  // Rebanada 5: aviso general de error de los diálogos de usuario
  'error-aviso-texto',
  'error-aviso-fondo',
  // Revisión de UI, rebanada 3: fondo de la fila de un caso importante (antes #fffaf0 suelto)
  'importante-fondo-suave',
  // Calendario del administrador: «Vence pronto» en amarillo
  'vence-pronto',
  'vence-pronto-fondo',
  // Dock de escritorio: azulejo con degradado
  'dock-azulejo',
]

test('la paleta $dg-colores define cada color por su papel en formato #rrggbb', () => {
  assert.deepEqual(Object.keys(paleta()).sort(), [...NOMBRES].sort())
})

test('los colores conservan los valores que ya usaban las vistas (no cambia nada en pantalla)', () => {
  const p = paleta()
  assert.equal(p.texto, '#102a43')
  assert.equal(p['texto-secundario'], '#334e68')
  assert.equal(p.acento, '#1f5f99')
  assert.equal(p.foco, '#0b5cad')
  assert.equal(p.error, '#a3231b')
  assert.equal(p['estado-pendiente'], '#b45309')
  assert.equal(p['estado-finalizado'], '#2f855a')
  assert.equal(p['prioridad-alta'], '#b71c1c')
})

// Texto sobre su fondo: mínimo 4.5:1 (WCAG 2, texto normal).
const PARES_DE_TEXTO = [
  ['texto', 'superficie'],
  ['texto-secundario', 'superficie'],
  ['texto-tenue', 'superficie'],
  // Texto suelto de las páginas sobre el fondo en degradado
  ['texto', 'degradado-1'],
  ['texto-secundario', 'degradado-1'],
  ['texto', 'degradado-2'],
  ['texto-secundario', 'degradado-2'],
  ['texto-tenue', 'degradado-2'],
  ['texto-oscuro', 'degradado-1'],
  ['texto', 'fondo-panel'],
  ['texto-secundario', 'fondo-panel'],
  ['texto', 'fondo-seleccion'],
  ['acento', 'superficie'],
  // Vencimientos en «Mi Calendario»
  ['acento', 'fondo-seleccion'],
  ['error', 'fondo-seleccion'],
  ['auditoria', 'auditoria-fondo'],
  ['error', 'superficie'],
  ['error-oscuro', 'error-fondo'],
  ['exito', 'exito-fondo'],
  ['importante-texto', 'importante-fondo'],
  ['prioridad-alta', 'prioridad-alta-fondo'],
  ['prioridad-media', 'prioridad-media-fondo'],
  ['prioridad-baja', 'prioridad-baja-fondo'],
  ['texto-secundario', 'neutro-fondo'],
  // Rebanada 90: botón tonal de Honorarios (reposo sobre neutro-fondo, hover sobre borde)
  ['texto', 'neutro-fondo'],
  ['texto', 'borde'],
  ['aviso-texto', 'aviso-fondo'],
  ['info-texto', 'info-fondo'],
  ['exito-oscuro', 'exito-fondo'],
  ['error-oscuro', 'error-fondo'],
  ['error-campo', 'superficie'],
  ['error-texto', 'error-fondo'],
  // Rebanada 48: píldoras de estado y prioridad de documentos
  ['error-campo', 'error-fondo'],
  ['error', 'error-fondo-suave'],
  ['texto-secundario', 'error-fondo-suave'],
  ['error-aviso-texto', 'error-aviso-fondo'],
  // Revisión de UI, rebanada 1: tooltips (texto claro sobre la tinta) y avisos de Quasar
  ['texto-claro', 'texto'],
  ['texto-claro', 'error'],
  ['texto-claro', 'exito'],
  // Rebanada 81: badge «Inactivo» del expediente del cliente
  ['texto-claro', 'texto-tenue'],
  // Dock: iniciales en blanco sobre el tono claro del azulejo
  ['texto-claro', 'dock-azulejo'],
  // Revisión de UI, rebanada 3: fila de caso importante y etiqueta «Vencido»
  ['texto', 'importante-fondo-suave'],
  ['texto-secundario', 'importante-fondo-suave'],
  ['texto-tenue', 'importante-fondo-suave'],
  ['importante-texto', 'importante-fondo-suave'],
  ['error', 'error-fondo'],
  // Calendario del administrador: etiqueta «Vence pronto» en amarillo
  ['aviso-texto', 'vence-pronto-fondo'],
  // Calendario de juntas (rebanada 32): «Cancelada» neutra y píldoras sobre fondo blanco
  ['texto-tenue', 'neutro-fondo'],
  ['error', 'error-fondo'],
  ['aviso-texto', 'superficie'],
  ['texto-secundario', 'superficie'],
  ['prioridad-alta', 'superficie'],
  ['prioridad-media', 'superficie'],
  ['prioridad-baja', 'superficie'],
  ['info-texto', 'superficie'],
  // Barra de fuerza de la contraseña: nivel y requisitos en texto sobre blanco
  ['exito', 'superficie'],
  ['importante-texto', 'superficie'],
]

// Textos del menú lateral sobre su fondo oscuro ($primary de Quasar).
const primario = () => variables.match(/\$primary:\s*(#[0-9a-fA-F]{6})/)?.[1]

for (const texto of ['texto-claro', 'texto-claro-tenue']) {
  test(`«${texto}» sobre el menú ($primary) tiene contraste de al menos 4.5:1`, () => {
    const razon = contraste(paleta()[texto], primario())
    assert.ok(razon >= 4.5, `contraste ${razon.toFixed(2)}:1`)
  })
}

test('«superficie» (blanco) sobre el azul marino ($primary) de la celda de hoy tiene contraste de al menos 4.5:1', () => {
  const razon = contraste(paleta().superficie, primario())
  assert.ok(razon >= 4.5, `contraste ${razon.toFixed(2)}:1`)
})

for (const [texto, fondo] of PARES_DE_TEXTO) {
  test(`«${texto}» sobre «${fondo}» tiene contraste de al menos 4.5:1`, () => {
    const p = paleta()
    const razon = contraste(p[texto], p[fondo])
    assert.ok(razon >= 4.5, `contraste ${razon.toFixed(2)}:1`)
  })
}

test('app.scss publica la paleta como variables CSS y como clases de color de Quasar', () => {
  assert.match(appScss, /@each \$nombre, \$color in \$dg-colores/)
  assert.match(appScss, /--dg-#\{\$nombre\}:\s*#\{\$color\}/, 'variable CSS --dg-*')
  assert.match(
    appScss,
    /\.text-dg-#\{\$nombre\}\s*\{[^}]*color:\s*var\(--dg-#\{\$nombre\}\)/,
    'clase text-dg-*',
  )
  assert.match(
    appScss,
    /\.bg-dg-#\{\$nombre\}\s*\{[^}]*background:\s*var\(--dg-#\{\$nombre\}\)/,
    'clase bg-dg-*',
  )
})

// Revisión de UI (2026-11-12): sombras y curva de movimiento como variables CSS, para que los
// estilos `scoped` no repitan el valor. La rebanada 59 extiende el recorrido al módulo de
// documentos, que hasta entonces quedaba fuera.
const archivosVue = (carpeta) =>
  readdirSync(new URL(carpeta, import.meta.url), { withFileTypes: true }).flatMap((entrada) =>
    entrada.isDirectory()
      ? archivosVue(`${carpeta}${entrada.name}/`)
      : entrada.name.endsWith('.vue')
        ? [`${carpeta}${entrada.name}`]
        : [],
  )

test('app.scss publica las sombras y la curva de salida, y ningún componente las repite sueltas', () => {
  for (const nombre of [
    'sombra-campo',
    'sombra-campo-hover',
    'sombra-menu',
    'sombra-tarjeta',
    'anillo-foco',
  ]) {
    assert.match(appScss, new RegExp(`--dg-${nombre}:\\s*[^;]+;`), `falta --dg-${nombre}`)
  }
  assert.match(appScss, /--dg-curva-salida:\s*cubic-bezier\(0\.23, 1, 0\.32, 1\);/)

  const carpetas = [
    '../src/components/',
    '../src/pages/',
    '../src/layouts/',
    '../src/modulos/documentos/',
  ]
  for (const archivo of carpetas.flatMap(archivosVue)) {
    const codigo = leer(archivo)
    assert.doesNotMatch(codigo, /cubic-bezier\(/, `${archivo} debe usar var(--dg-curva-salida)`)
    assert.doesNotMatch(codigo, /rgba?\(/, `${archivo} no debe llevar un color rgb suelto`)
  }
})

// Rebanada 59: el módulo de documentos pinta con la misma paleta que el resto de la app.
const documentosScss = leer('../src/modulos/documentos/css/documentos.scss')

test('documentos.scss toma sus colores de la paleta y no repite hexadecimales ni canales sueltos', () => {
  assert.doesNotMatch(
    documentosScss,
    /#[0-9a-fA-F]{3,8}\b/,
    'usa var(--dg-*) o una variable de Quasar',
  )
  assert.doesNotMatch(documentosScss, /rgba?\(\s*\d/, 'usa rgba($variable, alfa)')
})

test('las vistas de documentos no repiten hexadecimales fuera de la impresión', () => {
  // Blancos de impresión acordados en la 59 y negro de la máscara de `AnimatedContent.vue`.
  const permitidos = /#(?:ffffff|000)\b/gi
  const sinComentarios = (codigo) =>
    codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  for (const archivo of archivosVue('../src/modulos/documentos/')) {
    const codigo = sinComentarios(leer(archivo)).replace(permitidos, '')
    assert.doesNotMatch(codigo, /#[0-9a-fA-F]{3,8}\b/, `${archivo} debe usar la paleta`)
  }
})

test('la selección de texto, el cursor y las barras de desplazamiento usan la paleta', () => {
  assert.match(appScss, /::selection\s*\{[^}]*var\(--dg-fondo-seleccion\)/)
  assert.match(appScss, /accent-color:\s*var\(--dg-acento\)/)
  assert.match(appScss, /scrollbar-color:\s*var\(--dg-borde-fuerte\)/)
})
