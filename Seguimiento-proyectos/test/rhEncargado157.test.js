// Rebanada 157: visto bueno del encargado antes de Recursos Humanos. Lógica pura, servicio con api falsa y
// estructura de las pantallas (sin navegador).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  encargadoSinAcceso,
  AREA_MAXIMA,
  DIRECTO_A_RH,
  filtrarPersonas,
  hayCambiosEnPersona,
  opcionesDePersonas,
  puedeResolverEnRh,
  textoDeEnvio,
  textoDeEspera,
  textoDeVistoBueno,
  validarDatosDePersona,
} from '../src/modulos/rh/logica/encargado.js'
import { crearRhService } from '../src/services/rhService.js'

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

const HOY = new Date(2026, 11, 22)
const pendiente = (extra = {}) => ({ estado: 'pendiente', ...extra })

describe('157: a quién espera una solicitud', () => {
  it('dice a quién espera según el paso y nada si ya terminó', () => {
    assert.equal(
      textoDeEspera(pendiente({ paso: 'encargado', nombre_encargado: 'Lucía' })),
      'Espera a Lucía',
    )
    assert.equal(textoDeEspera(pendiente({ paso: 'rh' })), 'Espera a Recursos Humanos')
    assert.equal(textoDeEspera({ estado: 'aprobada', paso: null }), '')
  })

  it('muestra el visto bueno con nombre y fecha, también si sigue en RH', () => {
    assert.equal(
      textoDeVistoBueno(
        pendiente({ nombre_encargado: 'Lucía', encargado_resuelto_en: '2026-12-22 09:10:00' }),
      ),
      'Autorizada por Lucía el 22-12-2026',
    )
    assert.equal(textoDeVistoBueno(pendiente({ nombre_encargado: 'Lucía' })), '')
  })

  it('si la rechazó el propio encargado no dice que la autorizó', () => {
    assert.equal(
      textoDeVistoBueno({
        estado: 'rechazada',
        nombre_encargado: 'Lucía',
        nombre_resuelto_por: 'Lucía',
        encargado_resuelto_en: '2026-12-22 09:10:00',
      }),
      '',
    )
  })

  it('RH solo resuelve mientras espera al encargado si quien consulta es ese encargado', () => {
    assert.equal(puedeResolverEnRh(pendiente({ paso: 'rh' }), '7'), true)
    assert.equal(puedeResolverEnRh(pendiente({ paso: 'encargado', encargado_id: 7 }), '7'), true)
    assert.equal(puedeResolverEnRh(pendiente({ paso: 'encargado', encargado_id: 7 }), '8'), false)
  })

  it('al enviar dice a quién le llegó', () => {
    assert.equal(
      textoDeEnvio({ paso: 'encargado', nombre_encargado: 'Lucía' }),
      'Tu solicitud se envió a Lucía para que la autorice.',
    )
    assert.equal(textoDeEnvio({ paso: 'rh' }), 'Tu solicitud se envió a Recursos Humanos.')
  })
})

describe('157: datos de la persona y lista de encargados', () => {
  const personas = [
    { id: 1, nombre: 'Ana Pérez' },
    { id: 2, nombre: 'José Núñez' },
  ]

  it('nadie es su propio encargado', () => {
    assert.deepEqual(opcionesDePersonas(personas, [1]), [{ value: 2, label: 'José Núñez' }])
    assert.deepEqual(opcionesDePersonas(personas, [1, 2]), [])
  })

  it('busca sin importar acentos ni mayúsculas', () => {
    const opciones = opcionesDePersonas(personas)
    assert.deepEqual(
      filtrarPersonas(opciones, 'nunez').map((o) => o.value),
      [2],
    )
    assert.equal(filtrarPersonas(opciones, '  ').length, 2)
    assert.ok(DIRECTO_A_RH.label.includes('Recursos Humanos'))
  })

  it('recorta el área, la vacía es null y más de 80 letras es un error', () => {
    const bien = validarDatosDePersona(
      { fecha: '15-03-2021', area: '  Contabilidad ', encargado_id: 2 },
      HOY,
    )
    assert.deepEqual(bien, {
      valido: true,
      errores: {},
      fechaIngreso: '2021-03-15',
      area: 'Contabilidad',
      encargado_id: 2,
    })
    const vacio = validarDatosDePersona({ fecha: '', area: '  ', encargado_id: null }, HOY)
    assert.equal(vacio.area, null)
    assert.equal(vacio.fechaIngreso, null)
    const mal = validarDatosDePersona(
      { fecha: '31-02-2021', area: 'x'.repeat(AREA_MAXIMA + 1), encargado_id: null },
      HOY,
    )
    assert.equal(mal.valido, false)
    assert.match(mal.errores.fecha, /DD-MM-AAAA/)
    assert.match(mal.errores.area, /80/)
  })

  it('detecta qué cambió en el diálogo', () => {
    const inicial = { fecha: '', area: 'Ventas', encargado_id: 2 }
    assert.equal(hayCambiosEnPersona({ ...inicial, area: 'Ventas ' }, inicial), false)
    assert.equal(hayCambiosEnPersona({ ...inicial, area: null }, inicial), true)
    assert.equal(hayCambiosEnPersona({ ...inicial, encargado_id: null }, inicial), true)
    assert.equal(hayCambiosEnPersona({ ...inicial, fecha: '01-01-2020' }, inicial), true)
  })
})

