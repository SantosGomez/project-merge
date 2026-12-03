// Rebanada 67a: entrega del trabajo terminado al cliente (estado ENTREGADO_CLIENTE).
// El POST se prueba con una base simulada (reglas, firmas y limpieza) y con MariaDB
// real (columnas e historial); el GET, con MariaDB real. Datos `zz_test_`, firmas en carpetas temporales.
import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  rutaEntregarAlCliente,
  rutaListaPorEntregarCliente,
  rutaCambiarEstado,
  rutaListaEntregados,
  rutaListaDocumentos,
} from './documentos.mjs'

const CABECERA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const firmaPng = (marca) => {
  const bytes = Buffer.concat([CABECERA, Buffer.from(marca)])
  return { bytes, dataUrl: `data:image/png;base64,${bytes.toString('base64')}` }
}
const CLIENTE = firmaPng('cliente-entrega')
const RECEPCION = firmaPng('recepcion-entrega')

const carpetaTemporal = () => fs.mkdtemp(path.join(os.tmpdir(), 'dca-entrega-cliente-'))
const archivosEn = async (base) => {
  const entradas = await fs.readdir(base, { recursive: true, withFileTypes: true })
  return entradas
    .filter((e) => e.isFile())
    .map((e) => path.relative(base, path.join(e.parentPath ?? e.path, e.name)))
    .sort()
}

const datos = (cambios = {}) => ({
  recibe: 'Laura Pérez',
  firmaCliente: CLIENTE.dataUrl,
  firmaRecepcion: RECEPCION.dataUrl,
  ...cambios,
})

