import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  pestanasDeAjustes,
  puedeAbrirAjustes,
  puedeEditarClientes,
  puedeEditarDatosDeClientes,
} from '../src/utils/modulos.js'
import {
  ayudaDeSeccion,
  nombreDeSeccion,
  notaDeSeccion,
  opcionesDeNivel,
} from '../src/utils/permisosUsuario.js'
import { nivelPorOmision, puedeRecibirSeccion } from '../src/utils/permisosCatalogo.js'

/*
 * Rebanada 75: permiso «Modificar clientes (Ajustes)» por persona. Quien lo tiene (contador o administrativo con la
 * excepción) ve «Ajustes» con solo la pestaña «Clientes» y edita los datos; no da de alta, no activa ni desactiva
 * y no cambia contadores.
 */

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const conPermiso = (rol) => ({
  rol,
  permisos: { seguimiento: { clientes_ajustes: 'edicion' } },
})
const sinPermiso = (rol) => ({ rol, permisos: { seguimiento: { clientes_ajustes: 'sin_acceso' } } })

describe('catálogo: la sección «clientes_ajustes»', () => {
  it('por omisión solo la tienen administrador y sistemas; contador y administrativo la reciben por excepción', () => {
    assert.equal(nivelPorOmision('seguimiento', 'administrador', 'clientes_ajustes'), 'edicion')
    assert.equal(
      nivelPorOmision('seguimiento', 'usuarios_de_sistema', 'clientes_ajustes'),
      'edicion',
    )
    for (const rol of ['contador', 'administrativo', 'auxiliar', 'recepcionista']) {
      assert.equal(nivelPorOmision('seguimiento', rol, 'clientes_ajustes'), 'sin_acceso', rol)
    }
    assert.equal(puedeRecibirSeccion('seguimiento', 'contador', 'clientes_ajustes'), true)
    assert.equal(puedeRecibirSeccion('seguimiento', 'administrativo', 'clientes_ajustes'), true)
    for (const rol of ['administrador', 'usuarios_de_sistema', 'auxiliar', 'recepcionista']) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'clientes_ajustes'), false, rol)
    }
  })

  it('el diálogo «Permisos» la nombra y solo deja subirla a contador y administrativo', () => {
    assert.equal(nombreDeSeccion('seguimiento', 'clientes_ajustes'), 'Modificar clientes (Ajustes)')
    assert.match(ayudaDeSeccion('seguimiento', 'clientes_ajustes'), /\S/)
    const deContador = opcionesDeNivel('seguimiento', 'contador', 'clientes_ajustes')
    assert.ok(deContador.every((o) => !o.disable))
    const deAuxiliar = opcionesDeNivel('seguimiento', 'auxiliar', 'clientes_ajustes')
    assert.deepEqual(
      deAuxiliar.filter((o) => o.disable).map((o) => o.value),
      ['lectura', 'edicion'],
    )
    assert.match(
      notaDeSeccion('seguimiento', 'auxiliar', 'clientes_ajustes'),
      /contadores y administrativos/,
    )
  })

  it('para administrador y sistemas la sección queda fija en «Puede editar» (77)', () => {
    for (const rol of ['administrador', 'usuarios_de_sistema']) {
      const opciones = opcionesDeNivel('seguimiento', rol, 'clientes_ajustes')
      assert.deepEqual(
        opciones.filter((o) => !o.disable).map((o) => o.value),
        ['edicion'],
        rol,
      )
      // Rebanada 81: la nota ya no contradice al selector («Puede editar»).
      assert.match(
        notaDeSeccion('seguimiento', rol, 'clientes_ajustes'),
        /Su rol ya le da «Puede editar»/,
      )
    }
  })
})