describe('157: servicio', () => {
  const apiFalsa = (data) => {
    const llamadas = []
    const responder =
      (metodo) =>
      async (url, ...resto) => {
        llamadas.push([metodo, url, ...resto])
        return { data }
      }
    return { llamadas, get: responder('get'), patch: responder('patch') }
  }

  it('lee lo de mi equipo y rechaza una respuesta sin lista', async () => {
    const api = apiFalsa({ solicitudes: [{ id: 1 }], es_encargado: true })
    assert.deepEqual(await crearRhService({ api }).listarMiEquipo('pendiente'), {
      solicitudes: [{ id: 1 }],
      es_encargado: true,
    })
    assert.deepEqual(api.llamadas[0], [
      'get',
      '/rh/solicitudes/mi-equipo',
      { params: { estado: 'pendiente' } },
    ])
    await assert.rejects(
      crearRhService({ api: apiFalsa({}) }).listarMiEquipo('historial'),
      (e) => e.estado === 'respuesta_inesperada',
    )
  })

  it('manda el visto bueno, el cambio de encargado y los datos de la persona', async () => {
    const api = apiFalsa({ solicitud: { id: 3 } })
    const rh = crearRhService({ api })
    await rh.darVistoBueno(3, { decision: 'aprobar' })
    await rh.cambiarEncargado(3, null)
    await rh.guardarDatosPersona(7, { area: null, encargado_id: 2 })
    assert.deepEqual(api.llamadas, [
      ['patch', '/rh/solicitudes/3/visto-bueno', { decision: 'aprobar' }],
      ['patch', '/rh/solicitudes/3/encargado', { encargado_id: null }],
      ['patch', '/rh/vacaciones/empleados/7/datos', { area: null, encargado_id: 2 }],
    ])
  })
})

describe('157: pantallas', () => {
  const mis = leer('../src/modulos/rh/pages/MisSolicitudesPage.vue')
  const porAutorizar = leer('../src/modulos/rh/components/PorAutorizar.vue')
  const aprobaciones = leer('../src/modulos/rh/pages/AprobacionesPage.vue')
  const cambiar = leer('../src/modulos/rh/components/CambiarEncargadoDialog.vue')
  const persona = leer('../src/modulos/rh/components/FechaIngresoDialog.vue')
  const ajustes = leer('../src/modulos/rh/pages/VacacionesAjustesPage.vue')
  const rechazo = leer('../src/modulos/rh/components/RechazarSolicitudDialog.vue')
  const item = leer('../src/modulos/rh/components/SolicitudRhItem.vue')

  it('Mis solicitudes tiene la pestaña «Por autorizar» solo para encargados', () => {
    assert.match(mis, /v-if="mostrarPestanas"/)
    assert.match(mis, /Por autorizar/)
    assert.match(mis, /route\.query\.tab === 'autorizar'/)
    assert.match(mis, /<PorAutorizar/)
    assert.doesNotMatch(mis, /Recursos Humanos aprueba o rechaza cada una/)
  })

  it('Por autorizar confirma antes de autorizar y rechaza con motivo por el visto bueno', () => {
    assert.match(porAutorizar, /label="Autorizar"/)
    assert.match(porAutorizar, /@click="pedirAutorizacion\(solicitud\)"/)
    assert.match(porAutorizar, /onOk\(\(\) => autorizar\(solicitud\)\)/)
    assert.match(porAutorizar, /:enviar="darVistoBueno"/)
    assert.match(porAutorizar, /Historial/)
    assert.match(rechazo, /props\.enviar\(props\.solicitud\.id/)
  })

  it('Aprobaciones no deja resolver lo que espera al encargado y permite cambiarlo', () => {
    assert.match(aprobaciones, /puedeResolverEnRh/)
    assert.match(aprobaciones, /label="Cambiar encargado"/)
    assert.match(aprobaciones, /<CambiarEncargadoDialog/)
    assert.match(cambiar, /:persistent="guardando \|\| hayCambios"/)
    assert.match(cambiar, /@shake=/)
    assert.match(cambiar, /¿Descartar los cambios\?/)
    assert.match(cambiar, /DIRECTO_A_RH/)
  })

  it('un encargado que perdió el acceso se marca en la tabla y en el diálogo', () => {
    assert.equal(encargadoSinAcceso(7, [{ id: 3 }]), true)
    assert.equal(encargadoSinAcceso(3, [{ id: '3' }]), false)
    assert.equal(encargadoSinAcceso(null, []), false)
    assert.match(ajustes, /encargadoSinAcceso\(fila\.row\.encargado_id, empleados\)/)
    assert.match(persona, /cambioDatos && errorDeEncargado\(\)/)
  })

  it('el diálogo de la persona captura área y encargado y la sugerencia no se guarda sola', () => {
    assert.match(persona, /<label for="persona-area"/)
    assert.match(persona, /for="persona-encargado"/)
    assert.match(persona, /Usar a \$\{sugerido\.nombre\}/)
    assert.match(persona, /guardarDatosPersona/)
    assert.match(persona, /enfocarPrimerError/)
    assert.match(ajustes, /label="Personas"/)
    assert.match(ajustes, /Sin encargado/)
  })

  it('la ficha dice a quién espera y quién autorizó', () => {
    assert.match(item, /textoDeEspera/)
    assert.match(item, /textoDeVistoBueno/)
  })

  it('los textos ya no dicen que solo Recursos Humanos aprueba', () => {
    for (const archivo of ['SolicitudPermisoDialog', 'SolicitudVacacionesDialog']) {
      const texto = leer(`../src/modulos/rh/components/${archivo}.vue`)
      assert.match(texto, /encargado/, archivo)
      assert.match(texto, /textoDeEnvio/, archivo)
    }
  })

  it('ningún archivo nuevo escribe un color hexadecimal suelto', () => {
    for (const texto of [porAutorizar, cambiar]) {
      assert.doesNotMatch(texto, /#[0-9a-fA-F]{3,8}\b/)
    }
  })
})