describe('rutaEntregarAlCliente con base simulada', () => {
  const baseSimulada = ({ estado = 'COMPLETADO', existe = true, fallaEn } = {}) => {
    const e = { consultas: [], actualizaciones: [], historial: [], deshecha: false, confirmada: false, conexiones: 0, forUpdate: false }
    e.pool = {
      getConnection: async () => {
        e.conexiones++
        return {
          beginTransaction: async () => {},
          commit: async () => {
            e.confirmada = true
          },
          rollback: async () => {
            e.deshecha = true
          },
          release: () => {},
          query: async (sql, params = []) => {
            e.consultas.push({ sql, params })
            if (fallaEn && sql.includes(fallaEn)) {
              throw Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })
            }
            if (sql.includes('FOR UPDATE')) {
              e.forUpdate = true
              if (!existe) return [[]]
              return [[{
                estado,
                folio: 'DCA-2026-0005',
                periodo: '2026-10',
                asunto: 'Declaración mensual',
                fechaRecepcion: new Date(2026, 9, 8, 10, 15, 0),
                clave: '0042',
                razonSocial: 'ACME TRANSLOGISTICS SA DE CV',
                contador: 'C.P. Ana Martínez',
              }]]
            }
            if (/UPDATE documentos/.test(sql)) {
              e.actualizaciones.push({ sql, params })
              return [{ affectedRows: 1 }]
            }
            if (sql.includes('INSERT INTO documento_historial')) {
              e.historial.push({ sql, params })
              return [{ insertId: 1 }]
            }
            if (sql.includes('entrega_cliente_fecha AS fechaEntrega')) {
              return [[{ fechaEntrega: new Date(2026, 10, 20, 16, 5, 9), entregadoPor: 'Rosa Recepción' }]]
            }
            throw new Error(`consulta no prevista: ${sql}`)
          },
        }
      },
    }
    return e
  }
  const CARPETA = path.join('0042 ACME TRANSLOGISTICS SA DE CV', '10 OCTUBRE')

  test('entrega feliz: guarda las dos firmas, actualiza las 5 columnas y deja el historial', async () => {
    const base = await carpetaTemporal()
    const bd = baseSimulada()

    const res = await rutaEntregarAlCliente(bd.pool, 5, datos({ recibe: '  Laura Pérez  ' }), 9, base)

    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.deepEqual(await fs.readFile(path.join(base, CARPETA, 'DCA-2026-0005 firma-cliente-entrega.png')), CLIENTE.bytes)
    assert.deepEqual(await fs.readFile(path.join(base, CARPETA, 'DCA-2026-0005 firma-recepcion-entrega.png')), RECEPCION.bytes)
    const { sql, params } = bd.actualizaciones[0]
    assert.match(sql, /estado = 'ENTREGADO_CLIENTE'/)
    assert.match(sql, /entrega_cliente_fecha = NOW\(\)/)
    assert.match(sql, /entrega_cliente_usuario_id = \?/)
    assert.match(sql, /entrega_cliente_recibe = \?/)
    assert.match(sql, /firma_cliente_entrega_ruta = \?/)
    assert.match(sql, /firma_recep_entrega_ruta = \?/)
    assert.deepEqual(params, [
      9,
      'Laura Pérez',
      path.join(CARPETA, 'DCA-2026-0005 firma-cliente-entrega.png'),
      path.join(CARPETA, 'DCA-2026-0005 firma-recepcion-entrega.png'),
      5,
    ])
    assert.deepEqual(bd.historial[0].params, [5, 9, 'COMPLETADO', 'ENTREGADO_CLIENTE', 'Recoge: Laura Pérez'])
    assert.equal(bd.forUpdate, true)
    assert.equal(bd.confirmada, true)
    assert.deepEqual(res.body, {
      id: 5,
      folio: 'DCA-2026-0005',
      cliente: 'ACME TRANSLOGISTICS SA DE CV',
      clave: '0042',
      asunto: 'Declaración mensual',
      periodo: '2026-10',
      contador: 'C.P. Ana Martínez',
      fechaRecepcion: '2026-10-08 10:15:00',
      fechaEntrega: '2026-11-20 16:05:09',
      recibe: 'Laura Pérez',
      entregadoPor: 'Rosa Recepción',
    })
  })

  test('⚠️ sin nombre de quien recoge (vacío, solo espacios, 1 o 151 caracteres) es 400 sin pedir conexión', async () => {
    const base = await carpetaTemporal()
    for (const recibe of [undefined, '', '   ', 'A', 'x'.repeat(151), 42]) {
      const bd = baseSimulada()
      const res = await rutaEntregarAlCliente(bd.pool, 5, datos({ recibe }), 9, base)
      assert.equal(res.status, 400, String(recibe))
      assert.equal(res.body.error, 'VALIDACION')
      assert.equal(res.body.mensaje, 'Escribe el nombre de quien recoge el trabajo.')
      assert.equal(bd.conexiones, 0)
    }
    const ok = await rutaEntregarAlCliente(baseSimulada().pool, 5, datos({ recibe: 'x'.repeat(150) }), 9, base)
    assert.equal(ok.status, 200)
  })

  test('⚠️ falta una firma o no es PNG: 400 sin pedir conexión ni escribir', async () => {
    const base = await carpetaTemporal()
    const mala = `data:image/png;base64,${Buffer.from('x').toString('base64')}`
    for (const cambios of [{ firmaCliente: undefined }, { firmaRecepcion: undefined }, { firmaCliente: mala }, { firmaRecepcion: '' }]) {
      const bd = baseSimulada()
      const res = await rutaEntregarAlCliente(bd.pool, 5, datos(cambios), 9, base)
      assert.equal(res.status, 400)
      assert.equal(res.body.mensaje, 'Las dos firmas son obligatorias para confirmar la entrega al cliente.')
      assert.equal(bd.conexiones, 0)
    }
    assert.deepEqual(await archivosEn(base), [])
  })

  test('el documento no existe: 404 y nada escrito', async () => {
    const base = await carpetaTemporal()
    const bd = baseSimulada({ existe: false })
    const res = await rutaEntregarAlCliente(bd.pool, 5, datos(), 9, base)
    assert.equal(res.status, 404)
    assert.equal(res.body.error, 'NO_ENCONTRADO')
    assert.equal(bd.deshecha, true)
    assert.deepEqual(await archivosEn(base), [])
  })

  test('⚠️ solo se entrega lo «Completado»: ya entregado y otros estados dan 400 con su motivo', async () => {
    const base = await carpetaTemporal()
    const ya = await rutaEntregarAlCliente(baseSimulada({ estado: 'ENTREGADO_CLIENTE' }).pool, 5, datos(), 9, base)
    assert.equal(ya.status, 400)
    assert.equal(ya.body.mensaje, 'Este trabajo ya se entregó al cliente.')
    for (const estado of ['RECEPCIONADO', 'EN_PROCESO', 'PENDIENTE_CLIENTE', 'CANCELADO']) {
      const bd = baseSimulada({ estado })
      const res = await rutaEntregarAlCliente(bd.pool, 5, datos(), 9, base)
      assert.equal(res.status, 400, estado)
      assert.equal(res.body.mensaje, 'Solo se entrega al cliente un trabajo que el contador marcó como «Completado».')
      assert.equal(bd.actualizaciones.length, 0)
      assert.equal(bd.deshecha, true)
    }
    assert.deepEqual(await archivosEn(base), [])
  })

  test('⚠️ si la base falla después de escribir las firmas, se deshace y no queda ningún archivo', async () => {
    const base = await carpetaTemporal()
    const bd = baseSimulada({ fallaEn: 'INSERT INTO documento_historial' })
    const res = await rutaEntregarAlCliente(bd.pool, 5, datos(), 9, base)
    assert.equal(res.status, 503)
    assert.equal(bd.deshecha, true)
    assert.equal(bd.confirmada, false)
    assert.deepEqual(await archivosEn(base), [])
  })

  test('⚠️ no se actualiza la fila si no se pueden escribir las firmas', async () => {
    const base = await carpetaTemporal()
    const bloqueada = path.join(base, 'es-un-archivo')
    await fs.writeFile(bloqueada, 'x')
    const bd = baseSimulada()
    const res = await rutaEntregarAlCliente(bd.pool, 5, datos(), 9, bloqueada)
    assert.equal(res.status, 500)
    assert.equal(res.body.error, 'INTERNO')
    assert.deepEqual(bd.actualizaciones, [])
    assert.equal(bd.confirmada, false)
  })

  test('⚠️ la respuesta no trae Base64 ni rutas de firmas', async () => {
    const base = await carpetaTemporal()
    const res = await rutaEntregarAlCliente(baseSimulada().pool, 5, datos(), 9, base)
    const texto = JSON.stringify(res.body)
    assert.equal(texto.includes('data:image'), false)
    assert.equal(texto.includes(base), false)
    assert.equal(texto.includes('firma-'), false)
  })
})

