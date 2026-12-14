// «Honorarios» (rebanada 66e): marcar cobrado, filtros y borrado.
// Sin navegador y sin red: funciones puras, servicio con api falsa y pruebas de texto sobre la página y el diálogo.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { crearHonorarioService } from '../src/services/honorarioService.js'
import {
  admiteMarcarCobrado,
  fechaDeHoy,
  filtrarFilas,
  hayFiltrosActivos,
  opcionesDeEncargado,
  totalesDeFilas,
} from '../src/utils/honorarios.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')

const sesion = (nivel, id = '5') => ({
  rol: 'administrador',
  id,
  permisos: { seguimiento: { honorarios: nivel } },
})

const fila = (extra) => ({
  id: 1,
  encargado_id: 5,
  encargado_nombre: 'Ana Pérez',
  honorarios_total: '100.10',
  participacion_encargado: '40.05',
  participacion_equipo: '30.00',
  participacion_alex: '30.05',
  participacion_otros: '0.10',
  minutos_trabajo: 90,
  fecha_cobro_1: null,
  fecha_cobro_2: null,
  ...extra,
})

describe('fechaDeHoy', () => {
  it('da la fecha local en DD-MM-AAAA', () => {
    assert.equal(fechaDeHoy(new Date(2026, 0, 5, 23, 59)), '05-01-2026')
    assert.equal(fechaDeHoy(new Date(2026, 11, 31)), '31-12-2026')
  })
})

describe('admiteMarcarCobrado', () => {
  it('solo con edicion y en filas por cobrar', () => {
    assert.equal(admiteMarcarCobrado(sesion('edicion'), fila()), true)
    assert.equal(
      admiteMarcarCobrado(
        sesion('edicion'),
        fila({ fecha_cobro_1: '2026-12-01', fecha_cobro_2: '2026-12-05' }),
      ),
      false,
    )
    assert.equal(
      admiteMarcarCobrado(sesion('edicion'), fila({ fecha_cobro_1: '2026-12-01' })),
      true,
    )
    assert.equal(admiteMarcarCobrado(sesion('lectura'), fila()), false)
    assert.equal(admiteMarcarCobrado(sesion('sin_acceso'), fila()), false)
  })
})

describe('filtrarFilas', () => {
  const filas = [
    fila({ id: 1, encargado_id: 5 }),
    fila({ id: 2, encargado_id: 6, fecha_cobro_1: '2026-12-02', fecha_cobro_2: '2026-12-03' }),
    fila({ id: 3, encargado_id: 6 }),
    fila({ id: 4, encargado_id: 5, fecha_cobro_1: '2026-12-02' }),
  ]

  it('sin filtros devuelve todo', () => {
    assert.deepEqual(
      filtrarFilas(filas, { encargado: 'todos', cobro: 'todos' }).map((f) => f.id),
      [1, 2, 3, 4],
    )
  })

  it('filtra por encargado y por cobro, juntos o por separado', () => {
    const ids = (filtros) => filtrarFilas(filas, filtros).map((f) => f.id)
    assert.deepEqual(ids({ encargado: 6, cobro: 'todos' }), [2, 3])
    assert.deepEqual(ids({ encargado: 'todos', cobro: 'por_cobrar' }), [1, 3, 4])
    assert.deepEqual(ids({ encargado: 'todos', cobro: 'cobrados' }), [2])
    assert.deepEqual(ids({ encargado: 6, cobro: 'por_cobrar' }), [3])
    assert.deepEqual(ids({ encargado: 99, cobro: 'todos' }), [])
  })
})

describe('hayFiltrosActivos', () => {
  it('detecta cualquier filtro distinto de «todos»', () => {
    assert.equal(hayFiltrosActivos({ encargado: 'todos', cobro: 'todos' }), false)
    assert.equal(hayFiltrosActivos({ encargado: 5, cobro: 'todos' }), true)
    assert.equal(hayFiltrosActivos({ encargado: 'todos', cobro: 'cobrados' }), true)
  })
})

describe('opcionesDeEncargado', () => {
  it('Todos, Tú para la sesión y cada encargado una sola vez', () => {
    const filas = [
      fila({ encargado_id: 6, encargado_nombre: 'Luis Gómez' }),
      fila({ encargado_id: 5 }),
      fila({ encargado_id: 6, encargado_nombre: 'Luis Gómez' }),
    ]
    assert.deepEqual(opcionesDeEncargado(filas, '5'), [
      { value: 'todos', label: 'Todos' },
      { value: 5, label: 'Tú' },
      { value: 6, label: 'Luis Gómez' },
    ])
  })

  it('sin filas solo ofrece Todos', () => {
    assert.deepEqual(opcionesDeEncargado([], '5'), [{ value: 'todos', label: 'Todos' }])
  })
})

