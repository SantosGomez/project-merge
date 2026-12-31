const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, test, before, beforeEach, after } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, crearClienteDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * Descargas del REPSE y del IMSS pedidas desde «Seguridad social» (rebanada 206). Requiere MariaDB. El motor es falso: nunca se
 * entra a un portal. Deja `descarga_repse` y `descarga_imss` como las encontró.
 */

const CLAVE = 'zz_test_clave_descargas_para_pruebas_0123456789';
const conClave = { 'X-Api-Key': CLAVE };
const CLAVES = ['descarga_repse', 'descarga_imss'];
const entorno = {};
let servidor;
let motor;
let admin;
let previas;
const tokens = {};

const ver = async (token = tokens.admin) => peticion(servidor.puerto, 'GET', '/sat/descargas', undefined, token);
const pedir = (tipo, token = tokens.admin) => peticion(servidor.puerto, 'POST', `/sat/descargas/${tipo}`, {}, token);
const recoger = (cabeceras = conClave) => peticion(servidor.puerto, 'GET', '/sat/buzon/descargas', undefined, null, cabeceras);
const reportar = (tipo, cuerpo, cabeceras = conClave) =>
  peticion(servidor.puerto, 'POST', `/sat/buzon/descargas/${tipo}/resultado`, cuerpo, null, cabeceras);
const borrar = () => query('DELETE FROM sat_ajustes WHERE clave IN (?, ?)', CLAVES);
const sembrar = (tipo, cambios) =>
  query('INSERT INTO sat_ajustes (clave, valor) VALUES (?, ?)', [
    `descarga_${tipo}`,
    JSON.stringify({ id: 'zz_test_orden', estado: 'en_curso', usuario_id: admin.id, pedida_en: null, iniciada_en: new Date().toISOString(), terminada_en: null, mensaje: '', ...cambios }),
  ]);
const estadoDe = async (tipo) => (await ver()).body[tipo].orden;

before(async () => {
  for (const nombre of ['SAT_API_KEY', 'SAT_HERRAMIENTAS_DIR']) entorno[nombre] = process.env[nombre];
  motor = fs.mkdtempSync(path.join(os.tmpdir(), 'zz_test_motor_descargas_'));
  process.env.SAT_API_KEY = CLAVE;
  process.env.SAT_HERRAMIENTAS_DIR = motor;
  await prepararBaseDeDatos();
  previas = await query('SELECT clave, valor FROM sat_ajustes WHERE clave IN (?, ?)', CLAVES);
  servidor = await iniciarServidor();
  admin = await crearUsuarioDePrueba('administrador');
  const contador = await crearUsuarioDePrueba('contador');
  await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', 'contador')", [contador.id]);
  tokens.admin = await iniciarSesion(servidor.puerto, admin.correo, admin.password);
  tokens.contador = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
  const { id } = await crearClienteDePrueba();
  await query("UPDATE clientes SET rfc = 'ZZD206206AA1' WHERE id = ?", [id]);
  await query('INSERT INTO repse_registros (cliente_id, requiere) VALUES (?, 1)', [id]);
  await query('INSERT INTO imss_clientes (cliente_id, requiere) VALUES (?, 1)', [id]);
});

beforeEach(borrar);

after(async () => {
  await servidor.cerrar();
  await borrar();
  for (const p of previas) await query('INSERT INTO sat_ajustes (clave, valor) VALUES (?, ?)', [p.clave, p.valor]);
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
  fs.rmSync(motor, { recursive: true, force: true });
  for (const [nombre, valor] of Object.entries(entorno)) {
    if (valor === undefined) delete process.env[nombre];
    else process.env[nombre] = valor;
  }
});

