const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearClienteDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { query } = require('../src/config/db');
const { configurarSalida } = require('../src/utils/bitacoraSeguridad');
const { migrarFirmas, deshacerMigracion } = require('../src/utils/migrarFirmasAArchivos');

/**
 * Rebanada 64: migración única de las firmas Base64 de `documentos` a archivos PNG.
 * Usa carpetas temporales y solo los documentos de prueba (opción `ids`); nunca toca los reales.
 */

const SUFIJO = crypto.randomBytes(3).toString('hex');
const CABECERA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const firma = (marca) => {
  const bytes = Buffer.concat([CABECERA_PNG, Buffer.from(`${marca}-${SUFIJO}`)]);
  return { bytes, dataUrl: `data:image/png;base64,${bytes.toString('base64')}` };
};
const FIRMAS = {
  cliente: firma('cliente'),
  recep: firma('recepcion'),
  entrega: firma('entrega'),
  contador: firma('contador'),
};
const COLUMNAS_RUTA = ['firma_cliente_ruta', 'firma_recep_ruta', 'firma_contador_recep_ruta', 'firma_contador_ruta'];
const COLUMNAS_BASE64 = ['firma_cliente', 'firma_recep', 'firma_contador_recep', 'firma_contador'];

let usuarioId;
let clienteId;
let contador = 0;
const documentos = [];
const carpetas = [];

const carpetaTemporal = () => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-firmas-'));
  carpetas.push(carpeta);
  return carpeta;
};

/** Inserta un documento con las firmas indicadas (Base64) y devuelve su id y folio. */
async function crearDocumento({ cliente, recep, entrega, contadorFirma, periodo = '2091-11' } = {}) {
  contador += 1;
  const folio = `ZZ64-${SUFIJO}-${contador}`;
  const [empresa] = await query('SELECT id FROM empresas ORDER BY id LIMIT 1');
  const [tipo] = await query('SELECT id FROM tipos_documento ORDER BY id LIMIT 1');
  const [departamento] = await query('SELECT id FROM departamentos ORDER BY id LIMIT 1');
  const insertado = await query(
    `INSERT INTO documentos (folio, cliente_id, empresa_id, tipo_doc_id, departamento_id, usuario_recep_id,
       via_entrega, periodo, asunto, firma_cliente, firma_recep, firma_contador_recep, firma_contador, estado)
     VALUES (?, ?, ?, ?, ?, ?, 'PRESENCIAL', ?, 'zz_test_ firmas', ?, ?, ?, ?, 'EN_PROCESO')`,
    [
      folio,
      clienteId,
      empresa.id,
      tipo.id,
      departamento.id,
      usuarioId,
      periodo,
      cliente ?? null,
      recep ?? null,
      entrega ?? null,
      contadorFirma ?? null,
    ]
  );
  documentos.push(insertado.insertId);
  return { id: insertado.insertId, folio };
}

const completo = () => ({
  cliente: FIRMAS.cliente.dataUrl,
  recep: FIRMAS.recep.dataUrl,
  entrega: FIRMAS.entrega.dataUrl,
  contadorFirma: FIRMAS.contador.dataUrl,
});

async function fila(id) {
  const [documento] = await query('SELECT * FROM documentos WHERE id = ?', [id]);
  return documento;
}

const archivosEn = (base) =>
  fs
    .readdirSync(base, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(base, path.join(e.parentPath ?? e.path, e.name)))
    .sort();

const carpetaDelDocumento = (folio, periodo = '2091-11') =>
  path.join('sin-clave', periodo.slice(0, 4), '11 NOVIEMBRE', folio);

