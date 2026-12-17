// «El contador propone un proyecto y gerencia lo aprueba» (rebanada 131): servicio, tarjeta de «Mis actividades»,
// diálogo de propuesta, vista de gerencia y diálogo de rechazo. Sin navegador y sin red.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { crearProyectoService } from '../src/services/proyectoService.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8')
const plantillaDe = (fuente) => fuente.split('<script')[0]

/** API falsa que guarda las llamadas y responde con lo que se le indique. */
const apiFalsa = (respuesta) => {
  const llamadas = []
  const responder =
    (metodo) =>
    async (url, ...resto) => {
      llamadas.push({ metodo, url, resto })
      return { data: respuesta }
    }
  return { llamadas, get: responder('get'), post: responder('post'), patch: responder('patch') }
}

describe('131: servicio de propuestas', () => {
  it('proponer hace POST a /proyectos/propuestas y devuelve el proyecto', async () => {
    const api = apiFalsa({ proyecto: { id: 9, estado: 'propuesto' } })
    const proyecto = await crearProyectoService({ api }).proponer({ nombre: 'Auditoría interna' })
    assert.deepEqual(proyecto, { id: 9, estado: 'propuesto' })
    assert.equal(api.llamadas[0].metodo, 'post')
    assert.equal(api.llamadas[0].url, '/proyectos/propuestas')
    assert.deepEqual(api.llamadas[0].resto[0], { nombre: 'Auditoría interna' })
  })

  it('listarMisPropuestas lee /proyectos/mis-propuestas y devuelve la lista', async () => {
    const api = apiFalsa({ propuestas: [{ id: 1 }] })
    assert.deepEqual(await crearProyectoService({ api }).listarMisPropuestas(), [{ id: 1 }])
    assert.equal(api.llamadas[0].metodo, 'get')
    assert.equal(api.llamadas[0].url, '/proyectos/mis-propuestas')
  })

  it('aprobar y rechazar hacen POST a su ruta; el motivo solo va si tiene texto', async () => {
    const api = apiFalsa({ proyecto: { id: 4 } })
    const servicio = crearProyectoService({ api })
    assert.deepEqual(await servicio.aprobar(4), { id: 4 })
    assert.equal(api.llamadas[0].url, '/proyectos/4/aprobar')
    assert.deepEqual(await servicio.rechazar(4, '  No aplica  '), { id: 4 })
    assert.equal(api.llamadas[1].url, '/proyectos/4/rechazar')
    assert.deepEqual(api.llamadas[1].resto[0], { motivo: 'No aplica' })
    await servicio.rechazar(4, '   ')
    assert.deepEqual(api.llamadas[2].resto[0], {})
    await servicio.rechazar(4)
    assert.deepEqual(api.llamadas[3].resto[0], {})
  })

  it('una respuesta con otra forma da un error en lugar de datos rotos', async () => {
    const servicio = crearProyectoService({ api: apiFalsa({}) })
    await assert.rejects(() => servicio.proponer({ nombre: 'x' }))
    await assert.rejects(() => servicio.listarMisPropuestas())
    await assert.rejects(() => servicio.aprobar(1))
    await assert.rejects(() => servicio.rechazar(1, 'x'))
  })
})

describe('131: tarjeta «Proyectos especiales» de «Mis actividades»', () => {
  const fuente = leer('../src/components/ProyectosTiempo.vue')
  const plantilla = plantillaDe(fuente)

  it('siempre se ve (aunque no haya proyectos activos) y ofrece «Proponer proyecto»', () => {
    assert.doesNotMatch(plantilla, /v-if="proyectos\.length > 0 \|\| error"/)
    assert.match(plantilla, /label="Proponer proyecto"/)
    assert.match(plantilla, /<ProponerProyectoDialog/)
    assert.match(plantilla, /Todavía no hay proyectos activos/)
  })

  it('lista «Mis propuestas» con chip de estado y el motivo de un rechazo', () => {
    assert.match(plantilla, /Mis propuestas/)
    assert.match(fuente, /propuesto: 'En revisión'/)
    assert.match(fuente, /rechazado: 'Rechazada'/)
    assert.match(fuente, /activo: 'Activa'/)
    assert.match(plantilla, /motivo_rechazo/)
    assert.match(plantilla, /<q-chip/)
  })

  it('lee las propuestas con el servicio y las relee en silencio al volver a la ventana y tras proponer', () => {
    assert.match(fuente, /listarMisPropuestas/)
    assert.match(fuente, /cargarPropuestas\(\{ silencioso: true \}\)/)
    assert.match(fuente, /visibilitychange/)
  })

  it('las propuestas en revisión no tienen botón de cronómetro (solo lo tienen los proyectos activos)', () => {
    const propuestas = plantilla.split('Mis propuestas')[1] ?? ''
    assert.doesNotMatch(propuestas, /Iniciar|alternar\(/)
  })

  it('no hay colores sueltos: solo la paleta dg-*', () => {
    assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b/)
  })
})

