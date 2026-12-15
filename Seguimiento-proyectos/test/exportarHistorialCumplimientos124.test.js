import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { crearCumplimientosService } from '../src/services/cumplimientosService.js'
import {
  fechaHoraLegible,
  lineasDeCambio,
  nombreArchivoCsv,
} from '../src/utils/cumplimientosHistorial.js'

/*
 * Rebanada 124: «Exportar CSV» del tablero de Cumplimientos y «Historial de cambios» de cada celda.
 */

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const pagina = leer('../src/pages/CumplimientosPage.vue')
const dialogo = leer('../src/components/CumplimientoCeldaDialog.vue')
const historial = leer('../src/components/CumplimientoHistorial.vue')

describe('servicio: exportar y historial', () => {
  it('descarga el CSV con los filtros activos como blob', async () => {
    const llamadas = []
    const blob = new Blob(['x'])
    const api = {
      get: async (ruta, opciones) => {
        llamadas.push({ ruta, opciones })
        return { data: blob }
      },
    }
    const servicio = crearCumplimientosService({ api })
    const resultado = await servicio.descargarExportacion({
      periodo: '2026-05',
      q: ' ab ',
      contadorId: 4,
      semaforo: 'vencido',
      orden: 'fecha_limite',
    })
    assert.equal(resultado, blob)
    assert.equal(llamadas[0].ruta, '/cumplimientos/exportar')
    assert.equal(llamadas[0].opciones.responseType, 'blob')
    assert.deepEqual(llamadas[0].opciones.params, {
      periodo: '2026-05',
      q: 'ab',
      contadorId: 4,
      semaforo: 'vencido',
      orden: 'fecha_limite',
    })
  })

  it('sin filtros solo manda el periodo', async () => {
    const llamadas = []
    const api = {
      get: async (ruta, opciones) => {
        llamadas.push(opciones)
        return { data: new Blob(['x']) }
      },
    }
    await crearCumplimientosService({ api }).descargarExportacion({ periodo: '2026-05', q: '' })
    assert.deepEqual(llamadas[0].params, { periodo: '2026-05' })
  })

  it('si el servidor rechaza con un cuerpo blob, muestra el mensaje que trae', async () => {
    const api = {
      get: async () => {
        throw {
          estado: 'solicitud_invalida',
          mensaje: 'genérico',
          datos: new Blob([JSON.stringify({ mensaje: 'Hay demasiados clientes' })]),
        }
      },
    }
    await assert.rejects(
      crearCumplimientosService({ api }).descargarExportacion({ periodo: '2026-05' }),
      (error) => error.mensaje === 'Hay demasiados clientes',
    )
  })

  it('obtenerHistorial pide la celda y devuelve la lista', async () => {
    const llamadas = []
    const api = {
      get: async (ruta, opciones) => {
        llamadas.push({ ruta, params: opciones.params })
        return { data: { historial: [{ id: 1 }] } }
      },
    }
    const lista = await crearCumplimientosService({ api }).obtenerHistorial(7, 3, '2026-05')
    assert.deepEqual(lista, [{ id: 1 }])
    assert.equal(llamadas[0].ruta, '/cumplimientos/historial')
    assert.deepEqual(llamadas[0].params, { cliente_id: 7, obligacion_id: 3, periodo: '2026-05' })
  })

  it('obtenerHistorial rechaza una respuesta sin lista', async () => {
    const api = { get: async () => ({ data: {} }) }
    await assert.rejects(crearCumplimientosService({ api }).obtenerHistorial(7, 3, '2026-05'))
  })
})

describe('utils del historial', () => {
  it('nombre fijo del archivo', () => {
    assert.equal(nombreArchivoCsv('2026-05'), 'cumplimientos-2026-05.csv')
  })

  it('muestra la fecha y la hora locales de forma legible', () => {
    assert.equal(fechaHoraLegible('2026-12-15 14:30:05'), '15-12-2026 14:30')
    assert.equal(fechaHoraLegible('basura'), '')
    assert.equal(fechaHoraLegible(null), '')
  })

  const base = {
    estado_anterior: 'pendiente',
    estado_nuevo: 'pendiente',
    fecha_limite_anterior: null,
    fecha_limite_nueva: null,
    fecha_cumplimiento_anterior: null,
    fecha_cumplimiento_nueva: null,
    cambio_observaciones: false,
  }

  it('el cambio de estado usa las etiquetas visibles', () => {
    assert.deepEqual(lineasDeCambio({ ...base, estado_nuevo: 'presentado' }), [
      'Pendiente → Presentado',
    ])
    assert.deepEqual(
      lineasDeCambio({ ...base, estado_anterior: 'en_proceso', estado_nuevo: 'no_aplica' }),
      ['En proceso → No aplica'],
    )
  })

  it('una celda que no existía se lee como Pendiente', () => {
    assert.deepEqual(lineasDeCambio({ ...base, estado_anterior: null, estado_nuevo: 'pagado' }), [
      'Pendiente → Pagado',
    ])
  })

  it('las fechas y las observaciones se describen sin copiar el texto', () => {
    const lineas = lineasDeCambio({
      ...base,
      estado_anterior: 'presentado',
      estado_nuevo: 'presentado',
      fecha_cumplimiento_anterior: '2026-06-01',
      fecha_cumplimiento_nueva: '2026-06-03',
      fecha_limite_anterior: null,
      fecha_limite_nueva: '2026-06-17',
      cambio_observaciones: true,
    })
    assert.deepEqual(lineas, [
      'Fecha de cumplimiento: 01-06-2026 → 03-06-2026',
      'Fecha límite: sin fecha → 17-06-2026',
      'Observaciones modificadas',
    ])
  })
})

describe('CumplimientosPage: botón «Exportar CSV»', () => {
  it('tiene botón con etiqueta visible, sin tooltip, y bandera de reentrada', () => {
    const inicio = pagina.indexOf('label="Exportar CSV"')
    assert.ok(inicio > 0)
    const boton = pagina.slice(pagina.lastIndexOf('<q-btn', inicio), pagina.indexOf('/>', inicio))
    assert.match(boton, /:loading="exportando"/)
    assert.doesNotMatch(boton, /q-tooltip/)
    assert.match(pagina, /if \(exportando\.value\) return/)
  })

  it('exporta con el periodo y los filtros activos', () => {
    const inicio = pagina.indexOf('descargarExportacion({')
    assert.ok(inicio > 0)
    const llamada = pagina.slice(inicio, pagina.indexOf('})', inicio))
    for (const dato of [
      'periodo.value',
      'busquedaAplicada.value',
      'contadorIdActivo.value',
      'filtroSemaforo.value',
      'orden.value',
    ]) {
      assert.ok(llamada.includes(dato), dato)
    }
  })
})

describe('historial en el diálogo de la celda', () => {
  it('el diálogo incluye CumplimientoHistorial con la celda', () => {
    assert.match(dialogo, /<CumplimientoHistorial/)
    assert.match(dialogo, /:cliente-id="cliente\?\.id"|:cliente-id="cliente\.id"/)
  })

  it('el componente usa q-expansion-item «Historial de cambios», estado vacío y carga al abrir', () => {
    assert.match(historial, /<q-expansion-item/)
    assert.match(historial, /Historial de cambios/)
    assert.match(historial, /Todavía no hay cambios registrados\./)
    assert.match(historial, /obtenerHistorial/)
    assert.doesNotMatch(historial, /q-tooltip/)
    assert.doesNotMatch(historial, /#[0-9a-fA-F]{3,8}\b/)
  })
})
