// Rebanada 105: «Resumen del despacho», sección por excepción que solo recibe un contador y le abre
// «Resumen del equipo» con todo el despacho. Cubre el catálogo, el diálogo «Permisos», el menú, la guardia de rutas
// y las acciones del dashboard (prioridad y «Pasar a…»). Sin Vue ni red.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  nivelPorOmision,
  puedeRecibirSeccion,
  quienesPuedenRecibir,
  seccionesDe,
} from '../src/utils/permisosCatalogo.js'
import { ayudaDeSeccion, nombreDeSeccion, opcionesDeNivel } from '../src/utils/permisosUsuario.js'
import {
  destinosParaPasarDelDespacho,
  nivelDeSeccionSeguimiento,
  opcionesSeguimiento,
  tieneAccesoSeguimiento,
} from '../src/utils/modulos.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')

const permisosDeContador = (despacho, equipo = 'sin_acceso') => ({
  seguimiento: {
    resumen_equipo: equipo,
    resumen_despacho: despacho,
    mi_resumen: 'edicion',
    mi_trabajo: 'edicion',
    auditorias: 'edicion',
    calendario: 'edicion',
  },
})
const contador = (despacho, equipo) => ({
  rol: 'contador',
  permisos: permisosDeContador(despacho, equipo),
})

describe('catálogo: la sección «resumen_despacho»', () => {
  it('ningún rol la tiene por omisión y solo el contador puede recibirla', () => {
    assert.ok(seccionesDe('seguimiento').includes('resumen_despacho'))
    for (const rol of [
      'administrador',
      'contador',
      'auxiliar',
      'recepcionista',
      'administrativo',
    ]) {
      assert.equal(nivelPorOmision('seguimiento', rol, 'resumen_despacho'), 'sin_acceso', rol)
    }
    assert.equal(puedeRecibirSeccion('seguimiento', 'contador', 'resumen_despacho'), true)
    for (const rol of [
      'administrador',
      'auxiliar',
      'recepcionista',
      'administrativo',
      'usuarios_de_sistema',
    ]) {
      assert.equal(puedeRecibirSeccion('seguimiento', rol, 'resumen_despacho'), false, rol)
    }
    assert.equal(quienesPuedenRecibir('seguimiento', 'resumen_despacho'), 'contadores')
  })

  it('el diálogo «Permisos» la nombra «Resumen del despacho» y explica qué da', () => {
    assert.equal(nombreDeSeccion('seguimiento', 'resumen_despacho'), 'Resumen del despacho')
    const ayuda = ayudaDeSeccion('seguimiento', 'resumen_despacho')
    assert.match(ayuda, /todo el despacho/i)
    assert.ok(
      opcionesDeNivel('seguimiento', 'contador', 'resumen_despacho').every((o) => !o.disable),
    )
    assert.ok(
      opcionesDeNivel('seguimiento', 'auxiliar', 'resumen_despacho')
        .filter((o) => o.value !== 'sin_acceso')
        .every((o) => o.disable),
    )
  })
})

