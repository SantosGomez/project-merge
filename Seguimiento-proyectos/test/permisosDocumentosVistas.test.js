import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createPinia, setActivePinia } from 'pinia'

import { nivelEn, tieneNivel } from '../src/utils/permisos.js'
import { vistaInicialDocumentos } from '../src/utils/modulos.js'
import { crearAuthService, normalizarPermisos } from '../src/services/authService.js'
import { CLAVES_SESION } from '../src/services/api.js'
import { crearSessionStore } from '../src/stores/session.js'

/*
 * Rebanada 65c: los niveles por sección (sin_acceso, lectura, edicion) gobiernan el módulo de
 * documentos en el frontend. `session.permisos` viene de login y de /auth/perfil.
 */

const leer = (ruta) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8')

const SECCIONES = ['recepcion', 'direccionamiento', 'dashboard', 'clientes', 'seguimiento']
const sesionCon = (documentos) => ({ permisos: { documentos } })
const todo = (nivel) => Object.fromEntries(SECCIONES.map((s) => [s, nivel]))

function crearAlmacenFalso() {
  const datos = new Map()
  return {
    getItem: (clave) => (datos.has(clave) ? datos.get(clave) : null),
    setItem: (clave, valor) => datos.set(clave, String(valor)),
    removeItem: (clave) => datos.delete(clave),
  }
}

describe('nivelEn y tieneNivel', () => {
  it('lee el nivel de la sesión y cualquier dato que falte es sin_acceso', () => {
    const sesion = sesionCon({ recepcion: 'edicion', clientes: 'lectura' })
    assert.equal(nivelEn(sesion, 'documentos', 'recepcion'), 'edicion')
    assert.equal(nivelEn(sesion, 'documentos', 'clientes'), 'lectura')
    assert.equal(nivelEn(sesion, 'documentos', 'dashboard'), 'sin_acceso')
    assert.equal(nivelEn(sesion, 'seguimiento', 'mi_trabajo'), 'sin_acceso')
    assert.equal(nivelEn(null, 'documentos', 'recepcion'), 'sin_acceso')
    assert.equal(nivelEn({}, 'documentos', 'recepcion'), 'sin_acceso')
  })

  it('un nivel desconocido no da acceso', () => {
    assert.equal(nivelEn(sesionCon({ recepcion: 'todo' }), 'documentos', 'recepcion'), 'sin_acceso')
  })

  it('tieneNivel compara contra el mínimo pedido', () => {
    const sesion = sesionCon({ recepcion: 'edicion', clientes: 'lectura' })
    assert.equal(tieneNivel(sesion, 'documentos', 'clientes', 'lectura'), true)
    assert.equal(tieneNivel(sesion, 'documentos', 'clientes', 'edicion'), false)
    assert.equal(tieneNivel(sesion, 'documentos', 'recepcion', 'lectura'), true)
    assert.equal(tieneNivel(sesion, 'documentos', 'dashboard', 'lectura'), false)
  })
})

describe('vistaInicialDocumentos elige la primera sección con acceso', () => {
  it('los permisos por omisión de cada rol dan la misma primera vista de siempre', () => {
    const recepcionista = sesionCon({
      ...todo('sin_acceso'),
      recepcion: 'edicion',
      direccionamiento: 'edicion',
    })
    const contador = sesionCon({
      ...todo('sin_acceso'),
      dashboard: 'edicion',
      clientes: 'lectura',
      seguimiento: 'lectura',
    })
    const practicante = sesionCon({
      ...todo('sin_acceso'),
      dashboard: 'lectura',
      clientes: 'lectura',
      seguimiento: 'lectura',
    })
    assert.equal(vistaInicialDocumentos(recepcionista), 'doc-recepcion')
    assert.equal(vistaInicialDocumentos(contador), 'doc-dashboard')
    assert.equal(vistaInicialDocumentos(practicante), 'doc-dashboard')
  })

  it('salta las secciones sin acceso', () => {
    assert.equal(
      vistaInicialDocumentos(sesionCon({ ...todo('sin_acceso'), direccionamiento: 'lectura' })),
      'doc-direccionamiento',
    )
    assert.equal(
      vistaInicialDocumentos(sesionCon({ ...todo('sin_acceso'), clientes: 'lectura' })),
      'doc-clientes',
    )
    assert.equal(
      vistaInicialDocumentos(sesionCon({ ...todo('lectura'), recepcion: 'sin_acceso' })),
      'doc-direccionamiento',
    )
  })

  it('sin ninguna sección no hay vista', () => {
    assert.equal(vistaInicialDocumentos(sesionCon(todo('sin_acceso'))), null)
    assert.equal(vistaInicialDocumentos(null), null)
  })
})

