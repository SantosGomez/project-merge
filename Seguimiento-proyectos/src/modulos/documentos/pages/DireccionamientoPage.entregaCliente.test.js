// 67b: Direccionamiento con dos pestañas («Por entregar al contador» y «Por entregar al cliente»)
// y los métodos del servicio de la entrega al cliente.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const leer = (ruta) => fs.readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8')
const PAGINA = leer('./DireccionamientoPage.vue')
const API = leer('../servicios/api.js')
const PLANTILLA = PAGINA.slice(0, PAGINA.indexOf('<script setup>'))
const CODIGO = PAGINA.slice(PAGINA.indexOf('<script setup>'), PAGINA.indexOf('</script>'))

describe('servicio de la entrega al cliente', () => {
  test('obtenerPorEntregarCliente manda el mes solo si se elige uno', () => {
    assert.match(API, /export async function obtenerPorEntregarCliente\s*\(\s*mes\s*\)/)
    assert.match(API, /documentos\/por-entregar-cliente\$\{/)
    assert.match(API, /\?mes=\$\{encodeURIComponent\(mes\)\}/)
  })

  test('entregarAlCliente hace POST a /entrega-cliente', () => {
    assert.match(API, /export async function entregarAlCliente\s*\(\s*id\s*,\s*datos\s*\)/)
    assert.match(API, /post\(`\$\{BASE_DOC\}\/documentos\/\$\{id\}\/entrega-cliente`, datos\)/)
  })

  test('subirAcuseEntrega sube acuse-entrega-{folio}.pdf por la ruta de archivos', () => {
    assert.match(
      API,
      /export async function subirAcuseEntrega\s*\(\s*documentoId, blob, folio\s*\)/,
    )
    assert.match(API, /`acuse-entrega-\$\{folio \|\| 'dca'\}\.pdf`/)
    const cuerpo = API.slice(API.indexOf('export async function subirAcuseEntrega'))
    assert.match(cuerpo, /subirArchivoCrudo\(url, blob, 'application\/pdf'\)/)
  })
})

describe('Direccionamiento: pestañas', () => {
  test('hay q-tabs y q-tab-panels con las dos pestañas, sin sticky', () => {
    assert.match(PLANTILLA, /<q-tabs\b[^>]*v-model="pestana"/)
    assert.match(PLANTILLA, /<q-tab\b[^>]*name="contador"[^>]*label="Por entregar al contador"/)
    assert.match(PLANTILLA, /<q-tab\b[^>]*name="cliente"[^>]*label="Por entregar al cliente"/)
    assert.match(PLANTILLA, /<q-tab-panels\b[^>]*v-model="pestana"/)
    assert.match(PLANTILLA, /<q-tab-panel\b[^>]*name="contador"/)
    assert.match(PLANTILLA, /<q-tab-panel\b[^>]*name="cliente"/)
    assert.doesNotMatch(PLANTILLA, /sticky/)
  })

  test('la pestaña vive en la URL (?tab=cliente) y por omisión es la del contador', () => {
    assert.match(CODIGO, /useRoute\(\)/)
    assert.match(CODIGO, /useRouter\(\)/)
    assert.match(CODIGO, /route\.query\.tab === 'cliente' \? 'cliente' : 'contador'/)
    assert.match(CODIGO, /router\.replace\(\{ query: \{ \.\.\.route\.query, tab: valor \} \}\)/)
  })

  test('la pestaña del cliente usa el panel nuevo', () => {
    assert.match(CODIGO, /import EntregasClientePanel from/)
    assert.match(PLANTILLA, /<EntregasClientePanel\b[^>]*ref="panelCliente"/)
  })

  test('«Imprimir Relación» solo se ve en la pestaña del contador', () => {
    const fin = PLANTILLA.indexOf('label="Imprimir Relación"')
    const boton = PLANTILLA.slice(PLANTILLA.lastIndexOf('<q-btn', fin), fin)
    assert.match(boton, /v-if="pestana === 'contador'"/)
  })

  test('«Actualizar» recarga la lista de la pestaña activa', () => {
    const inicio = CODIGO.indexOf('const actualizarTabla')
    const cuerpo = CODIGO.slice(inicio, CODIGO.indexOf('\n}\n', inicio))
    assert.match(cuerpo, /pestana\.value === 'cliente'/)
    assert.match(cuerpo, /panelCliente\.value\?\.recargar\(\)/)
    assert.match(cuerpo, /cargarPendientes\(\)/)
    assert.match(cuerpo, /cargarEntregados\(\)/)
  })

  test('el contenido de la pestaña del contador sigue donde estaba (tarjetas, tabla, diálogos)', () => {
    const panel = PLANTILLA.slice(
      PLANTILLA.indexOf('<q-tab-panel name="contador"'),
      PLANTILLA.indexOf('<q-tab-panel name="cliente"'),
    )
    assert.match(panel, /<!-- Tarjetas:/)
    assert.match(panel, /<!-- Filtros y Tabla -->/)
    assert.match(panel, /<q-table/)
  })
})
