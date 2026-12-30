import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  FILTROS_SAT_INICIALES,
  esMismoFiltro,
  filtrarClientesSat,
  filtrosActivos,
  opcionesDe,
} from '../src/modulos/sat/logica/filtrosSat.js'

// Rebanada 183: filtros de la tabla de «Monitoreo SAT».
const hoy = new Date(2026, 11, 29, 10, 0, 0)
const fila = (nombre, extra = {}) => ({
  rfc: 'ZZT000000AA0',
  nombre,
  constancia: 'hoy',
  opinion: 'positivo',
  opinionResultado: 'positivo',
  efirmaDias: 200,
  estatus: 'ACTIVO',
  regimenes: ['Régimen General de Ley Personas Morales'],
  fechaRevision: '2026-12-29 08:00:00',
  ...extra,
})
const filas = [
  fila('Al día'),
  fila('Falta constancia', { constancia: 'pendiente' }),
  fila('Negativo de ayer', { opinion: 'pendiente', opinionResultado: 'negativo' }),
  fila('Sin opinión', { opinion: 'pendiente', opinionResultado: null }),
  fila('Vencida', { efirmaDias: -1, estatus: 'SUSPENDIDO' }),
  fila('Vence hoy', { efirmaDias: 0 }),
  fila('En 30', { efirmaDias: 30 }),
  fila('En 60', { efirmaDias: 60 }),
  fila('En 90', { efirmaDias: 90, regimenes: ['Régimen Simplificado de Confianza'] }),
  fila('Sin dato', { efirmaDias: null, estatus: '—', regimenes: [] }),
  fila('Vieja', { fechaRevision: '2026-12-18 08:00:00' }),
]
const nombres = (filtros, texto = '') =>
  filtrarClientesSat(filas, { ...FILTROS_SAT_INICIALES, ...filtros }, texto, hoy).map(
    (f) => f.nombre,
  )

test('sin filtros salen todos y no se modifica la lista', () => {
  assert.equal(nombres({}).length, filas.length)
  assert.equal(filtrosActivos(FILTROS_SAT_INICIALES).length, 0)
})

test('lo que falta de hoy: constancia, opinión o cualquiera', () => {
  assert.deepEqual(nombres({ falta: 'constancia' }), ['Falta constancia'])
  assert.deepEqual(nombres({ falta: 'opinion' }), ['Negativo de ayer', 'Sin opinión'])
  assert.deepEqual(nombres({ falta: 'cualquiera' }), [
    'Falta constancia',
    'Negativo de ayer',
    'Sin opinión',
  ])
})

test('la opinión usa el último resultado conocido, igual que la columna', () => {
  assert.deepEqual(nombres({ opinion: 'negativo' }), ['Negativo de ayer'])
  assert.deepEqual(nombres({ opinion: 'pendiente' }), ['Sin opinión'])
  assert.equal(nombres({ opinion: 'positivo' }).length, filas.length - 2)
})

test('la opinión «sin obligaciones» se puede filtrar y su etiqueta se lee bien', () => {
  const lista = [fila('Normal'), fila('Sin', { opinion: 'sin_obligaciones' })]
  const filtros = { ...FILTROS_SAT_INICIALES, opinion: 'sin_obligaciones' }
  assert.deepEqual(
    filtrarClientesSat(lista, filtros, '', hoy).map((f) => f.nombre),
    ['Sin'],
  )
  assert.equal(filtrosActivos(filtros)[0].texto, 'Opinión 32-D: sin obligaciones')
})

test('la e.firma separa la vencida de la que vence en 30, 60 o 90 días y del dato que falta', () => {
  assert.deepEqual(nombres({ efirma: 'vencida' }), ['Vencida'])
  assert.deepEqual(nombres({ efirma: '30' }), ['Vence hoy', 'En 30'])
  assert.deepEqual(nombres({ efirma: '60' }), ['Vence hoy', 'En 30', 'En 60'])
  assert.deepEqual(nombres({ efirma: '90' }), ['Vence hoy', 'En 30', 'En 60', 'En 90'])
  assert.deepEqual(nombres({ efirma: 'sin_dato' }), ['Sin dato'])
  assert.deepEqual(nombres({ efirma: 'riesgo' }), ['Vencida', 'Vence hoy', 'En 30'])
})

test('estatus, régimen, sin revisión reciente y alerta', () => {
  assert.deepEqual(nombres({ estatus: 'SUSPENDIDO' }), ['Vencida'])
  assert.deepEqual(nombres({ regimen: 'Régimen Simplificado de Confianza' }), ['En 90'])
  assert.deepEqual(nombres({ sinRevision: true }), ['Vieja'])
  assert.deepEqual(nombres({ alerta: true }), ['Negativo de ayer', 'Vencida', 'Vence hoy', 'En 30'])
})

test('los filtros se suman entre sí y con la búsqueda por RFC o nombre', () => {
  assert.deepEqual(nombres({ alerta: true, efirma: 'vencida' }), ['Vencida'])
  assert.deepEqual(nombres({ alerta: true }, ' VENCE '), ['Vence hoy'])
  assert.equal(nombres({}, 'zzt0000').length, filas.length)
  assert.deepEqual(nombres({ opinion: 'negativo' }, 'vencida'), [])
  assert.equal(nombres({}, null).length, filas.length)
})

test('las opciones salen de los datos, sin repetir, en orden y sin los vacíos', () => {
  assert.deepEqual(opcionesDe(filas, 'estatus'), ['ACTIVO', 'SUSPENDIDO'])
  assert.deepEqual(opcionesDe(filas, 'regimenes'), [
    'Régimen General de Ley Personas Morales',
    'Régimen Simplificado de Confianza',
  ])
  assert.deepEqual(opcionesDe([fila('x', { regimenes: undefined })], 'regimenes'), [])
})

test('cada filtro activo se nombra con palabras y dice qué quitar', () => {
  const activos = filtrosActivos({
    ...FILTROS_SAT_INICIALES,
    falta: 'opinion',
    efirma: 'riesgo',
    estatus: 'SUSPENDIDO',
    sinRevision: true,
  })
  assert.deepEqual(activos, [
    { clave: 'falta', texto: 'Falta la opinión 32-D de hoy' },
    { clave: 'efirma', texto: 'e.firma: vencida o por vencer' },
    { clave: 'estatus', texto: 'Estatus: Suspendido' },
    { clave: 'sinRevision', texto: 'Sin revisión reciente' },
  ])
})

test('una tarjeta está activa solo si su filtro es el único puesto', () => {
  assert.equal(esMismoFiltro({ ...FILTROS_SAT_INICIALES, alerta: true }, { alerta: true }), true)
  assert.equal(
    esMismoFiltro({ ...FILTROS_SAT_INICIALES, alerta: true, falta: 'opinion' }, { alerta: true }),
    false,
  )
  assert.equal(esMismoFiltro(FILTROS_SAT_INICIALES, { alerta: true }), false)
})

test('la pantalla usa los filtros, las tarjetas y el mensaje correcto cuando nadie coincide', () => {
  const pagina = readFileSync(
    new URL('../src/modulos/sat/pages/MonitoreoSatPage.vue', import.meta.url),
    'utf8',
  )
  assert.match(pagina, /filtrarClientesSat\(/)
  assert.match(pagina, /<FiltrosSat/)
  assert.match(pagina, /:aria-pressed=/)
  // Las filas ya llegan filtradas: Quasar solo usa `no-data-label`, así que ese texto debe cambiar.
  assert.match(pagina, /:no-data-label="mensajeSinFilas"/)
  assert.match(pagina, /fila\.fechaOpinion/)
})
