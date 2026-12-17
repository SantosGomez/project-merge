// Rebanada 129: horas por proyecto especial (cronómetro, tiempo a mano, aviso fijo e informes).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { createPinia, setActivePinia } from 'pinia'

import { crearTiempoService } from '../src/services/tiempoService.js'
import { crearCronometroStore } from '../src/stores/cronometro.js'
import * as actividades from '../src/utils/actividades.js'
import * as informes from '../src/utils/informes.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8')
const plantillaDe = (fuente) => fuente.split('<script')[0]

// Api falsa: registra cada llamada y responde con el manejador recibido.
const crearApiFalsa = (responder) => {
  const llamadas = []
  const registrar = (metodo) => async (url, segundo) => {
    llamadas.push({ metodo, url, segundo })
    return responder(metodo, url, segundo)
  }
  return { llamadas, get: registrar('get'), post: registrar('post'), delete: registrar('delete') }
}

const bloqueProyecto = (extra = {}) => ({
  id: 9,
  cliente_id: null,
  tipo_id: null,
  proyecto_id: 7,
  mes: '2026-11',
  inicio: '2026-11-13 09:00:00',
  fin: null,
  minutos: null,
  cobrable: false,
  manual: false,
  cliente: null,
  tipo: null,
  proyecto_nombre: 'Auditoría interna',
  ...extra,
})

const bloqueRenglon = (extra = {}) => ({
  id: 1,
  cliente_id: 10,
  tipo_id: 5,
  proyecto_id: null,
  mes: '2026-11',
  inicio: '2026-11-13 09:00:00',
  fin: null,
  minutos: null,
  cobrable: true,
  manual: false,
  cliente: 'Abarrotes',
  tipo: 'IVA',
  proyecto_nombre: null,
  ...extra,
})

describe('servicio de tiempo con proyectos', () => {
  it('inicia con el proyecto y sin cliente ni tipo', async () => {
    const api = crearApiFalsa(() => ({
      data: { activo: bloqueProyecto(), detenido: null, ahora: '2026-11-13 09:00:01' },
    }))
    const respuesta = await crearTiempoService({ api }).iniciar({ proyecto_id: 7, mes: '2026-11' })
    assert.deepEqual(api.llamadas[0], {
      metodo: 'post',
      url: '/tiempo/iniciar',
      segundo: { proyecto_id: 7, mes: '2026-11' },
    })
    assert.equal(respuesta.activo.proyecto_id, 7)
  })

  it('iniciar un renglón sigue mandando cliente, tipo y mes (sin proyecto)', async () => {
    const api = crearApiFalsa(() => ({
      data: { activo: bloqueRenglon(), detenido: null, ahora: '2026-11-13 09:00:01' },
    }))
    await crearTiempoService({ api }).iniciar({ cliente_id: 10, tipo_id: 5, mes: '2026-11' })
    assert.deepEqual(api.llamadas[0].segundo, { cliente_id: 10, tipo_id: 5, mes: '2026-11' })
  })

  it('lista los bloques de un proyecto con proyecto_id y mes en la consulta', async () => {
    const api = crearApiFalsa(() => ({ data: { bloques: [bloqueProyecto({ minutos: 5 })] } }))
    const lista = await crearTiempoService({ api }).listarBloques({
      proyecto_id: 7,
      mes: '2026-11',
    })
    assert.equal(api.llamadas[0].url, '/tiempo')
    assert.deepEqual(api.llamadas[0].segundo, { params: { proyecto_id: 7, mes: '2026-11' } })
    assert.equal(lista.length, 1)
  })

  it('agrega tiempo a mano a un proyecto', async () => {
    const api = crearApiFalsa(() => ({ data: { bloque: bloqueProyecto({ minutos: 25 }) } }))
    const bloque = await crearTiempoService({ api }).agregarManual({
      proyecto_id: 7,
      mes: '2026-11',
      minutos: 25,
    })
    assert.deepEqual(api.llamadas[0].segundo, { proyecto_id: 7, mes: '2026-11', minutos: 25 })
    assert.equal(bloque.minutos, 25)
  })

  it('lista los proyectos activos del mes con sus minutos propios', async () => {
    const proyectos = [{ id: 7, nombre: 'Auditoría interna', cliente_nombre: null, minutos: 75 }]
    const api = crearApiFalsa(() => ({ data: { proyectos } }))
    const lista = await crearTiempoService({ api }).listarProyectos('2026-11')
    assert.equal(api.llamadas[0].metodo, 'get')
    assert.equal(api.llamadas[0].url, '/tiempo/proyectos')
    assert.deepEqual(api.llamadas[0].segundo, { params: { mes: '2026-11' } })
    assert.deepEqual(lista, proyectos)
  })

  it('consultarProyectos avisa si «Proyectos especiales» está apagado y, sin aviso, lo da por encendido', async () => {
    const apagado = crearApiFalsa(() => ({ data: { proyectos: [], habilitado: false } }))
    assert.deepEqual(await crearTiempoService({ api: apagado }).consultarProyectos('2026-11'), {
      proyectos: [],
      habilitado: false,
    })
    const encendido = crearApiFalsa(() => ({ data: { proyectos: [{ id: 7 }], habilitado: true } }))
    assert.equal(
      (await crearTiempoService({ api: encendido }).consultarProyectos('2026-11')).habilitado,
      true,
    )
    const sinAviso = crearApiFalsa(() => ({ data: { proyectos: [] } }))
    assert.equal(
      (await crearTiempoService({ api: sinAviso }).consultarProyectos('2026-11')).habilitado,
      true,
    )
  })

  it('rechaza una respuesta de proyectos sin la forma esperada', async () => {
    const api = crearApiFalsa(() => ({ data: {} }))
    await assert.rejects(crearTiempoService({ api }).listarProyectos('2026-11'), {
      estado: 'respuesta_inesperada',
    })
  })
})

