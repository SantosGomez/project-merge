// Rebanada 104b: tablero mensual y captura de cumplimientos. Cubre el servicio con api inyectada, la sección en el
// menú (lateral y dock), la ruta con su sección y la forma de la página y del diálogo de captura.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { crearCumplimientosService } from '../src/services/cumplimientosService.js'
import { SECCIONES_SEGUIMIENTO, opcionesSeguimiento } from '../src/utils/modulos.js'
import { nivelPorOmision } from '../src/utils/permisosCatalogo.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')
const plantillaDe = (fuente) => fuente.split('<script')[0]

const crearApiFalsa = (responder) => {
  const llamadas = []
  const registrar = (metodo) => async (url, segundo) => {
    llamadas.push({ metodo, url, segundo })
    return responder(metodo, url, segundo)
  }
  return { llamadas, get: registrar('get'), put: registrar('put') }
}

describe('cumplimientosService: tablero y captura', () => {
  it('obtenerTablero pide GET /cumplimientos con periodo, búsqueda y paginación', async () => {
    const respuesta = { periodo: '2026-05', total: 0, pagina: 1, limite: 25, clientes: [] }
    const api = crearApiFalsa(() => ({ data: respuesta }))
    const resultado = await crearCumplimientosService({ api }).obtenerTablero({
      periodo: '2026-05',
      q: 'abc',
      pagina: 2,
      limite: 25,
    })
    assert.deepEqual(resultado, respuesta)
    assert.deepEqual(api.llamadas, [
      {
        metodo: 'get',
        url: '/cumplimientos',
        segundo: { params: { periodo: '2026-05', q: 'abc', pagina: 2, limite: 25 } },
      },
    ])
  })

  it('obtenerTablero no manda la búsqueda vacía', async () => {
    const api = crearApiFalsa(() => ({ data: { clientes: [] } }))
    await crearCumplimientosService({ api }).obtenerTablero({ periodo: '2026-05', q: '  ' })
    assert.equal('q' in api.llamadas[0].segundo.params, false)
  })

  it('guardarCelda envía PUT a la ruta de la celda y devuelve el cumplimiento guardado', async () => {
    const celda = { obligacion_id: 3, periodo: '2026-05', estado: 'pagado' }
    const api = crearApiFalsa(() => ({ data: { cumplimiento: celda } }))
    const datos = {
      estado: 'pagado',
      fecha_limite: null,
      fecha_cumplimiento: null,
      observaciones: null,
    }
    const resultado = await crearCumplimientosService({ api }).guardarCelda(7, 3, '2026-05', datos)
    assert.deepEqual(resultado, celda)
    assert.deepEqual(api.llamadas, [
      {
        metodo: 'put',
        url: '/cumplimientos/clientes/7/obligaciones/3/2026-05',
        segundo: datos,
      },
    ])
  })

  it('una respuesta sin la forma esperada es un error de respuesta inesperada', async () => {
    const api = crearApiFalsa(() => ({ data: {} }))
    const servicio = crearCumplimientosService({ api })
    await assert.rejects(
      servicio.obtenerTablero({ periodo: '2026-05' }),
      (e) => e.estado === 'respuesta_inesperada',
    )
    await assert.rejects(
      servicio.guardarCelda(1, 1, '2026-05', {}),
      (e) => e.estado === 'respuesta_inesperada',
    )
  })
})

