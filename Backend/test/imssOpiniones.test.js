const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, test, before, after } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * Opinión de cumplimiento del IMSS (rebanada 204b): la recibe con la clave del programa y la consulta quien ve el visor
 * de PDFs. Requiere MariaDB. Solo crea y borra datos `zz_test_` (RFC `ZZT…`).
 */

const CLAVE = 'zz_test_clave_imss_para_pruebas_0123456789';
const RFC_A = 'ZZT010101AA1';
const RFC_B = 'ZZT020202BB2';
const conClave = { 'X-Api-Key': CLAVE };
const base64 = (texto) => Buffer.from(texto).toString('base64');

let servidor;
let carpeta;
let contador;
let clienteA;
let tokenAdmin;
let tokenContador;
const entorno = {};

const opinion = (extra = {}) => ({
  rfc: RFC_A,
  fecha: '2026-12-30 09:12:00',
  sentido: 'positiva',
  vigencia: '2026-12-30 23:59:00',
  pdf: base64('%PDF-1.4 zz_test positiva'),
  ...extra,
});
const enviar = (cuerpo, cabeceras = conClave) => peticion(servidor.puerto, 'PUT', '/sat/buzon/imss', cuerpo, null, cabeceras);
const ver = (ruta, token = tokenAdmin) => peticion(servidor.puerto, 'GET', ruta, undefined, token);
const historial = async (rfc = RFC_A) => (await ver(`/sat/imss/${rfc}`)).body.opiniones;

const limpiar = async () => {
  await query("DELETE FROM imss_opiniones WHERE rfc LIKE 'ZZT%'");
  await query("DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_%' AND rfc LIKE 'ZZT%'");
};

before(async () => {
  for (const nombre of ['SAT_API_KEY', 'SAT_CARPETA']) entorno[nombre] = process.env[nombre];
  carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'zz_test_imss_'));
  process.env.SAT_API_KEY = CLAVE;
  process.env.SAT_CARPETA = carpeta;
  await prepararBaseDeDatos();
  await limpiar();
  servidor = await iniciarServidor();
  const admin = await crearUsuarioDePrueba('administrador');
  contador = await crearUsuarioDePrueba('contador');
  tokenAdmin = await iniciarSesion(servidor.puerto, admin.correo, admin.password);
  tokenContador = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
  clienteA = (await query("INSERT INTO clientes (nombre, rfc) VALUES ('zz_test_imss A', ?)", [RFC_A])).insertId;
});

after(async () => {
  await servidor.cerrar();
  await limpiar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
  fs.rmSync(carpeta, { recursive: true, force: true });
  for (const [nombre, valor] of Object.entries(entorno)) {
    if (valor === undefined) delete process.env[nombre];
    else process.env[nombre] = valor;
  }
});