describe('Descargas de portales: sin motor en el servidor', () => {
  test('la pide quien edita Monitoreo SAT, y la PC la recoge y cuenta cómo terminó', async () => {
    const antes = (await ver()).body;
    assert.strictEqual(antes.motorAqui, false);
    assert.ok(antes.repse.clientes >= 1 && antes.imss.clientes >= 1);
    assert.strictEqual(antes.repse.orden, null);

    const r = await pedir('repse');
    assert.strictEqual(r.statusCode, 201);
    assert.strictEqual(r.body.orden.estado, 'pendiente');
    assert.deepStrictEqual(Object.keys(r.body.orden).sort(), ['estado', 'iniciada_en', 'mensaje', 'pedida_en', 'terminada_en']);
    assert.strictEqual((await estadoDe('imss')), null, 'cada portal lleva su orden');

    const { repse, imss } = (await recoger()).body;
    assert.strictEqual(imss, null);
    assert.strictEqual(repse.estado, 'pendiente');
    assert.strictEqual((await reportar('repse', { id: repse.id, estado: 'en_curso', mensaje: '' })).statusCode, 200);
    assert.strictEqual((await recoger()).body.repse.estado, 'en_curso');
    assert.strictEqual((await reportar('repse', { id: repse.id, estado: 'terminada', mensaje: 'zz_test listo' })).statusCode, 200);
    const fin = await estadoDe('repse');
    assert.deepStrictEqual([fin.estado, fin.mensaje], ['terminada', 'zz_test listo']);
    assert.ok(fin.terminada_en);
    assert.strictEqual((await recoger()).body.repse, null);
  });

  test('una a la vez por portal; al terminar, fallar o quedarse sin respuesta se puede volver a pedir', async () => {
    assert.strictEqual((await pedir('imss')).statusCode, 201);
    assert.strictEqual((await pedir('imss')).statusCode, 409);
    for (const cambios of [
      { estado: 'terminada' },
      { estado: 'error' },
      { estado: 'en_curso', iniciada_en: new Date().toISOString(), servidor: process.pid + 1 },
      { estado: 'en_curso', iniciada_en: new Date(Date.now() - 151 * 60000).toISOString() },
    ]) {
      await borrar();
      await sembrar('imss', cambios);
      if (cambios.iniciada_en) assert.strictEqual((await estadoDe('imss')).estado, 'sin_respuesta');
      assert.strictEqual((await pedir('imss')).statusCode, 201, JSON.stringify(cambios));
    }
  });

  test('un resultado de otra orden, fuera de turno o mal formado no cambia nada', async () => {
    await sembrar('repse', { estado: 'pendiente', iniciada_en: null });
    assert.strictEqual((await reportar('repse', { id: 'otra', estado: 'en_curso', mensaje: '' })).statusCode, 409);
    assert.strictEqual((await reportar('repse', { id: 'zz_test_orden', estado: 'terminada', mensaje: '' })).statusCode, 409);
    for (const cuerpo of [{}, { id: 'zz_test_orden', estado: 'pendiente', mensaje: '' }, { id: 'zz_test_orden', estado: 'error', mensaje: 'x'.repeat(501) }]) {
      assert.strictEqual((await reportar('repse', cuerpo)).statusCode, 400);
    }
    assert.strictEqual((await estadoDe('repse')).estado, 'pendiente');
    assert.strictEqual((await reportar('repse', { id: 'zz_test_orden', estado: 'error', mensaje: 'no se pudo' })).statusCode, 200);
    assert.strictEqual((await estadoDe('repse')).estado, 'error');
  });

  test('exige permiso de edición de Monitoreo SAT o la clave, y un portal que exista', async () => {
    assert.strictEqual((await ver(tokens.contador)).statusCode, 403);
    assert.strictEqual((await pedir('repse', tokens.contador)).statusCode, 403);
    assert.strictEqual((await pedir('repse', null)).statusCode, 401);
    assert.strictEqual((await pedir('infonavit')).statusCode, 404);
    assert.strictEqual((await pedir('constructor')).statusCode, 404);
    assert.strictEqual((await recoger({})).statusCode, 401);
    assert.strictEqual((await reportar('repse', { id: 'x', estado: 'error', mensaje: '' }, {})).statusCode, 401);
    assert.strictEqual((await reportar('otro', { id: 'x', estado: 'error', mensaje: '' })).statusCode, 404);
  });
});

describe('Descargas de portales: con el motor en el mismo equipo', () => {
  const programar = (archivo, codigo) => fs.writeFileSync(path.join(motor, archivo), codigo);
  const alTerminar = async (tipo) => {
    for (let i = 0; i < 100; i += 1) {
      const orden = await estadoDe(tipo);
      if (orden.estado !== 'en_curso') return orden;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('el motor falso no terminó');
  };

  before(() => {
    fs.mkdirSync(path.join(motor, 'motor', '.venv', 'Scripts'), { recursive: true });
    fs.copyFileSync(process.execPath, path.join(motor, 'motor', '.venv', 'Scripts', 'python.exe'));
  });

  test('la lanza sin datos del cliente, contra este servidor y con las copias aparte de producción', async () => {
    programar('repse_diario.py', `require('node:fs').writeFileSync(__dirname + '/visto.json', JSON.stringify({ args: process.argv.slice(2),
      url: process.env.DELGROWFLOW_URL, clave: process.env.SAT_API_KEY, copias: process.env.BUZON_SERVICIO_ACCESOS, llaves: process.env.BUZON_SERVICIO_LLAVES, opiniones: process.env.IMSS_COPIAS }));`);
    const r = await pedir('repse');
    assert.strictEqual(r.statusCode, 201);
    assert.strictEqual(r.body.orden.estado, 'en_curso', 'no espera a que nadie la recoja');
    // El programa falso no avisó cómo terminó: se cierra como error, no queda en curso.
    assert.strictEqual((await alTerminar('repse')).estado, 'error');
    const visto = JSON.parse(fs.readFileSync(path.join(motor, 'visto.json'), 'utf8'));
    assert.deepStrictEqual(visto.args, ['--pedida']);
    assert.match(visto.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.strictEqual(visto.clave, CLAVE);
    assert.ok(visto.copias && visto.copias !== 'DelGrowFlow-accesos');
    assert.ok(visto.llaves && visto.llaves !== 'DelGrowFlow-buzon');
    assert.ok(visto.opiniones && visto.opiniones !== 'imss_diario');
  });

  test('lo que avisó el programa no se pisa al cerrarse, y su salida no se muestra', async () => {
    programar('imss_diario.py', "console.log('zz_test nombre del cliente'); setTimeout(() => process.exit(1), 400);");
    await pedir('imss');
    const { imss } = (await recoger()).body;
    await reportar('imss', { id: imss.id, estado: 'terminada', mensaje: 'zz_test con pendientes' });
    await new Promise((r) => setTimeout(r, 700));
    assert.strictEqual((await estadoDe('imss')).mensaje, 'zz_test con pendientes');

    await pedir('imss');
    assert.doesNotMatch((await alTerminar('imss')).mensaje, /zz_test/);
  });
});
