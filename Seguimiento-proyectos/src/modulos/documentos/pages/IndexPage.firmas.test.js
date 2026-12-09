/**
 * Oráculos de `pages/IndexPage.vue` para la rebanada 49: firmas alineadas con el
 * dedo y formulario limpio tras registrar. Son pruebas de fuente (un `.vue` no se
 * puede importar en `node --test`), igual que `IndexPage.test.js`.
 */

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(fileURLToPath(new URL('./IndexPage.vue', import.meta.url)), 'utf8')
const PLANTILLA = FUENTE.replace(/<!--[\s\S]*?-->/g, '')
const CODIGO = FUENTE.replace(/<!--[\s\S]*?-->/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')

const cuenta = (texto, patron) => (texto.match(patron) ?? []).length

function cuerpoDe(inicioTexto, finTexto) {
  const inicio = CODIGO.indexOf(inicioTexto)
  assert.notEqual(inicio, -1, `no se encontró ${inicioTexto}`)
  const fin = CODIGO.indexOf(finTexto, inicio)
  return CODIGO.slice(inicio, fin === -1 ? undefined : fin)
}

describe('rebanada 49 · lienzos de firma', () => {
  test('los dos lienzos salen de la fábrica compartida y no hay copias', () => {
    assert.doesNotMatch(CODIGO, /const crearLienzo =/)
    assert.doesNotMatch(CODIGO, /getContext\('2d'\)/)
    assert.doesNotMatch(CODIGO, /\.width = \w+\.offsetWidth/)
    assert.equal(cuenta(CODIGO, /crearLienzoFirma\(/g), 2)
    assert.match(CODIGO, /from '@\/modulos\/documentos\/composables\/lienzoFirma\.js'/)
  })

  test('se miden con ResizeObserver y se desconectan al desmontar', () => {
    // La fábrica crea el observador; la vista solo suelta los que devuelve `iniciar()`.
    assert.match(CODIGO, /onMounted\(/)
    assert.match(CODIGO, /onBeforeUnmount\(/)
    assert.match(CODIGO, /\.disconnect\(\)/)
  })

  test('la vista pasa la tinta de la paleta a la fábrica', () => {
    assert.match(CODIGO, /tintaDePaleta\(getComputedStyle\(document\.documentElement\)\)/)
    assert.equal(cuenta(CODIGO, /tinta: tintaInstitucional/g), 2)
  })

  test('dibuja con eventos de puntero', () => {
    assert.equal(cuenta(PLANTILLA, /@pointerdown=/g), 2)
    assert.equal(cuenta(PLANTILLA, /@pointermove=/g), 2)
    assert.equal(cuenta(PLANTILLA, /@pointerup=/g), 2)
    assert.equal(cuenta(PLANTILLA, /@pointercancel=/g), 2)
    assert.doesNotMatch(PLANTILLA, /@mousedown|@touchstart|@mousemove|@touchmove/)
    assert.match(FUENTE, /touch-action:\s*none/)
  })

  test('la tinta sigue saliendo de --q-primary y las firmas se leen antes del payload', () => {
    const cuerpo = cuerpoDe('const onSubmit', 'const resetForm')
    assert.ok(cuerpo.indexOf('canvasCliente.value.toDataURL()') !== -1)
    assert.ok(cuerpo.indexOf('toDataURL()') < cuerpo.indexOf('firmaCliente: firmaClienteCapturada'))
  })

  test('los botones «Limpiar» de las firmas miden al menos 44 px', () => {
    const botones = PLANTILLA.match(/<q-btn[^>]*limpiarFirma\w+[^>]*>/g) ?? []
    assert.equal(botones.length, 2)
    for (const b of botones) assert.match(b, /control-touch/)
  })
})

describe('rebanada 49 · limpieza tras registrar', () => {
  test('el formulario se limpia siempre tras un registro con folio', () => {
    const cuerpo = cuerpoDe('const onSubmit', 'const resetForm')
    assert.doesNotMatch(cuerpo, /archivosRechazados\.length === 0\s*\)\s*\{\s*resetForm/)
    assert.match(cuerpo, /resetForm\(\)/)
    assert.match(cuerpo, /archivosRechazados\.length > 0/, 'el aviso de descartados se conserva')
  })

  test('resetForm deja listo el siguiente cliente: solo conserva la empresa que recibe y el periodo', () => {
    const reset = cuerpoDe('const resetForm', 'const limpiarFormulario')
    // Antes se quedaban el cliente, el grupo y los tipos, y era fácil registrar al cliente anterior.
    for (const campo of [
      'grupoId',
      'cliente',
      'clientesGrupo',
      'asunto',
      'departamento',
      'tiposDocumento',
      'prioridad',
      'contadorAsignado',
      'viaEntrega',
      'numCarpetas',
      'notificarCorreo',
      'observaciones',
      'archivos',
    ]) {
      assert.match(reset, new RegExp(String.raw`form\.${campo} =`), `debe limpiar ${campo}`)
    }
    for (const campo of ['empresaDca', 'periodo']) {
      assert.doesNotMatch(
        reset,
        new RegExp(String.raw`form\.${campo} =`),
        `no debe limpiar ${campo}`,
      )
    }
  })

  test('«Limpiar» pide confirmación si ya hay firmas o archivos', () => {
    assert.match(PLANTILLA, /@click="limpiarFormulario"/)
    const limpiar = cuerpoDe('const limpiarFormulario', '</script>')
    assert.match(limpiar, /¿Descartar los cambios\?/)
    assert.match(limpiar, /firmaClienteVacia|firmaRecepcionVacia/)
  })

  test('las firmas van al final: archivos, observaciones, firmas y luego los botones', () => {
    const archivos = PLANTILLA.indexOf('<q-file')
    const observaciones = PLANTILLA.indexOf('label="Observaciones"')
    const firmaCliente = PLANTILLA.indexOf('ref="canvasCliente"')
    const firmaRecepcion = PLANTILLA.indexOf('ref="canvasRecepcion"')
    const registrar = PLANTILLA.indexOf('label="Registrar y generar acuse"')
    for (const [nombre, pos] of Object.entries({
      archivos,
      observaciones,
      firmaCliente,
      registrar,
    })) {
      assert.notEqual(pos, -1, `falta ${nombre} en la plantilla`)
    }
    assert.ok(archivos < observaciones, 'Observaciones debe ir después de los archivos')
    assert.ok(observaciones < firmaCliente, 'Las firmas deben ir después de las observaciones')
    assert.ok(firmaRecepcion < registrar, 'Las firmas deben ir antes de los botones')
  })

  test('Autollenar y las firmas tienen aire: margen bajo el encabezado de la sección 1 y bajo Observaciones', () => {
    // Las filas `q-col-gutter-md` suben 16 px con margen negativo; sin margen propio,
    // el botón Autollenar y la caja de Observaciones quedaban pegados a lo de abajo.
    const boton = PLANTILLA.indexOf('label="Autollenar"')
    const filaEncabezado = PLANTILLA.lastIndexOf('<div class="row items-center', boton)
    const etiquetaFila = PLANTILLA.slice(filaEncabezado, PLANTILLA.indexOf('>', filaEncabezado))
    assert.match(
      etiquetaFila,
      /q-mb-(sm|md)/,
      'el encabezado con Autollenar necesita margen inferior',
    )

    const obs = PLANTILLA.indexOf('v-model="form.observaciones"')
    const inicioObs = PLANTILLA.lastIndexOf('<q-input', obs)
    const etiquetaObs = PLANTILLA.slice(inicioObs, PLANTILLA.indexOf('/>', obs))
    assert.match(
      etiquetaObs,
      /class="[^"]*q-mb-md/,
      'Observaciones necesita margen antes de las firmas',
    )
  })
})
