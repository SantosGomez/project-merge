// «Proyectos especiales» (rebanada 128): servicio, catálogo de permisos, ruta, menú y patrón de la vista y del
// formulario. Sin navegador y sin red.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { crearProyectoService } from '../src/services/proyectoService.js'
import {
  admiteLectura,
  nivelPorOmision,
  puedeRecibirSeccion,
  quienesPuedenRecibir,
} from '../src/utils/permisosCatalogo.js'
import { ayudaDeSeccion, nombreDeSeccion } from '../src/utils/permisosUsuario.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')

/** API falsa que guarda las llamadas y responde con lo que se le indique. */
const apiFalsa = (respuesta) => {
  const llamadas = []
  const responder =
    (metodo) =>
    async (url, ...resto) => {
      llamadas.push({ metodo, url, resto })
      return { data: respuesta }
    }
  return { llamadas, get: responder('get'), post: responder('post'), patch: responder('patch') }
}

describe('128: servicio de proyectos', () => {
  it('listar manda solo los filtros con valor y devuelve la lista', async () => {
    const api = apiFalsa({ proyectos: [{ id: 1 }] })
    const servicio = crearProyectoService({ api })
    assert.deepEqual(await servicio.listar({ estado: 'activo', q: '  nómina ' }), [{ id: 1 }])
    assert.deepEqual(api.llamadas[0].resto[0], { params: { estado: 'activo', q: 'nómina' } })
    await servicio.listar()
    assert.deepEqual(api.llamadas[1].resto[0], { params: {} })
  })

  it('crear y editar usan POST y PATCH y devuelven el proyecto', async () => {
    const api = apiFalsa({ proyecto: { id: 4 } })
    const servicio = crearProyectoService({ api })
    assert.deepEqual(await servicio.crear({ nombre: 'x' }), { id: 4 })
    assert.equal(api.llamadas[0].metodo, 'post')
    assert.equal(api.llamadas[0].url, '/proyectos')
    assert.deepEqual(await servicio.editar(4, { estado: 'terminado' }), { id: 4 })
    assert.equal(api.llamadas[1].metodo, 'patch')
    assert.equal(api.llamadas[1].url, '/proyectos/4')
  })

  it('las listas para elegir salen de /proyectos/opciones', async () => {
    const responsables = apiFalsa({ responsables: [{ id: 1 }] })
    assert.deepEqual(await crearProyectoService({ api: responsables }).listarResponsables(), [
      { id: 1 },
    ])
    assert.equal(responsables.llamadas[0].url, '/proyectos/opciones/responsables')
    const clientes = apiFalsa({ clientes: [{ id: 2 }] })
    assert.deepEqual(await crearProyectoService({ api: clientes }).buscarClientes(), [{ id: 2 }])
    assert.equal(clientes.llamadas[0].url, '/proyectos/opciones/clientes')
  })

  it('una respuesta con otra forma da un error en lugar de datos rotos', async () => {
    const servicio = crearProyectoService({ api: apiFalsa({}) })
    await assert.rejects(servicio.listar())
    await assert.rejects(servicio.crear({}))
    await assert.rejects(servicio.editar(1, {}))
    await assert.rejects(servicio.listarResponsables())
    await assert.rejects(servicio.buscarClientes())
  })
})

describe('128: sección de permisos «proyectos»', () => {
  it('solo el administrador la tiene por omisión', () => {
    assert.equal(nivelPorOmision('seguimiento', 'administrador', 'proyectos'), 'edicion')
    for (const rol of [
      'administrativo',
      'contador',
      'auxiliar',
      'recepcionista',
      'usuarios_de_sistema',
    ]) {
      assert.equal(nivelPorOmision('seguimiento', rol, 'proyectos'), 'sin_acceso', rol)
    }
  })

  it('la reciben por excepción administrador, administrativo y contador; lectura sí da acceso', () => {
    for (const rol of ['administrador', 'administrativo', 'contador']) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'proyectos'), true, rol)
    }
    for (const rol of ['auxiliar', 'recepcionista', 'usuarios_de_sistema']) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'proyectos'), false, rol)
    }
    assert.equal(admiteLectura('seguimiento', 'proyectos'), true)
    assert.equal(
      quienesPuedenRecibir('seguimiento', 'proyectos'),
      'administradores, administrativos y contadores',
    )
  })

  it('el diálogo «Permisos» la nombra y la explica', () => {
    assert.equal(nombreDeSeccion('seguimiento', 'proyectos'), 'Proyectos especiales')
    assert.match(ayudaDeSeccion('seguimiento', 'proyectos'), /proyectos especiales/)
  })
})

