// Rebanada 166: «Confirmar horas repuestas» — permiso que se da en Ajustes, su opción de menú, servicio y pantalla.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { textoDeResolucion } from '../src/modulos/rh/logica/solicitudes.js'
import { crearRhService } from '../src/services/rhService.js'
import { opcionesRh, vistaInicialRh } from '../src/utils/modulos.js'
import {
  ayudaDeSeccion,
  nombreDeSeccion,
  notaDeSeccion,
  opcionesDeNivel,
} from '../src/utils/permisosUsuario.js'

const leer = (relativa) =>
  readFileSync(new URL(relativa, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

const activas = (rol) =>
  opcionesDeNivel('rh', rol, 'reposiciones', 'sin_acceso')
    .filter((o) => !o.disable)
    .map((o) => o.value)

describe('166: la opción en Ajustes → Permisos', () => {
  it('un empleado puede recibirla; «Solo lectura» no se ofrece porque no daría nada', () => {
    assert.equal(nombreDeSeccion('rh', 'reposiciones'), 'Confirmar horas repuestas')
    assert.deepEqual(activas('empleado'), ['sin_acceso', 'edicion'])
    assert.equal(notaDeSeccion('rh', 'empleado', 'reposiciones'), '')
    assert.match(ayudaDeSeccion('rh', 'reposiciones'), /sin aprobar/)
  })

  it('al rol RH no se le da: la nota explica que ya confirma desde «Aprobaciones»', () => {
    assert.deepEqual(activas('rh'), ['sin_acceso'])
    assert.match(notaDeSeccion('rh', 'rh', 'reposiciones'), /«Aprobaciones»/)
  })
})

describe('166: menú', () => {
  const sesion = (reposiciones) => ({ permisos: { rh: { reposiciones } } })

  it('la opción sale solo con el permiso', () => {
    assert.deepEqual(
      opcionesRh(sesion('edicion')).map((o) => o.path),
      ['/rh/horas-repuestas'],
    )
    assert.equal(vistaInicialRh(sesion('edicion')), 'rh-horas-repuestas')
    assert.deepEqual(opcionesRh(sesion('sin_acceso')), [])
  })

  it('la ruta declara su sección', () => {
    assert.match(
      leer('../src/router/index.js'),
      /'horas-repuestas',\s*'rh-horas-repuestas',[\s\S]{0,120}'reposiciones',/,
    )
  })
})

describe('166: servicio', () => {
  it('pide la lista de la pestaña', async () => {
    const llamadas = []
    const servicio = crearRhService({
      api: {
        get: async (...args) => {
          llamadas.push(args)
          return { data: { solicitudes: [{ id: 3 }] } }
        },
      },
    })
    assert.deepEqual(await servicio.listarReposiciones('pendiente'), [{ id: 3 }])
    assert.deepEqual(llamadas, [['/rh/reposiciones', { params: { estado: 'pendiente' } }]])
  })
})

describe('166: pantalla', () => {
  it('sin quién ni cuándo se aprobó, la ficha no repite el estado', () => {
    assert.equal(textoDeResolucion({ estado: 'aprobada' }), '')
  })

  const pagina = leer('../src/modulos/rh/pages/HorasRepuestasPage.vue')

  it('usa la ficha con su casilla y sin el pase, que esta persona no puede abrir', () => {
    assert.match(pagina, /<SolicitudRhItem[\s\S]*?confirma-reposicion\s+sin-pase/)
    assert.match(
      leer('../src/modulos/rh/components/SolicitudRhItem.vue'),
      /!props\.sinPase && puedeDescargarPase/,
    )
  })

  it('relee en silencio al volver a la pestaña del navegador y suelta el evento al salir', () => {
    assert.match(pagina, /addEventListener\('visibilitychange'/)
    assert.match(pagina, /removeEventListener\('visibilitychange'/)
  })
})