describe('«Resumen del equipo» se abre con «Resumen del despacho»', () => {
  it('el nivel de «resumen_equipo» es el mayor entre las dos secciones', () => {
    assert.equal(nivelDeSeccionSeguimiento(contador('sin_acceso'), 'resumen_equipo'), 'sin_acceso')
    assert.equal(nivelDeSeccionSeguimiento(contador('lectura'), 'resumen_equipo'), 'lectura')
    assert.equal(nivelDeSeccionSeguimiento(contador('edicion'), 'resumen_equipo'), 'edicion')
    assert.equal(
      nivelDeSeccionSeguimiento(contador('lectura', 'edicion'), 'resumen_equipo'),
      'edicion',
    )
    // Las demás secciones no cambian.
    assert.equal(nivelDeSeccionSeguimiento(contador('edicion'), 'auditorias'), 'edicion')
  })

  it('el menú ofrece «Resumen del equipo» al contador con la excepción y no al que no la tiene', () => {
    const rutas = (sesion) => opcionesSeguimiento(sesion).map((o) => o.ruta)
    assert.ok(rutas(contador('edicion')).includes('admin-dashboard'))
    assert.ok(rutas(contador('lectura')).includes('admin-dashboard'))
    assert.ok(!rutas(contador('sin_acceso')).includes('admin-dashboard'))
    // Conserva «Mi resumen» y «Mi trabajo».
    assert.ok(rutas(contador('edicion')).includes('contador-dashboard'))
    assert.ok(rutas(contador('edicion')).includes('contador-casos'))
  })

  it('la cuenta conserva el acceso a Seguimiento', () => {
    const sesion = contador('edicion')
    assert.equal(
      tieneAccesoSeguimiento([{ modulo: 'seguimiento' }], 'contador', sesion.permisos),
      true,
    )
  })

  it('la guardia de rutas y el menú lateral usan el nivel con «Resumen del despacho»', () => {
    const router = leer('../src/router/index.js')
    assert.match(router, /nivelDeSeccionSeguimiento\(sesion, to\.meta\.seccion\)/)
    const maqueta = leer('../src/layouts/MaquetaLayout.vue')
    assert.match(maqueta, /nivelDeSeccionSeguimiento\(session, seccion\)/)
  })
})

describe('«Pasar a…» del dashboard con «Resumen del despacho»', () => {
  const contadores = [
    { id: 1, nombre: 'Ana' },
    { id: 2, nombre: 'Beto' },
    { id: 3, nombre: 'Carla' },
  ]

  it('ofrece a todos los contadores menos al dueño actual y marca a quien pasa como «A mí»', () => {
    const destinos = destinosParaPasarDelDespacho(contadores, 2, 1)
    assert.deepEqual(
      destinos.map((d) => [d.id, d.esPropio]),
      [
        [2, true],
        [3, false],
      ].filter(([id]) => id !== 1),
    )
    assert.ok(destinos.every((d) => d.id !== 1))
  })

  it('el dashboard decide permisos con la sección del despacho', () => {
    const pagina = leer('../src/pages/AdminDashboardPage.vue')
    assert.match(pagina, /resumen_despacho/)
    const caso = leer('../src/components/CasoItem.vue')
    assert.match(caso, /destinosDespacho/)
  })
})

describe('«Asignar caso» sigue siendo solo de «Resumen del equipo» en edición', () => {
  it('el botón depende de `puedeAsignarCaso`, que no incluye «Resumen del despacho»', () => {
    const pagina = leer('../src/pages/AdminDashboardPage.vue')
    assert.match(pagina, /v-if="pestana === 'casos'"\s+v-show="puedeAsignarCaso"/)
    assert.match(
      pagina,
      /const puedeAsignarCaso = computed\(\s*\(\) => nivelEn\(session, 'seguimiento', 'resumen_equipo'\) === 'edicion' && !session\.esAuxiliar,?\s*\)/,
    )
  })
})

describe('«Pasar a…» llega al detalle de escritorio y al de celular', () => {
  it('las dos instancias de DetalleContador reciben los destinos y escuchan `pasar`', () => {
    const plantilla = leer('../src/pages/AdminDashboardPage.vue').split('<script')[0]
    assert.equal(plantilla.match(/:destinos-despacho="destinosDespacho"/g)?.length, 2)
    assert.equal(plantilla.match(/@pasar="pedirPasarCaso"/g)?.length, 2)
  })
})

describe('«Pasar a…» en la vista de consulta de `CasoItem`', () => {
  it('el botón está dentro de la sección de solo lectura y depende de los destinos', () => {
    const plantilla = leer('../src/components/CasoItem.vue').split('<script')[0]
    const deSoloLectura = plantilla.split('<q-item-section v-else side')[0]
    assert.match(
      deSoloLectura,
      /v-if="destinosPasar\.length > 0"[\s\S]*label="Pasar a otra persona"/,
    )
    assert.match(deSoloLectura, /emit\('pasar', destino\)/)
  })
})

