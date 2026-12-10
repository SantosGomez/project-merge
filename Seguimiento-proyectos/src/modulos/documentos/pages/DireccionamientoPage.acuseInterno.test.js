// 103: al formalizar la entrega al contador se genera y guarda el acuse interno.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const leer = (ruta) => fs.readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8')
const PAGINA = leer('./DireccionamientoPage.vue')
const API = leer('../servicios/api.js')
const PLANTILLA = PAGINA.slice(0, PAGINA.indexOf('<script setup>'))
const CODIGO = PAGINA.slice(PAGINA.indexOf('<script setup>'), PAGINA.indexOf('</script>'))
const CONFIRMAR = CODIGO.slice(
  CODIGO.indexOf('const confirmarEntrega'),
  CODIGO.indexOf('// Carga inicial'),
)

describe('servicio del acuse interno', () => {
  test('subirAcuseInterno sube acuse-interno-{folio}.pdf por la ruta de archivos', () => {
    assert.match(
      API,
      /export async function subirAcuseInterno\s*\(\s*documentoId, blob, folio\s*\)/,
    )
    assert.match(API, /`acuse-interno-\$\{folio \|\| 'dca'\}\.pdf`/)
    const cuerpo = API.slice(API.indexOf('export async function subirAcuseInterno'))
    assert.match(cuerpo, /subirArchivoCrudo\(url, blob, 'application\/pdf'\)/)
  })
})

describe('Direccionamiento: acuse interno', () => {
  test('la hoja AcuseInterno vive en la página y se alimenta de acuseInterno', () => {
    assert.match(
      PLANTILLA,
      /<AcuseInterno\b[^>]*ref="acuseInternoComp"[^>]*:acuse-data="acuseInterno"/,
    )
    assert.match(
      CODIGO,
      /import AcuseInterno from '@\/modulos\/documentos\/components\/AcuseInterno\.vue'/,
    )
  })

  test('confirmarEntrega arma los datos con las firmas ANTES de limpiar los lienzos', () => {
    const armado = CONFIRMAR.indexOf('firmaContadorUrl')
    const limpieza = CONFIRMAR.indexOf('limpiarFirmas()')
    assert.ok(armado > -1, 'no arma firmaContadorUrl')
    assert.ok(armado < limpieza, 'las firmas se leen antes de limpiar')
  })

  test('el acuse se guarda después de registrar la entrega y un fallo no la deshace', () => {
    assert.match(CONFIRMAR, /await entregarDocumento\(/)
    assert.match(CONFIRMAR, /guardarAcuseInterno\(/)
    assert.ok(
      CONFIRMAR.indexOf('await entregarDocumento(') < CONFIRMAR.indexOf('guardarAcuseInterno('),
    )
    const guardar = CODIGO.slice(
      CODIGO.indexOf('const guardarAcuseInterno'),
      CODIGO.indexOf('const confirmarEntrega'),
    )
    assert.match(guardar, /subirAcuseInterno\(/)
    assert.match(guardar, /La entrega quedó registrada, pero/)
    assert.match(guardar, /label: 'Reintentar'/)
    assert.match(guardar, /guardandoAcuseInterno/, 'lleva bandera de reentrada')
  })
})