describe('textos de un bloque de proyecto', () => {
  it('esDeProyecto distingue un bloque de proyecto de uno de renglón', () => {
    assert.equal(actividades.esDeProyecto(bloqueProyecto()), true)
    assert.equal(actividades.esDeProyecto(bloqueRenglon()), false)
    assert.equal(actividades.esDeProyecto({ cliente_id: 1 }), false, 'sin el campo: es de renglón')
    assert.equal(actividades.esDeProyecto(null), false)
  })

  it('descripcionDeBloque dice el proyecto o el cliente y el tipo', () => {
    assert.equal(
      actividades.descripcionDeBloque(bloqueProyecto()),
      '«Auditoría interna» (proyecto especial)',
    )
    assert.equal(actividades.descripcionDeBloque(bloqueRenglon()), '«Abarrotes», IVA')
  })

  it('nombreAccesibleDeBloque no usa comillas y sirve para aria-label', () => {
    assert.equal(
      actividades.nombreAccesibleDeBloque(bloqueProyecto()),
      'proyecto Auditoría interna',
    )
    assert.equal(actividades.nombreAccesibleDeBloque(bloqueRenglon()), 'Abarrotes, IVA')
  })

  it('destinoDeTiempo arma lo que se manda al servidor: el proyecto solo, o cliente y tipo', () => {
    assert.deepEqual(actividades.destinoDeTiempo({ proyecto_id: 7, cliente: 'x' }, '2026-11'), {
      proyecto_id: 7,
      mes: '2026-11',
    })
    assert.deepEqual(
      actividades.destinoDeTiempo({ cliente_id: 10, tipo_id: 5, cliente: 'x' }, '2026-11'),
      { cliente_id: 10, tipo_id: 5, mes: '2026-11' },
    )
  })
})

