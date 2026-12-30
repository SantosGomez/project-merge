const assert = require('node:assert');
const { describe, test, before, after, beforeEach, afterEach, mock } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearClienteDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * REPSE (rebanada 189): consulta del padrón público y cartera. Requiere MariaDB. Solo datos `zz_test_` (RFC `ZZR…`).
 * El portal se simula reemplazando `fetch`: ninguna prueba lo llama de verdad.
 */

const BASE = 'https://repse.stps.gob.mx';

let servidor;
const cuentas = {};
const tokens = {};
const clientes = {};
let secuencia = 0;

const rfcNuevo = () => {
  secuencia += 1;
  return `ZZR${String(900000 + secuencia)}AB1`;
};

/** Cliente de prueba con RFC propio, ligado a un contador (o a nadie). */
async function cliente(contadorId = null, { rfc = rfcNuevo(), activo = true } = {}) {
  const { id, nombre } = await crearClienteDePrueba(contadorId, { activo });
  await query('UPDATE clientes SET rfc = ? WHERE id = ?', [rfc, id]);
  return { id, nombre, rfc };
}

const detalle = (rfc, { registro = 1, vence = '2027-04-23 00:00:00', ...extra } = {}) => ({
  success: true,
  registro,
  data: {
    folio: 26317,
    id: 14675,
    razon_social: 'zz_test EMPRESA PADRON',
    rfc,
    entidad: 'Nuevo León',
    municipio: 'Monterrey',
    abreviatura: 'ARR',
    num_emi: 715,
    fecha_registro: '2024-04-23 14:13:18',
    fecha_vencimiento_registro: vence,
    ...extra,
  },
  actividades: [{ descripcion: 'zz_test limpieza', folio: 'uuid-1' }],
});

const cookiesDelPortal = [
  ['set-cookie', 'XSRF-TOKEN=abc%3D; Path=/'],
  ['set-cookie', 'repse_session=xyz; Path=/; HttpOnly'],
];

/**
 * Sustituye `fetch` por un portal de mentira. `detalles` va por id del buscador; `fallo` responde en el paso pedido
 * (`inicio`, `busqueda` o `detalle`).
 * @returns {Array<{ url: string, opciones: Object }>} Llamadas recibidas.
 */
function portal({ resultados = [{ id: 25729, text: 'zz_test EMPRESA' }], detalles = {}, busqueda, fallo = {}, demora = 0 } = {}) {
  const llamadas = [];
  mock.method(globalThis, 'fetch', async (url, opciones = {}) => {
    const destino = String(url);
    llamadas.push({ url: destino, opciones });
    if (demora) await new Promise((r) => setTimeout(r, demora));
    const paso = destino.includes('busca_razon_social') ? 'busqueda' : destino.includes('buscar-padron') ? 'detalle' : 'inicio';
    if (fallo[paso]) return fallo[paso]();
    if (paso === 'inicio') return new Response('<html></html>', { status: 200, headers: cookiesDelPortal });
    if (paso === 'busqueda') return Response.json(busqueda ?? { success: true, results: resultados });
    return Response.json(detalles[opciones.body.get('razon_social')] ?? { success: false });
  });
  return llamadas;
}

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const consultar = (quien, id) => pedir(quien, 'POST', `/sat/repse/${id}/consultar`, {});
const requiere = (quien, id, valor) => pedir(quien, 'PATCH', `/sat/repse/${id}`, { requiere: valor });
const requiereVarios = (quien, clienteIds, valor) => pedir(quien, 'PATCH', '/sat/repse', { clienteIds, requiere: valor });
const listar = async (quien) => (await pedir(quien, 'GET', '/sat/repse')).body.clientes;
const filaDe = async (id, quien = 'admin') => (await listar(quien)).find((c) => c.clienteId === id);
const registroDe = async (id) => (await query('SELECT * FROM repse_registros WHERE cliente_id = ?', [id]))[0];

