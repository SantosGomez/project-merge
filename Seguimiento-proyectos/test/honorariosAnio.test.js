// «Honorarios» (rebanada 66f): vista por año con un panel por mes.
// Sin navegador y sin red: funciones puras, servicio con api falsa y pruebas de texto sobre la página y el componente.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { crearHonorarioService } from '../src/services/honorarioService.js'
import {
  chipDeCobro,
  detalleDeMes,
  etiquetaTrabajos,
  filtrarOpcionesPorTexto,
  mesesAbiertosPorOmision,
  mesesConPorCobrar,
  partesDelDetalleDeMes,
  periodoParaAlta,
  porCobrarEnCentavos,
} from '../src/utils/honorarios.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')

// `cobro` = fecha de un cobro por el total completo (cobrado del todo); sin fecha, ningún cobro.
const fila = (total, cobro = null) => ({
  honorarios_total: total,
  participacion_encargado: '0.00',
  participacion_equipo: '0.00',
  participacion_alex: '0.00',
  participacion_otros: '0.00',
  minutos_trabajo: null,
  cobros: cobro ? [{ id: 1, fecha: cobro, monto: total }] : [],
})

describe('porCobrarEnCentavos', () => {
  it('suma en centavos el saldo de las filas sin cobrar, sin errores de flotante', () => {
    const filas = [fila('0.10'), fila('0.20'), fila('500.00', '2026-06-01')]
    assert.equal(porCobrarEnCentavos(filas), 30)
  })

  it('sin filas o todo cobrado vale 0', () => {
    assert.equal(porCobrarEnCentavos([]), 0)
    assert.equal(porCobrarEnCentavos([fila('10.00', '2026-06-01')]), 0)
  })
})

describe('etiquetaTrabajos', () => {
  it('singular y plural', () => {
    assert.equal(etiquetaTrabajos(1), '1 trabajo')
    assert.equal(etiquetaTrabajos(4), '4 trabajos')
  })
})

describe('detalleDeMes (texto del encabezado de cada mes)', () => {
  it('con filas: trabajos, total y lo que falta por cobrar', () => {
    const filas = [
      fila('150000.00', '2026-06-01'),
      fila('50000.00'),
      fila('30000.00'),
      fila('0.00', '2026-06-02'),
    ]
    assert.equal(detalleDeMes(filas, false), '4 trabajos · $230,000.00 · Por cobrar $80,000.00')
  })

  it('con todo cobrado dice «Todo cobrado» (nunca solo color)', () => {
    assert.equal(
      detalleDeMes([fila('10.00', '2026-06-01')], false),
      '1 trabajo · $10.00 · Todo cobrado',
    )
  })

  it('sin filas dice «Sin honorarios», o que ninguno coincide si hay filtros', () => {
    assert.equal(detalleDeMes([], false), 'Sin honorarios')
    assert.equal(detalleDeMes([], true), 'Ningún honorario coincide con los filtros')
  })
})

describe('partesDelDetalleDeMes (encabezado con «Por cobrar» aparte)', () => {
  it('separa el resumen del «Por cobrar» cuando hay pendientes', () => {
    const filas = [fila('150000.00', '2026-06-01'), fila('80000.00')]
    assert.deepEqual(partesDelDetalleDeMes(filas, false), {
      resumen: '2 trabajos · $230,000.00',
      porCobrar: 'Por cobrar $80,000.00',
    })
  })

  it('todo cobrado: «Todo cobrado» va en el resumen y no hay «Por cobrar»', () => {
    assert.deepEqual(partesDelDetalleDeMes([fila('10.00', '2026-06-01')], false), {
      resumen: '1 trabajo · $10.00 · Todo cobrado',
      porCobrar: null,
    })
  })

  it('mes vacío: solo el texto de vacío, con o sin filtros', () => {
    assert.deepEqual(partesDelDetalleDeMes([], false), {
      resumen: 'Sin honorarios',
      porCobrar: null,
    })
    assert.deepEqual(partesDelDetalleDeMes([], true), {
      resumen: 'Ningún honorario coincide con los filtros',
      porCobrar: null,
    })
  })
})

