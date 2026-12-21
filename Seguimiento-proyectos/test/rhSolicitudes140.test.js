// Rebanada 140: solicitudes de permiso de Recursos Humanos. Lógica pura del formulario y de las etiquetas,
// servicio con api falsa y estructura de las dos pantallas (sin navegador).

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  CLASE_DE_ESTADO,
  ETIQUETAS_ESTADO,
  MOTIVO_MAXIMO,
  OPCIONES_TIPO_PERMISO,
  cuerpoDeSolicitud,
  esSolicitudPropia,
  etiquetaEstadoSolicitud,
  fechaMinimaDePermiso,
  formularioVacio,
  hayDatosSinGuardar,
  resumenDeHoras,
  resumenDePeriodo,
  textoDeResolucion,
  validarFormularioPermiso,
} from '../src/modulos/rh/logica/solicitudes.js'
import { crearRhService } from '../src/services/rhService.js'

const ruta = (relativa) => fileURLToPath(new URL(relativa, import.meta.url))
const leer = (relativa) => readFileSync(ruta(relativa), 'utf8').replace(/\r\n/g, '\n')

// Hoy fijo: 21 de diciembre de 2026 (hora local).
const HOY = new Date(2026, 11, 21)

const completo = (extra = {}) => ({
  ...formularioVacio(),
  modo: 'dia',
  fecha_inicio: '22-12-2026',
  fecha_fin: '22-12-2026',
  motivo: 'Trámite personal',
  ...extra,
})
const porHoras = (extra = {}) =>
  completo({ modo: 'horas', hora_inicio: '09:00', hora_fin: '11:00', ...extra })

describe('140: RH no resuelve sus propias solicitudes', () => {
  it('esSolicitudPropia compara por número, porque session.id es texto', () => {
    assert.equal(esSolicitudPropia({ usuario_id: 7 }, '7'), true)
    assert.equal(esSolicitudPropia({ usuario_id: 7 }, 7), true)
    assert.equal(esSolicitudPropia({ usuario_id: 7 }, '8'), false)
    assert.equal(esSolicitudPropia({ usuario_id: 7 }, null), false)
  })

  it('Aprobaciones oculta los botones en la solicitud propia y lo explica', () => {
    const pagina = readFileSync(ruta('../src/modulos/rh/pages/AprobacionesPage.vue'), 'utf8')
    assert.match(pagina, /esSolicitudPropia/)
    assert.match(pagina, /Otra persona de RH debe resolverla/)
  })
})

describe('140: etiquetas y resúmenes', () => {
  it('cada estado tiene una etiqueta visible y una clase propia', () => {
    assert.deepEqual(ETIQUETAS_ESTADO, {
      pendiente: 'Pendiente',
      aprobada: 'Aprobada',
      rechazada: 'Rechazada',
      cancelada: 'Cancelada',
    })
    assert.equal(etiquetaEstadoSolicitud('aprobada'), 'Aprobada')
    assert.equal(etiquetaEstadoSolicitud('rarisima'), 'rarisima')
    assert.deepEqual(
      OPCIONES_TIPO_PERMISO.map((o) => [o.value, o.label]),
      [
        ['dia', 'Día completo'],
        ['horas', 'Por horas'],
      ],
    )
    assert.deepEqual(Object.keys(CLASE_DE_ESTADO).sort(), Object.keys(ETIQUETAS_ESTADO).sort())
  })

  it('resume el periodo de un día, de varios días y por horas con el formato DD-MM-AAAA', () => {
    assert.equal(
      resumenDePeriodo({ fecha_inicio: '2026-12-22', fecha_fin: '2026-12-22' }),
      '22-12-2026',
    )
    assert.equal(
      resumenDePeriodo({ fecha_inicio: '2026-12-22', fecha_fin: '2026-12-24' }),
      '22-12-2026 al 24-12-2026',
    )
    assert.equal(
      resumenDePeriodo({
        fecha_inicio: '2026-12-22',
        fecha_fin: '2026-12-22',
        hora_inicio: '09:00',
        hora_fin: '11:30',
      }),
      '22-12-2026',
    )
    assert.equal(resumenDeHoras({ hora_inicio: '09:00', hora_fin: '11:30' }), 'de 09:00 a 11:30')
    assert.equal(resumenDeHoras({ hora_inicio: null, hora_fin: null }), 'Día completo')
  })

  it('dice quién resolvió y cuándo, solo en las resueltas', () => {
    assert.equal(
      textoDeResolucion({
        estado: 'aprobada',
        nombre_resuelto_por: 'Lucía',
        resuelto_en: '2026-12-21 10:05:00',
      }),
      'Aprobada por Lucía el 21-12-2026',
    )
    assert.equal(
      textoDeResolucion({
        estado: 'rechazada',
        nombre_resuelto_por: null,
        resuelto_en: '2026-12-21 10:05:00',
      }),
      'Rechazada el 21-12-2026',
    )
    assert.equal(textoDeResolucion({ estado: 'pendiente' }), '')
    assert.equal(textoDeResolucion({ estado: 'cancelada' }), '')
  })
})

