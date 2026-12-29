// Rebanadas 169 a 173: formulario por secciones, física o moral, mensual o anual, contactos adicionales y avisos.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'

import { crearCarteraService } from '../src/services/carteraService.js'
import {
  campoDeErrorCliente,
  cambiosDeCliente,
  crearAjustesService,
  erroresVacios,
  formularioDeCliente,
  validarClienteCatalogo,
} from '../src/services/ajustesService.js'
import {
  armarEntrega,
  diasDelMes,
  enlaceDeWhatsapp,
  entregaAnualPropuesta,
  erroresDeContactos,
  normalizarWhatsapp,
  textoDeEntrega,
  textoParaWhatsapp,
  textoSinObligaciones,
  tipoDeRfc,
} from '../src/utils/datosCliente.js'

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8')
const correo = (valor, extra = {}) => ({
  tipo: 'correo',
  valor,
  nombre: '',
  recibe_avisos: true,
  ...extra,
})
const whatsapp = (valor) => ({ ...correo(valor), tipo: 'whatsapp' })

describe('reglas copiadas del servidor', () => {
  const rutaBackend = new URL('../../Backend/src/utils/datosCliente.js', import.meta.url)

  // En Docker el frontend se construye sin el Backend.
  it('dan lo mismo que las del Backend', { skip: !existsSync(rutaBackend) }, () => {
    const servidor = createRequire(import.meta.url)('../../Backend/src/utils/datosCliente.js')
    const rfcs = [
      'ABC010101AB1',
      'GOMA800101AB2',
      'goma800101ab2',
      'XAXX010101000',
      'ABC',
      '',
      null,
    ]
    for (const rfc of rfcs) assert.equal(tipoDeRfc(rfc), servidor.tipoDeRfc(rfc), String(rfc))
    const numeros = [
      '55 1234 5678',
      '+52 55 1234 5678',
      '+1 305 555 0100',
      '123',
      '55-ABC',
      '',
      '+5512345678',
    ]
    for (const n of numeros) assert.equal(normalizarWhatsapp(n), servidor.normalizarWhatsapp(n), n)
    assert.equal(tipoDeRfc('ABC010101AB1'), 'moral')
    assert.equal(tipoDeRfc('GOMA800101AB2'), 'fisica')
    assert.equal(normalizarWhatsapp('55 1234 5678'), '+525512345678')
  })
})

describe('entrega anual', () => {
  it('propone la fecha de la declaración anual y nunca arma un día que no existe', () => {
    assert.equal(entregaAnualPropuesta('moral'), '03-31')
    assert.equal(entregaAnualPropuesta('fisica'), '04-30')
    assert.equal(armarEntrega(4, 31), '04-30')
    assert.equal(armarEntrega(2, 31), '02-29')
    assert.equal(diasDelMes(4).length, 30)
    assert.equal(textoDeEntrega('03-31'), '31 de marzo')
  })

  it('fuera de su mes dice cuándo entrega; en su mes, o si es mensual, que no tiene asignadas', () => {
    const anual = { entrega_anual: '03-31' }
    assert.equal(textoSinObligaciones(anual, '2026-11'), 'Anual · entrega el 31 de marzo')
    assert.equal(textoSinObligaciones(anual, '2026-02'), 'Sin obligaciones asignadas')
    assert.equal(
      textoSinObligaciones({ entrega_anual: '01-15' }, '2026-12'),
      'Sin obligaciones asignadas',
    )
    assert.equal(
      textoSinObligaciones({ entrega_anual: null }, '2026-11'),
      'Sin obligaciones asignadas',
    )
  })
})

describe('contactos adicionales', () => {
  it('señala cada renglón vacío, mal escrito, repetido o igual al principal', () => {
    const errores = erroresDeContactos(
      [
        correo('pagos@ejemplo.com'),
        correo('PAGOS@ejemplo.com'),
        correo(''),
        correo('Principal@ejemplo.com'),
        whatsapp('5512345678'),
        whatsapp('+52 55 1234 5678'),
        whatsapp('123'),
      ],
      ' principal@ejemplo.com ',
    )
    assert.deepEqual(Object.keys(errores), ['1', '2', '3', '5', '6'])
    assert.match(errores[3], /correo principal/)
    assert.deepEqual(erroresDeContactos([correo('a@ejemplo.com'), whatsapp('5512345678')]), {})
  })
})

