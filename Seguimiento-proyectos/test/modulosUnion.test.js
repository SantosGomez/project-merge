import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createPinia, setActivePinia } from 'pinia'

import {
  MODULOS,
  RUTA_SELECTOR_MODULOS,
  destinoTrasEntrar,
  mensajeSinAccesoModulo,
  puedeAbrirAjustes,
  rolDocumentosDe,
  tieneAccesoDocumentos,
  tieneAccesoSat,
  tieneAccesoSeguimiento,
  vistaInicialDocumentos,
} from '../src/utils/modulos.js'
import { crearAuthService, normalizarModulos } from '../src/services/authService.js'
import { CLAVES_SESION } from '../src/services/api.js'
import { crearSessionStore } from '../src/stores/session.js'

/*
 * Unión con Proyecto-documentos, fase 4: un login, varios módulos.
 * - A dónde va cada cuenta al entrar, qué rol tiene en documentos y qué vista ve primero.
 * - Los módulos se guardan con la sesión y se refrescan con el perfil.
 * - El router y el menú usan esas reglas.
 */

const leer = (ruta) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8')

const SEGUIMIENTO = { modulo: 'seguimiento', rol: null }
const doc = (rol) => ({ modulo: 'documentos', rol })

function crearAlmacenFalso() {
  const datos = new Map()
  return {
    getItem: (clave) => (datos.has(clave) ? datos.get(clave) : null),
    setItem: (clave, valor) => datos.set(clave, String(valor)),
    removeItem: (clave) => datos.delete(clave),
  }
}

describe('a dónde se entra según los módulos', () => {
  it('todas las cuentas pasan primero por el selector, tengan uno o varios módulos', () => {
    assert.equal(
      destinoTrasEntrar([SEGUIMIENTO, doc('contador')], '/contador/casos'),
      RUTA_SELECTOR_MODULOS,
    )
    assert.equal(destinoTrasEntrar([doc('practicante')], '/contador/casos'), RUTA_SELECTOR_MODULOS)
    assert.equal(destinoTrasEntrar([SEGUIMIENTO], '/contador/casos'), RUTA_SELECTOR_MODULOS)
    assert.equal(
      destinoTrasEntrar([], '/admin/dashboard'),
      RUTA_SELECTOR_MODULOS,
      'una sesión vieja sin módulos también pasa por el selector',
    )
  })

  it('un rol de documentos desconocido tampoco salta el selector', () => {
    assert.equal(destinoTrasEntrar([SEGUIMIENTO, doc('jefe')], '/juntas'), RUTA_SELECTOR_MODULOS)
  })
})

describe('selector de módulos: Ajustes y tarjetas sin acceso', () => {
  it('el botón «Ajustes» es solo de administrador, sistemas y recepcionista', () => {
    for (const rol of ['administrador', 'usuarios_de_sistema', 'recepcionista']) {
      assert.equal(puedeAbrirAjustes(rol), true, rol)
    }
    for (const rol of ['contador', 'auxiliar', null, undefined, 'invitado']) {
      assert.equal(puedeAbrirAjustes(rol), false, String(rol))
    }
  })

  it('sin permisos de sesión, sistemas no entra a Seguimiento; con Mi Calendario sí (73)', () => {
    assert.equal(tieneAccesoSeguimiento([SEGUIMIENTO], 'contador'), true)
    assert.equal(tieneAccesoSeguimiento([SEGUIMIENTO, doc('administrador')], 'administrador'), true)
    assert.equal(
      tieneAccesoSeguimiento([SEGUIMIENTO], 'usuarios_de_sistema'),
      false,
      'sesión vieja sin permisos',
    )
    assert.equal(
      tieneAccesoSeguimiento([SEGUIMIENTO], 'usuarios_de_sistema', {
        seguimiento: { calendario: 'edicion' },
      }),
      true,
    )
    assert.equal(tieneAccesoSeguimiento([doc('contador')], 'contador'), false)
    assert.equal(tieneAccesoSeguimiento([], 'contador'), true, 'sesión vieja sin módulos')
    assert.equal(tieneAccesoSeguimiento([], null), false, 'sin rol (sesión recién cerrada)')
    assert.equal(tieneAccesoSeguimiento([SEGUIMIENTO], null), false, 'sin rol')
    assert.equal(tieneAccesoSeguimiento([SEGUIMIENTO], 'invitado'), false, 'rol sin pantalla')
  })

  it('el aviso de módulo sin acceso tiene qué pasó, por qué y qué hacer', () => {
    assert.equal(
      mensajeSinAccesoModulo('Recepción de documentos'),
      'No tienes acceso a Recepción de documentos. Tu cuenta no tiene permiso para entrar ahí: pide a un administrador que te lo asigne.',
    )
  })
})