describe('131: diálogo «Proponer proyecto»', () => {
  it('existe y sigue las convenciones de la app', () => {
    assert.ok(existsSync(ruta('../src/components/ProponerProyectoDialog.vue')))
    const dialogo = leer('../src/components/ProponerProyectoDialog.vue')
    assert.match(dialogo, /hayDatosSinGuardar/)
    assert.match(dialogo, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(dialogo, /@shake="pedirDescartar"/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /erroresCampo/)
    assert.match(dialogo, /enfocarPrimerError/)
    assert.match(dialogo, /<label for="propuesta-nombre"/)
    assert.match(dialogo, /aria-hidden="true" class="required-mark"/)
    assert.match(dialogo, /transition-show="dialogo-entra"/)
    assert.match(dialogo, /boton-presionable/)
    assert.doesNotMatch(dialogo, /#[0-9a-fA-F]{3,8}\b/)
  })

  it('pide nombre, descripción opcional y cliente opcional (selector de la cartera), y propone con el servicio', () => {
    const dialogo = leer('../src/components/ProponerProyectoDialog.vue')
    assert.match(dialogo, /maxlength="150"/)
    assert.match(dialogo, /maxlength="2000"/)
    assert.match(dialogo, /<SelectorClienteCartera/)
    assert.match(dialogo, /limpiable/)
    assert.match(dialogo, /Opcional: déjalo vacío si es un proyecto interno del despacho/)
    assert.match(dialogo, /proponer\(/)
    assert.match(dialogo, /emit\('propuesto'/)
    assert.match(dialogo, /Enviar propuesta/)
  })

  it('un error que nombra un campo (nombre repetido, límite de propuestas) se muestra en el diálogo', () => {
    const dialogo = leer('../src/components/ProponerProyectoDialog.vue')
    assert.match(dialogo, /sobre el campo/)
    assert.match(dialogo, /errorGuardado/)
  })
})

describe('131: vista de gerencia en /proyectos', () => {
  const pagina = leer('../src/pages/ProyectosPage.vue')
  const plantilla = plantillaDe(pagina)

  it('el filtro de estado trae «En revisión» y «Rechazado» y los chips los nombran', () => {
    assert.match(pagina, /value: 'propuesto', label: 'En revisión'/)
    assert.match(pagina, /value: 'rechazado', label: 'Rechazado'/)
    assert.match(pagina, /propuesto: 'En revisión'/)
    assert.match(pagina, /rechazado: 'Rechazado'/)
  })

  it('muestra «Propuesto por {persona}» y, si fue rechazado, su motivo', () => {
    assert.match(plantilla, /Propuesto por/)
    assert.match(plantilla, /propuesto_por_nombre/)
    assert.match(plantilla, /motivo_rechazo/)
  })

  it('«Aprobar» y «Rechazar» solo con nivel edicion y solo sobre propuestas en revisión', () => {
    assert.match(plantilla, /label="Aprobar"/)
    assert.match(plantilla, /label="Rechazar"/)
    assert.match(
      pagina,
      /const puedeResolver = \(proyecto\) =>\s*puedeEditar\.value && proyecto\.estado === 'propuesto'/,
    )
    assert.match(plantilla, /v-if="puedeResolver\(/)
    assert.match(plantilla, /<RechazarProyectoDialog/)
  })

  it('aprobar tiene bandera de reentrada y recarga la lista; un 409 se avisa', () => {
    assert.match(pagina, /resolviendoId/)
    assert.match(pagina, /aprobar\(/)
    assert.match(pagina, /cargar\(\{ enSilencio: true \}\)/)
  })

  it('no hay colores sueltos: solo la paleta dg-*', () => {
    assert.doesNotMatch(pagina, /#[0-9a-fA-F]{3,8}\b/)
  })
})

describe('131: diálogo «Rechazar propuesta»', () => {
  it('existe, pide un motivo opcional de hasta 500 caracteres y rechaza con el servicio', () => {
    assert.ok(existsSync(ruta('../src/components/RechazarProyectoDialog.vue')))
    const dialogo = leer('../src/components/RechazarProyectoDialog.vue')
    assert.match(dialogo, /maxlength="500"/)
    assert.match(dialogo, /<label for="rechazo-motivo"/)
    assert.match(dialogo, /Opcional/)
    assert.match(dialogo, /rechazar\(/)
    assert.match(dialogo, /emit\('resuelto'/)
    assert.match(dialogo, /hayDatosSinGuardar/)
    assert.match(dialogo, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(dialogo, /@shake="pedirDescartar"/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /transition-show="dialogo-entra"/)
    assert.doesNotMatch(dialogo, /#[0-9a-fA-F]{3,8}\b/)
  })
})

describe('131: editar una propuesta muestra un estado legible', () => {
  it('el estado «propuesto» sale como «En revisión», «rechazado» como «Rechazado» y es de solo lectura', () => {
    const formulario = leer('../src/components/ProyectoFormDialog.vue')
    assert.match(formulario, /value: 'propuesto', label: 'En revisión'/)
    assert.match(formulario, /value: 'rechazado', label: 'Rechazado'/)
    assert.match(formulario, /:readonly="estadoSoloLectura"/)
    assert.match(formulario, /:options="opcionesEstado"/)
    assert.match(formulario, /«Aprobar»/)
  })
})
