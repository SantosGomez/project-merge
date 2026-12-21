import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { crearRhService } from '../src/services/rhService.js'
import {
  contarDiasHabiles,
  diasHabilesDelFormulario,
  errorDeDiasDeTramo,
  etiquetaDeTramo,
  etiquetaTipoSolicitud,
  fechaMinimaDeVacaciones,
  formularioVacacionesVacio,
  hayDatosSinGuardarVacaciones,
  resumenEnVivo,
  textoAniosCumplidos,
  textoDiasHabiles,
  textoProximoAniversario,
  validarFechaIngreso,
  validarFormularioVacaciones,
} from '../src/modulos/rh/logica/vacaciones.js'

/** Rebanada 141: lógica de vacaciones, servicio y estructura de las pantallas. */
const requerir = createRequire(import.meta.url)
const ruta = (r) => fileURLToPath(new URL(r, import.meta.url))
const leer = (r) => readFileSync(ruta(r), 'utf8')
const HOY = new Date(2026, 11, 21)

describe('141: lógica de días hábiles', () => {
  it('cuenta de lunes a viernes, cruzando fines de semana', () => {
    assert.equal(contarDiasHabiles('2026-12-21', '2026-12-21'), 1)
    assert.equal(contarDiasHabiles('2026-12-26', '2026-12-27'), 0)
    assert.equal(contarDiasHabiles('2026-12-18', '2026-12-22'), 3)
    assert.equal(contarDiasHabiles('2026-12-21', '2027-01-01'), 10)
    assert.equal(contarDiasHabiles('2026-12-22', '2026-12-21'), 0)
  })

  it('coincide con el del backend en muchos rangos', () => {
    const backend = requerir('../../Backend/src/utils/rhVacaciones.js')
    for (let desde = 0; desde < 40; desde += 3) {
      for (let largo = 0; largo < 20; largo += 1) {
        const a = new Date(2026, 10, 25 + desde)
        const b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + largo)
        const iso = (f) =>
          `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`
        assert.equal(contarDiasHabiles(iso(a), iso(b)), backend.contarDiasHabiles(a, b))
      }
    }
  })

  it('textos en singular y plural', () => {
    assert.equal(textoDiasHabiles(1), '1 día hábil')
    assert.equal(textoDiasHabiles(5), '5 días hábiles')
    assert.equal(textoAniosCumplidos(0), 'Sin años cumplidos')
    assert.equal(textoAniosCumplidos(1), '1 año cumplido')
    assert.equal(textoAniosCumplidos(5), '5 años cumplidos')
    assert.equal(etiquetaTipoSolicitud('vacaciones'), 'Vacaciones')
    assert.equal(etiquetaTipoSolicitud('permiso'), 'Permiso')
    assert.equal(
      textoProximoAniversario({ proximo_aniversario: { fecha: '2027-06-15', dias: 22 } }),
      'Tu próximo aniversario es el 15-06-2027: traerá 22 días.',
    )
    assert.equal(textoProximoAniversario({ proximo_aniversario: null }), '')
  })
})

describe('141: texto en vivo y validación', () => {
  const form = (inicio, fin, motivo = '') => ({ fecha_inicio: inicio, fecha_fin: fin, motivo })

  it('dice cuántos días son y cuántos quedarían', () => {
    assert.equal(diasHabilesDelFormulario(form('28-12-2026', '01-01-2027')), 5)
    assert.deepEqual(resumenEnVivo(form('28-12-2026', '01-01-2027'), 12), {
      texto: 'Son 5 días hábiles. Te quedarían 7 disponibles.',
      excede: false,
    })
    assert.deepEqual(resumenEnVivo(form('28-12-2026', '28-12-2026'), 1), {
      texto: 'Son 1 día hábil. Te quedarían 0 disponibles.',
      excede: false,
    })
  })

  it('bloquea con texto claro si excede o no hay día hábil, y calla si faltan fechas', () => {
    const excede = resumenEnVivo(form('28-12-2026', '01-01-2027'), 3)
    assert.equal(excede.excede, true)
    assert.match(excede.texto, /Son 5 días hábiles y solo tienes 3 disponibles/)
    assert.match(resumenEnVivo(form('26-12-2026', '27-12-2026'), 10).texto, /ningún día hábil/)
    assert.deepEqual(resumenEnVivo(form('', ''), 10), { texto: '', excede: false })
    assert.deepEqual(resumenEnVivo(form('28-12-2026', '20-12-2026'), 10), {
      texto: '',
      excede: false,
    })
  })

  it('arma el cuerpo con fechas AAAA-MM-DD y el motivo recortado', () => {
    const r = validarFormularioVacaciones(form('28-12-2026', '30-12-2026', '  Viaje '), 12, HOY)
    assert.equal(r.valido, true)
    assert.deepEqual(r.cuerpo, {
      tipo: 'vacaciones',
      fecha_inicio: '2026-12-28',
      fecha_fin: '2026-12-30',
      motivo: 'Viaje',
    })
  })

  it('rechaza fechas vacías, fin anterior, muy atrás, sin día hábil, saldo y motivo largo', () => {
    assert.ok(validarFormularioVacaciones(form('', ''), 12, HOY).errores.fecha_inicio)
    assert.ok(validarFormularioVacaciones(form('28-12-2026', ''), 12, HOY).errores.fecha_fin)
    assert.match(
      validarFormularioVacaciones(form('30-12-2026', '28-12-2026'), 12, HOY).errores.fecha_fin,
      /igual o posterior/,
    )
    assert.match(
      validarFormularioVacaciones(form('01-10-2026', '02-10-2026'), 12, HOY).errores.fecha_inicio,
      /más de 30 días/,
    )
    assert.match(
      validarFormularioVacaciones(form('26-12-2026', '27-12-2026'), 12, HOY).errores.fecha_fin,
      /ningún día hábil/,
    )
    assert.match(
      validarFormularioVacaciones(form('28-12-2026', '01-01-2027'), 4, HOY).errores.fecha_fin,
      /solo tienes 4 disponibles/,
    )
    assert.ok(
      validarFormularioVacaciones(form('28-12-2026', '28-12-2026', 'x'.repeat(501)), 12, HOY)
        .errores.motivo,
    )
  })

  it('el motivo es opcional y detecta datos sin guardar', () => {
    assert.equal(
      validarFormularioVacaciones(form('28-12-2026', '28-12-2026'), 12, HOY).valido,
      true,
    )
    assert.equal(hayDatosSinGuardarVacaciones(formularioVacacionesVacio()), false)
    assert.equal(
      hayDatosSinGuardarVacaciones({ ...formularioVacacionesVacio(), motivo: '   ' }),
      false,
    )
    assert.equal(
      hayDatosSinGuardarVacaciones({ ...formularioVacacionesVacio(), fecha_inicio: '1' }),
      true,
    )
    assert.equal(fechaMinimaDeVacaciones(HOY), '2026-11-21')
  })
})

