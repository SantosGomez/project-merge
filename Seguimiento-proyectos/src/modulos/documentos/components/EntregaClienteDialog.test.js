// 67b: diálogo de la entrega al cliente (nombre de quien recoge y dos firmas).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(
  fileURLToPath(new URL('./EntregaClienteDialog.vue', import.meta.url)),
  'utf8',
)
const PLANTILLA = FUENTE.slice(0, FUENTE.indexOf('<script setup>'))
const CODIGO = FUENTE.slice(FUENTE.indexOf('<script setup>'), FUENTE.indexOf('</script>'))

describe('EntregaClienteDialog: formulario', () => {
  test('resume el documento y pide el nombre de quien recoge', () => {
    for (const campo of ['folio', 'cliente', 'asunto', 'contador']) {
      assert.ok(PLANTILLA.includes(`documento.${campo}`), `falta documento.${campo}`)
    }
    assert.match(PLANTILLA, /<q-input[^>]*v-model="recibe"/)
    assert.match(PLANTILLA, /<label for="entrega-cliente-recibe"/)
    assert.match(PLANTILLA, /id="entrega-cliente-recibe"|for="entrega-cliente-recibe"/)
    assert.match(PLANTILLA, /Nombre de quien recoge/)
    assert.match(PLANTILLA, /<span aria-hidden="true">\*<\/span>/)
  })

  test('dos lienzos con «Limpiar» en cada uno', () => {
    assert.match(PLANTILLA, /Firma de quien recoge/)
    assert.match(PLANTILLA, /Firma de recepción/)
    assert.equal((PLANTILLA.match(/<canvas\b/g) || []).length, 2)
    assert.equal((PLANTILLA.match(/label="Limpiar"/g) || []).length, 2)
    assert.equal((CODIGO.match(/crearLienzoFirma\(/g) || []).length, 2)
  })

  test('mismo diálogo que el resto: persistente, shake, animación y confirmación de descarte', () => {
    assert.match(PLANTILLA, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(PLANTILLA, /@shake="pedirDescartar"/)
    assert.match(PLANTILLA, /transition-show="dialogo-entra"/)
    assert.match(PLANTILLA, /transition-hide="dialogo-sale"/)
    assert.match(PLANTILLA, /:transition-duration="220"/)
    assert.match(PLANTILLA, /¿Descartar los cambios\?/)
    assert.match(CODIGO, /const hayDatosSinGuardar = computed/)
  })

  test('en celular va a pantalla completa', () => {
    assert.match(PLANTILLA, /:maximized="\$q\.screen\.lt\.sm"/)
  })

  test('los botones llevan control-touch y boton-presionable', () => {
    const botones = PLANTILLA.match(/<q-btn\b[\s\S]*?(?:\/>|<\/q-btn>)/g) || []
    assert.ok(botones.length >= 4)
    for (const boton of botones) {
      assert.match(boton, /control-touch/)
      assert.match(boton, /boton-presionable/)
    }
  })
})

describe('EntregaClienteDialog: validación y envío', () => {
  test('valida el nombre (2 a 150) y las dos firmas con errores por campo', () => {
    assert.match(CODIGO, /const erroresCampo = reactive\(/)
    assert.match(CODIGO, /nombre\.length < 2 \|\| nombre\.length > 150/)
    assert.match(CODIGO, /Escribe el nombre de quien recoge el trabajo\./)
    assert.match(CODIGO, /Falta la firma de quien recoge el trabajo\./)
    assert.match(CODIGO, /Falta la firma de recepción\./)
    assert.match(CODIGO, /const enfocarPrimerError = /)
  })

  test('bandera de reentrada y lectura de los lienzos antes de armar los datos', () => {
    const inicio = CODIGO.indexOf('const confirmarEntrega')
    const cuerpo = CODIGO.slice(inicio, CODIGO.indexOf('\n}\n', inicio))
    assert.match(cuerpo, /if \(guardando\.value\) return/)
    const lectura = cuerpo.indexOf('toDataURL()')
    const envio = cuerpo.indexOf('entregarAlCliente(')
    assert.notEqual(lectura, -1)
    assert.notEqual(envio, -1)
    assert.ok(lectura < envio, 'se envía antes de leer los lienzos')
    assert.match(cuerpo, /recibe: recibe\.value\.trim\(\)/)
    assert.match(cuerpo, /firmaCliente/)
    assert.match(cuerpo, /firmaRecepcion/)
  })

  test('los errores del servidor se muestran con mensajeParaUsuario', () => {
    assert.match(CODIGO, /mensajeParaUsuario\(err, 'No se pudo registrar la entrega al cliente'\)/)
  })

  test('al tener éxito avisa con los datos del acuse y las firmas dibujadas', () => {
    assert.match(CODIGO, /emit\('entregado', \{/)
    assert.match(CODIGO, /firmaClienteUrl: firmaCliente/)
    assert.match(CODIGO, /firmaRecepcionUrl: firmaRecepcion/)
  })
})
