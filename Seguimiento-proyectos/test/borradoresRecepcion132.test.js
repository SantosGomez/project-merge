import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { vistaInicialDocumentos, tieneAccesoDocumentos } from '../src/utils/modulos.js'
import { nivelPorOmision, puedeRecibirSeccion, seccionesDe } from '../src/utils/permisosCatalogo.js'
import { nombreDeSeccion, ayudaDeSeccion } from '../src/utils/permisosUsuario.js'

const leer = (ruta) => fs.readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8')

/*
 * Rebanada 132: «Borradores de recepción». Un contador la recibe por excepción y prepara la recepción
 * (sin firmas, archivos ni registro) para que recepción la termine.
 */
describe('sección «Borradores de recepción» (132)', () => {
  it('está en el catálogo, ningún rol la tiene y solo el contador la puede recibir', () => {
    assert.ok(seccionesDe('documentos').includes('borradores'))
    for (const rol of ['administrador', 'contador', 'recepcionista', 'practicante', 'sistemas']) {
      assert.equal(nivelPorOmision('documentos', rol, 'borradores'), 'sin_acceso', rol)
    }
    assert.equal(puedeRecibirSeccion('documentos', 'contador', 'borradores'), true)
    assert.equal(puedeRecibirSeccion('documentos', 'recepcionista', 'borradores'), false)
  })

  it('«Permisos» la nombra y la explica', () => {
    assert.equal(nombreDeSeccion('documentos', 'borradores'), 'Borradores de recepción')
    assert.match(ayudaDeSeccion('documentos', 'borradores'), /sin firmas/i)
  })

  it('con solo esa sección, el módulo se abre y la vista inicial son los borradores', () => {
    const sesion = {
      modulos: [{ modulo: 'documentos', rol: 'contador' }],
      permisos: {
        documentos: {
          recepcion: 'sin_acceso',
          direccionamiento: 'sin_acceso',
          dashboard: 'sin_acceso',
          clientes: 'sin_acceso',
          seguimiento: 'sin_acceso',
          resumen: 'sin_acceso',
          borradores: 'edicion',
        },
      },
    }
    assert.equal(tieneAccesoDocumentos(sesion), true)
    assert.equal(vistaInicialDocumentos(sesion), 'doc-borradores')
  })

  it('un contador que ya ve «Documentos» sigue entrando por ahí', () => {
    const sesion = {
      modulos: [{ modulo: 'documentos', rol: 'contador' }],
      permisos: { documentos: { dashboard: 'edicion', borradores: 'edicion' } },
    }
    assert.equal(vistaInicialDocumentos(sesion), 'doc-dashboard')
  })

  it('el router tiene la ruta, con la misma página de recepción y la sección «borradores»', () => {
    const router = leer('../src/router/index.js')
    assert.match(
      router,
      /rutaDocumentos\(\s*'borradores',\s*'doc-borradores',\s*\(\) => import\('..\/modulos\/documentos\/pages\/IndexPage\.vue'\),\s*'borradores',\s*'Borradores de recepción'/,
    )
  })

  it('el menú de documentos ofrece «Borradores» solo con acceso a la sección', () => {
    const layout = leer('../src/layouts/MaquetaLayout.vue')
    assert.match(layout, /opcion\(\s*'doc-borradores',\s*'Borradores'/)
  })
})

describe('«Nueva recepción» en modo borrador (132)', () => {
  const pagina = leer('../src/modulos/documentos/pages/IndexPage.vue')

  it('sin «Nueva recepción» pero con «Borradores», el formulario no se bloquea', () => {
    assert.match(pagina, /const soloBorrador = computed\(/)
    assert.match(
      pagina,
      /formularioBloqueado = computed\(\s*\(\) => catalogoFaltante\.value \|\| \(soloLectura\.value && !soloBorrador\.value\)/,
    )
  })

  it('en modo borrador no hay firmas, archivos ni «Registrar y generar acuse»', () => {
    assert.match(pagina, /v-if="!soloBorrador"[\s\S]{0,200}type="submit"/)
    assert.match(
      pagina,
      /<q-file[\s\S]{0,40}v-show="!soloBorrador"|v-show="!soloBorrador"[\s\S]{0,80}<q-file/,
    )
    assert.match(pagina, /<div v-show="!soloBorrador" class="row q-col-gutter-md">/)
  })

  it('el aviso de solo lectura no sale en modo borrador y se explica qué hace la pantalla', () => {
    assert.match(pagina, /v-if="soloLectura && !soloBorrador"/)
    assert.match(pagina, /v-if="soloBorrador"[\s\S]{0,400}Recepción/)
  })

  it('el menú de borradores dice quién guardó cada uno', () => {
    assert.match(pagina, /b\.autor/)
  })
})
