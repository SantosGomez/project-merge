// Rebanada 155: tipo de motivo y reposición de horas en los permisos. Lógica pura y estructura (sin navegador).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  OPCIONES_MOTIVO,
  cuerpoDeSolicitud,
  etiquetaDeMotivo,
  formularioVacio,
  hayDatosSinGuardar,
  resumenDeReposicion,
  textoDeDuracion,
  validarFormularioPermiso,
} from '../src/modulos/rh/logica/solicitudes.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const HOY = new Date(2026, 11, 21)

const porHoras = (extra = {}) => ({
  ...formularioVacio(),
  modo: 'horas',
  fecha_inicio: '22-12-2026',
  hora_inicio: '09:00',
  hora_fin: '11:00',
  tipo_motivo: 'salud',
  motivo: 'Cita médica',
  ...extra,
})
const reponiendo = (extra = {}) =>
  porHoras({
    reponer: true,
    reposicion_fecha: '23-12-2026',
    reposicion_hora_inicio: '17:00',
    reposicion_hora_fin: '19:00',
    ...extra,
  })

describe('155: opciones y textos', () => {
  it('los cuatro motivos del pase en papel', () => {
    assert.deepEqual(
      OPCIONES_MOTIVO.map((o) => [o.value, o.label]),
      [
        ['personal', 'Personal'],
        ['salud', 'Salud'],
        ['particular', 'Particular'],
        ['comision', 'Comisión'],
      ],
    )
    assert.equal(etiquetaDeMotivo('comision'), 'Comisión')
    assert.equal(etiquetaDeMotivo(null), '')
    assert.equal(etiquetaDeMotivo(undefined), '')
  })

  it('calcula la duración entre dos horas, y nada si no se puede', () => {
    assert.equal(textoDeDuracion('09:00', '11:30'), '2 h 30 min')
    assert.equal(textoDeDuracion('09:00', '11:00'), '2 h')
    assert.equal(textoDeDuracion('09:15', '10:00'), '45 min')
    assert.equal(textoDeDuracion('11:00', '09:00'), '')
    assert.equal(textoDeDuracion('09:00', '09:00'), '')
    assert.equal(textoDeDuracion('9:', '11:00'), '')
    assert.equal(textoDeDuracion(null, null), '')
  })

  it('resume la reposición con fecha, horario y total; nada si no hay', () => {
    assert.equal(
      resumenDeReposicion({
        reposicion_fecha: '2026-12-23',
        reposicion_hora_inicio: '17:00',
        reposicion_hora_fin: '19:30',
      }),
      '23-12-2026 de 17:00 a 19:30 (2 h 30 min)',
    )
    assert.equal(resumenDeReposicion({ reposicion_fecha: null }), '')
    assert.equal(resumenDeReposicion({}), '')
  })
})

describe('155: formulario de permiso', () => {
  it('el motivo es obligatorio', () => {
    const r = validarFormularioPermiso(porHoras({ tipo_motivo: '' }), HOY)
    assert.equal(r.valido, false)
    assert.match(r.errores.tipo_motivo, /Elige el motivo/)
    assert.equal(cuerpoDeSolicitud(porHoras()).tipo_motivo, 'salud')
  })

  it('la reposición viaja con fecha AAAA-MM-DD y sus horas', () => {
    const r = validarFormularioPermiso(reponiendo(), HOY)
    assert.equal(r.valido, true)
    assert.equal(r.cuerpo.reposicion_fecha, '2026-12-23')
    assert.equal(r.cuerpo.reposicion_hora_inicio, '17:00')
    assert.equal(r.cuerpo.reposicion_hora_fin, '19:00')
  })

  it('sin el interruptor o en día completo no se envía ni se revisa la reposición', () => {
    for (const form of [
      reponiendo({ reponer: false, reposicion_fecha: 'x' }),
      reponiendo({ modo: 'dia', fecha_fin: '22-12-2026', reposicion_fecha: 'x' }),
    ]) {
      const r = validarFormularioPermiso(form, HOY)
      assert.equal(r.valido, true)
      assert.deepEqual(
        Object.keys(r.cuerpo).filter((c) => c.startsWith('reposicion')),
        [],
      )
    }
  })

  it('al reponer exige los tres campos, válidos y sin encimarse con el permiso', () => {
    const vacios = validarFormularioPermiso(porHoras({ reponer: true }), HOY)
    assert.ok(vacios.errores.reposicion_fecha)
    assert.ok(vacios.errores.reposicion_hora_inicio)
    assert.ok(vacios.errores.reposicion_hora_fin)

    const falsa = validarFormularioPermiso(reponiendo({ reposicion_fecha: '31-02-2027' }), HOY)
    assert.match(falsa.errores.reposicion_fecha, /día real/)
    const alReves = validarFormularioPermiso(reponiendo({ reposicion_hora_fin: '16:00' }), HOY)
    assert.match(alReves.errores.reposicion_hora_fin, /posterior/)

    const mismoDia = { reposicion_fecha: '22-12-2026' }
    const encimada = validarFormularioPermiso(
      reponiendo({ ...mismoDia, reposicion_hora_inicio: '10:00', reposicion_hora_fin: '12:00' }),
      HOY,
    )
    assert.match(encimada.errores.reposicion_hora_inicio, /enciman/)
    const contigua = validarFormularioPermiso(
      reponiendo({ ...mismoDia, reposicion_hora_inicio: '11:00', reposicion_hora_fin: '13:00' }),
      HOY,
    )
    assert.equal(contigua.valido, true)
  })

  it('el motivo y la reposición cuentan como datos sin guardar', () => {
    for (const cambio of [
      { tipo_motivo: 'personal' },
      { reponer: true },
      { reposicion_fecha: '23-12-2026' },
      { reposicion_hora_inicio: '17:00' },
      { reposicion_hora_fin: '18:00' },
    ]) {
      assert.equal(hayDatosSinGuardar({ ...formularioVacio(), ...cambio }), true)
    }
    assert.equal(hayDatosSinGuardar(formularioVacio()), false)
  })
})

describe('155: diálogo y ficha', () => {
  const dialogo = leer('../src/modulos/rh/components/SolicitudPermisoDialog.vue')
  const item = leer('../src/modulos/rh/components/SolicitudRhItem.vue')

  it('el diálogo tiene el selector de motivo, la descripción y la reposición con etiquetas', () => {
    assert.match(dialogo, /<label for="permiso-tipo-motivo"/)
    assert.match(dialogo, /:options="OPCIONES_MOTIVO"/)
    assert.match(dialogo, />Descripción/)
    assert.match(dialogo, /Tiempo de ausencia/)
    assert.match(dialogo, /label="Voy a reponer las horas"/)
    assert.match(dialogo, /Tiempo a reponer/)
  })

  it('la ficha muestra el motivo, la descripción y la reposición solo si existen', () => {
    assert.match(item, /v-if="motivoElegido"/)
    assert.match(item, /v-if="reposicion"/)
    assert.match(item, /Descripción/)
    assert.match(item, /textoDeDuracion/)
  })
})
