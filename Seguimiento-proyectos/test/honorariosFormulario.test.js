// Formulario de alta y edición de «Honorarios» (rebanada 66d): conversiones, validación, cambios enviados,
// modo contador, botones por nivel, servicio y patrón de formulario. Sin navegador y sin red.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

import { crearHonorarioService } from '../src/services/honorarioService.js'
import {
  accionDeFila,
  campoDeHonorarioConError,
  cambiosDeHonorario,
  clienteCambio,
  conEncargadoActual,
  centavosAMonto,
  datosDeAlta,
  diaPermitidoParaCobro,
  erroresDeHonorario,
  fechaCobroFutura,
  formatearMontoEnCampo,
  formularioComparable,
  formularioDeHonorario,
  minutosDeTiempo,
  montoACentavos,
  montoParaApi,
  puedeAgregarHonorario,
  sinAsignarEnCentavos,
  sumaPasaDelTotal,
  tiempoDeMinutos,
} from '../src/utils/honorarios.js'

const leer = (relativa) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8')

const fila = {
  id: 7,
  periodo: '2026-06-01',
  encargado_id: 5,
  encargado_nombre: 'Ana',
  cliente_id: 9,
  cliente_clave: 'MYFB',
  cliente_nombre: 'Mi Cliente',
  caso_id: 3,
  caso_descripcion: 'Regularización',
  concepto: 'Regularización 2014-2018',
  honorarios_total: '80000.00',
  participacion_encargado: '15000.00',
  participacion_equipo: '0.00',
  participacion_alex: '65000.00',
  minutos_trabajo: 480,
  fecha_cobro: '2026-06-12',
  creado_por: 1,
}

describe('montos en centavos enteros', () => {
  it('convierte texto con hasta dos decimales a centavos sin pasar por flotante', () => {
    assert.equal(montoACentavos('80000'), 8000000)
    assert.equal(montoACentavos('80000.3'), 8000030)
    assert.equal(montoACentavos('0.07'), 7)
    assert.equal(montoACentavos(' 12.50 '), 1250)
    assert.equal(montoACentavos('1234567890.99'), 123456789099)
  })

  it('rechaza lo que no es un monto válido y deja vacío en null', () => {
    for (const malo of ['abc', '-5', '1.234', '1,5', '1e3', '12345678901']) {
      assert.equal(montoACentavos(malo), NaN, malo)
    }
    assert.equal(montoACentavos(''), null)
    assert.equal(montoACentavos('   '), null)
  })

  it('vuelve a texto con dos decimales', () => {
    assert.equal(centavosAMonto(8000030), '80000.30')
    assert.equal(centavosAMonto(7), '0.07')
    assert.equal(centavosAMonto(0), '0.00')
  })

  it('«sin asignar» se calcula en centavos y 0.1 + 0.2 no acumula error', () => {
    assert.equal(sinAsignarEnCentavos('0.30', ['0.10', '0.20', '']), 0)
    assert.equal(sinAsignarEnCentavos('80000', ['15000', '', '65000']), 0)
    assert.equal(sinAsignarEnCentavos('100', ['30.10', '', '']), 6990)
    assert.equal(sinAsignarEnCentavos('', ['1', '', '']), null)
  })

  it('avisa cuando la suma pasa del total, y no cuando es igual', () => {
    assert.equal(sumaPasaDelTotal('0.30', ['0.10', '0.20', '']), false)
    assert.equal(sumaPasaDelTotal('100', ['60', '30', '10.01']), true)
    assert.equal(sumaPasaDelTotal('100', ['60', '30', '10']), false)
    assert.equal(sumaPasaDelTotal('', ['10', '', '']), false)
  })
})

