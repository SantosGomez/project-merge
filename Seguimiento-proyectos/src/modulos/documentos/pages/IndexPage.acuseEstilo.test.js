/**
 * Rebanada 68 · estilo del diálogo «Acuse de recepción» de `IndexPage.vue`.
 *
 * Pruebas de texto sobre la plantilla y los estilos del diálogo (un `.vue` no se puede
 * importar en `node --test`). No ejercen lógica: solo fijan la estructura visual.
 */

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(fileURLToPath(new URL('./IndexPage.vue', import.meta.url)), 'utf8')

const sinComentarios = (texto) =>
  texto.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

const inicio = FUENTE.search(/<q-dialog\s+v-model="mostrarAcuse"/)
const DIALOGO = sinComentarios(FUENTE.slice(inicio, FUENTE.indexOf('</q-dialog>', inicio)))
const ESTILOS = sinComentarios(FUENTE.slice(FUENTE.indexOf('<style')))

/** Texto del diálogo con los espacios colapsados, para buscar frases partidas por Prettier. */
const PLANO = DIALOGO.replace(/\s+/g, ' ')

describe('rebanada 68 · estilo del acuse en pantalla', () => {
  test('encabezado claro, sin la barra bg-primary', () => {
    assert.doesNotMatch(DIALOGO, /bg-primary/)
    assert.match(DIALOGO, /class="encabezado-acuse/)
    assert.match(DIALOGO, /bg-dg-fondo-seleccion/)
    assert.match(DIALOGO, /text-dg-acento/)
    assert.match(DIALOGO, /text-dg-texto-tenue/)
  })

  test('secciones «Documento» y «Entrega» con sus campos', () => {
    assert.match(PLANO, />\s*Documento\s*</)
    assert.match(PLANO, />\s*Entrega\s*</)
    for (const etiqueta of [
      'Asunto',
      'Periodo',
      'Departamento',
      'Prioridad',
      'Archivos',
      'Fecha límite de atención',
      'Empresa',
      'Vía de entrega',
    ]) {
      assert.match(PLANO, new RegExp(`>\\s*${etiqueta}\\s*<`), `falta la etiqueta ${etiqueta}`)
    }
    // «Cliente» pasa a «Grupo» cuando la recepción es de un grupo de clientes.
    assert.match(PLANO, /acuseData\.grupo \? 'Grupo' : 'Cliente'/)
    assert.ok(PLANO.indexOf('>Documento<') < PLANO.indexOf('>Entrega<'))
    assert.match(DIALOGO, /<q-icon[^>]*aria-hidden="true"/)
  })

  test('la prioridad es un chip con estiloDePrioridadDocumento', () => {
    assert.match(DIALOGO, /<q-chip[^>]*estiloDePrioridadDocumento\(acuseData\.prioridad\)\.chip/)
    assert.match(
      FUENTE,
      /import \{ estiloDePrioridadDocumento \} from '@\/modulos\/documentos\/composables\/prioridadVista\.js'/,
    )
  })

  test('sin colores ajenos a la paleta en el diálogo ni en sus estilos', () => {
    for (const viejo of ['text-black', 'text-secondary-black', 'text-grey-8', 'bg-primary']) {
      assert.ok(!DIALOGO.includes(viejo), `queda ${viejo} en el diálogo`)
    }
    assert.doesNotMatch(DIALOGO, /color="grey-8"/)
    for (const clase of ['banda-acuse', 'borde-firma', 'sin-firma', 'nota-acuse']) {
      const bloque = ESTILOS.match(new RegExp(`\\.${clase}\\s*\\{[^}]*\\}`))
      assert.ok(bloque, `falta el estilo .${clase}`)
      assert.doesNotMatch(
        bloque[0],
        /\$(secondary|secondary-white|secondary-white-alternative|warning|primary)\b/,
        `.${clase} usa una variable fuera de la paleta`,
      )
    }
  })

  test('el estado del guardado va en el encabezado, antes de la banda del folio', () => {
    const vivo = DIALOGO.indexOf('aria-live="polite"')
    assert.notEqual(vivo, -1)
    assert.ok(
      vivo < DIALOGO.indexOf('banda-acuse'),
      'el estado debe ir antes de la banda del folio',
    )
    assert.match(DIALOGO, /class="[^"]*chip-guardado/)
    const aviso = DIALOGO.indexOf('<q-banner')
    assert.ok(aviso > -1 && aviso < DIALOGO.indexOf('banda-acuse'), 'el banner va antes del folio')
    assert.match(DIALOGO, /dg-importante-fondo/)
    assert.match(DIALOGO, /dg-importante-texto/)
  })

  test('encabezado y acciones fijos, solo el cuerpo hace scroll', () => {
    const bloque = ESTILOS.match(/\.dialogo-acuse\s*\{[^}]*\}/)[0]
    assert.match(bloque, /display:\s*flex/)
    assert.match(bloque, /flex-direction:\s*column/)
    assert.match(bloque, /max-height:\s*85vh/)
    assert.match(bloque, /border-radius:\s*12px/)
    const cuerpo = ESTILOS.match(/\.cuerpo-acuse\s*\{[^}]*\}/)
    assert.ok(cuerpo, 'falta .cuerpo-acuse')
    assert.match(cuerpo[0], /overflow-y:\s*auto/)
    assert.match(cuerpo[0], /overscroll-behavior:\s*contain/)
    assert.match(DIALOGO, /class="[^"]*cuerpo-acuse/)
  })

  test('las firmas siguen en dos columnas con el título de sección', () => {
    const titulo = DIALOGO.match(/<div[^>]*>\s*Firmas de conformidad\s*<\/div>/)
    assert.ok(titulo, 'falta el título de las firmas')
    assert.doesNotMatch(titulo[0], /text-h6/)
    assert.equal((DIALOGO.match(/class="col-6 /g) ?? []).length, 2)
    assert.match(
      ESTILOS,
      /\.borde-firma\s*\{[^}]*border-bottom:\s*1px solid var\(--dg-borde-fuerte\)/,
    )
  })

  test('el aviso de archivos pendientes se anuncia a los lectores de pantalla', () => {
    const banner = DIALOGO.match(/<q-banner[^>]*archivosPendientes\.length[^>]*>/)
    assert.ok(banner, 'falta el aviso de archivos pendientes en el diálogo')
    assert.match(banner[0], /role="alert"/)
  })

  test('la nota lleva icono info y la banda del folio usa cifras tabulares', () => {
    assert.match(DIALOGO, /<q-icon[^>]*name="info"/)
    assert.match(ESTILOS, /\.banda-acuse\s*\{[^}]*var\(--dg-fondo-seleccion\)/)
    assert.match(ESTILOS, /tabular-nums/)
  })
})
