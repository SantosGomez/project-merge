import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const FUENTE = fs.readFileSync(fileURLToPath(new URL('./IndexPage.vue', import.meta.url)), 'utf8')
const PLANTILLA = FUENTE.replace(/<!--[\s\S]*?-->/g, '')
const CODIGO = PLANTILLA.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

/** Cuerpo de una función flecha de primer nivel, hasta su `}` de cierre. */
const cuerpo = (nombre) => {
  const inicio = CODIGO.indexOf(nombre)
  assert.notEqual(inicio, -1, `falta ${nombre}`)
  return CODIGO.slice(inicio, CODIGO.indexOf('\n}', inicio))
}

describe('Recepción — grupos de clientes', () => {
  test('el grupo se elige en el mismo modal que el cliente, no en el formulario', () => {
    assert.doesNotMatch(PLANTILLA, /label="Grupo de clientes \(opcional\)"/)
    assert.doesNotMatch(PLANTILLA, /v-model="form\.modoGrupo"|v-model="form\.clientesGrupo"/)
    assert.match(PLANTILLA, /:grupos="opcionesGruposSelector"/)
    assert.match(PLANTILLA, /:grupo-actual="grupoActual"/)
    assert.match(PLANTILLA, /@elegir-grupo="elegirGrupo"/)
    assert.match(CODIGO, /catalogos\.grupos = respuesta\?\.grupos \?\? \[\]/)
  })

  test('el campo dice «Cliente o grupo» solo si hay grupos, y resume la elección', () => {
    assert.match(
      PLANTILLA,
      /:label="opcionesGruposSelector\.length \? 'Cliente o grupo \*' : 'Cliente \*'"/,
    )
    assert.match(PLANTILLA, /:hint="textoModoGrupo"/)
    assert.match(CODIGO, /\$\{form\.clientesGrupo\.length\} de \$\{total\} empresas/)
    assert.match(CODIGO, /Un folio por empresa · /)
    assert.match(CODIGO, /`Un solo folio a nombre de \$\{etiquetaCliente\.value\}`/)
  })

  test('con algo elegido el botón del campo dice «Cambiar»', () => {
    assert.match(PLANTILLA, /v-if="etiquetaQuienEntrega"[\s\S]*?label="Cambiar"/)
  })

  test('elegir un grupo guarda su modo, empresas y empresa principal', () => {
    const c = cuerpo('const elegirGrupo')
    assert.match(c, /form\.grupoId = grupoId/)
    assert.match(c, /form\.modoGrupo = modoGrupo/)
    assert.match(c, /form\.clientesGrupo = clientesGrupo/)
    assert.match(c, /form\.cliente = cliente/)
  })

  test('elegir un cliente suelto quita el grupo', () => {
    const c = cuerpo('const elegirCliente')
    assert.match(c, /form\.grupoId = null/)
    assert.match(c, /form\.clientesGrupo = \[\]/)
  })

  test('un folio por empresa crea un documento por cada una', () => {
    assert.match(CODIGO, /for \(const empresa of empresasDestino\)[\s\S]*?crearDocumento\(\{/)
    assert.match(CODIGO, /clienteId: empresa\.id/)
  })

  test('un solo folio manda grupoId', () => {
    assert.match(CODIGO, /form\.modoGrupo === 'GRUPO'\) datos\.grupoId = form\.grupoId/)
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