describe('mesesConPorCobrar (meses que se abren al cargar el año)', () => {
  const meses = [
    { periodo: '2026-01', honorarios: [{ ...fila('10.00'), encargado_id: 1 }] },
    { periodo: '2026-02', honorarios: [{ ...fila('10.00', '2026-02-10'), encargado_id: 1 }] },
    { periodo: '2026-03', honorarios: [] },
    { periodo: '2026-04', honorarios: [{ ...fila('20.00'), encargado_id: 2 }] },
  ]

  it('devuelve los meses con filas por cobrar', () => {
    assert.deepEqual(mesesConPorCobrar(meses, { encargado: 'todos', cobro: 'todos' }), [
      '2026-01',
      '2026-04',
    ])
  })

  it('respeta los filtros visibles', () => {
    assert.deepEqual(mesesConPorCobrar(meses, { encargado: 2, cobro: 'todos' }), ['2026-04'])
    assert.deepEqual(mesesConPorCobrar(meses, { encargado: 'todos', cobro: 'cobrados' }), [])
  })
})

describe('mesesAbiertosPorOmision', () => {
  it('en el año en curso empieza abierto el mes actual; en otro año, ninguno', () => {
    const hoy = new Date(2026, 11, 3)
    assert.deepEqual(mesesAbiertosPorOmision(2026, hoy), ['2026-12'])
    assert.deepEqual(mesesAbiertosPorOmision(2025, hoy), [])
    assert.deepEqual(mesesAbiertosPorOmision(2027, hoy), [])
  })
})

describe('periodoParaAlta (mes por omisión del formulario)', () => {
  const hoy = new Date(2026, 11, 3)

  it('usa el último mes abierto de este año', () => {
    assert.equal(periodoParaAlta(2026, '2026-06', hoy), '2026-06')
  })

  it('sin mes abierto: el mes actual en el año en curso y enero en otro año', () => {
    assert.equal(periodoParaAlta(2026, null, hoy), '2026-12')
    assert.equal(periodoParaAlta(2025, null, hoy), '2025-01')
  })

  it('ignora un mes abierto de otro año', () => {
    assert.equal(periodoParaAlta(2025, '2026-06', hoy), '2025-01')
  })
})

describe('honorarioService.listarAnio', () => {
  const respuesta = (meses = 12) => ({
    anio: '2026',
    meses: Array.from({ length: meses }, (_, i) => ({
      periodo: `2026-${String(i + 1).padStart(2, '0')}`,
      honorarios: [],
      totales: {},
    })),
    totales: { honorarios_total: '0.00' },
  })

  it('pide el año y entrega los 12 meses y los totales tal como llegan', async () => {
    const llamadas = []
    const api = {
      get: async (url, opciones) => {
        llamadas.push({ url, opciones })
        return { data: respuesta() }
      },
    }
    const resultado = await crearHonorarioService({ api }).listarAnio(2026)
    assert.deepEqual(llamadas, [{ url: '/honorarios', opciones: { params: { anio: 2026 } } }])
    assert.equal(resultado.meses.length, 12)
    assert.equal(resultado.totales.honorarios_total, '0.00')
  })

  it('una respuesta sin 12 meses o sin totales falla con el error de respuesta inesperada', async () => {
    for (const data of [respuesta(11), { ...respuesta(), totales: null }, { anio: '2026' }, null]) {
      const api = { get: async () => ({ data }) }
      await assert.rejects(crearHonorarioService({ api }).listarAnio(2026), (error) => {
        assert.match(error.mensaje, /formato esperado/)
        return true
      })
    }
  })
})

