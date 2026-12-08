/**
 * Rebanada 70 · estilo del diálogo «Detalle del documento» del Dashboard (el mismo de la 69
 * en Direccionamiento) con la entrega al cliente. Pruebas de texto sobre la plantilla y los estilos.
 */

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(fileURLToPath(new URL('./DashboardPage.vue', import.meta.url)), 'utf8')

const sinComentarios = (texto) =>
  texto.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

const inicio = FUENTE.search(/<q-dialog\s+v-model="mostrarDetalle"/)
const DIALOGO = sinComentarios(FUENTE.slice(inicio, FUENTE.indexOf('</q-dialog>', inicio)))
const ESTILOS = sinComentarios(FUENTE.slice(FUENTE.indexOf('<style')))
const PLANO = DIALOGO.replace(/\s+/g, ' ')

const regla = (selector) => {
  const m = ESTILOS.match(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`))
  return m ? m[1] : ''
}

describe('rebanada 70 · detalle del documento en el Dashboard', () => {
  test('se conservan la marca, el v-model y el aria-label', () => {
    assert.match(FUENTE, /<!-- Modal Ver Detalle de Documento -->/)
    assert.match(DIALOGO, /aria-label="Detalle del documento"/)
    assert.match(DIALOGO, /v-if="docSeleccionado"/)
  })

  test('encabezado claro y fijo, sin bg-primary ni text-white ni text-grey', () => {
    assert.doesNotMatch(DIALOGO, /bg-primary/)
    assert.doesNotMatch(DIALOGO, /text-white/)
    assert.doesNotMatch(DIALOGO, /text-grey/)
    assert.doesNotMatch(DIALOGO, /text-negative/)
    assert.doesNotMatch(DIALOGO, /color="grey-8"/)
    assert.match(DIALOGO, /class="cabecera-doc/)
    assert.match(DIALOGO, /bg-dg-fondo-seleccion/)
    assert.match(DIALOGO, /text-dg-acento/)
    assert.match(PLANO, />\s*Detalle del documento\s*</)
    assert.match(DIALOGO, /aria-label="Cerrar detalle del documento"/)
    assert.match(DIALOGO, /<q-tooltip>Cerrar detalle del documento<\/q-tooltip>/)
  })

  test('la tarjeta es columna con scroll solo en el cuerpo', () => {
    assert.match(DIALOGO, /class="dialogo-doc"/)
    assert.match(DIALOGO, /class="cuerpo-doc/)
    assert.match(DIALOGO, /class="acciones-doc/)
    const cuerpo = regla('.cuerpo-doc')
    assert.match(cuerpo, /overflow-y:\s*auto/)
    assert.match(cuerpo, /overscroll-behavior:\s*contain/)
    const tarjeta = regla('.dialogo-doc')
    assert.match(tarjeta, /flex-direction:\s*column/)
    assert.match(tarjeta, /max-height:\s*85vh/)
    assert.match(tarjeta, /width:\s*560px/)
    assert.match(tarjeta, /max-width:\s*95vw/)
    assert.match(tarjeta, /border-radius:\s*12px/)
    assert.match(regla('.cabecera-doc'), /border-bottom:\s*1px solid var\(--dg-borde\)/)
    assert.match(regla('.acciones-doc'), /border-top:\s*1px solid var\(--dg-borde\)/)
  })

  test('banda del folio con el chip del estado y el de entrega al cliente', () => {
    assert.match(DIALOGO, /banda-doc/)
    assert.match(DIALOGO, /docSeleccionado\.folio/)
    assert.match(PLANO, /estiloDeEstadoDocumento\(docSeleccionado\.estado\)\.chip/)
    assert.match(PLANO, /v-if="docSeleccionado\.fechaEntregaCliente"[^>]*icon="how_to_reg"/)
    assert.match(PLANO, /chip-doc chip-doc--entregado/)
    assert.match(
      PLANO,
      /Entregado al cliente el \{\{ formatearFechaHora\(docSeleccionado\.fechaEntregaCliente\) \}\}/,
    )
    const banda = regla('.banda-doc')
    assert.match(banda, /var\(--dg-fondo-seleccion\)/)
    assert.match(banda, /1px solid var\(--dg-acento\)/)
  })

  test('secciones y etiquetas sin dos puntos', () => {
    for (const t of ['Documento', 'Recepción', 'Entrega al cliente']) {
      assert.match(PLANO, new RegExp(`titulo-seccion-doc[^>]*>\\s*${t}\\s*<`))
    }
    for (const e of [
      'Folio',
      'Cliente',
      'Tipo',
      'Periodo',
      'Prioridad',
      'Fecha límite',
      'Fecha de recepción',
      'Observaciones',
      'Entregado el',
      'Recogió',
      'Entregó',
    ]) {
      assert.match(PLANO, new RegExp(`>\\s*${e}\\s*<`), e)
    }
    assert.doesNotMatch(DIALOGO, /<strong>/)
    assert.doesNotMatch(DIALOGO, /Folio:|Cliente:|Tipo:|Periodo:|Observaciones:/)
  })

  test('prioridad como chip y plazo con colores de la paleta', () => {
    assert.match(PLANO, /estiloDePrioridadDocumento\(docSeleccionado\.prioridad\)\.chip/)
    assert.match(PLANO, /textoPrioridad\(docSeleccionado\.prioridad\)/)
    assert.match(PLANO, /textoDelPlazo\(docSeleccionado, hoy\)/)
    assert.match(
      PLANO,
      /esVencido\(docSeleccionado\) \? 'text-dg-error[^']*' : 'text-dg-texto-tenue'/,
    )
    assert.match(FUENTE, /import \{ estiloDePrioridadDocumento \} from/)
  })

  test('sección «Entrega al cliente» solo con fechaEntregaCliente', () => {
    assert.match(PLANO, /<template v-if="docSeleccionado\.fechaEntregaCliente">/)
    const seccion = PLANO.slice(PLANO.indexOf('Entrega al cliente</div>'))
    assert.match(seccion, /formatearFechaHora\(docSeleccionado\.fechaEntregaCliente\)/)
    assert.match(seccion, /docSeleccionado\.recibeCliente \|\| '—'/)
    assert.match(seccion, /docSeleccionado\.entregadoClientePor \|\| '—'/)
  })

  test('aviso de «En proceso» y observaciones en recuadro de 120 px', () => {
    assert.match(
      PLANO,
      /v-if="puedeCambiarEstado && docSeleccionado\.estado === 'RECEPCIONADO'"[^>]*text-dg-texto-tenue/,
    )
    assert.match(PLANO, /Pasa a «En proceso» cuando se entrega a un contador en Direccionamiento\./)
    assert.match(PLANO, /docSeleccionado\.observaciones \|\| 'Sin observaciones registradas\.'/)
    const recuadro = regla('.texto-largo-doc')
    assert.match(recuadro, /max-height:\s*120px/)
    assert.match(recuadro, /overflow-y:\s*auto/)
    assert.match(recuadro, /white-space:\s*pre-wrap/)
    assert.match(recuadro, /overflow-wrap:\s*anywhere/)
    assert.match(recuadro, /var\(--dg-fondo-panel\)/)
    assert.match(recuadro, /var\(--dg-borde\)/)
    assert.match(regla('.rejilla-doc'), /grid-template-columns:\s*1fr 1fr/)
    assert.match(ESTILOS, /@media \(max-width: 599px\)\s*\{\s*\.rejilla-doc/)
  })

  test('botones conservados y sin colores fuera de la paleta', () => {
    // Rebanada 94: «Cerrar» es boton-tonal (sin color) y «Cambiar estado» boton-moderno con color primary
    assert.match(PLANO, /flat label="Cerrar" v-close-popup class="boton-tonal /)
    assert.match(
      PLANO,
      /unelevated v-if="puedeCambiarDocumento\(docSeleccionado\)" label="Cambiar estado" color="primary" @click="cambiarEstado\(docSeleccionado\)"/,
    )
    const estilos = [
      '.dialogo-doc',
      '.cabecera-doc',
      '.cuerpo-doc',
      '.acciones-doc',
      '.banda-doc',
      '.titulo-seccion-doc',
      '.rejilla-doc',
      '.campo-doc',
      '.texto-largo-doc',
    ]
      .map(regla)
      .join('\n')
    assert.ok(estilos.length > 0)
    assert.doesNotMatch(estilos, /\$[a-z]/)
    assert.doesNotMatch(estilos, /#[0-9a-fA-F]{3,6}\b/)
  })
})
