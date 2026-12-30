import test from 'node:test'
import assert from 'node:assert/strict'
import {
  claseEfirma,
  textoEfirma,
  etiquetaOpinion,
  opinionMostrada,
  tieneAlerta,
  ordenarPorUrgencia,
  ordenarOpinion,
  diasHabilesSinRevision,
  sinRevisionReciente,
} from '../src/modulos/sat/logica/urgenciaSat.js'

// Fila mínima como la que devuelve GET /sat/resumen.
const fila = (extra = {}) => ({
  rfc: 'ZZT000000AA0',
  nombre: 'Cliente',
  constancia: 'hoy',
  opinion: 'positivo',
  opinionResultado: 'positivo',
  efirmaDias: 200,
  ...extra,
})

test('la opinión mostrada es la de hoy o, si falta, el último resultado conocido', () => {
  assert.equal(opinionMostrada(fila({ opinion: 'negativo' })), 'negativo')
  assert.equal(
    opinionMostrada(fila({ opinion: 'pendiente', opinionResultado: 'negativo' })),
    'negativo',
  )
  assert.equal(opinionMostrada(fila({ opinion: 'pendiente', opinionResultado: null })), 'pendiente')
})

test('hay alerta con opinión negativa (aunque sea de otro día) o e.firma a 30 días o menos', () => {
  assert.equal(tieneAlerta(fila({ opinion: 'pendiente', opinionResultado: 'negativo' })), true)
  assert.equal(tieneAlerta(fila({ efirmaDias: 30 })), true)
  assert.equal(tieneAlerta(fila({ efirmaDias: -2 })), true)
  assert.equal(tieneAlerta(fila({ efirmaDias: 31 })), false)
  assert.equal(tieneAlerta(fila({ efirmaDias: null })), false)
})

test('orden por urgencia: e.firma vencida, negativo, e.firma por vencer, pendientes y el resto', () => {
  const filas = [
    fila({ nombre: 'E al día' }),
    fila({ nombre: 'D pendiente', constancia: 'pendiente' }),
    fila({ nombre: 'C por vencer', efirmaDias: 12 }),
    fila({ nombre: 'B negativo', opinion: 'pendiente', opinionResultado: 'negativo' }),
    fila({ nombre: 'A vencida', efirmaDias: -3 }),
  ]
  assert.deepEqual(
    ordenarPorUrgencia(filas).map((f) => f.nombre),
    ['A vencida', 'B negativo', 'C por vencer', 'D pendiente', 'E al día'],
  )
})

test('dentro del mismo grupo se ordena por nombre y no se modifica la lista original', () => {
  const filas = [fila({ nombre: 'Zeta' }), fila({ nombre: 'Álamo' }), fila({ nombre: 'beta' })]
  const copia = [...filas]
  assert.deepEqual(
    ordenarPorUrgencia(filas).map((f) => f.nombre),
    ['Álamo', 'beta', 'Zeta'],
  )
  assert.deepEqual(filas, copia)
})

test('una opinión de hoy pendiente sin resultado previo cuenta como pendiente', () => {
  const filas = [
    fila({ nombre: 'A al día' }),
    fila({ nombre: 'B sin opinión', opinion: 'pendiente', opinionResultado: null }),
  ]
  assert.deepEqual(
    ordenarPorUrgencia(filas).map((f) => f.nombre),
    ['B sin opinión', 'A al día'],
  )
})

test('al ordenar la columna de opinión: negativo, pendiente y positivo', () => {
  const negativo = fila({ opinion: 'negativo' })
  const pendiente = fila({ opinion: 'pendiente', opinionResultado: null })
  const positivo = fila()
  const lista = [positivo, pendiente, negativo].sort((a, b) => ordenarOpinion(a, b))
  assert.deepEqual(lista, [negativo, pendiente, positivo])
})