describe('formulario del cliente', () => {
  const cliente = {
    id: 4,
    clave: '0001',
    nombre: 'Ácme',
    rfc: null,
    email: null,
    telefono: null,
    dictaminada: false,
    transporte: false,
    tipo_persona: 'moral',
    entrega_anual: '03-31',
    contactos: [{ tipo: 'whatsapp', valor: '+525512345678', nombre: null, recibe_avisos: true }],
  }

  it('abrir y no tocar nada no deja cambios; editar un contacto no cambia la fila de la lista', () => {
    const form = formularioDeCliente(cliente)
    assert.deepEqual(cambiosDeCliente(formularioDeCliente(cliente), form), {})
    form.contactos[0].valor = '55 9999 8888'
    assert.equal(cliente.contactos[0].valor, '+525512345678')
    assert.deepEqual(cambiosDeCliente(formularioDeCliente(cliente), form), {
      contactos: [{ tipo: 'whatsapp', valor: '+525599998888', nombre: null, recibe_avisos: true }],
    })
  })

  it('pasar a mensual viaja como null y solo ese dato', () => {
    const form = { ...formularioDeCliente(cliente), entrega_anual: null }
    assert.deepEqual(cambiosDeCliente(formularioDeCliente(cliente), form), { entrega_anual: null })
  })

  it('el tipo de persona se exige solo con `tipoObligatorio`', () => {
    const form = { ...formularioDeCliente(null), nombre: 'Ácme' }
    const opciones = { claveObligatoria: false, tipoObligatorio: true }
    assert.match(
      validarClienteCatalogo(form, opciones).errores.tipo_persona,
      /física o persona moral/,
    )
    assert.equal(validarClienteCatalogo(form, { claveObligatoria: false }).valido, true)
    assert.equal(validarClienteCatalogo({ ...form, tipo_persona: 'fisica' }, opciones).valido, true)
  })

  it('el responsable del contacto se pide a una empresa con correo o teléfono, y a nadie más', () => {
    const base = { ...formularioDeCliente(null), clave: '0001', nombre: 'Ácme' }
    const error = (datos) => validarClienteCatalogo({ ...base, ...datos }).errores.responsable
    assert.match(error({ tipo_persona: 'moral', telefono: '5511112222' }), /responsable/)
    assert.match(error({ tipo_persona: 'moral', email: 'a@ejemplo.com', responsable: ' ' }), /resp/)
    assert.match(error({ tipo_persona: 'moral', responsable: 'x'.repeat(81) }), /80/)
    for (const datos of [
      { tipo_persona: 'moral' },
      { tipo_persona: 'moral', telefono: '5511112222', responsable: 'Ana' },
      { tipo_persona: 'fisica', telefono: '5511112222' },
      { tipo_persona: null, telefono: '5511112222' },
    ])
      assert.equal(error(datos), undefined, JSON.stringify(datos))
  })

  it('el tipo de persona se pide también al editar, en Ajustes y en la cartera', () => {
    for (const nombre of ['ClienteCatalogoDialog', 'ClienteCarteraDialog']) {
      assert.match(leer(`../src/components/${nombre}.vue`), /tipoObligatorio: true/, nombre)
    }
    const fuente = leer('../src/components/ClienteFormulario.vue')
    assert.match(fuente, />Tipo de persona\s*<span aria-hidden="true" class="required-mark">/)
  })

  it('el responsable viaja limpio, y como null si deja de ser empresa', () => {
    const empresa = { ...cliente, telefono: '5511112222', responsable: 'Ana' }
    const antes = formularioDeCliente(empresa)
    assert.equal(antes.responsable, 'Ana')
    assert.deepEqual(cambiosDeCliente(antes, { ...antes, responsable: ' Luis ' }), {
      responsable: 'Luis',
    })
    assert.deepEqual(cambiosDeCliente(antes, { ...antes, tipo_persona: 'fisica' }), {
      tipo_persona: 'fisica',
      responsable: null,
    })
    assert.equal(campoDeErrorCliente('Falta sobre responsable del contacto: x'), 'responsable')
    assert.ok('responsable' in erroresVacios())
  })

  it('el formulario muestra el responsable solo en empresas', () => {
    const fuente = leer('../src/components/ClienteFormulario.vue')
    assert.match(fuente, /v-if="form\.tipo_persona === 'moral'"[\s\S]*?v-model="form\.responsable"/)
    assert.match(fuente, /responsable: 'contacto'/)
  })

  it('el alta de Ajustes y la de la cartera envían los datos nuevos', async () => {
    const enviados = []
    const api = {
      post: async (_ruta, cuerpo) => {
        enviados.push(cuerpo)
        return { data: { cliente: { id: 1 } } }
      },
    }
    await crearAjustesService({ api }).crearCliente(formularioDeCliente(cliente))
    await crearCarteraService({ api }).crearClientePropio(formularioDeCliente(cliente))
    assert.equal(enviados.length, 2)
    for (const { tipo_persona, entrega_anual, contactos } of enviados) {
      assert.deepEqual([tipo_persona, entrega_anual, contactos.length], ['moral', '03-31', 1])
    }
    assert.equal('clave' in enviados[1], false)
  })

  it('los errores del servidor de los datos nuevos llegan a su campo', () => {
    assert.equal(campoDeErrorCliente('No coincide sobre tipo de persona: corrige'), 'tipo_persona')
    assert.equal(campoDeErrorCliente('No es válida sobre entrega anual: elige'), 'entrega_anual')
    assert.equal(campoDeErrorCliente('Hay uno repetido sobre contactos: quita'), 'contactos')
    for (const campo of ['tipo_persona', 'entrega_anual', 'contactos', 'contadores']) {
      assert.ok(campo in erroresVacios(), campo)
    }
  })

  it('el alta va por pasos y la edición por pestañas, sin guardar hasta el último paso', () => {
    const fuente = leer('../src/components/ClienteFormulario.vue')
    assert.match(fuente, /<q-stepper\s+v-if="!esEdicion"/)
    assert.match(fuente, /<q-tabs\s+v-else/)
    assert.match(fuente, /else if \(avanza\) \{[\s\S]*?abrir\([\s\S]*?\} else emit\('guardar'\)/)
    assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b(?!contadores)/)
  })
})

