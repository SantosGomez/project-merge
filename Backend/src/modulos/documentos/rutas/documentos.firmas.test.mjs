// Rebanada 64: las firmas se guardan como PNG en la carpeta del documento y la
// base solo guarda la ruta relativa. Todo en carpetas temporales y con una base simulada.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { rutaDocumentos, rutaEntregarDocumento, rutaSubirArchivo } from './documentos.mjs'

const CABECERA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
/** Firma de prueba: cabecera PNG más un texto que la distingue de las demás. */
const firmaPng = (marca) => {
  const bytes = Buffer.concat([CABECERA, Buffer.from(marca)])
  return { bytes, dataUrl: `data:image/png;base64,${bytes.toString('base64')}` }
}
const CLIENTE = firmaPng('cliente')
const RECEPCION = firmaPng('recepcion')
const ENTREGA = firmaPng('entrega')
const CONTADOR = firmaPng('contador')

const carpetaTemporal = () => fs.mkdtemp(path.join(os.tmpdir(), 'dca-firmas-'))

/** Todos los archivos (rutas relativas) que hay bajo una carpeta. */
const archivosEn = async (base) => {
  const entradas = await fs.readdir(base, { recursive: true, withFileTypes: true })
  return entradas
    .filter((e) => e.isFile())
    .map((e) => path.relative(base, path.join(e.parentPath ?? e.path, e.name)))
    .sort()
}

