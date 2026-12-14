// Rebanada 110: fecha de inicio y final, «¿Se factura?» y comentarios de «Honorarios».
// Sin navegador y sin red: funciones puras y pruebas de texto sobre el formulario y la tabla.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import {
  MAX_COMENTARIOS,
  cambiosDeHonorario,
  campoDeHonorarioConError,
  datosDeAlta,
  diaPermitidoParaFechaFin,
  erroresDeHonorario,
  etiquetaFactura,
  fechaDeTrabajo,
  formularioComparable,
  formularioDeHonorario,
} from '../src/utils/honorarios.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const fila = {
  id: 7,
  periodo: '2026-06-01',
  encargado_id: 5,
  encargado_nombre: 'Ana',
  cliente_id: 9,
  cliente_nombre: 'Mi Cliente',
  caso_id: null,
  concepto: 'Regularización',
  honorarios_total: '80000.00',
  pct_encargado: '18.75',
  pct_equipo: '0.00',
  pct_alex: '81.25',
  pct_otros: '0.00',
  minutos_trabajo: null,
  cobros: [],
  fecha_inicio: '2026-06-01',
  fecha_fin: '2026-06-30',
  factura: true,
  comentarios: 'Entrega en dos partes',
}

const completo = () => ({
  ...formularioDeHonorario(null, '2026-06'),
  encargadoId: 5,
  clienteId: 9,
  concepto: 'Algo',
  total: '100',
})

describe('formulario: fechas, factura y comentarios', () => {
  it('el alta parte con fechas vacías, factura en «no» y comentarios vacíos', () => {
    const f = formularioDeHonorario(null, '2026-06')
    assert.equal(f.fechaInicio, '')
    assert.equal(f.fechaFin, '')
    assert.equal(f.factura, false)
    assert.equal(f.comentarios, '')
  })

  it('la edición pasa las fechas de AAAA-MM-DD a DD-MM-AAAA', () => {
    const f = formularioDeHonorario(fila, '2026-06')
    assert.equal(f.fechaInicio, '01-06-2026')
    assert.equal(f.fechaFin, '30-06-2026')
    assert.equal(f.factura, true)
    assert.equal(f.comentarios, 'Entrega en dos partes')
  })

  it('una fila sin los campos nuevos (null) se abre vacía', () => {
    const f = formularioDeHonorario(
      { ...fila, fecha_inicio: null, fecha_fin: null, factura: false, comentarios: null },
      '2026-06',
    )
    assert.deepEqual([f.fechaInicio, f.fechaFin, f.factura, f.comentarios], ['', '', false, ''])
  })

  it('el alta envía las fechas en AAAA-MM-DD, factura booleano y comentarios recortados', () => {
    const datos = datosDeAlta({
      ...completo(),
      fechaInicio: '01-06-2026',
      fechaFin: '15-07-2026',
      factura: true,
      comentarios: '  nota  ',
    })
    assert.equal(datos.fecha_inicio, '2026-06-01')
    assert.equal(datos.fecha_fin, '2026-07-15')
    assert.equal(datos.factura, true)
    assert.equal(datos.comentarios, 'nota')
    const vacio = datosDeAlta(completo())
    assert.equal(vacio.fecha_inicio, null)
    assert.equal(vacio.fecha_fin, null)
    assert.equal(vacio.factura, false)
    assert.equal(vacio.comentarios, null)
    assert.equal(datosDeAlta({ ...completo(), comentarios: '   ' }).comentarios, null)
  })

  it('al editar solo se envía lo que cambió de los campos nuevos', () => {
    const base = formularioDeHonorario(fila, '2026-06')
    assert.deepEqual(cambiosDeHonorario(fila, base), {})
    assert.deepEqual(cambiosDeHonorario(fila, { ...base, fechaFin: '' }), { fecha_fin: null })
    assert.deepEqual(cambiosDeHonorario(fila, { ...base, factura: false }), { factura: false })
    assert.deepEqual(
      cambiosDeHonorario(fila, { ...base, comentarios: '  Entrega en dos partes ' }),
      {},
    )
    assert.deepEqual(cambiosDeHonorario(fila, { ...base, comentarios: '' }), { comentarios: null })
    assert.deepEqual(cambiosDeHonorario(fila, { ...base, fechaInicio: '02-06-2026' }), {
      fecha_inicio: '2026-06-02',
    })
  })

  it('formularioComparable distingue los campos nuevos (para «¿Descartar los cambios?»)', () => {
    const base = formularioDeHonorario(null, '2026-06')
    assert.notEqual(
      JSON.stringify(formularioComparable(base)),
      JSON.stringify(formularioComparable({ ...base, factura: true })),
    )
  })
})

