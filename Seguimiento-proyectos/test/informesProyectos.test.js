// Rebanada 130: informe de horas por proyecto (gerencia): servicio, CSV, pestaña «Horas» y patrón del componente.
// Sin navegador y sin red.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { crearInformeService } from '../src/services/informeService.js'
import {
  BOM,
  COLUMNAS_CSV_PROYECTOS,
  armarCsvProyectos,
  nombreArchivoCsvProyectos,
} from '../src/utils/informes.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8')
const plantillaDe = (fuente) => fuente.split('<script')[0]

const bloque = (cambios = {}) => ({
  id: 1,
  fecha: '2026-11-02',
  proyecto_id: 3,
  proyecto: 'Cierre anual',
  usuario_id: 7,
  persona: 'Ana Pérez',
  inicio: '2026-11-02 09:00:00',
  fin: '2026-11-02 10:30:00',
  minutos: 90,
  manual: false,
  ...cambios,
})

const lineas = (csv) => csv.replace(BOM, '').split('\r\n')

describe('130: CSV del detalle por proyecto', () => {
  it('empieza con el BOM y el encabezado de ocho columnas, separado por comas', () => {
    const csv = armarCsvProyectos([])
    assert.equal(csv.charCodeAt(0), 0xfeff)
    assert.deepEqual(COLUMNAS_CSV_PROYECTOS, [
      'Fecha',
      'Proyecto',
      'Persona',
      'Inicio',
      'Fin',
      'Minutos',
      'Horas',
      'A mano',
    ])
    assert.equal(lineas(csv)[0], 'Fecha,Proyecto,Persona,Inicio,Fin,Minutos,Horas,A mano')
  })

  it('escribe una fila por bloque con horas decimales y «Sí» o «No» en «A mano»', () => {
    const csv = armarCsvProyectos([bloque(), bloque({ id: 2, minutos: 30, manual: true })])
    assert.deepEqual(lineas(csv).slice(1), [
      '2026-11-02,Cierre anual,Ana Pérez,09:00,10:30,90,1.50,No',
      '2026-11-02,Cierre anual,Ana Pérez,09:00,10:30,30,0.50,Sí',
    ])
  })

  it('entrecomilla comas y comillas y neutraliza fórmulas en proyecto y persona', () => {
    const csv = armarCsvProyectos([
      bloque({ proyecto: 'Auditoría, "fase 2"', persona: '=SUMA(A1)' }),
      bloque({ proyecto: '+cmd', persona: '@x' }),
      bloque({ proyecto: '-1', persona: '\tTab' }),
    ])
    const [, a, b, c] = lineas(csv)
    assert.equal(a, '2026-11-02,"Auditoría, ""fase 2""",\'=SUMA(A1),09:00,10:30,90,1.50,No')
    assert.equal(b, "2026-11-02,'+cmd,'@x,09:00,10:30,90,1.50,No")
    assert.equal(c, "2026-11-02,'-1,'\tTab,09:00,10:30,90,1.50,No")
  })

  it('un bloque que termina otro día muestra la fecha en el fin', () => {
    const csv = armarCsvProyectos([bloque({ fin: '2026-11-03 00:15:00', minutos: 915 })])
    assert.match(lineas(csv)[1], /,09:00,03-11-2026 00:15,915,15\.25,No$/)
  })

  it('el archivo se llama proyectos_AAAA-MM-DD_a_AAAA-MM-DD.csv', () => {
    assert.equal(
      nombreArchivoCsvProyectos('2026-11-01', '2026-11-30'),
      'proyectos_2026-11-01_a_2026-11-30.csv',
    )
  })
})

describe('130: servicio de informes por proyecto', () => {
  const respuestaValida = {
    resumen: {
      minutos_total: 0,
      proyectos_con_horas: 0,
      personas_con_horas: 0,
      dias_con_tiempo: 0,
    },
    por_proyecto: [],
    por_persona: [],
    por_mes: [],
    bloques: [],
  }
  const crearApiFalsa = (responder) => {
    const llamadas = []
    return {
      llamadas,
      get: async (url, opciones) => {
        llamadas.push({ url, opciones })
        return responder(url, opciones)
      },
    }
  }

  it('pide GET /informes/proyectos con el periodo y solo los filtros elegidos', async () => {
    const api = crearApiFalsa(async () => ({ data: respuestaValida }))
    const servicio = crearInformeService({ api })
    const informe = await servicio.obtenerProyectos({ desde: '2026-11-01', hasta: '2026-11-30' })
    assert.deepEqual(informe, respuestaValida)
    assert.equal(api.llamadas[0].url, '/informes/proyectos')
    assert.deepEqual(api.llamadas[0].opciones.params, { desde: '2026-11-01', hasta: '2026-11-30' })

    await servicio.obtenerProyectos({
      desde: '2026-11-01',
      hasta: '2026-11-30',
      proyecto_id: 4,
      usuario_id: null,
    })
    assert.deepEqual(api.llamadas[1].opciones.params, {
      desde: '2026-11-01',
      hasta: '2026-11-30',
      proyecto_id: 4,
    })
    await servicio.obtenerProyectos({
      desde: '2026-11-01',
      hasta: '2026-11-30',
      usuario_id: 9,
    })
    assert.deepEqual(api.llamadas[2].opciones.params, {
      desde: '2026-11-01',
      hasta: '2026-11-30',
      usuario_id: 9,
    })
  })

  it('rechaza una respuesta sin la forma esperada con el error de tres partes', async () => {
    const servicio = crearInformeService({
      api: crearApiFalsa(async () => ({ data: { resumen: {}, bloques: [] } })),
    })
    await assert.rejects(
      () => servicio.obtenerProyectos({ desde: '2026-11-01', hasta: '2026-11-30' }),
      (error) =>
        error.estado === 'respuesta_inesperada' && /horas por proyecto/.test(error.mensaje),
    )
  })
})