// Rebanada 70: las listas de Direccionamiento (entregados) y del Dashboard devuelven la entrega al cliente.
// El pool lo cierra el `after` del bloque siguiente (comparten la conexión de la app).
describe('listas con los datos de la entrega al cliente (MariaDB)', () => {
  const require = createRequire(import.meta.url)
  const { seedDatabase } = require('../../../utils/seed.js')
  const { pool: poolApp } = require('../../../config/db.js')
  const MARCA = `ZZT${Date.now().toString(36)}L-`

  let pool = null
  let motivo = null
  let clienteId = null
  let usuarioId = null
  const ids = {}

  before(async () => {
    try {
      await seedDatabase({ cuentasDemo: false })
      pool = poolApp
      const [u] = await pool.query(
        "INSERT INTO usuarios (nombre, correo, password_hash, rol, creado_en, actualizado_en) VALUES (?, ?, 'x', 'recepcionista', NOW(), NOW())",
        ['zz_test_entrega_lista', `zz_test_${MARCA}lista@ejemplo.com`],
      )
      usuarioId = u.insertId
      const [c] = await pool.query(
        "INSERT INTO clientes (usuario_id, nombre, clave, rfc, activo, creado_en) VALUES (NULL, ?, 'ZZ98', 'XAXX010101000', 1, NOW())",
        [`${MARCA}Cliente`],
      )
      clienteId = c.insertId
      const [[empresa]] = await pool.query('SELECT MIN(id) AS id FROM empresas')
      const [[tipo]] = await pool.query('SELECT MIN(id) AS id FROM tipos_documento')
      const [[departamento]] = await pool.query('SELECT MIN(id) AS id FROM departamentos')
      const documento = async (clave, estado, extra = {}) => {
        const [r] = await pool.query(
          `INSERT INTO documentos (folio, cliente_id, empresa_id, tipo_doc_id, departamento_id,
                                   usuario_recep_id, contador_id, via_entrega, fecha_recepcion, periodo, asunto, estado, prioridad,
                                   observaciones, entrega_cliente_fecha, entrega_cliente_recibe, entrega_cliente_usuario_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'PRESENCIAL', '2036-11-02 09:00:00', '2036-11', 'Prueba', ?, 'MEDIA', ?, ?, ?, ?)`,
          [
            MARCA + clave, clienteId, empresa.id, tipo.id, departamento.id, usuarioId, usuarioId, estado,
            extra.observaciones ?? null, extra.fecha ?? null, extra.recibe ?? null, extra.por ?? null,
          ],
        )
        ids[clave] = r.insertId
        await pool.query(
          `INSERT INTO documento_historial (documento_id, usuario_id, estado_anterior, estado_nuevo, created_at)
           VALUES (?, ?, 'RECEPCIONADO', 'EN_PROCESO', '2036-11-03 10:00:00')`,
          [r.insertId, usuarioId],
        )
      }
      await documento('CON', 'ENTREGADO_CLIENTE', {
        observaciones: 'Observación de recepción',
        fecha: '2036-11-20 16:05:09',
        recibe: 'Laura Pérez',
        por: usuarioId,
      })
      await documento('SIN', 'EN_PROCESO')
    } catch (error) {
      motivo = `no hay base de pruebas de la unión — ${error.message}`
    }
  })

  after(async () => {
    if (pool) {
      await pool.query('DELETE FROM documentos WHERE folio LIKE ?', [`${MARCA}%`])
      if (clienteId) await pool.query('DELETE FROM clientes WHERE id = ?', [clienteId])
      if (usuarioId) await pool.query('DELETE FROM usuarios WHERE id = ?', [usuarioId])
    }
  })

  const buscar = (lista, clave) => lista.find((d) => d.folio === MARCA + clave)

  test('entregados: trae fecha local, quién recogió y quién entregó; sin entrega al cliente van en null', async (t) => {
    if (motivo) return t.skip(motivo)
    const res = await rutaListaEntregados(pool, { mes: '2036-11' })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    const con = buscar(res.body.documentos, 'CON')
    assert.equal(con.fechaEntregaCliente, '2036-11-20T16:05:09')
    assert.equal(con.recibeCliente, 'Laura Pérez')
    assert.equal(con.entregadoClientePor, 'zz_test_entrega_lista')
    const sin = buscar(res.body.documentos, 'SIN')
    assert.equal(sin.fechaEntregaCliente, null)
    assert.equal(sin.recibeCliente, null)
    assert.equal(sin.entregadoClientePor, null)
  })

  test('dashboard: trae los tres campos de la entrega y las observaciones', async (t) => {
    if (motivo) return t.skip(motivo)
    const res = await rutaListaDocumentos(pool, { periodo: '2036-11' })
    assert.equal(res.status, 200, JSON.stringify(res.body))
    const con = buscar(res.body.documentos, 'CON')
    assert.equal(con.fechaEntregaCliente, '2036-11-20T16:05:09')
    assert.equal(con.recibeCliente, 'Laura Pérez')
    assert.equal(con.entregadoClientePor, 'zz_test_entrega_lista')
    assert.equal(con.observaciones, 'Observación de recepción')
    const sin = buscar(res.body.documentos, 'SIN')
    assert.equal(sin.fechaEntregaCliente, null)
    assert.equal(sin.recibeCliente, null)
    assert.equal(sin.entregadoClientePor, null)
    assert.equal(sin.observaciones, null)
  })
})