describe('tiempo en horas y minutos', () => {
  it('minutos de la API a horas y minutos del formulario', () => {
    assert.deepEqual(tiempoDeMinutos(450), { horas: '7', minutos: '30' })
    assert.deepEqual(tiempoDeMinutos(480), { horas: '8', minutos: '0' })
    assert.deepEqual(tiempoDeMinutos(45), { horas: '0', minutos: '45' })
    assert.deepEqual(tiempoDeMinutos(null), { horas: '', minutos: '' })
  })

  it('horas y minutos a minutos_trabajo (h·60 + min); vacío es null', () => {
    assert.equal(minutosDeTiempo('7', '30'), 450)
    assert.equal(minutosDeTiempo('8', ''), 480)
    assert.equal(minutosDeTiempo('', '45'), 45)
    assert.equal(minutosDeTiempo('', ''), null)
    assert.equal(minutosDeTiempo(' ', ' '), null)
  })

  it('rechaza horas o minutos que no son enteros de cero o más, y minutos de 60 en adelante', () => {
    for (const [h, m] of [
      ['-1', ''],
      ['1.5', ''],
      ['x', ''],
      ['', '60'],
      ['', '-2'],
      ['1', 'a'],
    ]) {
      assert.equal(minutosDeTiempo(h, m), NaN, `${h}/${m}`)
    }
  })
})

describe('formulario y datos de la API', () => {
  it('la edición parte de la fila: fecha DD-MM-AAAA, tiempo en horas y minutos', () => {
    const f = formularioDeHonorario(fila, '2026-06')
    assert.equal(f.anio, '2026')
    assert.equal(f.mes, '06')
    assert.equal(f.encargadoId, 5)
    assert.equal(f.clienteId, 9)
    assert.equal(f.casoId, 3)
    assert.equal(f.total, '80000.00')
    assert.equal(f.horas, '8')
    assert.equal(f.minutos, '0')
    assert.equal(f.fechaCobro, '12-06-2026')
  })

  it('el alta parte vacía y con el mes que se está viendo', () => {
    const f = formularioDeHonorario(null, '2026-11')
    assert.equal(f.anio, '2026')
    assert.equal(f.mes, '11')
    assert.equal(f.encargadoId, null)
    assert.equal(f.clienteId, null)
    assert.equal(f.casoId, null)
    assert.equal(f.concepto, '')
    assert.equal(f.fechaCobro, '')
  })

  it('el alta envía montos con dos decimales, minutos, fecha ISO y null donde no hay dato', () => {
    const f = {
      ...formularioDeHonorario(null, '2026-06'),
      encargadoId: 5,
      clienteId: 9,
      concepto: ' Trabajo ',
      total: '80000',
      partEncargado: '15000.5',
      partAlex: '65000',
      horas: '1',
      minutos: '30',
      fechaCobro: '05-06-2026',
    }
    assert.deepEqual(datosDeAlta(f), {
      periodo: '2026-06',
      encargado_id: 5,
      cliente_id: 9,
      caso_id: null,
      concepto: 'Trabajo',
      honorarios_total: '80000.00',
      participacion_encargado: '15000.50',
      participacion_equipo: '0.00',
      participacion_alex: '65000.00',
      minutos_trabajo: 90,
      fecha_cobro: '2026-06-05',
    })
    const sinTiempo = datosDeAlta({ ...f, horas: '', minutos: '', fechaCobro: '' })
    assert.equal(sinTiempo.minutos_trabajo, null)
    assert.equal(sinTiempo.fecha_cobro, null)
  })
})

describe('validación del formulario', () => {
  const completo = () => ({
    ...formularioDeHonorario(null, '2026-06'),
    encargadoId: 5,
    clienteId: 9,
    concepto: 'Algo',
    total: '100',
  })

  it('un formulario completo no tiene errores', () => {
    assert.deepEqual(erroresDeHonorario(completo()), {})
  })

  it('pide encargado, cliente, concepto y total, con mensajes en tú', () => {
    const errores = erroresDeHonorario(formularioDeHonorario(null, '2026-06'))
    assert.deepEqual(Object.keys(errores).sort(), ['clienteId', 'concepto', 'encargadoId', 'total'])
    assert.match(errores.encargadoId, /Elige/)
  })

  it('revisa montos, tiempo, fecha de cobro, concepto largo y año', () => {
    const errores = erroresDeHonorario({
      ...completo(),
      concepto: 'x'.repeat(256),
      total: '1.234',
      partAlex: 'abc',
      horas: '-1',
      fechaCobro: '31-02-2026',
      anio: '1999',
    })
    for (const campo of ['concepto', 'total', 'partAlex', 'tiempo', 'fechaCobro', 'anio']) {
      assert.ok(errores[campo], campo)
    }
  })

  it('la suma de participaciones sobre el total es un error del reparto', () => {
    const errores = erroresDeHonorario({ ...completo(), partEncargado: '60', partAlex: '41' })
    assert.ok(errores.reparto)
    assert.equal(
      erroresDeHonorario({ ...completo(), partEncargado: '60', partAlex: '40' }).reparto,
      undefined,
    )
  })

  it('en modo contador solo se revisa el tiempo', () => {
    assert.deepEqual(
      erroresDeHonorario(formularioDeHonorario(fila, '2026-06'), { soloTiempo: true }),
      {},
    )
    assert.ok(
      erroresDeHonorario(
        { ...formularioDeHonorario(fila, '2026-06'), minutos: '75' },
        { soloTiempo: true },
      ).tiempo,
    )
  })
})

