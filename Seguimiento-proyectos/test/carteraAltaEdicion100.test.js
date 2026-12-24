// Rebanada 100: alta y edición de clientes desde «Mi perfil» (sección «Modificar mi cartera de clientes»).
// Cubre el catálogo y el diálogo «Permisos», los permisos de pantalla, el servicio con api inyectada y el diálogo.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { crearCarteraService } from '../src/services/carteraService.js'
import { nivelPorOmision, puedeRecibirSeccion } from '../src/utils/permisosCatalogo.js'
import {
  ayudaDeSeccion,
  nombreDeSeccion,
  notaDeSeccion,
  opcionesDeNivel,
} from '../src/utils/permisosUsuario.js'
import { puedeDarDeAltaClientesPropios, puedeEditarClientesPropios } from '../src/utils/modulos.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')
const plantillaDe = (fuente) => fuente.split('<script')[0]

const conPermiso = (rol, nivel = 'edicion') => ({
  rol,
  permisos: { seguimiento: { cartera_clientes: nivel } },
})

const crearApiFalsa = (responder) => {
  const llamadas = []
  const registrar = (metodo) => async (url, cuerpo) => {
    llamadas.push({ metodo, url, cuerpo })
    return responder(metodo, url, cuerpo)
  }
  return { llamadas, get: registrar('get'), post: registrar('post'), patch: registrar('patch') }
}

describe('catálogo: la sección «cartera_clientes»', () => {
  it('ningún rol la tiene por omisión y solo contador y auxiliar pueden recibirla', () => {
    for (const rol of [
      'administrador',
      'contador',
      'auxiliar',
      'recepcionista',
      'administrativo',
      'usuarios_de_sistema',
    ]) {
      assert.equal(nivelPorOmision('seguimiento', rol, 'cartera_clientes'), 'sin_acceso', rol)
    }
    for (const rol of ['contador', 'auxiliar']) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'cartera_clientes'), true, rol)
    }
    for (const rol of ['administrador', 'usuarios_de_sistema', 'recepcionista', 'administrativo']) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'cartera_clientes'), false, rol)
    }
  })

  it('el diálogo «Permisos» la nombra, la explica y no deja subirla a otros roles', () => {
    assert.equal(
      nombreDeSeccion('seguimiento', 'cartera_clientes'),
      'Modificar mi cartera de clientes',
    )
    assert.match(ayudaDeSeccion('seguimiento', 'cartera_clientes'), /\S/)
    assert.ok(
      opcionesDeNivel('seguimiento', 'contador', 'cartera_clientes').every((o) => !o.disable),
    )
    assert.ok(
      opcionesDeNivel('seguimiento', 'auxiliar', 'cartera_clientes').every((o) => !o.disable),
    )
    assert.deepEqual(
      opcionesDeNivel('seguimiento', 'recepcionista', 'cartera_clientes')
        .filter((o) => o.disable)
        .map((o) => o.value),
      ['lectura', 'edicion'],
    )
    assert.match(
      notaDeSeccion('seguimiento', 'recepcionista', 'cartera_clientes'),
      /contadores y auxiliares/,
    )
  })
})

describe('permisos de pantalla de la cartera', () => {
  it('dar de alta es solo del contador con «edicion»', () => {
    assert.equal(puedeDarDeAltaClientesPropios(conPermiso('contador')), true)
    assert.equal(puedeDarDeAltaClientesPropios(conPermiso('contador', 'lectura')), false)
    assert.equal(puedeDarDeAltaClientesPropios(conPermiso('contador', 'sin_acceso')), false)
    assert.equal(puedeDarDeAltaClientesPropios(conPermiso('auxiliar')), false)
    assert.equal(puedeDarDeAltaClientesPropios({ rol: 'contador', permisos: {} }), false)
    assert.equal(puedeDarDeAltaClientesPropios(null), false)
  })

  it('editar es del contador y del auxiliar con «edicion»', () => {
    assert.equal(puedeEditarClientesPropios(conPermiso('contador')), true)
    assert.equal(puedeEditarClientesPropios(conPermiso('auxiliar')), true)
    assert.equal(puedeEditarClientesPropios(conPermiso('auxiliar', 'lectura')), false)
    assert.equal(puedeEditarClientesPropios(conPermiso('administrador')), false)
    assert.equal(puedeEditarClientesPropios({ rol: 'auxiliar', permisos: {} }), false)
    assert.equal(puedeEditarClientesPropios(undefined), false)
  })
})