// Rebanada 195: «sin obligaciones» y «no inscrito» informan, no alertan.
test('sin obligaciones tiene su etiqueta, no es alerta ni pendiente y va antes de lo positivo', () => {
  const sin = fila({ opinion: 'sin_obligaciones', opinionResultado: 'sin_obligaciones' })
  assert.equal(etiquetaOpinion('sin_obligaciones'), 'Sin obligaciones')
  assert.equal(etiquetaOpinion('no_inscrito'), 'No inscrito')
  assert.equal(tieneAlerta(sin), false)
  const pendiente = fila({ opinion: 'pendiente', opinionResultado: null })
  assert.deepEqual([fila(), sin, pendiente].sort(ordenarOpinion), [pendiente, sin, fila()])
})

// Rebanada 138: «Sin revisión reciente» = más de 3 días hábiles (lunes a viernes) desde la última revisión.
const dia = (d) => new Date(2026, 11, d, 10, 0, 0) // diciembre de 2026: el 14 es lunes

test('los días hábiles sin revisión no cuentan sábados ni domingos ni el día de la revisión', () => {
  assert.equal(diasHabilesSinRevision('2026-12-14 08:00:00', dia(14)), 0)
  assert.equal(diasHabilesSinRevision('2026-12-14 08:00:00', dia(17)), 3)
  assert.equal(diasHabilesSinRevision('2026-12-18 08:00:00', dia(21)), 1) // viernes → lunes
  assert.equal(diasHabilesSinRevision('2026-12-19 08:00:00', dia(23)), 3) // sábado → miércoles
})

test('sin revisión reciente: hasta 3 días hábiles es reciente y a partir del cuarto no', () => {
  assert.equal(sinRevisionReciente(fila({ fechaRevision: '2026-12-14 08:00:00' }), dia(17)), false)
  assert.equal(sinRevisionReciente(fila({ fechaRevision: '2026-12-14 08:00:00' }), dia(18)), true)
  assert.equal(sinRevisionReciente(fila({ fechaRevision: '2026-12-18 08:00:00' }), dia(23)), false)
  assert.equal(sinRevisionReciente(fila({ fechaRevision: '2026-12-18 08:00:00' }), dia(24)), true)
})

test('el fin de semana no hace vieja una revisión del viernes', () => {
  assert.equal(sinRevisionReciente(fila({ fechaRevision: '2026-12-18 07:00:00' }), dia(20)), false)
})

test('sin fecha válida o con fecha futura no se marca como sin revisión reciente', () => {
  assert.equal(diasHabilesSinRevision(undefined, dia(18)), null)
  assert.equal(diasHabilesSinRevision('no es fecha', dia(18)), null)
  assert.equal(sinRevisionReciente(fila(), dia(18)), false)
  assert.equal(diasHabilesSinRevision('2026-12-21 08:00:00', dia(18)), 0)
})

test('acepta la fecha ISO con zona horaria que también devuelve la API', () => {
  const iso = new Date(2026, 11, 14, 9, 0, 0).toISOString()
  assert.equal(diasHabilesSinRevision(iso, dia(17)), 3)
})

test('la e.firma va en verde de 90 a 61 días, amarillo de 60 a 31 y rojo desde 30', () => {
  const VERDE = 'bg-dg-exito-fondo text-dg-exito'
  const AMARILLO = 'bg-dg-vence-pronto-fondo text-dg-aviso-texto'
  const ROJO = 'bg-dg-error-fondo text-dg-error'
  const casos = [
    [91, ''],
    [90, VERDE],
    [61, VERDE],
    [60, AMARILLO],
    [31, AMARILLO],
    [30, ROJO],
    [0, ROJO],
    [-1, ROJO],
    [null, 'text-dg-texto-secundario'],
  ]
  for (const [dias, clase] of casos) assert.equal(claseEfirma(dias), clase, `${dias} días`)
  assert.equal(textoEfirma(null), 'Sin dato')
  assert.equal(textoEfirma(1), 'En 1 día')
  assert.equal(textoEfirma(45), 'En 45 días')
  assert.equal(textoEfirma(-5), 'Venció hace 5 días')
})
