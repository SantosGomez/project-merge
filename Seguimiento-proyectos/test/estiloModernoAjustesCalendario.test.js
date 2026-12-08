// Rebanada 95: estilo moderno de Honorarios en Ajustes y Mi Calendario. Pruebas de texto sobre las vistas.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

const leer = (ruta) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const vista = (nombre) => leer(`../src/${nombre}`)

// Devuelve las etiquetas <q-btn ...> (apertura) de una vista que contienen el texto dado.
const botones = (fuente) => fuente.match(/<q-btn\b[^>]*>/g) ?? []
const boton = (fuente, texto) => {
  const encontrados = botones(fuente).filter((b) => b.includes(texto))
  assert.ok(encontrados.length > 0, `no hay q-btn con ${texto}`)
  return encontrados
}

describe('botones modernos en Ajustes (95)', () => {
  const layout = vista('layouts/AjustesLayout.vue')
  const clientes = vista('components/AjustesClientes.vue')
  const permisos = vista('components/PermisosUsuarioDialog.vue')

  it('«Volver a módulos» es tonal', () => {
    for (const b of boton(layout, 'label="Volver a módulos"')) assert.match(b, /boton-tonal/)
  })

  it('«Nuevo cliente» es moderno y «Limpiar búsqueda» es tonal sin color', () => {
    for (const b of boton(clientes, 'label="Nuevo cliente"')) assert.match(b, /boton-moderno/)
    for (const b of boton(clientes, 'label="Limpiar búsqueda"')) {
      assert.match(b, /boton-tonal/)
      assert.doesNotMatch(b, /\bcolor=/)
    }
  })

  it('las acciones de fila de clientes son tonales sin color y con el tono de su acción', () => {
    for (const id of ['cliente-editar-', 'cliente-contadores-']) {
      for (const b of boton(clientes, `:id="\`${id}`)) {
        assert.match(b, /accion-tonal accion-tonal--info/, id)
        assert.doesNotMatch(b, /\bcolor=/, id)
      }
    }
    for (const b of boton(clientes, ':id="`cliente-estado-')) {
      assert.match(b, /accion-tonal/)
      assert.match(b, /accion-tonal--exito/)
      assert.match(b, /accion-tonal--error/)
      assert.doesNotMatch(b, /\bcolor=/)
    }
    for (const b of boton(clientes, ':id="`cliente-menu-')) {
      assert.match(b, /accion-tonal accion-tonal--info/)
      assert.doesNotMatch(b, /\bcolor=/)
    }
  })

  it('el pie de «Permisos» usa tonal en Cancelar y Restablecer y moderno en Guardar', () => {
    for (const texto of [
      'label="Cancelar"',
      'label="Restablecer según el rol"',
      'label="Reintentar"',
    ]) {
      for (const b of boton(permisos, texto)) {
        assert.match(b, /boton-tonal/, texto)
        assert.doesNotMatch(b, /\bcolor=/, texto)
      }
    }
    for (const b of boton(permisos, 'label="Guardar"')) assert.match(b, /boton-moderno/)
  })
})

describe('botones modernos en Mi Calendario (95)', () => {
  const pagina = vista('pages/JuntasPage.vue')
  const formulario = vista('components/JuntaFormDialog.vue')
  const jornada = vista('components/JornadaFormDialog.vue')
  const detalle = vista('components/JuntaDetalleDialog.vue')

  it('la página: «Nueva junta» moderno y los botones planos del aviso tonales', () => {
    for (const b of boton(pagina, ' label="Nueva junta"')) assert.match(b, /boton-moderno/)
    for (const texto of [
      'label="Volver a mi agenda"',
      'label="Reintentar"',
      ':label="accion.texto"',
    ]) {
      for (const b of boton(pagina, texto)) {
        assert.match(b, /boton-tonal/, texto)
        assert.doesNotMatch(b, /\bcolor=/, texto)
      }
    }
  })

  it('el formulario de junta: Cancelar tonal, guardar moderno, descartar moderno', () => {
    for (const texto of [
      'label="Cancelar"',
      'label="Seguir editando"',
      'label="Quitar el texto anterior"',
      'label="Reintentar la lista de personas"',
    ]) {
      for (const b of boton(formulario, texto)) assert.match(b, /boton-tonal/, texto)
    }
    for (const b of boton(formulario, ':label="textos.boton"')) assert.match(b, /boton-moderno/)
    for (const b of boton(formulario, 'label="Descartar"')) assert.match(b, /boton-moderno/)
  })

  it('el formulario de jornada: Cancelar tonal y guardar moderno', () => {
    for (const b of boton(jornada, 'label="Cancelar"')) {
      assert.match(b, /boton-tonal/)
      assert.doesNotMatch(b, /\bcolor=/)
    }
    for (const b of boton(jornada, 'label="Guardar horas"')) assert.match(b, /boton-moderno/)
  })

  it('la ficha de junta: Cerrar y Cancelar tonales, Borrar en tono error, Editar moderno', () => {
    for (const texto of ['label="Cerrar"', 'label="Cancelar"']) {
      for (const b of boton(detalle, texto)) assert.match(b, /boton-tonal/, texto)
    }
    const borrarIcono = boton(detalle, 'icon="delete_outline"')
    for (const b of borrarIcono) {
      assert.match(b, /accion-tonal accion-tonal--error/)
      assert.doesNotMatch(b, /\bcolor=/)
    }
    for (const b of boton(detalle, 'label="Editar"')) assert.match(b, /boton-moderno/)
    for (const b of boton(detalle, '@click="borrarJunta"')) assert.match(b, /boton-moderno/)
  })

  it('Aceptar y Rechazar conservan su estilo propio según la respuesta', () => {
    for (const b of boton(detalle, 'label="Aceptar"')) assert.match(b, /:color=/)
  })

  it('el calendario no gana tooltips', () => {
    for (const archivo of ['components/CalendarioJuntas.vue', 'components/AnioJuntas.vue']) {
      assert.doesNotMatch(vista(archivo), /<q-tooltip/, archivo)
    }
  })
})

describe('«Ver agenda de» es un filtro en píldora (95)', () => {
  const pagina = vista('pages/JuntasPage.vue')
  const inicio = pagina.indexOf(':model-value="agendaId"')
  const selector = pagina.slice(inicio, pagina.indexOf('</q-select>', inicio))

  it('usa filtro-pildora con prefijo, etiqueta oculta y estado activo', () => {
    assert.match(selector, /class="filtro-pildora juntas-page__selector"/)
    assert.match(selector, /prefix="Ver agenda de:"/)
    assert.match(selector, /'filtro-pildora--activo': agendaId/)
    assert.match(selector, /:hide-dropdown-icon="Boolean\(agendaId\)"/)
    assert.match(pagina, /<label for="juntas-agenda" class="sr-only">Ver agenda de<\/label>/)
    assert.match(selector, /for="juntas-agenda"/)
    assert.doesNotMatch(selector, /selector-moderno/)
  })

  it('tiene «×» que vuelve a «Mi agenda» y marca la opción elegida', () => {
    assert.match(selector, /aria-label="Quitar la agenda elegida y volver a la mía"/)
    assert.match(selector, /filtro-pildora__quitar/)
    assert.match(selector, /@click\.stop\.prevent="cambiarAgenda\(null\)"/)
    assert.match(selector, /@mousedown\.stop/)
    assert.match(selector, /@touchstart\.stop/)
    assert.match(selector, /opcion-seleccionada/)
    assert.match(selector, /<q-tooltip v-if="!selectorAbierto"/)
  })
})