describe('IMSS: recepción de la opinión', () => {
  test('solo la acepta con la clave del programa', async () => {
    assert.strictEqual((await enviar(opinion(), {})).statusCode, 401);
    assert.strictEqual((await peticion(servidor.puerto, 'PUT', '/sat/buzon/imss', opinion(), tokenAdmin)).statusCode, 401);
    assert.deepStrictEqual(await historial(), []);
  });

  test('la guarda, la liga al cliente por su RFC y se ve su PDF', async () => {
    const r = await enviar(opinion({ rfc: RFC_A.toLowerCase() }));
    assert.strictEqual(r.statusCode, 200);
    const [fila] = await historial();
    assert.strictEqual(fila.id, r.body.id);
    assert.strictEqual(fila.fechaRevision, '2026-12-30 09:12:00');
    assert.strictEqual(fila.opinionResultado, 'positiva');
    assert.strictEqual(fila.tieneImss, true);
    const [guardada] = await query('SELECT cliente_id, archivo FROM imss_opiniones WHERE id = ?', [fila.id]);
    assert.strictEqual(guardada.cliente_id, clienteA);
    assert.ok(fs.existsSync(path.join(carpeta, guardada.archivo)));

    const pdf = await ver(`/sat/imss/opiniones/${fila.id}/pdf`);
    assert.strictEqual(pdf.statusCode, 200);
    assert.match(String(pdf.body), /^%PDF-1\.4 zz_test positiva/);
  });

  test('otra del mismo día reemplaza a la anterior; una más vieja que llega tarde, no', async () => {
    const [antes] = await historial();
    const nueva = { fecha: '2026-12-30 17:40:00', sentido: 'negativa', pdf: base64('%PDF-1.4 zz_test negativa') };
    assert.strictEqual((await enviar(opinion(nueva))).body.id, antes.id);
    assert.strictEqual((await enviar(opinion())).statusCode, 200);
    const filas = await historial();
    assert.deepStrictEqual(filas.map((f) => [f.fechaRevision, f.opinionResultado]), [['2026-12-30 17:40:00', 'negativa']]);
    assert.match(String((await ver(`/sat/imss/opiniones/${antes.id}/pdf`)).body), /negativa/);
  });

  test('cada día es un registro, del más reciente al más antiguo; sin sentido no inventa uno', async () => {
    await enviar(opinion({ fecha: '2026-12-29 09:00:00', sentido: '', vigencia: null }));
    assert.deepStrictEqual(
      (await historial()).map((f) => [f.fechaRevision, f.opinionResultado]),
      [
        ['2026-12-30 17:40:00', 'negativa'],
        ['2026-12-29 09:00:00', null],
      ]
    );
  });

  test('rechaza lo que no es válido con 400 y no guarda nada', async () => {
    for (const malo of [
      { rfc: '../../x' },
      { rfc: undefined },
      { fecha: '30/12/2026' },
      { fecha: '2026-02-31 09:00:00' },
      { fecha: '2026-12-30 25:00:00' },
      { sentido: 'quien sabe' },
      { vigencia: 'mañana' },
      { pdf: base64('hola') },
      { pdf: undefined },
    ]) {
      const r = await enviar(opinion({ rfc: RFC_B, ...malo }));
      assert.strictEqual(r.statusCode, 400, JSON.stringify(malo));
      assert.ok(r.body.mensaje);
    }
    assert.strictEqual((await query('SELECT id FROM imss_opiniones WHERE rfc = ?', [RFC_B])).length, 0);
  });
});

