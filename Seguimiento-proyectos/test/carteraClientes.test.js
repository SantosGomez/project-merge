// Pruebas de la cartera de clientes de «Mi perfil»: se deriva de los casos propios.

import test, { describe } from 'node:test'
import assert from 'node:assert/strict'

import {
  carteraDeClientes,
  combinarCarteraConCasos,
  filtrarClientes,
} from '../src/utils/carteraClientes.js'

const caso = (cliente, estado, extra = {}) => ({
  contador_id: 7,
  cliente,
  estado,
  importante: 0,
  creado_en: '2026-11-01 10:00:00',
  ...extra,
})

test('agrupa los casos propios por cliente sin distinguir mayúsculas, acentos ni espacios de sobra', () => {
  const casos = [
    caso('Ácme ', 'pendiente'),
    caso('acme', 'finalizado'),
    caso('  ACME', 'en_proceso'),
    caso('Beta  Sur', 'pendiente'),
    caso('beta sur', 'pendiente'),
    caso('Acme', 'pendiente', { contador_id: 8 }),
    caso('Otro', 'pendiente', { contador_id: 8 }),
  ]

  const cartera = carteraDeClientes(casos, 7)

  assert.deepEqual(
    cartera.map((c) => [c.clave, c.total]),
    [
      ['acme', 3],
      ['beta sur', 2],
    ],
  )
})

test('compara el contador como número', () => {
  const cartera = carteraDeClientes([caso('Acme', 'pendiente', { contador_id: '7' })], 7)

  assert.equal(cartera.length, 1)
})

test('el nombre es la forma escrita en el caso más reciente', () => {
  const casos = [
    caso('acme', 'pendiente', { creado_en: '2026-11-01 10:00:00' }),
    caso('Ácme', 'pendiente', { creado_en: '2026-11-05 09:00:00' }),
    caso('ACME', 'pendiente', { creado_en: '2026-11-03 10:00:00' }),
  ]

  assert.equal(carteraDeClientes(casos, 7)[0].nombre, 'Ácme')
})

test('cuenta abiertos (Pendiente y En proceso), finalizados y total', () => {
  const casos = [
    caso('Acme', 'pendiente'),
    caso('Acme', 'en_proceso'),
    caso('Acme', 'en_proceso'),
    caso('Acme', 'finalizado'),
  ]

  assert.deepEqual(carteraDeClientes(casos, 7)[0], {
    clave: 'acme',
    nombre: 'Acme',
    abiertos: 3,
    finalizados: 1,
    total: 4,
    importante: false,
  })
})

test('importante es true solo si hay un caso abierto marcado como importante', () => {
  const casos = [
    caso('Acme', 'pendiente', { importante: 1 }),
    caso('Beta', 'finalizado', { importante: 1 }),
    caso('Beta', 'pendiente', { importante: 0 }),
    caso('Gama', 'en_proceso', { importante: true }),
  ]

  const porClave = Object.fromEntries(
    carteraDeClientes(casos, 7).map((c) => [c.clave, c.importante]),
  )

  assert.deepEqual(porClave, { acme: true, beta: false, gama: true })
})

test('ordena: más abiertos primero, empate por nombre en español y sin abiertos al final', () => {
  const casos = [
    caso('Zeta', 'pendiente'),
    caso('Ñandú', 'pendiente'),
    caso('Álamo', 'pendiente'),
    caso('Álamo', 'en_proceso'),
    caso('Omega', 'finalizado'),
    caso('Beta', 'finalizado'),
    caso('Beta', 'finalizado'),
  ]

  assert.deepEqual(
    carteraDeClientes(casos, 7).map((c) => c.nombre),
    ['Álamo', 'Ñandú', 'Zeta', 'Beta', 'Omega'],
  )
})

