// Rebanada 63b-2: el cliente de casos, asignación de casos, auditorías y juntas se elige del catálogo
// con un solo componente (SelectorCliente; desde la 127, SelectorClienteCartera) y los formularios mandan siempre `cliente_id`.
// Pruebas de estructura (el código de los .vue) y de los servicios con api inyectada; sin red.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { cambiosDelCaso } from '../src/utils/caseRules.js'
import { crearAuditoriaService } from '../src/services/auditoriaService.js'
import { crearCaseService } from '../src/services/caseService.js'
import { crearJuntaService } from '../src/services/juntaService.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')
const plantillaDe = (fuente) => fuente.split('<script')[0]

const selector = leer('../src/components/SelectorClienteCartera.vue')
const casos = leer('../src/components/CaseFormDialog.vue')
const auditorias = leer('../src/components/AuditoriaFormDialog.vue')
const juntas = leer('../src/components/JuntaFormDialog.vue')
const ligar = leer('../src/components/LigarClientesDialog.vue')

describe('SelectorClienteCartera: un componente para los cuatro formularios (127)', () => {
  const plantilla = plantillaDe(selector)

  it('los formularios ya no importan el selector anterior (q-select): usan el de Recepción con la cartera', () => {
    for (const fuente of [casos, auditorias, juntas, ligar]) {
      assert.match(fuente, /import SelectorClienteCartera from '\.\/SelectorClienteCartera\.vue'/)
      assert.doesNotMatch(fuente, /from '\.\/SelectorCliente\.vue'/)
      assert.doesNotMatch(plantillaDe(fuente), /<SelectorCliente(?!Cartera)/)
    }
  })

  it('el campo se abre en el diálogo de Recepción (SelectorClienteDialogo), no en un q-select', () => {
    assert.doesNotMatch(plantilla, /<q-select/)
    assert.match(plantilla, /<SelectorClienteDialogo/)
    assert.match(plantilla, /readonly/)
  })

  it('la etiqueta se asocia con for/id, el asterisco lo pone el formulario y el error sale bajo el campo', () => {
    assert.match(plantilla, /:for="inputId"/)
    assert.match(plantilla, /:aria-required="requerido \? 'true' : 'false'"/)
    assert.match(plantilla, /:aria-describedby="describedBy"/)
    assert.match(plantilla, /:error-message="error"/)
  })

  it('muestra siempre la opción actual del registro aunque ya no sea elegible', () => {
    assert.match(selector, /actual: \{\s*type: Object/)
    assert.match(selector, /opcionesDeCartera\(elegibles\.value, opcionActual\.value\)/)
  })

  it('el estado vacío explica cómo conseguir el cliente', () => {
    assert.match(plantilla, /#sin-resultados/)
    assert.ok(plantilla.includes('Pídele a administración que lo dé de alta en Ajustes'))
    assert.match(plantilla, /<router-link :to="\{ name: 'mi-perfil' \}"/)
    assert.ok(plantilla.includes('«Vincular clientes»'))
    // 66d: una ayuda propia (`ayudaSinResultados`) va primero; sin ella, la de la cartera de siempre.
    assert.match(plantilla, /v-else-if="session\.trabajaCasos"/)
  })

  it('un registro antiguo muestra «Antes: …» y el componente deja enfocar el campo', () => {
    assert.match(plantilla, /<p v-if="antes"[^>]*>\s*Antes: \{\{ antes \}\}/)
    assert.match(selector, /defineExpose\(\{ focus \}\)/)
  })

  it('no usa colores sueltos', () => {
    assert.doesNotMatch(selector, /#[0-9a-fA-F]{3,8}\b/)
  })
})

describe('los cuatro formularios usan el selector y mandan cliente_id', () => {
  it('casos (también la asignación del administrador y los casos para auxiliares): selector obligatorio con su id', () => {
    assert.match(
      plantillaDe(casos),
      /<SelectorClienteCartera[\s\S]*?v-model="clienteId"[\s\S]*?input-id="client-field"/,
    )
    assert.match(plantillaDe(casos), /<label for="client-field"[\s\S]*?aria-hidden="true"/)
    assert.doesNotMatch(plantillaDe(casos), /v-model="client"/)
    assert.ok(casos.includes('Elige un cliente del catálogo.'))
    assert.match(casos, /cliente_id: clienteId\.value/)
    assert.doesNotMatch(casos, /cliente: clienteLimpio/)
  })

  it('la asignación del administrador pasa los datos sueltos al store (antes los pasaba en una lista y no se enviaban bien)', () => {
    assert.match(casos, /cases\.asignarCaso\(\s*contadorId\.value,\s*datosDelCaso\.cliente_id,/)
    assert.doesNotMatch(casos, /cases\.asignarCaso\(\s*contadorId\.value,\s*\[/)
    assert.match(casos, /cases\.crearCaso\(\s*datosDelCaso\.cliente_id,/)
  })

  it('al editar un caso antiguo sin cliente_id el selector arranca vacío con «Antes» y obliga a elegir', () => {
    assert.match(casos, /clienteId\.value = caso\?\.cliente_id \?\? null/)
    assert.match(
      casos,
      /modoEdicion\.value && !props\.caso\?\.cliente_id \? String\(props\.caso\?\.cliente \?\? ''\)/,
    )
    assert.match(
      casos,
      /if \(clienteId\.value === null\) \{\s*errores\[CASE_ERROR_CODES\.clientRequired\]/,
    )
    assert.match(plantillaDe(casos), /:actual="clienteActual"[\s\S]*?:antes="clienteAntes"/)
  })

  it('auditorías: selector obligatorio, el cliente entra en la foto y se envía clienteId', () => {
    assert.match(
      plantillaDe(auditorias),
      /<SelectorClienteCartera[\s\S]*?v-model="clienteId"[\s\S]*?input-id="aud-cliente"/,
    )
    assert.match(plantillaDe(auditorias), /<label for="aud-cliente"[\s\S]*?aria-hidden="true"/)
    assert.match(
      auditorias,
      /if \(clienteId\.value === null\) errores\.cliente = 'Elige un cliente del catálogo\.'/,
    )
    assert.match(auditorias, /JSON\.stringify\(\[\s*clienteId\.value,/)
    assert.match(auditorias, /clienteId: clienteId\.value,/)
    assert.match(auditorias, /clienteId\.value = a\?\.clienteId \?\? null/)
    assert.match(auditorias, /modoEdicion\.value && !props\.auditoria\?\.clienteId/)
  })

  it('juntas: selector opcional y limpiable que sustituye al botón «Elegir de mis clientes»', () => {
    assert.match(
      plantillaDe(juntas),
      /<SelectorClienteCartera[\s\S]*?v-model="clienteId"[\s\S]*?limpiable/,
    )
    assert.match(plantillaDe(juntas), /<label for="junta-cliente"/)
    assert.doesNotMatch(plantillaDe(juntas), /Elegir de mis clientes/)
    assert.doesNotMatch(juntas, /listarClientes/)
  })

  it('juntas: con cliente va su id; una junta antigua sin elegir conserva su texto; si no, se quita', () => {
    assert.match(
      juntas,
      /if \(clienteId\.value !== null\) return \{ clienteId: clienteId\.value \}/,
    )
    assert.match(
      juntas,
      /return clienteAntesVisible\.value\s*\? \{ cliente: clienteAntesVisible\.value \}\s*: \{ clienteId: null \}/,
    )
    assert.match(juntas, /\.\.\.datosDeCliente\(\)/)
  })

  it('el selector del formulario recibe el error del campo cliente para marcarlo', () => {
    for (const fuente of [casos, auditorias, juntas]) {
      assert.match(
        plantillaDe(fuente),
        /<SelectorClienteCartera[\s\S]*?:error="errorDeCampo\('(client_required|cliente)'\)"/,
      )
    }
  })
})

describe('cambiosDelCaso con cliente_id', () => {
  const guardado = {
    cliente: 'Gamesa',
    cliente_id: 5,
    estado: 'pendiente',
    prioridad: 'media',
    fecha_inicio: '2026-12-31 00:00:00',
  }
  const formulario = {
    clienteId: 5,
    estado: 'pendiente',
    prioridad: 'media',
    fechaInicio: '31-12-2026',
  }

  it('un caso antiguo sin cliente_id que no elige cliente no cuenta como cambio de cliente', () => {
    const antiguo = { ...guardado, cliente_id: null }
    assert.deepEqual(cambiosDelCaso(antiguo, { ...formulario, clienteId: null }), {})
  })

  it('elegir un cliente en un caso antiguo o cambiarlo envía cliente_id', () => {
    assert.deepEqual(cambiosDelCaso({ ...guardado, cliente_id: null }, formulario), {
      cliente_id: 5,
    })
    assert.deepEqual(cambiosDelCaso(guardado, { ...formulario, clienteId: 9 }), { cliente_id: 9 })
  })
})

describe('servicios con cliente_id', () => {
  it('actualizarCaso envía cliente_id y ya no el texto del cliente', async () => {
    const llamadas = []
    const api = {
      patch: async (url, cuerpo) => {
        llamadas.push({ url, cuerpo })
        return { data: { caso: { id: 9, estado: 'Pendiente', prioridad: 'Alta', cliente_id: 9 } } }
      },
    }
    await crearCaseService({ api }).actualizarCaso(9, { cliente_id: 9, cliente: 'texto' })
    assert.deepEqual(llamadas[0].cuerpo, { cliente_id: 9 })
  })

  it('registrarAuditoria y actualizarAuditoria envían cliente_id; la auditoría trae clienteId (null si es antigua)', async () => {
    const llamadas = []
    const auditoriaApi = { id: 1, cliente: 'Texto', estado: 'Pendiente', contadores: [] }
    const api = {
      post: async (url, cuerpo) => (
        llamadas.push({ url, cuerpo }),
        { data: { auditoria: { ...auditoriaApi, cliente_id: 4 } } }
      ),
      patch: async (url, cuerpo) => (
        llamadas.push({ url, cuerpo }),
        { data: { auditoria: auditoriaApi } }
      ),
    }
    const servicio = crearAuditoriaService({ api })
    const creada = await servicio.registrarAuditoria({ clienteId: 4, noExpediente: 'X' })
    const editada = await servicio.actualizarAuditoria(1, { clienteId: 4 })
    assert.deepEqual(llamadas[0].cuerpo, { cliente_id: 4, no_expediente: 'X' })
    assert.deepEqual(llamadas[1].cuerpo, { cliente_id: 4 })
    assert.equal(creada.clienteId, 4)
    assert.equal(editada.clienteId, null)
  })

  it('juntas: clienteId manda cliente_id, null lo quita y sin él viaja el texto de una junta antigua', async () => {
    const cuerpos = []
    const api = {
      post: async (url, cuerpo) => (cuerpos.push(cuerpo), { data: { junta: { id: 1 } } }),
    }
    const servicio = crearJuntaService({ api })
    const base = {
      titulo: 'Junta',
      inicio: '2026-11-18 09:00',
      fin: '2026-11-18 10:00',
      participantes: [],
    }
    await servicio.crear({ ...base, clienteId: 7, cliente: 'se ignora' })
    await servicio.crear({ ...base, clienteId: null })
    await servicio.crear({ ...base, cliente: ' Texto antiguo ' })
    assert.equal(cuerpos[0].cliente_id, 7)
    assert.ok(!('cliente' in cuerpos[0]))
    assert.equal(cuerpos[1].cliente_id, null)
    assert.ok(!('cliente' in cuerpos[1]))
    assert.equal(cuerpos[2].cliente, 'Texto antiguo')
    assert.ok(!('cliente_id' in cuerpos[2]))
  })
})
