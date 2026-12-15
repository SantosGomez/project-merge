// Rebanada 115: diálogo de solo lectura con el detalle de un honorario.
// Sin navegador: pruebas de la función pura nueva y de texto sobre el componente, la tabla, las tarjetas y la página.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import * as utils from '../src/utils/honorarios.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')

const RUTA_DIALOGO = '../src/components/HonorarioDetalleDialog.vue'
const dialogo = () => (existsSync(ruta(RUTA_DIALOGO)) ? leer(RUTA_DIALOGO) : '')

const fila = (extra) => ({
  id: 1,
  honorarios_total: '1000.00',
  pct_encargado: '40.00',
  pct_equipo: '30.00',
  pct_alex: '20.00',
  pct_otros: '0.00',
  ...extra,
})

describe('sinAsignarDeFila', () => {
  it('da el porcentaje y los pesos que quedan sin repartir, con la regla del formulario', () => {
    assert.deepEqual(utils.sinAsignarDeFila(fila()), { porcentaje: '10 %', monto: '100.00' })
    assert.deepEqual(
      utils.sinAsignarDeFila(
        fila({ honorarios_total: '100.00', pct_encargado: '33.33', pct_equipo: '33.33' }),
      ),
      { porcentaje: '13.34 %', monto: '13.34' },
    )
  })

  it('devuelve null con el reparto completo', () => {
    assert.equal(utils.sinAsignarDeFila(fila({ pct_otros: '10.00' })), null)
  })
})

describe('HonorarioDetalleDialog: existencia y accesibilidad', () => {
  it('existe y usa el patrón de diálogos con título enlazado', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '', 'falta HonorarioDetalleDialog.vue')
    assert.match(fuente, /<q-dialog/)
    assert.match(fuente, /dialogo-entra/)
    assert.match(fuente, /dialogo-sale/)
    assert.match(fuente, /:transition-duration="220"/)
    assert.match(fuente, /aria-labelledby="honorario-detalle-titulo"/)
    assert.match(fuente, /<h2 id="honorario-detalle-titulo"/)
  })

  it('tiene el botón «Cerrar» visible con foco inicial y la X solo con aria-label', () => {
    const fuente = dialogo()
    assert.match(fuente, /label="Cerrar"/)
    assert.match(fuente, /autofocus/)
    const equis = fuente.match(/<q-btn[^>]*icon="close"[\s\S]*?>/)?.[0] ?? ''
    assert.match(equis, /aria-label="Cerrar el detalle del honorario"/)
    assert.doesNotMatch(fuente, /icon="close"[\s\S]{0,300}<q-tooltip/)
  })

  it('es de solo lectura: ningún campo editable ni colores sueltos', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    assert.doesNotMatch(fuente, /<q-input|<input|<textarea|<q-select|<q-toggle|<q-checkbox|<q-form/)
    assert.doesNotMatch(fuente, /v-model="[^"]*(form|campo)/)
    assert.doesNotMatch(fuente.replace(/<template>[\s\S]*<\/template>/, ''), /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(fuente, /new Date\(['"`]/)
  })

  it('es responsivo: ancho acotado a la ventana y cuerpo con scroll', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    assert.match(fuente, /width: min\((7|8)\d\dpx, calc\(100vw - 32px\)\)/)
    assert.match(fuente, /overflow-y: auto/)
    assert.match(fuente, /max-height: 8\dvh/)
  })
})