describe('141: fecha de ingreso', () => {
  it('acepta una fecha real pasada y la pasa a AAAA-MM-DD; vacía la borra', () => {
    assert.deepEqual(validarFechaIngreso('15-03-2021', HOY), {
      valido: true,
      error: '',
      fecha: '2021-03-15',
    })
    assert.deepEqual(validarFechaIngreso('21-12-2026', HOY), {
      valido: true,
      error: '',
      fecha: '2026-12-21',
    })
    assert.deepEqual(validarFechaIngreso('  ', HOY), { valido: true, error: '', fecha: null })
  })
  it('rechaza formato, día inexistente, futura y anterior a 1950', () => {
    assert.match(validarFechaIngreso('15/03/2021', HOY).error, /DD-MM-AAAA/)
    assert.match(validarFechaIngreso('31-02-2021', HOY).error, /DD-MM-AAAA/)
    assert.match(validarFechaIngreso('22-12-2026', HOY).error, /futura/)
    assert.match(validarFechaIngreso('31-12-1949', HOY).error, /1950/)
  })
})

describe('141: política de días por antigüedad', () => {
  const politica = [1, 2, 6, 11, 31].map((anios_desde) => ({ anios_desde }))
  it('describe cada tramo en años', () => {
    assert.equal(etiquetaDeTramo(politica, 0), '1 año')
    assert.equal(etiquetaDeTramo(politica, 1), '2 a 5 años')
    assert.equal(etiquetaDeTramo(politica, 2), '6 a 10 años')
    assert.equal(etiquetaDeTramo(politica, 4), '31 años o más')
    assert.equal(etiquetaDeTramo([{ anios_desde: 2 }, { anios_desde: 3 }], 0), '2 años')
  })
  it('valida los días: entero, mínimo de ley y máximo de 60', () => {
    assert.equal(errorDeDiasDeTramo('22', 22), '')
    assert.equal(errorDeDiasDeTramo(60, 22), '')
    assert.match(errorDeDiasDeTramo('21', 22), /mínimo 22 días/)
    assert.match(errorDeDiasDeTramo('61', 22), /máximo es 60/)
    assert.match(errorDeDiasDeTramo('', 22), /número entero/)
    assert.match(errorDeDiasDeTramo('22.5', 22), /número entero/)
    assert.match(errorDeDiasDeTramo('-3', 22), /número entero/)
  })
})