describe('130: pestaña «Horas» de Proyectos especiales', () => {
  const pagina = leer('../src/pages/ProyectosPage.vue')

  it('la vista tiene las pestañas «Proyectos» y «Horas» y la dirección ?tab=horas', () => {
    assert.match(pagina, /<q-tabs/)
    assert.match(pagina, /name="proyectos"[^>]*label="Proyectos"/)
    assert.match(pagina, /name="horas"[^>]*label="Horas"/)
    assert.match(pagina, /route\.query\.tab/)
    assert.match(pagina, /<InformeHorasProyectos/)
    assert.match(
      pagina,
      /import InformeHorasProyectos from '\.\.\/components\/InformeHorasProyectos\.vue'/,
    )
  })

  it('la lista de la 128 sigue en su pestaña con «Nuevo proyecto» solo para quien edita', () => {
    assert.match(pagina, /v-if="puedeEditar"[\s\S]{0,200}label="Nuevo proyecto"/)
    assert.match(pagina, /nivelEn\(session, 'seguimiento', 'proyectos'\) === 'edicion'/)
  })
})

describe('130: patrón del informe', () => {
  const rutaComponente = '../src/components/InformeHorasProyectos.vue'

  it('existe el componente', () => {
    assert.ok(existsSync(ruta(rutaComponente)))
  })

  const fuente = existsSync(ruta(rutaComponente)) ? leer(rutaComponente) : ''
  const plantilla = plantillaDe(fuente)

  it('pide el informe al servicio, con filtros de periodo, proyecto y persona y «Este mes»', () => {
    assert.match(fuente, /obtenerProyectos/)
    assert.match(plantilla, /label="Este mes"/)
    for (const id of [
      'informe-proyectos-desde',
      'informe-proyectos-hasta',
      'informe-proyectos-proyecto',
      'informe-proyectos-persona',
    ]) {
      assert.match(plantilla, new RegExp(`for="${id}"`))
      assert.match(plantilla, new RegExp(`<label for="${id}"`))
    }
  })

  it('muestra resumen, horas por proyecto con barras, por persona, por mes y el detalle', () => {
    assert.match(fuente, /etiqueta: 'Horas totales'/)
    assert.match(fuente, /etiqueta: 'Proyectos con horas'/)
    assert.match(fuente, /etiqueta: 'Personas con horas'/)
    assert.match(plantilla, /Horas por proyecto/)
    assert.match(fuente, /titulo: 'Horas por persona'/)
    assert.match(fuente, /titulo: 'Horas por mes'/)
    assert.match(plantilla, /Detalle de bloques/)
    assert.match(plantilla, /<q-linear-progress/)
    assert.match(plantilla, /<q-table/)
    assert.match(plantilla, /:grid="\$q\.screen\.lt\.md"/)
  })

  it('al elegir un proyecto se ve su desglose por persona', () => {
    assert.match(plantilla, /aria-expanded/)
    assert.match(plantilla, /por_persona/)
  })

  it('tiene botón de CSV, estados de carga, vacío y error con «Reintentar»', () => {
    assert.match(plantilla, /label="Descargar CSV"/)
    assert.match(plantilla, /No hay horas registradas en proyectos en este periodo\./)
    assert.match(plantilla, /<ErrorState/)
    assert.match(plantilla, /<ScreenLoader/)
    assert.match(fuente, /armarCsvProyectos/)
    assert.match(fuente, /nombreArchivoCsvProyectos/)
  })

  it('sin tarifas, costos ni importes y sin colores sueltos', () => {
    assert.doesNotMatch(plantilla, /tarifa|importe|costo/i)
    const estilos = fuente.split('<style')[1] ?? ''
    assert.doesNotMatch(estilos, /#[0-9a-fA-F]{3,8}\b/)
  })
})
