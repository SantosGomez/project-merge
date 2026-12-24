import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { crearRhService } from '../src/services/rhService.js'
import * as kardex from '../src/modulos/rh/logica/kardex.js'

/** Rebanada 165: kardex de vacaciones e historial anterior (lógica, servicio y pantallas). */
const ruta = (r) => fileURLToPath(new URL(r, import.meta.url))
const leer = (r) => (existsSync(ruta(r)) ? readFileSync(ruta(r), 'utf8') : '')
const HOY = new Date(2026, 11, 23)

describe('165: renglones del kardex', () => {
  it('cada concepto con sus fechas DD-MM-AAAA y sus columnas', () => {
    assert.deepEqual(kardex.filaDeRenglon({ tipo: 'ingreso', fecha: '2020-11-09', saldo: 0 }), {
      clave: 'ingreso-2020-11-09',
      concepto: 'Ingreso',
      detalle: '',
      inicio: '09-11-2020',
      fin: '',
      tomadas: '',
      conDerecho: '',
      saldo: '0',
      vigencia: '',
      anulable: false,
      id: null,
    })
    const aniversario = kardex.filaDeRenglon({
      tipo: 'aniversario',
      fecha: '2021-11-09',
      numero: 1,
      con_derecho: 6,
      vigencia: '2023-05-09',
      saldo: 6,
    })
    assert.equal(aniversario.concepto, 'Aniversario del año 1')
    assert.equal(aniversario.conDerecho, '6')
    assert.equal(aniversario.vigencia, '09-05-2023')
  })

  it('solo las capturadas por RH se pueden anular y lo dicen', () => {
    const base = {
      tipo: 'vacaciones',
      fecha: '2021-12-20',
      id: 4,
      fecha_inicio: '2021-12-20',
      fecha_fin: '2021-12-22',
      tomadas: 3,
      saldo: 3,
    }
    const anterior = kardex.filaDeRenglon({ ...base, registro_anterior: true })
    assert.deepEqual(
      [anterior.concepto, anterior.detalle, anterior.inicio, anterior.fin, anterior.tomadas],
      ['Vacaciones', 'Capturadas por RH', '20-12-2021', '22-12-2021', '3'],
    )
    assert.equal(anterior.anulable, true)
    assert.equal(anterior.id, 4)
    assert.equal(kardex.filaDeRenglon({ ...base, registro_anterior: false }).anulable, false)
  })

  it('los vencidos se entienden sin color', () => {
    const fila = kardex.filaDeRenglon({
      tipo: 'vencidos',
      fecha: '2026-05-09',
      numero: 4,
      dias: 5,
      saldo: 39,
    })
    assert.equal(fila.concepto, 'Días vencidos del año 4')
    assert.equal(fila.detalle, '5 días sin tomar a tiempo')
    assert.equal(fila.tomadas, '')
    assert.equal(
      kardex.filaDeRenglon({ tipo: 'vencidos', fecha: '2026-05-09', numero: 4, dias: 1, saldo: 1 })
        .detalle,
      '1 día sin tomar a tiempo',
    )
  })
})

describe('165: textos', () => {
  it('antigüedad en años, meses y días, con singulares', () => {
    assert.equal(
      kardex.textoAntiguedad({ anios: 6, meses: 0, dias: 17 }),
      '6 años, 0 meses y 17 días',
    )
    assert.equal(kardex.textoAntiguedad({ anios: 1, meses: 1, dias: 1 }), '1 año, 1 mes y 1 día')
    assert.equal(kardex.textoAntiguedad(null), '')
  })

  it('el saldo negativo se explica como días adelantados, en tú o en tercera persona', () => {
    assert.equal(kardex.textoDeAdelantados(3, true), '')
    assert.equal(kardex.textoDeAdelantados(0, false), '')
    assert.equal(
      kardex.textoDeAdelantados(-3, true),
      'El saldo en negativo son 3 días que tomaste por adelantado.',
    )
    assert.equal(
      kardex.textoDeAdelantados(-1, false),
      'El saldo en negativo es 1 día que tomó por adelantado.',
    )
  })
})

