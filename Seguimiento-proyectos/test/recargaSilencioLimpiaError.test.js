// Rebanada 78: una recarga en silencio que trae datos quita el aviso de error de la carga inicial.
// El store de casos se prueba por comportamiento; las páginas, leyendo su fuente (como el resto del proyecto).

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { beforeEach } from 'node:test'

import { createPinia, setActivePinia } from 'pinia'

import { crearCasesStore } from '../src/stores/cases.js'

const ERROR_RED = {
  estado: 'red',
  mensaje: 'Qué ocurrió: no hay conexión. Sobre: tus casos. Qué hacer: verifica tu conexión.',
  codigoHttp: null,
  datos: null,
}

const montarStore = (servicio) => crearCasesStore({ caseService: servicio })()

beforeEach(() => setActivePinia(createPinia()))

test('casos: tras un error de carga inicial, una recarga en silencio con datos quita el error', async () => {
  let falla = true
  const servicio = {
    async getMisCasos() {
      if (falla) throw ERROR_RED
      return [{ id: 1, cliente: 'Ñandú', estado: 'pendiente', prioridad: 'alta', contador_id: 3 }]
    },
  }
  const store = montarStore(servicio)
  await store.cargarCasos()
  assert.ok(store.error, 'la carga inicial deja el error')

  falla = false
  await store.refrescarEnSilencio()

  assert.equal(store.error, null)
  assert.equal(store.casos.length, 1)
})

test('casos: una recarga en silencio fallida no cambia datos ni error', async () => {
  const servicio = {
    async getMisCasos() {
      return [{ id: 1, cliente: 'Ñandú', estado: 'pendiente', prioridad: 'alta', contador_id: 3 }]
    },
  }
  const store = montarStore(servicio)
  await store.cargarCasos()

  servicio.getMisCasos = async () => {
    throw ERROR_RED
  }
  await store.refrescarEnSilencio()

  assert.equal(store.error, null)
  assert.equal(store.casos.length, 1)
})

const fuente = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')
const bloque = (texto, inicio, fin) => {
  const desde = texto.indexOf(inicio)
  assert.ok(desde >= 0, `no está «${inicio}»`)
  return texto.slice(desde, texto.indexOf(fin, desde))
}

test('Auditorías: la recarga en silencio corre aun con error de carga y lo limpia al traer datos', () => {
  const texto = fuente('../src/pages/AuditoriasPage.vue')
  const refresco = bloque(texto, 'const refrescarEnSilencio', '// Al volver a la ventana')
  assert.doesNotMatch(refresco, /errorCarga\.value\)\s*return/)
  assert.match(refresco, /errorCarga\.value = null/)
})

test('Ficha de auditoría: la recarga en silencio corre aun con error de carga y lo limpia', () => {
  const texto = fuente('../src/pages/AuditoriaFichaPage.vue')
  const refresco = bloque(texto, 'const refrescarEnSilencio', 'const dejarDeEscuchar')
  assert.doesNotMatch(refresco, /errorCarga\.value \|\|/)
  assert.match(refresco, /errorCarga\.value = null/)
})

test('Mi perfil: la recarga en silencio corre aun con error de cuenta o de contador y los limpia', () => {
  const texto = fuente('../src/pages/ContadorAuxiliaresPage.vue')
  const refresco = bloque(texto, 'const refrescarEnSilencio', 'const alVolver')
  assert.doesNotMatch(refresco, /!errorPerfil\.value/)
  assert.doesNotMatch(refresco, /!errorContadores\.value/)
  assert.match(refresco, /errorPerfil\.value = null/)
  assert.match(refresco, /errorContadores\.value = null/)
})