async function cuenta(nombre, rol, { modulo = true } = {}) {
  cuentas[nombre] = await crearUsuarioDePrueba(rol);
  if (modulo && rol !== 'administrador') {
    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', ?)", [cuentas[nombre].id, rol]);
  }
  tokens[nombre] = await iniciarSesion(servidor.puerto, cuentas[nombre].correo, cuentas[nombre].password);
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await cuenta('admin', 'administrador');
  await cuenta('administrativo', 'administrativo');
  await cuenta('contador', 'contador');
  await cuenta('otro', 'contador');
  await cuenta('auxiliar', 'auxiliar');
  await cuenta('sinModulo', 'contador', { modulo: false });
  await query('INSERT INTO contador_auxiliar (contador_id, auxiliar_id) VALUES (?, ?)', [cuentas.contador.id, cuentas.auxiliar.id]);
  clientes.delContador = await cliente(cuentas.contador.id);
  clientes.delAuxiliar = await cliente(cuentas.auxiliar.id);
  clientes.delOtro = await cliente(cuentas.otro.id);
  clientes.inactivo = await cliente(cuentas.contador.id, { activo: false });
});

beforeEach(() => mock.restoreAll());
afterEach(() => mock.restoreAll());

after(async () => {
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('REPSE: consulta del padrón', () => {
  test('un registro vigente se guarda y la fila lo muestra', async () => {
    const c = await cliente();
    const llamadas = portal({ detalles: { 25729: detalle(c.rfc) } });

    const r = await consultar('admin', c.id);

    assert.strictEqual(r.statusCode, 200);
    const esperado = {
      clienteId: c.id,
      rfc: c.rfc,
      consultable: true,
      requiere: null,
      resultado: 'vigente',
      folio: '26317',
      aviso: 'ARR-715/2024',
      razonSocial: 'zz_test EMPRESA PADRON',
      entidad: 'Nuevo León',
      municipio: 'Monterrey',
      fechaRegistro: '2024-04-23',
      fechaVencimiento: '2027-04-23',
      servicios: ['zz_test limpieza'],
    };
    assert.deepStrictEqual({ ...r.body.cliente, ...esperado }, r.body.cliente);
    assert.match(r.body.cliente.consultadoEn, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    assert.deepStrictEqual(await filaDe(c.id), r.body.cliente);
    assert.strictEqual((await registroDe(c.id)).consultado_por, cuentas.admin.id);

    const [inicio, busqueda, peticionDetalle] = llamadas;
    assert.strictEqual(inicio.url, `${BASE}/`);
    assert.strictEqual(busqueda.url, `${BASE}/busca_razon_social?term=${c.rfc}`);
    assert.strictEqual(peticionDetalle.url, `${BASE}/buscar-padron`);
    assert.strictEqual(peticionDetalle.opciones.method, 'POST');
    for (const { opciones } of llamadas) {
      assert.strictEqual(opciones.redirect, 'manual');
      assert.ok(opciones.signal instanceof AbortSignal);
    }
    for (const { opciones } of [busqueda, peticionDetalle]) {
      assert.strictEqual(opciones.headers.Cookie, 'XSRF-TOKEN=abc%3D; repse_session=xyz');
      assert.strictEqual(opciones.headers['X-Requested-With'], 'XMLHttpRequest');
      assert.strictEqual(opciones.headers.Accept, 'application/json');
    }
    assert.strictEqual(peticionDetalle.opciones.headers['X-XSRF-TOKEN'], 'abc=');
  });

  test('entre RFC parecidos solo cuenta el idéntico', async () => {
    const c = await cliente();
    portal({
      resultados: [{ id: 1 }, { id: 2 }],
      detalles: { 1: detalle(`A${c.rfc}`, { folio: 1 }), 2: detalle(c.rfc.toLowerCase(), { folio: 2 }) },
    });
    const r = await consultar('admin', c.id);
    assert.strictEqual(r.body.cliente.resultado, 'vigente');
    assert.strictEqual(r.body.cliente.folio, '2');
  });

  test('sin resultados, o sin ningún RFC idéntico, se guarda «no aparece»', async () => {
    const vacio = await cliente();
    portal({ resultados: [] });
    assert.strictEqual((await consultar('admin', vacio.id)).body.cliente.resultado, 'no_aparece');

    const parecido = await cliente();
    mock.restoreAll();
    portal({ resultados: [{ id: 1 }], detalles: { 1: detalle(`A${parecido.rfc}`) } });
    const r = await consultar('admin', parecido.id);
    assert.strictEqual(r.body.cliente.resultado, 'no_aparece');
    assert.strictEqual(r.body.cliente.folio, null);
  });

  test('revisa como máximo 5 candidatos y, si quedan más sin revisar, no afirma que no aparece', async () => {
    const c = await cliente();
    const ids = [1, 2, 3, 4, 5, 6, 7];
    const llamadas = portal({
      resultados: ids.map((id) => ({ id })),
      detalles: Object.fromEntries(ids.map((id) => [id, detalle('ZZR000000XX0')])),
    });
    assert.strictEqual((await consultar('admin', c.id)).statusCode, 502);
    assert.strictEqual(llamadas.filter((l) => l.url.endsWith('buscar-padron')).length, 5);
    assert.strictEqual(await registroDe(c.id), undefined);
  });

  test('sin registro vigente se guarda solo si el portal confirma el RFC', async () => {
    const confirmado = await cliente();
    portal({ detalles: { 25729: detalle(confirmado.rfc, { registro: 0, vence: null }) } });
    assert.strictEqual((await consultar('admin', confirmado.id)).body.cliente.resultado, 'sin_vigencia');

    const sinRfc = { success: true, registro: 0 };
    for (const resultados of [[{ id: 1, text: 'zz_test ENCONTRADA' }], [{ id: 1 }, { id: 2 }]]) {
      const c = await cliente();
      mock.restoreAll();
      portal({ detalles: { 25729: detalle(c.rfc) } });
      await consultar('admin', c.id);
      const antes = await registroDe(c.id);
      mock.restoreAll();
      portal({ resultados, detalles: { 1: sinRfc, 2: sinRfc } });
      const r = await consultar('admin', c.id);
      assert.strictEqual(r.statusCode, 502);
      assert.match(r.body.mensaje, /no confirma el RFC/);
      assert.match(r.body.mensaje, /portal del REPSE/);
      assert.deepStrictEqual(await registroDe(c.id), antes);
    }
  });

  test('un registro vigente sin fecha de vencimiento se guarda sin fecha', async () => {
    const c = await cliente();
    portal({ detalles: { 25729: detalle(c.rfc, { vence: null }) } });
    const r = await consultar('admin', c.id);
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.cliente.resultado, 'vigente');
    assert.strictEqual(r.body.cliente.fechaVencimiento, null);
  });

  test('si el cliente sale de la cartera durante la consulta responde 404', async () => {
    const c = await cliente();
    portal({
      fallo: {
        busqueda: async () => {
          await query('UPDATE clientes SET activo = 0 WHERE id = ?', [c.id]);
          return Response.json({ success: true, results: [] });
        },
      },
    });
    assert.strictEqual((await consultar('admin', c.id)).statusCode, 404);
  });

  test('un fallo del portal no toca lo guardado y responde en tres partes', async () => {
    const c = await cliente();
    portal({ detalles: { 25729: detalle(c.rfc) } });
    await consultar('admin', c.id);
    const antes = await registroDe(c.id);

    const casos = {
      'error 500 al entrar': { fallo: { inicio: () => new Response('', { status: 500 }) } },
      'sin cookies': { fallo: { inicio: () => new Response('', { status: 200 }) } },
      'redirección': { fallo: { busqueda: () => new Response('', { status: 302, headers: { location: 'https://otro.example/' } }) } },
      'JSON inválido': { fallo: { busqueda: () => new Response('<html>', { status: 200 }) } },
      'success falso': { busqueda: { success: false, results: [] } },
      'results que no es arreglo': { busqueda: { success: true } },
      'detalle con success falso': { detalles: {} },
      'vencimiento con otro formato': { detalles: { 25729: detalle(c.rfc, { vence: '23/04/2027' }) } },
      'vigente sin el campo de vencimiento': { detalles: { 25729: detalle(c.rfc, { fecha_vencimiento_registro: undefined }) } },
      'registro con texto': { detalles: { 25729: detalle(c.rfc, { registro: 'VIGENTE' }) } },
      'registro como lista': { detalles: { 25729: { success: true, registro: [] } } },
      'registro vacío': { detalles: { 25729: { success: true, registro: '' } } },
      'registro con otro número': { detalles: { 25729: detalle(c.rfc, { registro: 2 }) } },
      'sin «registro»': { detalles: { 25729: { success: true, data: { rfc: c.rfc } } } },
      'red caída': {
        fallo: {
          inicio: () => {
            throw new TypeError('fetch failed');
          },
        },
      },
    };
    for (const [nombre, opciones] of Object.entries(casos)) {
      mock.restoreAll();
      portal(opciones);
      const r = await consultar('admin', c.id);
      assert.strictEqual(r.statusCode, 502, nombre);
      assert.match(r.body.mensaje, /sobre .+: .+/, nombre);
      assert.deepStrictEqual(await registroDe(c.id), antes, nombre);
    }
  });

  test('si el portal tarda demasiado responde 504 y conserva lo guardado; la siguiente consulta funciona', async () => {
    const c = await cliente();
    const lento = () => {
      throw new DOMException('tardó', 'TimeoutError');
    };
    portal({ fallo: { busqueda: lento } });
    const r = await consultar('admin', c.id);
    assert.strictEqual(r.statusCode, 504);
    assert.strictEqual(await registroDe(c.id), undefined);

    mock.restoreAll();
    portal({ detalles: { 25729: detalle(c.rfc) } });
    assert.strictEqual((await consultar('admin', c.id)).statusCode, 200);
  });

  test('el tope de tiempo es para la consulta completa', async () => {
    const { consultarPadron } = require('../src/utils/padronRepse');
    const colgado = (_url, { signal }) =>
      new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    // El temporizador de AbortSignal.timeout no mantiene vivo el proceso: se sostiene mientras se espera.
    const vivo = setTimeout(() => {}, 5000);
    await assert.rejects(consultarPadron('ZZR900000AB1', { fetch: colgado, tiempoMaximo: 20 }), (e) => e.estado === 504);
    clearTimeout(vivo);
  });

  test('las consultas van una a la vez', async () => {
    const [a, b] = [await cliente(), await cliente()];
    const llamadas = portal({ resultados: [], demora: 30 });
    await Promise.all([consultar('admin', a.id), consultar('admin', b.id)]);
    assert.deepStrictEqual(
      llamadas.map((l) => (l.url.includes('term=') ? 'busqueda' : 'inicio')),
      ['inicio', 'busqueda', 'inicio', 'busqueda']
    );
  });

  test('si cambia el RFC del cliente, el resultado anterior deja de mostrarse', async () => {
    const c = await cliente();
    portal({ detalles: { 25729: detalle(c.rfc) } });
    await consultar('admin', c.id);
    await requiere('admin', c.id, true);
    await query('UPDATE clientes SET rfc = ? WHERE id = ?', [rfcNuevo(), c.id]);

    const fila = await filaDe(c.id);
    assert.strictEqual(fila.resultado, null);
    assert.strictEqual(fila.fechaVencimiento, null);
    assert.strictEqual(fila.consultadoEn, null);
    assert.strictEqual(fila.requiere, true);
  });

  test('un RFC vacío, genérico o mal formado no se consulta', async () => {
    const llamadas = portal();
    for (const rfc of [null, '', 'XAXX010101000', 'XEXX010101000', 'sin rfc']) {
      const c = await cliente(null, { rfc });
      const r = await consultar('admin', c.id);
      assert.strictEqual(r.statusCode, 400, String(rfc));
      assert.match(r.body.mensaje, /RFC/);
      assert.strictEqual((await filaDe(c.id)).consultable, false, String(rfc));
    }
    assert.strictEqual(llamadas.length, 0);
  });
});

describe('REPSE: e.firma del Monitoreo SAT (rebanada 197)', () => {
  const revision = (c, rfc, cuando, dias) =>
    query(
      `INSERT INTO sat_revisiones (rfc, cliente_id, nombre, fecha_revision, efirma_vence)
       VALUES (?, ?, 'zz_test_efirma', ?, DATE_ADD(CURDATE(), INTERVAL ? DAY))`,
      [rfc, c.id, cuando, dias]
    );
  after(() => query("DELETE FROM sat_revisiones WHERE nombre = 'zz_test_efirma'"));

  test('trae los días de la última revisión y null si el cliente no se revisa', async () => {
    const c = await cliente(cuentas.contador.id);
    const sinRevision = await cliente(cuentas.contador.id);
    await revision(c, c.rfc, '2026-01-01 08:00:00', 10);
    await revision(c, c.rfc, '2026-01-02 08:00:00', 45);
    for (const quien of ['admin', 'contador', 'auxiliar']) {
      assert.strictEqual((await filaDe(c.id, quien)).efirmaDias, 45, quien);
      assert.strictEqual((await filaDe(sinRevision.id, quien)).efirmaDias, null, quien);
    }
  });

  test('con el mismo RFC en otra cartera, el contador no recibe la e.firma ajena', async () => {
    const ajeno = await cliente(cuentas.otro.id);
    const propio = await cliente(cuentas.contador.id, { rfc: ajeno.rfc });
    await revision(ajeno, ajeno.rfc, '2026-01-01 08:00:00', 45);
    assert.strictEqual((await filaDe(propio.id, 'contador')).efirmaDias, null);
    assert.strictEqual((await filaDe(ajeno.id, 'otro')).efirmaDias, 45);
  });

  test('no muestra la e.firma de un RFC que el cliente ya no tiene', async () => {
    const c = await cliente(cuentas.contador.id);
    await revision(c, rfcNuevo(), '2026-01-01 08:00:00', 45);
    assert.strictEqual((await filaDe(c.id)).efirmaDias, null);
  });
});

describe('REPSE: «¿Requiere REPSE?»', () => {
  test('admite sí, no y por definir sin borrar el resultado, y consultar no lo borra', async () => {
    const c = await cliente();
    assert.strictEqual((await requiere('admin', c.id, false)).body.cliente.requiere, false);
    portal({ detalles: { 25729: detalle(c.rfc) } });
    assert.strictEqual((await consultar('admin', c.id)).body.cliente.requiere, false);
    const si = (await requiere('admin', c.id, true)).body.cliente;
    assert.strictEqual(si.requiere, true);
    assert.strictEqual(si.resultado, 'vigente');
    assert.strictEqual((await requiere('admin', c.id, null)).body.cliente.requiere, null);
  });

  test('cualquier otro valor es 400 y un cliente inexistente 404', async () => {
    for (const valor of ['si', 1, undefined]) {
      assert.strictEqual((await requiere('admin', clientes.delContador.id, valor)).statusCode, 400, String(valor));
    }
    assert.strictEqual((await requiere('admin', 99999999, true)).statusCode, 404);
    assert.strictEqual((await consultar('admin', 'x')).statusCode, 404);
  });
});

describe('REPSE: «¿Requiere REPSE?» de varios clientes (rebanada 191)', () => {
  test('marca a todos en una sola petición y no toca el resultado guardado', async () => {
    const [a, b] = [await cliente(), await cliente()];
    portal({ detalles: { 25729: detalle(a.rfc) } });
    await consultar('admin', a.id);
    const r = await requiereVarios('admin', [a.id, b.id, a.id], false);
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(r.body.clientes.map((c) => [c.clienteId, c.requiere]).sort(), [[a.id, false], [b.id, false]].sort());
    assert.strictEqual((await filaDe(a.id)).resultado, 'vigente');
    assert.strictEqual((await requiereVarios('admin', [a.id, b.id], null)).body.clientes[1].requiere, null);
  });

  test('con uno fuera de la cartera responde 404 y no cambia a ninguno', async () => {
    const mio = await cliente(cuentas.contador.id);
    for (const ajeno of [clientes.delOtro.id, clientes.inactivo.id, 99999999]) {
      assert.strictEqual((await requiereVarios('contador', [mio.id, ajeno], true)).statusCode, 404);
    }
    assert.strictEqual(await registroDe(mio.id), undefined);
    assert.strictEqual((await requiereVarios('contador', [mio.id], true)).statusCode, 200);
  });

  test('una lista vacía, enorme o con valores que no son ids es 400', async () => {
    const id = clientes.delContador.id;
    for (const lista of [undefined, [], 'x', [id, 'x'], [id, null], [{ id }], [0], Array(1001).fill(id)]) {
      assert.strictEqual((await requiereVarios('admin', lista, true)).statusCode, 400, JSON.stringify(lista)?.slice(0, 30));
    }
    assert.strictEqual((await requiereVarios('admin', [id], 'si')).statusCode, 400);
  });

  test('exige edición de la sección', async () => {
    for (const quien of ['auxiliar', 'administrativo', 'sinModulo']) {
      assert.strictEqual((await requiereVarios(quien, [clientes.delContador.id], true)).statusCode, 403, quien);
    }
  });
});

describe('REPSE: cartera y permisos', () => {
  const visibles = async (quien) => {
    const ids = new Set((await listar(quien)).map((c) => c.clienteId));
    return Object.keys(clientes).filter((k) => ids.has(clientes[k].id));
  };

  test('cada rol ve sus clientes activos', async () => {
    const todos = ['delContador', 'delAuxiliar', 'delOtro'];
    assert.deepStrictEqual(await visibles('admin'), todos);
    assert.deepStrictEqual(await visibles('administrativo'), todos);
    assert.deepStrictEqual(await visibles('contador'), ['delContador', 'delAuxiliar']);
    assert.deepStrictEqual(await visibles('auxiliar'), ['delContador', 'delAuxiliar']);
    assert.deepStrictEqual(await visibles('otro'), ['delOtro']);
  });

  test('un cliente fuera de la cartera o inactivo es 404 y su RFC no sale al portal', async () => {
    const llamadas = portal();
    for (const id of [clientes.delOtro.id, clientes.inactivo.id]) {
      assert.strictEqual((await consultar('contador', id)).statusCode, 404);
      assert.strictEqual((await requiere('contador', id, true)).statusCode, 404);
    }
    assert.strictEqual(llamadas.length, 0);
    assert.strictEqual(await registroDe(clientes.delOtro.id), undefined);
  });

  test('el contador consulta y marca; auxiliar y administrativo solo ven', async () => {
    portal({ resultados: [] });
    assert.strictEqual((await consultar('contador', clientes.delContador.id)).statusCode, 200);
    assert.strictEqual((await requiere('contador', clientes.delContador.id, true)).statusCode, 200);
    for (const quien of ['auxiliar', 'administrativo']) {
      assert.strictEqual((await pedir(quien, 'GET', '/sat/repse')).statusCode, 200, quien);
      assert.strictEqual((await consultar(quien, clientes.delContador.id)).statusCode, 403, quien);
      assert.strictEqual((await requiere(quien, clientes.delContador.id, false)).statusCode, 403, quien);
    }
  });

  test('sin el módulo, o con Monitoreo SAT sin acceso, no hay REPSE', async () => {
    assert.strictEqual((await pedir('sinModulo', 'GET', '/sat/repse')).statusCode, 403);
    await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'sat', 'monitoreo', 'sin_acceso')", [
      cuentas.otro.id,
    ]);
    assert.strictEqual((await pedir('otro', 'GET', '/sat/repse')).statusCode, 403);
    assert.strictEqual((await consultar('otro', clientes.delOtro.id)).statusCode, 403);
  });
});