describe('modo despacho completo: servicio y store', () => {
  it('el servicio manda ?despacho=true y no pide solo importantes', async () => {
    const { crearCounterService } = await import('../src/services/counterService.js')
    const urls = []
    const api = {
      async get(url) {
        urls.push(url)
        if (url.includes('/resumen')) return { data: { equipo: {}, por_contador: [] } }
        if (url.includes('/casos')) return { data: { casos: [] } }
        if (url.includes('/conteos')) return { data: {} }
        return { data: { contadores: [] } }
      },
    }
    const servicio = crearCounterService({ api })
    await servicio.listCounters({ despacho: true })
    await servicio.getConteosPorEstado(7, { despacho: true })
    await servicio.getCasosPorContador(7, { despacho: true })
    await servicio.getResumenEquipo({ despacho: true })
    assert.deepEqual(urls, [
      '/contadores?despacho=true',
      '/contadores/7/conteos?despacho=true',
      '/contadores/7/casos?despacho=true',
      '/contadores/resumen?despacho=true',
    ])
  })

  it('el store usa el modo despacho en lista, conteos, detalle y refresco; por omisión, solo importantes', async () => {
    const { createPinia, setActivePinia } = await import('pinia')
    const { crearCountersStore } = await import('../src/stores/counters.js')
    const llamadas = []
    const servicio = {
      async listCounters(op) {
        llamadas.push(['lista', op])
        return [{ id: 1, nombre: 'Ana' }]
      },
      async getConteosPorEstado(id, op) {
        llamadas.push(['conteos', op])
        return { pendiente: 0, en_proceso: 0, finalizado: 0 }
      },
      async getCasosPorContador(id, op) {
        llamadas.push(['casos', op])
        return []
      },
    }
    setActivePinia(createPinia())
    const store = crearCountersStore({ counterService: servicio })()
    await store.cargarContadores()
    assert.deepEqual(llamadas.at(-1), ['conteos', { soloImportantes: true }])
    assert.deepEqual(llamadas[0], ['lista', undefined])

    llamadas.length = 0
    store.fijarModoDespacho(true)
    await store.cargarContadores()
    await store.seleccionarContador(1)
    await store.refrescarEnSilencio()
    assert.ok(llamadas.length >= 4)
    assert.deepEqual(llamadas[0], ['lista', { despacho: true }])
    for (const [, op] of llamadas.slice(1)) assert.deepEqual(op, { despacho: true })
  })
})

describe('«Pasar a…» ofrece a todas las cuentas y el aviso depende del caso', () => {
  it('el aviso del diálogo no menciona a quien lo tenía cuando se pasa a la propia lista', () => {
    const pagina = leer('../src/pages/AdminDashboardPage.vue')
    assert.match(pagina, /avisoDePasarCaso/)
    assert.doesNotMatch(pagina, /Se avisará a quien lo recibe y a quien lo tenía/)
  })

  it('las filas de auxiliares se distinguen en la lista', () => {
    const pagina = leer('../src/pages/AdminDashboardPage.vue')
    assert.match(pagina, /\(auxiliar\)/)
  })
})

describe('avisos y textos del despacho', () => {
  it('si quien pasa el caso es su dueño, el aviso es solo para el destino', () => {
    const pagina = leer('../src/pages/AdminDashboardPage.vue')
    assert.match(
      pagina,
      /contadorSeleccionado\.value\?\.id === Number\(session\.id\)\)\s+return `Se avisará a \$\{destino\.nombre\}\.`/,
    )
  })

  it('con el despacho los textos dicen «casos»; sin él conservan «casos importantes»', () => {
    const pagina = leer('../src/pages/AdminDashboardPage.vue')
    assert.match(pagina, /veDespacho\.value \? 'casos' : 'casos importantes'/)
    assert.match(pagina, /veDespacho\.value \? 'Casos' : 'Casos importantes'/)
    assert.match(pagina, /:todos-los-casos="veDespacho"/)
    const detalle = leer('../src/components/DetalleContador.vue')
    assert.match(detalle, /todosLosCasos: \{ type: Boolean, default: false \}/)
    assert.match(detalle, /props\.todosLosCasos \? 'casos' : 'casos importantes'/)
    assert.match(detalle, /no tiene casos registrados/)
  })
})