describe('carteraService: alta y edición propias', () => {
  it('listarMiCartera con detalle pide ?detalle=1; sin él la llamada no cambia', async () => {
    const api = crearApiFalsa(() => ({ data: { clientes: [] } }))
    const servicio = crearCarteraService({ api })
    await servicio.listarMiCartera()
    await servicio.listarMiCartera({ detalle: true })
    assert.deepEqual(api.llamadas, [
      { metodo: 'get', url: '/clientes/mi-cartera', cuerpo: undefined },
      { metodo: 'get', url: '/clientes/mi-cartera', cuerpo: { params: { detalle: 1 } } },
    ])
  })

  it('crearClientePropio envía POST /clientes/propio con los datos limpios, sin la clave, y devuelve el cliente', async () => {
    const cliente = { id: 7, nombre: 'Ácme' }
    const api = crearApiFalsa(() => ({ data: { cliente } }))
    const resultado = await crearCarteraService({ api }).crearClientePropio({
      clave: ' ab1 ',
      nombre: '  Ácme  ',
      rfc: ' abc010101xy1 ',
      email: '',
      telefono: ' 5512345678 ',
    })
    assert.deepEqual(resultado, cliente)
    assert.deepEqual(api.llamadas, [
      {
        metodo: 'post',
        url: '/clientes/propio',
        cuerpo: {
          nombre: 'Ácme',
          rfc: 'ABC010101XY1',
          email: null,
          telefono: '5512345678',
        },
      },
    ])
  })

  it('editarClientePropio envía PATCH /clientes/propio/:id solo con lo que cambió', async () => {
    const api = crearApiFalsa(() => ({ data: { cliente: { id: 3 } } }))
    await crearCarteraService({ api }).editarClientePropio(3, { telefono: null })
    assert.deepEqual(api.llamadas, [
      { metodo: 'patch', url: '/clientes/propio/3', cuerpo: { telefono: null } },
    ])
  })

  it('una respuesta sin cliente es un error de respuesta inesperada', async () => {
    const api = crearApiFalsa(() => ({ data: {} }))
    await assert.rejects(
      crearCarteraService({ api }).crearClientePropio({ clave: 'A', nombre: 'X' }),
      (error) => error.estado === 'respuesta_inesperada',
    )
    await assert.rejects(
      crearCarteraService({ api }).editarClientePropio(1, { nombre: 'X' }),
      (error) => error.estado === 'respuesta_inesperada',
    )
  })
})

describe('ClienteCarteraDialog.vue', () => {
  const archivo = '../src/components/ClienteCarteraDialog.vue'

  it('existe y sigue las convenciones de los formularios en diálogo', () => {
    assert.ok(existsSync(ruta(archivo)))
    const fuente = leer(archivo)
    const plantilla = plantillaDe(fuente)
    assert.match(fuente, /hayDatosSinGuardar/)
    assert.match(plantilla, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(plantilla, /@shake="pedirDescartar"/)
    assert.match(fuente, /enfocarPrimerError/)
    assert.match(fuente, /¿Descartar los cambios\?/)
    assert.match(plantilla, /transition-show="dialogo-entra"/)
    assert.match(plantilla, /transition-hide="dialogo-sale"/)
    assert.match(plantilla, /<ClienteFormulario[\s\S]*prefijo="cliente-cartera"/)
    const formulario = plantillaDe(leer('../src/components/ClienteFormulario.vue'))
    assert.ok(formulario.includes('<label :for="`${prefijo}-nombre`"'))
    assert.match(formulario, /aria-hidden="true" class="required-mark"/)
  })

  it('la clave no se escribe: al crear se avisa que se asigna sola y al editar es de solo lectura', () => {
    const fuente = leer(archivo)
    const plantilla = plantillaDe(fuente)
    assert.doesNotMatch(fuente, /form\.clave|cliente-cartera-clave"/)
    assert.match(plantilla, /Clave de carpeta/)
    assert.match(plantilla, /Se asigna sola al guardar/)
    assert.match(plantilla, /Solo un administrador puede cambiarla/)
  })

  it('al agregar un cliente se dice qué clave le tocó', () => {
    assert.match(
      leer('../src/pages/ContadorAuxiliaresPage.vue'),
      /con la clave \$\{cliente\.clave\}/,
    )
  })

  it('avisa cuando otros contadores llevan el cliente', () => {
    const plantilla = plantillaDe(leer(archivo))
    assert.match(plantilla, /Este cliente lo llevan otros contadores/)
    assert.match(plantilla, /cliente\?\.otros_contadores|cliente\.otros_contadores/)
  })

  it('no usa hexadecimales sueltos ni tooltips en botones con etiqueta', () => {
    const fuente = leer(archivo)
    assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(plantillaDe(fuente), /<q-tooltip/)
  })
})

describe('«Mi cartera de clientes» en Mi perfil', () => {
  const pagina = '../src/pages/ContadorAuxiliaresPage.vue'

  it('muestra «Nuevo cliente» y «Editar» solo con el permiso', () => {
    const fuente = leer(pagina)
    const plantilla = plantillaDe(fuente)
    assert.match(
      fuente,
      /import ClienteCarteraDialog from '..\/components\/ClienteCarteraDialog.vue'/,
    )
    assert.match(plantilla, /label="Nuevo cliente"/)
    assert.match(plantilla, /v-if="[^"]*puedeDarDeAlta[^"]*"/)
    assert.match(plantilla, /label="Editar"/)
    assert.match(plantilla, /v-if="puedeEditarCartera"/)
    assert.match(plantilla, /<ClienteCarteraDialog/)
    // Con permiso se pide el detalle (RFC, correo, teléfono y si lo llevan otros contadores).
    assert.match(fuente, /listarMiCartera\(\{ detalle: puedeEditarCartera\.value \}\)/)
  })

  it('los clientes del contador solo llevan «Editar»: «Quitar» es para los vínculos propios', () => {
    const plantilla = plantillaDe(leer(pagina))
    assert.match(plantilla, /v-if="!esDeMiContador\(cliente\)"[\s\S]*label="Quitar"/)
    assert.match(plantilla, /Cliente de tu contador/)
  })
})
