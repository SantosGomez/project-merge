/**
 * Oráculos de `pages/ResumenPage.vue` (rebanada 97): la ruta y la opción de menú existen con su sección,
 * el servicio pide `/resumen` y la pantalla recarga en silencio al volver a la pestaña.
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { obtenerResumen } from '../servicios/api.js'
import { nivelPorOmision } from '../../../utils/permisosCatalogo.js'

const leer = (ruta) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8')
const PAGINA = leer('./ResumenPage.vue')
const ROUTER = leer('../../../router/index.js')
const LAYOUT = leer('../../../layouts/MaquetaLayout.vue')

describe('ResumenPage: pantalla «Resumen» del administrador', () => {
  test('la ruta /documentos/resumen declara la sección resumen', () => {
    assert.match(ROUTER, /'resumen',\s*'doc-resumen',[\s\S]*?ResumenPage\.vue[\s\S]*?'resumen',/)
  })

  test('el menú del módulo (dock y lateral comparten opcionesDocumentos) tiene «Resumen»', () => {
    assert.match(LAYOUT, /opcion\('doc-resumen', 'Resumen',[^)]*'resumen'\)/)
  })

  test('solo el administrador tiene la sección por omisión', () => {
    assert.equal(nivelPorOmision('documentos', 'administrador', 'resumen'), 'lectura')
    for (const rol of ['contador', 'recepcionista', 'practicante', 'sistemas']) {
      assert.equal(nivelPorOmision('documentos', rol, 'resumen'), 'sin_acceso', rol)
    }
  })

  test('el servicio pide /doc/resumen con el periodo', () => {
    assert.equal(typeof obtenerResumen, 'function')
    assert.match(
      leer('../servicios/api.js'),
      /\/resumen\?periodo=\$\{encodeURIComponent\(periodo\)\}/,
    )
  })

  test('recarga en silencio en visibilitychange y lo limpia al salir', () => {
    assert.match(PAGINA, /addEventListener\('visibilitychange'/)
    assert.match(PAGINA, /removeEventListener\('visibilitychange'/)
  })

  test('no usa hexadecimales sueltos y el estado de error trae «Reintentar»', () => {
    assert.doesNotMatch(PAGINA, /#[0-9a-fA-F]{3,6}\b/)
    assert.match(PAGINA, /Reintentar/)
  })
})
