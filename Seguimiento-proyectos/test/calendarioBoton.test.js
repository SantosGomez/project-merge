// Rebanada 89: el disparador de un calendario u hora es un `q-btn` real (Enter y Espacio lo abren),
// no un `q-icon` con role="button".
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = fileURLToPath(new URL('../src', import.meta.url))

function vueDe(carpeta) {
  const salida = []
  for (const nombre of readdirSync(carpeta)) {
    const ruta = join(carpeta, nombre)
    if (statSync(ruta).isDirectory()) salida.push(...vueDe(ruta))
    else if (nombre.endsWith('.vue')) salida.push(ruta)
  }
  return salida
}

const archivos = vueDe(raiz).map((ruta) => ({
  nombre: relative(raiz, ruta).replaceAll('\\', '/'),
  fuente: readFileSync(ruta, 'utf8'),
}))

// Bloques `<q-icon ...> ... </q-icon>` (los que llevan hijos) de un archivo.
function iconosConHijos(fuente) {
  return [...fuente.matchAll(/<q-icon\b[^>]*[^/]>[\s\S]*?<\/q-icon>/g)].map((m) => m[0])
}

const CON_CALENDARIO = [
  ['components/AuditoriaFormDialog.vue', 1],
  ['components/BitacoraAuditoria.vue', 1],
  ['components/CaseFormDialog.vue', 2],
  ['components/HonorarioCobroDialog.vue', 1],
  ['components/HonorarioFormDialog.vue', 1],
  ['components/InformesActividades.vue', 2],
  ['components/JornadaFormDialog.vue', 1],
  ['components/JuntaFormDialog.vue', 2],
]

describe('botón de calendario accesible', () => {
  it('ningún q-icon con role="button" abre un q-popup-proxy', () => {
    for (const { nombre, fuente } of archivos) {
      for (const bloque of iconosConHijos(fuente)) {
        assert.ok(
          !(/role="button"/.test(bloque) && /<q-popup-proxy/.test(bloque)),
          `${nombre}: el calendario debe abrirse desde un q-btn, no desde un q-icon`,
        )
      }
    }
  })

  for (const [nombre, cantidad] of CON_CALENDARIO) {
    it(`${nombre}: ${cantidad} q-btn con aria-label, tooltip y popup`, () => {
      const fuente = archivos.find((a) => a.nombre === nombre).fuente
      const botones = [
        ...fuente.matchAll(
          /<q-btn\b(?=[^>]*\bflat\b)(?=[^>]*\bround\b)(?=[^>]*\bdense\b)[^>]*aria-label[^>]*>[\s\S]*?<q-popup-proxy[\s\S]*?<\/q-btn>/g,
        ),
      ].map((m) => m[0])
      assert.equal(botones.length, cantidad)
      for (const boton of botones) {
        assert.match(boton, /<q-tooltip/)
        assert.match(boton, /:transition-duration="180"/)
        assert.match(boton, /<q-(date|time)\b/)
      }
    })
  }
})