describe('IMSS: clientes de la descarga diaria (204c)', () => {
  const marcar = (id, requiere, token = tokenAdmin) => peticion(servidor.puerto, 'PATCH', `/sat/imss/clientes/${id}`, { requiere }, token);
  const delMotor = async () =>
    (await peticion(servidor.puerto, 'GET', '/sat/buzon/imss', undefined, null, conClave)).body.filter((c) => c.rfc.startsWith('ZZT'));
  const fallar = (id, cuerpo, cabeceras = conClave) =>
    peticion(servidor.puerto, 'POST', `/sat/buzon/imss/${id}/resultado`, cuerpo, null, cabeceras);
  const RFC_D = 'ZZT040404DD4';
  let clienteD;

  before(async () => {
    clienteD = (await query("INSERT INTO clientes (nombre, rfc) VALUES ('zz_test_imss D', ?)", [RFC_D])).insertId;
  });

  after(async () => {
    await query('DELETE FROM imss_opiniones WHERE rfc = ?', [RFC_D]);
    await query('DELETE FROM clientes WHERE id = ?', [clienteD]);
  });

  test('nadie nace marcado; solo quien edita marca, con un valor válido y de su cartera', async () => {
    assert.deepStrictEqual((await ver(`/sat/imss/clientes/${clienteD}`)).body, { requiere: null });
    assert.deepStrictEqual(await delMotor(), []);
    assert.strictEqual((await marcar(clienteD, true, tokenContador)).statusCode, 403);
    for (const valor of [1, 'si', undefined]) assert.strictEqual((await marcar(clienteD, valor)).statusCode, 400);
    assert.strictEqual((await marcar(999999999, true)).statusCode, 404);
    assert.deepStrictEqual((await marcar(clienteD, true)).body, { requiere: true });
    assert.deepStrictEqual((await ver(`/sat/imss/clientes/${clienteD}`)).body, { requiere: true });
  });

  test('el motor solo recibe a los marcados «Sí», activos y con RFC válido, y solo con la clave', async () => {
    assert.strictEqual((await ver('/sat/buzon/imss')).statusCode, 401);
    assert.deepStrictEqual(await delMotor(), [{ clienteId: clienteD, rfc: RFC_D, ultima: null, error: null }]);
    for (const cambio of ['activo = 0', "rfc = 'ZZT'"]) {
      await query(`UPDATE clientes SET ${cambio} WHERE id = ?`, [clienteD]);
      assert.deepStrictEqual(await delMotor(), [], cambio);
      await query('UPDATE clientes SET activo = 1, rfc = ? WHERE id = ?', [RFC_D, clienteD]);
    }
    for (const valor of [false, null]) {
      await marcar(clienteD, valor);
      assert.deepStrictEqual(await delMotor(), []);
    }
    await marcar(clienteD, true);
  });

  test('una falla se muestra en el visor, aunque no tenga opiniones, hasta que llega una opinión', async () => {
    assert.strictEqual((await fallar(clienteD, { rfc: RFC_D, error: 'portal' }, {})).statusCode, 401);
    for (const cuerpo of [{}, { rfc: RFC_D, error: 'otro' }, { rfc: 5, error: 'portal' }]) {
      assert.strictEqual((await fallar(clienteD, cuerpo)).statusCode, 400);
    }
    assert.strictEqual((await fallar(clienteD, { rfc: RFC_A, error: 'portal' })).statusCode, 409, 'otro RFC');
    assert.strictEqual((await fallar(clienteD, { rfc: RFC_D, error: 'fuga' })).statusCode, 200);
    assert.strictEqual((await fallar(clienteD, { rfc: RFC_D, error: 'sin_activar' })).statusCode, 200);
    assert.strictEqual((await delMotor())[0].error, 'sin_activar');
    const { falla, opiniones } = (await ver(`/sat/imss/${RFC_D}`)).body;
    assert.deepStrictEqual([falla.motivo, opiniones], ['sin_activar', []]);
    assert.match(falla.en, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    const enLista = async () => (await ver('/sat/imss')).body.clientes.find((c) => c.rfc === RFC_D);
    assert.deepStrictEqual(await enLista(), { rfc: RFC_D, nombre: 'zz_test_imss D', conOpinion: false });

    await enviar(opinion({ rfc: RFC_D }));
    assert.strictEqual((await ver(`/sat/imss/${RFC_D}`)).body.falla, null);
    assert.strictEqual((await enLista()).conOpinion, true);
    assert.deepStrictEqual(await delMotor(), [{ clienteId: clienteD, rfc: RFC_D, ultima: '2026-12-30', error: null }]);
  });

  test('con el permiso, un contador no ve ni marca a un cliente que no es de su cartera', async () => {
    await fallar(clienteD, { rfc: RFC_D, error: 'portal' });
    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', 'contador')", [contador.id]);
    await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'sat', 'monitoreo', 'edicion')", [contador.id]);
    try {
      assert.deepStrictEqual((await ver(`/sat/imss/${RFC_D}`, tokenContador)).body, { opiniones: [], falla: null });
      assert.deepStrictEqual((await ver('/sat/imss', tokenContador)).body.clientes, []);
      assert.strictEqual((await ver(`/sat/imss/clientes/${clienteD}`, tokenContador)).statusCode, 404);
      assert.strictEqual((await marcar(clienteD, false, tokenContador)).statusCode, 404);
      await query('INSERT INTO cliente_contador (cliente_id, usuario_id) VALUES (?, ?)', [clienteD, contador.id]);
      assert.strictEqual((await ver(`/sat/imss/${RFC_D}`, tokenContador)).body.falla.motivo, 'portal');
      assert.strictEqual((await marcar(clienteD, false, tokenContador)).statusCode, 200);
      assert.strictEqual((await ver(`/sat/imss/${RFC_D}`, tokenContador)).body.falla, null, 'ya no se descarga: su falla no importa');
    } finally {
      await query('DELETE FROM usuario_permisos WHERE usuario_id = ?', [contador.id]);
      await query("DELETE FROM usuario_modulos WHERE usuario_id = ? AND modulo = 'sat'", [contador.id]);
    }
  });
});

