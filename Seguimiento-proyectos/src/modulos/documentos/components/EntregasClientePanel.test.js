// 67b: pestaña «Por entregar al cliente» de Direccionamiento.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(
  fileURLToPath(new URL('./EntregasClientePanel.vue', import.meta.url)),
  'utf8',
)
const PLANTILLA = FUENTE.slice(0, FUENTE.indexOf('<script setup>'))
const CODIGO = FUENTE.slice(FUENTE.indexOf('<script setup>'), FUENTE.indexOf('</script>'))

describe('EntregasClientePanel: lista', () => {
  test('carga por mes y «Todos los meses» no manda mes', () => {
    assert.match(
      CODIGO,
      /obtenerPorEntregarCliente\(mes\.value === TODOS \? undefined : mes\.value\)/,
    )
    assert.match(CODIGO, /const TODOS = 'todos'/)
    assert.match(PLANTILLA, /v-model="mes"/)
    assert.match(CODIGO, /label: 'Todos los meses'/)
    assert.match(CODIGO, /ultimosPeriodos\(new Date\(\), 12\)/)
    assert.match(CODIGO, /const mes = ref\(periodoDe\(new Date\(\)\)\)/)
    assert.match(CODIGO, /watch\(mes, cargar\)/)
  })

  test('expone recargar para el botón «Actualizar» de la página', () => {
    assert.match(CODIGO, /defineExpose\(\{ recargar: cargar \}\)/)
  })

  test('busca por folio, cliente o RFC', () => {
    assert.match(PLANTILLA, /v-model="busqueda"/)
    assert.match(PLANTILLA, /Buscar folio, cliente o RFC/)
    assert.match(CODIGO, /f\.rfc/)
    assert.match(CODIGO, /f\.folio/)
    assert.match(CODIGO, /f\.cliente/)
  })

  test('q-table con las columnas pedidas y etiquetas de vacío', () => {
    assert.match(PLANTILLA, /<q-table\b/)
    for (const nombre of [
      'folio',
      'cliente',
      'asunto',
      'contador',
      'fechaCompletado',
      'acciones',
    ]) {
      assert.match(CODIGO, new RegExp(`name: '${nombre}'`), nombre)
    }
    assert.match(PLANTILLA, /:no-data-label="mensajeVacio"/)
    assert.match(PLANTILLA, /no-results-label="No hay trabajos que coincidan con la búsqueda"/)
    assert.match(PLANTILLA, /RFC: /)
  })

  test('las columnas se ocultan según el ancho para no desbordar', () => {
    assert.match(CODIGO, /ocultar-en-xs/)
    assert.match(CODIGO, /ocultar-bajo-md/)
    assert.match(CODIGO, /ocultar-bajo-lg/)
    assert.match(FUENTE, /@media \(max-width: 599\.98px\)/)
    assert.match(FUENTE, /max-width/)
    assert.match(FUENTE, /ellipsis/)
    assert.match(PLANTILLA, /solo-en-xs/)
  })
})

describe('EntregasClientePanel: entrega y acuse', () => {
  test('solo con edición se ve la acción «Entregar al cliente», con tooltip y aria-label', () => {
    assert.match(CODIGO, /nivelEn\(sesionApp, 'documentos', 'direccionamiento'\) === 'edicion'/)
    const fin = PLANTILLA.indexOf('</q-btn>', PLANTILLA.indexOf('Entregar al cliente'))
    const boton = PLANTILLA.slice(
      PLANTILLA.lastIndexOf('<q-btn', PLANTILLA.indexOf('Entregar al cliente')),
      fin,
    )
    assert.match(boton, /v-if="puedeEntregar"/)
    assert.match(boton, /:aria-label=/)
    assert.match(boton, /<q-tooltip>/)
    assert.match(boton, /control-touch/)
    assert.match(boton, /boton-presionable/)
    assert.match(PLANTILLA, /<AvisoSoloLectura[^>]*v-if="!puedeEntregar"/)
  })

  test('usa el diálogo y el acuse nuevos, con acuse en q-dialog animado', () => {
    assert.match(PLANTILLA, /<EntregaClienteDialog\b/)
    assert.match(PLANTILLA, /<AcuseEntregaCliente\b[^>]*ref="acuseComp"/)
    assert.match(PLANTILLA, /v-model="mostrarAcuse"/)
    assert.match(PLANTILLA, /@show="guardarAcuseEnCarpeta"/)
    assert.match(PLANTILLA, /transition-show="dialogo-entra"/)
  })

  test('sube el PDF con subirAcuseEntrega y avisa que quedó en la carpeta del cliente', () => {
    assert.match(CODIGO, /subirAcuseEntrega\(/)
    assert.match(CODIGO, /El acuse quedó guardado en la carpeta del cliente\./)
  })

  test('si la subida falla, avisa con «Reintentar» que no repite el POST', () => {
    assert.match(CODIGO, /label: 'Reintentar'/)
    const inicio = CODIGO.indexOf('const guardarAcuseEnCarpeta')
    const cuerpo = CODIGO.slice(inicio, CODIGO.indexOf('\n}\n', inicio))
    assert.doesNotMatch(cuerpo, /entregarAlCliente/)
    assert.doesNotMatch(CODIGO, /import \{[^}]*entregarAlCliente/)
  })

  test('hay «Descargar acuse» y «Cerrar»; la fila sale de la lista al cerrar', () => {
    assert.match(PLANTILLA, /Descargar acuse/)
    assert.match(PLANTILLA, /label="Cerrar"/)
    assert.match(CODIGO, /const cerrarAcuse = /)
    assert.match(CODIGO, /filas\.value = filas\.value\.filter/)
  })

  test('los botones llevan control-touch y boton-presionable', () => {
    const botones = PLANTILLA.match(/<q-btn\b[\s\S]*?(?:\/>|<\/q-btn>)/g) || []
    assert.ok(botones.length >= 3)
    for (const boton of botones) {
      assert.match(boton, /control-touch/)
      assert.match(boton, /boton-presionable/)
    }
  })
})
