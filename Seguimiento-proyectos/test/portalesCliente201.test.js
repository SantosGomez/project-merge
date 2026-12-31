// Rebanada 201: pestaña «Portales» del formulario de clientes. Estado, validación y guardado comunes a los dos diálogos.

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { usarPortalesCliente } from '../src/composables/portalesCliente.js'
import { rfcDeCertificado } from '../src/modulos/sat/logica/rfcDeCertificado.js'

const leer = (r) =>
  readFileSync(fileURLToPath(new URL(r, import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

// Certificado público de prueba (DER, sin llave privada): titular ZZT010101AA1, emisor con el mismo dato.
const CER_PRUEBA = leer('../../Backend/test/portalesCliente.test.js').match(
  /const CER_REPRESENTANTE = '([^']+)'/,
)[1]

const SESION = { permisos: { sat: { repse: 'edicion', efirma: 'edicion' } } }

const archivo = (bytes) => ({ arrayBuffer: async () => new Uint8Array(bytes).buffer })
const cerDePrueba = () => archivo(Buffer.from(CER_PRUEBA, 'base64'))

const crearServicio = ({ repse, imss = null, sat = true, accesos = [], fallar = {} } = {}) => {
  const llamadas = []
  const metodo =
    (nombre, respuesta) =>
    async (...args) => {
      if (fallar[nombre]) {
        const error = fallar[nombre](...args)
        if (error) throw error
      }
      llamadas.push([nombre, ...args])
      return respuesta
    }
  return {
    llamadas,
    escrituras: () => llamadas.filter(([n]) => /fijar|capturar|quitar|crear/.test(n)),
    obtenerRepseDeCliente: metodo('obtenerRepse', { requiere: null, efirma_sat: null, ...repse }),
    fijarRequiereRepse: metodo('fijarRequiere', {}),
    obtenerDescargaImss: metodo('obtenerImss', { requiere: imss }),
    fijarDescargaImss: metodo('fijarImss', {}),
    obtenerDescargaSat: metodo('obtenerSat', { descargar: sat }),
    fijarDescargaSat: metodo('fijarSat', {}),
    listarAccesos: metodo('listarAccesos', accesos),
    capturarAcceso: metodo('capturarAcceso', { id: 9 }),
    quitarAcceso: metodo('quitarAcceso', {}),
    obtenerLlavePublicaEfirma: metodo('llave', 'PEM'),
    crearSolicitudEfirma: metodo('crearSolicitud', { id: 8, vence_efirma: '2030-05-01' }),
  }
}

const cifrar = async ({ llavePublicaPem, texto }) => ({
  llave_cifrada: llavePublicaPem,
  iv: 'iv',
  paquete_cifrado: Buffer.from(texto).toString('base64'),
})
const abrirPaquete = (b) => JSON.parse(Buffer.from(b, 'base64').toString('utf8'))

const crear = (opciones, sesion = SESION, extra = {}) => {
  const servicio = crearServicio(opciones)
  const portales = usarPortalesCliente(sesion, { servicio, cifrar, hayCifrado: true, ...extra })
  return { portales, servicio }
}

const llenarRegistro = (portales, datos = {}) => {
  portales.agregarRegistro()
  Object.assign(portales.estado.registros.at(-1), {
    identificador: 'a12-34567890',
    correo: ' zz_test@ejemplo.com ',
    contrasena: 'Clave ñ',
    ...datos,
  })
}

const llenarEfirma = (portales, portal) =>
  Object.assign(portales.estado.efirmas[portal], {
    cer: cerDePrueba(),
    key: archivo([1, 2, 3]),
    contrasena: 'otra',
  })

describe('RFC del .cer en el navegador', () => {
  it('lee el RFC del titular y no el del emisor; con basura devuelve null', () => {
    assert.equal(rfcDeCertificado(Buffer.from(CER_PRUEBA, 'base64')), 'ZZTX010101AA1')
    assert.equal(rfcDeCertificado(new Uint8Array([1, 2, 3])), null)
    assert.equal(rfcDeCertificado(new Uint8Array()), null)
  })
})

describe('RFC con «Ñ» en el .cer', () => {
  it('lo lee en UTF-8 y en latin-1, como el servidor', () => {
    const conRfc = (inicio) => {
      const cer = Buffer.from(CER_PRUEBA, 'base64')
      Buffer.from(inicio).copy(cer, cer.lastIndexOf('ZZTX010101AA1'))
      return rfcDeCertificado(cer)
    }
    assert.equal(conRfc([0x5a, 0xc3, 0x91, 0x58]), 'ZÑX010101AA1')
    assert.equal(conRfc([0x5a, 0xd1, 0x54, 0x58]), 'ZÑTX010101AA1')
  })
})

describe('fallos a medias', () => {
  const guardado = { id: 5, portal: 'infonavit', identificador: 'B1234567890', correo: 'x@e.mx' }

  it('un acceso que ya no existe cuenta como quitado y lo demás se guarda', async () => {
    const { portales, servicio } = crear({
      accesos: [guardado],
      fallar: { quitarAcceso: () => ({ codigoHttp: 404 }) },
    })
    await portales.abrir(1)
    portales.quitar(5)
    llenarRegistro(portales)
    await portales.guardar(1)
    assert.deepEqual(
      servicio.escrituras().map(([n]) => n),
      ['capturarAcceso'],
    )
    assert.deepEqual([...portales.estado.quitados], [])
  })

  it('reintentar la carga de accesos no pisa lo cambiado en el REPSE', async () => {
    let falla = true
    const { portales } = crear({
      accesos: [guardado],
      fallar: { listarAccesos: () => (falla ? { mensaje: 'x' } : null) },
    })
    await portales.abrir(1)
    portales.estado.requiere = true
    falla = false
    await portales.cargarDatos(1)
    assert.equal(portales.estado.requiere, true)
    assert.equal(portales.estado.accesos.length, 1)
  })
})

describe('permisos de la sección', () => {
  it('solo aparece con «edicion» en repse o en efirma, y solo pide lo de su bloque', async () => {
    const lectura = { permisos: { sat: { repse: 'lectura', efirma: 'lectura' } } }
    const sin = crear({}, lectura)
    await sin.portales.abrir(1)
    assert.equal(sin.portales.visible.value, false)
    assert.deepEqual(sin.servicio.llamadas, [])

    const soloRepse = crear({}, { permisos: { sat: { repse: 'edicion' } } })
    await soloRepse.portales.abrir(1)
    assert.equal(soloRepse.portales.visible.value, true)
    assert.deepEqual(
      soloRepse.servicio.llamadas.map(([n]) => n),
      ['obtenerRepse'],
    )
  })
})

describe('¿Descargar opinión del IMSS?', () => {
  const CON_MONITOREO = { permisos: { sat: { monitoreo: 'edicion' } } }

  it('la pide y la cambia solo quien edita el Monitoreo SAT', async () => {
    const { portales, servicio } = crear({ imss: null }, CON_MONITOREO)
    await portales.abrir(7)
    assert.equal(portales.visible.value, true)
    assert.equal(portales.imssCargado.value, true)
    assert.equal(portales.hayCambios.value, false)
    portales.estado.descargarImss = true
    assert.equal(portales.hayCambios.value, true)
    await portales.guardar(7)
    assert.deepEqual(servicio.llamadas, [
      ['obtenerImss', 7],
      ['fijarImss', 7, true],
    ])
    assert.equal(portales.hayCambios.value, false)

    const sinPermiso = crear()
    await sinPermiso.portales.abrir(7)
    assert.equal(sinPermiso.portales.imssCargado.value, false)
    assert.ok(!sinPermiso.servicio.llamadas.some(([n]) => n === 'obtenerImss'))
  })

  it('en un alta nace por definir, y si no se pudo leer no se sobrescribe', async () => {
    const alta = crear({}, CON_MONITOREO)
    await alta.portales.abrir(null)
    assert.equal(alta.portales.imssCargado.value, true)
    assert.equal(alta.portales.estado.descargarImss, null)

    const caido = crear({ fallar: { obtenerImss: () => ({ mensaje: 'x' }) } }, CON_MONITOREO)
    await caido.portales.abrir(7)
    assert.equal(caido.portales.imssCargado.value, false)
    assert.equal(caido.portales.estado.errorCarga, 'x')
    await caido.portales.guardar(7)
    assert.deepEqual(caido.servicio.escrituras(), [])
  })
})

describe('¿Descargar constancia y opinión 32-D? (rebanada 208)', () => {
  it('se lee y se guarda antes que la e.firma, que lanza la descarga', async () => {
    const { portales, servicio } = crear()
    await portales.abrir(7)
    assert.equal(portales.estado.descargarSat, true)
    assert.equal(portales.hayCambios.value, false)
    portales.estado.descargarSat = false
    llenarEfirma(portales, 'sat')
    assert.equal(portales.hayCambios.value, true)
    await portales.guardar(7)
    const escrituras = servicio.escrituras()
    assert.deepEqual(escrituras[0], ['fijarSat', 7, false])
    assert.deepEqual(
      escrituras.map(([n]) => n),
      ['fijarSat', 'crearSolicitud'],
    )
    assert.equal(portales.hayCambios.value, false)
  })

  it('en un alta nace en «Sí» y solo se manda si se elige «No»', async () => {
    const { portales, servicio } = crear()
    await portales.abrir(null)
    assert.equal(portales.estado.descargarSat, true)
    assert.equal(portales.satCargado.value, true)
    portales.estado.descargarSat = false
    await portales.guardar(3)
    assert.deepEqual(servicio.escrituras(), [['fijarSat', 3, false]])
  })

  it('si no se pudo leer no se muestra ni se sobrescribe; si falla al guardar, la e.firma no sale', async () => {
    const caido = crear({ fallar: { obtenerSat: () => ({ mensaje: 'x' }) } })
    await caido.portales.abrir(7)
    assert.equal(caido.portales.satCargado.value, false)
    assert.equal(caido.portales.estado.errorCarga, 'x')
    await caido.portales.guardar(7)
    assert.deepEqual(caido.servicio.escrituras(), [])

    const { portales, servicio } = crear({ fallar: { fijarSat: () => ({ mensaje: 'y' }) } })
    await portales.abrir(7)
    portales.estado.descargarSat = false
    llenarEfirma(portales, 'sat')
    await assert.rejects(portales.guardar(7))
    assert.deepEqual(servicio.escrituras(), [])
    assert.equal(portales.hayCambios.value, true)
  })

  it('no la pide quien no edita la e.firma', async () => {
    const { portales, servicio } = crear({}, { permisos: { sat: { repse: 'edicion' } } })
    await portales.abrir(7)
    assert.ok(!servicio.llamadas.some(([n]) => n === 'obtenerSat'))
  })
})

describe('registro patronal ya guardado', () => {
  it('no se agrega otra vez: pide «Reemplazar», salvo que se esté quitando', async () => {
    const guardado = { id: 5, portal: 'infonavit', identificador: 'A1234567890', correo: 'x@e.mx' }
    const { portales } = crear({ accesos: [guardado] })
    await portales.abrir(1)
    llenarRegistro(portales)
    assert.equal(portales.validar(), false)
    assert.match(Object.values(portales.estado.errores).join(), /Reemplazar/)
    portales.quitar(5)
    assert.equal(portales.validar(), true)
  })
})

describe('guardar', () => {
  it('quien no toca «Portales» no manda ninguna escritura', async () => {
    const { portales, servicio } = crear({
      repse: { requiere: true },
      accesos: [{ id: 1, portal: 'infonavit', identificador: 'A1234567890', estado: 'guardado' }],
    })
    await portales.abrir(7)
    assert.equal(portales.hayCambios.value, false)
    assert.equal(portales.validar(), true)
    await portales.guardar(7)
    assert.deepEqual(servicio.escrituras(), [])
  })

  it('un alta sin escribir nada tampoco; agregar un renglón vacío no cuenta', async () => {
    const { portales, servicio } = crear()
    await portales.abrir(null)
    portales.agregarRegistro()
    assert.equal(portales.hayCambios.value, false)
    assert.equal(portales.validar(), true)
    await portales.guardar(3)
    assert.deepEqual(servicio.escrituras(), [])
  })

  it('manda el REPSE, los retiros y los accesos cifrados, en ese orden; la contraseña solo va cifrada', async () => {
    const { portales, servicio } = crear({
      accesos: [{ id: 4, portal: 'infonavit', identificador: 'Z1234567890', estado: 'guardado' }],
    })
    await portales.abrir(7)
    portales.estado.requiere = true
    portales.quitar(4)
    llenarRegistro(portales)
    llenarEfirma(portales, 'repse')
    llenarEfirma(portales, 'idse')
    assert.equal(portales.hayCambios.value, true)
    assert.equal(portales.validar(), true)
    await portales.guardar(7)

    const [requiere, retiro, repse, infonavit, idse] = servicio.escrituras()
    assert.deepEqual(requiere, ['fijarRequiere', 7, true])
    assert.deepEqual(retiro, ['quitarAcceso', 7, 4])
    assert.equal(infonavit[2].identificador, 'A1234567890')
    assert.equal(infonavit[2].correo, 'zz_test@ejemplo.com')
    assert.ok(!('contrasena' in infonavit[2]))
    assert.deepEqual(abrirPaquete(infonavit[2].paquete_cifrado), {
      portal: 'infonavit',
      identificador: 'A1234567890',
      correo: 'zz_test@ejemplo.com',
      contrasena: 'Clave ñ',
    })
    for (const [portal, envio] of Object.entries({ repse, idse })) {
      assert.equal(envio[2].cer_b64, CER_PRUEBA)
      assert.deepEqual(abrirPaquete(envio[2].paquete_cifrado), {
        portal,
        identificador: 'ZZTX010101AA1',
        contrasena: 'otra',
        key_b64: 'AQID',
      })
    }
    assert.equal(portales.hayCambios.value, false)
    assert.deepEqual(portales.estado.registros, [])
    assert.equal(portales.estado.efirmas.idse.contrasena, '')
    assert.equal(portales.estado.efirmas.repse.contrasena, '')
  })

  it('tras una falla, reintentar no repite lo ya guardado y conserva lo pendiente', async () => {
    let fallos = 1
    const { portales, servicio } = crear({
      fallar: {
        capturarAcceso: (id, datos) =>
          datos.identificador === 'B1234567890' && fallos-- > 0 ? { mensaje: 'x' } : null,
      },
    })
    await portales.abrir(null)
    portales.estado.requiere = false
    llenarRegistro(portales)
    llenarRegistro(portales, { identificador: 'B1234567890' })
    await assert.rejects(portales.guardar(5))
    assert.equal(portales.estado.registros.length, 1)
    assert.equal(portales.estado.registros[0].contrasena, 'Clave ñ')
    await portales.guardar(5)
    assert.deepEqual(
      servicio.escrituras().map(([n, , d]) => [n, d.identificador]),
      [
        ['fijarRequiere', undefined],
        ['capturarAcceso', 'A1234567890'],
        ['capturarAcceso', 'B1234567890'],
      ],
    )
  })

  it('si no se pudo cargar el REPSE, no se sobrescribe', async () => {
    const { portales, servicio } = crear({
      fallar: { obtenerRepse: () => ({ mensaje: 'sin red' }) },
    })
    await portales.abrir(7)
    assert.equal(portales.estado.errorCarga, 'sin red')
    portales.estado.requiere = false
    await portales.guardar(7)
    assert.deepEqual(servicio.escrituras(), [])
  })
})

describe('e.firma del REPSE', () => {
  const vigente = { vence: '2036-01-01', vigente: true }
  const vencida = { vence: '2020-01-01', vigente: false }

  it('solo se pide si requiere REPSE y no hay una vigente en Monitoreo SAT ni una ya capturada', async () => {
    const pide = async (opciones, requiere = true) => {
      const { portales } = crear(opciones)
      await portales.abrir(7)
      portales.estado.requiere = requiere
      return portales.pideEfirma('repse')
    }
    assert.equal(await pide({}), true)
    assert.equal(await pide({}, false), false)
    assert.equal(await pide({}, null), false)
    assert.equal(await pide({ repse: { efirma_sat: vigente } }), false)
    assert.equal(await pide({ repse: { efirma_sat: vencida } }), true)
    const accesos = [{ id: 3, portal: 'repse', identificador: 'ZZT010101AA1', estado: 'guardado' }]
    assert.equal(await pide({ accesos }), false)
  })

  it('un «No» después de escribirla no la manda ni la valida', async () => {
    const { portales, servicio } = crear()
    await portales.abrir(null)
    portales.estado.requiere = true
    portales.estado.efirmas.repse.contrasena = 'x'
    portales.estado.requiere = false
    assert.equal(portales.validar(), true)
    await portales.guardar(7)
    assert.deepEqual(servicio.escrituras(), [['fijarRequiere', 7, false]])
  })
})

describe('validación', () => {
  it('un renglón incompleto o repetido y una e.firma incompleta no pasan', async () => {
    const { portales } = crear()
    await portales.abrir(null)
    portales.estado.requiere = true
    llenarRegistro(portales, { identificador: '123', correo: 'mal', contrasena: '' })
    llenarRegistro(portales)
    llenarRegistro(portales)
    portales.estado.efirmas.idse.contrasena = 'x'
    portales.estado.efirmas.repse.contrasena = 'x'
    assert.equal(portales.validar(), false)
    const [mal, , repetido] = portales.estado.registros
    const errores = portales.estado.errores
    for (const campo of [
      `${mal.clave}-identificador`,
      `${mal.clave}-correo`,
      `${mal.clave}-contrasena`,
      `${repetido.clave}-identificador`,
      'idse-cer',
      'idse-key',
      'repse-cer',
      'repse-key',
    ]) {
      assert.ok(errores[campo], campo)
    }
  })
})

describe('sin llave del motor o sin https', () => {
  it('avisa y bloquea solo los accesos', async () => {
    const sinLlave = crear({ fallar: { llave: () => ({ codigoHttp: 503, mensaje: 'x' }) } })
    await sinLlave.portales.abrir(1)
    assert.match(sinLlave.portales.estado.avisoLlave, /motor/)
    assert.equal(sinLlave.portales.accesosBloqueados.value, true)

    const sinHttps = crear({}, SESION, { hayCifrado: false })
    await sinHttps.portales.abrir(1)
    assert.match(sinHttps.portales.estado.avisoLlave, /https/)
    assert.equal(sinHttps.portales.accesosBloqueados.value, true)
  })

  it('al cerrar se vacían las contraseñas', async () => {
    const { portales } = crear()
    await portales.abrir(null)
    llenarRegistro(portales)
    portales.estado.efirmas.idse.contrasena = 'x'
    portales.estado.efirmas.repse.contrasena = 'x'
    portales.limpiar()
    assert.deepEqual(portales.estado.registros, [])
    assert.equal(portales.estado.efirmas.idse.contrasena, '')
    assert.equal(portales.estado.efirmas.repse.contrasena, '')
    assert.equal(portales.hayCambios.value, false)
  })
})

describe('componentes', () => {
  it('el formulario pone «Portales» entre Cumplimientos y Contadores y solo si está visible', () => {
    const fuente = leer('../src/components/ClienteFormulario.vue')
    assert.match(
      fuente,
      /name: 'cumplimientos'[^\n]*\n\s*\{ name: 'portales'[^\n]*\n\s*\{ name: 'contadores'/,
    )
    assert.match(fuente, /<ClientePortales/)
    assert.match(fuente, /portales: 'portales'/)
  })

  it('los dos diálogos usan el mismo estado, cuentan lo escrito para descartar y vacían al cerrar', () => {
    for (const nombre of ['ClienteCatalogoDialog', 'ClienteCarteraDialog']) {
      const fuente = leer(`../src/components/${nombre}.vue`)
      assert.match(fuente, /usarPortalesCliente\(/, nombre)
      assert.match(fuente, /portales\.hayCambios\.value/, nombre)
      assert.match(fuente, /portales\.limpiar\(\)/, nombre)
      assert.match(fuente, /portales\.guardar\(/, nombre)
      assert.match(fuente, /abrir\('portales'\)/, nombre)
    }
  })

  it('el REPSE ya no pregunta dónde aplica', () => {
    const vista = leer('../src/components/ClientePortales.vue')
    assert.doesNotMatch(vista, /Dónde aplica|ICSOE|SISUB|Estatal/)
    assert.match(vista, /¿Requiere REPSE\?/)
  })

  it('las contraseñas no se autocompletan, llevan ojo y nada va al almacenamiento ni a la consola', () => {
    const vista = leer('../src/components/ClientePortales.vue')
    assert.equal((vista.match(/autocomplete="new-password"/g) ?? []).length, 2)
    assert.match(vista, /visibility_off/)
    for (const texto of [
      'Por recoger',
      'Guardado en el equipo del motor',
      'No se pudo guardar: vuelve a capturarlo',
      'no se puede volver a ver',
    ]) {
      assert.ok((vista + leer('../src/composables/portalesCliente.js')).includes(texto), texto)
    }
    for (const fuente of [vista, leer('../src/composables/portalesCliente.js')]) {
      assert.doesNotMatch(fuente, /localStorage|sessionStorage|console\./)
      assert.doesNotMatch(fuente, /#[0-9a-fA-F]{3,8}\b/)
    }
  })
})

describe('Textos de «Portales»', () => {
  const vista = readFileSync(
    new URL('../src/components/ClientePortales.vue', import.meta.url),
    'utf8',
  ).replace(/\s+/g, ' ')

  it('no anuncia el Escritorio Virtual, que aún no está disponible', () => {
    assert.doesNotMatch(vista, /Escritorio Virtual/)
  })

  it('dice, sin tener que elegir nada, que la e.firma del SAT no activa la descarga del IMSS', () => {
    assert.match(
      vista,
      /<p class="form-help"> Solo se descarga si eliges «Sí»\. Que su e\.firma esté en Monitoreo SAT no la activa\. <\/p>/,
    )
  })
})

describe('e.firma de Monitoreo SAT', () => {
  const vigente = { vence: '2036-01-01', vigente: true }

  it('se pide si no hay una vigente o si se va a reemplazar, requiera o no REPSE', async () => {
    const { portales } = crear()
    await portales.abrir(7)
    assert.equal(portales.pideEfirma('sat'), true)
    assert.equal(portales.hayCambios.value, false)

    const registrada = crear({ repse: { efirma_sat: vigente } })
    await registrada.portales.abrir(7)
    assert.equal(registrada.portales.pideEfirma('sat'), false)
    registrada.portales.estado.efirmas.sat.reemplazando = true
    assert.equal(registrada.portales.pideEfirma('sat'), true)
    assert.equal(registrada.portales.validar(), false)
    assert.ok(registrada.portales.estado.errores['sat-cer'])
  })

  it('va al buzón de Monitoreo SAT ligada al cliente, con el .key y la contraseña solo cifrados', async () => {
    const { portales, servicio } = crear()
    await portales.abrir(null)
    llenarEfirma(portales, 'sat')
    assert.equal(portales.validar(), true)
    await portales.guardar(7)
    const [[nombre, datos], ...resto] = servicio.escrituras()
    assert.equal(nombre, 'crearSolicitud')
    assert.deepEqual(resto, [])
    assert.deepEqual(Object.keys(datos).sort(), [
      'cer_b64',
      'cliente_id',
      'iv',
      'llave_cifrada',
      'paquete_cifrado',
    ])
    assert.equal(datos.cliente_id, 7)
    assert.equal(datos.cer_b64, CER_PRUEBA)
    assert.deepEqual(abrirPaquete(datos.paquete_cifrado), { key_b64: 'AQID', contrasena: 'otra' })
    assert.equal(portales.hayCambios.value, false)
    assert.equal(portales.estado.efirmas.sat.contrasena, '')
    assert.deepEqual(portales.estado.efirmaSat, { vence: '2030-05-01', vigente: true })
  })

  it('con la del SAT escrita, el REPSE no pide la misma otra vez', async () => {
    const { portales, servicio } = crear()
    await portales.abrir(7)
    portales.estado.requiere = true
    assert.equal(portales.pideEfirma('repse'), true)
    llenarEfirma(portales, 'sat')
    assert.equal(portales.pideEfirma('repse'), false)
    await portales.guardar(7)
    assert.equal(portales.pideEfirma('repse'), false)
    assert.deepEqual(
      servicio.escrituras().map(([n]) => n),
      ['fijarRequiere', 'crearSolicitud'],
    )
  })

  it('si el servidor la rechaza, sigue capturada para corregirla', async () => {
    const { portales } = crear({ fallar: { crearSolicitud: () => ({ mensaje: 'otro RFC' }) } })
    await portales.abrir(7)
    llenarEfirma(portales, 'sat')
    await assert.rejects(portales.guardar(7), { mensaje: 'otro RFC' })
    assert.equal(portales.hayCambios.value, true)
    assert.equal(portales.estado.efirmas.sat.contrasena, 'otra')
  })

  it('no se captura hasta saber si ya hay una: ni con la carga pendiente ni si falló', async () => {
    let falla = true
    const { portales } = crear({
      repse: { efirma_sat: vigente },
      fallar: { obtenerRepse: () => (falla ? { mensaje: 'sin red' } : null) },
    })
    const carga = portales.abrir(7)
    assert.equal(portales.satCargado.value, false)
    await carga
    assert.equal(portales.satCargado.value, false)
    falla = false
    await portales.cargarDatos(7)
    assert.equal(portales.satCargado.value, true)
    assert.equal(portales.pideEfirma('sat'), false)

    const alta = crear()
    await alta.portales.abrir(null)
    assert.equal(alta.portales.satCargado.value, true)
  })

  it('con REPSE en lectura se sabe si ya hay una, sin abrir «¿Requiere REPSE?»', async () => {
    const lectura = { permisos: { sat: { repse: 'lectura', efirma: 'edicion' } } }
    const { portales, servicio } = crear(
      { repse: { requiere: true, efirma_sat: vigente } },
      lectura,
    )
    await portales.abrir(7)
    assert.equal(portales.pideEfirma('sat'), false)
    assert.equal(portales.repseCargado.value, false)
    await portales.guardar(7)
    assert.deepEqual(servicio.escrituras(), [])
  })

  it('sin acceso a REPSE se puede capturar y descartar', async () => {
    const { portales } = crear({}, { permisos: { sat: { efirma: 'edicion' } } })
    await portales.abrir(7)
    assert.equal(portales.satCargado.value, true)
    llenarEfirma(portales, 'sat')
    assert.equal(portales.efirmaEscrita('sat'), true)
    portales.descartarEfirma('sat')
    assert.equal(portales.efirmaEscrita('sat'), false)
    assert.equal(portales.hayCambios.value, false)
  })

  it('la ficha espera ese dato para mostrar los campos', () => {
    const vista = leer('../src/components/ClientePortales.vue')
    assert.match(vista, /portal === 'sat'\) return [^\n]*satCargado\.value/)
  })
})
