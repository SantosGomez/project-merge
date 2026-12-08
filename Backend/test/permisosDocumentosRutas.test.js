const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const { hayAcceso } = require('../src/modulos/documentos/logica/errores.mjs');
const ClienteContadorModel = require('../src/models/ClienteContadorModel');

/**
 * Permisos por sección aplicados en /doc (rebanada 65c).
 * - Sin excepciones, nadie gana ni pierde acceso frente a la tabla vieja `PERMISOS` de errores.mjs (oráculo).
 * - Con excepciones: sin_acceso → 403, lectura → solo GET, y una sección subida a quien no la tiene
 *   muestra solo registros propios.
 * Requiere MariaDB. Solo crea y borra datos `zz_test_` (cuentas, un cliente, documentos y archivos temporales).
 */

const FIRMA = 'data:image/png;base64,iVBORw0KGgo=';
const NOMBRES_ROL = {
  administrador: 'Administrador',
  contador: 'Contador',
  recepcionista: 'Recepcionista',
  practicante: 'Practicante',
  sistemas: 'Sistemas',
};
const hoy = new Date();
const PERIODO_ACTUAL = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;

let servidor;
let carpeta;
const cuentas = {};
const tokens = {};
const clientesCreados = [];
const documentosCreados = [];
let catalogos;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

async function darModulo(usuarioId, rol) {
  await query(
    "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'documentos', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
    [usuarioId, rol],
  );
}

/** Deja una excepción de permisos para la cuenta. */
async function fijar(quien, seccion, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'documentos', ?, ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, seccion, nivel],
  );
}

async function restablecer(quien) {
  await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'documentos'", [cuentas[quien].id]);
}

/** Subida en crudo de un archivo a un documento. */
function subir(quien, documentoId, contenido) {
  return new Promise((resolve, reject) => {
    const solicitud = http.request(
      {
        host: '127.0.0.1',
        port: servidor.puerto,
        path: `/doc/documentos/${documentoId}/archivos?nombreOriginal=zz_test.txt&mimeType=text%2Fplain`,
        method: 'POST',
        agent: false,
        headers: {
          Authorization: `Bearer ${tokens[quien]}`,
          'Content-Type': 'text/plain',
          'Content-Length': contenido.length,
        },
      },
      (respuesta) => {
        const partes = [];
        respuesta.on('data', (p) => partes.push(p));
        respuesta.on('end', () => {
          const texto = Buffer.concat(partes).toString('utf8');
          resolve({ statusCode: respuesta.statusCode, body: texto ? JSON.parse(texto) : null });
        });
      },
    );
    solicitud.on('error', reject);
    solicitud.end(contenido);
  });
}

async function crearCliente(contadorId) {
  const r = await query(
    'INSERT INTO clientes (usuario_id, clave, nombre, rfc, activo, creado_en) VALUES (?, NULL, ?, NULL, 1, NOW())',
    [contadorId, `zz_test_cliente_${Date.now()}_${clientesCreados.length}`],
  );
  clientesCreados.push(r.insertId);
  await ClienteContadorModel.reemplazarContadores(r.insertId, [contadorId]);
  return r.insertId;
}

async function recepcionar(quien, clienteId, extra = {}) {
  const r = await pedir(quien, 'POST', '/doc/documentos', {
    clienteId,
    contadorId: cuentas.contador.id,
    ...catalogos,
    asunto: 'zz_test_ permisos',
    prioridad: 'MEDIA',
    periodo: PERIODO_ACTUAL,
    viaEntrega: 'PRESENCIAL',
    observaciones: null,
    fechaLimiteSla: null,
    firmaCliente: FIRMA,
    firmaRecep: FIRMA,
    adjuntos: [],
    ...extra,
  });
  assert.ok(r.body && r.body.id, `no se pudo registrar el documento (${r.statusCode})`);
  documentosCreados.push(r.body.id);
  return r.body;
}