describe('rol y permisos dentro de documentos', () => {
  it('el rol se traduce al nombre que usan los permisos de documentos', () => {
    assert.equal(rolDocumentosDe([SEGUIMIENTO, doc('contador')]), 'Contador')
    assert.equal(rolDocumentosDe([doc('administrador')]), 'Administrador')
    assert.equal(rolDocumentosDe([SEGUIMIENTO]), null)
    assert.equal(rolDocumentosDe(undefined), null)
  })

  it('cada rol entra a la primera vista que puede usar (niveles por sección, 65c)', () => {
    const sesion = (documentos) => ({ permisos: { documentos } })
    const sin = {
      recepcion: 'sin_acceso',
      direccionamiento: 'sin_acceso',
      dashboard: 'sin_acceso',
      clientes: 'sin_acceso',
      seguimiento: 'sin_acceso',
    }
    assert.equal(vistaInicialDocumentos(sesion({ ...sin, recepcion: 'edicion' })), 'doc-recepcion')
    assert.equal(
      vistaInicialDocumentos(sesion({ ...sin, dashboard: 'edicion', clientes: 'lectura' })),
      'doc-dashboard',
    )
    assert.equal(vistaInicialDocumentos(sesion({ ...sin, dashboard: 'lectura' })), 'doc-dashboard')
    assert.equal(
      vistaInicialDocumentos(sesion({ ...sin, seguimiento: 'lectura' })),
      'doc-seguimiento',
    )
    assert.equal(vistaInicialDocumentos(sesion(sin)), null)
    assert.equal(vistaInicialDocumentos(null), null)
  })

  it('«Recepción de documentos» se abre solo con el módulo y alguna sección con acceso (74)', () => {
    const sesion = (rol, documentos) => ({ modulos: [doc(rol)], permisos: { documentos } })
    const sinNada = {
      recepcion: 'sin_acceso',
      direccionamiento: 'sin_acceso',
      dashboard: 'sin_acceso',
      clientes: 'sin_acceso',
      seguimiento: 'sin_acceso',
    }
    // Sistemas conserva el módulo en usuario_modulos pero su rol no da ninguna sección.
    assert.equal(tieneAccesoDocumentos(sesion('sistemas', sinNada)), false)
    assert.equal(
      tieneAccesoDocumentos(sesion('contador', { ...sinNada, dashboard: 'edicion' })),
      true,
    )
    // Sin el módulo no hay acceso, aunque lleguen secciones.
    assert.equal(
      tieneAccesoDocumentos({
        modulos: [SEGUIMIENTO],
        permisos: { documentos: { ...sinNada, dashboard: 'edicion' } },
      }),
      false,
    )
    // Una sesión vieja sin permisos de documentos se decide por el rol, como antes.
    assert.equal(tieneAccesoDocumentos({ modulos: [doc('contador')], permisos: {} }), true)
    assert.equal(tieneAccesoDocumentos(null), false)
  })

  it('el selector pinta «Recepción de documentos» con tieneAccesoDocumentos', () => {
    assert.match(
      leer('../src/pages/ModulosPage.vue'),
      /tieneAcceso: tieneAccesoDocumentos\(session\)/,
    )
  })
})