describe('rutaDocumentos: firmas de la recepción como archivos', () => {
  const datos = () => ({
    clienteId: 5,
    empresaId: 1,
    tipoDocId: 2,
    departamentoId: 1,
    contadorId: 13,
    asunto: 'Entrega de documentos',
    prioridad: 'MEDIA',
    periodo: '2026-10',
    viaEntrega: 'CORREO',
    observaciones: null,
    fechaLimiteSla: null,
    firmaCliente: CLIENTE.dataUrl,
    firmaRecep: RECEPCION.dataUrl,
    adjuntos: [],
  })

  const poolSimulado = ({ fallaEn } = {}) => {
    const estado = { consultas: [], deshecha: false, confirmada: false, conexiones: 0 }
    estado.pool = {
      getConnection: async () => {
        estado.conexiones++
        return {
          beginTransaction: async () => {},
          commit: async () => {
            estado.confirmada = true
          },
          rollback: async () => {
            estado.deshecha = true
          },
          release: () => {},
          query: async (sql, params) => {
            estado.consultas.push({ sql, params })
            if (fallaEn && sql.includes(fallaEn)) {
              throw Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })
            }
            if (sql.includes('AS estado FROM clientes')) {
              return [[{ estado: 'ACTIVO', clave: '0042', razonSocial: 'ACME TRANSLOGISTICS SA DE CV' }]]
            }
            if (sql.includes('SELECT u.id FROM usuarios')) return [[{ id: params[0] }]]
            if (sql.includes('SELECT consecutivo FROM contador_folio')) return [[{ consecutivo: 10 }]]
            if (sql.includes('INSERT INTO documentos')) return [{ insertId: 77 }]
            return [[]]
          },
        }
      },
    }
    return estado
  }

  test('guarda las dos firmas como PNG en la carpeta del documento y en la base solo las rutas', async () => {
    const base = await carpetaTemporal()
    const bd = poolSimulado()

    const res = await rutaDocumentos(bd.pool, datos(), 1, base)

    assert.equal(res.status, 200, JSON.stringify(res.body))
    const carpeta = path.join('0042 ACME TRANSLOGISTICS SA DE CV', '10 OCTUBRE')
    const rutaCliente = path.join(carpeta, `${res.body.folio} firma-cliente.png`)
    const rutaRecep = path.join(carpeta, `${res.body.folio} firma-recepcion.png`)
    assert.deepEqual(await fs.readFile(path.join(base, rutaCliente)), CLIENTE.bytes)
    assert.deepEqual(await fs.readFile(path.join(base, rutaRecep)), RECEPCION.bytes)

    const insercion = bd.consultas.find((c) => c.sql.includes('INSERT INTO documentos'))
    assert.match(insercion.sql, /firma_cliente_ruta/)
    assert.match(insercion.sql, /firma_recep_ruta/)
    assert.doesNotMatch(insercion.sql, /firma_cliente,|firma_recep,/, 'las columnas LONGTEXT ya no se escriben')
    assert.ok(insercion.params.includes(rutaCliente))
    assert.ok(insercion.params.includes(rutaRecep))
    assert.equal(insercion.params.some((p) => typeof p === 'string' && p.startsWith('data:image')), false)
    assert.equal(bd.confirmada, true)
  })

  test('⚠️ la respuesta no devuelve el Base64 ni una ruta absoluta', async () => {
    const base = await carpetaTemporal()
    const res = await rutaDocumentos(poolSimulado().pool, datos(), 1, base)
    const texto = JSON.stringify(res.body)
    assert.equal(texto.includes('data:image'), false)
    assert.equal(texto.includes(CLIENTE.bytes.toString('base64')), false)
    assert.equal(texto.includes(base), false)
    assert.equal(texto.includes('firma-'), false)
  })

  test('⚠️ una firma que no es PNG se rechaza con 400 antes de tocar la base o el disco', async () => {
    const base = await carpetaTemporal()
    const malas = [
      `data:image/jpeg;base64,${CLIENTE.bytes.toString('base64')}`,
      `data:image/png;base64,${Buffer.from('no es png').toString('base64')}`,
    ]
    for (const mala of malas) {
      const bd = poolSimulado()
      const res = await rutaDocumentos(bd.pool, { ...datos(), firmaRecep: mala }, 1, base)
      assert.equal(res.status, 400)
      assert.equal(res.body.error, 'VALIDACION')
      assert.match(res.body.mensaje, /firma/i)
      assert.equal(bd.conexiones, 0)
    }
    assert.deepEqual(await archivosEn(base), [])
  })

  test('⚠️ si la base falla después de escribir las firmas, se deshace y no queda ningún archivo', async () => {
    const base = await carpetaTemporal()
    const bd = poolSimulado({ fallaEn: 'INSERT INTO documento_historial' })

    const res = await rutaDocumentos(bd.pool, datos(), 1, base)

    assert.equal(res.status, 503)
    assert.equal(bd.deshecha, true)
    assert.deepEqual(await archivosEn(base), [])
  })

  test('⚠️ si no se puede escribir el archivo, no se guarda el documento', async () => {
    const base = await carpetaTemporal()
    const bloqueada = path.join(base, 'es-un-archivo')
    await fs.writeFile(bloqueada, 'x')
    const bd = poolSimulado()

    const res = await rutaDocumentos(bd.pool, datos(), 1, bloqueada)

    assert.equal(res.status, 500)
    assert.equal(res.body.error, 'INTERNO')
    assert.equal(bd.consultas.some((c) => c.sql.includes('INSERT INTO documentos')), false)
    assert.equal(bd.deshecha, true)
    assert.equal(bd.confirmada, false)
  })

  test('⚠️ nunca pisa un archivo que ya se llame firma-cliente.png en la carpeta del documento', async () => {
    const base = await carpetaTemporal()
    const primero = await rutaDocumentos(poolSimulado().pool, datos(), 1, base)
    const carpeta = path.join(base, '0042 ACME TRANSLOGISTICS SA DE CV', '10 OCTUBRE')
    const archivo = `${primero.body.folio} firma-cliente.png`
    const original = await fs.readFile(path.join(carpeta, archivo))
    // Misma carpeta otra vez (mismo consecutivo simulado): el archivo anterior se conserva.
    const bd = poolSimulado()
    const segundo = await rutaDocumentos(bd.pool, datos(), 1, base)
    assert.equal(segundo.status, 200)
    assert.deepEqual(await fs.readFile(path.join(carpeta, archivo)), original)
    const insercion = bd.consultas.find((c) => c.sql.includes('INSERT INTO documentos'))
    assert.ok(insercion.params.some((p) => typeof p === 'string' && p.endsWith('firma-cliente (2).png')))
  })
})