describe('rebanada 64: migrar firmas de documentos a archivos', () => {
  let restaurarSalida;
  const eventos = [];

  before(async () => {
    await prepararBaseDeDatos();
    usuarioId = (await crearUsuarioDePrueba('contador')).id;
    clienteId = (await crearClienteDePrueba()).id;
    restaurarSalida = configurarSalida((linea) => eventos.push(JSON.parse(linea)));
  });

  after(async () => {
    restaurarSalida();
    if (documentos.length > 0) {
      const marcas = documentos.map(() => '?').join(', ');
      await query(`DELETE FROM documento_historial WHERE documento_id IN (${marcas})`, documentos);
      await query(`DELETE FROM documentos WHERE id IN (${marcas})`, documentos);
    }
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
    for (const carpeta of carpetas) fs.rmSync(carpeta, { recursive: true, force: true });
  });

  test('el esquema trae las cuatro columnas de ruta (VARCHAR 255, nulas) y conserva las LONGTEXT', async () => {
    const columnas = await query(
      `SELECT COLUMN_NAME AS nombre, DATA_TYPE AS tipo, CHARACTER_MAXIMUM_LENGTH AS largo, IS_NULLABLE AS nulo
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'documentos'`
    );
    for (const nombre of COLUMNAS_RUTA) {
      const columna = columnas.find((c) => c.nombre === nombre);
      assert.ok(columna, `falta ${nombre}`);
      assert.strictEqual(columna.tipo, 'varchar');
      assert.strictEqual(Number(columna.largo), 255);
      assert.strictEqual(columna.nulo, 'YES');
    }
    for (const nombre of COLUMNAS_BASE64) {
      assert.strictEqual(columnas.find((c) => c.nombre === nombre)?.tipo, 'longtext', nombre);
    }
  });

  test('por omisión solo muestra la vista previa: no escribe archivos ni cambia la base', async () => {
    const base = carpetaTemporal();
    const doc = await crearDocumento(completo());

    const resultado = await migrarFirmas({ carpetaBase: base, ids: [doc.id], consola: { log() {} } });

    assert.strictEqual(resultado.modo, 'vista previa');
    assert.strictEqual(resultado.documentos.length, 1);
    assert.strictEqual(resultado.documentos[0].id, doc.id);
    assert.strictEqual(resultado.documentos[0].firmas.length, 4);
    assert.deepStrictEqual(archivosEn(base), []);
    const despues = await fila(doc.id);
    for (const columna of COLUMNAS_RUTA) assert.strictEqual(despues[columna], null);
  });

  test('--aplicar escribe los cuatro PNG, los verifica y solo entonces pone la ruta; el Base64 queda intacto', async () => {
    const base = carpetaTemporal();
    const doc = await crearDocumento(completo());

    const resultado = await migrarFirmas({ aplicar: true, carpetaBase: base, ids: [doc.id], consola: { log() {} } });

    assert.strictEqual(resultado.migradas, 4);
    assert.deepStrictEqual(resultado.errores, []);
    const carpeta = carpetaDelDocumento(doc.folio);
    const despues = await fila(doc.id);
    const esperadas = {
      firma_cliente_ruta: ['firma-cliente.png', FIRMAS.cliente],
      firma_recep_ruta: ['firma-recepcion.png', FIRMAS.recep],
      firma_contador_recep_ruta: ['firma-entrega.png', FIRMAS.entrega],
      firma_contador_ruta: ['firma-contador.png', FIRMAS.contador],
    };
    for (const [columna, [archivo, firmaEsperada]] of Object.entries(esperadas)) {
      assert.strictEqual(despues[columna], path.join(carpeta, archivo), columna);
      assert.deepStrictEqual(fs.readFileSync(path.join(base, despues[columna])), firmaEsperada.bytes, columna);
    }
    assert.strictEqual(despues.firma_cliente, FIRMAS.cliente.dataUrl, 'el Base64 NO se vacía');
    assert.strictEqual(despues.firma_recep, FIRMAS.recep.dataUrl);
    assert.strictEqual(despues.firma_contador_recep, FIRMAS.entrega.dataUrl);
    assert.strictEqual(despues.firma_contador, FIRMAS.contador.dataUrl);
  });

  test('queda en la bitácora de seguridad, sin Base64 ni rutas absolutas', async () => {
    const base = carpetaTemporal();
    const doc = await crearDocumento(completo());
    eventos.length = 0;

    await migrarFirmas({ aplicar: true, carpetaBase: base, ids: [doc.id], consola: { log() {} } });

    assert.ok(eventos.some((e) => e.evento === 'migrar_firmas_documento' && e.documentoId === doc.id));
    assert.ok(eventos.some((e) => e.evento === 'migrar_firmas_resumen'));
    const texto = JSON.stringify(eventos);
    assert.ok(!texto.includes('data:image'));
    assert.ok(!texto.includes(base));
  });

  test('es repetible: no vuelve a tocar lo ya migrado ni duplica archivos', async () => {
    const base = carpetaTemporal();
    const doc = await crearDocumento(completo());
    await migrarFirmas({ aplicar: true, carpetaBase: base, ids: [doc.id], consola: { log() {} } });
    const antes = archivosEn(base);
    const rutasAntes = await fila(doc.id);

    const segunda = await migrarFirmas({ aplicar: true, carpetaBase: base, ids: [doc.id], consola: { log() {} } });

    assert.strictEqual(segunda.migradas, 0);
    assert.deepStrictEqual(segunda.documentos, []);
    assert.deepStrictEqual(archivosEn(base), antes);
    const rutasDespues = await fila(doc.id);
    for (const columna of COLUMNAS_RUTA) assert.strictEqual(rutasDespues[columna], rutasAntes[columna]);
  });

  test('solo migra las firmas que tienen Base64 y no toca los documentos nuevos (sin Base64)', async () => {
    const base = carpetaTemporal();
    const parcial = await crearDocumento({ cliente: FIRMAS.cliente.dataUrl, recep: FIRMAS.recep.dataUrl });
    const nuevo = await crearDocumento({});
    await query('UPDATE documentos SET firma_cliente_ruta = ? WHERE id = ?', ['ya/escrita/firma-cliente.png', nuevo.id]);

    const resultado = await migrarFirmas({ aplicar: true, carpetaBase: base, ids: [parcial.id, nuevo.id], consola: { log() {} } });

    assert.strictEqual(resultado.migradas, 2);
    const despuesParcial = await fila(parcial.id);
    assert.ok(despuesParcial.firma_cliente_ruta);
    assert.ok(despuesParcial.firma_recep_ruta);
    assert.strictEqual(despuesParcial.firma_contador_recep_ruta, null);
    assert.strictEqual(despuesParcial.firma_contador_ruta, null);
    const despuesNuevo = await fila(nuevo.id);
    assert.strictEqual(despuesNuevo.firma_cliente_ruta, 'ya/escrita/firma-cliente.png');
    assert.strictEqual(despuesNuevo.firma_recep_ruta, null);
  });

  test('⚠️ un Base64 que no es PNG se omite y se reporta: el documento nunca se queda sin su firma', async () => {
    const base = carpetaTemporal();
    const doc = await crearDocumento({
      cliente: FIRMAS.cliente.dataUrl,
      recep: 'data:image/png;base64,bm8gZXMgcG5n',
    });

    const resultado = await migrarFirmas({ aplicar: true, carpetaBase: base, ids: [doc.id], consola: { log() {} } });

    assert.strictEqual(resultado.migradas, 1);
    assert.strictEqual(resultado.omitidas.length, 1);
    assert.strictEqual(resultado.omitidas[0].documentoId, doc.id);
    const despues = await fila(doc.id);
    assert.ok(despues.firma_cliente_ruta);
    assert.strictEqual(despues.firma_recep_ruta, null);
    assert.strictEqual(despues.firma_recep, 'data:image/png;base64,bm8gZXMgcG5n', 'el Base64 sigue ahí');
  });

  test('⚠️ si no se puede escribir el archivo, no se pone la ruta y el Base64 queda intacto', async () => {
    const base = carpetaTemporal();
    const bloqueada = path.join(base, 'es-un-archivo');
    fs.writeFileSync(bloqueada, 'x');
    const doc = await crearDocumento(completo());

    const resultado = await migrarFirmas({ aplicar: true, carpetaBase: bloqueada, ids: [doc.id], consola: { log() {} } });

    assert.strictEqual(resultado.migradas, 0);
    assert.strictEqual(resultado.errores.length, 1);
    const despues = await fila(doc.id);
    for (const columna of COLUMNAS_RUTA) assert.strictEqual(despues[columna], null);
    assert.strictEqual(despues.firma_cliente, FIRMAS.cliente.dataUrl);
  });

  test('--deshacer quita las rutas y los PNG que creó, sin tocar el Base64 ni otros archivos', async () => {
    const base = carpetaTemporal();
    const doc = await crearDocumento(completo());
    const carpeta = carpetaDelDocumento(doc.folio);
    fs.mkdirSync(path.join(base, carpeta), { recursive: true });
    fs.writeFileSync(path.join(base, carpeta, 'acuse.pdf'), 'acuse');
    await migrarFirmas({ aplicar: true, carpetaBase: base, ids: [doc.id], consola: { log() {} } });

    const resultado = await deshacerMigracion({ carpetaBase: base, ids: [doc.id], consola: { log() {} } });

    assert.strictEqual(resultado.revertidas, 4);
    assert.deepStrictEqual(archivosEn(base), [path.join(carpeta, 'acuse.pdf')]);
    const despues = await fila(doc.id);
    for (const columna of COLUMNAS_RUTA) assert.strictEqual(despues[columna], null);
    assert.strictEqual(despues.firma_cliente, FIRMAS.cliente.dataUrl);
    assert.strictEqual(despues.firma_contador, FIRMAS.contador.dataUrl);
  });

  test('--deshacer no borra un archivo que ya no coincide con el Base64 y no toca documentos nuevos', async () => {
    const base = carpetaTemporal();
    const migrado = await crearDocumento({ cliente: FIRMAS.cliente.dataUrl });
    const nuevo = await crearDocumento({});
    await migrarFirmas({ aplicar: true, carpetaBase: base, ids: [migrado.id], consola: { log() {} } });
    const rutaMigrada = (await fila(migrado.id)).firma_cliente_ruta;
    fs.writeFileSync(path.join(base, rutaMigrada), 'alguien lo reemplazó');
    await query('UPDATE documentos SET firma_recep_ruta = ? WHERE id = ?', ['nuevo/firma-recepcion.png', nuevo.id]);

    const resultado = await deshacerMigracion({ carpetaBase: base, ids: [migrado.id, nuevo.id], consola: { log() {} } });

    assert.strictEqual(resultado.conservados.length, 1);
    assert.strictEqual(fs.readFileSync(path.join(base, rutaMigrada), 'utf8'), 'alguien lo reemplazó');
    assert.strictEqual((await fila(migrado.id)).firma_cliente_ruta, null);
    assert.strictEqual((await fila(nuevo.id)).firma_recep_ruta, 'nuevo/firma-recepcion.png');
  });
});
