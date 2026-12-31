// Rebanada 205: tabla «Seguridad social».
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  celdaImss,
  conDocumentos,
  filtrarCumplimiento,
  sinRepse,
  tarjetasCumplimiento,
} from '../src/modulos/sat/logica/tablaCumplimiento.js'

const HOY = new Date(2026, 11, 29) // 29-12-2026

const SIN_IMSS = { requiere: null, opinion: null, falla: null }
const opinion = (sentido) => ({ id: 1, sentido, fecha: '2026-12-29 11:04:00' })
const fila = (nombre, { imss = {}, ...extra } = {}) => ({
  clienteId: nombre,
  nombre,
  rfc: 'AAA010101AAA',
  consultable: true,
  requiere: null,
  resultado: null,
  fechaVencimiento: null,
  ...extra,
  imss: { ...SIN_IMSS, ...imss },
})
const conRepse = (fechaVencimiento) => ({
  requiere: true,
  resultado: 'vigente',
  fechaVencimiento,
})
const nombres = (filas) => filas.map((f) => f.nombre)

test('salen los que tienen algo que mostrar: REPSE en «Sí», descarga del IMSS en «Sí» o una opinión', () => {
  const filas = [
    fila('repse', { requiere: true }),
    fila('marcado', { imss: { requiere: true } }),
    fila('con opinión sin marca', { imss: { opinion: opinion('positiva') } }),
    fila('nada'),
    // Tiene un registro guardado, pero ya no se le revisa.
    fila('en no', { ...conRepse('2020-01-01'), requiere: false, imss: { requiere: false } }),
  ]
  assert.deepEqual(nombres(conDocumentos(filas)), ['repse', 'marcado', 'con opinión sin marca'])
})

const lista = [
  fila('Árbol Verde', {
    rfc: 'ARV010101AAA',
    ...conRepse('2028-01-01'),
    imss: { opinion: opinion('positiva') },
  }),
  fila('Vigente y negativa', { ...conRepse('2028-01-01'), imss: { opinion: opinion('negativa') } }),
  fila('Por vencer', { ...conRepse('2027-01-15') }),
  fila('Cerrado', { ...conRepse('2026-12-31') }),
  fila('Sin consultar', { requiere: true }),
  fila('Marcado sin opinión', { imss: { requiere: true } }),
  fila('Positiva con falla', {
    imss: {
      requiere: true,
      opinion: opinion('positiva'),
      falla: { motivo: 'portal', en: '2026-12-29 17:00:00' },
    },
  }),
  fila('PDF ilegible', { imss: { opinion: opinion(null) } }),
  fila('Sin opinión', { imss: { opinion: opinion('sin_opinion') } }),
  fila('REPSE vigente y sin opinión', {
    ...conRepse('2028-01-01'),
    imss: { opinion: opinion('sin_opinion') },
  }),
  // Su registro vencido no cuenta: no requiere REPSE.
  fila('Solo IMSS', {
    ...conRepse('2020-01-01'),
    requiere: false,
    imss: { opinion: opinion('positiva') },
  }),
]

test('cada tarjeta mira todos los documentos y filtra a los mismos que cuenta', () => {
  const esperado = {
    al_dia: ['Árbol Verde', 'Solo IMSS'],
    por_vencer: ['Por vencer'],
    atencion: ['Vigente y negativa', 'Cerrado'],
    falta: ['Sin consultar', 'Marcado sin opinión', 'Positiva con falla', 'PDF ilegible'],
  }
  const tarjetas = tarjetasCumplimiento(lista, HOY)
  assert.deepEqual(
    tarjetas.map((t) => t.etiqueta),
    ['Al día', 'Por vencer', 'Requieren atención', 'Falta información'],
  )
  for (const { clave, valor } of tarjetas) {
    assert.deepEqual(nombres(filtrarCumplimiento(lista, clave, '', HOY)), esperado[clave], clave)
    assert.equal(valor, esperado[clave].length, clave)
  }
})

test('busca por cliente o RFC sin acentos, junto con la tarjeta', () => {
  const buscar = (texto, filtro = null) => nombres(filtrarCumplimiento(lista, filtro, texto, HOY))
  assert.deepEqual(buscar('arbol'), ['Árbol Verde'])
  assert.deepEqual(buscar('arv01'), ['Árbol Verde'])
  assert.deepEqual(buscar('arbol', 'atencion'), [])
  assert.equal(buscar('  ').length, lista.length)
  assert.equal(buscar(null).length, lista.length)
})

test('las celdas dicen por qué no hay dato, sin inventar un resultado', () => {
  const celda = (imss) => celdaImss(fila('x', { imss }))
  assert.equal(celda({ opinion: opinion('negativa') }).etiqueta, 'Negativa')
  assert.match(celda({ opinion: opinion('negativa') }).clase, /error/)
  assert.equal(celda({ opinion: opinion(null) }).etiqueta, 'Revisa el PDF')
  assert.equal(celda({ requiere: true }).etiqueta, 'Sin descargar')
  assert.deepEqual(celda({ requiere: false }), { etiqueta: 'No se descarga', clase: null })
  assert.deepEqual(celda({}), { etiqueta: 'Por definir', clase: null })
  assert.deepEqual(
    [true, false, null].map((requiere) => sinRepse({ requiere })),
    [null, 'No requiere', 'Por definir'],
  )
})

test('la pantalla enlaza el PDF en el visor y solo consulta el padrón a quien requiere REPSE', () => {
  const leer = (ruta) =>
    readFileSync(new URL(`../src/modulos/sat/${ruta}`, import.meta.url), 'utf8')
  assert.match(
    leer('components/CeldaImss.vue'),
    /name: 'sat-visor', query: \{ rfc: [^}]+, tipo: 'imss' \}/,
  )
  assert.match(
    leer('pages/RepsePage.vue'),
    /puedeEditar\.value && fila\.requiere === true && fila\.consultable/,
  )
})