describe('rutas de entrega al cliente contra MariaDB', () => {
  const require = createRequire(import.meta.url)
  const { seedDatabase } = require('../../../utils/seed.js')
  const { pool: poolApp } = require('../../../config/db.js')
  // created_at es TIMESTAMP (tope 2038): por eso 2036 y no 2090
  const MARCA = `ZZT${Date.now().toString(36)}-`

  let pool = null
  let motivo = null
  let clienteId = null
  let recepId = null
  let otraRecepId = null
  let contadorId = null
  const ids = {}
  let carpeta = null

  before(async () => {
    try {
      await seedDatabase({ cuentasDemo: false })
      pool = poolApp
      carpeta = await carpetaTemporal()
      const nuevoUsuario = async (nombre, rol) => {
        const [r] = await pool.query(
          "INSERT INTO usuarios (nombre, correo, password_hash, rol, creado_en, actualizado_en) VALUES (?, ?, 'x', ?, NOW(), NOW())",
          [`zz_test_${nombre}`, `zz_test_${MARCA}${nombre}@ejemplo.com`, rol],
        )
        return r.insertId
      }
      recepId = await nuevoUsuario('recepcion', 'recepcionista')
      otraRecepId = await nuevoUsuario('otra_recepcion', 'recepcionista')
      contadorId = await nuevoUsuario('contador', 'contador')
      const [cliente] = await pool.query(
        "INSERT INTO clientes (usuario_id, nombre, clave, rfc, activo, creado_en) VALUES (NULL, ?, 'ZZ99', 'XAXX010101000', 1, NOW())",
        [`${MARCA}Cliente`],
      )
      clienteId = cliente.insertId
      const [[empresa]] = await pool.query('SELECT MIN(id) AS id FROM empresas')
      const [[tipo]] = await pool.query('SELECT MIN(id) AS id FROM tipos_documento')
      const [[departamento]] = await pool.query('SELECT MIN(id) AS id FROM departamentos')
      const documento = async (clave, estado, recepcion = recepId) => {
        const [r] = await pool.query(
          `INSERT INTO documentos (folio, cliente_id, empresa_id, tipo_doc_id, departamento_id,
                                   usuario_recep_id, contador_id, via_entrega, fecha_recepcion, periodo, asunto, estado, prioridad)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'PRESENCIAL', '2036-11-02 09:00:00', '2036-11', 'Prueba', ?, 'MEDIA')`,
          [MARCA + clave, clienteId, empresa.id, tipo.id, departamento.id, recepcion, contadorId, estado],
        )
        ids[clave] = r.insertId
        return r.insertId
      }
      const historial = (docId, anterior, nuevo, fecha) =>
        pool.query(
          `INSERT INTO documento_historial (documento_id, usuario_id, estado_anterior, estado_nuevo, created_at)
           VALUES (?, ?, ?, ?, ?)`,
          [docId, recepId, anterior, nuevo, fecha],
        )
      const nov = await documento('NOV', 'COMPLETADO')
      await historial(nov, 'EN_PROCESO', 'COMPLETADO', '2036-11-10 10:00:00')
      const dic = await documento('DIC', 'COMPLETADO')
      await historial(dic, 'EN_PROCESO', 'COMPLETADO', '2036-12-05 10:00:00')
      // Reabierto y vuelto a completar: cuenta la fecha más reciente
      const reabierto = await documento('REABIERTO', 'COMPLETADO')
      await historial(reabierto, 'EN_PROCESO', 'COMPLETADO', '2036-11-03 10:00:00')
      await historial(reabierto, 'COMPLETADO', 'EN_PROCESO', '2036-11-04 10:00:00')
      await historial(reabierto, 'EN_PROCESO', 'COMPLETADO', '2036-12-20 10:00:00')
      await documento('SIN-HISTORIAL', 'COMPLETADO')
      await documento('EN-PROCESO', 'EN_PROCESO')
      await documento('ENTREGADO', 'ENTREGADO_CLIENTE')
      await documento('AJENO', 'COMPLETADO', otraRecepId) // contador_id sigue siendo el mismo contador
      await documento('PARA-ENTREGAR', 'COMPLETADO')
      await documento('PARA-REABRIR', 'COMPLETADO')
    } catch (error) {
      motivo = `no hay base de pruebas de la unión — ${error.message}`
    }
  })

  after(async () => {
    if (pool) {
      await pool.query('DELETE FROM documentos WHERE folio LIKE ?', [`${MARCA}%`])
      if (clienteId) await pool.query('DELETE FROM clientes WHERE id = ?', [clienteId])
      for (const id of [recepId, otraRecepId, contadorId]) {
        if (id) await pool.query('DELETE FROM usuarios WHERE id = ?', [id])
      }
      await poolApp.end()
    }
    if (carpeta) await fs.rm(carpeta, { recursive: true, force: true })
  })

  const foliosDe = async (query = {}, soloPropiosDe = null) => {
    const res = await rutaListaPorEntregarCliente(pool, query, soloPropiosDe)
    assert.equal(res.status, 200, JSON.stringify(res.body))
    return res.body.documentos.filter((d) => d.folio.startsWith(MARCA)).map((d) => d.folio.replace(MARCA, ''))
  }

  test('GET: lista solo lo «Completado» (no entregado, no en proceso), por fecha de completado y luego por id', async (t) => {
    if (motivo) return t.skip(motivo)
    const folios = await foliosDe()
    assert.deepEqual(folios.sort(), ['AJENO', 'DIC', 'NOV', 'PARA-ENTREGAR', 'PARA-REABRIR', 'REABIERTO', 'SIN-HISTORIAL'])
  })

  test('GET: trae folio, cliente, clave, asunto, periodo, prioridad, contador y fechas locales', async (t) => {
    if (motivo) return t.skip(motivo)
    const res = await rutaListaPorEntregarCliente(pool, {})
    const nov = res.body.documentos.find((d) => d.folio === MARCA + 'NOV')
    assert.equal(nov.id, ids.NOV)
    assert.equal(nov.cliente, `${MARCA}Cliente`)
    assert.equal(nov.clave, 'ZZ99')
    assert.equal(nov.asunto, 'Prueba')
    assert.equal(nov.periodo, '2036-11')
    assert.equal(nov.prioridad, 'MEDIA')
    assert.equal(nov.contadorId, contadorId)
    assert.equal(nov.contador, 'zz_test_contador')
    assert.equal(nov.fechaRecepcion, '2036-11-02T09:00:00')
    assert.equal(nov.fechaCompletado, '2036-11-10T10:00:00')
    const sin = res.body.documentos.find((d) => d.folio === MARCA + 'SIN-HISTORIAL')
    assert.equal(sin.fechaCompletado, null)
    const reabierto = res.body.documentos.find((d) => d.folio === MARCA + 'REABIERTO')
    assert.equal(reabierto.fechaCompletado, '2036-12-20T10:00:00')
  })

  test('GET ?mes=AAAA-MM filtra por la fecha en que pasó a «Completado» (sin historial, la de recepción); un mes inválido se ignora', async (t) => {
    if (motivo) return t.skip(motivo)
    assert.deepEqual((await foliosDe({ mes: '2036-11' })).sort(), ['AJENO', 'NOV', 'PARA-ENTREGAR', 'PARA-REABRIR', 'SIN-HISTORIAL'])
    assert.deepEqual((await foliosDe({ mes: '2036-12' })).sort(), ['DIC', 'REABIERTO'])
    assert.deepEqual(await foliosDe({ mes: '2036-10' }), [])
    assert.equal((await foliosDe({ mes: '2036-13' })).length, 7)
    assert.equal((await foliosDe({ mes: 'basura' })).length, 7)
  })

  test('GET con alcance propio solo trae lo registrado por la cuenta', async (t) => {
    if (motivo) return t.skip(motivo)
    assert.deepEqual(await foliosDe({}, otraRecepId), ['AJENO'])
  })

  test('GET: una base caída da 503', async () => {
    const caido = { query: async () => { throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) } }
    const res = await rutaListaPorEntregarCliente(caido, {})
    assert.equal(res.status, 503)
  })

  test('POST real: pasa a ENTREGADO_CLIENTE con las columnas, el historial y una segunda entrega da 400', async (t) => {
    if (motivo) return t.skip(motivo)
    const res = await rutaEntregarAlCliente(pool, ids['PARA-ENTREGAR'], datos(), recepId, carpeta)
    assert.equal(res.status, 200, JSON.stringify(res.body))
    assert.equal(res.body.folio, MARCA + 'PARA-ENTREGAR')
    assert.equal(res.body.recibe, 'Laura Pérez')
    assert.equal(res.body.entregadoPor, 'zz_test_recepcion')
    assert.equal(res.body.contador, 'zz_test_contador')
    assert.match(res.body.fechaEntrega, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
    assert.equal(res.body.fechaRecepcion, '2036-11-02 09:00:00')

    const [[fila]] = await pool.query(
      `SELECT estado, entrega_cliente_fecha, entrega_cliente_usuario_id, entrega_cliente_recibe,
              firma_cliente_entrega_ruta, firma_recep_entrega_ruta FROM documentos WHERE id = ?`,
      [ids['PARA-ENTREGAR']],
    )
    assert.equal(fila.estado, 'ENTREGADO_CLIENTE')
    assert.ok(fila.entrega_cliente_fecha)
    assert.equal(fila.entrega_cliente_usuario_id, recepId)
    assert.equal(fila.entrega_cliente_recibe, 'Laura Pérez')
    assert.match(fila.firma_cliente_entrega_ruta, /firma-cliente-entrega\.png$/)
    assert.match(fila.firma_recep_entrega_ruta, /firma-recepcion-entrega\.png$/)
    assert.deepEqual(await fs.readFile(path.join(carpeta, fila.firma_cliente_entrega_ruta)), CLIENTE.bytes)
    const [historial] = await pool.query(
      'SELECT estado_anterior, estado_nuevo, comentarios, usuario_id FROM documento_historial WHERE documento_id = ?',
      [ids['PARA-ENTREGAR']],
    )
    assert.deepEqual(historial, [
      { estado_anterior: 'COMPLETADO', estado_nuevo: 'ENTREGADO_CLIENTE', comentarios: 'Recoge: Laura Pérez', usuario_id: recepId },
    ])

    const otra = await rutaEntregarAlCliente(pool, ids['PARA-ENTREGAR'], datos(), recepId, carpeta)
    assert.equal(otra.status, 400)
    assert.equal(otra.body.mensaje, 'Este trabajo ya se entregó al cliente.')
    assert.ok(!(await foliosDe()).includes('PARA-ENTREGAR'), 'ya no sale en la lista por entregar')
  })

  test('PATCH de estado con ENTREGADO_CLIENTE es 400 con el motivo, y un entregado no cambia', async (t) => {
    if (motivo) return t.skip(motivo)
    const admin = { id: recepId, rol: 'Administrador' }
    const hacia = await rutaCambiarEstado(pool, ids['PARA-REABRIR'], { estado: 'ENTREGADO_CLIENTE' }, admin.id, admin.rol)
    assert.equal(hacia.status, 400)
    assert.equal(
      hacia.body.mensaje,
      'Este trabajo se entrega al cliente desde Direccionamiento, con las firmas de recepción y del cliente.',
    )
    const desde = await rutaCambiarEstado(pool, ids['ENTREGADO'], { estado: 'EN_PROCESO' }, admin.id, admin.rol)
    assert.equal(desde.status, 400)
    assert.equal(desde.body.mensaje, 'Este trabajo ya se entregó al cliente: su estado ya no cambia.')
    const [[fila]] = await pool.query('SELECT estado FROM documentos WHERE id = ?', [ids['PARA-REABRIR']])
    assert.equal(fila.estado, 'COMPLETADO')
  })
})