before(async () => {
  carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-permisos-'));
  process.env.CARPETA_ADJUNTOS = carpeta;
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();

  const roles = {
    administrador: ['administrador', null],
    sistemas: ['usuarios_de_sistema', 'sistemas'],
    recepcionista: ['recepcionista', 'recepcionista'],
    contador: ['contador', 'contador'],
    practicante: ['auxiliar', 'practicante'],
  };
  for (const [quien, [rolGeneral, rolModulo]] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rolGeneral);
    if (rolModulo) await darModulo(cuentas[quien].id, rolModulo);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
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
  for (const id of clientesCreados) {
    await query('DELETE FROM cliente_doc_requeridos WHERE cliente_id = ?', [id]);
    await query('DELETE FROM cliente_contador WHERE cliente_id = ?', [id]);
    await query('DELETE FROM clientes WHERE id = ?', [id]);
  }
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
  fs.rmSync(carpeta, { recursive: true, force: true });
});

// Cada ruta de /doc con las acciones de la tabla vieja que la abrían (vacío: cualquiera del módulo).
// Los ids no existen: lo que importa es si responde 403 o no.
const RUTAS = [
  ['GET', '/doc/catalogos', null, []],
  ['POST', '/doc/documentos', {}, ['registrar_recepcion']],
  ['GET', '/doc/documentos', null, ['ver_directorio']],
  ['GET', '/doc/documentos/direccionamiento', null, ['registrar_recepcion']],
  ['GET', '/doc/documentos/entregados', null, ['registrar_recepcion']],
  ['GET', '/doc/documentos/por-entregar-cliente', null, ['registrar_recepcion']],
  ['POST', '/doc/documentos/999999999/estado', { estado: 'EN_PROCESO' }, ['cambiar_estado']],
  ['POST', '/doc/documentos/999999999/entrega', {}, ['registrar_recepcion']],
  ['POST', '/doc/documentos/999999999/entrega-cliente', {}, ['registrar_recepcion']],
  ['POST', '/doc/documentos/999999999/archivos', {}, ['registrar_recepcion']],
  ['GET', '/doc/documentos/999999999/archivos/1', null, ['ver_seguimiento']],
  ['GET', '/doc/clientes/frecuentes', null, ['registrar_recepcion']],
  ['GET', '/doc/clientes', null, ['ver_directorio']],
  ['GET', '/doc/clientes/999999999', null, ['ver_directorio']],
  ['GET', '/doc/clientes/999999999/requeridos', null, ['ver_directorio', 'ver_seguimiento']],
  ['POST', '/doc/clientes/999999999/requeridos', {}, ['registrar_recepcion', 'administrar_usuarios']],
  ['GET', '/doc/seguimiento', null, ['ver_seguimiento']],
  // Rebanada 97: solo el administrador (la tabla vieja no la tenía; equivale a ver_usuarios)
  ['GET', '/doc/resumen', null, ['ver_usuarios']],
];

const ACCIONES_DE_LA_TABLA = [
  'registrar_recepcion',
  'ver_directorio',
  'cambiar_estado',
  'ver_usuarios',
  'administrar_usuarios',
  'ver_seguimiento',
];

describe('sin excepciones guardadas nadie gana ni pierde acceso (oráculo: tabla vieja de errores.mjs)', () => {
  for (const [metodo, ruta, cuerpo, acciones] of RUTAS) {
    test(`${metodo} ${ruta}`, async () => {
      for (const [quien, nombreRol] of Object.entries(NOMBRES_ROL)) {
        // Sin acciones (catálogo): cualquiera con algún acceso al módulo; quien no puede ninguna acción (Sistemas, 74) recibe 403.
        const lista = acciones.length > 0 ? acciones : ACCIONES_DE_LA_TABLA;
        const esperado403 = !lista.some((a) => hayAcceso(nombreRol, a));
        const r = await pedir(quien, metodo, ruta, cuerpo ?? undefined);
        assert.strictEqual(r.statusCode === 403, esperado403, `${quien}: respondió ${r.statusCode}`);
        if (esperado403) assert.strictEqual(r.body.error, 'SIN_PERMISO');
      }
    });
  }
});