describe('combinarCarteraConCasos (rebanada 56d)', () => {
  const cliente = (id, nombre, extra = {}) => ({
    id,
    clave: `C${id}`,
    nombre,
    activo: true,
    ...extra,
  })

  test('lista la cartera real y suma las cifras de casos por nombre normalizado', () => {
    const catalogo = [cliente(1, 'Ácme'), cliente(2, 'Beta  Sur')]
    const casos = [
      caso('acme', 'pendiente'),
      caso('ACME', 'finalizado'),
      caso('beta sur', 'en_proceso', { importante: 1 }),
      caso('Ajeno', 'pendiente'),
    ]

    const cartera = combinarCarteraConCasos(catalogo, casos, 7)

    assert.deepEqual(
      cartera.map((c) => [c.nombre, c.abiertos, c.finalizados, c.total, c.importante]),
      [
        ['Ácme', 1, 1, 2, false],
        ['Beta  Sur', 1, 0, 1, true],
      ],
    )
  })

  test('los casos que no coinciden con ningún cliente del catálogo no aparecen', () => {
    const cartera = combinarCarteraConCasos([cliente(1, 'Acme')], [caso('Otro', 'pendiente')], 7)

    assert.deepEqual(
      cartera.map((c) => [c.nombre, c.total]),
      [['Acme', 0]],
    )
  })

  test('incluye clientes inactivos, los deja al final y conserva su clave nula', () => {
    const catalogo = [cliente(1, 'Zeta', { activo: false, clave: null }), cliente(2, 'Alfa')]

    const cartera = combinarCarteraConCasos(catalogo, [], 7)

    assert.deepEqual(
      cartera.map((c) => [c.nombre, c.activo, c.clave]),
      [
        ['Alfa', true, 'C2'],
        ['Zeta', false, null],
      ],
    )
  })

  test('ordena por abiertos y luego por nombre dentro de los activos', () => {
    const catalogo = [cliente(1, 'Zeta'), cliente(2, 'Alfa'), cliente(3, 'Beta')]
    const casos = [caso('Alfa', 'pendiente'), caso('Alfa', 'en_proceso')]

    const cartera = combinarCarteraConCasos(catalogo, casos, 7)

    assert.deepEqual(
      cartera.map((c) => c.nombre),
      ['Alfa', 'Beta', 'Zeta'],
    )
  })
})

describe('combinarCarteraConCasos por cliente_id (rebanada 63d)', () => {
  const cliente = (id, nombre) => ({ id, clave: `C${id}`, nombre, activo: true })
  const cifras = (cartera) => cartera.map((c) => [c.nombre, c.abiertos, c.finalizados, c.total])

  test('un caso con cliente_id cuenta por id aunque su texto no se parezca al nombre', () => {
    const catalogo = [cliente(1, 'Acme'), cliente(2, 'Beta')]
    const casos = [
      caso('texto escrito a mano', 'pendiente', { cliente_id: 2 }),
      caso('otro texto', 'finalizado', { cliente_id: 2 }),
    ]

    assert.deepEqual(cifras(combinarCarteraConCasos(catalogo, casos, 7)), [
      ['Beta', 1, 1, 2],
      ['Acme', 0, 0, 0],
    ])
  })

  test('un caso con cliente_id solo cuenta para ese cliente, aunque su texto sea el nombre de otro', () => {
    const catalogo = [cliente(1, 'Acme'), cliente(2, 'Beta')]
    const casos = [caso('Acme', 'pendiente', { cliente_id: 2 })]

    assert.deepEqual(cifras(combinarCarteraConCasos(catalogo, casos, 7)), [
      ['Beta', 1, 0, 1],
      ['Acme', 0, 0, 0],
    ])
  })

  test('un caso ligado a un cliente fuera de la cartera no se cuenta por nombre en otro', () => {
    const casos = [caso('Acme', 'pendiente', { cliente_id: 99 })]

    assert.deepEqual(cifras(combinarCarteraConCasos([cliente(1, 'Acme')], casos, 7)), [
      ['Acme', 0, 0, 0],
    ])
  })

  test('solo los casos sin cliente_id se cuentan por nombre y ninguno se cuenta dos veces', () => {
    const catalogo = [cliente(1, 'Ácme')]
    const casos = [
      caso('acme', 'pendiente', { cliente_id: null }),
      caso('ACME', 'finalizado'),
      caso('texto distinto', 'pendiente', { cliente_id: 1 }),
      caso('Acme', 'en_proceso', { cliente_id: 1, importante: 1 }),
    ]

    const [acme] = combinarCarteraConCasos(catalogo, casos, 7)

    assert.deepEqual(
      [acme.abiertos, acme.finalizados, acme.total, acme.importante],
      [3, 1, 4, true],
    )
  })

  test('el cliente_id puede llegar como texto desde la API', () => {
    const casos = [caso('texto libre', 'pendiente', { cliente_id: '1' })]

    assert.deepEqual(cifras(combinarCarteraConCasos([cliente(1, 'Acme')], casos, 7)), [
      ['Acme', 1, 0, 1],
    ])
  })
})

describe('filtrarClientes (rebanada 56d)', () => {
  const clientes = [{ nombre: 'Ácme' }, { nombre: 'Beta Sur' }, { nombre: 'Gama' }]

  test('filtra sin distinguir acentos ni mayúsculas', () => {
    assert.deepEqual(
      filtrarClientes(clientes, 'ACME').map((c) => c.nombre),
      ['Ácme'],
    )
  })

  test('sin texto devuelve todos y no modifica la lista', () => {
    const resultado = filtrarClientes(clientes, '')
    assert.deepEqual(
      resultado.map((c) => c.nombre),
      ['Ácme', 'Beta Sur', 'Gama'],
    )
    assert.notEqual(resultado, clientes)
  })
})
