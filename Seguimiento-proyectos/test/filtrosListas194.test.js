// Filtros por semáforo (Documentos › Clientes), en Aprobaciones y por responsable (Proyectos) (rebanada 194).

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { TODOS } from '../src/utils/filtrosLista.js'
import {
  OPCIONES_SEMAFORO,
  etiquetaDeSemaforo,
} from '../src/modulos/documentos/composables/semaforoVista.js'
import {
  camposDeAprobaciones,
  cumpleFiltrosDeAprobaciones,
  filtrosDeAprobacionesVacios,
  muestraFiltros,
} from '../src/modulos/rh/logica/filtrosAprobaciones.js'
import { conResponsablesDe } from '../src/utils/responsablesDeProyectos.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')

describe('Documentos › Clientes: filtro por semáforo', () => {
  it('ofrece los cuatro estados del servidor con el mismo texto que la tabla', () => {
    assert.deepEqual(
      OPCIONES_SEMAFORO.map((o) => o.label),
      ['Todos', 'Rojo', 'Ámbar', 'Verde', 'Neutro'],
    )
    const servidor = leer('../../Backend/src/modulos/documentos/logica/semaforo.mjs')
    for (const { value, label } of OPCIONES_SEMAFORO.slice(1)) {
      assert.equal(label, etiquetaDeSemaforo(value))
      assert.ok(servidor.includes(`'${value}'`), value)
    }
  })

  it('la tabla usa la lista filtrada y dice cuántos muestra', () => {
    const pagina = leer('../src/modulos/documentos/pages/ClientesPage.vue')
    assert.match(pagina, /:rows="clientesVisibles"/)
    assert.match(
      pagina,
      /Mostrando \{\{ clientesVisibles\.length \}\} de \{\{ clientes\.length \}\}/,
    )
  })
})

describe('Aprobaciones: persona, tipo y mes', () => {
  const SOLICITUDES = [
    {
      id: 1,
      usuario_id: 7,
      nombre_solicitante: 'Zoe',
      tipo: 'permiso',
      fecha_inicio: '2026-12-10',
      fecha_fin: '2026-12-10',
    },
    {
      id: 2,
      usuario_id: 8,
      nombre_solicitante: 'Ana',
      tipo: 'vacaciones',
      fecha_inicio: '2026-12-28',
      fecha_fin: '2027-02-02',
    },
    {
      id: 3,
      usuario_id: 7,
      nombre_solicitante: 'Zoe',
      tipo: 'vacaciones',
      fecha_inicio: '2027-03-01',
      fecha_fin: null,
    },
  ]
  const ids = (filtros) =>
    SOLICITUDES.filter((s) =>
      cumpleFiltrosDeAprobaciones(s, { ...filtrosDeAprobacionesVacios(), ...filtros }),
    ).map((s) => s.id)

  it('filtra por persona y por tipo, y se suman', () => {
    assert.deepEqual(ids({}), [1, 2, 3])
    assert.deepEqual(ids({ persona: 7 }), [1, 3])
    assert.deepEqual(ids({ tipo: 'permiso' }), [1])
    assert.deepEqual(ids({ tipo: 'vacaciones' }), [2, 3])
    assert.deepEqual(ids({ persona: 7, tipo: 'vacaciones' }), [3])
  })

  it('el mes cuenta todos los que toca la solicitud, también al cambiar de año', () => {
    assert.deepEqual(ids({ mes: '2026-12' }), [1, 2])
    assert.deepEqual(ids({ mes: '2027-01' }), [2])
    assert.deepEqual(ids({ mes: '2027-02' }), [2])
    assert.deepEqual(ids({ mes: '2027-03' }), [3])
  })

  it('las opciones salen de las solicitudes: personas por nombre y meses en orden', () => {
    const [persona, tipo, mes] = camposDeAprobaciones(SOLICITUDES)
    assert.deepEqual(
      persona.opciones.map((o) => o.label),
      ['Todas', 'Ana', 'Zoe'],
    )
    assert.deepEqual(
      tipo.opciones.map((o) => o.label),
      ['Todos', 'Permiso', 'Vacaciones'],
    )
    assert.deepEqual(
      mes.opciones.map((o) => o.value),
      [TODOS, '2026-12', '2027-01', '2027-02', '2027-03'],
    )
    assert.equal(mes.opciones[1].label, 'Diciembre de 2026')
  })

  it('con una sola solicitud los filtros se ocultan, salvo que haya uno puesto que quitar', () => {
    const vacios = filtrosDeAprobacionesVacios()
    const puesto = { ...vacios, tipo: 'vacaciones' }
    assert.equal(muestraFiltros(2, vacios), true)
    assert.equal(muestraFiltros(1, vacios), false)
    assert.equal(muestraFiltros(1, puesto), true)
    assert.equal(muestraFiltros(0, puesto), false)
    const pagina = leer('../src/modulos/rh/pages/AprobacionesPage.vue')
    assert.match(pagina, /&& muestraFiltros\(solicitudes\.length, filtros\)/)
  })

  it('un aviso de la campana quita los filtros para que la solicitud quede a la vista', () => {
    const pagina = leer('../src/modulos/rh/pages/AprobacionesPage.vue')
    assert.match(pagina, /usarAvisoDeCampana\(\(\) => \{\s*limpiarFiltros\(\)/)
    assert.match(pagina, /v-for="solicitud in solicitudesVisibles"/)
  })
})

describe('Proyectos especiales: responsable', () => {
  const proyecto = (id, nombre) => ({ responsable_id: id, responsable_nombre: nombre })

  it('junta a los responsables sin repetir y recuerda a los que otro filtro dejó fuera', () => {
    const todos = conResponsablesDe(
      [],
      [proyecto(2, 'Zoe'), proyecto(1, 'Ana'), proyecto(2, 'Zoe')],
    )
    assert.deepEqual(todos, [
      { value: 1, label: 'Ana' },
      { value: 2, label: 'Zoe' },
    ])
    assert.deepEqual(conResponsablesDe(todos, [proyecto(1, 'Ana')]), todos)
    assert.deepEqual(conResponsablesDe(todos, []), todos)
  })

  it('la lista, el aviso de «sin coincidencias» y «Quitar filtros» lo toman en cuenta', () => {
    const pagina = leer('../src/pages/ProyectosPage.vue')
    assert.match(pagina, /v-else-if="proyectosVisibles\.length === 0"/)
    assert.match(pagina, /:rows="proyectosVisibles"/)
    assert.doesNotMatch(pagina, /in proyectos"/)
    assert.match(pagina, /const quitarFiltros = \(\) => \{[^}]*filtroResponsable\.value = TODOS/)
  })
})
