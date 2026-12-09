import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = fs.readFileSync(fileURLToPath(new URL('./IndexPage.vue', import.meta.url)), 'utf8')
const PLANTILLA = FUENTE.replace(/<!--[\s\S]*?-->/g, '')
const CODIGO = PLANTILLA.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

describe('Recepción — grupos de clientes', () => {
  test('el grupo es opcional y solo aparece si hay grupos en el catálogo', () => {
    assert.match(PLANTILLA, /v-if="opcionesGrupos\.length"/)
    assert.match(PLANTILLA, /label="Grupo de clientes \(opcional\)"/)
    assert.match(CODIGO, /catalogos\.grupos = respuesta\?\.grupos \?\? \[\]/)
  })

  test('con un grupo se elige entre un folio por empresa y un solo folio del grupo', () => {
    assert.match(PLANTILLA, /¿Cómo se registra\?/)
    assert.match(PLANTILLA, /Un folio por empresa del grupo/)
    assert.match(PLANTILLA, /Un solo folio para todo el grupo/)
    assert.match(CODIGO, /modoGrupo: 'EMPRESAS'/)
  })

  test('un folio por empresa pide marcar empresas y crea un documento por cada una', () => {
    assert.match(PLANTILLA, /Empresas que reciben folio \*/)
    assert.match(CODIGO, /for \(const empresa of empresasDestino\)[\s\S]*?crearDocumento\(\{/)
    assert.match(CODIGO, /clienteId: empresa\.id/)
  })

  test('un solo folio manda grupoId y la empresa principal sale del grupo', () => {
    assert.match(CODIGO, /form\.modoGrupo === 'GRUPO'\) datos\.grupoId = form\.grupoId/)
    assert.match(PLANTILLA, /Empresa principal del grupo \*/)
  })

  test('el acuse guarda el grupo y un folio por empresa, y los archivos van a cada documento', () => {
    assert.match(CODIGO, /acuseData\.folios = creados\.map/)
    assert.match(CODIGO, /acuseData\.grupo = grupoSel\?\.nombre \?\? ''/)
    assert.match(CODIGO, /pendiente\.documentos\.flatMap/)
  })

  test('si falla una empresa a medias, quedan marcadas solo las que faltan', () => {
    assert.match(CODIGO, /form\.clientesGrupo = form\.clientesGrupo\.filter/)
  })
})