describe('store del cronómetro con proyectos', () => {
  const crear = (servicio) => {
    setActivePinia(createPinia())
    return crearCronometroStore({ tiempoService: servicio, reloj: () => 1_000_000 })()
  }

  it('iniciar un proyecto pasa el destino tal cual y deja su bloque como activo', async () => {
    let recibido = null
    const store = crear({
      iniciar: async (destino) => {
        recibido = destino
        return { activo: bloqueProyecto(), detenido: null, ahora: '2026-11-13 09:00:30' }
      },
    })
    const resultado = await store.iniciar({ proyecto_id: 7, mes: '2026-11' })
    assert.deepEqual(recibido, { proyecto_id: 7, mes: '2026-11' })
    assert.equal(resultado.ok, true)
    assert.equal(store.activo.proyecto_id, 7)
    assert.equal(store.activo.cliente, null, 'el activo conserva lo que dijo el servidor')
    assert.equal(store.segundos, 30)
  })

  it('lo detenido de un proyecto trae un nombre y un tipo legibles para los avisos de los renglones', async () => {
    const store = crear({
      iniciar: async () => ({
        activo: bloqueRenglon({ id: 2 }),
        detenido: bloqueProyecto({ minutos: 45 }),
        ahora: '2026-11-13 09:00:30',
      }),
    })
    const { detenido } = await store.iniciar({ cliente_id: 10, tipo_id: 5, mes: '2026-11' })
    assert.equal(detenido.minutos, 45)
    assert.equal(detenido.proyecto_id, 7)
    assert.equal(detenido.cliente, 'Auditoría interna')
    assert.equal(detenido.tipo, 'Proyecto especial')
  })

  it('lo detenido de un renglón no se toca', async () => {
    const store = crear({
      iniciar: async () => ({
        activo: bloqueProyecto(),
        detenido: bloqueRenglon({ minutos: 3 }),
        ahora: '2026-11-13 09:00:30',
      }),
    })
    const { detenido } = await store.iniciar({ proyecto_id: 7, mes: '2026-11' })
    assert.equal(detenido.cliente, 'Abarrotes')
    assert.equal(detenido.tipo, 'IVA')
  })
})

describe('informes con bloques de proyecto', () => {
  const bloqueDeInforme = (extra = {}) => ({
    id: 5,
    fecha: '2026-10-05',
    cliente_id: null,
    cliente: null,
    tipo_id: null,
    tipo: null,
    proyecto_id: 7,
    proyecto: 'Auditoría interna',
    inicio: '2026-10-05 09:00:00',
    fin: '2026-10-05 10:30:00',
    minutos: 90,
    cobrable: false,
    manual: false,
    ...extra,
  })

  it('el CSV trae la columna Proyecto y deja cliente y tipo en «—»', () => {
    assert.deepEqual(informes.COLUMNAS_CSV, [
      'Fecha',
      'Cliente',
      'Tipo',
      'Proyecto',
      'Inicio',
      'Fin',
      'Minutos',
      'Horas',
      'Cobrable',
      'A mano',
    ])
    const filas = informes.armarCsv([bloqueDeInforme()]).replace(informes.BOM, '').split('\r\n')
    assert.equal(filas[1], '2026-10-05,—,—,Auditoría interna,09:00,10:30,90,1.50,No,No')
  })

  it('un bloque de renglón deja el proyecto en «—»', () => {
    const csv = informes.armarCsv([
      bloqueDeInforme({
        cliente_id: 1,
        cliente: 'Abarrotes',
        tipo_id: 2,
        tipo: 'IVA',
        proyecto_id: null,
        proyecto: null,
        cobrable: true,
      }),
    ])
    assert.equal(
      csv.replace(informes.BOM, '').split('\r\n')[1],
      '2026-10-05,Abarrotes,IVA,—,09:00,10:30,90,1.50,Sí,No',
    )
  })

  it('el nombre de un proyecto que empieza con un signo de fórmula se neutraliza', () => {
    const csv = informes.armarCsv([bloqueDeInforme({ proyecto: '=SUMA(A1)' })])
    assert.ok(csv.includes(",'=SUMA(A1),"))
  })

  it('datosDeBloque da cliente, tipo y proyecto con «—» donde no hay', () => {
    assert.deepEqual(informes.datosDeBloque(bloqueDeInforme()), {
      cliente: '—',
      tipo: '—',
      proyecto: 'Auditoría interna',
    })
  })
})