describe('IMSS: pedir la opinión desde la app', () => {
  // Motor falso: node hace de Python y ejecuta un `leer_imss.py` escrito en JavaScript. Nunca se entra al portal.
  let motor;
  let herramientasAnterior;
  const pedir = (cuerpo, token = tokenAdmin) => peticion(servidor.puerto, 'POST', '/sat/motor/imss', cuerpo, token);
  const estado = async () => (await ver('/sat/motor/imss')).body;
  const programar = (codigo) => fs.writeFileSync(path.join(motor, 'leer_imss.py'), codigo);
  const alTerminar = async () => {
    for (let i = 0; i < 100; i += 1) {
      const actual = await estado();
      if (!actual.enCurso) return actual;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('el motor falso no terminó');
  };

  before(() => {
    herramientasAnterior = process.env.SAT_HERRAMIENTAS_DIR;
    motor = fs.mkdtempSync(path.join(os.tmpdir(), 'zz_test_motor_imss_'));
    process.env.SAT_HERRAMIENTAS_DIR = motor;
  });
  after(() => {
    if (herramientasAnterior === undefined) delete process.env.SAT_HERRAMIENTAS_DIR;
    else process.env.SAT_HERRAMIENTAS_DIR = herramientasAnterior;
    fs.rmSync(motor, { recursive: true, force: true });
  });

  test('sin motor en el servidor lo dice y no la pide', async () => {
    assert.strictEqual((await estado()).disponible, false);
    assert.strictEqual((await pedir({ rfc: RFC_A })).statusCode, 503);
  });

  test('exige sesión y permiso de edición, y un RFC válido', async () => {
    fs.mkdirSync(path.join(motor, 'motor', '.venv', 'Scripts'), { recursive: true });
    fs.copyFileSync(process.execPath, path.join(motor, 'motor', '.venv', 'Scripts', 'python.exe'));
    assert.strictEqual((await estado()).disponible, false, 'falta el lector');
    programar('');
    assert.strictEqual((await estado()).disponible, true);
    assert.strictEqual((await pedir({ rfc: RFC_A }, null)).statusCode, 401);
    assert.strictEqual((await pedir({ rfc: RFC_A }, tokenContador)).statusCode, 403);
    for (const rfc of [undefined, '--archivos', 'XX']) assert.strictEqual((await pedir({ rfc })).statusCode, 400);
  });

  test('corre el lector para ese cliente, una petición a la vez, y cuenta cómo terminó', async () => {
    programar(`const fs = require('node:fs');
      fs.writeFileSync(__dirname + '/visto.json', JSON.stringify([process.argv.slice(2), process.env.DELGROWFLOW_URL, process.env.SAT_API_KEY]));
      setTimeout(() => console.log('Guardado en Delgrow Flow.'), 400);`);
    const r = await pedir({ rfc: RFC_A });
    assert.strictEqual(r.statusCode, 202);
    assert.strictEqual(r.body.enCurso, true);
    assert.strictEqual(r.body.rfc, RFC_A);
    assert.strictEqual((await pedir({ rfc: RFC_B })).statusCode, 409);
    const fin = await alTerminar();
    assert.deepStrictEqual([fin.rfc, fin.guardada, fin.mensaje], [RFC_A, true, 'La opinión del IMSS se descargó y ya está en el visor.']);
    const [args, url, clave] = JSON.parse(fs.readFileSync(path.join(motor, 'visto.json'), 'utf8'));
    assert.deepStrictEqual(args, [RFC_A, '--enviar', '--confirmado']);
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.strictEqual(clave, CLAVE);
  });

  test('si se detiene, dice el motivo y nada más de lo que imprimió el lector', async () => {
    programar("console.log('zz_test nombre del cliente\\nOJO: se guarda sin sentido.\\nDETENIDO: El IMSS pidió un captcha.'); process.exitCode = 1;");
    await pedir({ rfc: RFC_A });
    const fin = await alTerminar();
    assert.deepStrictEqual([fin.guardada, fin.mensaje], [false, 'El IMSS pidió un captcha.']);

    programar("console.log('zz_test nombre del cliente'); process.exitCode = 1;");
    await pedir({ rfc: RFC_A });
    assert.doesNotMatch((await alTerminar()).mensaje, /zz_test/);
  });
});

describe('IMSS: consulta y permisos', () => {
  test('la lista trae a cada cliente una vez, aunque no esté en el catálogo', async () => {
    await enviar(opinion({ rfc: RFC_B }));
    const propias = (await ver('/sat/imss')).body.clientes.filter((c) => c.rfc.startsWith('ZZT'));
    assert.deepStrictEqual(propias, [
      { rfc: RFC_A, nombre: 'zz_test_imss A', conOpinion: true },
      { rfc: RFC_B, nombre: '', conOpinion: true },
    ]);
  });

  test('exige sesión y permiso, y el contador solo ve a los clientes de su cartera', async () => {
    const [deA] = await historial(RFC_A);
    const [deB] = await historial(RFC_B);
    const rutas = ['/sat/imss', `/sat/imss/${RFC_A}`, `/sat/imss/opiniones/${deA.id}/pdf`];
    for (const ruta of rutas) {
      assert.strictEqual((await ver(ruta, null)).statusCode, 401, ruta);
      assert.strictEqual((await ver(ruta, tokenContador)).statusCode, 403, ruta);
    }
    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', 'contador')", [contador.id]);
    assert.deepStrictEqual((await ver('/sat/imss', tokenContador)).body.clientes, []);
    assert.deepStrictEqual((await ver(`/sat/imss/${RFC_A}`, tokenContador)).body.opiniones, []);
    assert.strictEqual((await ver(`/sat/imss/opiniones/${deA.id}/pdf`, tokenContador)).statusCode, 404);

    await query('INSERT INTO cliente_contador (cliente_id, usuario_id) VALUES (?, ?)', [clienteA, contador.id]);
    assert.deepStrictEqual((await ver('/sat/imss', tokenContador)).body.clientes.map((c) => c.rfc), [RFC_A]);
    assert.strictEqual((await ver(`/sat/imss/opiniones/${deA.id}/pdf`, tokenContador)).statusCode, 200);
    assert.strictEqual((await ver(`/sat/imss/opiniones/${deB.id}/pdf`, tokenContador)).statusCode, 404);
  });

  test('un RFC inválido da 400 y una opinión que no existe, 404', async () => {
    assert.strictEqual((await ver('/sat/imss/xx')).statusCode, 400);
    for (const id of ['0', 'abc', '999999999']) assert.strictEqual((await ver(`/sat/imss/opiniones/${id}/pdf`)).statusCode, 404, id);
  });

  test('no cambia el monitoreo del SAT', async () => {
    assert.strictEqual((await ver('/sat/resumen')).body.revisiones.some((r) => r.rfc.startsWith('ZZT')), false);
  });
});
