/**
 * Rebanada 69 · estilo del diálogo «Detalle del documento» de `DireccionamientoPage.vue`.
 *
 * Pruebas de texto sobre la plantilla y los estilos del diálogo (un `.vue` no se puede
 * importar en `node --test`). No ejercen lógica: solo fijan la estructura visual.
 */

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(
  fileURLToPath(new URL('./DireccionamientoPage.vue', import.meta.url)),
  'utf8',
)

const sinComentarios = (texto) =>
  texto.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

const inicio = FUENTE.search(/<q-dialog\s+v-model="mostrarDetalle"/)
const DIALOGO = sinComentarios(FUENTE.slice(inicio, FUENTE.indexOf('</q-dialog>', inicio)))
const ESTILOS = sinComentarios(FUENTE.slice(FUENTE.indexOf('<style')))
const PLANO = DIALOGO.replace(/\s+/g, ' ')

/** Reglas CSS del bloque de estilos cuyo selector contiene `selector`. */
const regla = (selector) => {
  const m = ESTILOS.match(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`))
  return m ? m[1] : ''
}

describe('rebanada 69 · estilo del detalle del documento', () => {
  test('encabezado claro y fijo, sin banda gris ni text-grey', () => {
    assert.doesNotMatch(DIALOGO, /cabecera-detalle/)
    assert.doesNotMatch(DIALOGO, /text-grey/)
    assert.doesNotMatch(DIALOGO, /color="grey-8"/)
    assert.doesNotMatch(DIALOGO, /color="primary"/)
    assert.match(DIALOGO, /class="encabezado-detalle/)
    assert.match(DIALOGO, /bg-dg-fondo-seleccion/)
    assert.match(DIALOGO, /text-dg-acento/)
    assert.match(PLANO, />\s*Detalle del documento\s*</)
    assert.match(DIALOGO, /aria-label="Cerrar detalle del documento"/)
    assert.match(DIALOGO, /<q-tooltip>Cerrar detalle del documento<\/q-tooltip>/)
  })

  test('la tarjeta es columna con scroll solo en el cuerpo', () => {
    assert.match(DIALOGO, /class="dialogo-detalle"/)
    assert.match(DIALOGO, /class="cuerpo-detalle/)
    assert.match(DIALOGO, /class="acciones-detalle/)
    const cuerpo = regla('.cuerpo-detalle')
    assert.match(cuerpo, /overflow-y:\s*auto/)
    assert.match(cuerpo, /overscroll-behavior:\s*contain/)
    const tarjeta = regla('.dialogo-detalle')
    assert.match(tarjeta, /flex-direction:\s*column/)
    assert.match(tarjeta, /max-height:\s*85vh/)
    assert.match(tarjeta, /width:\s*560px/)
    assert.match(tarjeta, /border-radius:\s*12px/)
    assert.match(regla('.encabezado-detalle'), /border-bottom:\s*1px solid var\(--dg-borde\)/)
    assert.match(regla('.acciones-detalle'), /border-top:\s*1px solid var\(--dg-borde\)/)
  })

  test('banda del folio con el chip de situación de la tabla', () => {
    assert.match(DIALOGO, /class="[^"]*banda-detalle/)
    assert.match(PLANO, />\s*Folio\s*</)
    assert.match(DIALOGO, /text-dg-acento/)
    assert.match(DIALOGO, /chip-doc chip-doc--completado/)
    assert.match(DIALOGO, /chip-doc chip-doc--en-proceso/)
    assert.match(DIALOGO, /icon="task_alt"/)
    assert.match(DIALOGO, /icon="inventory_2"/)
    assert.match(
      PLANO,
      /Entregado el \{\{ formatearFechaHora\(documentoSeleccionado\.fechaEntrega\) \}\}/,
    )
    assert.match(PLANO, /Por entregar/)
    assert.match(regla('.banda-detalle'), /var\(--dg-fondo-seleccion\)/)
  })

  test('secciones Documento, Recepción y Entrega al contador', () => {
    assert.match(PLANO, />\s*Documento\s*</)
    assert.match(PLANO, />\s*Recepción\s*</)
    assert.match(PLANO, />\s*Entrega al contador\s*</)
    assert.match(DIALOGO, /class="titulo-seccion-detalle/)
    assert.match(DIALOGO, /class="rejilla-detalle/)
    assert.match(DIALOGO, /class="campo-detalle/)
    assert.match(regla('.rejilla-detalle'), /grid-template-columns:\s*1fr 1fr/)
    assert.match(ESTILOS, /@media \(max-width: 599px\)[\s\S]*?\.rejilla-detalle/)
  })

  test('etiquetas sin dos puntos y las mismas condiciones', () => {
    for (const etiqueta of [
      'Cliente',
      'Tipo de documento',
      'Prioridad',
      'Periodo',
      'Fecha límite',
      'Recibido por',
      'Recepción',
      'Estado actual',
      'Contador que recibió',
      'Entregado el',
      'Entregado por',
      'Observación de la entrega',
      'Observaciones',
    ]) {
      assert.match(PLANO, new RegExp(`>\\s*${etiqueta}\\s*<`), etiqueta)
      assert.doesNotMatch(PLANO, new RegExp(`${etiqueta}:`), `${etiqueta} con dos puntos`)
    }
    assert.match(PLANO, /v-if="!documentoSeleccionado\.fechaEntrega"/)
    assert.match(PLANO, /v-if="documentoSeleccionado\.fechaEntrega"/)
    assert.match(PLANO, /v-if="documentoSeleccionado\.comentarios"/)
    assert.match(PLANO, /v-if="documentoSeleccionado\.observaciones"/)
    assert.match(PLANO, /documentoSeleccionado\.contador \|\| 'Sin contador'/)
    assert.match(PLANO, /documentoSeleccionado\.entregadoPor \|\| '—'/)
  })

  test('la prioridad sale como chip con etiquetaDePrioridad', () => {
    assert.match(
      PLANO,
      /<q-chip[^>]*:class="estiloDePrioridadDocumento\(documentoSeleccionado\.prioridad\)\.chip"/,
    )
    assert.match(PLANO, /etiquetaDePrioridad\(documentoSeleccionado\.prioridad\)/)
    assert.match(
      FUENTE,
      /import \{ etiquetaDePrioridad \} from '@\/modulos\/documentos\/composables\/etiquetaPrioridad\.js'/,
    )
  })

  test('textos largos en recuadro con scroll de 120 px', () => {
    assert.match(DIALOGO, /class="bloque-texto-detalle/)
    const recuadro = regla('.texto-largo-detalle')
    assert.match(DIALOGO, /texto-largo-detalle/)
    assert.match(recuadro, /max-height:\s*120px/)
    assert.match(recuadro, /overflow-y:\s*auto/)
    assert.match(recuadro, /white-space:\s*pre-wrap/)
    assert.match(recuadro, /overflow-wrap:\s*anywhere/)
    assert.match(recuadro, /var\(--dg-fondo-panel\)/)
    assert.match(recuadro, /var\(--dg-borde\)/)
  })

  test('sin colores fuera de la paleta ni estilos viejos', () => {
    assert.doesNotMatch(ESTILOS, /\.cabecera-detalle/)
    assert.doesNotMatch(ESTILOS, /\.texto-observacion/)
    assert.doesNotMatch(DIALOGO, /texto-observacion/)
    const estilosDetalle = [
      '.dialogo-detalle',
      '.encabezado-detalle',
      '.cuerpo-detalle',
      '.acciones-detalle',
      '.banda-detalle',
      '.titulo-seccion-detalle',
      '.rejilla-detalle',
      '.campo-detalle',
      '.texto-largo-detalle',
    ]
      .map(regla)
      .join('\n')
    assert.ok(estilosDetalle.length > 0)
    assert.doesNotMatch(estilosDetalle, /\$secondary-white-alternative/)
    assert.doesNotMatch(estilosDetalle, /\$[a-z]/)
    assert.doesNotMatch(estilosDetalle, /#[0-9a-fA-F]{3,6}\b/)
  })
})

describe('rebanada 70 · entrega al cliente en el detalle de Direccionamiento', () => {
  test('sección «Entrega al cliente» solo con fechaEntregaCliente, entre la del contador y las observaciones', () => {
    assert.match(
      PLANO,
      /<template v-if="documentoSeleccionado\.fechaEntregaCliente">.*Entrega al cliente/,
    )
    const seccion = PLANO.slice(PLANO.indexOf('Entrega al cliente</div>'))
    assert.match(seccion, />\s*Entregado el\s*</)
    assert.match(seccion, />\s*Recogió\s*</)
    assert.match(seccion, />\s*Entregó\s*</)
    assert.match(seccion, /formatearFechaHora\(documentoSeleccionado\.fechaEntregaCliente\)/)
    assert.match(seccion, /documentoSeleccionado\.recibeCliente \|\| '—'/)
    assert.match(seccion, /documentoSeleccionado\.entregadoClientePor \|\| '—'/)
    assert.ok(PLANO.indexOf('Entrega al contador') < PLANO.indexOf('Entrega al cliente</div>'))
  })

  test('«Observación de la entrega» va dentro de «Entrega al contador», antes de la del cliente', () => {
    const contador = PLANO.indexOf('Entrega al contador')
    const observacion = PLANO.indexOf('Observación de la entrega')
    const cliente = PLANO.indexOf('Entrega al cliente</div>')
    assert.ok(contador < observacion && observacion < cliente)
    // Sigue dentro del bloque que solo existe con fechaEntrega
    const bloque = PLANO.slice(
      PLANO.indexOf('<template v-if="documentoSeleccionado.fechaEntrega">'),
    )
    assert.ok(bloque.indexOf('Observación de la entrega') < bloque.indexOf('</template>'))
  })

  test('segundo chip «Entregado al cliente el …» en la banda del folio', () => {
    assert.match(PLANO, /v-if="documentoSeleccionado\.fechaEntregaCliente"[^>]*icon="how_to_reg"/)
    assert.match(PLANO, /chip-doc chip-doc--entregado/)
    assert.match(
      PLANO,
      /Entregado al cliente el \{\{ formatearFechaHora\(documentoSeleccionado\.fechaEntregaCliente\) \}\}/,
    )
  })
})