describe('rutaEntregarDocumento: firmas de la entrega como archivos', () => {
  const baseSimulada = ({ fallaEn } = {}) => {
    const estado = { actualizaciones: [], consultas: [], deshecha: false, confirmada: false, conexiones: 0, forUpdate: false }
    estado.pool = {
      getConnection: async () => {
        estado.conexiones++
        return {
          beginTransaction: async () => {},
          commit: async () => {
            estado.confirmada = true
          },
          rollback: async () => {
            estado.deshecha = true
          },
          release: () => {},
          query: async (sql, params = []) => {
            estado.consultas.push({ sql, params })
            if (fallaEn && sql.includes(fallaEn)) {
              throw Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })
            }
            if (sql.includes('FROM documentos d') && sql.includes('FOR UPDATE')) {
              estado.forUpdate = true
              return [[{
                estado: 'RECEPCIONADO',
                contadorId: 13,
                contadorCliente: null,
                folio: 'DCA-2026-0005',
                periodo: '2026-10',
                clave: '0042',
                razonSocial: 'ACME TRANSLOGISTICS SA DE CV',
              }]]
            }
            if (sql.includes('SELECT u.id, u.nombre FROM usuarios')) return [[{ id: 13, nombre: 'C.P. Ana Martínez' }]]
            if (/UPDATE documentos\s+SET contador_id/.test(sql)) {
              estado.actualizaciones.push({ sql, params })
              return [{ affectedRows: 1 }]
            }
            if (sql.includes('INSERT INTO documento_historial')) return [{ insertId: 1 }]
            throw new Error(`consulta no prevista: ${sql}`)
          },
        }
      },
    }
    return estado
  }
  const entrega = () => ({ contadorId: 13, firmaEntrega: ENTREGA.dataUrl, firmaContador: CONTADOR.dataUrl })
  const CARPETA = path.join('0042 ACME TRANSLOGISTICS SA DE CV', '10 OCTUBRE')
  const FIRMA_ENTREGA = 'DCA-2026-0005 firma-entrega.png'
  const FIRMA_CONTADOR = 'DCA-2026-0005 firma-contador.png'

  test('guarda las firmas de la entrega como PNG junto al resto del documento y en la base solo las rutas', async () => {
    const base = await carpetaTemporal()
    const bd = baseSimulada()

    const res = await rutaEntregarDocumento(bd.pool, 5, entrega(), 9, base)

    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.deepEqual(await fs.readFile(path.join(base, CARPETA, FIRMA_ENTREGA)), ENTREGA.bytes)
    assert.deepEqual(await fs.readFile(path.join(base, CARPETA, FIRMA_CONTADOR)), CONTADOR.bytes)
    const { sql, params } = bd.actualizaciones[0]
    assert.match(sql, /firma_contador_recep_ruta = \?/)
    assert.match(sql, /firma_contador_ruta = \?/)
    assert.doesNotMatch(sql, /firma_contador_recep = |firma_contador = /)
    assert.deepEqual(params, [13, path.join(CARPETA, FIRMA_ENTREGA), path.join(CARPETA, FIRMA_CONTADOR), 5])
    assert.equal(bd.forUpdate, true, 'la entrega sigue bloqueando la fila')
    assert.equal(bd.confirmada, true)
  })

  test('⚠️ la respuesta no devuelve el Base64 ni una ruta absoluta', async () => {
    const base = await carpetaTemporal()
    const res = await rutaEntregarDocumento(baseSimulada().pool, 5, entrega(), 9, base)
    const texto = JSON.stringify(res.body)
    assert.equal(texto.includes('data:image'), false)
    assert.equal(texto.includes(base), false)
    assert.equal(texto.includes('firma-'), false)
  })

  test('⚠️ una firma que no es PNG se rechaza con 400 sin pedir conexión ni escribir', async () => {
    const base = await carpetaTemporal()
    const bd = baseSimulada()
    const res = await rutaEntregarDocumento(
      bd.pool, 5, { ...entrega(), firmaContador: `data:image/png;base64,${Buffer.from('x').toString('base64')}` }, 9, base,
    )
    assert.equal(res.status, 400)
    assert.equal(bd.conexiones, 0)
    assert.deepEqual(await archivosEn(base), [])
  })

  test('⚠️ si la base falla después de escribir las firmas, se deshace y no queda ningún archivo', async () => {
    const base = await carpetaTemporal()
    const bd = baseSimulada({ fallaEn: 'INSERT INTO documento_historial' })

    const res = await rutaEntregarDocumento(bd.pool, 5, entrega(), 9, base)

    assert.equal(res.status, 503)
    assert.equal(bd.deshecha, true)
    assert.equal(bd.confirmada, false)
    assert.deepEqual(await archivosEn(base), [])
  })

  test('⚠️ la fila de la entrega no se actualiza si no se puede escribir el archivo', async () => {
    const base = await carpetaTemporal()
    const bloqueada = path.join(base, 'es-un-archivo')
    await fs.writeFile(bloqueada, 'x')
    const bd = baseSimulada()

    const res = await rutaEntregarDocumento(bd.pool, 5, entrega(), 9, bloqueada)

    assert.equal(res.status, 500)
    assert.deepEqual(bd.actualizaciones, [])
    assert.equal(bd.confirmada, false)
  })

  test('⚠️ conserva los archivos que ya había en la carpeta del documento (acuse y adjuntos)', async () => {
    const base = await carpetaTemporal()
    await fs.mkdir(path.join(base, CARPETA), { recursive: true })
    await fs.writeFile(path.join(base, CARPETA, 'acuse.pdf'), 'acuse')
    await fs.writeFile(path.join(base, CARPETA, FIRMA_ENTREGA), 'adjunto con el mismo nombre')

    const bd = baseSimulada()
    const res = await rutaEntregarDocumento(bd.pool, 5, entrega(), 9, base)

    assert.equal(res.status, 200)
    assert.equal(await fs.readFile(path.join(base, CARPETA, 'acuse.pdf'), 'utf8'), 'acuse')
    assert.equal(await fs.readFile(path.join(base, CARPETA, FIRMA_ENTREGA), 'utf8'), 'adjunto con el mismo nombre')
    assert.ok(bd.actualizaciones[0].params[1].endsWith('firma-entrega (2).png'))
  })
})