describe('165: formulario del historial', () => {
  const form = (cambio = {}) => ({
    fecha_inicio: '14-12-2026',
    fecha_fin: '18-12-2026',
    dias: '5',
    ...cambio,
  })
  const validar = (f, fechaIngreso = '2020-11-09') =>
    kardex.validarFormularioHistorial(f, { fechaIngreso, hoy: HOY })

  it('propone los días hábiles del rango', () => {
    assert.equal(kardex.diasPropuestos(form({ fecha_inicio: '18-12-2026', dias: '' })), '1')
    assert.equal(kardex.diasPropuestos(form({ fecha_inicio: '11-12-2026' })), '6')
    assert.equal(kardex.diasPropuestos(form({ fecha_fin: '' })), '')
    assert.equal(
      kardex.diasPropuestos(form({ fecha_inicio: '19-12-2026', fecha_fin: '20-12-2026' })),
      '',
    )
  })

  it('arma el cuerpo de la API y deja bajar los días', () => {
    assert.deepEqual(validar(form({ dias: ' 4 ' })), {
      valido: true,
      errores: {},
      cuerpo: { fecha_inicio: '2026-12-14', fecha_fin: '2026-12-18', dias: 4 },
    })
  })

  it('rechaza fechas inválidas, futuras, antes del ingreso, sin días hábiles y días de más', () => {
    const campo = (f, fechaIngreso) => Object.keys(validar(f, fechaIngreso).errores)
    assert.deepEqual(campo(form({ fecha_inicio: '31-02-2026' })), ['fecha_inicio'])
    assert.deepEqual(campo(form({ fecha_fin: '11-12-2026' })), ['fecha_fin'])
    assert.deepEqual(campo(form({ fecha_fin: '24-12-2026' })), ['fecha_fin'])
    assert.deepEqual(campo(form(), '2026-12-15'), ['fecha_inicio'])
    assert.deepEqual(campo(form({ fecha_inicio: '19-12-2026', fecha_fin: '20-12-2026' })), [
      'fecha_fin',
    ])
    for (const dias of ['6', '0', '', '1.5']) assert.deepEqual(campo(form({ dias })), ['dias'])
    assert.equal(validar(form({ dias: '6' })).cuerpo, null)
  })

  it('sabe si hay algo escrito', () => {
    assert.equal(kardex.hayDatosSinGuardarHistorial(kardex.formularioHistorialVacio()), false)
    assert.equal(
      kardex.hayDatosSinGuardarHistorial({ fecha_inicio: '1', fecha_fin: '', dias: '' }),
      true,
    )
  })
})

describe('165: servicio', () => {
  it('usa las cuatro rutas', async () => {
    const llamadas = []
    const responder = (data) => async (url, cuerpo) => {
      llamadas.push([url, cuerpo])
      return { data }
    }
    const conKardex = { kardex: { persona: { id: 1 }, renglones: [] } }
    const s = crearRhService({
      api: {
        get: responder(conKardex),
        post: responder({ id: 9 }),
        patch: responder({ ok: true }),
      },
    })
    assert.deepEqual(await s.obtenerKardex(), conKardex.kardex)
    await s.obtenerKardex(7)
    await s.registrarHistorial(7, { dias: 1 })
    await s.anularHistorial(9)
    assert.deepEqual(llamadas, [
      ['/rh/vacaciones/kardex', undefined],
      ['/rh/vacaciones/empleados/7/kardex', undefined],
      ['/rh/vacaciones/empleados/7/historial', { dias: 1 }],
      ['/rh/vacaciones/historial/9/anular', {}],
    ])
  })

  it('una respuesta con otra forma da error', async () => {
    const s = crearRhService({ api: { get: async () => ({ data: {} }) } })
    await assert.rejects(() => s.obtenerKardex())
  })
})

