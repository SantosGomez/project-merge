// Rebanada 147: cumplimientos por persona en «Resumen del despacho» y notificación al cliente.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { crearCumplimientosService } from '../src/services/cumplimientosService.js'
import { agruparPersonas } from '../src/utils/semaforoCumplimiento.js'

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')

describe('servicio', () => {
  const conRespuesta = (data) => {
    const pedidos = []
    const responder = (metodo) => async (url, cuerpo) => {
      pedidos.push([metodo, url, cuerpo])
      return { data }
    }
    const api = { get: responder('get'), post: responder('post') }
    return { pedidos, servicio: crearCumplimientosService({ api }) }
  }

  it('pide las cifras del equipo y el tablero de una persona', async () => {
    const equipo = conRespuesta({ personas: [{ id: 1 }] })
    assert.deepEqual(await equipo.servicio.obtenerResumenPorPersona('2026-11'), {
      personas: [{ id: 1 }],
      sinAsignar: null,
    })
    assert.deepEqual(equipo.pedidos[0], [
      'get',
      '/cumplimientos/equipo',
      { params: { periodo: '2026-11' } },
    ])
    const persona = conRespuesta({ clientes: [], total: 0 })
    await persona.servicio.obtenerTableroDePersona(7, {
      periodo: '2026-11',
      pagina: 2,
      limite: 10,
      semaforo: 'vencido',
    })
    assert.deepEqual(persona.pedidos[0], [
      'get',
      '/cumplimientos/equipo/7',
      { params: { periodo: '2026-11', pagina: 2, limite: 10, semaforo: 'vencido' } },
    ])
  })

  it('la vista previa acepta que no haya nada que avisar', async () => {
    const { servicio } = conRespuesta({ correo: null, correos: [], whatsapps: [], aviso: null })
    assert.deepEqual(await servicio.obtenerNotificacion(3, '2026-11'), {
      correos: [],
      whatsapps: [],
      aviso: null,
    })
  })

  it('la vista previa de un solo cumplimiento manda obligación y motivo; sin ellos, solo el mes', async () => {
    const { pedidos, servicio } = conRespuesta({ correo: null, aviso: null })
    await servicio.obtenerNotificacion(3, '2026-11')
    await servicio.obtenerNotificacion(3, '2026-11', { obligacionId: 5, motivo: 'aprobacion' })
    assert.deepEqual(
      pedidos.map(([, , opciones]) => opciones),
      [
        { params: { periodo: '2026-11' } },
        { params: { periodo: '2026-11', obligacion_id: 5, motivo: 'aprobacion' } },
      ],
    )
  })

  it('solo da por enviado el correo si el servidor lo confirma', async () => {
    const bien = conRespuesta({ enviado: true })
    await bien.servicio.enviarNotificacion(3, { periodo: '2026-11', tipo: 'pendientes' })
    assert.deepEqual(bien.pedidos[0], [
      'post',
      '/cumplimientos/clientes/3/notificacion',
      { periodo: '2026-11', tipo: 'pendientes' },
    ])
    await assert.rejects(conRespuesta({}).servicio.enviarNotificacion(3, {}))
  })
})

describe('agruparPersonas', () => {
  it('pone primero a los auxiliares y omite los grupos vacíos', () => {
    const personas = [
      { id: 1, rol: 'contador' },
      { id: 2, rol: 'auxiliar' },
    ]
    assert.deepEqual(
      agruparPersonas(personas).map((g) => [g.nombre, g.personas.map((p) => p.id)]),
      [
        ['Auxiliares', [2]],
        ['Contadores', [1]],
      ],
    )
    assert.deepEqual(agruparPersonas([]), [])
  })

  it('los clientes sin asignar son una fila aparte, solo si hay, y suben si tienen vencidos (154)', () => {
    const alDia = [{ id: 1, rol: 'contador', vencidos: 0, porVencer: 0 }]
    const nombres = (sinAsignar) => agruparPersonas(alDia, sinAsignar).map((g) => g.nombre)
    assert.deepEqual(nombres(null), ['Contadores'])
    assert.deepEqual(nombres({ clientes: 0, vencidos: 0 }), ['Contadores'])
    assert.deepEqual(nombres({ clientes: 2, vencidos: 0 }), ['Contadores', 'Sin asignar'])
    assert.deepEqual(nombres({ clientes: 2, vencidos: 1 }), ['Sin asignar', 'Contadores'])
    assert.deepEqual(agruparPersonas([], { clientes: 2, vencidos: 1 })[0].personas, [
      { id: 'sin-asignar', nombre: 'Clientes sin contador ni auxiliar', clientes: 2, vencidos: 1 },
    ])
  })
})

describe('pantallas', () => {
  it('la pestaña del resumen es del administrador y de quien tiene «Resumen del despacho»', () => {
    const pagina = leer('../src/pages/AdminDashboardPage.vue')
    assert.match(
      pagina,
      /veCumplimientosDelEquipo = computed\(\(\) => veCumplimientos\.value \|\| veDespacho\.value\)/,
    )
    assert.match(pagina, /v-if="veCumplimientosDelEquipo"\s+name="cumplimientos"/)
  })

  it('el cumplimiento se notifica desde su diálogo, con dos motivos y fuera del formulario', () => {
    const celda = leer('../src/components/CumplimientoCeldaDialog.vue')
    assert.match(celda, /v-if="puedeNotificarCelda"[\s\S]*label="Notificar"[\s\S]*<q-menu/)
    assert.match(celda, /\['pendiente', 'en_proceso'\]\.includes\(props\.celda\?\.estado\)/)
    assert.match(celda, /Falta información del cliente/)
    assert.match(celda, /Falta la aprobación del cliente/)
    assert.match(celda, /El correo usa la fecha límite guardada/)
    assert.ok(celda.indexOf('<NotificarClienteDialog') > celda.indexOf('</q-form>'))
    const aviso = leer('../src/components/NotificarClienteDialog.vue')
    assert.match(aviso, /Incluir la obligación y su fecha límite al final/)
    // Tras un 409 sin aviso el interruptor desaparece: si se siguiera pidiendo la lista, nunca se podría enviar.
    assert.match(aviso, /incluir_obligaciones: form\.incluirObligaciones && aviso\.value !== null/)
  })

  it('en el resumen no se captura: los chips no son editables', () => {
    const equipo = leer('../src/components/CumplimientosEquipo.vue')
    assert.doesNotMatch(equipo, /:editable|guardarCelda/)
    assert.match(equipo, /v-if="puedeNotificar"/)
  })
})
