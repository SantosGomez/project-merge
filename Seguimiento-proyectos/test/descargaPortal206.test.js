import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  mensajeConfirmar,
  PORTALES,
  puedePedirse,
  terminaron,
  textoDescarga,
} from '../src/modulos/sat/logica/descargaPortal.js'

const [REPSE, IMSS] = PORTALES
const LUNES = new Date(2027, 0, 4, 10, 0)
const texto = (estado, extra = {}) =>
  textoDescarga(REPSE, { clientes: 2, orden: { estado, mensaje: '', ...extra } }, LUNES)
const leer = (ruta) => readFileSync(new URL(`../src/${ruta}`, import.meta.url), 'utf8')

test('dice en qué va la descarga y no esconde un problema', () => {
  assert.match(texto('pendiente'), /en unos 5 minutos/)
  assert.match(texto('en_curso'), /^Descargando/)
  const terminada_en = new Date(2027, 0, 4, 9, 5).toISOString()
  assert.strictEqual(
    texto('terminada', { terminada_en, mensaje: '1 de 2 clientes guardados.' }),
    'Terminó el 04-01-2027 a las 09:05. 1 de 2 clientes guardados.',
  )
  assert.match(
    texto('error', { terminada_en, mensaje: 'Pidió un captcha.' }),
    /^No se completó .*captcha/,
  )
  assert.match(texto('sin_respuesta'), /no avisó cómo terminó/)
  assert.strictEqual(
    textoDescarga(IMSS, { clientes: 1, orden: null }),
    '1 cliente marcado con «Sí».',
  )
  assert.match(textoDescarga(IMSS, { clientes: 0, orden: null }), /pestaña «Portales»/)
})

test('solo se pide con clientes marcados y sin otra en marcha', () => {
  assert.ok(puedePedirse({ clientes: 1, orden: null }))
  assert.ok(puedePedirse({ clientes: 1, orden: { estado: 'sin_respuesta' } }))
  assert.ok(!puedePedirse({ clientes: 0, orden: null }))
  for (const estado of ['pendiente', 'en_curso'])
    assert.ok(!puedePedirse({ clientes: 1, orden: { estado } }))
})

test('la confirmación dice que se usa la e.firma, de cuántos y quién la corre', () => {
  const aqui = mensajeConfirmar(IMSS, { clientes: 3, motorAqui: true })
  assert.match(aqui, /e\.firma de cada cliente \(3 clientes marcados con «Sí»\)/)
  assert.doesNotMatch(aqui, /PC del despacho/)
  assert.match(mensajeConfirmar(IMSS, { clientes: 3, motorAqui: false }), /PC del despacho/)
})

test('se relee la tabla cuando una descarga deja de estar activa', () => {
  const con = (estado) => ({ repse: { orden: null }, imss: { orden: estado && { estado } } })
  assert.ok(terminaron(con('en_curso'), con('terminada')))
  assert.ok(terminaron(con('en_curso'), con('error')))
  assert.ok(!terminaron(con('pendiente'), con('en_curso')))
  assert.ok(!terminaron(con('terminada'), con('terminada')))
  assert.ok(!terminaron(null, con('terminada')))
})

test('los botones solo salen con edición de Monitoreo SAT, y piden confirmación', () => {
  const pagina = leer('modulos/sat/pages/RepsePage.vue')
  assert.match(pagina, /<DescargasPortales v-if="puedeDescargar"/)
  assert.match(
    pagina,
    /puedeDescargar = computed\(\(\) => nivelEn\(session, 'sat', 'monitoreo'\) === 'edicion'\)/,
  )
  assert.match(leer('modulos/sat/components/DescargasPortales.vue'), /@click="confirmar\(portal\)"/)
})