describe('cambios que se envían al editar', () => {
  it('sin cambios no hay nada que enviar', () => {
    assert.deepEqual(cambiosDeHonorario(fila, formularioDeHonorario(fila, '2026-06')), {})
  })

  it('envía solo los campos que cambiaron, ya en formato de la API', () => {
    const f = {
      ...formularioDeHonorario(fila, '2026-06'),
      concepto: 'Otro',
      total: '90000',
      horas: '7',
      minutos: '30',
      fechaCobro: '',
    }
    assert.deepEqual(cambiosDeHonorario(fila, f), {
      concepto: 'Otro',
      honorarios_total: '90000.00',
      minutos_trabajo: 450,
      fecha_cobro: null,
    })
  })

  it('escribir «80000» sobre «80000.00» no es un cambio', () => {
    const f = { ...formularioDeHonorario(fila, '2026-06'), total: '80000' }
    assert.deepEqual(cambiosDeHonorario(fila, f), {})
  })

  it('cambiar de cliente y quitar el caso envía los dos', () => {
    const f = { ...formularioDeHonorario(fila, '2026-06'), clienteId: 10, casoId: null }
    assert.deepEqual(cambiosDeHonorario(fila, f), { cliente_id: 10, caso_id: null })
  })

  it('cambiar el mes envía el periodo AAAA-MM', () => {
    const f = { ...formularioDeHonorario(fila, '2026-06'), mes: '07' }
    assert.deepEqual(cambiosDeHonorario(fila, f), { periodo: '2026-07' })
  })

  it('modo contador: solo minutos_trabajo, aunque se hayan tocado otros campos', () => {
    const f = {
      ...formularioDeHonorario(fila, '2026-06'),
      concepto: 'Otro',
      total: '1',
      horas: '2',
      minutos: '15',
    }
    assert.deepEqual(cambiosDeHonorario(fila, f, { soloTiempo: true }), { minutos_trabajo: 135 })
    assert.deepEqual(
      cambiosDeHonorario(fila, formularioDeHonorario(fila, '2026-06'), { soloTiempo: true }),
      {},
    )
  })
})

describe('errores del backend llevados al campo', () => {
  it('reconoce el campo nombrado en «sobre el campo X»', () => {
    const msg = (campo) => `El monto no es válido sobre el campo ${campo}: Escribe un monto`
    assert.equal(campoDeHonorarioConError(msg('honorarios_total')), 'total')
    assert.equal(campoDeHonorarioConError(msg('concepto')), 'concepto')
    assert.equal(campoDeHonorarioConError(msg('encargado_id')), 'encargadoId')
    assert.equal(campoDeHonorarioConError(msg('cliente_id')), 'clienteId')
    assert.equal(campoDeHonorarioConError(msg('caso_id')), 'casoId')
    assert.equal(campoDeHonorarioConError(msg('periodo')), 'anio')
    assert.equal(campoDeHonorarioConError(msg('minutos_trabajo')), 'tiempo')
    assert.equal(campoDeHonorarioConError(msg('fecha_cobro')), 'fechaCobro')
    assert.equal(campoDeHonorarioConError(msg('participacion_alex')), 'partAlex')
    assert.equal(campoDeHonorarioConError(msg('participacion_equipo')), 'partEquipo')
    assert.equal(campoDeHonorarioConError(msg('participacion_encargado')), 'partEncargado')
  })

  it('la suma de participaciones va al reparto y lo que no es de un campo da null', () => {
    const suma =
      'Las participaciones suman más que los honorarios sobre el campo participacion_encargado, participacion_equipo y participacion_alex: Baja alguna'
    assert.equal(campoDeHonorarioConError(suma), 'reparto')
    assert.equal(campoDeHonorarioConError('Algo falló'), null)
    assert.equal(campoDeHonorarioConError(undefined), null)
  })
})