describe('los permisos viajan con la sesión', () => {
  it('normalizarPermisos deja solo módulos, secciones y niveles válidos', () => {
    assert.deepEqual(
      normalizarPermisos({
        documentos: {
          recepcion: 'edicion',
          clientes: 'lectura',
          dashboard: 'otro',
          seguimiento: 3,
        },
        roto: 'x',
        otro: null,
      }),
      { documentos: { recepcion: 'edicion', clientes: 'lectura' } },
    )
    assert.deepEqual(normalizarPermisos('no es objeto'), {})
    assert.deepEqual(normalizarPermisos(null), {})
  })

  it('el login los guarda con la sesión y limpiarSesion los borra', async () => {
    const almacen = crearAlmacenFalso()
    const permisos = {
      documentos: { recepcion: 'edicion' },
      seguimiento: { mi_trabajo: 'lectura' },
    }
    const api = {
      post: async () => ({ data: { rol: 'contador', id: 3, nombre: 'Ana', permisos } }),
    }
    const servicio = crearAuthService({ api, almacen })
    const sesion = await servicio.login('ana@delgrow.mx', 'x')
    assert.deepEqual(sesion.permisos, permisos)
    assert.deepEqual(servicio.getPermisos(), permisos)
    servicio.limpiarSesion()
    assert.deepEqual(servicio.getPermisos(), {})
    assert.equal(almacen.getItem(CLAVES_SESION.permisos), null)
  })

  it('un valor roto en el almacén cuenta como sin permisos', () => {
    const almacen = crearAlmacenFalso()
    almacen.setItem(CLAVES_SESION.permisos, '{roto')
    assert.deepEqual(crearAuthService({ api: {}, almacen }).getPermisos(), {})
  })

  it('el store expone los permisos, los renueva con el perfil y los limpia al cerrar', async () => {
    setActivePinia(createPinia())
    const almacen = crearAlmacenFalso()
    const authService = crearAuthService({ api: {}, almacen })
    authService.setSesion({
      rol: 'auxiliar',
      id: 8,
      nombre: 'Pedro',
      permisos: { documentos: { dashboard: 'lectura' } },
    })
    authService.obtenerPerfil = async () => ({
      id: 8,
      modulos: [],
      permisos: { documentos: { dashboard: 'edicion' } },
    })
    const store = crearSessionStore({
      authService,
      registrarOnActividad: () => {},
      registrarOnSesionExpirada: () => {},
    })()
    store.aplicarSesionGuardada()
    assert.equal(nivelEn(store, 'documentos', 'dashboard'), 'lectura')
    await store.restaurarSesion()
    store.detenerTemporizador()
    assert.equal(nivelEn(store, 'documentos', 'dashboard'), 'edicion', 'el perfil renueva el nivel')
    store.limpiarEstadoLocal()
    assert.equal(nivelEn(store, 'documentos', 'dashboard'), 'sin_acceso')
  })
})

