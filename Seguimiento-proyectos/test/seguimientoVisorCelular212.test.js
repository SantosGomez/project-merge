/*
 * Rebanada 212: en celular, los acuses de Seguimiento con sus botones en su propia línea y el cliente del
 * visor de PDFs elegido en el diálogo de Recepción de documentos.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { opcionesDelVisor } from '../src/modulos/sat/logica/historialVisor.js'
import { filtrarOpcionesClientes } from '../src/modulos/documentos/composables/clientesVista.js'

const leer = (ruta) => readFileSync(new URL(`../src/modulos/${ruta}`, import.meta.url), 'utf8')
const seguimiento = leer('documentos/pages/SeguimientoPage.vue')
const visor = leer('sat/pages/VisorSatPage.vue')
const dialogo = leer('documentos/components/SelectorClienteDialogo.vue')

describe('Acuses de Seguimiento en celular', () => {
  it('los botones bajan a su propia línea para no apretar el nombre ni la fecha', () => {
    const celular = seguimiento.match(/@media \(max-width: 599\.98px\) \{([\s\S]*?)\n\}/)?.[1] ?? ''
    assert.match(celular, /\.acuse \{\s*flex-wrap: wrap;/)
    assert.match(celular, /\.acuse__acciones \{[^}]*flex: 1 0 100%;/)
  })
})

describe('Cliente del visor de PDFs en celular', () => {
  const clientes = [
    { rfc: 'AAA010101AAA', nombre: 'ZZ TEST ÁRBOL', tieneConstancia: true, tieneImss: true },
    { rfc: 'BBB010101BBB', nombre: '', tieneOpinion: true },
  ]

  it('cada opción lleva su RFC y los documentos que tiene', () => {
    assert.deepEqual(opcionesDelVisor(clientes), [
      {
        value: 'AAA010101AAA',
        label: 'ZZ TEST ÁRBOL',
        razonSocial: 'ZZ TEST ÁRBOL',
        rfc: 'AAA010101AAA',
        etiquetas: ['CSF', 'IMSS'],
      },
      {
        value: 'BBB010101BBB',
        label: 'BBB010101BBB',
        razonSocial: 'BBB010101BBB',
        rfc: 'BBB010101BBB',
        etiquetas: ['32-D'],
      },
    ])
  })

  it('se busca por nombre sin acentos o por RFC', () => {
    const opciones = opcionesDelVisor(clientes)
    assert.equal(filtrarOpcionesClientes(opciones, 'arbol').length, 1)
    assert.equal(filtrarOpcionesClientes(opciones, 'bbb0101')[0].value, 'BBB010101BBB')
  })

  it('el visor abre el diálogo de la app en lugar de un q-select', () => {
    assert.doesNotMatch(visor, /<q-select/)
    assert.match(visor, /<SelectorClienteDialogo[^>]*sin-clave[^>]*@elegir="seleccionarCliente"/)
  })

  it('el diálogo acepta un RFC como valor y no habla de claves si no las hay', () => {
    assert.match(dialogo, /seleccionado: \{ type: \[Number, String\], default: null \}/)
    assert.match(dialogo, /sinClave: \{ type: Boolean, default: false \}/)
  })
})
