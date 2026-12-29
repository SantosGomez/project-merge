// Filtros de «Mi Calendario» por tipo y por cliente (rebanada 185).

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  TIPOS_DE_CALENDARIO,
  cumplimientosDelCliente,
  guardarTiposOcultos,
  leerTiposOcultos,
  soloDelCliente,
  textoDeFiltros,
} from '../src/utils/filtrosCalendario.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')

const crearAlmacen = (inicial = {}) => {
  const datos = new Map(Object.entries(inicial))
  return {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => datos.set(clave, String(valor)),
  }
}

describe('tipos ocultos', () => {
  it('sin preferencia se ve todo, y se recuerda por persona', () => {
    const almacen = crearAlmacen()
    assert.deepEqual(leerTiposOcultos(5, almacen), [])
    guardarTiposOcultos(5, ['juntas', 'casos'], almacen)
    assert.deepEqual(leerTiposOcultos(5, almacen), ['juntas', 'casos'])
    assert.deepEqual(leerTiposOcultos(6, almacen), [])
  })

  it('quien tenía apagado «Mostrar vencimientos» sigue sin verlos hasta que cambie sus filtros', () => {
    const almacen = crearAlmacen({ delgrow_juntas_vencimientos_5: 'false' })
    assert.deepEqual(leerTiposOcultos(5, almacen), ['casos', 'auditorias', 'cumplimientos'])
    guardarTiposOcultos(5, [], almacen)
    assert.deepEqual(leerTiposOcultos(5, almacen), [])
    assert.deepEqual(
      leerTiposOcultos(6, crearAlmacen({ delgrow_juntas_vencimientos_6: 'true' })),
      [],
    )
  })

  it('un valor dañado, un tipo desconocido o un almacén bloqueado no rompen la pantalla', () => {
    const clave = 'delgrow_calendario_tipos_ocultos_5'
    for (const valor of ['{', 'null', '"casos"']) {
      assert.deepEqual(leerTiposOcultos(5, crearAlmacen({ [clave]: valor })), [], valor)
    }
    assert.deepEqual(leerTiposOcultos(5, crearAlmacen({ [clave]: '["otro","casos"]' })), ['casos'])
    const falla = () => {
      throw new Error('bloqueado')
    }
    const bloqueado = { getItem: falla, setItem: falla }
    assert.deepEqual(leerTiposOcultos(5, bloqueado), [])
    assert.doesNotThrow(() => guardarTiposOcultos(5, ['casos'], bloqueado))
  })

  it('los tipos van en el orden del menú', () => {
    assert.deepEqual(
      TIPOS_DE_CALENDARIO.map(({ etiqueta }) => etiqueta),
      ['Juntas', 'Casos', 'Auditorías', 'Cumplimientos', 'Ausencias'],
    )
  })
})

describe('filtro por cliente', () => {
  const cliente = { id: 7, nombre: 'Panadería Ñandú' }

  it('sin cliente devuelve todo', () => {
    const lista = [{ cliente_id: 1 }, { cliente_id: null }]
    assert.deepEqual(soloDelCliente(lista, null), lista)
  })

  it('compara el id del catálogo, venga como `cliente_id` o como `clienteId`', () => {
    const lista = [{ cliente_id: 7 }, { clienteId: 7 }, { cliente_id: 8 }, { clienteId: 8 }]
    assert.deepEqual(soloDelCliente(lista, cliente), [{ cliente_id: 7 }, { clienteId: 7 }])
  })

  it('un registro antiguo sin id se reconoce por su nombre; con otro id, el nombre no basta', () => {
    const antiguo = { cliente_id: null, cliente: ' panadería ñandú ' }
    const otro = { cliente_id: 9, cliente: 'Panadería Ñandú' }
    assert.deepEqual(soloDelCliente([antiguo, otro, { cliente_id: null }], cliente), [antiguo])
  })

  it('un cumplimiento de varios clientes se queda solo con el elegido, sin cambiar el original', () => {
    const grupos = [
      { obligacion: 'Declaración mensual', clientes: [{ id: 7 }, { id: 8 }] },
      { obligacion: 'DIOT', clientes: [{ id: 8 }] },
    ]
    assert.deepEqual(cumplimientosDelCliente(grupos, cliente), [
      { obligacion: 'Declaración mensual', clientes: [{ id: 7 }] },
    ])
    assert.equal(grupos[0].clientes.length, 2)
    assert.deepEqual(cumplimientosDelCliente(grupos, null), grupos)
  })
})

describe('aviso de filtros', () => {
  it('avisa si las juntas están ocultas o si solo se ve un cliente', () => {
    assert.equal(textoDeFiltros({ juntasOcultas: false, cliente: null }), '')
    assert.match(
      textoDeFiltros({ juntasOcultas: true, cliente: null }),
      /juntas están ocultas.*libre/,
    )
    assert.equal(
      textoDeFiltros({ juntasOcultas: false, cliente: { nombre: 'Uno' } }),
      'Solo ves lo de «Uno».',
    )
    assert.match(
      textoDeFiltros({ juntasOcultas: false, cliente: { nombre: 'Uno' }, vacio: true }),
      /No tiene nada en este periodo\./,
    )
  })
})

describe('pantalla', () => {
  const pagina = leer('../src/pages/JuntasPage.vue')
  const panel = leer('../src/components/FiltrosCalendario.vue')
  const mini = leer('../src/components/MiniCalendario.vue')

  it('el botón «Filtros» abre el panel y dice cuántos hay puestos; en celular el panel va en las opciones', () => {
    assert.match(pagina, /label="Filtros"/)
    assert.match(pagina, /:aria-expanded="String\(filtrosAbiertos\)"/)
    assert.match(pagina, /aria-controls="calendario-filtros"/)
    assert.match(pagina, /cantidadDeFiltros/)
    assert.equal(pagina.match(/<FiltrosCalendario/g)?.length, 2)
    assert.match(pagina, /:resumen-opciones="/)
  })

  it('usa el selector de clientes de la cartera, sin dar de alta clientes', () => {
    assert.match(panel, /<SelectorClienteCartera/)
    assert.match(panel, /:permitir-alta="false"/)
    assert.match(panel, /<q-checkbox/)
    assert.match(panel, /label="Quitar filtros"/)
  })

  it('el calendario y el año pintan lo filtrado, y lo «Ocupado» de otra agenda nunca se quita por cliente', () => {
    assert.equal(pagina.match(/:juntas="juntasVisibles"/g)?.length, 2)
    assert.equal(pagina.match(/:ausencias="ausenciasVisibles"/g)?.length, 2)
    assert.match(pagina, /esJuntaOcupada\(junta\) \|\|/)
  })

  it('el cliente elegido no se guarda: solo los tipos', () => {
    assert.match(pagina, /guardarTiposOcultos\(session\.id/)
    assert.doesNotMatch(panel + pagina, /localStorage/)
  })

  it('al guardar una junta que los filtros esconden, lo dice', () => {
    assert.match(pagina, /Junta guardada\. Tus filtros no la muestran\./)
  })

  it('el mini calendario respeta los tipos ocultos', () => {
    assert.match(mini, /leerTiposOcultos\(session\.id\)/)
  })
})
