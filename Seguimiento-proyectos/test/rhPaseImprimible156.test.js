// Rebanada 156: el pase de salida en PDF. Lógica pura y estructura del componente (sin navegador).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { datosDelPase, puedeDescargarPase } from '../src/modulos/rh/logica/pase.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const permiso = (extra = {}) => ({
  id: 9,
  tipo: 'permiso',
  estado: 'aprobada',
  nombre_solicitante: 'Ana Pérez',
  area: 'Contabilidad',
  fecha_inicio: '2026-12-23',
  fecha_fin: '2026-12-23',
  hora_inicio: '09:00',
  hora_fin: '11:30',
  tipo_motivo: 'salud',
  motivo: 'Cita médica',
  reposicion_fecha: null,
  reposicion_hora_inicio: null,
  reposicion_hora_fin: null,
  creado_en: '2026-12-21 10:00:00',
  nombre_encargado: 'Lucía',
  encargado_resuelto_en: '2026-12-21 12:00:00',
  nombre_resuelto_por: 'Marta',
  resuelto_en: '2026-12-22 08:00:00',
  ...extra,
})

describe('156: cuándo se descarga el pase', () => {
  it('solo en permisos aprobados, no en vacaciones', () => {
    assert.equal(puedeDescargarPase(permiso()), true)
    assert.equal(puedeDescargarPase(permiso({ estado: 'pendiente' })), false)
    assert.equal(puedeDescargarPase(permiso({ estado: 'cancelada' })), false)
    assert.equal(puedeDescargarPase(permiso({ tipo: 'vacaciones' })), false)
  })
})

describe('156: datos del pase', () => {
  it('lleva los datos en el orden del papel', () => {
    const d = datosDelPase(permiso())
    assert.equal(d.nombre, 'Ana Pérez')
    assert.equal(d.fecha, '23-12-2026')
    assert.equal(d.area, 'Contabilidad')
    assert.equal(d.horaSalida, '09:00')
    assert.equal(d.horaRetorno, '11:30')
    assert.equal(d.tiempoAusencia, '2 h 30 min')
    assert.deepEqual(
      d.motivos.map((m) => [m.etiqueta, m.elegido]),
      [
        ['Personal', false],
        ['Salud', true],
        ['Particular', false],
        ['Comisión', false],
      ],
    )
    assert.equal(d.descripcion, 'Cita médica')
    assert.equal(d.reposicion, null)
  })

  it('las tres firmas dicen lo que consta en el sistema', () => {
    assert.deepEqual(datosDelPase(permiso()).firmas, [
      { titulo: 'Empleado', constancia: 'Solicitada el 21-12-2026' },
      { titulo: 'Encargado de área', constancia: 'Autorizada por Lucía el 21-12-2026' },
      { titulo: 'Encargado de RRHH', constancia: 'Autorizada por Marta el 22-12-2026' },
    ])
    const sin = datosDelPase(permiso({ nombre_encargado: null, encargado_resuelto_en: null }))
    assert.equal(sin.firmas[1].constancia, '')
  })

  it('en día completo dice «Día completo» y el periodo; lo vacío sale como «—»', () => {
    const d = datosDelPase(
      permiso({
        fecha_fin: '2026-12-24',
        hora_inicio: null,
        hora_fin: null,
        area: null,
        motivo: '',
        tipo_motivo: null,
      }),
    )
    assert.equal(d.tiempoAusencia, 'Día completo')
    assert.equal(d.fecha, '23-12-2026 al 24-12-2026')
    assert.equal(d.horaSalida, '—')
    assert.equal(d.horaRetorno, '—')
    assert.equal(d.area, '—')
    assert.equal(d.descripcion, '—')
    assert.equal(
      d.motivos.some((m) => m.elegido),
      false,
    )
  })

  it('la reposición lleva fecha, horario y total', () => {
    const d = datosDelPase(
      permiso({
        reposicion_fecha: '2026-12-28',
        reposicion_hora_inicio: '17:00',
        reposicion_hora_fin: '19:30',
      }),
    )
    assert.deepEqual(d.reposicion, {
      fecha: '28-12-2026',
      horario: 'de 17:00 a 19:30',
      total: '2 h 30 min',
    })
  })
})

describe('156: componente e integración', () => {
  const pase = leer('../src/modulos/rh/components/PaseSalidaImprimir.vue')
  const item = leer('../src/modulos/rh/components/SolicitudRhItem.vue')

  it('usa html2pdf estático, tamaño carta y el logo, y monta la hoja solo con el pase cargado', () => {
    assert.match(pase, /^import html2pdf from 'html2pdf\.js'/m)
    assert.doesNotMatch(pase, /await import\(/)
    assert.match(pase, /format: 'letter'/)
    assert.match(pase, /logos\/PNG\/DELGROW_LOGO-OF\.png/)
    assert.match(pase, /<div v-else-if="datos" ref="hoja" class="pase">/)
    assert.match(pase, /label="Ver pase"/)
    assert.match(pase, />Pase de salida</)
    assert.doesNotMatch(pase, /#[0-9a-fA-F]{3,8}\b/)
  })

  it('la ficha ofrece el pase en los permisos aprobados', () => {
    assert.match(item, /<PaseSalidaImprimir v-if="conPase"/)
    assert.match(item, /puedeDescargarPase/)
  })
})