describe('avisos por WhatsApp y a varios correos', () => {
  it('arma el mensaje con su lista y lo pone en un enlace que lo conserva', () => {
    const texto = textoParaWhatsapp({
      cliente: 'Ácme & Hijos',
      mensaje: 'Te recordamos.\nGracias',
      detalles: [{ etiqueta: 'IVA', valor: 'Pendiente' }],
    })
    assert.equal(texto, 'Hola, Ácme & Hijos:\n\nTe recordamos.\nGracias\n\n• IVA: Pendiente')
    const enlace = new URL(enlaceDeWhatsapp('+525512345678', texto))
    assert.equal(enlace.origin + enlace.pathname, 'https://wa.me/525512345678')
    assert.equal(enlace.searchParams.get('text'), texto)
    assert.equal(textoParaWhatsapp({ cliente: 'Á', mensaje: 'Hola' }), 'Hola, Á:\n\nHola')
  })

  it('«Notificar» reintenta solo lo que falló y no da por enviado un WhatsApp', () => {
    const fuente = leer('../src/components/NotificarClienteDialog.vue')
    assert.match(fuente, /estado === 'fallido'\)\.map\(\(\{ correo \}\) => correo\)/)
    assert.match(fuente, /tú lo envías desde ahí/)
    assert.match(fuente, /rel="noopener noreferrer"/)
  })
})
