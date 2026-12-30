import test from 'node:test'
import assert from 'node:assert/strict'
import {
  avisoEfirma,
  claseRepse,
  estadoRepse,
  etiquetaRepse,
  fechaRepse,
  filtrarRepse,
  periodoRepse,
  requiereAtencion,
  tarjetasRepse,
  vigenciaRepse,
} from '../src/modulos/sat/logica/estadoRepse.js'
import { crearSatService } from '../src/services/satService.js'

// Rebanada 189: estados, tarjetas y búsqueda de la vista «REPSE».

const HOY = new Date(2026, 11, 29) // 29-12-2026

const fila = (nombre, extra = {}) => ({
  clienteId: nombre,
  nombre,
  rfc: 'AAA010101AAA',
  consultable: true,
  requiere: null,
  resultado: null,
  fechaVencimiento: null,
  ...extra,
})
const vigente = (vence, extra) =>
  fila('v', { resultado: 'vigente', fechaVencimiento: vence, ...extra })

test('el estado sale del resultado y del vencimiento, con el límite exacto de tres meses', () => {
  const casos = [
    [vigente('2027-03-30'), 'vigente'],
    [vigente('2027-03-29'), 'por_vencer'],
    [vigente('2026-12-29'), 'por_vencer'], // el día del vencimiento aún no está vencido
    [vigente('2026-12-28'), 'vencido'],
    [vigente(null), 'vigente'], // el padrón tiene registros vigentes sin fecha
    [fila('a', { resultado: 'sin_vigencia' }), 'sin_vigencia'],
    [fila('b', { resultado: 'no_aparece' }), 'no_aparece'],
    [fila('c'), 'sin_consultar'],
    [fila('d', { consultable: false, rfc: '' }), 'sin_rfc'],
  ]
  for (const [caso, esperado] of casos) {
    assert.equal(estadoRepse(caso, HOY), esperado, `${caso.nombre} ${caso.fechaVencimiento}`)
  }
})

test('tres meses de calendario: a fin de mes se toma el último día del mes destino', () => {
  const hoy = new Date(2026, 10, 30) // 30-11-2026: el límite es el 28-02-2027
  assert.equal(estadoRepse(vigente('2027-02-28'), hoy), 'por_vencer')
  assert.equal(estadoRepse(vigente('2027-03-01'), hoy), 'vigente')
})

test('dentro del periodo, verde el primer mes, amarillo el segundo y rojo el último', () => {
  const VERDE = 'bg-dg-exito-fondo text-dg-exito'
  const AMARILLO = 'bg-dg-vence-pronto-fondo text-dg-aviso-texto'
  const ROJO = 'bg-dg-error-fondo text-dg-error'
  // Vence el 31-01-2027: el periodo empieza el 31-10-2026.
  const casos = [
    [new Date(2026, 9, 30), 'Vigente', VERDE],
    [new Date(2026, 9, 31), 'Renovar: mes 1 de 3', VERDE],
    [new Date(2026, 10, 29), 'Renovar: mes 1 de 3', VERDE],
    [new Date(2026, 10, 30), 'Renovar: mes 2 de 3', AMARILLO],
    [new Date(2026, 11, 30), 'Renovar: mes 2 de 3', AMARILLO],
    [new Date(2026, 11, 31), 'Renovar: último mes', ROJO],
    [new Date(2027, 0, 31), 'Renovar: último mes', ROJO],
    [new Date(2027, 1, 1), 'Vencido', ROJO],
  ]
  for (const [hoy, etiqueta, clase] of casos) {
    assert.equal(etiquetaRepse(vigente('2027-01-31'), hoy), etiqueta, hoy.toDateString())
    assert.equal(claseRepse(vigente('2027-01-31'), hoy), clase, hoy.toDateString())
  }
  assert.equal(etiquetaRepse(fila('c'), HOY), 'Sin consultar')
})

test('el periodo de renovación va de tres meses antes hasta el vencimiento', () => {
  assert.deepEqual(periodoRepse(vigente('2027-09-30')), { inicio: '2027-06-30', fin: '2027-09-30' })
  assert.deepEqual(periodoRepse(vigente('2027-05-31')), { inicio: '2027-02-28', fin: '2027-05-31' })
  assert.equal(periodoRepse(vigente(null)), null)
  assert.equal(periodoRepse(fila('x', { resultado: 'no_aparece' })), null)
})

test('avisa si la e.firma vence antes que el REPSE, solo durante la renovación', () => {
  // HOY es 29-12-2026 y el REPSE vence el 28-01-2027: faltan 30 días.
  const aviso = (vence, efirmaDias) => avisoEfirma(vigente(vence, { efirmaDias }), HOY)
  assert.equal(aviso('2027-01-28', 29), 'Vence antes que el REPSE')
  assert.equal(aviso('2027-01-28', -1), 'Renuévala para entrar al portal')
  assert.equal(aviso('2027-01-28', 30), null)
  assert.equal(aviso('2027-01-28', null), null)
  assert.equal(aviso('2028-06-01', 29), null)
})

