import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { crearCumplimientosService } from '../src/services/cumplimientosService.js'
import {
  textoDeConfirmacionMasiva,
  textoDeResultadoMasivo,
} from '../src/utils/cumplimientosMasivo.js'

/*
 * Rebanada 123: edición masiva en Cumplimientos. Servicio (POST /cumplimientos/masivo), textos de confirmación y
 * resultado, y la interfaz (modo selección, casillas por cliente y barra de acción).
 */

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const pagina = leer('../src/pages/CumplimientosPage.vue')
const barra = leer('../src/components/CumplimientosMasivoBarra.vue')

describe('servicio: aplicarMasivo', () => {
  it('manda POST /cumplimientos/masivo con el cuerpo y devuelve el resultado', async () => {
    const llamadas = []
    const api = {
      post: async (ruta, cuerpo) => {
        llamadas.push({ ruta, cuerpo })
        return { data: { actualizados: 2, omitidos: [] } }
      },
    }
    const cuerpo = {
      periodo: '2026-05',
      obligacion_id: 3,
      estado: 'presentado',
      fecha_cumplimiento: '2026-06-02',
      cliente_ids: [1, 2],
    }
    const resultado = await crearCumplimientosService({ api }).aplicarMasivo(cuerpo)
    assert.equal(llamadas[0].ruta, '/cumplimientos/masivo')
    assert.deepEqual(llamadas[0].cuerpo, cuerpo)
    assert.deepEqual(resultado, { actualizados: 2, omitidos: [] })
  })

  it('rechaza una respuesta sin el resultado', async () => {
    const api = { post: async () => ({ data: {} }) }
    await assert.rejects(crearCumplimientosService({ api }).aplicarMasivo({}))
  })
})

describe('textos de confirmación y resultado', () => {
  it('la confirmación dice qué obligación, qué estado, la fecha y cuántos clientes', () => {
    assert.equal(
      textoDeConfirmacionMasiva({
        obligacion: 'IVA mensual',
        estado: 'presentado',
        fecha: '10-12-2026',
        cantidad: 3,
      }),
      'Vas a marcar «IVA mensual» como Presentado en 3 clientes, con fecha de cumplimiento 10-12-2026. Los clientes que no tengan esa obligación o que no sean de tu cartera se omitirán.',
    )
  })

  it('la confirmación usa el singular con un solo cliente', () => {
    assert.match(
      textoDeConfirmacionMasiva({
        obligacion: 'DIOT',
        estado: 'pagado',
        fecha: '01-12-2026',
        cantidad: 1,
      }),
      /como Pagado en 1 cliente,/,
    )
  })

  it('el resultado sin omisiones solo cuenta lo actualizado', () => {
    assert.equal(
      textoDeResultadoMasivo({ actualizados: 1, omitidos: [] }),
      'Se actualizó 1 cliente.',
    )
    assert.equal(
      textoDeResultadoMasivo({ actualizados: 4, omitidos: [] }),
      'Se actualizaron 4 clientes.',
    )
  })

  it('el resultado con omisiones da el motivo de cada grupo', () => {
    const omitidos = [
      { cliente_id: 1, motivo: 'sin_obligacion' },
      { cliente_id: 2, motivo: 'sin_obligacion' },
      { cliente_id: 3, motivo: 'fuera_de_alcance' },
    ]
    assert.equal(
      textoDeResultadoMasivo({ actualizados: 2, omitidos }),
      'Se actualizaron 2 clientes; se omitieron 3: 2 sin esa obligación asignada y 1 fuera de tu cartera.',
    )
  })

  it('si no se actualizó ninguno lo dice claro', () => {
    assert.equal(
      textoDeResultadoMasivo({
        actualizados: 0,
        omitidos: [{ cliente_id: 1, motivo: 'fuera_de_alcance' }],
      }),
      'No se actualizó ningún cliente; se omitió 1: 1 fuera de tu cartera.',
    )
  })
})

describe('página: modo selección', () => {
  it('el botón «Seleccionar» solo sale con permiso de edición', () => {
    assert.match(pagina, /v-if="puedeEditar && !modoSeleccion"[\s\S]{0,200}label="Seleccionar"/)
  })

  it('cada cliente lleva una casilla con nombre accesible, en la tabla y en las tarjetas', () => {
    const casillas = pagina.match(/Seleccionar a \$\{[^}]+\}/g) ?? []
    assert.ok(casillas.length >= 2, 'la casilla va en la fila y en la tarjeta')
    assert.match(pagina, /v-if="modoSeleccion"/)
  })

  it('usa la barra de acción y recarga y limpia la selección tras aplicar', () => {
    assert.match(pagina, /import CumplimientosMasivoBarra from/)
    assert.match(pagina, /<CumplimientosMasivoBarra/)
    assert.match(pagina, /const alAplicarMasivo = /)
    assert.match(pagina, /seleccion\.value = \[\]/)
    assert.match(pagina, /modoSeleccion\.value = false/)
  })
})

describe('barra de acción', () => {
  it('ofrece «Seleccionar todos los de la página», obligación, estado, fecha y «Aplicar»', () => {
    assert.match(barra, /Seleccionar todos los de la página/)
    assert.match(barra, /for="masivo-obligacion"[^>]*>Obligación/)
    assert.match(barra, /for="masivo-estado"[^>]*>Marcar como/)
    assert.match(barra, /Fecha de cumplimiento/)
    assert.match(barra, /label="Aplicar"/)
    assert.match(barra, /label="Cancelar"/)
  })

  it('solo ofrece Presentado y Pagado', () => {
    assert.match(barra, /value: 'presentado'/)
    assert.match(barra, /value: 'pagado'/)
    assert.doesNotMatch(barra, /value: 'pendiente'|value: 'no_aplica'|value: 'en_proceso'/)
  })

  it('pide confirmación, tiene bandera de reentrada y no pone tooltips en botones con etiqueta', () => {
    assert.match(barra, /\$q\.dialog\(/)
    assert.match(barra, /if \(aplicando\.value\) return/)
    assert.match(barra, /aplicando\.value = true/)
    assert.match(barra, /aplicando\.value = false/)
    assert.doesNotMatch(barra, /q-tooltip/)
  })

  it('valida la fecha (real y no futura) y llama al servicio', () => {
    assert.match(barra, /fechaCobroFutura/)
    assert.match(barra, /aplicarMasivo\(/)
  })

  it('no usa hexadecimales sueltos y se apila en celular', () => {
    assert.doesNotMatch(barra, /#[0-9a-fA-F]{3,6}\b/)
    assert.match(barra, /@media \(max-width: \d+px\)/)
  })
})