describe('quién ve «Ajustes» y qué pestañas', () => {
  it('el botón «Ajustes» también es de quien tiene «edicion» en clientes_ajustes', () => {
    for (const rol of ['contador', 'administrativo']) {
      assert.equal(puedeAbrirAjustes(rol, conPermiso(rol)), true, rol)
      assert.equal(puedeAbrirAjustes(rol, sinPermiso(rol)), false, `${rol} sin la excepción`)
      assert.equal(puedeAbrirAjustes(rol), false, `${rol} sin sesión`)
    }
    // Sin cambios para los de siempre.
    for (const rol of ['administrador', 'usuarios_de_sistema', 'recepcionista']) {
      assert.equal(puedeAbrirAjustes(rol), true, rol)
    }
  })

  it('con el permiso solo se ve la pestaña «Clientes»', () => {
    for (const rol of ['contador', 'administrativo']) {
      assert.deepEqual(
        pestanasDeAjustes(conPermiso(rol)),
        { clientes: true, usuarios: false, obligaciones: false },
        rol,
      )
    }
  })

  it('administrador y sistemas ven las dos; la recepcionista, «Clientes» y «Usuarios» solo con el directorio', () => {
    for (const rol of ['administrador', 'usuarios_de_sistema']) {
      assert.deepEqual(pestanasDeAjustes({ rol, permisos: {} }), {
        clientes: true,
        usuarios: true,
        obligaciones: true,
      })
    }
    const recepcionista = (directorio) => ({
      rol: 'recepcionista',
      permisos: { seguimiento: { directorio } },
    })
    assert.deepEqual(pestanasDeAjustes(recepcionista('lectura')), {
      clientes: true,
      usuarios: true,
      obligaciones: false,
    })
    assert.deepEqual(pestanasDeAjustes(recepcionista('sin_acceso')), {
      clientes: true,
      usuarios: false,
      obligaciones: false,
    })
  })
})

describe('qué puede hacer en «Clientes»', () => {
  it('editar los datos es de administrador, sistemas y de quien tiene el permiso', () => {
    assert.equal(puedeEditarDatosDeClientes('administrador', { permisos: {} }), true)
    assert.equal(puedeEditarDatosDeClientes('usuarios_de_sistema', { permisos: {} }), true)
    assert.equal(puedeEditarDatosDeClientes('contador', conPermiso('contador')), true)
    assert.equal(puedeEditarDatosDeClientes('contador', sinPermiso('contador')), false)
    assert.equal(puedeEditarDatosDeClientes('recepcionista', sinPermiso('recepcionista')), false)
    // Activar, desactivar y asignar contadores siguen siendo solo de administrador y sistemas.
    assert.equal(puedeEditarClientes('contador'), false)
  })

  it('la pestaña muestra «Editar» con el permiso y deja los contadores y el estado a administrador y sistemas', () => {
    const lista = leer('../src/components/AjustesClientes.vue')
    assert.match(
      lista,
      /puedeEditarDatos = computed\(\(\) => puedeEditarDatosDeClientes\(session\.rol, session\)\)/,
    )
    // Acciones: la columna sale con el permiso de datos; los botones de contadores y estado, solo con puedeEditar.
    assert.match(lista, /\.\.\.\(puedeEditarDatos\.value\s*\? \[\{ name: 'acciones'/)
    assert.match(lista, /v-if="puedeEditar"[^>]*\n\s*:id="`cliente-contadores-/)
    assert.match(lista, /v-if="puedeEditar"[^>]*\n\s*:id="`cliente-estado-/)
    assert.match(lista, /<q-card-actions v-if="puedeEditarDatos"/)
    assert.match(lista, /<q-item[^>]*v-if="puedeEditar"[^>]*@click="abrirContadores/)
    assert.match(lista, /<q-item[^>]*v-if="puedeEditar"[^>]*@click="confirmarCambioDeEstado/)
  })

  it('la página de Ajustes y el selector usan las mismas reglas', () => {
    const pagina = leer('../src/pages/AjustesPage.vue')
    assert.match(pagina, /pestanasDeAjustes\(session\)/)
    assert.match(leer('../src/pages/ModulosPage.vue'), /puedeAbrirAjustes\(session\.rol, session\)/)
  })

  it('la ruta de Ajustes la abre quien tiene el permiso, aunque su perfil no esté en la lista', () => {
    const router = leer('../src/router/index.js')
    assert.match(router, /name: 'ajustes',[\s\S]*?ajustes: true/)
    assert.match(router, /to\.meta\.ajustes === true && puedeAbrirAjustes\(sesion\.rol, sesion\)/)
  })
})