describe('botones según el nivel', () => {
  const sesion = (nivel, id = '5') => ({ id, permisos: { seguimiento: { honorarios: nivel } } })

  it('«Agregar honorario» solo con nivel edicion', () => {
    assert.equal(puedeAgregarHonorario(sesion('edicion')), true)
    assert.equal(puedeAgregarHonorario(sesion('lectura')), false)
    assert.equal(puedeAgregarHonorario(sesion('sin_acceso')), false)
    assert.equal(puedeAgregarHonorario(null), false)
  })

  it('con edicion, «Editar» en todas las filas; con lectura, «Capturar tiempo» solo en las propias', () => {
    assert.equal(accionDeFila(sesion('edicion'), fila), 'editar')
    assert.equal(accionDeFila(sesion('edicion', '99'), fila), 'editar')
    assert.equal(accionDeFila(sesion('lectura', '5'), fila), 'capturar_tiempo')
    assert.equal(accionDeFila(sesion('lectura', '99'), fila), null)
    assert.equal(accionDeFila(sesion('sin_acceso'), fila), null)
  })
})

describe('servicio: alta, edición y listas del formulario', () => {
  const apiFalsa = () => {
    const llamadas = []
    const responder =
      (metodo) =>
      async (url, ...resto) => {
        llamadas.push({ metodo, url, resto })
        if (url === '/honorarios/opciones/encargados')
          return { data: { encargados: [{ id: 1, nombre: 'Ana', rol: 'contador' }] } }
        if (url === '/honorarios/opciones/clientes')
          return { data: { clientes: [{ id: 2, clave: 'A', nombre: 'Cliente' }] } }
        if (url === '/honorarios/opciones/casos')
          return { data: { casos: [{ id: 3, descripcion: 'x', estado: 'Pendiente' }] } }
        return { data: { honorario: { id: 7 } } }
      }
    return {
      llamadas,
      api: { get: responder('get'), post: responder('post'), patch: responder('patch') },
    }
  }

  it('crear envía POST /honorarios y devuelve la fila', async () => {
    const { api, llamadas } = apiFalsa()
    const respuesta = await crearHonorarioService({ api }).crear({ concepto: 'x' })
    assert.deepEqual(respuesta, { id: 7 })
    assert.deepEqual(llamadas[0], {
      metodo: 'post',
      url: '/honorarios',
      resto: [{ concepto: 'x' }],
    })
  })

  it('editar envía PATCH /honorarios/:id solo con los cambios', async () => {
    const { api, llamadas } = apiFalsa()
    await crearHonorarioService({ api }).editar(7, { minutos_trabajo: 90 })
    assert.deepEqual(llamadas[0], {
      metodo: 'patch',
      url: '/honorarios/7',
      resto: [{ minutos_trabajo: 90 }],
    })
  })

  it('las tres listas usan las rutas /honorarios/opciones', async () => {
    const { api, llamadas } = apiFalsa()
    const servicio = crearHonorarioService({ api })
    assert.equal((await servicio.listarEncargados())[0].nombre, 'Ana')
    assert.equal((await servicio.buscarClientes({ q: 'cli' }))[0].id, 2)
    assert.equal((await servicio.listarCasos(2))[0].id, 3)
    assert.deepEqual(llamadas[1].resto, [{ params: { q: 'cli' } }])
    assert.deepEqual(llamadas[2].resto, [{ params: { cliente_id: 2 } }])
  })

  it('una respuesta con otra forma se rechaza con un error entendible', async () => {
    const api = {
      get: async () => ({ data: {} }),
      post: async () => ({ data: {} }),
      patch: async () => ({ data: {} }),
    }
    const servicio = crearHonorarioService({ api })
    await assert.rejects(servicio.listarEncargados())
    await assert.rejects(servicio.crear({}))
  })
})