describe('totalesDeFilas', () => {
  it('suma en centavos enteros, sin errores de flotante', () => {
    const filas = [
      fila({ honorarios_total: '0.10', minutos_trabajo: 30 }),
      fila({ honorarios_total: '0.20', minutos_trabajo: null }),
    ]
    const totales = totalesDeFilas(filas)
    assert.equal(totales.honorarios_total, '0.30')
    assert.equal(totales.participacion_encargado, '80.10')
    assert.equal(totales.participacion_otros, '0.20')
    assert.equal(totales.minutos_trabajo, 30)
  })

  it('sin filas todo es cero', () => {
    assert.deepEqual(totalesDeFilas([]), {
      honorarios_total: '0.00',
      participacion_encargado: '0.00',
      participacion_equipo: '0.00',
      participacion_alex: '0.00',
      participacion_otros: '0.00',
      minutos_trabajo: 0,
    })
  })
})

describe('honorarioService.borrar', () => {
  it('manda DELETE /honorarios/:id y devuelve el mensaje', async () => {
    let ruta = null
    const api = {
      delete: async (r) => {
        ruta = r
        return { data: { mensaje: 'Fila de honorarios borrada' } }
      },
    }
    const servicio = crearHonorarioService({ api })
    assert.equal(await servicio.borrar(7), 'Fila de honorarios borrada')
    assert.equal(ruta, '/honorarios/7')
  })

  it('lanza error si la respuesta no trae mensaje', async () => {
    const api = { delete: async () => ({ data: {} }) }
    await assert.rejects(crearHonorarioService({ api }).borrar(7))
  })
})

describe('página y diálogo de cobro: texto', () => {
  const pagina = leer('../src/pages/HonorariosPage.vue')
  // Desde la 66f la tabla y las tarjetas de cada mes viven en HonorariosMes.vue.
  const mes = leer('../src/components/HonorariosMes.vue')
  const cobro = leer('../src/components/HonorarioCobroDialog.vue')

  it('el diálogo de cobro envía fecha_cobro_1 y fecha_cobro_2 y usa el patrón de diálogos', () => {
    assert.match(cobro, /fechaADominioBackend/)
    assert.match(cobro, /fecha_cobro_1/)
    assert.match(cobro, /fecha_cobro_2/)
    assert.match(cobro, /editar\(/)
    assert.match(cobro, /dialogo-entra/)
    assert.match(cobro, /dialogo-sale/)
    assert.match(cobro, /<q-date/)
    assert.match(cobro, /mask="DD-MM-YYYY"/)
    assert.match(cobro, /<ErrorState/)
    assert.match(cobro, /fechaDeHoy/)
    assert.match(cobro, /if \(guardando\.value\) return/)
    assert.doesNotMatch(cobro, /new Date\(['"`]/)
  })

  it('la página ofrece Registrar cobro, Borrar y los dos filtros', () => {
    assert.match(mes, /Registrar cobro/)
    assert.match(mes, /Borrar/)
    assert.match(pagina, /Borrar/)
    assert.match(pagina, /No se puede deshacer/i)
    assert.match(pagina, /Fila borrada\./)
    assert.match(pagina, /Cobro guardado\./)
    assert.match(pagina, /Quitar filtros/)
    assert.match(pagina, /Totales de \${mes\.nombreCompleto} con los filtros/)
    // El texto del mes sin filas visibles vive en `detalleDeMes` (utils).
    assert.match(leer('../src/utils/honorarios.js'), /coincide con los filtros/)
    // Tabla: las tres acciones a la vista como botones de solo icono, sin menú intermedio.
    const celdaAcciones = mes.match(/#body-cell-acciones[\s\S]*?<\/template>/)?.[0] ?? ''
    assert.doesNotMatch(mes, /more_vert/)
    assert.doesNotMatch(pagina, /more_vert/)
    assert.doesNotMatch(celdaAcciones, /<q-menu/)
    assert.match(celdaAcciones, /icon="check_circle"[\s\S]*@click="emit\('cobrar', props\.row\)"/)
    assert.match(celdaAcciones, /icon="delete"[\s\S]*@click="emit\('borrar', props\.row\)"/)
    assert.doesNotMatch(celdaAcciones, /\slabel=/)
    assert.match(pagina, /for="honorarios-filtro-encargado"/)
    assert.match(pagina, /for="honorarios-filtro-cobro"/)
    assert.match(pagina, /emit-value/)
    assert.match(pagina, /map-options/)
    assert.match(pagina, /dialogo-entra/)
    assert.match(pagina, /color="dg-error"/)
    assert.match(mes, /no-data-label=/)
    assert.match(mes, /no-results-label=/)
  })

  it('el borrado tiene bandera de reentrada y el menú de estilos no es scoped', () => {
    assert.match(pagina, /if \(borrando\.value\) return/)
    assert.match(pagina, /popup-content-class="menu-seleccion-custom"/)
  })
})
