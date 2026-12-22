// Rebanada 153: los hallazgos menores de la revisión de interfaz.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { SECCIONES_SEGUIMIENTO } from '../src/utils/modulos.js'

const leer = (ruta) => readFileSync(new URL(`../src/${ruta}`, import.meta.url), 'utf8')

describe('movimiento', () => {
  it('la píldora de las pestañas se desliza en 250 ms', () => {
    const estilos = leer('css/app.scss')
    const pildora = estilos.slice(
      estilos.indexOf('.pestanas-deslizantes--animada'),
      estilos.indexOf('/* fin pestanas-deslizantes */'),
    )
    assert.doesNotMatch(pildora, /450ms/)
    assert.equal(pildora.match(/(left|width) 250ms/g).length, 4)
  })

  it('el chip responde al presionar y su color cambia en 300 ms', () => {
    const [transicion] = leer('components/CumplimientoChip.vue').match(/ {2}transition:[^;]*;/)
    assert.match(transicion, /transform 120ms/)
    assert.match(transicion, /background-color 300ms/)
  })
})

describe('Recursos Humanos', () => {
  const mias = leer('modulos/rh/pages/MisSolicitudesPage.vue')

  it('al crear una solicitud la lista no vuelve al esqueleto', () => {
    assert.equal(mias.match(/@creada="cargar\(true\)"/g).length, 2)
  })

  it('si falla la primera carga se ve el error, no «sin solicitudes», y no se culpa al saldo', () => {
    assert.match(mias, /if \(cargando\.value\) errorCarga\.value = error/)
    assert.match(mias, /!saldo && !cargando && !errorCarga"/)
  })

  it('los dos botones van en un renglón fuera del celular', () => {
    assert.match(mias, /\.rh-pagina__botones \{[^}]*flex-shrink: 0;/)
  })
})

describe('la pantalla se llama «Resumen del despacho»', () => {
  it('en el menú, el título y el encabezado; «Mi equipo» conserva el suyo', () => {
    const datos = SECCIONES_SEGUIMIENTO.find((s) => s.seccion === 'resumen_equipo')
    assert.equal(datos.nombre, 'Resumen del despacho')
    assert.equal(datos.ariaLabel, 'Ir al resumen del despacho')
    assert.match(
      leer('pages/AdminDashboardPage.vue'),
      /<ResumenEquipo\s[^>]*titulo="Resumen del despacho"/,
    )
    assert.doesNotMatch(leer('components/MiEquipo.vue'), /Resumen del despacho/)
  })
})

describe('Cumplimientos', () => {
  it('el encabezado «Seleccionar» cabe sin partirse', () => {
    assert.match(
      leer('pages/CumplimientosPage.vue'),
      /\.cumplimientos-page__celda--seleccion \{\s+width: 88px;\s+max-width: 88px;/,
    )
  })
})
