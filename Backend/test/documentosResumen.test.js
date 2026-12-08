const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const ClienteContadorModel = require('../src/models/ClienteContadorModel');

/**
 * GET /doc/resumen (rebanada 97) contra MariaDB: la consulta real, el contador por documento
 * y el permiso por rol. Solo crea y borra datos `zz_test_`.
 */

const FIRMA = 'data:image/png;base64,iVBORw0KGgo=';
const hoy = new Date();
const PERIODO = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;

let servidor;
let carpeta;
let administrador;
let contador;
let tokenAdministrador;
let tokenContador;
let clienteId;
let catalogos;
const documentosCreados = [];

const pedir = (token, ruta) => peticion(servidor.puerto, 'GET', ruta, undefined, token);

async function recepcionar(extra = {}) {
  const r = await peticion(
    servidor.puerto,
    'POST',
    '/doc/documentos',
    {
      clienteId,
      contadorId: contador.id,
      ...catalogos,
      asunto: 'zz_test_ resumen',
      prioridad: 'MEDIA',
      periodo: PERIODO,
      viaEntrega: 'PRESENCIAL',
      observaciones: null,
      fechaLimiteSla: null,
      firmaCliente: FIRMA,
      firmaRecep: FIRMA,
      adjuntos: [],
      ...extra,
    },
    tokenAdministrador,
  );
  assert.ok(r.body && r.body.id, `no se pudo registrar el documento (${r.statusCode})`);
  documentosCreados.push(r.body.id);
  return r.body.id;
}

before(async () => {
  carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-resumen-'));
  process.env.CARPETA_ADJUNTOS = carpeta;
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  administrador = await crearUsuarioDePrueba('administrador');
  contador = await crearUsuarioDePrueba('contador');
  await query(
    "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'documentos', 'contador') ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
    [contador.id],
  );
  tokenAdministrador = await iniciarSesion(servidor.puerto, administrador.correo, administrador.password);
  tokenContador = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
  const r = await query(
    'INSERT INTO clientes (usuario_id, clave, nombre, rfc, activo, creado_en) VALUES (?, NULL, ?, NULL, 1, NOW())',
    [contador.id, `zz_test_cliente_resumen_${Date.now()}`],
  );
  clienteId = r.insertId;
  await ClienteContadorModel.reemplazarContadores(clienteId, [contador.id]);
  const [empresa] = await query('SELECT id FROM empresas ORDER BY id LIMIT 1');
  const [tipo] = await query('SELECT id FROM tipos_documento ORDER BY id LIMIT 1');
  const [departamento] = await query('SELECT id FROM departamentos ORDER BY id LIMIT 1');
  catalogos = { empresaId: empresa.id, tipoDocId: tipo.id, departamentoId: departamento.id };
});

after(async () => {
  if (documentosCreados.length > 0) {
    const marcas = documentosCreados.map(() => '?').join(', ');
    await query(`DELETE FROM cliente_doc_requeridos WHERE documento_id IN (${marcas})`, documentosCreados);
    await query(`DELETE FROM documentos WHERE id IN (${marcas})`, documentosCreados);
  }
  if (clienteId) {
    await query('DELETE FROM cliente_doc_requeridos WHERE cliente_id = ?', [clienteId]);
    await query('DELETE FROM cliente_contador WHERE cliente_id = ?', [clienteId]);
    await query('DELETE FROM clientes WHERE id = ?', [clienteId]);
  }
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
  fs.rmSync(carpeta, { recursive: true, force: true });
});

describe('GET /doc/resumen', () => {
  test('el administrador ve la carga del contador: un documento vencido y otro vigente', async () => {
    await recepcionar({ fechaLimiteSla: '2020-01-02' });
    await recepcionar({ fechaLimiteSla: '2099-01-02' });
    const r = await pedir(tokenAdministrador, `/doc/resumen?periodo=${PERIODO}`);
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.periodo, PERIODO);
    const fila = r.body.cargaPorContador.find((c) => c.contadorId === contador.id);
    assert.deepStrictEqual(fila && { enTramite: fila.enTramite, vencidos: fila.vencidos }, { enTramite: 2, vencidos: 1 });
    assert.ok(r.body.cifras.recibidos >= 2 && r.body.cifras.vencidos >= 1);
    const vencido = r.body.requierenAtencion.find((d) => d.motivo === 'VENCIDO' && d.contador === fila.contador);
    assert.ok(vencido && vencido.folio && vencido.cliente);
  });

  test('un periodo mal escrito da 400 { error, mensaje }', async () => {
    const r = await pedir(tokenAdministrador, '/doc/resumen?periodo=hoy');
    assert.strictEqual(r.statusCode, 400);
    assert.strictEqual(r.body.error, 'PERIODO_INVALIDO');
  });

  test('un mes sin documentos devuelve ceros en las cifras de recibidos', async () => {
    const r = await pedir(tokenAdministrador, '/doc/resumen?periodo=1999-01');
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.cifras.recibidos, 0);
  });

  test('el contador no tiene la sección: 403 SIN_PERMISO', async () => {
    const r = await pedir(tokenContador, `/doc/resumen?periodo=${PERIODO}`);
    assert.strictEqual(r.statusCode, 403);
    assert.strictEqual(r.body.error, 'SIN_PERMISO');
  });
});