describe('diálogo y página: patrón de formulario y botones', () => {
  const dialogo = leer('../src/components/HonorarioFormDialog.vue')
  const pagina = leer('../src/pages/HonorariosPage.vue')

  it('usa el patrón de formularios en diálogo de la app', () => {
    assert.match(dialogo, /hayDatosSinGuardar/)
    assert.match(dialogo, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(dialogo, /@shake="pedirDescartar"/)
    assert.match(dialogo, /¿Descartar los cambios\?/)
    assert.match(dialogo, /erroresCampo/)
    assert.match(dialogo, /enfocarPrimerError/)
    assert.match(dialogo, /campoDeHonorarioConError/)
    assert.match(dialogo, /dialogo-entra/)
    assert.match(dialogo, /dialogo-sale/)
    assert.match(dialogo, /class="form-label"/)
    assert.match(dialogo, /aria-hidden="true" class="required-mark"/)
    assert.match(dialogo, /emit-value/)
    assert.match(dialogo, /map-options/)
  })

  it('cada campo tiene su etiqueta con for e id', () => {
    for (const id of [
      'mes',
      'anio',
      'encargado',
      'cliente',
      'caso',
      'concepto',
      'total',
      'part-encargado',
      'part-equipo',
      'part-alex',
      'horas',
      'minutos',
      'fecha-cobro',
    ]) {
      assert.match(dialogo, new RegExp(`for="honorario-${id}"`), id)
    }
  })

  it('el modo contador envía solo los minutos y el diálogo avisa cuando la suma pasa del total', () => {
    assert.match(dialogo, /soloTiempo/)
    assert.match(dialogo, /cambiosDeHonorario\(/)
    assert.match(dialogo, /sumaPasaDelTotal|sinAsignarEnCentavos/)
  })

  it('la página abre el diálogo con los botones por nivel y recarga al guardar', () => {
    assert.match(pagina, /Agregar honorario/)
    assert.match(pagina, /puedeAgregarHonorario\(/)
    assert.match(pagina, /accionDeFila\(/)
    // Desde la 66f el botón «Capturar tiempo» vive en HonorariosMes.vue.
    assert.match(leer('../src/components/HonorariosMes.vue'), /Capturar tiempo/)
    assert.match(pagina, /HonorarioFormDialog/)
    assert.match(pagina, /\$q\.notify\(\{ type: 'positive'/)
    assert.match(pagina, /aria-label=/)
    assert.match(pagina, /<q-tooltip/)
  })
})

describe('correcciones de la revisión de 66d', () => {
  const opciones = [{ value: 1, label: 'Ana' }]

  it('al editar, el encargado actual se agrega con su nombre si no está en la lista (o la lista no cargó)', () => {
    assert.deepEqual(conEncargadoActual(opciones, fila, 5), [
      { value: 1, label: 'Ana' },
      { value: 5, label: 'Ana' },
    ])
    assert.deepEqual(conEncargadoActual([], fila, 5), [{ value: 5, label: 'Ana' }])
  })

  it('no duplica al encargado si ya viene en la lista y no agrega nada en el alta o si se eligió a otra persona', () => {
    assert.deepEqual(conEncargadoActual([{ value: 5, label: 'Ana (administrador)' }], fila, 5), [
      { value: 5, label: 'Ana (administrador)' },
    ])
    assert.deepEqual(conEncargadoActual(opciones, null, null), opciones)
    assert.deepEqual(conEncargadoActual(opciones, fila, 1), opciones)
  })

  it('volver a elegir el mismo cliente no cuenta como cambio de cliente', () => {
    assert.equal(clienteCambio(9, 9), false)
    assert.equal(clienteCambio(9, 10), true)
    assert.equal(clienteCambio(9, null), true)
    assert.equal(clienteCambio(null, 9), true)
  })

  it('el diálogo usa esas funciones, lleva el aviso de reparto a la vista y no pasa buscarClientes de más', () => {
    const dialogo = leer('../src/components/HonorarioFormDialog.vue')
    assert.match(dialogo, /conEncargadoActual\(/)
    assert.match(dialogo, /clienteCambio\(/)
    assert.match(dialogo, /\[role="alert"\]/)
    assert.doesNotMatch(dialogo, /servicioClientes = \{ buscarClientes,/)
  })

  it('sin resultados, el buscador de clientes de Honorarios da su propia ayuda (no la de la cartera)', () => {
    const selector = leer('../src/components/SelectorCliente.vue')
    const dialogo = leer('../src/components/HonorarioFormDialog.vue')
    // La ayuda propia reemplaza a la de la cartera y las demás pantallas conservan la de siempre.
    assert.match(selector, /ayudaSinResultados: \{\s*type: String,\s*default: '',/)
    assert.match(selector, /<span v-if="ayudaSinResultados">\{\{ ayudaSinResultados \}\}<\/span>/)
    assert.match(selector, /<span v-else-if="session\.trabajaCasos">/)
    assert.match(
      dialogo,
      /ayuda-sin-resultados="Si el cliente no existe o está inactivo, dalo de alta o actívalo en Ajustes → Clientes\."/,
    )
  })
})

describe('montos con separador de miles (87)', () => {
  it('al salir del campo, un monto válido se reescribe con comas y dos decimales', () => {
    assert.equal(formatearMontoEnCampo('80000'), '80,000.00')
    assert.equal(formatearMontoEnCampo('1234.5'), '1,234.50')
    assert.equal(formatearMontoEnCampo('80000.00'), '80,000.00')
    assert.equal(formatearMontoEnCampo('80,000.00'), '80,000.00')
    assert.equal(formatearMontoEnCampo('0'), '0.00')
    assert.equal(formatearMontoEnCampo('1,000,000.00'), '1,000,000.00')
    assert.equal(formatearMontoEnCampo(' 12.5 '), '12.50')
  })

  it('un valor vacío o inválido no se toca', () => {
    for (const malo of [
      '',
      '   ',
      'abc',
      '8,0000',
      '1,5',
      '1.234',
      '-5',
      '1,,000',
      ',100',
      '12345678901',
    ]) {
      assert.equal(formatearMontoEnCampo(malo), malo, malo)
    }
  })

  it('montoACentavos acepta comas de miles solo en posiciones correctas', () => {
    assert.equal(montoACentavos('80,000.00'), 8000000)
    assert.equal(montoACentavos('80,000'), 8000000)
    assert.equal(montoACentavos('1,000,000.5'), 100000050)
    assert.equal(montoACentavos('999'), 99900)
    for (const malo of [
      '8,0000',
      '80,00',
      '1,5',
      ',000',
      '1,000,',
      '1,,000',
      '0,000,000,000,001',
    ]) {
      assert.equal(montoACentavos(malo), NaN, malo)
    }
  })

  it('las sumas y «sin asignar» entienden las comas', () => {
    assert.equal(sinAsignarEnCentavos('80,000.00', ['15,000', '', '65,000.00']), 0)
    assert.equal(sinAsignarEnCentavos('100', ['1,000', '', '']), -90000)
  })

  it('montoParaApi quita las comas y deja dos decimales; lo inválido se deja igual', () => {
    assert.equal(montoParaApi('80,000.00'), '80000.00')
    assert.equal(montoParaApi('80000'), '80000.00')
    assert.equal(montoParaApi('1,234.5'), '1234.50')
    assert.equal(montoParaApi(''), '')
    assert.equal(montoParaApi('8,0000'), '8,0000')
  })

  it('el alta y la edición envían los montos sin comas', () => {
    const f = {
      ...formularioDeHonorario(null, '2026-06'),
      encargadoId: 5,
      clienteId: 9,
      concepto: 'x',
      total: '80,000.00',
      partEncargado: '15,000.50',
    }
    const alta = datosDeAlta(f)
    assert.equal(alta.honorarios_total, '80000.00')
    assert.equal(alta.participacion_encargado, '15000.50')
    assert.deepEqual(
      cambiosDeHonorario(fila, { ...formularioDeHonorario(fila, '2026-06'), total: '80,000.00' }),
      {},
    )
  })

  it('reescribir 80000.00 como 80,000.00 no cuenta como cambio sin guardar', () => {
    const inicial = formularioDeHonorario(fila, '2026-06')
    const escrito = { ...inicial, total: '80,000.00', partAlex: '65,000.00' }
    assert.equal(
      JSON.stringify(formularioComparable(escrito)),
      JSON.stringify(formularioComparable(inicial)),
    )
    assert.notEqual(
      JSON.stringify(formularioComparable({ ...inicial, total: '80,001.00' })),
      JSON.stringify(formularioComparable(inicial)),
    )
  })
})

describe('fecha de cobro no posterior a hoy (87)', () => {
  const hoy = new Date(2026, 11, 7, 23, 59)

  it('detecta una fecha posterior a hoy (fecha local)', () => {
    assert.equal(fechaCobroFutura('08-12-2026', hoy), true)
    assert.equal(fechaCobroFutura('01-01-2027', hoy), true)
    assert.equal(fechaCobroFutura('07-12-2026', hoy), false)
    assert.equal(fechaCobroFutura('06-12-2026', hoy), false)
    assert.equal(fechaCobroFutura('', hoy), false)
    assert.equal(fechaCobroFutura('31-02-2026', hoy), false)
  })

  it('el calendario solo permite hoy y días anteriores', () => {
    assert.equal(diaPermitidoParaCobro('2026/12/07', hoy), true)
    assert.equal(diaPermitidoParaCobro('2026/12/06', hoy), true)
    assert.equal(diaPermitidoParaCobro('2026/12/08', hoy), false)
    assert.equal(diaPermitidoParaCobro('2027/01/01', hoy), false)
  })

  it('la validación del formulario marca la fecha futura con un mensaje en tres partes', () => {
    const manana = new Date()
    manana.setDate(manana.getDate() + 1)
    const texto = `${String(manana.getDate()).padStart(2, '0')}-${String(manana.getMonth() + 1).padStart(2, '0')}-${manana.getFullYear()}`
    const errores = erroresDeHonorario({
      ...formularioDeHonorario(null, '2026-06'),
      encargadoId: 5,
      clienteId: 9,
      concepto: 'x',
      total: '100',
      fechaCobro: texto,
    })
    assert.match(errores.fechaCobro, /no puede ser posterior a hoy/)
    assert.match(errores.fechaCobro, /hoy o antes/)
  })
})

describe('formulario en bloques y diálogo de cobro (87)', () => {
  const dialogo = leer('../src/components/HonorarioFormDialog.vue')
  const cobro = leer('../src/components/HonorarioCobroDialog.vue')

  it('tiene tres bloques con subtítulo y el cliente va antes que el encargado', () => {
    for (const titulo of ['Trabajo', 'Reparto', 'Tiempo y cobro']) {
      assert.match(dialogo, new RegExp(`<h3[^>]*>\\s*${titulo}\\s*</h3>`), titulo)
    }
    assert.ok(
      dialogo.indexOf('for="honorario-cliente"') < dialogo.indexOf('for="honorario-encargado"'),
    )
    assert.ok(
      dialogo.indexOf('for="honorario-encargado"') < dialogo.indexOf('for="honorario-total"'),
    )
  })

  it('textos nuevos del reparto', () => {
    assert.match(dialogo, /Total de honorarios/)
    assert.doesNotMatch(dialogo, /Honorarios total/)
    assert.match(dialogo, /Reparto completo/)
    assert.match(dialogo, /Sin asignar: /)
  })

  it('los montos se reescriben al salir del campo y el calendario bloquea días futuros', () => {
    assert.match(dialogo, /formatearMontoEnCampo/)
    assert.match(dialogo, /@blur=/)
    assert.match(dialogo, /:options="diaPermitidoParaCobro"/)
    assert.match(dialogo, /formularioComparable/)
  })

  it('el diálogo de cobro pide confirmar el descarte y rechaza fechas futuras', () => {
    assert.match(cobro, /hayDatosSinGuardar/)
    assert.match(cobro, /:persistent="guardando \|\| hayDatosSinGuardar"/)
    assert.match(cobro, /@shake="pedirDescartar"/)
    assert.match(cobro, /¿Descartar los cambios\?/)
    assert.match(cobro, /fechaCobroFutura/)
    assert.match(cobro, /:options="diaPermitidoParaCobro"/)
    assert.doesNotMatch(cobro, /new Date\(['"`]/)
  })
})
