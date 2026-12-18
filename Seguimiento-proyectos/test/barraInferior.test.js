/*
 * Barra inferior del celular: las primeras pantallas del módulo y un «Más» que abre una hoja con el resto.
 * El menú lateral (hamburguesa) queda como selector de módulos y cuenta.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import {
  dividirOpcionesDeBarra,
  etiquetaDeBarra,
  MAX_OPCIONES_BARRA,
} from '../src/utils/barraInferior.js'

const leer = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')
const opcion = (clave, activa = false) => ({ clave, nombre: clave, activa })

describe('dividirOpcionesDeBarra', () => {
  it('muestra las primeras cuatro y deja el resto para «Más»', () => {
    const lista = ['a', 'b', 'c', 'd', 'e', 'f'].map((c) => opcion(c))
    const { visibles, resto } = dividirOpcionesDeBarra(lista)
    assert.equal(MAX_OPCIONES_BARRA, 4)
    assert.deepEqual(
      visibles.map((o) => o.clave),
      ['a', 'b', 'c', 'd'],
    )
    assert.deepEqual(
      resto.map((o) => o.clave),
      ['e', 'f'],
    )
  })

  it('con cuatro o menos no hay resto', () => {
    const { visibles, resto } = dividirOpcionesDeBarra([opcion('a'), opcion('b')])
    assert.equal(visibles.length, 2)
    assert.deepEqual(resto, [])
  })

  it('«Más» sale activo si la pantalla actual está entre las que no caben', () => {
    const lista = ['a', 'b', 'c', 'd', 'e'].map((c) => opcion(c, c === 'e'))
    assert.equal(dividirOpcionesDeBarra(lista).masActivo, true)
    const otra = ['a', 'b', 'c', 'd', 'e'].map((c) => opcion(c, c === 'b'))
    assert.equal(dividirOpcionesDeBarra(otra).masActivo, false)
  })

  it('tolera una lista vacía o ausente', () => {
    assert.deepEqual(dividirOpcionesDeBarra(undefined), {
      visibles: [],
      resto: [],
      masActivo: false,
    })
  })
})

describe('etiquetaDeBarra', () => {
  it('usa el nombre de la opción y acorta solo «Direccionamiento», que no cabe', () => {
    assert.equal(
      etiquetaDeBarra({ clave: 'doc-recepcion', nombre: 'Nueva recepción' }),
      'Nueva recepción',
    )
    assert.equal(
      etiquetaDeBarra({ clave: 'doc-direccionamiento', nombre: 'Direccionamiento' }),
      'Direccionar',
    )
  })
})

describe('Barra inferior en el layout', () => {
  const layout = leer('../src/layouts/MaquetaLayout.vue')
  const plantilla = layout.split('<script')[0]

  it('solo aparece en celular y tableta, con sesión y fuera de «Mi perfil» desde módulos', () => {
    assert.match(
      plantilla,
      /<q-footer[^>]*v-if="!esEscritorio && session\.autenticado && !session\.sesionCaducada && !perfilDesdeModulos"/,
    )
  })

  it('usa las mismas opciones que el dock, así que cambia con el módulo y el rol', () => {
    assert.match(layout, /dividirOpcionesDeBarra\(opcionesDock\.value\)/)
    assert.match(plantilla, /v-for="opcion in opcionesBarra\.visibles"/)
  })

  it('la etiqueta puede bajar a dos líneas y usa el nombre corto cuando lo hay', () => {
    assert.match(plantilla, /:label="etiquetaDeBarra\(opcion\)"/)
    assert.match(layout, /-webkit-line-clamp: 2/)
  })

  it('«Más» solo sale si hay pantallas que no caben y abre la hoja anunciándolo', () => {
    assert.match(plantilla, /v-if="opcionesBarra\.resto\.length > 0"/)
    assert.match(plantilla, /aria-haspopup="dialog"/)
    assert.match(
      plantilla,
      /:aria-expanded="hojaMasAbierta \? 'true' : 'false'"[\s\S]*?label="Más"/,
    )
    assert.match(plantilla, /@click="abrirHojaMas"/)
    assert.match(layout, /const abrirHojaMas = \(\) => \{\s*hojaMasAbierta\.value = true/)
  })

  it('la hoja sube desde abajo, tiene nombre accesible y lista solo lo que no cabe en la barra', () => {
    const hoja = plantilla.slice(plantilla.indexOf('<q-dialog v-model="hojaMasAbierta"'))
    const apertura = hoja.slice(0, hoja.indexOf('>') + 1)
    assert.match(apertura, /position="bottom"/)
    assert.match(apertura, /aria-labelledby="hoja-mas-titulo"/)
    assert.match(hoja, /<h2 id="hoja-mas-titulo"[^>]*>Más pantallas<\/h2>/)
    assert.match(hoja, /v-for="opcion in opcionesBarra\.resto"/)
    assert.match(hoja, /v-close-popup/)
  })

  it('«Más» se marca solo si la pantalla actual está entre las que no caben', () => {
    assert.match(
      layout,
      /const opcionesBarra = computed\(\(\) => dividirOpcionesDeBarra\(opcionesDock\.value\)\)/,
    )
  })

  it('el menú lateral solo lista módulos (con acceso) y deja las pantallas a la barra', () => {
    const drawer = plantilla.slice(plantilla.indexOf('<q-drawer'), plantilla.indexOf('</q-drawer>'))
    assert.match(drawer, /<q-item-label header>Cambiar de módulo<\/q-item-label>/)
    assert.match(drawer, /v-for="modulo in modulosDelMenu"/)
    assert.doesNotMatch(drawer, /:to="\{ name: /, 'ninguna pantalla suelta en el menú lateral')
    assert.match(layout, /\.filter\(\(modulo\) => modulo\.tieneAcceso && modulo\.destino\)/)
    assert.match(
      layout,
      /tieneAccesoSeguimiento\(session\.modulos, session\.rol, session\.permisos\)/,
    )
    assert.match(layout, /tieneAccesoDocumentos\(session\)/)
    assert.match(layout, /tieneAccesoSat\(session\)/)
  })

  it('las casillas tienen las animaciones del dock: salto al pulsar, contorno al pasar el puntero y sin movimiento si se pide', () => {
    assert.match(plantilla, /@click="saltarBoton\(opcion\.clave\)"/)
    assert.match(
      layout,
      /barra-inferior__boton--saltando[\s\S]*?animation: barra-inferior-salto 450ms/,
    )
    assert.match(layout, /@keyframes barra-inferior-salto/)
    assert.match(
      layout,
      /\(hover: hover\) and \(pointer: fine\)[\s\S]*?barra-inferior__boton[\s\S]*?:hover/,
    )
    assert.match(
      layout,
      /prefers-reduced-motion: reduce[\s\S]*?barra-inferior__boton--saltando[\s\S]*?animation: none/,
    )
    assert.match(layout, /\(prefers-reduced-motion: reduce\)'\)\.matches\) return/)
  })

  it('queda inerte con el menú abierto, igual que la barra superior', () => {
    assert.match(plantilla, /<q-footer[\s\S]*?:inert="fondoBloqueado"/)
  })

  it('cada botón mide al menos 44 px y marca la página actual', () => {
    assert.match(plantilla, /barra-inferior__boton[\s\S]*?control-touch/)
    assert.match(plantilla, /:aria-current="opcion\.activa \? 'page' : undefined"/)
  })
})