describe('router, menú y guardia usan los niveles', () => {
  const router = leer('../src/router/index.js')
  const layout = leer('../src/layouts/MaquetaLayout.vue')

  it('cada ruta de documentos declara su sección', () => {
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
    assert.match(
      router,
      /meta: \{ requiereSesion: true, modulo: MODULOS\.documentos, seccion, titulo \}/,
    )
  })

  it('la guardia niega la sección sin acceso con el aviso de acceso denegado', () => {
    assert.match(
      router,
      /if \(to\.meta\.seccion\) \{[^}]*nivelDeSeccionSeguimiento\(sesion, to\.meta\.seccion\)\s*: nivelEn\(sesion, to\.meta\.modulo, to\.meta\.seccion\)\s*if \(nivel === 'sin_acceso'\) accessDenied\.value = true/,
    )
    assert.match(router, /vistaInicialDocumentos\(useSessionStore\(\)\)/)
  })

  it('el menú (dock y lateral comparten opciones) oculta las secciones sin acceso', () => {
    assert.match(
      layout,
      /permitida: nivelEn\(session, MODULOS\.documentos, seccion\) !== 'sin_acceso'/,
    )
    assert.doesNotMatch(layout, /hayAccesoDocumentos/)
  })

  it('el aviso de acceso denegado vuelve a la primera sección con acceso', () => {
    const aviso = leer('../src/components/AccessDenied.vue')
    assert.match(aviso, /vistaInicialDocumentos\(sesion\)/)
  })
})

describe('vistas de documentos con solo lectura', () => {
  const pagina = (nombre) => leer(`../src/modulos/documentos/pages/${nombre}.vue`)

  it('Nueva recepción bloquea el formulario sin edición en recepcion y lo explica', () => {
    const vista = pagina('IndexPage')
    assert.match(vista, /nivelEn\(sesionApp, 'documentos', 'recepcion'\) !== 'edicion'/)
    assert.match(
      vista,
      /const formularioBloqueado = computed\(\s*\(\) => catalogoFaltante\.value \|\| \(soloLectura\.value && !soloBorrador\.value\),?\s*\)/,
    )
    assert.match(vista, /<AvisoSoloLectura[^>]*v-if="soloLectura && !soloBorrador"/)
  })

  it('Direccionamiento oculta «Formalizar entrega» sin edición en direccionamiento y lo explica', () => {
    const vista = pagina('DireccionamientoPage')
    assert.match(vista, /nivelEn\(sesionApp, 'documentos', 'direccionamiento'\) === 'edicion'/)
    assert.match(vista, /v-if="puedeEntregar && props\.row\.situacion === 'por-entregar'"/)
    assert.match(vista, /<AvisoSoloLectura[^>]*v-if="!puedeEntregar"/)
  })

  it('Documentos (dashboard) cambia estados solo con edición en dashboard y lo explica', () => {
    const vista = pagina('DashboardPage')
    assert.match(
      vista,
      /const puedeCambiarEstado = computed\(\s*\(\) =>\s*nivelEn\(sesionApp, 'documentos', 'dashboard'\) === 'edicion',?\s*\)/,
    )
    assert.match(
      vista,
      /const puedeRecepcionar = computed\(\(\) => nivelEn\(sesionApp, 'documentos', 'recepcion'\) === 'edicion'\)/,
    )
    assert.match(vista, /<AvisoSoloLectura[^>]*v-if="!puedeCambiarEstado"/)
  })

  it('el aviso de solo lectura es un q-banner con qué pasó, por qué y qué hacer', () => {
    const aviso = leer('../src/components/AvisoSoloLectura.vue')
    assert.match(aviso, /<q-banner/)
    assert.match(aviso, /solo puedes consultar/i)
    assert.match(aviso, /pídele a un\s+administrador/i)
  })
})

describe('se retira la tabla vieja de permisos del frontend', () => {
  it('modulos.js ya no exporta PERMISOS_DOCUMENTOS ni hayAccesoDocumentos', () => {
    const modulos = leer('../src/utils/modulos.js')
    assert.doesNotMatch(modulos, /PERMISOS_DOCUMENTOS/)
    assert.doesNotMatch(modulos, /hayAccesoDocumentos/)
  })

  it('el puente documentos/permisos.js se borró', () => {
    assert.equal(
      existsSync(fileURLToPath(new URL('../src/modulos/documentos/permisos.js', import.meta.url))),
      false,
    )
  })
})
