// Rebanada 160: cada persona firma su paso del permiso. Lógica pura y estructura de las pantallas (sin navegador).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  ALTO_FIRMA,
  ANCHO_FIRMA,
  encajeDeFirma,
  firmaComoPng,
  firmaRecortada,
} from '../src/modulos/rh/logica/firma.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

describe('160: imagen de la firma', () => {
  it('tiene un tamaño fijo y pequeño', () => {
    assert.ok(ANCHO_FIRMA > 0 && ANCHO_FIRMA <= 600)
    assert.ok(ALTO_FIRMA > 0 && ALTO_FIRMA < ANCHO_FIRMA)
  })

  it('cabe completa y centrada, sin deformarse, con cualquier tamaño o densidad de pantalla', () => {
    assert.deepEqual(encajeDeFirma(960, 320), { x: 0, y: 0, ancho: 480, alto: 160 })
    assert.deepEqual(encajeDeFirma(240, 160), { x: 120, y: 0, ancho: 240, alto: 160 })
    assert.deepEqual(encajeDeFirma(1440, 240), { x: 0, y: 40, ancho: 480, alto: 80 })
  })

  it('se exporta como PNG desde un lienzo aparte del tamaño fijo', () => {
    const llamadas = []
    const salida = {
      getContext: () => ({ drawImage: (...a) => llamadas.push(a) }),
      toDataURL: (tipo) => `data:${tipo};base64,AAAA`,
    }
    const origen = { width: 960, height: 320 }
    assert.equal(
      firmaComoPng(origen, () => salida),
      'data:image/png;base64,AAAA',
    )
    assert.deepEqual([salida.width, salida.height], [ANCHO_FIRMA, ALTO_FIRMA])
    assert.deepEqual(llamadas, [[origen, 0, 0, 480, 160]])
  })
})

describe('160: firma cortada al girar la pantalla', () => {
  it('solo cuando los trazos pasan del ancho nuevo; oculto no cuenta', () => {
    assert.equal(firmaRecortada(300, 260), true)
    assert.equal(firmaRecortada(200, 260), false)
    assert.equal(firmaRecortada(300, 0), false)
  })
})

describe('160: recuadro de firma', () => {
  const recuadro = leer('../src/modulos/rh/components/FirmaRecuadro.vue')

  it('usa la fábrica compartida del lienzo, con etiqueta, «Limpiar», error y toque sin desplazar', () => {
    assert.match(recuadro, /crearLienzoFirma\(/)
    assert.match(recuadro, /Tu firma/)
    assert.match(recuadro, /label="Limpiar"/)
    assert.match(recuadro, /role="alert"/)
    assert.match(recuadro, /touch-action: none/)
    assert.match(recuadro, /control-touch/)
  })
})

describe('160: pantallas', () => {
  it('«Pedir permiso» firma al final, la envía y la cuenta como cambio sin guardar', () => {
    const dialogo = leer('../src/modulos/rh/components/SolicitudPermisoDialog.vue')
    assert.match(dialogo, /<FirmaRecuadro/)
    assert.match(dialogo, /crearSolicitud\(\{ \.\.\.cuerpo, firma: /)
    assert.match(dialogo, /hayDatosSinGuardar\(form\) \|\| !firmaVacia\.value/)
    assert.match(dialogo, /\.firma-recuadro--error/)
  })

  it('autorizar y aprobar un permiso piden firma; las vacaciones siguen con la confirmación', () => {
    for (const [archivo, boton] of [
      ['../src/modulos/rh/components/PorAutorizar.vue', 'Firmar y autorizar'],
      ['../src/modulos/rh/pages/AprobacionesPage.vue', 'Firmar y aprobar'],
    ]) {
      const pantalla = leer(archivo)
      assert.match(pantalla, /<FirmarSolicitudDialog/)
      assert.ok(pantalla.includes(boton), boton)
      assert.match(pantalla, /decision: 'aprobar', firma/)
      assert.match(pantalla, /\$q\s*\.dialog\(/)
    }
  })

  it('el diálogo de firma conserva la firma si el servidor falla y no envía dos veces', () => {
    const dialogo = leer('../src/modulos/rh/components/FirmarSolicitudDialog.vue')
    assert.match(dialogo, /if \(guardando\.value\) return/)
    assert.match(dialogo, /@shake="pedirDescartar"/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.doesNotMatch(dialogo.split('catch (error)')[1].split('finally')[0], /dialogoAbierto/)
  })
})