describe('validación de fechas y comentarios', () => {
  it('un formulario con los campos nuevos vacíos o válidos no tiene errores', () => {
    assert.deepEqual(erroresDeHonorario(completo()), {})
    const ok = {
      ...completo(),
      fechaInicio: '01-06-2026',
      fechaFin: '01-06-2026',
      comentarios: 'x'.repeat(MAX_COMENTARIOS),
    }
    assert.deepEqual(erroresDeHonorario(ok), {})
  })

  it('las fechas pueden ser posteriores a hoy (la restricción es solo de la fecha de cobro)', () => {
    const errores = erroresDeHonorario({
      ...completo(),
      fechaInicio: '01-01-2099',
      fechaFin: '31-12-2099',
    })
    assert.equal(errores.fechaInicio, undefined)
    assert.equal(errores.fechaFin, undefined)
  })

  it('una fecha irreal da error en su campo', () => {
    const errores = erroresDeHonorario({
      ...completo(),
      fechaInicio: '31-02-2026',
      fechaFin: 'ayer',
    })
    assert.match(errores.fechaInicio, /DD-MM-AAAA/)
    assert.match(errores.fechaFin, /DD-MM-AAAA/)
  })

  it('la fecha final anterior a la de inicio es un error de fechaFin, con mensaje en tú', () => {
    const errores = erroresDeHonorario({
      ...completo(),
      fechaInicio: '10-06-2026',
      fechaFin: '09-06-2026',
    })
    assert.match(errores.fechaFin, /anterior a la de inicio/)
    assert.match(errores.fechaFin, /Elige/)
    assert.equal(errores.fechaInicio, undefined)
    // el orden se compara por fecha, no por texto DD-MM-AAAA
    assert.equal(
      erroresDeHonorario({ ...completo(), fechaInicio: '28-02-2026', fechaFin: '01-03-2026' })
        .fechaFin,
      undefined,
    )
    assert.equal(
      erroresDeHonorario({ ...completo(), fechaInicio: '31-12-2025', fechaFin: '01-01-2026' })
        .fechaFin,
      undefined,
    )
  })

  it('con una sola fecha no hay comparación', () => {
    assert.equal(erroresDeHonorario({ ...completo(), fechaFin: '01-01-2000' }).fechaFin, undefined)
    assert.equal(
      erroresDeHonorario({ ...completo(), fechaInicio: '01-01-2099' }).fechaFin,
      undefined,
    )
  })

  it('más de 1000 caracteres de comentarios es un error; 1000 no, y los espacios no cuentan', () => {
    assert.equal(MAX_COMENTARIOS, 1000)
    assert.match(
      erroresDeHonorario({ ...completo(), comentarios: 'x'.repeat(1001) }).comentarios,
      /1000/,
    )
    assert.equal(
      erroresDeHonorario({ ...completo(), comentarios: ` ${'x'.repeat(1000)} ` }).comentarios,
      undefined,
    )
  })

  it('el calendario de la fecha final no deja elegir días anteriores al inicio', () => {
    assert.equal(diaPermitidoParaFechaFin('2026/06/09', '10-06-2026'), false)
    assert.equal(diaPermitidoParaFechaFin('2026/06/10', '10-06-2026'), true)
    assert.equal(diaPermitidoParaFechaFin('2026/06/11', '10-06-2026'), true)
    assert.equal(diaPermitidoParaFechaFin('1999/01/01', ''), true)
    assert.equal(diaPermitidoParaFechaFin('1999/01/01', '10-06'), true)
  })

  it('un error del backend sobre estos campos se muestra bajo su campo', () => {
    const msg = (campo) => `Algo falló sobre el campo ${campo}: Corrige. Reintenta`
    assert.equal(campoDeHonorarioConError(msg('fecha_inicio')), 'fechaInicio')
    assert.equal(campoDeHonorarioConError(msg('fecha_fin')), 'fechaFin')
    assert.equal(campoDeHonorarioConError(msg('factura')), 'factura')
    assert.equal(campoDeHonorarioConError(msg('comentarios')), 'comentarios')
  })
})

