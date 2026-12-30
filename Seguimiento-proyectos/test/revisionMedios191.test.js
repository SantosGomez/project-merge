// Rebanada 191: los seis hallazgos medios de la revisión de interfaz.
import { readFileSync, readdirSync } from 'node:fs'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { crearSatService } from '../src/services/satService.js'
import { textoAdministradoresAtendidos } from '../src/utils/juntas.js'

const leer = (ruta) =>
  readFileSync(new URL(`../src/${ruta}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const plantilla = (ruta) => leer(ruta).split('<script')[0]
const documentos = ['pages', 'components'].flatMap((carpeta) =>
  readdirSync(new URL(`../src/modulos/documentos/${carpeta}`, import.meta.url))
    .filter((nombre) => nombre.endsWith('.vue'))
    .map((nombre) => `modulos/documentos/${carpeta}/${nombre}`),
)

describe('REPSE por páginas y con varios a la vez', () => {
  it('no pinta todas las filas: la tabla usa la paginación de la pantalla', () => {
    const repse = leer('modulos/sat/pages/RepsePage.vue')
    assert.match(repse, /v-model:pagination="paginacion"/)
    assert.match(repse, /rowsPerPage: CLIENTES_POR_PAGINA/)
    assert.doesNotMatch(repse, /:rows-per-page-options="\[0\]"/)
  })

  it('la selección solo existe con permiso de edición y se vacía al cambiar lo que se ve', () => {
    const repse = leer('modulos/sat/pages/RepsePage.vue')
    assert.match(repse, /:selection="puedeEditar \? 'multiple' : 'none'"/)
    assert.match(
      repse,
      /watch\(\[filtro, busqueda\], \(\) => \{\s*paginacion\.value\.page = 1\s*seleccionados\.value = \[\]/,
    )
  })

  it('el servicio manda a todos en una sola petición', async () => {
    const llamadas = []
    const api = {
      patch: async (...args) => (llamadas.push(args), { data: { clientes: [{ clienteId: 1 }] } }),
    }
    const cambiados = await crearSatService({ api }).fijarRequiereVariosRepse([1, 2], false)
    assert.deepEqual(llamadas, [['/sat/repse', { clienteIds: [1, 2], requiere: false }]])
    assert.deepEqual(cambiados, [{ clienteId: 1 }])
    await assert.rejects(
      crearSatService({
        api: { patch: async () => ({ data: {} }) },
      }).fijarRequiereVariosRepse([1], true),
      (e) => e.estado === 'respuesta_inesperada',
    )
  })
})

describe('Documentos con el mismo aspecto que lo demás', () => {
  it('ninguna pantalla repite el título del layout', () => {
    for (const ruta of documentos) {
      // Las hojas que se imprimen (`<Teleport>`) sí llevan su propio título.
      const pantalla = plantilla(ruta).replace(/<Teleport[\s\S]*?<\/Teleport>/g, '')
      if (ruta.includes('/pages/')) assert.doesNotMatch(pantalla, /<h1[\s>]/, ruta)
    }
  })

  it('ningún botón con texto sale en mayúsculas', () => {
    for (const ruta of documentos) {
      for (const [boton] of plantilla(ruta).matchAll(/<q-btn\b[\s\S]*?>/g)) {
        if (/[\s:]label="/.test(boton)) assert.match(boton, /no-caps/, `${ruta}: ${boton}`)
      }
    }
  })

  it('las píldoras no se achican con size="sm" (10 px)', () => {
    for (const ruta of documentos) {
      assert.doesNotMatch(plantilla(ruta), /<q-chip\b[^>]*size="sm"/, ruta)
    }
  })

  it('el campo de archivos de «Nueva recepción» tiene nombre', () => {
    const campo = plantilla('modulos/documentos/pages/IndexPage.vue').match(/<q-file[\s\S]*?>/)[0]
    assert.match(campo, /aria-label="Archivos/)
  })
})

describe('Resumen del administrador', () => {
  const pagina = plantilla('pages/AdminDashboardPage.vue')

  it('la lista de contadores va antes que la dona', () => {
    assert.match(pagina, /<ResumenEquipo[^>]*:dona="false"/)
    assert.ok(pagina.indexOf('dashboard-page__grid') < pagina.indexOf('<DonaEstados'))
  })

  it('cada contador dice sus casos vencidos sin elegir un filtro', () => {
    assert.match(pagina, /:vencidos="[^"]*vencidosDe\(contador\.id\)"/)
    assert.match(plantilla('components/CounterCountsRow.vue'), /v-if="vencidos > 0"/)
  })
})

describe('Aviso de agendas de recepción', () => {
  it('con más de dos administradores dice cuántos son, sin alargarse', () => {
    const cuatro = ['A', 'B', 'C', 'D'].map((nombre, id) => ({ id, nombre }))
    assert.equal(
      textoAdministradoresAtendidos(cuatro),
      'Administras la agenda de 4 administradores',
    )
  })

  it('con varias agendas hay un solo botón con la lista', () => {
    assert.match(
      plantilla('pages/JuntasPage.vue'),
      /v-if="accionesDeRecepcion\.length > 1"[\s\S]*?label="Elegir agenda"[\s\S]*?v-for="administrador in atendidos"/,
    )
  })
})