describe('página por año y componente de mes: texto', () => {
  const pagina = leer('../src/pages/HonorariosPage.vue')
  const mes = leer('../src/components/HonorariosMes.vue')

  it('el selector de año tiene flechas con tooltip y aria-label, «Este año» y el año con cifras tabulares', () => {
    assert.match(pagina, /aria-label="Año anterior"/)
    assert.match(pagina, /aria-label="Año siguiente"/)
    assert.match(pagina, /label="Este año"/)
    assert.match(pagina, /tabular-nums/)
    assert.doesNotMatch(pagina, /aria-label="Mes anterior"/)
    assert.doesNotMatch(pagina, /aria-label="Mes siguiente"/)
    assert.doesNotMatch(pagina, /<q-menu/)
  })

  it('un q-expansion-item por mes, con el mes vacío deshabilitado y varios abiertos a la vez', () => {
    assert.match(pagina, /<q-expansion-item/)
    assert.match(pagina, /v-for="mes in mesesVisibles"/)
    assert.match(pagina, /:disable="mes\.filas\.length === 0"/)
    assert.match(pagina, /<HonorariosMes/)
    assert.match(pagina, /listarAnio/)
  })

  it('el resumen del año muestra el total y «Por cobrar», con «con los filtros» si hay filtros', () => {
    assert.match(pagina, /Honorarios de \${anio\.value}/)
    assert.match(pagina, /con los filtros/)
    assert.match(pagina, /Por cobrar/)
    assert.match(pagina, /Quitar filtros/)
  })

  it('estados: esqueleto, error con reintento y año sin filas', () => {
    assert.match(pagina, /Cargando honorarios/)
    assert.match(pagina, /<ErrorState/)
    assert.match(pagina, /@retry="cargar"/)
    assert.match(pagina, /No hay honorarios registrados en \${anio\.value}\./)
    assert.match(pagina, /Agregar honorario/)
  })

  it('solo vale la última respuesta y las acciones vuelven a leer el año', () => {
    assert.match(pagina, /ultimaPeticion/)
    assert.match(pagina, /if \(esta !== ultimaPeticion\) return/)
  })

  it('«Por cobrar» del encabezado va aparte en color de aviso y el del resumen filtra con un botón', () => {
    assert.match(pagina, /mes\.porCobrar/)
    assert.match(pagina, /bg-dg-aviso-fondo/)
    assert.match(pagina, /text-dg-aviso-texto/)
    // El nombre accesible incluye la cifra (la lee el lector de pantalla) y la acción.
    assert.match(
      pagina,
      /:aria-label="`Por cobrar \$\{[^`]+\}\. Mostrar solo los honorarios por cobrar`"/,
    )
    assert.match(pagina, /filtroCobro\.value = 'por_cobrar'/)
    assert.match(pagina, /mesesConPorCobrar\(/)
  })

  it('el componente de mes tiene tabla con las dos etiquetas de vacío, tarjetas y las acciones', () => {
    assert.match(mes, /no-data-label=/)
    assert.match(mes, /no-results-label=/)
    assert.match(mes, /emit\('editar'/)
    assert.match(mes, /emit\('cobrar'/)
    assert.match(mes, /emit\('borrar'/)
    assert.match(mes, /etiquetaAccionDeCobro\(/)
    assert.doesNotMatch(mes, /Capturar tiempo/)
    assert.match(mes, /encargadoDeFila\(/)
    for (const titulo of [
      'Encargado',
      'Cliente',
      'Concepto',
      'Honorario total + IVA',
      'Part. Alex',
      'Part. otros',
      'Cobro',
    ]) {
      assert.ok(mes.includes(`'${titulo}'`), titulo)
    }
  })

  it('ni la página ni el componente usan new Date con texto ni colores sueltos', () => {
    for (const texto of [pagina, mes]) {
      assert.doesNotMatch(texto, /new Date\(['"`]/)
      assert.doesNotMatch(texto, /#[0-9a-fA-F]{3,8}\b/)
    }
  })
})

describe('recarga sin parpadeo (rebanada 85)', () => {
  const pagina = leer('../src/pages/HonorariosPage.vue')
  const mes = leer('../src/components/HonorariosMes.vue')

  it('la recarga en silencio no activa el esqueleto y muestra una barra con texto accesible', () => {
    assert.match(pagina, /const recargando = ref\(false\)/)
    assert.match(pagina, /<q-linear-progress[^>]*v-if="recargando"/)
    assert.match(pagina, /indeterminate/)
    assert.match(pagina, /Actualizando honorarios…/)
    assert.match(pagina, /aria-busy="recargando \? 'true' : 'false'"/)
    // El esqueleto solo se enciende en la carga normal.
    assert.match(
      pagina,
      /if \(enSilencio\) \{\s*recargando\.value = true\s*\} else \{\s*cargando\.value = true/,
    )
  })

  it('guardar (mismo año), cobrar y borrar recargan en silencio; cambiar de año no', () => {
    assert.match(
      pagina,
      /alCambiarMes\(periodoGuardado, true\)\s*resaltarFila\(guardado\.id\)\s*cargar\(\{ enSilencio: true \}\)/,
    )
    assert.match(pagina, /message: mensaje \}\)[\s\S]*?cargar\(\{ enSilencio: true \}\)/)
    assert.match(pagina, /Fila borrada\.' \}\)\s*cargar\(\{ enSilencio: true \}\)/)
    assert.match(
      pagina,
      /abrirMesesConPendientes = !mesAAbrir\s*abiertos\.value = [^\n]*\s*ultimoMesAbierto\.value = mesAAbrir\s*cargar\(\)/,
    )
  })

  it('si falla la recarga en silencio se conservan los datos y se avisa en tres partes', () => {
    assert.match(pagina, /type: 'warning'/)
    assert.match(
      pagina,
      /No se pudo actualizar la lista de honorarios\. Tu cambio sí quedó guardado\. Recarga la página para ver los cambios\./,
    )
    // En silencio el catch no vacía las filas ni muestra ErrorState.
    assert.match(pagina, /if \(enSilencio\) \{\s*\$q\.notify\(\{\s*type: 'warning'/)
  })

  it('resalta la fila guardada o cobrada un momento y limpia el temporizador', () => {
    assert.match(pagina, /const idResaltado = ref\(null\)/)
    assert.match(pagina, /:id-resaltado="idResaltado"/)
    assert.match(pagina, /resaltarFila\(guardado\.id\)/)
    assert.match(pagina, /resaltarFila\(filaACobrar\.value\.id\)/)
    assert.match(pagina, /clearTimeout\(temporizadorResaltado\)/)
    assert.match(pagina, /onBeforeUnmount\(/)
    assert.doesNotMatch(pagina, /Fila borrada\.[\s\S]{0,80}resaltarFila/)
  })

  it('HonorariosMes recibe idResaltado y lo pinta en tabla y tarjetas con fondo de la paleta', () => {
    assert.match(mes, /idResaltado: \{ type: \[Number, String\], default: null \}/)
    assert.match(mes, /honorarios-mes__tarjeta--resaltada/)
    assert.match(mes, /:table-row-class-fn=/)
    assert.match(mes, /var\(--dg-info-fondo\)/)
    assert.match(mes, /transition: background-color/)
    assert.match(mes, /var\(--dg-curva-salida\)/)
  })
})

describe('rebanada 86: montos sin huecos y sin modo «Capturar tiempo» (107)', () => {
  const archivos = [
    '../src/pages/HonorariosPage.vue',
    '../src/components/HonorariosMes.vue',
    '../src/components/HonorarioFormDialog.vue',
    '../src/components/HonorarioCobroDialog.vue',
  ]

  it('ningún monto usa tabular-nums; solo el año lo conserva', () => {
    for (const ruta of archivos) {
      const texto = leer(ruta).replace(/\r\n/g, '\n')
      const reglas = texto.match(/[^{}]+\{[^{}]*tabular-nums[^{}]*\}/g) || []
      for (const regla of reglas) {
        assert.match(regla, /honorarios-page__anio-texto/, `${ruta}: ${regla.trim()}`)
      }
    }
  })

  it('el modo «Capturar tiempo» se retiró y schedule queda para «Por cobrar»', () => {
    const mes = leer('../src/components/HonorariosMes.vue').replace(/\r\n/g, '\n')
    assert.doesNotMatch(mes, /timer|accionDeFila/)
    // Desde la 111 el chip sale de `chipDeCobro` (utils): «Por cobrar» conserva el icono schedule.
    assert.equal((mes.match(/chipDeCobro\(/g) || []).length > 0, true)
    assert.equal(chipDeCobro({}).icon, 'schedule')
  })
})

describe('rebanada 88: filtro de encargado con búsqueda y tabla desde 1280 px', () => {
  const opciones = [
    { value: 'todos', label: 'Todos' },
    { value: 1, label: 'Ángela Pérez (administrador)' },
    { value: 2, label: 'Jose Núñez' },
  ]

  it('filtrarOpcionesPorTexto ignora acentos, mayúsculas y espacios de los bordes', () => {
    assert.deepEqual(
      filtrarOpcionesPorTexto(opciones, '  angela ').map((o) => o.value),
      [1],
    )
    assert.deepEqual(
      filtrarOpcionesPorTexto(opciones, 'NUNEZ').map((o) => o.value),
      [2],
    )
    assert.deepEqual(filtrarOpcionesPorTexto(opciones, 'zzz'), [])
  })

  it('sin texto devuelve todas las opciones', () => {
    assert.deepEqual(filtrarOpcionesPorTexto(opciones, '   '), opciones)
  })

  it('el filtro de encargado se puede escribir, con «Todos» y mensaje sin coincidencias', () => {
    const pagina = leer('../src/pages/HonorariosPage.vue').replace(/\r\n/g, '\n')
    const select = pagina.match(/<q-select\s+:model-value="filtroEncargado"[\s\S]*?<\/q-select>/)[0]
    for (const atributo of ['use-input', 'hide-selected', 'fill-input', 'input-debounce="0"']) {
      assert.ok(select.includes(atributo), atributo)
    }
    assert.match(select, /@filter="filtrarEncargados"/)
    assert.match(select, /<template #no-option>[\s\S]*Sin coincidencias/)
    assert.match(select, /for="honorarios-filtro-encargado"/)
    assert.match(select, /<q-tooltip/)
    assert.match(pagina, /filtrarOpcionesPorTexto\(opcionesFiltroEncargado\.value, texto\)/)
  })

  it('la tabla aparece desde un ancho acotado (1240-1440 px)', () => {
    const pagina = leer('../src/pages/HonorariosPage.vue')
    const ancho = Number(pagina.match(/const ANCHO_MINIMO_TABLA = (\d+)/)[1])
    assert.ok(ancho >= 1240 && ancho <= 1440, `ANCHO_MINIMO_TABLA vale ${ancho}`)
  })

  it('«Encargado», «Cliente» y «Concepto» se recortan con «…» y muestran el texto completo en tooltip', () => {
    const mes = leer('../src/components/HonorariosMes.vue').replace(/\r\n/g, '\n')
    const celdaEncargado = mes.match(/#body-cell-encargado[\s\S]*?<\/template>/)[0]
    const celdaCliente = mes.match(/#body-cell-cliente[\s\S]*?<\/template>/)[0]
    const celdaConcepto = mes.match(/#body-cell-concepto[\s\S]*?<\/template>/)[0]
    assert.match(celdaEncargado, /honorarios-mes__recorte/)
    assert.match(celdaEncargado, /<q-tooltip/)
    assert.match(celdaCliente, /honorarios-mes__recorte/)
    assert.match(celdaCliente, /<(q-tooltip|tooltip-recortado)/)
    assert.match(celdaConcepto, /honorarios-mes__recorte/)
    assert.match(celdaConcepto, /<(q-tooltip|tooltip-recortado)/)
    assert.match(celdaConcepto, /Caso: /)
    assert.match(mes, /\.honorarios-mes__recorte\s*\{[^}]*text-overflow: ellipsis/)
    // El límite de ancho también vive en el bloque que recorta, sin depender de la celda.
    assert.match(
      mes,
      /\.honorarios-mes__celda-cliente \.honorarios-mes__recorte\s*\{[^}]*max-width: \d+px/,
    )
    assert.match(
      mes,
      /\.honorarios-mes__celda-encargado \.honorarios-mes__recorte\s*\{[^}]*max-width: \d+px/,
    )
    assert.match(mes, /\.honorarios-mes__linea \.honorarios-mes__recorte\s*\{[^}]*min-width: 0/)
  })
})

describe('rebanada 108: Cliente y Concepto separados y «Honorario total + IVA»', () => {
  const mes = leer('../src/components/HonorariosMes.vue').replace(/\r\n/g, '\n')
  const pagina = leer('../src/pages/HonorariosPage.vue').replace(/\r\n/g, '\n')

  it('ya no existe la columna «Cliente y concepto» ni «Honorarios» a secas', () => {
    assert.doesNotMatch(mes, /Cliente y concepto/)
    assert.doesNotMatch(mes, /label: 'Honorarios'/)
    assert.doesNotMatch(mes, /<dt>Honorarios<\/dt>/)
  })

  it('el resumen de totales en tarjetas y el del año usan «Honorario total + IVA»', () => {
    assert.match(mes, /<dt>Honorario total \+ IVA<\/dt>/)
    assert.match(pagina, /resumen-etiqueta">Honorario total \+ IVA</)
  })

  it('la fila de totales cubre todas las columnas', () => {
    const fila = mes.match(/#bottom-row[\s\S]*?<\/q-tr>/)[0]
    assert.match(fila, /<q-td colspan="3"/)
    const celdas = fila.match(/<q-td/g).length
    // título (colspan 3) + 6 cifras (total, 4 participaciones y tiempo) + 3 vacías (periodo, cobro y acciones)
    // = 10 celdas que cubren 3 + 9 = 12 columnas (109 agrega «Part. otros»; 110 agrega «Periodo»)
    assert.equal(celdas, 10)
    assert.equal((mes.match(/\n  \{ name: '|\n    name: '/g) || []).length, 12)
  })

  it('el título largo de la columna de total parte en dos líneas para no desbordar la tabla', () => {
    assert.match(mes, /headerClasses: 'honorarios-mes__encabezado-total'/)
    assert.match(mes, /th\.honorarios-mes__encabezado-total\)\s*\{[^}]*white-space: normal/)
  })
})

describe('rebanada 109: participaciones en porcentaje y «Part. otros»', () => {
  const mes = leer('../src/components/HonorariosMes.vue').replace(/\r\n/g, '\n')

  it('cada participación de la tabla muestra el porcentaje como cifra principal y debajo el monto', () => {
    for (const campo of ['encargado', 'equipo', 'alex', 'otros']) {
      assert.match(mes, new RegExp(`#body-cell-part_${campo}`), campo)
      assert.match(
        mes,
        new RegExp(
          `honorarios-mes__cifra">\\s*\\{\\{ formatearPorcentaje\\(props\\.row\\.pct_${campo}\\) \\}\\}\\s*</div>\\s*<div class="honorarios-mes__secundario">\\s*\\{\\{ formatearMonto\\(props\\.row\\.participacion_${campo}\\) \\}\\}`,
        ),
        campo,
      )
    }
    assert.match(mes, /\.honorarios-mes__secundario\s*\{[^}]*font-size/)
  })

  it('las tarjetas muestran las cuatro participaciones con su porcentaje y «Participación de otros»', () => {
    assert.match(mes, /<dt>Participación de otros<\/dt>/)
    for (const campo of ['encargado', 'equipo', 'alex', 'otros']) {
      assert.match(mes, new RegExp(`formatearPorcentaje\\(fila\\.pct_${campo}\\)`), campo)
    }
  })

  it('los totales (tabla y tarjetas) suman pesos de «otros» y su porcentaje sale del total (120), no de la API', () => {
    assert.equal((mes.match(/totales\?\.participacion_otros/g) || []).length, 2)
    assert.doesNotMatch(mes, /totales\?\.pct_/)
  })
})

describe('rebanada 120: porcentaje real en los totales del mes', () => {
  const mes = leer('../src/components/HonorariosMes.vue').replace(/\r\n/g, '\n')

  it('porcentajeDeTotal divide en centavos enteros y redondea a dos decimales (mitad hacia arriba)', async () => {
    const { porcentajeDeTotal } = await import('../src/utils/honorarios.js')
    assert.equal(porcentajeDeTotal('250.00', '1000.00'), '25.00')
    assert.equal(porcentajeDeTotal('1.00', '3.00'), '33.33')
    assert.equal(porcentajeDeTotal('2.00', '3.00'), '66.67')
    assert.equal(porcentajeDeTotal('0.00', '1500.00'), '0.00')
    assert.equal(porcentajeDeTotal('1500.00', '1500.00'), '100.00')
    // 9 dígitos: sin pérdida por flotante
    assert.equal(porcentajeDeTotal('987654321.00', '987654321.00'), '100.00')
    assert.equal(porcentajeDeTotal('123456789.01', '987654321.00'), '12.50')
  })

  it('con total en 0 o datos inválidos devuelve null (la pantalla muestra un guion)', async () => {
    const { porcentajeDeTotal, formatearPorcentaje } = await import('../src/utils/honorarios.js')
    assert.equal(porcentajeDeTotal('0.00', '0.00'), null)
    assert.equal(porcentajeDeTotal('10.00', '0.00'), null)
    assert.equal(porcentajeDeTotal(undefined, '10.00'), null)
    assert.equal(porcentajeDeTotal('10.00', undefined), null)
    assert.equal(porcentajeDeTotal('abc', '10.00'), null)
    assert.equal(formatearPorcentaje(porcentajeDeTotal('0.00', '0.00')), '—')
  })

  it('los totales de la tabla y de las tarjetas muestran el porcentaje real y debajo el monto', () => {
    for (const campo of ['encargado', 'equipo', 'alex', 'otros']) {
      const pct = `formatearPorcentaje\\(porcentajeTotal\\('${campo}'\\)\\)`
      const tabla = new RegExp(
        `honorarios-mes__cifra">\\s*\\{\\{\\s*${pct}\\s*\\}\\}\\s*<div class="honorarios-mes__secundario">\\s*\\{\\{\\s*formatearMonto\\(totales\\?\\.participacion_${campo}\\)\\s*\\}\\}`,
      )
      const tarjeta = new RegExp(
        `<dd class="honorarios-mes__cifra">\\s*\\{\\{\\s*${pct}\\s*\\}\\}\\s*<span class="honorarios-mes__secundario">\\s*\\{\\{\\s*formatearMonto\\(totales\\?\\.participacion_${campo}\\)\\s*\\}\\}`,
      )
      const filaTotales = mes.match(/<q-tr v-if="filas\.length > 0"[\s\S]*?<\/q-tr>/)[0]
      assert.match(filaTotales, tabla, `tabla ${campo}`)
      const tarjetas = mes.match(/<dl class="honorarios-mes__reparto">[\s\S]*?<\/dl>/g).at(-1)
      assert.match(tarjetas, tarjeta, `tarjeta ${campo}`)
    }
    // El helper calcula contra el total del mes: «porcentajeTotal» usa `totales`, no filas.
    assert.match(
      mes,
      /porcentajeDeTotal\(\s*props\.totales\?\.\[`participacion_\$\{campo\}`\],\s*props\.totales\?\.honorarios_total,?\s*\)/,
    )
  })
})