describe('menú y ruta de «Cumplimientos»', () => {
  it('es una sección de Seguimiento justo después de «Auditorías»', () => {
    const nombres = SECCIONES_SEGUIMIENTO.map((s) => s.seccion)
    assert.equal(nombres.indexOf('cumplimientos'), nombres.indexOf('auditorias') + 1)
    const seccion = SECCIONES_SEGUIMIENTO.find((s) => s.seccion === 'cumplimientos')
    assert.equal(seccion.ruta, 'cumplimientos')
    assert.equal(seccion.path, '/cumplimientos')
    assert.equal(seccion.nombre, 'Cumplimientos')
    assert.equal(seccion.descripcion, 'Obligaciones fiscales por mes')
    assert.equal(seccion.ariaLabel, 'Ir a Cumplimientos')
    assert.ok(seccion.icono)
  })

  it('administrador y contador la ven; un auxiliar solo con la excepción', () => {
    const sesion = (rol, excepciones = {}) => ({
      rol,
      permisos: {
        seguimiento: Object.fromEntries(
          ['cumplimientos', 'mi_resumen', 'mi_trabajo'].map((s) => [
            s,
            excepciones[s] ?? nivelPorOmision('seguimiento', rol, s),
          ]),
        ),
      },
    })
    const rutas = (s) => opcionesSeguimiento(s).map((o) => o.ruta)
    assert.ok(rutas(sesion('administrador')).includes('cumplimientos'))
    assert.ok(rutas(sesion('contador')).includes('cumplimientos'))
    assert.ok(!rutas(sesion('auxiliar')).includes('cumplimientos'))
    assert.ok(rutas(sesion('auxiliar', { cumplimientos: 'lectura' })).includes('cumplimientos'))
  })

  it('la ruta /cumplimientos declara su sección y quién entra', () => {
    const router = leer('../src/router/index.js')
    const inicio = router.indexOf("name: 'cumplimientos'")
    assert.ok(inicio > 0)
    const bloque = router.slice(inicio, inicio + 600)
    assert.match(bloque, /path: 'cumplimientos'|component: CumplimientosPage/)
    assert.match(bloque, /modulo: MODULOS\.seguimiento,\s*seccion: 'cumplimientos'/)
    assert.match(bloque, /titulo: 'Cumplimientos'/)
    assert.match(router, /import CumplimientosPage from '..\/pages\/CumplimientosPage\.vue'/)
  })

  it('la opción está en el menú lateral y en el dock, con la misma etiqueta', () => {
    const layout = leer('../src/layouts/MaquetaLayout.vue')
    const plantilla = plantillaDe(layout)
    // Menú lateral: administrador y contador (dos bloques), cada uno con su condición de sección.
    assert.equal((plantilla.match(/:to="\{ name: 'cumplimientos' \}"/g) ?? []).length, 2)
    assert.equal((plantilla.match(/aria-label="Ir a Cumplimientos"/g) ?? []).length, 2)
    assert.match(plantilla, /Obligaciones fiscales por mes/)
    // Dock (opcionesDock): una opción compartida por administrador y contador.
    const dock = layout.slice(layout.indexOf('const opcionesDock'))
    assert.match(dock, /'cumplimientos',\s*'Cumplimientos',\s*'Obligaciones fiscales por mes'/)
    assert.match(dock, /lista\.push\(\s*opcion\(\s*'admin-dashboard'[\s\S]*?cumplimientos/)
    assert.match(dock, /if \(session\.esContador\) lista\.push\(auditorias, cumplimientos\)/)
  })
})

describe('CumplimientosPage.vue', () => {
  const archivo = '../src/pages/CumplimientosPage.vue'

  it('existe y usa componentes Quasar: tabla, tarjetas en celular, selector de mes y búsqueda', () => {
    assert.ok(existsSync(ruta(archivo)))
    const fuente = leer(archivo)
    const plantilla = plantillaDe(fuente)
    assert.match(plantilla, /<q-table/)
    assert.match(plantilla, /<q-card/)
    assert.match(plantilla, /aria-label="Mes anterior"/)
    assert.match(plantilla, /aria-label="Mes siguiente"/)
    assert.match(plantilla, /<q-input/)
    assert.match(plantilla, /<q-pagination/)
    assert.match(plantilla, /<q-skeleton/)
    assert.match(plantilla, /no-data-label=/)
    assert.match(plantilla, /no-results-label=/)
    assert.match(fuente, /No hay clientes en tu cartera/)
  })

  it('solo con nivel «edicion» se abren la captura y las obligaciones del cliente', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /nivelEn\(session, 'seguimiento', 'cumplimientos'\) === 'edicion'/)
    assert.match(fuente, /ObligacionesClienteDialog/)
    assert.match(fuente, /CumplimientoCeldaDialog/)
    assert.match(plantillaDe(fuente), /v-if="puedeEditar"[\s\S]*?label="Obligaciones"/)
  })

  it('recarga en silencio al volver a la pestaña y distingue el fallo al releer', () => {
    const fuente = leer(archivo)
    assert.match(fuente, /visibilitychange/)
    assert.match(fuente, /removeEventListener\('visibilitychange'/)
    assert.match(fuente, /Tu cambio sí quedó guardado/)
    assert.match(fuente, /enSilencio/)
  })

  it('el semáforo viene de la utilidad y la página no usa hexadecimales sueltos', () => {
    const fuente = leer(archivo)
    const chip = leer('../src/components/CumplimientoChip.vue')
    assert.match(fuente, /CumplimientoChip/)
    assert.match(chip, /semaforoDeCumplimiento/)
    assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(chip, /#[0-9a-fA-F]{3,8}\b/)
  })
})

describe('CumplimientoCeldaDialog.vue', () => {
  const archivo = '../src/components/CumplimientoCeldaDialog.vue'

  it('sigue las convenciones de los formularios en diálogo', () => {
    assert.ok(existsSync(ruta(archivo)))
    const fuente = leer(archivo)
    const plantilla = plantillaDe(fuente)
    assert.match(fuente, /hayDatosSinGuardar/)
    assert.match(plantilla, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(plantilla, /@shake="pedirDescartar"/)
    assert.match(fuente, /¿Descartar los cambios\?/)
    assert.match(fuente, /erroresCampo/)
    assert.match(fuente, /enfocarPrimerError/)
    assert.match(plantilla, /transition-show="dialogo-entra"/)
    assert.match(plantilla, /for="cumplimiento-estado"/)
    assert.match(plantilla, /aria-hidden="true"/)
    assert.match(plantilla, /label="Cancelar"/)
    assert.match(plantilla, /label="Guardar"/)
    assert.match(fuente, /if \(guardando\.value\) return/)
    assert.match(fuente, /emit\('guardado'/)
  })

  it('la fecha de cumplimiento solo se ve con presentado o pagado', () => {
    const plantilla = plantillaDe(leer(archivo))
    assert.match(plantilla, /v-if="pideFechaCumplimiento"/)
    assert.match(leer(archivo), /estaCumplido\(form\.estado\)/)
  })

  it('no usa hexadecimales sueltos', () => {
    assert.doesNotMatch(leer(archivo), /#[0-9a-fA-F]{3,8}\b/)
  })
})