describe('140: validación del formulario de permiso', () => {
  it('un permiso de día completo válido arma el cuerpo con fechas AAAA-MM-DD y sin horas', () => {
    const r = validarFormularioPermiso(
      completo({ fecha_fin: '24-12-2026', motivo: '  Mudanza ' }),
      HOY,
    )
    assert.equal(r.valido, true)
    assert.deepEqual(r.errores, {})
    assert.deepEqual(r.cuerpo, {
      fecha_inicio: '2026-12-22',
      fecha_fin: '2026-12-24',
      hora_inicio: null,
      hora_fin: null,
      motivo: 'Mudanza',
    })
    assert.deepEqual(cuerpoDeSolicitud(completo()).hora_inicio, null)
  })

  it('un permiso por horas usa un solo día y manda las horas; la fecha fin del formulario se ignora', () => {
    const r = validarFormularioPermiso(porHoras({ fecha_fin: '30-12-2026' }), HOY)
    assert.equal(r.valido, true)
    assert.deepEqual(r.cuerpo, {
      fecha_inicio: '2026-12-22',
      fecha_fin: '2026-12-22',
      hora_inicio: '09:00',
      hora_fin: '11:00',
      motivo: 'Trámite personal',
    })
  })

  it('marca cada campo con su error en español', () => {
    const vacio = validarFormularioPermiso(formularioVacio(), HOY)
    assert.equal(vacio.valido, false)
    assert.match(vacio.errores.fecha_inicio, /DD-MM-AAAA/)
    assert.match(vacio.errores.motivo, /motivo/i)

    const falsa = validarFormularioPermiso(completo({ fecha_inicio: '31-02-2026' }), HOY)
    assert.match(falsa.errores.fecha_inicio, /día real/)

    const alReves = validarFormularioPermiso(completo({ fecha_fin: '21-12-2026' }), HOY)
    assert.match(alReves.errores.fecha_fin, /igual o posterior/)

    const sinFin = validarFormularioPermiso(completo({ fecha_fin: '' }), HOY)
    assert.match(sinFin.errores.fecha_fin, /DD-MM-AAAA/)

    const largo = validarFormularioPermiso(completo({ motivo: 'x'.repeat(MOTIVO_MAXIMO + 1) }), HOY)
    assert.match(largo.errores.motivo, /500/)
  })

  it('por horas exige las dos horas, en HH:MM y la de fin posterior a la de inicio', () => {
    assert.match(
      validarFormularioPermiso(porHoras({ hora_inicio: '' }), HOY).errores.hora_inicio,
      /hora de inicio/i,
    )
    assert.match(
      validarFormularioPermiso(porHoras({ hora_fin: '' }), HOY).errores.hora_fin,
      /hora de fin/i,
    )
    assert.match(
      validarFormularioPermiso(porHoras({ hora_inicio: '9:7' }), HOY).errores.hora_inicio,
      /HH:MM/,
    )
    assert.match(
      validarFormularioPermiso(porHoras({ hora_fin: '25:00' }), HOY).errores.hora_fin,
      /HH:MM/,
    )
    assert.match(
      validarFormularioPermiso(porHoras({ hora_fin: '09:00' }), HOY).errores.hora_fin,
      /posterior/,
    )
    assert.match(
      validarFormularioPermiso(porHoras({ hora_inicio: '12:00', hora_fin: '11:00' }), HOY).errores
        .hora_fin,
      /posterior/,
    )
  })

  it('en día completo no se piden ni se revisan las horas', () => {
    const r = validarFormularioPermiso(completo({ hora_inicio: '99:99', hora_fin: '' }), HOY)
    assert.equal(r.valido, true)
    assert.equal(r.cuerpo.hora_inicio, null)
  })

  it('no acepta un inicio de hace más de 30 días, pero sí el de hace 30', () => {
    assert.equal(fechaMinimaDePermiso(HOY), '2026-11-21')
    const viejo = validarFormularioPermiso(
      completo({ fecha_inicio: '20-11-2026', fecha_fin: '20-11-2026' }),
      HOY,
    )
    assert.match(viejo.errores.fecha_inicio, /30 días/)
    const limite = validarFormularioPermiso(
      completo({ fecha_inicio: '21-11-2026', fecha_fin: '21-11-2026' }),
      HOY,
    )
    assert.equal(limite.valido, true)
  })

  it('reconoce si el formulario tiene datos sin guardar', () => {
    assert.equal(hayDatosSinGuardar(formularioVacio()), false)
    assert.equal(hayDatosSinGuardar({ ...formularioVacio(), motivo: '   ' }), false)
    assert.equal(hayDatosSinGuardar({ ...formularioVacio(), motivo: 'Algo' }), true)
    assert.equal(hayDatosSinGuardar({ ...formularioVacio(), fecha_inicio: '22-12-2026' }), true)
    assert.equal(hayDatosSinGuardar({ ...formularioVacio(), hora_inicio: '09:00' }), true)
  })
})