// Rebanada 71: avisos internos por correo. Transportador falso: ninguna prueba envía correo real.
describe('avisos por correo de recepción y entrega', () => {
  const { configurarCorreoPrueba } = createRequire(import.meta.url)('../../../utils/correo.js')

  const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
  /** Espera (hasta 1 s) a que el envío, que corre sin bloquear la respuesta, llegue al transportador. */
  const esperarEnvios = async (enviados, cuantos) => {
    for (let i = 0; i < 100 && enviados.length < cuantos; i++) await esperar(10)
  }

  /** Base simulada para recepción y entrega; `falla` es un texto de consulta que debe fallar. */
  const baseSimulada = ({ falla, estado = 'RECEPCIONADO' } = {}) => {
    const conexion = {
      beginTransaction: async () => {},
      commit: async () => {},
      rollback: async () => {},
      release: () => {},
      query: async (sql) => {
        if (falla && sql.includes(falla)) throw Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })
        if (sql.includes('AS estado FROM clientes')) {
          return [[{ estado: 'ACTIVO', clave: '0042', razonSocial: 'ACME SA' }]]
        }
        if (sql.includes('SELECT u.id FROM usuarios')) return [[{ id: 13 }]]
        if (sql.includes('SELECT consecutivo FROM contador_folio')) return [[{ consecutivo: 10 }]]
        if (sql.includes('INSERT INTO documentos')) return [{ insertId: 77 }]
        if (sql.includes('FROM documentos d') && sql.includes('FOR UPDATE')) {
          return [[{ estado, contadorId: 13, contadorCliente: null, folio: 'DCA-2026-0005', periodo: '2026-10', clave: '0042', razonSocial: 'ACME SA' }]]
        }
        if (sql.includes('SELECT u.id, u.nombre FROM usuarios')) return [[{ id: 13, nombre: 'Ana Martínez' }]]
        if (/UPDATE documentos\s+SET contador_id/.test(sql)) return [{ affectedRows: 1 }]
        return [[]]
      },
    }
    return {
      getConnection: async () => conexion,
      query: async (sql) => {
        if (sql.includes('SELECT nombre FROM usuarios')) return [[{ nombre: 'Rosa Pérez' }]]
        return [[]]
      },
    }
  }

  const recepcion = () => ({
    clienteId: 5, empresaId: 1, tipoDocId: 2, departamentoId: 1, contadorId: 13,
    asunto: 'Facturas de octubre', prioridad: 'ALTA', periodo: '2026-10', viaEntrega: 'CORREO',
    observaciones: 'NOTA INTERNA SECRETA', fechaLimiteSla: '2026-10-20T14:30:00',
    firmaCliente: CLIENTE.dataUrl, firmaRecep: RECEPCION.dataUrl, adjuntos: [],
  })
  const entrega = () => ({
    contadorId: 13, firmaEntrega: ENTREGA.dataUrl, firmaContador: CONTADOR.dataUrl, observaciones: 'NOTA DE ENTREGA',
  })

  /** Corre `fn` con el correo de prueba activo y devuelve lo que se "envió". */
  const conCorreo = async (fn) => {
    const enviados = []
    const restaurar = configurarCorreoPrueba(
      { sendMail: async (opciones) => { enviados.push(opciones) } },
      async (ids) => ids.map((id) => ({ id, nombre: `Contador ${id}`, correo: `zz_test_${id}@ejemplo.com` })),
    )
    try {
      await fn(enviados)
    } finally {
      restaurar()
    }
  }

  test('la recepción avisa por correo al contador del documento, sin observaciones', async () => {
    await conCorreo(async (enviados) => {
      const base = await carpetaTemporal()
      const res = await rutaDocumentos(baseSimulada(), recepcion(), 9, base)
      assert.equal(res.status, 200, JSON.stringify(res.body))
      await esperarEnvios(enviados, 1)
      assert.equal(enviados.length, 1)
      assert.equal(enviados[0].to, 'zz_test_13@ejemplo.com')
      assert.equal(enviados[0].subject, 'Documentación recibida: ACME SA')
      assert.match(enviados[0].text, /Folio: DCA-\d{4}-\d{4}/)
      assert.match(enviados[0].text, /Fecha límite: 20-10-2026 14:30/)
      assert.equal(enviados[0].text.includes('SECRETA'), false)
      assert.equal(enviados[0].html.includes('SECRETA'), false)
    })
  })

  test('la entrega avisa al contador que recibió, con quién entregó y sin la observación', async () => {
    await conCorreo(async (enviados) => {
      const base = await carpetaTemporal()
      const res = await rutaEntregarDocumento(baseSimulada(), 5, entrega(), 9, base)
      assert.equal(res.status, 200, JSON.stringify(res.body))
      await esperarEnvios(enviados, 1)
      assert.equal(enviados.length, 1)
      assert.equal(enviados[0].to, 'zz_test_13@ejemplo.com')
      assert.equal(enviados[0].subject, 'Documentación entregada: ACME SA')
      assert.match(enviados[0].text, /Entregó: Rosa Pérez/)
      assert.equal(enviados[0].text.includes('NOTA DE ENTREGA'), false)
    })
  })

  test('⚠️ si la recepción o la entrega fallan, no se envía ningún correo', async () => {
    await conCorreo(async (enviados) => {
      const base = await carpetaTemporal()
      const r1 = await rutaDocumentos(baseSimulada({ falla: 'INSERT INTO documento_historial' }), recepcion(), 9, base)
      assert.equal(r1.status, 503)
      const r2 = await rutaEntregarDocumento(baseSimulada({ estado: 'EN_PROCESO' }), 5, entrega(), 9, base)
      assert.equal(r2.status, 400)
      const r3 = await rutaEntregarDocumento(baseSimulada({ falla: 'UPDATE documentos' }), 5, entrega(), 9, base)
      assert.equal(r3.status, 503)
      await esperar(80)
      assert.equal(enviados.length, 0)
    })
  })

  test('no se avisa a quien hizo la operación si es el mismo contador', async () => {
    await conCorreo(async (enviados) => {
      const base = await carpetaTemporal()
      const r1 = await rutaDocumentos(baseSimulada(), recepcion(), 13, base)
      const r2 = await rutaEntregarDocumento(baseSimulada(), 5, entrega(), 13, base)
      assert.equal(r1.status, 200)
      assert.equal(r2.status, 200)
      await esperar(80)
      assert.equal(enviados.length, 0)
    })
  })

  test('si el envío falla, la operación responde igual con su 200', async () => {
    const restaurar = configurarCorreoPrueba(
      { sendMail: async () => { throw new Error('SMTP caído') } },
      async (ids) => ids.map((id) => ({ id, nombre: 'Ana', correo: `zz_test_${id}@ejemplo.com` })),
    )
    try {
      const base = await carpetaTemporal()
      const res = await rutaDocumentos(baseSimulada(), recepcion(), 9, base)
      assert.equal(res.status, 200)
      await esperar(80)
    } finally {
      restaurar()
    }
  })
})