describe('auditorías ajenas: solo consulta para el despacho', () => {
  const sesionCon = (rol, despacho) => ({
    id: '7',
    rol,
    permisos: { seguimiento: { auditorias: 'edicion', resumen_despacho: despacho } },
  })

  it('solo consulta si es contador con el despacho y no está entre los asignados', async () => {
    const { soloConsultaPorDespacho } = await import('../src/utils/modulos.js')
    const ajenas = [{ id: 1 }, { id: 2 }]
    assert.equal(soloConsultaPorDespacho(sesionCon('contador', 'edicion'), ajenas), true)
    assert.equal(soloConsultaPorDespacho(sesionCon('contador', 'lectura'), ajenas), true)
    // Asignado: sigue igual.
    assert.equal(soloConsultaPorDespacho(sesionCon('contador', 'edicion'), [{ id: 7 }]), false)
    // Sin la excepción y administrador: sigue igual.
    assert.equal(soloConsultaPorDespacho(sesionCon('contador', 'sin_acceso'), ajenas), false)
    assert.equal(soloConsultaPorDespacho(sesionCon('administrador', 'sin_acceso'), ajenas), false)
    assert.equal(soloConsultaPorDespacho(sesionCon('contador', 'edicion'), undefined), true)
  })

  it('la lista, la tabla, el chat y la ficha lo aplican por auditoría', () => {
    const lista = leer('../src/pages/AuditoriasPage.vue')
    assert.match(lista, /soloConsultaPorDespacho\(session, auditoria\?\.contadores\)/)
    assert.match(lista, /:solo-consulta="soloConsultaDe\(item\)"/)
    assert.match(lista, /:consulta-por-fila="soloConsultaDe"/)
    assert.match(lista, /:solo-lectura="soloConsultaDe\(chatAbierto\)"/)
    assert.match(
      leer('../src/components/AuditoriasTabla.vue'),
      /!consultaPorFila\?\.\(props\.row\)/,
    )
    const ficha = leer('../src/pages/AuditoriaFichaPage.vue')
    assert.match(ficha, /soloConsultaPorDespacho\(session, auditoria\.value\?\.contadores\)/)
    assert.equal(ficha.match(/:solo-lectura="!puedeEditarEsta"/g)?.length, 2)
    assert.match(ficha, /v-if="puedeEditarEsta"/)
  })
})

describe('sustantivos: «cuenta» solo con el despacho', () => {
  it('sin la excepción se conservan «contador»; con ella dice «cuenta»', () => {
    const pagina = leer('../src/pages/AdminDashboardPage.vue')
    assert.match(pagina, /veDespacho\.value \? 'cuenta' : 'contador'/)
    assert.match(pagina, /de \{\{ textoCasos \}\} del \{\{ textoCuenta \}\} en\s+ese\s+estado/)
    assert.match(pagina, /\{\{ textoNingunaCuenta \}\} tiene \{\{ textoCasos \}\}/)
    assert.match(pagina, /veDespacho\.value \? 'Ninguna cuenta' : 'Ningún contador'/)
    const detalle = leer('../src/components/DetalleContador.vue')
    assert.match(detalle, /props\.todosLosCasos \? 'cuenta' : 'contador'/)
    assert.match(detalle, /Este \$\{textoCuenta\} no tiene \$\{textoCasos\}/)
    assert.match(detalle, /`\$\{textoCasosTitulo\} del \$\{textoCuenta\}`/)
    assert.doesNotMatch(pagina, /de la cuenta|Ninguna cuenta tiene/)
    assert.doesNotMatch(detalle, /Esta cuenta|de la cuenta/)
  })
})