describe('rol sistemas en Documentos (rebanada 74)', () => {
  test('las rutas de las cinco secciones dan 403 SIN_PERMISO, sin depender del oráculo', async () => {
    for (const [metodo, ruta, cuerpo] of RUTAS) {
      const r = await pedir('sistemas', metodo, ruta, cuerpo ?? undefined);
      assert.strictEqual(r.statusCode, 403, `${metodo} ${ruta}`);
      assert.strictEqual(r.body.error, 'SIN_PERMISO', `${metodo} ${ruta}`);
    }
  });
});

// Rutas de cada sección, con su nivel: lectura (GET) o edición (escrituras).
const SECCIONES = {
  recepcion: {
    lectura: [['GET', '/doc/clientes/frecuentes']],
    edicion: [
      ['POST', '/doc/documentos', {}],
      ['POST', '/doc/documentos/999999999/archivos', {}],
      ['POST', '/doc/clientes/999999999/requeridos', {}],
    ],
  },
  direccionamiento: {
    lectura: [
      ['GET', '/doc/documentos/direccionamiento'],
      ['GET', '/doc/documentos/entregados'],
      ['GET', '/doc/documentos/por-entregar-cliente'],
    ],
    edicion: [
      ['POST', '/doc/documentos/999999999/entrega', {}],
      ['POST', '/doc/documentos/999999999/entrega-cliente', {}],
    ],
  },
  dashboard: {
    lectura: [['GET', '/doc/documentos']],
    edicion: [['POST', '/doc/documentos/999999999/estado', { estado: 'EN_PROCESO' }]],
  },
  clientes: {
    lectura: [
      ['GET', '/doc/clientes'],
      ['GET', '/doc/clientes/999999999'],
    ],
    edicion: [],
  },
  seguimiento: {
    lectura: [
      ['GET', '/doc/seguimiento'],
      ['GET', '/doc/documentos/999999999/archivos/1'],
    ],
    edicion: [],
  },
  resumen: {
    lectura: [['GET', '/doc/resumen']],
    edicion: [],
  },
};

const estado = async (quien, [metodo, ruta, cuerpo]) => (await pedir(quien, metodo, ruta, cuerpo)).statusCode;

describe('niveles guardados', () => {
  for (const seccion of Object.keys(SECCIONES)) {
    test(`${seccion} en sin_acceso: todas sus rutas dan 403 y las de las demás secciones siguen`, async () => {
      await fijar('administrador', seccion, 'sin_acceso');
      try {
        for (const ruta of [...SECCIONES[seccion].lectura, ...SECCIONES[seccion].edicion]) {
          const r = await pedir('administrador', ruta[0], ruta[1], ruta[2]);
          assert.strictEqual(r.statusCode, 403, `${ruta[0]} ${ruta[1]}`);
          assert.strictEqual(r.body.error, 'SIN_PERMISO');
          assert.match(r.body.mensaje, /\S/);
        }
        for (const otra of Object.keys(SECCIONES).filter((s) => s !== seccion)) {
          for (const ruta of SECCIONES[otra].lectura) {
            // Una ruta compartida con la sección bajada (p. ej. el catálogo) no se mide aquí.
            assert.notStrictEqual(await estado('administrador', ruta), 403, `${otra}: ${ruta[0]} ${ruta[1]}`);
          }
        }
      } finally {
        await restablecer('administrador');
      }
    });
  }

  for (const seccion of ['recepcion', 'direccionamiento', 'dashboard']) {
    test(`${seccion} en lectura: los GET pasan y las escrituras dan 403`, async () => {
      await fijar('administrador', seccion, 'lectura');
      try {
        for (const ruta of SECCIONES[seccion].lectura) {
          assert.notStrictEqual(await estado('administrador', ruta), 403, `${ruta[0]} ${ruta[1]}`);
        }
        for (const ruta of SECCIONES[seccion].edicion) {
          assert.strictEqual(await estado('administrador', ruta), 403, `${ruta[0]} ${ruta[1]}`);
        }
      } finally {
        await restablecer('administrador');
      }
    });
  }

  test('el cambio aplica en la siguiente petición, sin volver a entrar', async () => {
    assert.strictEqual(await estado('administrador', ['GET', '/doc/clientes']), 200);
    await fijar('administrador', 'clientes', 'sin_acceso');
    assert.strictEqual(await estado('administrador', ['GET', '/doc/clientes']), 403);
    await restablecer('administrador');
    assert.strictEqual(await estado('administrador', ['GET', '/doc/clientes']), 200);
  });

  test('el catálogo pide algún nivel de lectura en cualquier sección', async () => {
    for (const seccion of Object.keys(SECCIONES)) await fijar('contador', seccion, 'sin_acceso');
    try {
      assert.strictEqual(await estado('contador', ['GET', '/doc/catalogos']), 403);
      await fijar('contador', 'clientes', 'lectura');
      assert.strictEqual(await estado('contador', ['GET', '/doc/catalogos']), 200);
    } finally {
      await restablecer('contador');
    }
  });
});

