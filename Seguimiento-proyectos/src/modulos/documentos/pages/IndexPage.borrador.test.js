import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const RAIZ = fileURLToPath(new URL('.', import.meta.url))
const PAGINA = fs.readFileSync(`${RAIZ}IndexPage.vue`, 'utf8')
const API = fs.readFileSync(`${RAIZ}../servicios/api.js`, 'utf8')

const PLANTILLA = PAGINA.replace(/<!--[\s\S]*?-->/g, '')
const CODIGO = PLANTILLA.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

/** Cuerpo de una función flecha de primer nivel, hasta su `}` de cierre. */
const cuerpo = (nombre) => {
  const inicio = CODIGO.indexOf(nombre)
  assert.notEqual(inicio, -1, `falta ${nombre}`)
  return CODIGO.slice(inicio, CODIGO.indexOf('\n}', inicio))
}

describe('Recepción — borrador del formulario', () => {
  test('la API expone leer, guardar y eliminar borradores', () => {
    assert.match(API, /export async function obtenerBorradores\(/)
    assert.match(API, /get\(`\$\{BASE_DOC\}\/borradores`\)/)
    assert.match(API, /export async function guardarBorrador\(/)
    assert.match(API, /put\(`\$\{BASE_DOC\}\/borradores`/)
    assert.match(API, /export async function eliminarBorrador\(/)
    assert.match(API, /del\(`\$\{BASE_DOC\}\/borradores\/\$\{id\}`\)/)
  })

  test('hay un botón «Guardar borrador» que pide haber elegido quién entrega', () => {
    const boton = PLANTILLA.indexOf('label="Guardar borrador"')
    assert.notEqual(boton, -1)
    const bloque = PLANTILLA.slice(boton, PLANTILLA.indexOf('</q-btn>', boton))
    assert.match(bloque, /!claveDelFormulario\(form\)/)
    assert.match(bloque, /@click="guardarBorrador"/)
  })

  test('el menú «Borradores» trae y elimina borradores', () => {
    const menu = PLANTILLA.indexOf('label="Borradores"')
    assert.notEqual(menu, -1)
    const bloque = PLANTILLA.slice(menu, PLANTILLA.indexOf('</q-menu>', menu))
    assert.match(bloque, /@click="traerBorrador\(b\)"/)
    assert.match(bloque, /@click\.stop="confirmarEliminarBorrador\(b\)"/)
    assert.match(bloque, /aria-label="Eliminar borrador"/)
  })

  test('al elegir un cliente o grupo con borrador se ofrece traerlo', () => {
    const campo = PLANTILLA.indexOf('name="cliente"')
    const propuesta = PLANTILLA.indexOf('v-if="propuestaBorrador"')
    const seccion2 = PLANTILLA.indexOf('2. Clasificación y periodo')
    assert.ok(campo < propuesta && propuesta < seccion2)
    const bloque = PLANTILLA.slice(propuesta, PLANTILLA.indexOf('</q-banner>', propuesta))
    assert.match(bloque, /label="Traer borrador"/)
    assert.match(bloque, /@click="traerBorrador\(propuestaBorrador\.borrador\)"/)
  })

  test('el borrador no guarda firmas ni archivos', () => {
    const guardar = cuerpo('const guardarBorrador')
    assert.match(guardar, /datos: datosDeBorrador\(form\)/)
    assert.doesNotMatch(guardar, /firma|archivos/)
    assert.doesNotMatch(cuerpo('const traerBorrador'), /form\.archivos|Firma|firma[A-Z]/)
  })

  test('elegir otro cliente o limpiar vuelve a ofrecer el borrador', () => {
    assert.match(cuerpo('const elegirCliente'), /borradorTraidoId\.value = null/)
    assert.match(cuerpo('const elegirGrupo'), /borradorTraidoId\.value = null/)
    assert.match(cuerpo('const resetForm'), /borradorTraidoId\.value = null/)
  })

  test('el botón no permite doble clic mientras guarda', () => {
    assert.match(cuerpo('const guardarBorrador'), /if \(guardandoBorrador\.value/)
  })

  test('al registrar la recepción se borra el borrador de ese cliente o grupo', () => {
    assert.match(CODIGO, /descartarBorradorDe\(claveDelFormulario\(form\)\)\s*resetForm\(\)/)
    assert.match(cuerpo('const descartarBorradorDe'), /eliminarBorradorApi\(borrador\.id\)/)
  })

  test('los borradores se leen al abrir y un fallo no tumba el formulario', () => {
    assert.match(CODIGO, /await cargarBorradores\(\)/)
    assert.match(cuerpo('const cargarBorradores'), /catch \(error\)/)
  })
})