describe('textos de la tabla y las tarjetas', () => {
  it('etiquetaFactura nunca depende del color', () => {
    assert.equal(etiquetaFactura(true), 'Factura')
    assert.equal(etiquetaFactura(false), 'Sin factura')
    assert.equal(etiquetaFactura(undefined), 'Sin factura')
  })

  it('fechaDeTrabajo muestra DD-MM-AAAA o un guion', () => {
    assert.equal(fechaDeTrabajo('2026-06-01'), '01-06-2026')
    assert.equal(fechaDeTrabajo(null), '—')
    assert.equal(fechaDeTrabajo(undefined), '—')
  })
})

describe('formulario (texto): campos, etiquetas, ayuda y contador', () => {
  const dialogo = leer('../src/components/HonorarioFormDialog.vue')

  it('Fecha de inicio y Fecha final con etiqueta, formato, calendario con aria-label y ayuda', () => {
    for (const id of ['fecha-inicio', 'fecha-fin']) {
      assert.match(dialogo, new RegExp(`for="honorario-${id}"`), id)
      assert.match(dialogo, new RegExp(`id="honorario-${id}-ayuda"`), id)
      assert.match(dialogo, new RegExp(`aria-describedby="honorario-${id}-ayuda"`), id)
    }
    assert.match(dialogo, />Fecha de inicio</)
    assert.match(dialogo, />Fecha final</)
    assert.match(dialogo, /aria-label="Abrir calendario de la fecha de inicio"/)
    assert.match(dialogo, /aria-label="Abrir calendario de la fecha final"/)
    assert.match(dialogo, /v-model="form\.fechaInicio"/)
    assert.match(dialogo, /v-model="form\.fechaFin"/)
    assert.match(dialogo, /diaPermitidoParaFechaFin/)
    // el límite de «hasta hoy» ya no vive en este formulario: los cobros se gestionan en su propio diálogo (113)
    assert.equal((dialogo.match(/:options="diaPermitidoParaCobro"/g) || []).length, 0)
    assert.match(
      dialogo,
      /\(dia\) => diaPermitidoParaFechaFin\(dia, form\.fechaInicio\)|:options="diasParaFechaFin"/,
    )
  })

  it('«¿Se factura?» es un q-toggle con etiqueta visible y ayuda enlazada', () => {
    assert.match(dialogo, /<q-toggle[^>]*v-model="form\.factura"/)
    assert.match(dialogo, /label="¿Se factura\?"/)
    assert.match(dialogo, /aria-describedby="honorario-factura-ayuda"/)
    assert.match(dialogo, /id="honorario-factura-ayuda"/)
  })

  it('Comentarios (opcional) es un textarea con contador y máximo de 1000', () => {
    assert.match(dialogo, /for="honorario-comentarios"/)
    assert.match(dialogo, />Comentarios \(opcional\)</)
    const campo = dialogo.match(/<q-input[^>]*v-model="form\.comentarios"[\s\S]*?>/)[0]
    assert.match(campo, /type="textarea"/)
    assert.match(campo, /maxlength="1000"/)
    assert.match(campo, /counter/)
    assert.match(dialogo, /id="honorario-comentarios-ayuda"/)
  })

  it('los campos nuevos no llevan asterisco de obligatorio y viven en el bloque «Trabajo»', () => {
    for (const etiqueta of ['Fecha de inicio', 'Fecha final', 'Comentarios \\(opcional\\)']) {
      assert.doesNotMatch(dialogo, new RegExp(`>${etiqueta}\\s*<span aria-hidden`), etiqueta)
    }
    const trabajo = dialogo.indexOf('>Trabajo<')
    const reparto = dialogo.indexOf('>Reparto<')
    for (const id of ['fecha-inicio', 'fecha-fin', 'comentarios']) {
      const pos = dialogo.indexOf(`for="honorario-${id}"`)
      assert.ok(pos > trabajo && pos < reparto, id)
    }
  })

  it('no usa new Date con texto ni colores sueltos', () => {
    assert.doesNotMatch(dialogo, /new Date\(['"`]/)
    assert.doesNotMatch(dialogo, /#[0-9a-fA-F]{3,8}\b/)
  })
})

describe('tabla y tarjetas (texto)', () => {
  const mes = leer('../src/components/HonorariosMes.vue')

  it('una sola columna «Periodo» con inicio y final en dos líneas', () => {
    assert.ok(mes.includes("'Periodo'"))
    assert.match(mes, /#body-cell-periodo/)
    const celda = mes.match(/#body-cell-periodo[\s\S]*?<\/template>/)[0]
    assert.match(celda, /fechaDeTrabajo\(props\.row\.fecha_inicio\)/)
    assert.match(celda, /fechaDeTrabajo\(props\.row\.fecha_fin\)/)
    assert.match(celda, /Inicio \{\{/)
    assert.match(celda, /Fin \{\{/)
    assert.doesNotMatch(mes, /label: 'Fecha de inicio'|label: 'Fecha final'/)
  })

  it('«Factura» / «Sin factura» es un chip con texto, dentro de una columna existente', () => {
    assert.match(mes, /etiquetaFactura\(props\.row\.factura\)/)
    assert.match(mes, /etiquetaFactura\(fila\.factura\)/)
    assert.doesNotMatch(mes, /name: 'factura'/)
  })

  it('los comentarios van recortados bajo el concepto en la tabla y completos en las tarjetas', () => {
    const celda = mes.match(/#body-cell-concepto[\s\S]*?<\/template>/)[0]
    assert.match(celda, /props\.row\.comentarios/)
    assert.match(celda, /tooltip-recortado/)
    assert.match(celda, /honorarios-mes__recorte/)
    const tarjetas = mes.slice(0, mes.indexOf('<q-table'))
    assert.match(tarjetas, /fila\.comentarios/)
    assert.match(mes, /\.honorarios-mes__comentarios\s*\{[^}]*overflow-wrap: anywhere/)
    assert.match(mes, /\.honorarios-mes__comentarios\s*\{[^}]*overflow-y: auto/)
  })

  it('la fila de totales cubre las 12 columnas y la tabla aparece desde un ancho acotado', () => {
    const fila = mes.match(/#bottom-row[\s\S]*?<\/q-tr>/)[0]
    assert.equal(fila.match(/<q-td/g).length, 10)
    assert.equal((mes.match(/\n {2}\{ name: '|\n {4}name: '/g) || []).length, 12)
    const pagina = leer('../src/pages/HonorariosPage.vue')
    const ancho = Number(pagina.match(/const ANCHO_MINIMO_TABLA = (\d+)/)[1])
    assert.ok(ancho >= 1280 && ancho <= 1440, `ANCHO_MINIMO_TABLA vale ${ancho}`)
  })

  it('no usa colores sueltos', () => {
    assert.doesNotMatch(mes, /#[0-9a-fA-F]{3,8}\b/)
  })
})