describe('140: servicio de Recursos Humanos', () => {
  it('lista las mías con GET /rh/solicitudes/mias', async () => {
    const llamadas = []
    const api = {
      get: async (ruta) => {
        llamadas.push(ruta)
        return { data: { solicitudes: [{ id: 1 }] } }
      },
    }
    const lista = await crearRhService({ api }).listarMias()
    assert.deepEqual(llamadas, ['/rh/solicitudes/mias'])
    assert.deepEqual(lista, [{ id: 1 }])
  })

  it('rechaza una respuesta sin lista', async () => {
    const api = { get: async () => ({ data: {} }) }
    await assert.rejects(
      crearRhService({ api }).listarMias(),
      (e) => e.estado === 'respuesta_inesperada',
    )
    await assert.rejects(
      crearRhService({ api }).listarParaAprobar('pendiente'),
      (e) => e.estado === 'respuesta_inesperada',
    )
  })

  it('crea con POST /rh/solicitudes y devuelve la solicitud', async () => {
    let pedido
    const api = {
      post: async (ruta, cuerpo) => {
        pedido = { ruta, cuerpo }
        return { data: { solicitud: { id: 7 } } }
      },
    }
    const s = await crearRhService({ api }).crearSolicitud({ motivo: 'x' })
    assert.deepEqual(pedido, { ruta: '/rh/solicitudes', cuerpo: { motivo: 'x' } })
    assert.deepEqual(s, { id: 7 })
  })

  it('cancela con PATCH /rh/solicitudes/:id/cancelar', async () => {
    let ruta
    const api = {
      patch: async (r) => {
        ruta = r
        return { data: { solicitud: { id: 7, estado: 'cancelada' } } }
      },
    }
    const s = await crearRhService({ api }).cancelarSolicitud(7)
    assert.equal(ruta, '/rh/solicitudes/7/cancelar')
    assert.equal(s.estado, 'cancelada')
  })

  it('lista para aprobar con el estado en la consulta y resuelve con la decisión y el motivo', async () => {
    const pedidos = []
    const api = {
      get: async (ruta, opciones) => {
        pedidos.push(['get', ruta, opciones])
        return { data: { solicitudes: [] } }
      },
      patch: async (ruta, cuerpo) => {
        pedidos.push(['patch', ruta, cuerpo])
        return { data: { solicitud: { id: 3, estado: 'rechazada' } } }
      },
    }
    const servicio = crearRhService({ api })
    await servicio.listarParaAprobar('historial')
    const s = await servicio.resolverSolicitud(3, {
      decision: 'rechazar',
      motivo_rechazo: 'Hay cierre',
    })
    assert.deepEqual(pedidos[0], ['get', '/rh/solicitudes', { params: { estado: 'historial' } }])
    assert.deepEqual(pedidos[1], [
      'patch',
      '/rh/solicitudes/3/resolver',
      { decision: 'rechazar', motivo_rechazo: 'Hay cierre' },
    ])
    assert.equal(s.estado, 'rechazada')
  })

  it('un fallo de la api se propaga sin cambiarlo', async () => {
    const api = {
      post: async () => {
        throw { estado: 'solicitud_invalida', mensaje: 'Algo falló sobre el permiso: corrígelo' }
      },
    }
    await assert.rejects(
      crearRhService({ api }).crearSolicitud({}),
      (e) => e.estado === 'solicitud_invalida',
    )
  })
})

