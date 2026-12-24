// Rebanada 152: los hallazgos medios (6 a 17) de la revisión de interfaz.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { textoDeSaldoAlAprobar } from '../src/modulos/rh/logica/vacaciones.js'

const leer = (ruta) => readFileSync(new URL(`../src/${ruta}`, import.meta.url), 'utf8')
const cumplimientos = leer('pages/CumplimientosPage.vue')
const equipo = leer('components/CumplimientosEquipo.vue')
const estilos = leer('css/app.scss')

describe('varias vistas', () => {
  it('6: `control-touch` da 44 px también a los botones redondos y densos', () => {
    assert.match(
      estilos,
      /\n\.q-btn--round\.control-touch \{\s+min-width: 44px;\s+min-height: 44px;/,
    )
  })

  it('16: los días de la semana de los calendarios se leen', () => {
    assert.match(
      estilos,
      /\.q-date \.q-date__calendar-weekdays > div \{\s+opacity: 1;\s+color: var\(--dg-texto-secundario\);/,
    )
  })
})

describe('Cumplimientos', () => {
  it('7: una cifra en cero no lleva el color de alerta', () => {
    assert.match(
      leer('components/CumplimientosTotales.vue'),
      /tarjeta\.valor > 0 \? `total-tarjeta--\$\{tarjeta\.clave\}` : ''/,
    )
  })

  it('10: en la tabla las acciones son iconos con el mismo texto en tooltip', () => {
    const acciones = cumplimientos.match(/col\.name === 'acciones'"[\s\S]*?<\/template>/)[0]
    assert.doesNotMatch(acciones, /\slabel=/)
    assert.match(acciones, /<q-tooltip>Elegir obligaciones<\/q-tooltip>/)
    assert.match(acciones, /<q-tooltip>Notificar por correo<\/q-tooltip>/)
    assert.equal(acciones.match(/:aria-label=/g).length, 2)
  })

  it('11: la tabla vacía ofrece quitar los filtros y la URL sigue al mes y al filtro', () => {
    assert.match(
      cumplimientos,
      /<template #no-data[\s\S]*?@click="quitarFiltros"[\s\S]*?<\/template>/,
    )
    for (const accion of ['irAPeriodo', 'quitarFiltros', 'alElegirOrden', 'alSeleccionarTarjeta']) {
      const cuerpo = cumplimientos.match(new RegExp(`const ${accion} = [\\s\\S]*?\\n}`))[0]
      assert.match(cuerpo, /actualizarUrl\(\)/, accion)
    }
  })

  it('17: sin correo, quien puede abre los clientes de Ajustes', () => {
    const aviso = leer('components/NotificarClienteDialog.vue')
    assert.match(aviso, /v-if="correos\.length === 0 && veClientesDeAjustes"/)
    assert.match(aviso, /name: 'ajustes', query: \{ tab: 'clientes' \}/)
    assert.match(aviso, /pestanasDeAjustes\(session\)\.clientes/)
  })
})

describe('Resumen del despacho', () => {
  it('8: en «Cumplimientos» no estorban las cifras ni el calendario de casos y auditorías', () => {
    const pagina = leer('pages/AdminDashboardPage.vue')
    assert.match(pagina, /!enModoDia\.value && pestana\.value === 'cumplimientos'/)
    assert.match(pagina.match(/<ResumenAtencion[\s\S]*?\/>/)[0], /v-show="!soloCumplimientos"/)
    assert.match(
      pagina.match(/<CalendarioAdministrador[\s\S]*?\/>/)[0],
      /v-show="!soloCumplimientos"/,
    )
  })

  it('9: filtrar o cambiar de página conserva la lista y avisa si falla', () => {
    assert.match(equipo, /const recargarLista = \(\) => cargar\(\{ enSilencio: true, mensajeFallo/)
    assert.match(equipo.match(/const filtrar = [\s\S]*?\n}/)[0], /recargarLista\(\)/)
    assert.match(equipo, /@update:model-value="recargarLista\(\)"/)
  })
})

describe('Recursos Humanos', () => {
  const ajustes = leer('modulos/rh/pages/VacacionesAjustesPage.vue')
  const incapacidades = leer('modulos/rh/pages/IncapacidadesPage.vue')
  const mias = leer('modulos/rh/pages/MisSolicitudesPage.vue')
  const aprobaciones = leer('modulos/rh/pages/AprobacionesPage.vue')

  it('12: los nombres recortados se pueden leer completos', () => {
    for (const pagina of [ajustes, incapacidades]) {
      assert.match(pagina, /rh-tabla__recortado[\s\S]{0,120}<TooltipRecortado>/)
      const celular = pagina.slice(pagina.indexOf('@media (max-width: 599px)'))
      assert.match(celular, /\.rh-tabla__recortado \{[^}]*white-space: normal;/)
    }
    assert.match(
      leer('modulos/rh/components/AusenciaBloque.vue'),
      /\.ausencia--compacta \.ausencia__nombre \{[^}]*white-space: normal;/,
    )
  })

  it('13: los días de otra persona dicen «Le corresponden»', () => {
    assert.match(ajustes, /label: 'Le corresponden'/)
    assert.doesNotMatch(ajustes, /Te corresponden/)
  })

  it('14: si falla el saldo, «Pedir vacaciones» sigue ahí y explica por qué no se puede', () => {
    assert.match(mias, /:disable="!saldo\?\.fecha_ingreso"/)
    assert.match(mias, /no está disponible porque no pudimos consultar tu saldo/)
  })

  it('15: el saldo al aprobar nunca promete días que no hay', () => {
    const texto = (disponibles, fecha_ingreso = '2020-01-01') =>
      textoDeSaldoAlAprobar({ disponibles, fecha_ingreso })
    assert.match(texto(1), /le quedan 1 día hábil de vacaciones/)
    assert.match(texto(0), /le quedan 0 días hábiles/)
    assert.match(texto(-3), /No se puede aprobar: .* por 3 días hábiles\./)
    assert.match(texto(-5, null), /No se puede aprobar: falta capturar su fecha de ingreso/)
    assert.equal(textoDeSaldoAlAprobar(undefined), '')
  })

  it('15: RH ve el saldo y el calendario del mes antes de resolver, según sus permisos', () => {
    assert.match(aprobaciones, /nivelEn\(session, 'rh', 'vacaciones_ajustes'\) !== 'sin_acceso'/)
    assert.match(aprobaciones, /nivelEn\(session, 'rh', 'calendario_ausencias'\) !== 'sin_acceso'/)
    assert.match(aprobaciones, /name: 'rh-calendario-ausencias'/)
    assert.match(leer('modulos/rh/pages/CalendarioAusenciasPage.vue'), /route\.query\.mes/)
  })
})
