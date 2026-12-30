// Filtros de la lista de clientes de Ajustes (rebanada 193).

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { nextTick, ref, watch } from 'vue'

import {
  NINGUNO,
  camposDeFiltro,
  cumpleFiltros,
  filtrosVacios,
} from '../src/utils/filtrosClientes.js'
import { cuantosFiltros, sinOpcionesPerdidas } from '../src/utils/filtrosLista.js'

const CLIENTES = [
  {
    id: 1,
    clave: '0001',
    rfc: 'AAA010101AAA',
    email: 'a@ejemplo.com',
    telefono: '5550000000',
    tipo_persona: 'moral',
    activo: true,
    grupo_id: 9,
    grupo_nombre: 'Norte',
    contadores: [
      { id: 5, nombre: 'Zoe' },
      { id: 6, nombre: 'Álvaro' },
    ],
  },
  {
    id: 2,
    clave: null,
    rfc: ' ',
    email: null,
    tipo_persona: 'fisica',
    activo: false,
    contadores: [],
  },
  {
    id: 3,
    clave: '0003',
    rfc: null,
    tipo_persona: null,
    activo: true,
    contadores: [{ id: 6, nombre: 'Álvaro' }],
  },
]

const ids = (filtros) =>
  CLIENTES.filter((c) => cumpleFiltros(c, { ...filtrosVacios(), ...filtros })).map((c) => c.id)
const opciones = (clave) => camposDeFiltro(CLIENTES).find((c) => c.clave === clave).opciones

describe('filtros de clientes de Ajustes', () => {
  it('sin filtros salen todos', () => assert.deepEqual(ids({}), [1, 2, 3]))

  it('por contador cuenta también a los adicionales, y «Sin contador»', () => {
    assert.deepEqual(ids({ contador: 5 }), [1])
    assert.deepEqual(ids({ contador: 6 }), [1, 3])
    assert.deepEqual(ids({ contador: NINGUNO }), [2])
  })

  it('por estado', () => {
    assert.deepEqual(ids({ estado: 'activo' }), [1, 3])
    assert.deepEqual(ids({ estado: 'inactivo' }), [2])
  })

  it('por dato faltante: nulo, ausente o en blanco', () => {
    assert.deepEqual(ids({ faltante: 'rfc' }), [2, 3])
    assert.deepEqual(ids({ faltante: 'clave' }), [2])
    assert.deepEqual(ids({ faltante: 'tipo_persona' }), [3])
    assert.deepEqual(ids({ faltante: 'email' }), [2, 3])
    assert.deepEqual(ids({ faltante: 'telefono' }), [2, 3])
  })

  it('por tipo de persona y por grupo', () => {
    assert.deepEqual(ids({ tipo: 'moral' }), [1])
    assert.deepEqual(ids({ tipo: 'fisica' }), [2])
    assert.deepEqual(ids({ tipo: NINGUNO }), [3])
    assert.deepEqual(ids({ grupo: 9 }), [1])
    assert.deepEqual(ids({ grupo: NINGUNO }), [2, 3])
  })

  it('los filtros se suman', () => {
    assert.deepEqual(ids({ contador: 6, faltante: 'rfc' }), [3])
    assert.equal(cuantosFiltros({ ...filtrosVacios(), contador: 6, faltante: 'rfc' }), 2)
  })

  it('contadores y grupos salen de los clientes, sin repetir y en orden alfabético', () => {
    assert.deepEqual(
      opciones('contador').map((o) => o.label),
      ['Todos', 'Sin contador', 'Álvaro', 'Zoe'],
    )
    assert.deepEqual(
      opciones('grupo').map((o) => o.label),
      ['Todos', 'Sin grupo', 'Norte'],
    )
  })

  it('un filtro cuya opción desapareció se quita y los demás se conservan', () => {
    const puestos = { ...filtrosVacios(), contador: 5, estado: 'activo' }
    assert.deepEqual(sinOpcionesPerdidas(puestos, camposDeFiltro(CLIENTES)), puestos)
    assert.deepEqual(sinOpcionesPerdidas(puestos, camposDeFiltro([CLIENTES[2]])), {
      ...filtrosVacios(),
      estado: 'activo',
    })
  })

  it('recargar sin perder opciones no avisa de un cambio: la lista conserva su página', async () => {
    const filtros = ref({ ...filtrosVacios(), contador: 5 })
    let avisos = 0
    watch(filtros, () => avisos++, { deep: true })
    filtros.value = sinOpcionesPerdidas(filtros.value, camposDeFiltro(CLIENTES))
    await nextTick()
    assert.equal(avisos, 0)
    filtros.value = sinOpcionesPerdidas(filtros.value, camposDeFiltro([]))
    await nextTick()
    assert.equal(avisos, 1)
  })

  it('la pantalla usa los filtros, dice cuántos clientes muestra y permite limpiarlos', () => {
    const pantalla = readFileSync(
      fileURLToPath(new URL('../src/components/AjustesClientes.vue', import.meta.url)),
      'utf8',
    )
    assert.match(pantalla, /v-for="campo in campos"/)
    assert.match(pantalla, /cumpleFiltros\(fila\.cliente, filtros\.value\)/)
    assert.match(pantalla, /Mostrando \{\{ filasFiltradas\.length \}\} de \{\{ filas\.length \}\}/)
    assert.match(pantalla, /label="Limpiar filtros"/)
  })
})