describe('140: pantallas de Mis solicitudes y Aprobaciones', () => {
  const mis = leer('../src/modulos/rh/pages/MisSolicitudesPage.vue')
  const aprobaciones = leer('../src/modulos/rh/pages/AprobacionesPage.vue')
  const dialogo = leer('../src/modulos/rh/components/SolicitudPermisoDialog.vue')
  const rechazo = leer('../src/modulos/rh/components/RechazarSolicitudDialog.vue')
  const item = leer('../src/modulos/rh/components/SolicitudRhItem.vue')

  it('Mis solicitudes y Aprobaciones dejaron de ser «pronto»; Incapacidades y Calendario siguen igual', () => {
    assert.doesNotMatch(mis, /SeccionPronto/)
    assert.doesNotMatch(aprobaciones, /SeccionPronto/)
    // Rebanada 141: Ajustes de vacaciones ya es real (`rhVacaciones141.test.js`); Incapacidades y Calendario siguen.
    for (const nombre of ['IncapacidadesPage', 'CalendarioAusenciasPage']) {
      assert.match(leer(`../src/modulos/rh/pages/${nombre}.vue`), /<SeccionPronto/, nombre)
    }
  })

  it('Mis solicitudes tiene el botón «Pedir permiso», el estado vacío y la cancelación con confirmación', () => {
    assert.match(mis, /label="Pedir permiso"/)
    assert.match(mis, /<EmptyState/)
    assert.match(mis, /Cancelar solicitud/)
    assert.match(mis, /¿Cancelar esta solicitud\?/)
    assert.match(mis, /listarMias/)
    assert.match(mis, /nivelEn\(/, 'sin edición no se pide ni se cancela')
  })

  it('el diálogo sigue el patrón de formularios: descartar, errores por campo, etiquetas y movimiento', () => {
    assert.match(dialogo, /:persistent="guardando \|\| hayCambios"/)
    assert.match(dialogo, /@shake=/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /enfocarPrimerError/)
    assert.match(dialogo, /erroresCampo/)
    assert.match(dialogo, /transition-show="dialogo-entra"/)
    assert.match(dialogo, /transition-hide="dialogo-sale"/)
    assert.match(dialogo, /<q-btn-toggle/)
    assert.match(dialogo, /:options="OPCIONES_TIPO_PERMISO"/)
    assert.match(dialogo, /<q-date/)
    assert.match(dialogo, /<q-time/)
    assert.match(dialogo, /mask="DD-MM-YYYY"/)
    assert.match(dialogo, /aria-hidden="true" class="required-mark"/)
    assert.match(dialogo, /boton-presionable/)
    assert.match(dialogo, /<label for="permiso-motivo"/)
  })

  it('Aprobaciones tiene las pestañas, los botones, el rechazo con motivo y la recarga en silencio', () => {
    assert.match(aprobaciones, /label="Pendientes"/)
    assert.match(aprobaciones, /label="Historial"/)
    assert.match(aprobaciones, /Aprobar/)
    assert.match(aprobaciones, /Rechazar/)
    assert.match(aprobaciones, /visibilitychange/)
    assert.match(aprobaciones, /removeEventListener\('visibilitychange'/)
    assert.match(aprobaciones, /resolverSolicitud/)
    assert.match(rechazo, /Motivo del rechazo/)
    assert.match(rechazo, /:persistent="guardando \|\| hayCambios"/)
    assert.match(rechazo, /¿Descartar los cambios\?/)
  })

  it('cada solicitud muestra el chip de estado con texto visible, el motivo y el motivo del rechazo', () => {
    assert.match(item, /<q-chip/)
    assert.match(item, /etiquetaEstadoSolicitud/)
    assert.match(item, /motivo_rechazo/)
    assert.match(item, /nombre_solicitante/)
  })

  it('ninguno de los archivos nuevos escribe un color hexadecimal suelto', () => {
    for (const [nombre, texto] of Object.entries({ mis, aprobaciones, dialogo, rechazo, item })) {
      assert.doesNotMatch(texto, /#[0-9a-fA-F]{3,8}\b/, nombre)
    }
  })

  it('las pantallas y componentes existen donde las espera el router', () => {
    for (const archivo of [
      'pages/MisSolicitudesPage.vue',
      'pages/AprobacionesPage.vue',
      'components/SolicitudPermisoDialog.vue',
      'components/RechazarSolicitudDialog.vue',
      'components/SolicitudRhItem.vue',
      'logica/solicitudes.js',
    ]) {
      assert.ok(existsSync(ruta(`../src/modulos/rh/${archivo}`)), archivo)
    }
  })
})
