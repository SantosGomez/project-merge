import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = fs.readFileSync(fileURLToPath(new URL('./IndexPage.vue', import.meta.url)), 'utf8')
const ACUSE = fs.readFileSync(
  fileURLToPath(new URL('../components/AcuseImprimir.vue', import.meta.url)),
  'utf8',
)
const PLANTILLA = FUENTE.replace(/<!--[\s\S]*?-->/g, '')
const CODIGO = PLANTILLA.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const etiquetaDialogoAcuse = () => {
  const inicio = PLANTILLA.indexOf('v-model="mostrarAcuse"')
  return PLANTILLA.slice(inicio, PLANTILLA.indexOf('>', inicio))
}

describe('Recepción — el acuse no se pierde', () => {
  test('el diálogo del acuse no se cierra con un clic fuera', () => {
    assert.match(etiquetaDialogoAcuse(), /\spersistent/)
  })

  test('se puede volver a abrir el último acuse', () => {
    assert.match(PLANTILLA, /v-if="acuseData\.folio"/)
    assert.match(PLANTILLA, /Ver último acuse/)
    assert.match(PLANTILLA, /@click="mostrarAcuse = true"/)
  })

  test('al cerrarlo, el foco vuelve al cliente para la siguiente recepción', () => {
    assert.match(etiquetaDialogoAcuse(), /@hide="alCerrarAcuse"/)
    assert.match(CODIGO, /const alCerrarAcuse[\s\S]*?campoCliente\.value\?\.focus\(\)/)
  })

  test('las observaciones salen en el acuse de pantalla y en el PDF', () => {
    assert.match(PLANTILLA, /v-if="acuseData\.observaciones"/)
    assert.match(ACUSE, /v-if="acuseData\.observaciones"/)
  })

  test('el botón del PDF dice lo que hace y avisa si falla', () => {
    assert.match(ACUSE, /label="Descargar PDF"/)
    assert.match(ACUSE, /No se pudo generar el PDF del acuse/)
  })
})

describe('Recepción — progreso y firmas', () => {
  test('el botón de registrar muestra el avance, también con varias empresas', () => {
    assert.match(PLANTILLA, /:loading="guardando"/)
    assert.match(
      CODIGO,
      /Registrando \$\{progresoRegistro\.actual\} de \$\{progresoRegistro\.total\}/,
    )
    assert.match(CODIGO, /progresoRegistro\.actual \+= 1/)
  })

  test('si falta una firma, la vista se desplaza hasta ella', () => {
    assert.match(PLANTILLA, /ref="tarjetaFirmaCliente"/)
    assert.match(PLANTILLA, /ref="tarjetaFirmaRecepcion"/)
    assert.match(CODIGO, /scrollIntoView/)
  })

  test('«Borrar firma» es neutro y legible, y el lienzo es más alto', () => {
    const botones = PLANTILLA.match(/<q-btn[^>]*label="Borrar firma"[^>]*>/g) ?? []
    assert.equal(botones.length, 2)
    for (const b of botones) {
      assert.doesNotMatch(b, /color="negative"/)
      assert.doesNotMatch(b, /size="sm"/)
    }
    assert.match(FUENTE, /\.style-signature-canvas \{[\s\S]*?height: 180px/)
  })
})

describe('Recepción — aviso por correo junto a los botones', () => {
  test('el interruptor va después de las firmas, en la fila de Limpiar y Registrar', () => {
    const aviso = PLANTILLA.indexOf('v-model="form.notificarCorreo"')
    const firmas = PLANTILLA.indexOf('Firma de quien recibe (Delgrow)')
    const limpiar = PLANTILLA.indexOf('label="Limpiar"')
    assert.ok(firmas < aviso && aviso < limpiar, 'el aviso va entre las firmas y los botones')
    const fila = PLANTILLA.lastIndexOf('<div class="row items-center q-col-gutter-sm">', aviso)
    assert.ok(fila > firmas, 'el aviso y los botones comparten fila')
  })
})
