// Rebanada 161: «Ver pase» con las firmas, guardado en el sistema. Lógica pura, servicio y estructura (sin navegador).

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
  nombre_encargado: 'Lucía (nombre nuevo)',
  encargado_resuelto_en: '2026-12-21 12:00:00',
  nombre_resuelto_por: 'Marta',
  resuelto_en: '2026-12-22 08:00:00',
  firmas: [
    { paso: 'empleado', nombre: 'Ana Pérez', firmado_en: '2026-12-21 10:00:00', imagen: 'data:1' },
    { paso: 'encargado', nombre: 'Lucía', firmado_en: '2026-12-21 12:00:00', imagen: 'data:2' },
  ],
  ...extra,
})

describe('161: datos del pase guardado', () => {
  it('pone cada firma en su línea, con quién y cuándo firmó; sin firma queda como antes', () => {
    const d = datosDelPase(pase())
    assert.equal(d.nombre, 'Ana Pérez')
    assert.deepEqual(d.firmas, [
      {
        titulo: 'Empleado',
        constancia: 'Solicitada por Ana Pérez el 21-12-2026',
        imagen: 'data:1',
      },
      {
        titulo: 'Encargado de área',
        constancia: 'Autorizada por Lucía el 21-12-2026',
        imagen: 'data:2',
      },
      { titulo: 'Encargado de RRHH', constancia: 'Autorizada por Marta el 22-12-2026' },
    ])
  })

  it('el encargado que también es RH sale en los dos espacios', () => {
    const rh = { paso: 'rh', nombre: 'Lucía', firmado_en: '2026-12-21 12:00:00', imagen: 'data:2' }
    const d = datosDelPase(pase({ firmas: [...pase().firmas, rh] }))
    assert.deepEqual(
      d.firmas.slice(1).map((f) => f.imagen),
      ['data:2', 'data:2'],
    )
  })
})

describe('161: servicio', () => {
  it('pide el pase de una solicitud y rechaza una respuesta sin firmas', async () => {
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

  it('pide las firmas solo al abrirlo, con carga, error y «Reintentar»', () => {
    assert.match(componente, /label="Ver pase"/)
    assert.doesNotMatch(componente, /Descargar pase/)
    assert.match(componente, /<q-dialog/)
    assert.match(componente, /const abrir = \(\) => \{[^}]*cargar\(\)/s)
    assert.doesNotMatch(componente, /onMounted|immediate: true/)
    assert.match(componente, /<q-spinner/)
    assert.match(componente, /role="alert"/)
    assert.match(componente, /label="Reintentar"/)
    assert.match(componente, /label="Descargar"/)
  })

  it('la firma conserva su proporción sin `object-fit` y entra completa en el PDF', () => {
    assert.match(componente, /<img[^>]*:src="firma\.imagen"/)
    assert.doesNotMatch(componente, /object-fit\s*:/)
    assert.match(
      componente,
      /\.pase__trazo\s*\{[^}]*max-width: 100%;[^}]*max-height:[^}]*width: auto;[^}]*height: auto;/s,
    )
    assert.match(componente, /\.decode/)
  })
})