describe('los módulos viajan con la sesión', () => {
  it('normalizarModulos deja solo lo bien formado', () => {
    assert.deepEqual(
      normalizarModulos([
        SEGUIMIENTO,
        doc('contador'),
        { modulo: '' },
        null,
        { rol: 'x' },
        { modulo: 'otro', rol: 5 },
      ]),
      [SEGUIMIENTO, doc('contador'), { modulo: 'otro', rol: null }],
    )
    assert.deepEqual(normalizarModulos('no es lista'), [])
  })

  it('el login guarda los módulos y una sesión sin ellos no deja clave', async () => {
    const almacen = crearAlmacenFalso()
    const api = {
      post: async () => ({
        data: { rol: 'contador', id: 3, nombre: 'Ana', modulos: [SEGUIMIENTO, doc('contador')] },
      }),
    }
    const servicio = crearAuthService({ api, almacen })
    const sesion = await servicio.login('ana@delgrow.mx', 'x')
    assert.deepEqual(sesion.modulos, [SEGUIMIENTO, doc('contador')])
    assert.deepEqual(servicio.getModulos(), [SEGUIMIENTO, doc('contador')])

    servicio.setModulos([])
    assert.equal(almacen.getItem(CLAVES_SESION.modulos), null)
  })

  it('un valor roto en el almacén cuenta como ningún módulo', () => {
    const almacen = crearAlmacenFalso()
    almacen.setItem(CLAVES_SESION.modulos, '{roto')
    assert.deepEqual(crearAuthService({ api: {}, almacen }).getModulos(), [])
  })

  it('el store expone el rol de documentos, si hay varios módulos y si tiene uno', () => {
    setActivePinia(createPinia())
    const almacen = crearAlmacenFalso()
    const authService = crearAuthService({ api: {}, almacen })
    authService.setSesion({
      rol: 'auxiliar',
      id: 8,
      nombre: 'Pedro',
      modulos: [SEGUIMIENTO, doc('practicante')],
    })
    const store = crearSessionStore({
      authService,
      registrarOnActividad: () => {},
      registrarOnSesionExpirada: () => {},
    })()
    assert.equal(store.rolDocumentos, 'Practicante')
    assert.equal(store.variosModulos, true)
    assert.equal(store.tieneModulo(MODULOS.seguimiento), true)
    store.limpiarEstadoLocal()
    assert.deepEqual(store.modulos, [])
    assert.equal(store.rolDocumentos, null)
  })
})

