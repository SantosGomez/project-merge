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

describe('Recepción — se propone repetir la última recepción de quien entrega', () => {
  test('la API expone obtenerClientesFrecuentes', () => {
    assert.match(API, /export async function obtenerClientesFrecuentes\(/)
    assert.match(API, /get\(`\$\{BASE_DOC\}\/clientes\/frecuentes`\)/)
  })

  test('ya no hay botón ni modal de Autollenar', () => {
    assert.doesNotMatch(PLANTILLA, /label="Autollenar"/)
    assert.doesNotMatch(CODIGO, /AutollenadoDialogo|mostrarAutollenado|onAutollenadoConfirmar/)
    assert.doesNotMatch(
      CODIGO,
      /aplicarPlantilla|TIPOS_RECEPCION/,
      'ya no hay plantillas ficticias',
    )
  })

  test('la propuesta va debajo de quién entrega y antes de la sección 2', () => {
    const campo = PLANTILLA.indexOf('name="cliente"')
    const propuesta = PLANTILLA.indexOf('v-if="propuestaUltima"')
    const seccion2 = PLANTILLA.indexOf('2. Clasificación y periodo')
    assert.notEqual(propuesta, -1, 'falta la propuesta')
    assert.ok(campo < propuesta && propuesta < seccion2)
    const bloque = PLANTILLA.slice(propuesta, PLANTILLA.indexOf('</q-banner>', propuesta))
    assert.match(bloque, /\{\{ propuestaUltima\.texto \}\}/)
    assert.match(bloque, /label="Repetir"[\s\S]*?@click="repetirUltima"/)
    assert.match(bloque, /<q-tooltip>/)
  })

  test('el resumen sale de la última recepción real y desaparece al repetirla', () => {
    assert.match(CODIGO, /texto: resumenUltimaRecepcion\(ultima\)/)
    assert.match(CODIGO, /if \(!ultima \|\| ultimaRepetida\.value === id\) return null/)
    assert.match(cuerpo('const repetirUltima'), /ultimaRepetida\.value = propuesta\.id/)
  })

  test('con un grupo se propone la de la empresa principal o la primera empresa marcada', () => {
    assert.match(
      CODIGO,
      /usaVariasEmpresas\.value\s*\? form\.clientesGrupo\.find\(\(c\) => ultimasRecepciones\.value\[c\]\)\s*: form\.cliente/,
    )
  })

  test('repetir no toca el periodo, los archivos ni las firmas', () => {
    const c = cuerpo('const repetirUltima')
    assert.match(c, /aplicarUltimaRecepcion\(propuesta\.ultima, form, catalogos\)/)
    assert.doesNotMatch(c, /form\.periodo\s*=/)
    assert.doesNotMatch(c, /form\.archivos\s*=/)
    assert.doesNotMatch(c, /firma/i)
  })

  test('elegir otro cliente o grupo, o limpiar, vuelve a proponer', () => {
    for (const funcion of ['const elegirCliente', 'const elegirGrupo', 'const resetForm']) {
      assert.match(cuerpo(funcion), /ultimaRepetida\.value = null/, funcion)
    }
  })

  test('los clientes frecuentes se cargan al montar, sin bloquear el formulario si fallan', () => {
    assert.match(CODIGO, /clientesFrecuentes\.value = respuestaFrecuentes\?\.clientes \?\? \[\]/)
    const inicio = CODIGO.indexOf('await obtenerClientesFrecuentes()')
    assert.notEqual(inicio, -1, 'onMounted no carga los clientes frecuentes')
    const bloque = CODIGO.slice(inicio, CODIGO.indexOf('calcularSla()', inicio))
    assert.match(bloque, /catch/)
  })
})