describe('128: ruta y menú', () => {
  const router = leer('../src/router/index.js')
  const layout = leer('../src/layouts/MaquetaLayout.vue')

  it('la ruta /proyectos declara su sección', () => {
    const bloque = router.slice(router.indexOf("path: 'proyectos'"))
    assert.match(bloque.slice(0, 500), /name: 'proyectos'/)
    assert.match(bloque.slice(0, 600), /seccion: 'proyectos'/)
    assert.match(bloque.slice(0, 600), /titulo: 'Proyectos especiales'/)
  })

  it('el menú lateral y el dock ofrecen «Proyectos» solo con acceso a la sección', () => {
    assert.match(layout, /v-if="!enDocumentos && veSeccion\('proyectos'\)"/)
    assert.match(layout, /aria-label="Ir a Proyectos especiales"/)
    assert.match(layout, /\.\.\.\(veSeccion\('proyectos'\) \? \[proyectos\] : \[\]\)/)
  })
})

describe('128: patrón de la vista y del formulario', () => {
  const pagina = leer('../src/pages/ProyectosPage.vue')
  const dialogo = leer('../src/components/ProyectoFormDialog.vue')

  it('«Nuevo proyecto» y «Editar» solo con nivel edicion', () => {
    assert.match(pagina, /nivelEn\(session, 'seguimiento', 'proyectos'\) === 'edicion'/)
    assert.match(pagina, /v-if="puedeEditar"[\s\S]{0,200}label="Nuevo proyecto"/)
  })

  it('tabla desde 1024 px y tarjetas por debajo, con búsqueda y filtro por estado', () => {
    assert.match(pagina, /ANCHO_MINIMO_TABLA = 1024/)
    assert.match(pagina, /<q-table/)
    assert.match(pagina, /proyectos-page__tarjetas/)
    assert.match(pagina, /Buscar por nombre/)
    assert.match(pagina, /en_pausa: 'En pausa'/)
  })

  it('el formulario sigue las convenciones de la app', () => {
    assert.match(dialogo, /hayDatosSinGuardar/)
    assert.match(dialogo, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(dialogo, /@shake="pedirDescartar"/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /erroresCampo/)
    assert.match(dialogo, /enfocarPrimerError/)
    assert.match(dialogo, /<label for="proyecto-nombre"/)
    assert.match(dialogo, /aria-hidden="true" class="required-mark"/)
    assert.equal((dialogo.match(/emit-value/g) ?? []).length, 2)
    assert.equal((dialogo.match(/map-options/g) ?? []).length, 2)
  })

  it('el cliente se elige con el selector de Recepción de documentos y es opcional', () => {
    assert.match(dialogo, /@\/modulos\/documentos\/components\/SelectorClienteDialogo\.vue/)
    assert.match(dialogo, /Opcional: déjalo vacío si es un proyecto interno del despacho/)
    assert.doesNotMatch(dialogo, /SelectorClienteCartera|components\/SelectorCliente\.vue/)
  })

  it('no hay colores sueltos: solo la paleta dg-*', () => {
    for (const [nombre, fuente] of [
      ['página', pagina],
      ['formulario', dialogo],
    ]) {
      assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b/, nombre)
    }
  })

  it('el formulario solo envía lo que cambió al editar', () => {
    assert.match(dialogo, /Object\.entries\(nuevos\)\.filter/)
    assert.match(dialogo, /editar\(props\.proyecto\.id, cambios\.value\)/)
  })
})