describe('165: pantallas', () => {
  const vista = leer('../src/modulos/rh/components/KardexVacacionesDialog.vue')
  const dialogo = leer('../src/modulos/rh/components/HistorialVacacionesDialog.vue')
  const tarjeta = leer('../src/modulos/rh/components/SaldoVacacionesCard.vue')
  const mias = leer('../src/modulos/rh/pages/MisSolicitudesPage.vue')
  const ajustes = leer('../src/modulos/rh/pages/VacacionesAjustesPage.vue')

  it('el kardex se abre desde «Mis vacaciones» y desde cada persona', () => {
    assert.match(tarjeta, /label="Ver kardex"/)
    assert.match(mias, /@ver-kardex=/)
    assert.match(mias, /<KardexVacacionesDialog/)
    assert.match(ajustes, /:aria-label="`Ver kardex de \$\{fila\.row\.nombre\}`"/)
    assert.match(ajustes, /<q-tooltip>Ver kardex<\/q-tooltip>/)
    assert.match(ajustes, /<KardexVacacionesDialog/)
  })

  it('en pantallas angostas es lista; editar depende de la API y la lectura tardía se descarta', () => {
    assert.match(vista, /:grid="\$q\.screen\.lt\.md"/)
    assert.match(vista, /kardex\.puede_editar/)
    assert.match(vista, /if \(esta !== ultimaLectura\) return/)
    assert.match(vista, /if \(anulando\.value\) return/)
    assert.match(vista, /vuelven al saldo/)
    assert.doesNotMatch(vista, /Descargar/, 'el PDF es del paso C')
    assert.match(vista, /transition-show="dialogo-entra"/)
    assert.doesNotMatch(vista, /#[0-9a-fA-F]{3,8}\b/)
  })

  it('el formulario sigue el patrón del proyecto y queda listo para otro registro', () => {
    assert.match(dialogo, /:persistent="guardando \|\| hayCambios"/)
    assert.match(dialogo, /@shake="pedirDescartar"/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /:transition-duration="220"/)
    assert.match(dialogo, /enfocarPrimerError/)
    assert.match(dialogo, /aria-hidden="true" class="required-mark"/)
    assert.match(dialogo, /label :?for=/)
    assert.match(dialogo, /diasPropuestos\(form\)/)
    assert.match(dialogo, /Object\.assign\(form, formularioHistorialVacio\(\)\)/)
    assert.match(dialogo, /if \(guardando\.value\) return/)
    assert.doesNotMatch(dialogo, /#[0-9a-fA-F]{3,8}\b/)
  })
})

describe('165: datos del PDF', () => {
  const vacaciones = (n) => ({
    tipo: 'vacaciones',
    fecha: '2024-01-01',
    id: n,
    fecha_inicio: '2024-01-01',
    fecha_fin: '2024-01-02',
    tomadas: 2,
    registro_anterior: true,
    saldo: -n,
  })
  const delServidor = (renglones = 1, cambio = {}) => ({
    persona: { id: 7, nombre: 'zz_test_Ñandú  Pérez / "A"' },
    fecha_ingreso: '2020-11-09',
    antiguedad: { anios: 6, meses: 0, dias: 17 },
    al: '2026-11-26',
    renglones: Array.from({ length: renglones }, (_, i) => vacaciones(i + 1)),
    totales: {
      con_derecho: 90,
      tomadas: 46,
      vencidos: 5,
      saldo: -3,
      pendientes: 2,
      disponibles: -5,
    },
    informativos: { proporcion: 1.08, prima_estimada: 10.02 },
    ...cambio,
  })

  it('persona, fechas, columnas, totales, pendientes e informativo, en tercera persona', () => {
    const d = kardex.datosDelKardexImpreso(delServidor(), HOY)
    assert.deepEqual(
      [d.nombre, d.ingreso, d.antiguedad, d.al, d.emision],
      [
        'zz_test_Ñandú  Pérez / "A"',
        '09-11-2020',
        '6 años, 0 meses y 17 días',
        '26-11-2026',
        '23-12-2026',
      ],
    )
    assert.deepEqual(
      kardex.COLUMNAS_KARDEX.map((c) => c.label),
      ['Concepto', 'Fecha inicial', 'Fecha final', 'Tomadas', 'Con derecho', 'Saldo', 'Vigencia'],
    )
    assert.deepEqual(
      d.totales.map((t) => `${t.etiqueta}: ${t.valor}`),
      [
        'Con derecho: 90',
        'Tomadas: 46',
        'Días vencidos: 5',
        'Saldo: -3',
        'Pendientes: 2',
        'Disponibles: -5',
      ],
    )
    assert.equal(d.adelantados, 'El saldo en negativo son 3 días que tomó por adelantado.')
    assert.deepEqual(
      d.informativos.map((t) => t.valor),
      [1.08, 10.02],
    )
    assert.equal(d.hojas[0][0].concepto, 'Vacaciones')
  })

  it('sin pendientes no sale ese total', () => {
    const t = delServidor().totales
    assert.ok(
      !kardex.totalesDelKardex({ ...t, pendientes: 0 }).some((x) => x.etiqueta === 'Pendientes'),
    )
  })

  it('un historial largo se reparte en hojas sin perder ni repetir renglones', () => {
    const largos = (n) =>
      kardex.datosDelKardexImpreso(delServidor(n), HOY).hojas.map((h) => h.length)
    assert.deepEqual(largos(0), [0])
    assert.deepEqual(largos(20), [20])
    assert.deepEqual(largos(21), [20, 1])
    assert.deepEqual(largos(75), [20, 26, 26, 3])
    const claves = kardex
      .datosDelKardexImpreso(delServidor(75), HOY)
      .hojas.flat()
      .map((f) => f.id)
    assert.deepEqual(
      claves,
      Array.from({ length: 75 }, (_, i) => i + 1),
    )
  })

  it('el nombre del archivo no lleva acentos, espacios ni signos', () => {
    assert.equal(
      kardex.nombreDelArchivoDeKardex(delServidor()),
      'kardex-de-vacaciones-zz-test-nandu-perez-a-2026-11-26.pdf',
    )
  })
})

describe('165: PDF', () => {
  const pdf = leer('../src/modulos/rh/components/KardexImprimir.vue')
  const vista = leer('../src/modulos/rh/components/KardexVacacionesDialog.vue')

  it('se ofrece dentro del kardex, solo con fecha de ingreso, sin volver a consultar', () => {
    assert.match(vista, /<KardexImprimir :kardex="kardex" \/>/)
    assert.ok(vista.indexOf('<KardexImprimir') > vista.indexOf('<template v-else>'))
    assert.match(pdf, /label="Descargar PDF"/)
    assert.doesNotMatch(pdf, /rhService|obtenerKardex/)
  })

  it('html2pdf estático, carta vertical, sin cortar renglones y con encabezado en cada hoja', () => {
    assert.match(pdf, /^import html2pdf from 'html2pdf\.js'/m)
    assert.match(pdf, /format: 'letter', orientation: 'portrait'/)
    assert.match(pdf, /pagebreak:[\s\S]{0,200}avoid: \['tr'/)
    assert.match(pdf, /v-for="\(filas, hoja\) in datos\.hojas"[\s\S]{0,400}<thead>/)
    assert.match(pdf, /logos\/PNG\/DELGROW_LOGO-OF\.png/)
    assert.doesNotMatch(pdf, /object-fit:/)
    assert.doesNotMatch(pdf, /#[0-9a-fA-F]{3,8}\b/)
  })

  it('no se genera dos veces y el fallo se ve', () => {
    assert.match(pdf, /if \(generando\.value\) return/)
    assert.match(pdf, /:loading="generando"/)
    assert.match(pdf, /\$q\.notify\(\{[\s\S]{0,80}type: 'negative'/)
  })
})