describe('una sección subida a quien no la tiene muestra solo sus registros', () => {
  let clienteA;
  let clienteB;
  let docAjeno;
  let docPropioRecepcion;
  let archivoAjeno;
  let archivoPropio;

  before(async () => {
    clienteA = await crearCliente(cuentas.administrador.id);
    clienteB = await crearCliente(cuentas.administrador.id);
    // docAjeno lo registra el administrador (cliente B); docPropioRecepcion, la recepcionista (cliente A).
    docAjeno = await recepcionar('administrador', clienteB);
    docPropioRecepcion = await recepcionar('recepcionista', clienteA);
    archivoAjeno = (await subir('administrador', docAjeno.id, Buffer.from('ajeno'))).body;
    archivoPropio = (await subir('recepcionista', docPropioRecepcion.id, Buffer.from('propio'))).body;
  });

  test('de referencia: el practicante (dashboard por rol) ve todos los documentos del mes', async () => {
    const r = await pedir('practicante', 'GET', `/doc/documentos?periodo=${PERIODO_ACTUAL}`);
    const ids = r.body.documentos.map((d) => d.id);
    assert.ok(ids.includes(docAjeno.id) && ids.includes(docPropioRecepcion.id));
  });

  test('dashboard subido a la recepcionista: solo los documentos que ella registró', async () => {
    await fijar('recepcionista', 'dashboard', 'lectura');
    try {
      const r = await pedir('recepcionista', 'GET', `/doc/documentos?periodo=${PERIODO_ACTUAL}`);
      assert.strictEqual(r.statusCode, 200);
      const ids = r.body.documentos.map((d) => d.id);
      assert.ok(ids.includes(docPropioRecepcion.id));
      assert.ok(!ids.includes(docAjeno.id));
    } finally {
      await restablecer('recepcionista');
    }
  });

  test('seguimiento subido a la recepcionista: busca y descarga solo lo propio', async () => {
    await fijar('recepcionista', 'seguimiento', 'lectura');
    try {
      const propio = await pedir(
        'recepcionista',
        'GET',
        `/doc/seguimiento?q=${encodeURIComponent(docPropioRecepcion.folio)}`,
      );
      assert.strictEqual(propio.body.expedientes.length, 1);
      const ajeno = await pedir('recepcionista', 'GET', `/doc/seguimiento?q=${encodeURIComponent(docAjeno.folio)}`);
      assert.strictEqual(ajeno.statusCode, 200);
      assert.strictEqual(ajeno.body.expedientes.length, 0);
      const bajarPropio = await pedir(
        'recepcionista',
        'GET',
        `/doc/documentos/${docPropioRecepcion.id}/archivos/${archivoPropio.id}`,
      );
      assert.strictEqual(bajarPropio.statusCode, 200);
      const bajarAjeno = await pedir(
        'recepcionista',
        'GET',
        `/doc/documentos/${docAjeno.id}/archivos/${archivoAjeno.id}`,
      );
      assert.strictEqual(bajarAjeno.statusCode, 403);
      assert.strictEqual(bajarAjeno.body.error, 'SIN_PERMISO');
    } finally {
      await restablecer('recepcionista');
    }
  });

  test('clientes subido a la recepcionista: solo los clientes con registros suyos y sin los documentos ajenos', async () => {
    await fijar('recepcionista', 'clientes', 'lectura');
    try {
      const lista = await pedir('recepcionista', 'GET', `/doc/clientes?periodo=${PERIODO_ACTUAL}`);
      assert.strictEqual(lista.statusCode, 200);
      const ids = lista.body.clientes.map((c) => c.id);
      assert.ok(ids.includes(clienteA));
      assert.ok(!ids.includes(clienteB));
      assert.strictEqual((await pedir('recepcionista', 'GET', `/doc/clientes/${clienteA}`)).statusCode, 200);
      assert.strictEqual((await pedir('recepcionista', 'GET', `/doc/clientes/${clienteB}`)).statusCode, 403);
    } finally {
      await restablecer('recepcionista');
    }
  });

  test('recepción subida al practicante: registra y sube archivos solo a lo suyo; direccionamiento muestra solo lo suyo', async () => {
    await fijar('practicante', 'recepcion', 'edicion');
    await fijar('practicante', 'direccionamiento', 'lectura');
    try {
      // 65e: con Recepción subida solo se registra a clientes propios (aquí, uno del que es contador).
      const clienteSuyo = await crearCliente(cuentas.practicante.id);
      const propio = await recepcionar('practicante', clienteSuyo);
      assert.strictEqual((await subir('practicante', propio.id, Buffer.from('mio'))).statusCode, 200);
      assert.strictEqual((await subir('practicante', docAjeno.id, Buffer.from('x'))).statusCode, 403);

      const lista = await pedir('practicante', 'GET', '/doc/documentos/direccionamiento');
      assert.strictEqual(lista.statusCode, 200);
      const ids = lista.body.documentos.map((d) => d.id);
      assert.ok(ids.includes(propio.id));
      assert.ok(!ids.includes(docAjeno.id));
      assert.ok(!ids.includes(docPropioRecepcion.id));
    } finally {
      await restablecer('practicante');
    }
  });

  test('direccionamiento en edición subido al practicante: no entrega documentos ajenos', async () => {
    await fijar('practicante', 'direccionamiento', 'edicion');
    try {
      const r = await pedir('practicante', 'POST', `/doc/documentos/${docAjeno.id}/entrega`, {});
      assert.strictEqual(r.statusCode, 403);
      assert.strictEqual(r.body.error, 'SIN_PERMISO');
    } finally {
      await restablecer('practicante');
    }
  });

  test('subir una sección no vuelve contador asignable a nadie', async () => {
    await fijar('practicante', 'recepcion', 'edicion');
    try {
      const r = await pedir('practicante', 'GET', '/doc/catalogos');
      const ids = r.body.contadores.map((c) => c.id);
      assert.ok(!ids.includes(cuentas.practicante.id));
      assert.ok(ids.includes(cuentas.contador.id));
    } finally {
      await restablecer('practicante');
    }
  });
});

