// Grupos de clientes en Ajustes: funciones del servicio y estructura de los diálogos y de la tabla.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { crearAjustesService } from '../src/services/ajustesService.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const apiFalsa = (respuesta) => {
  const llamadas = []
  const registrar = (metodo) => async (url, cuerpo) => {
    llamadas.push({ metodo, url, cuerpo })
    return { data: respuesta }
  }
  return {
    llamadas,
    get: registrar('get'),
    post: registrar('post'),
    patch: registrar('patch'),
    put: registrar('put'),
  }
}

describe('Grupos de clientes: servicio', () => {
  it('listarGrupos pide GET /ajustes/grupos y falla si la respuesta no trae la lista', async () => {
    const api = apiFalsa({ grupos: [{ id: 1, nombre: 'Grupo A', activo: true, clientes: [] }] })
    const servicio = crearAjustesService({ api })
    assert.equal((await servicio.listarGrupos()).length, 1)
    assert.deepEqual(api.llamadas[0], { metodo: 'get', url: '/ajustes/grupos', cuerpo: undefined })
    await assert.rejects(crearAjustesService({ api: apiFalsa({}) }).listarGrupos())
  })

  it('crearGrupo envía el nombre sin espacios sobrantes', async () => {
    const api = apiFalsa({ grupo: { id: 3 } })
    const grupo = await crearAjustesService({ api }).crearGrupo('  Grupo Pérez  ')
    assert.equal(grupo.id, 3)
    assert.deepEqual(api.llamadas[0], {
      metodo: 'post',
      url: '/ajustes/grupos',
      cuerpo: { nombre: 'Grupo Pérez' },
    })
  })

  it('editarGrupo y reemplazarClientesDeGrupo usan PATCH y PUT del grupo', async () => {
    const api = apiFalsa({ grupo: { id: 3 } })
    const servicio = crearAjustesService({ api })
    await servicio.editarGrupo(3, { activo: false })
    await servicio.reemplazarClientesDeGrupo(3, [5, 6])
    assert.deepEqual(api.llamadas[0], {
      metodo: 'patch',
      url: '/ajustes/grupos/3',
      cuerpo: { activo: false },
    })
    assert.deepEqual(api.llamadas[1], {
      metodo: 'put',
      url: '/ajustes/grupos/3/clientes',
      cuerpo: { clientes: [5, 6] },
    })
  })
})

describe('Grupos de clientes: pantalla', () => {
  const tabla = leer('../src/components/AjustesClientes.vue')
  const lista = leer('../src/components/GruposClientesDialog.vue')
  const formulario = leer('../src/components/GrupoClienteDialog.vue')

  it('la tabla tiene el botón «Grupos» con tooltip, la columna «Grupo» y el diálogo', () => {
    assert.match(tabla, /label="Grupos"/)
    assert.match(tabla, /Junta en un grupo a las empresas que tienen el mismo dueño o patrón/)
    assert.match(tabla, /name: 'grupo'/)
    assert.match(tabla, /<GruposClientesDialog/)
    assert.match(tabla, /grupoTexto: cliente\.grupo_nombre \|\| 'Sin grupo'/)
  })

  it('la lista de grupos ofrece crear, editar con tooltip y estados de carga, error y vacío', () => {
    assert.match(lista, /label="Nuevo grupo"/)
    assert.match(lista, /Editar el nombre y las empresas de este grupo/)
    assert.match(lista, /Cargando los grupos/)
    assert.match(lista, /Todavía no hay grupos/)
    assert.match(lista, /Reintentar/)
  })

  it('el formulario pide nombre, deja elegir varias empresas y bloquea las de otro grupo', () => {
    assert.match(formulario, /Nombre del grupo/)
    assert.match(formulario, /multiple/)
    assert.match(formulario, /option-disable="ocupado"/)
    assert.match(formulario, /Ya está en el grupo/)
    assert.match(formulario, /¿Descartar los cambios\?/)
  })

  it('los colores salen de la paleta, sin hexadecimales sueltos', () => {
    for (const fuente of [lista, formulario]) assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,6}\b/)
  })
})