describe('componentes de proyectos en «Mis actividades»', () => {
  it('existe la tarjeta «Proyectos especiales» y la lista del mes la usa con su mes', () => {
    assert.ok(existsSync(ruta('../src/components/ProyectosTiempo.vue')))
    const lista = plantillaDe(leer('../src/components/ListaDelMes.vue'))
    assert.match(lista, /<ProyectosTiempo[^>]*:mes="mes"/)
  })

  it('la tarjeta usa Quasar, no se muestra sin proyectos y trae «Iniciar»/«Detener» y el tiempo propio', () => {
    const fuente = leer('../src/components/ProyectosTiempo.vue')
    const plantilla = plantillaDe(fuente)
    assert.match(plantilla, /Proyectos especiales/)
    assert.match(plantilla, /<q-card/)
    assert.match(plantilla, /<q-btn/)
    assert.match(plantilla, /Iniciar/)
    assert.match(plantilla, /Detener/)
    assert.match(plantilla, /role="timer"/)
    assert.match(plantilla, /formatearDuracion\(proyecto\.minutos\)/)
    assert.match(plantilla, /TiempoRegistradoDialog/)
    // Rebanada 131: la tarjeta siempre se ve (ofrece «Proponer proyecto»); sin proyectos activos dice por qué está vacía.
    assert.doesNotMatch(plantilla, /v-if="proyectos\.length > 0 \|\| error"/)
    assert.match(plantilla, /v-else-if="proyectos\.length === 0"/)
    assert.match(plantilla, /<q-tooltip/)
    assert.match(fuente, /control-touch/)
    assert.match(fuente, /consultarProyectos/)
  })

  it('la tarjeta no se muestra mientras «Proyectos especiales» esté apagado (nada de «Proponer proyecto»)', () => {
    const fuente = leer('../src/components/ProyectosTiempo.vue')
    assert.match(plantillaDe(fuente), /<q-card[^>]*\sv-if="habilitado"/)
    assert.match(fuente, /const habilitado = ref\(false\)/)
    assert.match(fuente, /habilitado\.value = resultado\.habilitado/)
  })

  it('la tarjeta relee en silencio al cambiar el tiempo y al volver a la ventana', () => {
    const fuente = leer('../src/components/ProyectosTiempo.vue')
    assert.match(fuente, /cronometro\.cambios/)
    assert.match(fuente, /silencioso: true/)
    assert.match(fuente, /visibilitychange/)
    assert.match(fuente, /removeEventListener\('visibilitychange'/)
    assert.match(fuente, /cronometro\.iniciar\(\{\s*proyecto_id/)
  })

  it('no usa colores sueltos ni new Date de texto', () => {
    const fuente = leer('../src/components/ProyectosTiempo.vue')
    assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b/)
    assert.doesNotMatch(fuente, /new Date\(['"`]/)
  })

  it('el aviso fijo muestra el nombre del proyecto en lugar de cliente y tipo', () => {
    const plantilla = plantillaDe(leer('../src/components/CronometroActivo.vue'))
    assert.match(plantilla, /activo\.proyecto_nombre/)
    assert.match(plantilla, /TIPO_PROYECTO_ESPECIAL/)
    assert.match(plantilla, /activo\.cliente/)
    assert.match(plantilla, /nombreAccesibleDeBloque/)
  })

  it('«Tiempo registrado» sirve también para un proyecto (bloques, agregar a mano y borrar)', () => {
    const fuente = leer('../src/components/TiempoRegistradoDialog.vue')
    assert.match(fuente, /destinoDeTiempo/)
    assert.match(fuente, /proyecto_nombre/)
    assert.match(fuente, /esDeProyecto/)
  })

  it('el informe muestra la columna Proyecto y no deja filas de barras sin llave', () => {
    const fuente = leer('../src/components/InformesActividades.vue')
    assert.match(fuente, /name: 'proyecto'/)
    assert.match(fuente, /datosDeBloque/)
    assert.match(fuente, /fila\.cliente_id \?\?/)
    assert.match(fuente, /fila\.tipo_id \?\?/)
  })
})