describe('router y menú de la app unida', () => {
  const router = leer('../src/router/index.js')
  const layout = leer('../src/layouts/MaquetaLayout.vue')

  it('hay selector de módulos y una ruta por vista de documentos, cada una con su permiso', () => {
    assert.match(router, /path: '\/modulos'[\s\S]*?name: 'modulos'/)
    for (const [nombre, seccion] of [
      ['doc-recepcion', 'recepcion'],
      ['doc-direccionamiento', 'direccionamiento'],
      ['doc-dashboard', 'dashboard'],
      ['doc-clientes', 'clientes'],
      ['doc-seguimiento', 'seguimiento'],
    ]) {
      assert.match(
        router,
        new RegExp(`rutaDocumentos\\(\\s*'[\\w-]+',\\s*'${nombre}',\\s*[^\\n]*,\\s*'${seccion}'`),
        nombre,
      )
    }
  })

  it('la guardia niega la vista de documentos sin permiso y manda a documentos a quien no tiene seguimiento', () => {
    assert.match(
      router,
      /if \(to\.meta\.seccion\) \{[^}]*nivelDeSeccionSeguimiento\(sesion, to\.meta\.seccion\)\s*: nivelEn\(sesion, to\.meta\.modulo, to\.meta\.seccion\)\s*if \(nivel === 'sin_acceso'\) accessDenied\.value = true/,
    )
    assert.match(
      router,
      /!sesion\.tieneModulo\(MODULOS\.seguimiento\)\s*\) \{\s*return \{ name: 'documentos', replace: true \}/,
    )
  })

  it('el menú cambia con el módulo y el logo lleva a inicio cuando hay varios módulos', () => {
    const dock = leer('../src/components/MenuDock.vue')
    assert.match(layout, /if \(enDocumentos\.value\) \{\s*return opcionesDocumentos\.value/)
    assert.match(layout, /if \(enSat\.value\) \{\s*return opcionesSat\.value/)
    assert.match(layout, /:logo-to="\{ name: 'modulos' \}"/, 'con uno o varios módulos')
    assert.doesNotMatch(layout, /variosModulos/)
    assert.match(dock, /<router-link v-if="logoTo"[\s\S]*?aria-label="Inicio · Cambiar de módulo"/)
    // En celular, el menú lateral es el selector de módulos (las pantallas van en la barra inferior).
    assert.match(layout, /<q-item-label header>Cambiar de módulo<\/q-item-label>/)
    assert.match(layout, /v-for="modulo in modulosDelMenu"/)
    assert.match(
      layout,
      /const enDocumentos = computed\(\s+\(\) =>[\s\S]{0,160}?MODULOS\.documentos \|\| desdeDocumentos\.value/,
    )
    assert.match(
      layout,
      /\.filter\(\(o\) => o\.permitida\)/,
      'solo las vistas que su rol puede usar',
    )
  })

  it('«Mi perfil» es compartido y, abierto desde documentos, conserva ese módulo', () => {
    assert.match(router, /path: 'perfil',\s+name: 'mi-perfil',[\s\S]{0,200}?comun: true/)
    assert.match(layout, /route\.name === 'mi-perfil' && route\.query\.desde === 'documentos'/)
    assert.match(layout, /query: enDocumentos\.value\s+\? \{ desde: 'documentos' \}\s+: /)
    assert.match(layout, /:perfil-to="session\.tienePerfil \? rutaPerfil : null"/)
  })

  it('«Mi perfil» abierto desde Monitoreo SAT conserva ese módulo y su dock', () => {
    assert.match(layout, /route\.name === 'mi-perfil' && route\.query\.desde === 'sat'/)
    assert.match(layout, /enSat\.value\s+\? \{ desde: 'sat' \}\s+: /)
    assert.match(layout, /route\.meta\?\.modulo === MODULOS\.sat \|\| desdeSat\.value/)
  })

  it('el cliente HTTP de documentos manda la cabecera anti-CSRF y avisa la sesión caducada', () => {
    const cliente = leer('../src/modulos/documentos/servicios/cliente.js')
    assert.match(
      cliente,
      /const CABECERAS_APP = Object\.freeze\(\{ \[CABECERA_CSRF\.nombre\]: CABECERA_CSRF\.valor \}\)/,
    )
    assert.equal(
      cliente.split('...CABECERAS_APP').length - 1,
      2,
      'en peticiones JSON y en la subida de archivos',
    )
    assert.match(cliente, /avisarSesionExpirada\(\{ estado: ESTADOS_ERROR\.SIN_SESION/)
    const api = leer('../src/modulos/documentos/servicios/api.js')
    assert.doesNotMatch(api, /\/api\//, 'todas las rutas van a /doc del backend unido')
  })

  it('el aviso de Acceso denegado muestra el rol de documentos y vuelve al inicio del módulo', () => {
    const aviso = leer('../src/components/AccessDenied.vue')
    assert.match(
      aviso,
      /const enDocumentos = computed\(\(\) => route\.meta\?\.modulo === MODULOS\.documentos\)/,
    )
    assert.match(aviso, /Tu rol en Recepción de documentos es/)
    assert.match(aviso, /vistaInicialDocumentos\(sesion\)/)
  })
})

describe('Monitoreo SAT (rebanada 105): acceso desde el selector y la ruta', () => {
  const conSat = (nivel) => ({
    modulos: [SEGUIMIENTO, { modulo: 'sat', rol: 'contador' }],
    permisos: { sat: { monitoreo: nivel } },
  })

  it('entra quien tiene el módulo y alguna sección con lectura o edición', () => {
    assert.equal(tieneAccesoSat(conSat('lectura')), true)
    assert.equal(tieneAccesoSat(conSat('edicion')), true)
  })

  it('no entra sin el módulo ni con la sección en sin_acceso', () => {
    assert.equal(tieneAccesoSat(conSat('sin_acceso')), false)
    assert.equal(
      tieneAccesoSat({ modulos: [SEGUIMIENTO], permisos: { sat: { monitoreo: 'edicion' } } }),
      false,
    )
    assert.equal(tieneAccesoSat(null), false)
  })

  it('la ruta /sat declara su módulo y su sección, y no manda a documentos a quien no tiene seguimiento', () => {
    const router = leer('../src/router/index.js')
    assert.match(
      router,
      /name: 'sat-monitoreo',[\s\S]{0,260}?modulo: MODULOS\.sat,\s+seccion: 'monitoreo'/,
    )
    assert.match(
      router,
      /!\[MODULOS\.documentos, MODULOS\.sat, MODULOS\.rh\]\.includes\(to\.meta\.modulo\)/,
    )
  })

  it('el selector tiene su tarjeta y el menú su opción', () => {
    const selector = leer('../src/pages/ModulosPage.vue')
    assert.match(selector, /clave: MODULOS\.sat,[\s\S]{0,200}?tieneAccesoSat\(session\)/)
    assert.match(selector, /destino: RUTA_SAT/)
    const layout = leer('../src/layouts/MaquetaLayout.vue')
    assert.match(
      layout,
      /const enSat = computed\(\(\) => route\.meta\?\.modulo === MODULOS\.sat \|\| desdeSat\.value\)/,
    )
    assert.match(layout, /if \(enSat\.value\) \{\s+return opcionesSat\.value/)
  })
})