// Rebanada 72: correo al cliente con acuse PDF adjunto al subir el acuse de recepción o entrega al cliente.
describe('correo al cliente con acuse PDF adjunto (rebanada 72)', () => {
  const { configurarCorreoPrueba } = createRequire(import.meta.url)('../../../utils/correo.js')
  const { configurarSalida } = createRequire(import.meta.url)('../../../utils/bitacoraSeguridad.js')

  const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
  const esperarEnvios = async (enviados, cuantos) => {
    for (let i = 0; i < 100 && enviados.length < cuantos; i++) await esperar(10)
  }

  const baseSimuladaArchivo = ({
    email = 'cliente@ejemplo.com',
    notificarCorreo = 1,
    yaSubidoAntes = false,
  } = {}) => ({
    query: async (sql) => {
      if (sql.includes('SELECT d.folio, d.periodo, c.clave')) {
        return [[{ folio: 'DCA-2026-0005', periodo: '2026-10', clave: '0042', razonSocial: 'ACME SA' }]]
      }
      if (sql.includes('FROM documento_archivos') && sql.includes('ruta_storage IS NOT NULL')) {
        return [yaSubidoAntes ? [{ 1: 1 }] : []]
      }
      if (sql.includes('UPDATE documento_archivos')) return [{ affectedRows: 0 }]
      if (sql.includes('INSERT INTO documento_archivos')) return [{ insertId: 88 }]
      if (sql.includes('FROM documentos d')) {
        return [[{
          folio: 'DCA-2026-0005',
          asunto: 'Facturas de octubre',
          periodo: '2026-10',
          fechaRecepcion: '2026-10-01 09:00:00',
          notificarCorreo,
          clienteId: 5,
          fechaEntrega: '2026-10-22 16:30:00',
          recibe: 'Juan Pérez',
          cliente: 'ACME SA',
          email,
          empresa: 'Grupo DelGrow',
          tipoDocumento: 'Contabilidad',
        }]]
      }
      return [[]]
    },
  })

  test('subir acuse de recepción envía correo al cliente con el PDF adjunto y sin APP_URL', async () => {
    const prevUrl = process.env.APP_URL
    process.env.APP_URL = 'http://localhost:9012'
    const enviados = []
    const restaurar = configurarCorreoPrueba({ sendMail: async (op) => enviados.push(op) })
    try {
      const base = await carpetaTemporal()
      const pdf = Buffer.from('%PDF-1.4 acuse recepcion')
      const res = await rutaSubirArchivo(baseSimuladaArchivo(), base, 5, 'acuse-DCA-2026-0005.pdf', 'application/pdf', pdf, 9)
      assert.equal(res.status, 200)
      await esperarEnvios(enviados, 1)
      assert.equal(enviados.length, 1)
      assert.equal(enviados[0].to, 'cliente@ejemplo.com')
      assert.equal(enviados[0].subject, 'Recibimos tu documentación')
      assert.match(enviados[0].text, /Tipo de documento: Contabilidad/)
      assert.match(enviados[0].text, /Empresa: Grupo DelGrow/)
      assert.equal(enviados[0].html.includes('http://localhost:9012'), false)
      const adj = enviados[0].attachments.find((a) => a.filename === 'acuse-DCA-2026-0005.pdf')
      assert.ok(adj, 'debe incluir el PDF del acuse adjunto')
      assert.equal(Buffer.isBuffer(adj.content), true)
    } finally {
      restaurar()
      if (prevUrl === undefined) delete process.env.APP_URL
      else process.env.APP_URL = prevUrl
    }
  })

  test('subir acuse de entrega al cliente envía correo con quién recogió y el PDF adjunto', async () => {
    const enviados = []
    const restaurar = configurarCorreoPrueba({ sendMail: async (op) => enviados.push(op) })
    try {
      const base = await carpetaTemporal()
      const pdf = Buffer.from('%PDF-1.4 acuse entrega')
      const res = await rutaSubirArchivo(baseSimuladaArchivo(), base, 5, 'acuse-entrega-DCA-2026-0005.pdf', 'application/pdf', pdf, 9)
      assert.equal(res.status, 200)
      await esperarEnvios(enviados, 1)
      assert.equal(enviados.length, 1)
      assert.equal(enviados[0].to, 'cliente@ejemplo.com')
      assert.equal(enviados[0].subject, 'Recogiste tu trabajo')
      assert.match(enviados[0].text, /Recogió: Juan Pérez/)
      assert.match(enviados[0].text, /Fecha de entrega: 22-10-2026 16:30/)
      assert.ok(enviados[0].attachments.some((a) => a.filename === 'acuse-entrega-DCA-2026-0005.pdf'))
    } finally {
      restaurar()
    }
  })

  test('no envía con interruptor apagado, con archivo normal ni si el acuse ya se había subido', async () => {
    const enviados = []
    const restaurar = configurarCorreoPrueba({ sendMail: async (op) => enviados.push(op) })
    try {
      const base = await carpetaTemporal()
      const pdf = Buffer.from('%PDF-1.4')
      await rutaSubirArchivo(baseSimuladaArchivo({ notificarCorreo: 0 }), base, 5, 'acuse-DCA-2026-0005.pdf', 'application/pdf', pdf, 9)
      await rutaSubirArchivo(baseSimuladaArchivo(), base, 5, 'factura.pdf', 'application/pdf', pdf, 9)
      await rutaSubirArchivo(baseSimuladaArchivo({ yaSubidoAntes: true }), base, 5, 'acuse-DCA-2026-0005.pdf', 'application/pdf', pdf, 9)
      await esperar(80)
      assert.equal(enviados.length, 0)
    } finally {
      restaurar()
    }
  })

  test('sin correo del cliente registra en bitácora y no envía', async () => {
    const enviados = []
    const eventos = []
    const restaurarCorreo = configurarCorreoPrueba({ sendMail: async (op) => enviados.push(op) })
    const restaurarBitacora = configurarSalida((linea) => eventos.push(JSON.parse(linea)))
    try {
      const base = await carpetaTemporal()
      const pdf = Buffer.from('%PDF-1.4')
      await rutaSubirArchivo(baseSimuladaArchivo({ email: '' }), base, 5, 'acuse-DCA-2026-0005.pdf', 'application/pdf', pdf, 9)
      await rutaSubirArchivo(baseSimuladaArchivo({ email: null }), base, 5, 'acuse-entrega-DCA-2026-0005.pdf', 'application/pdf', pdf, 9)
      await esperar(80)
      assert.equal(enviados.length, 0)
      assert.ok(eventos.some((e) => e.evento === 'documento.sin_correo_cliente' && e.momento === 'recepcion'))
      assert.ok(eventos.some((e) => e.evento === 'documento.sin_correo_cliente' && e.momento === 'entrega'))
    } finally {
      restaurarCorreo()
      restaurarBitacora()
    }
  })
})
