// Rebanada 162: el pase se imprime y se firma a mano. Estructura de las pantallas (sin navegador).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')

describe('162: se pide, autoriza y aprueba sin dibujar nada', () => {
  it('«Pedir permiso», «Autorizar» y «Aprobar» no mencionan firmas y conservan la confirmación', () => {
    for (const archivo of [
      '../src/modulos/rh/components/SolicitudPermisoDialog.vue',
      '../src/modulos/rh/components/PorAutorizar.vue',
      '../src/modulos/rh/pages/AprobacionesPage.vue',
    ]) {
      assert.doesNotMatch(leer(archivo), /\bfirm/i, archivo)
    }
    assert.match(
      leer('../src/modulos/rh/components/PorAutorizar.vue'),
      /onOk\(\(\) => autorizar\(solicitud\)\)/,
    )
    assert.match(
      leer('../src/modulos/rh/pages/AprobacionesPage.vue'),
      /onOk\(\(\) => aprobar\(solicitud\)\)/,
    )
  })

  it('se retira el código que solo servía a la firma dibujada', () => {
    for (const archivo of [
      '../src/modulos/rh/components/FirmaRecuadro.vue',
      '../src/modulos/rh/components/FirmarSolicitudDialog.vue',
      '../src/modulos/rh/logica/firma.js',
    ]) {
      assert.equal(existsSync(ruta(archivo)), false, archivo)
    }
  })
})

describe('162: la hoja se firma a mano', () => {
  const componente = leer('../src/modulos/rh/components/PaseSalidaImprimir.vue')

  it('deja al menos 18 mm en blanco sobre cada línea, sin imágenes de firma', () => {
    const alto = componente.match(/\.pase__espacio\s*\{[^}]*height: (\d+)mm;/s)
    assert.ok(alto && Number(alto[1]) >= 18)
    assert.match(componente, /<div class="pase__espacio" \/>\s*<div class="pase__linea" \/>/)
    assert.doesNotMatch(componente, /firma\.imagen|pase__trazo/)
  })

  it('fuera de la hoja explica qué hacer y el botón dice «Descargar PDF»', () => {
    const [antes, despues] = componente.split('<q-card-actions')
    const aviso = 'Descárgalo, imprímelo y fírmenlo a mano. El original va al expediente.'
    assert.ok(antes.replace(/\s+/g, ' ').includes(aviso))
    // El aviso va después de la hoja, fuera de ella.
    assert.ok(antes.indexOf('pase__aviso') > antes.indexOf('class="pase__firmas"'))
    assert.match(despues, /label="Descargar PDF"/)
  })
})