describe('alcance propio: entregados, frecuentes, requeridos, expediente, semáforo y contador del cliente', () => {
  let clienteR; // documentos de la recepcionista (propio) y del administrador (ajeno)
  let clienteP; // el practicante es su contador vía cliente_contador
  let docPropio;
  let docAjeno;
  let docDeClienteP;
  const PERIODO_OTRO = '2099-01';

  async function entregar(documentoId) {
    await query(
      `INSERT INTO documento_historial (documento_id, usuario_id, estado_anterior, estado_nuevo)
       VALUES (?, ?, 'RECEPCIONADO', 'EN_PROCESO')`,
      [documentoId, cuentas.administrador.id],
    );
  }

  async function requerido(clienteId, periodo, documentoId) {
    const [tipo] = await query('SELECT id FROM tipos_documento ORDER BY id LIMIT 1');
    await query(
      `INSERT INTO cliente_doc_requeridos (cliente_id, tipo_doc_id, periodo, entregado, documento_id)
       VALUES (?, ?, ?, 1, ?)`,
      [clienteId, tipo.id, periodo, documentoId],
    );
  }

  before(async () => {
    const [{ d }] = await query('SELECT DATABASE() AS d');
    assert.strictEqual(d, 'delgrow_merge', 'las pruebas deben correr con el directorio de trabajo en Backend/');
    clienteR = await crearCliente(cuentas.administrador.id);
    clienteP = await crearCliente(cuentas.practicante.id);
    docPropio = await recepcionar('recepcionista', clienteR);
    docAjeno = await recepcionar('administrador', clienteR);
    docDeClienteP = await recepcionar('administrador', clienteP);
    await entregar(docPropio.id);
    await entregar(docAjeno.id);
    await entregar(docDeClienteP.id);
    await requerido(clienteR, PERIODO_ACTUAL, docPropio.id);
    await requerido(clienteR, PERIODO_OTRO, docAjeno.id);
  });

  test('catálogos (65e): con recepción subida solo ofrecen sus clientes; con recepción por rol, todos', async () => {
    const idsDe = (r) => r.body.clientes.map((c) => c.id);
    // Recepcionista (recepción por rol): catálogo completo.
    const completo = await pedir('recepcionista', 'GET', '/doc/catalogos');
    assert.ok(idsDe(completo).includes(clienteR) && idsDe(completo).includes(clienteP));

    // Practicante con recepción subida: solo el cliente P (es su contador vía cliente_contador).
    await fijar('practicante', 'recepcion', 'lectura');
    try {
      const r = await pedir('practicante', 'GET', '/doc/catalogos');
      assert.strictEqual(r.statusCode, 200);
      assert.ok(idsDe(r).includes(clienteP));
      assert.ok(!idsDe(r).includes(clienteR), 'no ofrece clientes ajenos');
      // El resto del catálogo no cambia.
      assert.deepStrictEqual(r.body.empresas, completo.body.empresas);
    } finally {
      await restablecer('practicante');
    }

    // Con Recepción por rol (recepcionista) y otra sección subida, el catálogo sigue completo: el alcance se calcula sobre recepción.
    await fijar('recepcionista', 'clientes', 'lectura');
    try {
      const r = await pedir('recepcionista', 'GET', '/doc/catalogos');
      assert.strictEqual(r.statusCode, 200);
      assert.ok(idsDe(r).includes(clienteR) && idsDe(r).includes(clienteP));
    } finally {
      await restablecer('recepcionista');
    }
  });

  test('alta (65e): con recepción subida solo se registra a clientes propios; el ajeno da 403 sin crear fila', async () => {
    // Un cliente aparte del practicante: los documentos de esta prueba no deben volver «propios» a clienteR ni clienteP.
    const clienteQ = await crearCliente(cuentas.practicante.id);
    const contar = async () => Number((await query('SELECT COUNT(*) AS n FROM documentos'))[0].n);
    await fijar('practicante', 'recepcion', 'edicion');
    try {
      const antes = await contar();
      const base = {
        contadorId: cuentas.contador.id,
        ...catalogos,
        asunto: 'zz_test_ permisos',
        prioridad: 'MEDIA',
        periodo: PERIODO_ACTUAL,
        viaEntrega: 'PRESENCIAL',
        observaciones: null,
        fechaLimiteSla: null,
        firmaCliente: FIRMA,
        firmaRecep: FIRMA,
        adjuntos: [],
      };
      const ajeno = await pedir('practicante', 'POST', '/doc/documentos', { ...base, clienteId: clienteR });
      assert.strictEqual(ajeno.statusCode, 403, JSON.stringify(ajeno.body));
      assert.strictEqual(ajeno.body.error, 'SIN_PERMISO');
      assert.match(ajeno.body.mensaje, /cliente/i);
      assert.strictEqual(await contar(), antes, 'no escribe nada');

      const propio = await pedir('practicante', 'POST', '/doc/documentos', { ...base, clienteId: clienteQ });
      assert.strictEqual(propio.statusCode, 200, JSON.stringify(propio.body));
      documentosCreados.push(propio.body.id);
    } finally {
      await restablecer('practicante');
    }
    // Con Recepción por rol (recepcionista) no cambia: cualquier cliente.
    const libre = await pedir('recepcionista', 'POST', '/doc/documentos', {
      clienteId: clienteQ,
      contadorId: cuentas.contador.id,
      ...catalogos,
      asunto: 'zz_test_ permisos',
      prioridad: 'MEDIA',
      periodo: PERIODO_ACTUAL,
      viaEntrega: 'PRESENCIAL',
      observaciones: null,
      fechaLimiteSla: null,
      firmaCliente: FIRMA,
      firmaRecep: FIRMA,
      adjuntos: [],
    });
    assert.strictEqual(libre.statusCode, 200, JSON.stringify(libre.body));
    documentosCreados.push(libre.body.id);
  });

  test('entregados: con direccionamiento por rol se ve todo; con la sección subida, solo lo propio', async () => {
    const todo = await pedir('recepcionista', 'GET', '/doc/documentos/entregados');
    const idsTodo = todo.body.documentos.map((d) => d.id);
    assert.ok(idsTodo.includes(docPropio.id) && idsTodo.includes(docAjeno.id));

    await fijar('practicante', 'direccionamiento', 'lectura');
    try {
      const r = await pedir('practicante', 'GET', '/doc/documentos/entregados');
      const ids = r.body.documentos.map((d) => d.id);
      assert.ok(ids.includes(docDeClienteP.id), 'es contador del cliente P');
      assert.ok(!ids.includes(docAjeno.id));
      assert.ok(!ids.includes(docPropio.id));
    } finally {
      await restablecer('practicante');
    }
  });

  test('frecuentes: con la sección subida solo salen sus clientes', async () => {
    await fijar('practicante', 'recepcion', 'lectura');
    try {
      const r = await pedir('practicante', 'GET', '/doc/clientes/frecuentes');
      assert.strictEqual(r.statusCode, 200);
      const ids = r.body.clientes.map((c) => c.id);
      assert.ok(ids.includes(clienteP));
      assert.ok(!ids.includes(clienteR));
    } finally {
      await restablecer('practicante');
    }
  });

  test('requeridos (GET): el requerido ajeno sigue cubierto pero sin documentoId ni folio; con alcance completo salen', async () => {
    const ruta = (periodo) => `/doc/clientes/${clienteR}/requeridos?periodo=${periodo}`;
    const completo = await pedir('administrador', 'GET', ruta(PERIODO_OTRO));
    assert.strictEqual(completo.body.requeridos[0].documentoId, docAjeno.id);
    assert.strictEqual(completo.body.requeridos[0].folioDocumento, docAjeno.folio);

    await fijar('recepcionista', 'clientes', 'lectura');
    try {
      const ajeno = await pedir('recepcionista', 'GET', ruta(PERIODO_OTRO));
      assert.strictEqual(ajeno.statusCode, 200);
      assert.strictEqual(ajeno.body.requeridos.length, 1);
      assert.strictEqual(ajeno.body.requeridos[0].entregado, true);
      assert.strictEqual(ajeno.body.requeridos[0].documentoId, null);
      assert.strictEqual(ajeno.body.requeridos[0].folioDocumento, null);

      const propio = await pedir('recepcionista', 'GET', ruta(PERIODO_ACTUAL));
      assert.strictEqual(propio.body.requeridos[0].documentoId, docPropio.id);
      assert.strictEqual(propio.body.requeridos[0].folioDocumento, docPropio.folio);
    } finally {
      await restablecer('recepcionista');
    }
  });

  test('requeridos (GET y POST): un cliente ajeno da 403 y uno del que es contador pasa', async () => {
    const [tipo] = await query('SELECT id FROM tipos_documento ORDER BY id LIMIT 1');
    const cuerpo = { tipoDocId: tipo.id, periodo: PERIODO_OTRO, fechaLimite: '2099-01-31' };
    // La recepcionista no tiene clientes ni seguimiento por rol: con la sección subida solo ve lo propio.
    await fijar('recepcionista', 'clientes', 'lectura');
    // El practicante no tiene recepción por rol.
    await fijar('practicante', 'recepcion', 'edicion');
    try {
      assert.strictEqual((await pedir('recepcionista', 'GET', `/doc/clientes/${clienteP}/requeridos`)).statusCode, 403);
      assert.strictEqual((await pedir('recepcionista', 'GET', `/doc/clientes/${clienteR}/requeridos`)).statusCode, 200);
      assert.strictEqual(
        (await pedir('practicante', 'POST', `/doc/clientes/${clienteR}/requeridos`, cuerpo)).statusCode,
        403,
      );
      assert.strictEqual(
        (await pedir('practicante', 'POST', `/doc/clientes/${clienteP}/requeridos`, cuerpo)).statusCode,
        201,
      );
    } finally {
      await restablecer('recepcionista');
      await restablecer('practicante');
    }
  });

  test('expediente y semáforo con alcance propio cuentan solo documentos propios', async () => {
    const completo = await pedir('administrador', 'GET', `/doc/clientes/${clienteR}`);
    assert.strictEqual(completo.body.totalRecepciones, 2);

    await fijar('recepcionista', 'clientes', 'lectura');
    try {
      const exp = await pedir('recepcionista', 'GET', `/doc/clientes/${clienteR}`);
      assert.strictEqual(exp.statusCode, 200);
      assert.deepStrictEqual(
        exp.body.recepciones.map((d) => d.id),
        [docPropio.id],
      );
      assert.strictEqual(exp.body.totalRecepciones, 1);

      const lista = await pedir('recepcionista', 'GET', `/doc/clientes?periodo=${PERIODO_ACTUAL}`);
      assert.strictEqual(lista.body.clientes.find((c) => c.id === clienteR).totalDocumentos, 1);
      const todos = await pedir('administrador', 'GET', `/doc/clientes?periodo=${PERIODO_ACTUAL}`);
      assert.strictEqual(todos.body.clientes.find((c) => c.id === clienteR).totalDocumentos, 2);
    } finally {
      await restablecer('recepcionista');
    }
  });

  test('contador del cliente vía cliente_contador: con clientes subida ve el cliente y los documentos de otros en él', async () => {
    await fijar('practicante', 'clientes', 'lectura');
    try {
      const lista = await pedir('practicante', 'GET', `/doc/clientes?periodo=${PERIODO_ACTUAL}`);
      assert.ok(lista.body.clientes.some((c) => c.id === clienteP));
      const exp = await pedir('practicante', 'GET', `/doc/clientes/${clienteP}`);
      assert.strictEqual(exp.statusCode, 200);
      assert.deepStrictEqual(
        exp.body.recepciones.map((d) => d.id),
        [docDeClienteP.id],
      );
    } finally {
      await restablecer('practicante');
    }
  });
});
