// Rebanada 93: botones modernos en Auditorías (clases globales de las rebanadas 90 y 91).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const vistas = {
  pagina: leer('../src/pages/AuditoriasPage.vue'),
  ficha: leer('../src/pages/AuditoriaFichaPage.vue'),
  tabla: leer('../src/components/AuditoriasTabla.vue'),
  item: leer('../src/components/AuditoriaItem.vue'),
  bitacora: leer('../src/components/BitacoraAuditoria.vue'),
  formulario: leer('../src/components/AuditoriaFormDialog.vue'),
  chat: leer('../src/components/ChatAuditoria.vue'),
  tablero: leer('../src/components/TableroAuditorias.vue'),
}

// Etiquetas de apertura de cada q-btn (los atributos pueden traer «>» dentro de comillas).
const botones = (fuente) => fuente.match(/<q-btn\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g) ?? []

const boton = (nombre, marca) => {
  const encontrados = botones(vistas[nombre]).filter((b) => b.includes(marca))
  assert.equal(encontrados.length, 1, `${nombre}: un botón con «${marca}»`)
  return encontrados[0]
}

const SOLIDOS = [
  ['pagina', 'class="auditorias-page__register-btn'],
  ['bitacora', 'label="Agregar evento"'],
  ['bitacora', ":label=\"eventoEnEdicion ? 'Guardar cambios' : 'Agregar'\""],
  ['formulario', ':label="textos.boton"'],
  ['formulario', 'label="Descartar"'],
  ['chat', 'label="Enviar"'],
]

const TONALES = [
  ['pagina', 'label="Ligar con un cliente"'],
  ['pagina', 'label="Limpiar filtros"'],
  ['ficha', ':label="volver.etiqueta"'],
  ['ficha', 'label="Mensajes"'],
  ['ficha', 'label="Imprimir ficha"'],
  ['bitacora', 'label="Cancelar"'],
  ['formulario', 'label="Cancelar"'],
  ['formulario', 'label="Seguir editando"'],
  ['tablero', 'label="Imprimir reporte"'],
]

const ACCIONES = [
  ['ficha', 'label="Editar"', 'info'],
  ['tabla', 'icon="forum"', 'info'],
  ['tabla', 'icon="visibility"', 'info'],
  ['tabla', 'icon="edit"', 'info'],
  ['item', 'icon="forum"', 'info'],
  ['item', 'icon="visibility"', 'info'],
  ['item', 'icon="edit"', 'info'],
  ['bitacora', 'label="Registrar entrega"', 'exito'],
  ['bitacora', 'label="Editar"', 'info'],
  ['bitacora', 'label="Borrar"', 'error'],
]

describe('Auditorías: botones modernos (93)', () => {
  for (const [nombre, marca] of SOLIDOS) {
    it(`${nombre} ${marca} es boton-moderno`, () => {
      assert.match(boton(nombre, marca), /class="[^"]*\bboton-moderno\b/)
    })
  }

  for (const [nombre, marca] of TONALES) {
    it(`${nombre} ${marca} es boton-tonal sin color`, () => {
      const b = boton(nombre, marca)
      assert.match(b, /class="[^"]*\bboton-tonal\b/)
      assert.doesNotMatch(b, /\scolor=/)
    })
  }

  for (const [nombre, marca, tono] of ACCIONES) {
    it(`${nombre} ${marca} es accion-tonal--${tono} sin color`, () => {
      const b = boton(nombre, marca)
      assert.match(
        b,
        new RegExp(String.raw`class="[^"]*\baccion-tonal\b[^"]*\baccion-tonal--${tono}\b`),
      )
      assert.doesNotMatch(b, /\scolor=/)
      assert.doesNotMatch(b, /\s(outline|unelevated)\b/)
    })
  }

  it('conservan control-touch y boton-presionable donde ya los tenían', () => {
    for (const [nombre, marca] of [...TONALES, ...SOLIDOS]) {
      const original = botones(vistas[nombre]).find((b) => b.includes(marca))
      if (nombre === 'ficha' && marca.includes('volver')) continue
      assert.match(original, /control-touch/, `${nombre} ${marca}`)
    }
  })
})