describe('HonorarioDetalleDialog: contenido', () => {
  it('encabezado con cliente y concepto completos, chips de cobro y de factura', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    assert.match(fuente, /clienteDeFila\(honorario\)/)
    assert.match(fuente, /honorario\.concepto/)
    assert.match(fuente, /chipDeCobro\(honorario\)/)
    assert.match(fuente, /etiquetaFactura\(honorario\.factura\)/)
    // Sin recortes: ni elipsis ni tooltip recortado dentro del diálogo.
    assert.doesNotMatch(fuente, /text-overflow: ellipsis|tooltip-recortado|<q-tooltip/)
  })

  it('tiene las cinco secciones con su título', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    for (const titulo of ['Datos', 'Honorario', 'Tiempo de trabajo', 'Cobros', 'Comentarios']) {
      assert.match(
        fuente,
        new RegExp(`<h3 class="honorario-detalle__seccion-titulo">${titulo}</h3>`),
        titulo,
      )
    }
    assert.ok(fuente.match(/<q-separator/g).length >= 4)
  })

  it('«Datos»: periodo, encargado, fecha de inicio y fecha final en DD-MM-AAAA', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    for (const etiqueta of ['Periodo', 'Encargado', 'Fecha de inicio', 'Fecha final']) {
      assert.match(fuente, new RegExp(`<span>${etiqueta}</span>`), etiqueta)
    }
    assert.match(fuente, /mesDePeriodo\(/)
    assert.match(fuente, /encargadoDeFila\(honorario, session\.id\)/)
    assert.match(fuente, /fechaDeTrabajo\(honorario\.fecha_inicio\)/)
    assert.match(fuente, /fechaDeTrabajo\(honorario\.fecha_fin\)/)
  })

  it('«Honorario»: total + IVA y el reparto en porcentaje y pesos, con el sin asignar de utils', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    assert.match(fuente, /Honorario total \+ IVA/)
    for (const campo of ['encargado', 'equipo', 'alex', 'otros']) {
      assert.match(fuente, new RegExp(`campo: '${campo}'`), campo)
    }
    assert.match(fuente, /formatearMonto\(props\.honorario\[`participacion_\$\{campo\}`\]\)/)
    assert.match(fuente, /formatearPorcentaje\(props\.honorario\[`pct_\$\{campo\}`\]\)/)
    assert.match(fuente, /sinAsignarDeFila\(props\.honorario\)/)
    assert.match(fuente, /Sin asignar/)
  })

  it('«Tiempo de trabajo»: horas y minutos, o «Sin tiempo registrado»', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    assert.match(fuente, /formatearTiempo\(honorario\.minutos_trabajo\)/)
    assert.match(fuente, /Sin tiempo registrado/)
  })

  it('«Cobros»: cantidad pactada, cobrado, falta y la lista con los helpers de la 113 y 114', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    assert.match(fuente, /cantidadDeCobros\(props\.honorario\)/)
    assert.match(fuente, /cobradoDeFila\(props\.honorario\)/)
    assert.match(fuente, /saldoDeFila\(props\.honorario\)/)
    assert.match(fuente, /espaciosDeCobro\(props\.honorario\)/)
    assert.match(fuente, /fechaDeTrabajo\(espacio\.fecha\)/)
    assert.match(fuente, /Todavía no hay cobros/)
    assert.match(fuente, /Cobro \{\{ espacio\.numero \}\} de \{\{ cobrosPactados \}\}/)
  })

  it('«Comentarios»: texto completo con scroll interno, o «Sin comentarios»', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    assert.match(fuente, /honorario\.comentarios/)
    assert.match(fuente, /Sin comentarios/)
    assert.match(fuente, /white-space: pre-line|white-space: pre-wrap/)
    assert.match(fuente, /overflow-wrap: anywhere/)
  })

  it('no duplica las fórmulas: sin cálculos de centavos ni de porcentajes propios', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    assert.doesNotMatch(fuente, /BigInt|montoACentavos|pesoEnCentavos|sinAsignarEnCentesimas/)
    assert.doesNotMatch(fuente, /\/ 100|\* 100|Math\.floor|parseFloat|toFixed/)
  })

  it('Editar y Cobros cierran el detalle y avisan a la página con la fila', () => {
    const fuente = dialogo()
    assert.notEqual(fuente, '')
    assert.match(fuente, /defineEmits\(\['editar', 'cobrar'\]\)/)
    assert.match(fuente, /label="Editar"/)
    assert.match(fuente, /etiquetaAccionDeCobro\(honorario\)/)
    assert.match(fuente, /admiteGestionarCobros\(session\)/)
  })
})

describe('botón «Ver» en la tabla, las tarjetas y la página', () => {
  const mes = leer('../src/components/HonorariosMes.vue')
  const pagina = leer('../src/pages/HonorariosPage.vue')

  it('la tabla lleva un icono solo con aria-label y tooltip «Ver detalle», compacto como los demás', () => {
    const celda = mes.match(/#body-cell-acciones[\s\S]*?<\/template>/)[0]
    const boton = celda.match(/<q-btn[^>]*icon="visibility"[\s\S]*?<\/q-btn>/)?.[0] ?? ''
    assert.notEqual(boton, '', 'falta el botón Ver en la tabla')
    assert.match(boton, /size="sm"/)
    assert.match(boton, /:aria-label="textoAccion\('Ver detalle', props\.row\)"/)
    assert.match(boton, /@click="emit\('ver', props\.row\)"/)
    assert.match(boton, /<q-tooltip[^>]*>Ver detalle<\/q-tooltip>/)
    assert.doesNotMatch(boton, /control-touch|\slabel=/)
  })

  it('las tarjetas llevan un botón con etiqueta visible «Ver detalle» y sin tooltip', () => {
    const tarjetas = mes.slice(0, mes.indexOf('<q-table'))
    const boton = tarjetas.match(/<q-btn[^>]*icon="visibility"[\s\S]*?<\/q-btn>/)?.[0] ?? ''
    assert.notEqual(boton, '', 'falta el botón Ver en las tarjetas')
    assert.match(boton, /label="Ver detalle"/)
    assert.match(boton, /:aria-label="textoAccion\('Ver detalle', fila\)"/)
    assert.match(boton, /@click="emit\('ver', fila\)"/)
    assert.match(boton, /control-touch/)
    assert.doesNotMatch(boton, /<q-tooltip/)
  })

  it('HonorariosMes emite «ver» y la página abre el diálogo con la fila vigente del año', () => {
    assert.match(mes, /defineEmits\(\['ver', 'editar', 'cobrar', 'borrar'\]\)/)
    assert.match(pagina, /<HonorarioDetalleDialog/)
    assert.match(pagina, /@ver="abrirDetalle"/)
    assert.match(pagina, /:honorario="filaDelDetalle"/)
    assert.match(pagina, /@editar="editarDesdeDetalle"/)
    assert.match(pagina, /@cobrar="cobrarDesdeDetalle"/)
  })

  it('si el honorario ya no existe tras recargar, el detalle se cierra con aviso', () => {
    assert.match(pagina, /watch\(meses,/)
    assert.match(pagina, /Ese honorario ya no existe\./)
  })
})