describe('141: servicio', () => {
  const apiFalsa = (respuestas = {}) => {
    const llamadas = []
    const responder =
      (metodo) =>
      async (url, ...resto) => {
        llamadas.push({ metodo, url, resto })
        return { data: respuestas[`${metodo} ${url}`] }
      }
    return { llamadas, get: responder('GET'), post: responder('POST'), patch: responder('PATCH') }
  }

  it('lee el saldo, los empleados y la política y guarda ingreso y tramos', async () => {
    const api = apiFalsa({
      'GET /rh/vacaciones/saldo': { saldo: { disponibles: 5 } },
      'GET /rh/vacaciones/empleados': { empleados: [{ id: 1 }] },
      'PATCH /rh/vacaciones/empleados/7/ingreso': { ok: true, fecha_ingreso: '2020-01-02' },
      'GET /rh/vacaciones/politica': { politica: [{ anios_desde: 1, dias: 12, minimo_ley: 12 }] },
      'PATCH /rh/vacaciones/politica/6': { ok: true, anios_desde: 6, dias: 23 },
    })
    const rh = crearRhService({ api })
    assert.deepEqual(await rh.obtenerSaldo(), { disponibles: 5 })
    assert.deepEqual(await rh.listarEmpleados(), [{ id: 1 }])
    await rh.fijarIngreso(7, '2020-01-02')
    assert.deepEqual(api.llamadas.at(-1).resto[0], { fecha_ingreso: '2020-01-02' })
    assert.equal((await rh.listarPolitica()).length, 1)
    await rh.fijarTramo(6, 23)
    assert.deepEqual(api.llamadas.at(-1).resto[0], { dias: 23 })
  })

  it('una respuesta inesperada lanza un error en español', async () => {
    const rh = crearRhService({ api: apiFalsa({ 'GET /rh/vacaciones/saldo': {} }) })
    await assert.rejects(
      () => rh.obtenerSaldo(),
      (e) => typeof e.mensaje === 'string',
    )
  })
})

describe('141: pantallas', () => {
  const mis = leer('../src/modulos/rh/pages/MisSolicitudesPage.vue')
  const ajustes = leer('../src/modulos/rh/pages/VacacionesAjustesPage.vue')
  const item = leer('../src/modulos/rh/components/SolicitudRhItem.vue')
  const dialogo = leer('../src/modulos/rh/components/SolicitudVacacionesDialog.vue')
  const ingreso = leer('../src/modulos/rh/components/FechaIngresoDialog.vue')
  const tarjeta = leer('../src/modulos/rh/components/SaldoVacacionesCard.vue')

  it('Ajustes de vacaciones ya no es «pronto»; Incapacidades y Calendario siguen igual', () => {
    assert.doesNotMatch(ajustes, /SeccionPronto/)
    for (const nombre of ['IncapacidadesPage', 'CalendarioAusenciasPage']) {
      assert.match(leer(`../src/modulos/rh/pages/${nombre}.vue`), /<SeccionPronto/, nombre)
    }
  })

  it('Mis solicitudes tiene la tarjeta de saldo y «Pedir vacaciones»', () => {
    assert.match(mis, /<SaldoVacacionesCard/)
    assert.match(mis, /label="Pedir vacaciones"/)
    assert.match(mis, /<SolicitudVacacionesDialog/)
    assert.match(mis, /obtenerSaldo/)
    assert.match(tarjeta, /RH aún no captura tu fecha de ingreso/)
    assert.match(tarjeta, /AVISO_DIAS_HABILES/)
    for (const texto of ['Te corresponden', 'Tomadas', 'Pendientes', 'Disponibles']) {
      assert.match(tarjeta, new RegExp(texto), texto)
    }
    assert.match(tarjeta, /<q-card/)
  })

  it('el diálogo muestra el cálculo en vivo y sigue el patrón de formularios', () => {
    assert.match(dialogo, /resumenEnVivo/)
    assert.match(dialogo, /hayDatosSinGuardarVacaciones/)
    assert.match(dialogo, /:persistent=/)
    assert.match(dialogo, /@shake=/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /enfocarPrimerError/)
    assert.match(dialogo, /:for="`vacaciones-\$\{campo\.id\}`"/)
    assert.match(dialogo, /id: 'fecha-inicio'/)
    assert.match(dialogo, /for="vacaciones-motivo"/)
    assert.match(dialogo, /aria-hidden="true"/)
    assert.doesNotMatch(dialogo, /#[0-9a-fA-F]{3,8}\b/)
  })

  it('la lista dice «Vacaciones» y los días hábiles', () => {
    assert.match(item, /etiquetaTipoSolicitud/)
    assert.match(item, /textoDiasHabiles/)
    assert.match(item, /Vacaciones/)
  })

  it('Ajustes tiene las dos pestañas, QTable sin desborde y recarga en silencio', () => {
    assert.match(ajustes, /label="Fecha de ingreso"/)
    assert.match(ajustes, /label="Días por antigüedad"/)
    assert.match(ajustes, /<q-table/)
    assert.match(ajustes, /no-data-label/)
    assert.match(ajustes, /no-results-label/)
    assert.match(ajustes, /visibilitychange/)
    assert.match(ajustes, /nivelEn\(session, 'rh', 'vacaciones_ajustes'\)/)
    assert.match(ajustes, /No se descuentan días festivos|AVISO_DIAS_HABILES/)
    assert.doesNotMatch(ajustes, /#[0-9a-fA-F]{3,8}\b/)
    assert.match(ingreso, /DD-MM-AAAA/)
    assert.match(ingreso, /:persistent=/)
  })

  it('los componentes existen', () => {
    for (const a of ['SolicitudVacacionesDialog', 'FechaIngresoDialog', 'SaldoVacacionesCard']) {
      assert.ok(existsSync(ruta(`../src/modulos/rh/components/${a}.vue`)), a)
    }
  })
})