test('requieren atención los «Sí» con problema y los vencidos sin marcar; un «No» nunca', () => {
  for (const resultado of ['sin_vigencia', 'no_aparece']) {
    assert.equal(requiereAtencion(fila('x', { resultado, requiere: true }), HOY), true, resultado)
    assert.equal(requiereAtencion(fila('x', { resultado }), HOY), false, resultado)
  }
  assert.equal(requiereAtencion(vigente('2026-01-01', { requiere: true }), HOY), true)
  assert.equal(requiereAtencion(vigente('2026-01-01'), HOY), true)
  assert.equal(requiereAtencion(vigente('2026-01-01', { requiere: false }), HOY), false)
  assert.equal(requiereAtencion(vigente('2027-01-01', { requiere: true }), HOY), false)
  assert.equal(requiereAtencion(fila('x', { requiere: true }), HOY), false)
})

const lista = [
  fila('Árbol Verde', {
    rfc: 'ARV010101AAA',
    resultado: 'vigente',
    fechaVencimiento: '2028-01-01',
  }),
  fila('Beta', { resultado: 'vigente', fechaVencimiento: '2027-01-15', requiere: true }),
  fila('Gama', { resultado: 'no_aparece', requiere: true }),
  fila('Delta'),
  fila('Épsilon', { requiere: false }),
]

test('las tarjetas cuentan y filtran lo mismo; quien aparece vigente no queda «por definir»', () => {
  const tarjetas = tarjetasRepse(lista, HOY)
  assert.deepEqual(
    tarjetas.map((t) => [t.clave, t.etiqueta, t.valor]),
    [
      ['vigente', 'Vigentes', 1],
      ['por_vencer', 'Por vencer', 1],
      ['atencion', 'Requieren atención', 1],
      ['por_definir', 'Por definir', 1],
    ],
  )
  for (const t of tarjetas) assert.equal(filtrarRepse(lista, t.clave, '', HOY).length, t.valor)
})

test('busca por cliente o RFC sin acentos, y sin filtro ni búsqueda muestra todos', () => {
  const nombres = (busqueda) => filtrarRepse(lista, null, busqueda, HOY).map((f) => f.nombre)
  assert.deepEqual(nombres('arbol'), ['Árbol Verde'])
  assert.deepEqual(nombres('arv01'), ['Árbol Verde'])
  assert.deepEqual(
    nombres('  '),
    lista.map((f) => f.nombre),
  )
  assert.deepEqual(filtrarRepse(lista, null, null, HOY).length, lista.length)
})

test('las fechas se muestran como DD-MM-AAAA sin desplazar el día', () => {
  assert.equal(fechaRepse('2027-04-23'), '23-04-2027')
  assert.equal(fechaRepse('2026-12-29 18:05:00'), '29-12-2026')
  assert.equal(fechaRepse(null), '—')
})

test('la vigencia dice «Sin fecha» si el registro vigente no la trae', () => {
  assert.equal(vigenciaRepse(vigente('2027-04-23')), '23-04-2027')
  assert.equal(vigenciaRepse(vigente(null)), 'Sin fecha')
  assert.equal(vigenciaRepse(fila('x', { resultado: 'no_aparece' })), '—')
})

test('el servicio usa las tres rutas y espera más que el portal al consultar', async () => {
  const llamadas = []
  const api = {
    get: async (ruta) => (llamadas.push(['GET', ruta]), { data: { clientes: [] } }),
    post: async (ruta, _cuerpo, opciones) => (
      llamadas.push(['POST', ruta, opciones.timeout]),
      { data: { cliente: { clienteId: 7 } } }
    ),
    patch: async (ruta, cuerpo) => (
      llamadas.push(['PATCH', ruta, cuerpo]),
      { data: { cliente: { clienteId: 7 } } }
    ),
  }
  const servicio = crearSatService({ api })
  assert.deepEqual(await servicio.obtenerRepse(), [])
  assert.deepEqual(await servicio.consultarRepse(7), { clienteId: 7 })
  await servicio.fijarRequiereRepse(7, null)
  assert.deepEqual(llamadas, [
    ['GET', '/sat/repse'],
    ['POST', '/sat/repse/7/consultar', 60000],
    ['PATCH', '/sat/repse/7', { requiere: null }],
  ])
  const vacia = { get: async () => ({ data: {} }) }
  await assert.rejects(
    crearSatService({ api: vacia }).obtenerRepse(),
    (e) => e.estado === 'respuesta_inesperada',
  )
})

test('el menú (lateral y dock) solo ofrece «REPSE» con acceso y la ruta declara su sección', async () => {
  const { readFileSync } = await import('node:fs')
  const leer = (ruta) => readFileSync(new URL(`../src/${ruta}`, import.meta.url), 'utf8')
  assert.match(
    leer('layouts/MaquetaLayout.vue'),
    /nivelEn\(session, MODULOS\.sat, 'repse'\) !== 'sin_acceso'/,
  )
  assert.match(
    leer('router/index.js'),
    /path: 'sat\/repse',\s+name: 'sat-repse',[\s\S]{0,300}?seccion: 'repse'/,
  )
})
