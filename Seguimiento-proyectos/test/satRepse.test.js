import test from 'node:test'
import assert from 'node:assert/strict'
import {
  avisoEfirma,
  claseRepse,
  estadoRepse,
  etiquetaRepse,
  fechaRepse,
  filtrarRepse,
  origenPeriodo,
  soloRequeridos,
  periodoEstimado,
  periodoRepse,
  textoErrorPortal,
  requiereAtencion,
  tarjetasRepse,
  vencimientoRepse,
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

test('el estado sale del resultado y del vencimiento, en los límites del periodo', () => {
  // HOY es 29-12-2026: están en su periodo los que vencen en enero, febrero y marzo de 2027.
  const casos = [
    [vigente('2027-04-01'), 'vigente'],
    [vigente('2027-03-31'), 'por_vencer'],
    [vigente('2027-01-01'), 'por_vencer'],
    [vigente('2026-12-31'), 'periodo_cerrado'],
    [vigente('2026-12-29'), 'periodo_cerrado'], // el día del vencimiento aún no está vencido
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

test('verde, amarillo y rojo en cada mes del periodo; después, cerrado y vencido', () => {
  const VERDE = 'bg-dg-exito-fondo text-dg-exito'
  const AMARILLO = 'bg-dg-vence-pronto-fondo text-dg-aviso-texto'
  const ROJO = 'bg-dg-error-fondo text-dg-error'
  // Vence el 10-10-2027: el periodo va del 01-07 al 30-09.
  const casos = [
    [new Date(2027, 5, 30), 'Vigente', VERDE],
    [new Date(2027, 6, 1), 'Renovar: mes 1 de 3', VERDE],
    [new Date(2027, 6, 31), 'Renovar: mes 1 de 3', VERDE],
    [new Date(2027, 7, 1), 'Renovar: mes 2 de 3', AMARILLO],
    [new Date(2027, 7, 31), 'Renovar: mes 2 de 3', AMARILLO],
    [new Date(2027, 8, 1), 'Renovar: último mes', ROJO],
    [new Date(2027, 8, 30), 'Renovar: último mes', ROJO],
    [new Date(2027, 9, 1), 'Periodo cerrado', ROJO],
    [new Date(2027, 9, 10), 'Periodo cerrado', ROJO],
    [new Date(2027, 9, 11), 'Vencido', ROJO],
  ]
  for (const [hoy, etiqueta, clase] of casos) {
    assert.equal(etiquetaRepse(vigente('2027-10-10'), hoy), etiqueta, hoy.toDateString())
    assert.equal(claseRepse(vigente('2027-10-10'), hoy), clase, hoy.toDateString())
  }
  assert.equal(etiquetaRepse(fila('c'), HOY), 'Sin consultar')
})

test('el periodo son los tres meses completos antes del mes en que vence (calendario de la STPS)', () => {
  const casos = [
    // Calendario publicado el 21-02-2024: mes en que vence y meses de renovación.
    ['2024-06-15', '2024-03-01', '2024-05-31'],
    ['2025-03-31', '2024-12-01', '2025-02-28'],
    ['2026-01-20', '2025-10-01', '2025-12-31'],
    ['2026-02-01', '2025-11-01', '2026-01-31'],
    ['2026-10-31', '2026-07-01', '2026-09-30'],
    // Un registro real que el despacho ya llevaba con ese periodo.
    ['2027-10-10', '2027-07-01', '2027-09-30'],
    ['2028-03-05', '2027-12-01', '2028-02-29'],
  ]
  for (const [vence, inicio, fin] of casos) {
    assert.deepEqual(periodoRepse(vigente(vence)), { inicio, fin }, vence)
  }
  assert.equal(periodoRepse(vigente(null)), null)
  assert.equal(periodoRepse(fila('x', { resultado: 'no_aparece' })), null)
})

test('avisa si la e.firma vence antes de que termine el periodo, solo durante la renovación', () => {
  // HOY es 29-12-2026; con vencimiento en febrero el periodo termina el 31-01-2027: faltan 33 días.
  const aviso = (vence, efirmaDias) => avisoEfirma(vigente(vence, { efirmaDias }), HOY)
  assert.equal(aviso('2027-02-20', 32), 'Vence antes de que termine el periodo')
  assert.equal(aviso('2027-02-20', -1), 'Renuévala para entrar al portal')
  assert.equal(aviso('2027-02-20', 33), null)
  assert.equal(aviso('2027-02-20', null), null)
  assert.equal(aviso('2028-06-01', 29), null)
})

test('sin vencimiento en el padrón se estima a tres años del registro y mueve el semáforo', () => {
  const sinFecha = (registro, extra) =>
    vigente(null, { fechaRegistro: registro, consultadoEn: '2026-12-29 10:00:00', ...extra })
  assert.deepEqual(vencimientoRepse(sinFecha('2026-10-19')), {
    fecha: '2029-10-19',
    estimada: true,
  })
  assert.deepEqual(vencimientoRepse(sinFecha('2024-02-29')).fecha, '2027-02-28')
  // La fecha oficial siempre gana.
  assert.deepEqual(vencimientoRepse(vigente('2027-04-23', { fechaRegistro: '2020-01-01' })), {
    fecha: '2027-04-23',
    estimada: false,
  })
  assert.deepEqual(periodoRepse(sinFecha('2026-10-19')), {
    inicio: '2029-07-01',
    fin: '2029-09-30',
  })
  assert.equal(vigenciaRepse(sinFecha('2026-10-19')), '19-10-2029 (estimada)')
  assert.equal(etiquetaRepse(sinFecha('2024-02-10'), HOY), 'Renovar: mes 2 de 3')
  assert.equal(
    avisoEfirma(sinFecha('2024-02-10', { efirmaDias: 20 }), HOY),
    'Vence antes de que termine el periodo',
  )
})

test('no estima si falta el registro o si al consultar esa fecha ya había pasado', () => {
  // El padrón lo dio por vigente después de los tres años: se renovó y la suma no sirve.
  const renovado = vigente(null, {
    fechaRegistro: '2022-05-01',
    consultadoEn: '2026-12-29 10:00:00',
  })
  assert.equal(vencimientoRepse(renovado), null)
  assert.equal(etiquetaRepse(renovado, HOY), 'Vigente')
  assert.equal(vigenciaRepse(renovado), 'Sin fecha')
  assert.equal(vencimientoRepse(vigente(null)), null)
  assert.equal(vencimientoRepse(fila('x', { resultado: 'no_aparece' })), null)
  // Consultado antes de vencer y ya pasada la fecha estimada: vencido, no «Vigente».
  const pasado = vigente(null, { fechaRegistro: '2023-12-20', consultadoEn: '2026-11-01 10:00:00' })
  assert.equal(etiquetaRepse(pasado, HOY), 'Vencido')
})

test('la vista solo muestra a los marcados «Sí», los mismos que lee el motor', () => {
  const filas = [fila('a', { requiere: true }), fila('b', { requiere: false }), fila('c')]
  assert.deepEqual(
    soloRequeridos(filas).map((f) => f.nombre),
    ['a'],
  )
})

test('requieren atención los que no están vigentes o ya no se pueden renovar', () => {
  for (const resultado of ['sin_vigencia', 'no_aparece']) {
    assert.equal(requiereAtencion(fila('x', { resultado }), HOY), true, resultado)
  }
  assert.equal(requiereAtencion(vigente('2026-01-01'), HOY), true)
  assert.equal(requiereAtencion(vigente('2027-01-01'), HOY), false)
  // Con el periodo cerrado ya no se puede renovar: cuenta igual que un vencido.
  assert.equal(requiereAtencion(vigente('2026-12-31'), HOY), true)
  assert.equal(requiereAtencion(fila('x'), HOY), false)
})

const lista = [
  fila('Árbol Verde', {
    rfc: 'ARV010101AAA',
    resultado: 'vigente',
    fechaVencimiento: '2028-01-01',
  }),
  fila('Beta', { resultado: 'vigente', fechaVencimiento: '2027-01-15' }),
  fila('Gama', { resultado: 'no_aparece' }),
  fila('Delta'),
  fila('Zeta periodo cerrado', { resultado: 'vigente', fechaVencimiento: '2026-12-31' }),
]

test('las tarjetas cuentan y filtran lo mismo', () => {
  const tarjetas = tarjetasRepse(lista, HOY)
  assert.deepEqual(
    tarjetas.map((t) => [t.clave, t.etiqueta, t.valor]),
    [
      ['vigente', 'Vigentes', 1],
      ['por_vencer', 'Por vencer', 1],
      ['atencion', 'Requieren atención', 2],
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

// Rebanada 202b: el periodo leído en el portal gana al calculado.
const PORTAL = { inicio: '2026-11-01', fin: '2027-01-31', leidoEn: '2026-12-29 10:00:00' }

test('con lectura del portal, el estado y el semáforo salen de ese periodo', () => {
  const leida = vigente('2027-10-10', { portal: PORTAL })
  assert.deepEqual(periodoRepse(leida), { inicio: PORTAL.inicio, fin: PORTAL.fin })
  assert.equal(etiquetaRepse(leida, HOY), 'Renovar: mes 2 de 3')
  assert.equal(estadoRepse(leida, new Date(2027, 1, 1)), 'periodo_cerrado')
  assert.equal(estadoRepse(leida, new Date(2027, 9, 11)), 'vencido')
  assert.equal(etiquetaRepse(vigente('2027-10-10', { portal: null }), HOY), 'Vigente')
})

test('un periodo del portal sirve aunque el padrón no traiga vencimiento', () => {
  const leida = vigente(null, { portal: PORTAL })
  assert.equal(estadoRepse(leida, HOY), 'por_vencer')
  assert.equal(estadoRepse(leida, new Date(2027, 1, 1)), 'periodo_cerrado')
  assert.equal(periodoEstimado(leida), false)
  assert.equal(periodoEstimado(vigente(null)), false)
  const estimada = { fechaRegistro: '2024-10-19', consultadoEn: '2026-12-29 09:00:00' }
  assert.equal(periodoEstimado(vigente(null, estimada)), true)
  assert.equal(periodoEstimado(vigente(null, { ...estimada, portal: PORTAL })), false)
})

test('un periodo del portal con más o menos de tres meses no rompe el semáforo', () => {
  const largo = vigente('2027-10-10', { portal: { ...PORTAL, inicio: '2026-08-01' } })
  assert.equal(etiquetaRepse(largo, HOY), 'Renovar: mes 2 de 3')
  const ultimo = vigente('2027-10-10', {
    portal: { ...PORTAL, inicio: '2026-12-01', fin: '2026-12-31' },
  })
  assert.equal(etiquetaRepse(ultimo, HOY), 'Renovar: último mes')
  const primero = vigente('2027-10-10', { portal: { ...PORTAL, fin: '2027-06-30' } })
  assert.equal(etiquetaRepse(primero, HOY), 'Renovar: mes 1 de 3')
})

test('el origen dice si está confirmado y muestra el calculado solo si no coincide', () => {
  assert.equal(origenPeriodo(vigente('2027-10-10')), 'Calculado con el vencimiento')
  assert.equal(origenPeriodo(vigente(null)), null)
  assert.equal(
    origenPeriodo(vigente('2027-02-10', { portal: PORTAL })),
    'Confirmado en el portal el 29-12-2026',
  )
  assert.equal(
    origenPeriodo(vigente('2027-10-10', { portal: PORTAL })),
    'Confirmado en el portal el 29-12-2026. El calculado era del 01-07-2027 al 30-09-2027',
  )
})

test('la falla de lectura se explica con su fecha; un motivo desconocido también tiene texto', () => {
  const con = (motivo) =>
    vigente('2027-10-10', { portalError: { motivo, en: '2026-12-29 10:00:00' } })
  assert.equal(textoErrorPortal(vigente('2027-10-10')), null)
  assert.match(textoErrorPortal(con('rechazada')), /^El 29-12-2026 .*rechazó la e\.firma/)
  const textos = ['rechazada', 'captcha', 'sin_periodo', 'efirma', 'portal'].map((m) =>
    textoErrorPortal(con(m)),
  )
  assert.equal(new Set(textos).size, 5)
  assert.equal(textoErrorPortal(con('otro')), textoErrorPortal(con('portal')))
})

test('la pantalla es de consulta: no cambia «¿Requiere REPSE?» ni selecciona clientes', async () => {
  const { readFileSync } = await import('node:fs')
  const pantalla = readFileSync(
    new URL('../src/modulos/sat/pages/RepsePage.vue', import.meta.url),
    'utf8',
  )
  assert.doesNotMatch(pantalla, /q-select|q-checkbox|fijarRequiere/)
  assert.match(pantalla, /soloRequeridos\(/)
  assert.match(pantalla, /@click="consultar\(props\.row\)"/)
})
