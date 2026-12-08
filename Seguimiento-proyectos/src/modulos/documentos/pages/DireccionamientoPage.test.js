/**
 * Oráculos de `pages/DireccionamientoPage.vue`: la vista ya no es maqueta y
 * consume datos reales, con bandera de reentrada en la entrega.
 */

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = readFileSync(
  fileURLToPath(new URL('./DireccionamientoPage.vue', import.meta.url)),
  'utf8',
)

function soloCodigo(fuente) {
  return fuente
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

const CODIGO = soloCodigo(FUENTE)

describe('DireccionamientoPage ya no es maqueta', () => {
  test('no contiene los datos de prueba del mock', () => {
    assert.ok(!CODIGO.includes('Comercializadora del Norte'), 'sigue habiendo clientes inventados')
    assert.ok(!CODIGO.includes('DCA-2026-0841'), 'sigue habiendo folios inventados')
  })

  test('carga los pendientes reales y el catálogo de contadores', () => {
    assert.ok(CODIGO.includes('obtenerDireccionamiento()'), 'no llama a obtenerDireccionamiento')
    assert.ok(CODIGO.includes('obtenerCatalogos()'), 'no carga los contadores reales')
  })

  test('entrega con bandera de reentrada y lee las firmas antes de enviar', () => {
    assert.ok(CODIGO.includes('if (guardando.value) return'), 'falta la guarda de reentrada')
    const inicio = CODIGO.indexOf('const confirmarEntrega')
    const fin = CODIGO.indexOf('onMounted', inicio)
    const cuerpo = CODIGO.slice(inicio, fin === -1 ? undefined : fin)
    const idxToData = cuerpo.indexOf('toDataURL()')
    const idxEnviar = cuerpo.indexOf('entregarDocumento(')
    assert.notEqual(idxToData, -1, 'no se lee el lienzo')
    assert.notEqual(idxEnviar, -1, 'no se envía la entrega')
    assert.ok(idxToData < idxEnviar, 'se envía antes de leer las firmas')
  })
})

describe('Direccionamiento: textos en tú', () => {
  test('el selector, las firmas y el aviso usan tú con mayúscula inicial', () => {
    for (const texto of [
      'Elige el contador que recibe',
      'Dibuja la firma con el dedo o el ratón',
      'Confirma la recepción del',
      'Elige el contador que recibe la documentación.',
    ]) {
      assert.ok(CODIGO.includes(texto), `falta el texto «${texto}»`)
    }
    for (const viejo of [
      'Seleccione el contador que recibe',
      'Dibuje la firma con el dedo o ratón',
      'Confirme la recepción del',
    ]) {
      assert.ok(!CODIGO.includes(viejo), `sigue el texto de usted «${viejo}»`)
    }
  })
})

// Revisión de la Fase 2 de tooltips (2026-11-23): a tres botones con texto
// visible se les puso un `aria-label` distinto, que sustituye a ese texto para
// el lector de pantalla. «Imprimir la relación…» ya no contenía «Imprimir
// Relación» (WCAG 2.5.3, la etiqueta debe estar en el nombre) y ninguno decía
// lo mismo que su tooltip. Un botón con `label` visible no lleva `aria-label`.
describe('Botones con texto visible', () => {
  const botones = [...soloCodigo(FUENTE).matchAll(/<q-btn\b[^>]*>/g)].map((m) => m[0])

  for (const etiqueta of [
    'Actualizar',
    'Imprimir Relación',
    'Confirmar Entrega y Generar Constancia',
  ]) {
    test(`«${etiqueta}» no lleva aria-label que sustituya su texto`, () => {
      const boton = botones.find((b) => b.includes(`label="${etiqueta}"`))
      assert.ok(boton, `no se encontró el botón «${etiqueta}»`)
      assert.doesNotMatch(boton, /\saria-label=/)
    })
  }
})

// Rebanada 60: las firmas se comportan como en Recepción y el diálogo no pierde datos en silencio.
describe('Direccionamiento: firmas como en Recepción', () => {
  test('usa la fábrica compartida de lienzos y eventos pointer', () => {
    assert.ok(CODIGO.includes('crearLienzoFirma('), 'no usa la fábrica compartida del lienzo')
    assert.ok(
      CODIGO.includes("from '@/modulos/documentos/composables/lienzoFirma.js'"),
      'no importa el lienzo compartido',
    )
    assert.ok(CODIGO.includes('tintaDePaleta('), 'no toma la tinta de la paleta compartida')
    assert.ok(!CODIGO.includes('const crearLienzo ='), 'sigue teniendo una copia del lienzo')
    for (const evento of ['@pointerdown', '@pointermove', '@pointerup']) {
      assert.ok(FUENTE.includes(evento), `falta ${evento} en el lienzo`)
    }
    // La «×» de los filtros (filtro-pildora__quitar) usa @mousedown.stop y @touchstart.stop (rebanada 94):
    // se quitan esos botones y en el resto del archivo no puede quedar ningún mousedown ni touchstart.
    const sinQuitar = FUENTE.replace(/<q-btn[^>]*?filtro-pildora__quitar[\s\S]*?<\/q-btn>/g, '')
    assert.ok(!sinQuitar.includes('@mousedown'), 'sigue usando mousedown')
    assert.ok(!sinQuitar.includes('@touchstart'), 'sigue usando touchstart')
  })
})

describe('Direccionamiento: guarda de cambios', () => {
  test('el diálogo es persistente mientras haya firmas, observaciones o contador cambiado', () => {
    assert.match(FUENTE, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(FUENTE, /@shake="pedirDescartar"/)
    assert.match(
      CODIGO,
      /const hayDatosSinGuardar = computed\([\s\S]*firmaRecepcionistaVacia\.value[\s\S]*firmaContadorVacia\.value[\s\S]*observacionesEntrega\.value\.trim\(\)[\s\S]*contadorInicial\.value[\s\S]*\)/,
    )
  })

  test('descartar limpia firmas, observaciones y errores', () => {
    const inicio = CODIGO.indexOf('const confirmarDescarte')
    const cuerpo = CODIGO.slice(inicio, CODIGO.indexOf('const imprimirRelacion', inicio))
    assert.ok(cuerpo.includes('limpiarFirmas()'), 'no limpia las firmas')
    assert.ok(cuerpo.includes("observacionesEntrega.value = ''"), 'no limpia las observaciones')
    assert.ok(cuerpo.includes('limpiarErrores()'), 'no limpia los errores')
  })
})

describe('Direccionamiento: errores bajo cada campo', () => {
  test('el contador y las dos firmas muestran su error y el foco va al primero', () => {
    assert.match(FUENTE, /:error="!!erroresCampo\.contadorEntrega"/)
    assert.match(FUENTE, /:error-message="erroresCampo\.contadorEntrega"/)
    assert.match(FUENTE, /id="error-firma-recepcion"/)
    assert.match(FUENTE, /id="error-firma-contador"/)
    assert.match(
      FUENTE,
      /aria-errormessage="[\s\S]*?erroresCampo\.recepcionista \? 'error-firma-recepcion'/,
    )
    const inicio = CODIGO.indexOf('const confirmarEntrega')
    const cuerpo = CODIGO.slice(inicio, CODIGO.indexOf('onMounted', inicio))
    assert.ok(cuerpo.includes('validarEntrega()'), 'no valida antes de enviar')
    assert.ok(cuerpo.includes('enfocarPrimerError()'), 'no enfoca el primer error')
  })

  test('las validaciones de firmas y contador ya no se avisan solo con notify', () => {
    assert.ok(
      !CODIGO.includes("'Ambas firmas son obligatorias"),
      'sigue el aviso emergente de firmas',
    )
    assert.ok(
      !CODIGO.includes("message: 'Elige el contador que recibe la documentación.'"),
      'sigue el aviso emergente del contador',
    )
  })
})
