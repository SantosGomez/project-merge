// Rebanadas 161 y 162: «Ver pase», guardado en el sistema. Lógica pura, servicio y estructura (sin navegador).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { datosDelPase } from '../src/modulos/rh/logica/pase.js'
import { crearRhService } from '../src/services/rhService.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

// Como lo devuelve GET /rh/solicitudes/:id/pase: `nombre` y `area` son los guardados al aprobarse.
const pase = (extra = {}) => ({
  id: 9,
  tipo: 'permiso',
  estado: 'aprobada',
  nombre: 'Ana Pérez',
  area: 'Contabilidad',
  fecha_inicio: '2026-12-23',
  fecha_fin: '2026-12-23',
  hora_inicio: null,
  hora_fin: null,
  motivo: 'Cita médica',
  creado_en: '2026-12-21 10:00:00',
  nombre_encargado: 'Lucía',
  encargado_resuelto_en: '2026-12-21 12:00:00',
  nombre_resuelto_por: 'Marta',
  resuelto_en: '2026-12-22 08:00:00',
  ...extra,
})

describe('161: datos del pase guardado', () => {
  it('usa el nombre guardado y dice en cada línea lo que consta en el sistema', () => {
    const d = datosDelPase(pase())
    assert.equal(d.nombre, 'Ana Pérez')
    assert.deepEqual(d.firmas, [
      { titulo: 'Empleado', constancia: 'Solicitada el 21-12-2026' },
      { titulo: 'Encargado de área', constancia: 'Autorizada por Lucía el 21-12-2026' },
      { titulo: 'Encargado de RRHH', constancia: 'Autorizada por Marta el 22-12-2026' },
    ])
  })
})

describe('161: servicio', () => {
  it('pide el pase de una solicitud y rechaza una respuesta sin solicitud', async () => {
    const rutas = []
    let respuesta = { pase: pase() }
    const servicio = crearRhService({
      api: {
        get: async (ruta) => {
          rutas.push(ruta)
          return { data: respuesta }
        },
      },
    })
    assert.equal((await servicio.obtenerPase(9)).nombre, 'Ana Pérez')
    assert.deepEqual(rutas, ['/rh/solicitudes/9/pase'])
    respuesta = { pase: {} }
    await assert.rejects(servicio.obtenerPase(9))
  })
})

describe('161: diálogo «Ver pase»', () => {
  const componente = leer('../src/modulos/rh/components/PaseSalidaImprimir.vue')

  it('pide el pase solo al abrirlo, con carga, error y «Reintentar»', () => {
    assert.match(componente, /label="Ver pase"/)
    assert.doesNotMatch(componente, /Descargar pase/)
    assert.match(componente, /<q-dialog/)
    assert.match(componente, /const abrir = \(\) => \{[^}]*cargar\(\)/s)
    assert.doesNotMatch(componente, /onMounted|immediate: true/)
    assert.match(componente, /<q-spinner/)
    assert.match(componente, /role="alert"/)
    assert.match(componente, /label="Reintentar"/)
    assert.match(componente, /label="Descargar PDF"/)
  })
})
