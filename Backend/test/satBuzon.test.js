const assert = require('node:assert');
const crypto = require('node:crypto');
const { describe, test, before, after } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const bitacora = require('../src/utils/bitacoraSeguridad');
const { detalleDeCuenta, resumenDeCuentas } = require('../src/models/PermisoModel');

/**
 * Buzón de e.firma de Monitoreo SAT (rebanada 133a): la PC del motor sube su llave pública con la clave del
 * programa y los usuarios con la sección «efirma» la consultan. Requiere MariaDB. Deja `sat_ajustes` como lo encontró.
 */

const CLAVE = 'zz_test_clave_sat_para_pruebas_0123456789';
const RUTA_SUBIR = '/sat/buzon/llave-publica';
const RUTA_LEER = '/sat/efirma/llave-publica';
const conClave = { 'X-Api-Key': CLAVE };

const generarPem = (bits) =>
  crypto
    .generateKeyPairSync('rsa', { modulusLength: bits })
    .publicKey.export({ type: 'spki', format: 'pem' });

let servidor;
let admin;
let contador;
let tokenAdmin;
let tokenContador;
let claveAnterior;
let llaveAnterior; // fila previa de sat_ajustes (o undefined si no había)
let pem3072;
let par3072;

const huellaDe = (pem) =>
  crypto.createHash('sha256').update(crypto.createPublicKey(pem).export({ type: 'spki', format: 'der' })).digest('hex');

const subir = (llave, cabeceras = conClave, token = null) =>
  peticion(servidor.puerto, 'PUT', RUTA_SUBIR, { llave_publica: llave }, token, cabeceras);
const leer = (token) => peticion(servidor.puerto, 'GET', RUTA_LEER, undefined, token);
const guardada = async () => (await query("SELECT valor FROM sat_ajustes WHERE clave = 'llave_publica_buzon'"))[0]?.valor;

before(async () => {
  claveAnterior = process.env.SAT_API_KEY;
  process.env.SAT_API_KEY = CLAVE;
  await prepararBaseDeDatos();
  llaveAnterior = await guardada();
  await query("DELETE FROM sat_ajustes WHERE clave = 'llave_publica_buzon'");
  servidor = await iniciarServidor();
  admin = await crearUsuarioDePrueba('administrador');
  contador = await crearUsuarioDePrueba('contador');
  tokenAdmin = await iniciarSesion(servidor.puerto, admin.correo, admin.password);
  tokenContador = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
  par3072 = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
  pem3072 = par3072.publicKey.export({ type: 'spki', format: 'pem' });
});

after(async () => {
  await servidor.cerrar();
  await query("DELETE FROM sat_ajustes WHERE clave = 'llave_publica_buzon'");
  if (llaveAnterior !== undefined) {
    await query("INSERT INTO sat_ajustes (clave, valor) VALUES ('llave_publica_buzon', ?)", [llaveAnterior]);
  }
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
  if (claveAnterior === undefined) delete process.env.SAT_API_KEY;
  else process.env.SAT_API_KEY = claveAnterior;
});

describe('Buzón SAT: subir la llave pública (solo con la clave del programa)', () => {
  test('sin cabecera o con clave errónea responde 401 y no guarda nada', async () => {
    assert.strictEqual((await subir(pem3072, {})).statusCode, 401);
    assert.strictEqual((await subir(pem3072, { 'X-Api-Key': `${CLAVE}x` })).statusCode, 401);
    assert.strictEqual(await guardada(), undefined);
  });

  test('una sesión, aunque sea de administrador, no sustituye a la clave', async () => {
    assert.strictEqual((await subir(pem3072, {}, tokenAdmin)).statusCode, 401);
    assert.strictEqual(await guardada(), undefined);
  });

  test('una llave RSA de 2048 bits se rechaza con 400', async () => {
    const r = await subir(generarPem(2048));
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, /3072/);
    assert.strictEqual(await guardada(), undefined);
  });

  test('un texto que no es una llave pública se rechaza con 400', async () => {
    assert.strictEqual((await subir('esto no es una llave')).statusCode, 400);
    assert.strictEqual((await subir(undefined)).statusCode, 400);
    assert.strictEqual(await guardada(), undefined);
  });

  test('una llave que no es RSA (EC) se rechaza con 400', async () => {
    const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ type: 'spki', format: 'pem' });
    assert.strictEqual((await subir(ec)).statusCode, 400);
  });

  test('una llave PRIVADA (PKCS#8) se rechaza con 400 y no se guarda', async () => {
    const privada = par3072.privateKey.export({ type: 'pkcs8', format: 'pem' });
    const r = await subir(privada);
    assert.strictEqual(r.statusCode, 400);
    assert.ok(!JSON.stringify(r.body).includes('PRIVATE KEY'));
    assert.strictEqual(await guardada(), undefined);
  });

  test('una llave pública PKCS#1 («BEGIN RSA PUBLIC KEY») se rechaza con 400', async () => {
    const pkcs1 = par3072.publicKey.export({ type: 'pkcs1', format: 'pem' });
    assert.match(pkcs1, /BEGIN RSA PUBLIC KEY/);
    assert.strictEqual((await subir(pkcs1)).statusCode, 400);
    assert.strictEqual(await guardada(), undefined);
  });

  test('un PEM con texto alrededor o con dos bloques se rechaza con 400', async () => {
    assert.strictEqual((await subir(`mi llave:\n${pem3072}\ngracias`)).statusCode, 400);
    assert.strictEqual((await subir(`${pem3072}${pem3072}`)).statusCode, 400);
    assert.strictEqual(await guardada(), undefined);
  });

  test('espacios y saltos de línea al inicio y al final se toleran y se guarda la forma normalizada', async () => {
    const r = await subir(`\n  ${pem3072}\n\n`);
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(await guardada(), pem3072);
    await query("DELETE FROM sat_ajustes WHERE clave = 'llave_publica_buzon'");
  });
});

describe('Buzón SAT: consultar la llave pública (sesión + sección efirma)', () => {
  test('sin llave subida responde 503 «El equipo del motor aún no está conectado»', async () => {
    const r = await leer(tokenAdmin);
    assert.strictEqual(r.statusCode, 503);
    assert.match(r.body.mensaje, /El equipo del motor aún no está conectado/);
  });

  test('una llave RSA de 3072 bits se guarda, se registra sin su contenido y el GET la devuelve', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    let r;
    try {
      r = await subir(pem3072);
    } finally {
      restaurar();
    }
    assert.strictEqual(r.statusCode, 200);
    const evento = lineas.map((l) => JSON.parse(l)).find((l) => l.evento === 'sat_llave_buzon_actualizada');
    assert.ok(evento);
    assert.strictEqual(evento.huella_nueva, huellaDe(pem3072));
    assert.strictEqual(evento.huella_anterior, null);
    assert.ok(!lineas.some((l) => l.includes('BEGIN PUBLIC KEY')));
    const g = await leer(tokenAdmin);
    assert.strictEqual(g.statusCode, 200);
    assert.strictEqual(g.body.llave_publica, pem3072);
  });

  test('subir otra llave reemplaza a la anterior (una sola fila) y la bitácora lleva las dos huellas, nunca el PEM', async () => {
    const otra = generarPem(3072);
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    try {
      assert.strictEqual((await subir(otra)).statusCode, 200);
    } finally {
      restaurar();
    }
    assert.strictEqual((await leer(tokenAdmin)).body.llave_publica, otra);
    const [{ n }] = await query("SELECT COUNT(*) n FROM sat_ajustes WHERE clave = 'llave_publica_buzon'");
    assert.strictEqual(Number(n), 1);
    const evento = lineas.map((l) => JSON.parse(l)).find((l) => l.evento === 'sat_llave_buzon_actualizada');
    assert.strictEqual(evento.huella_nueva, huellaDe(otra));
    assert.strictEqual(evento.huella_anterior, huellaDe(pem3072));
    assert.ok(!lineas.some((l) => l.includes('PUBLIC KEY')));
  });

  test('sin sesión da 401 (aunque lleve la clave del programa); un contador sin acceso al módulo recibe 403', async () => {
    assert.strictEqual((await leer(null)).statusCode, 401);
    const conSoloClave = await peticion(servidor.puerto, 'GET', RUTA_LEER, undefined, null, conClave);
    assert.strictEqual(conSoloClave.statusCode, 401);
    assert.strictEqual((await leer(tokenContador)).statusCode, 403);
  });

  test('un contador con el módulo tiene «efirma» por omisión (200) y una excepción «sin acceso» se lo quita (403)', async () => {
    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', 'contador')", [contador.id]);
    assert.strictEqual((await leer(tokenContador)).statusCode, 200);
    await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'sat', 'efirma', 'sin_acceso')", [contador.id]);
    assert.strictEqual((await leer(tokenContador)).statusCode, 403);
  });
});

describe('Buzón SAT: «Registrar e.firma» exige tener Monitoreo SAT', () => {
  test('un contador con solo «monitoreo = sin acceso» guardado no entra al módulo ni a la llave; al quitar la excepción vuelve', async () => {
    const otro = await crearUsuarioDePrueba('contador');
    const token = await iniciarSesion(servidor.puerto, otro.correo, otro.password);
    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', 'contador')", [otro.id]);
    assert.strictEqual((await leer(token)).statusCode, 200);

    await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'sat', 'monitoreo', 'sin_acceso')", [otro.id]);
    assert.strictEqual((await leer(token)).statusCode, 403);
    const { modulos } = await detalleDeCuenta({ id: otro.id, rol: 'contador' });
    const sat = modulos.find((m) => m.modulo === 'sat');
    assert.strictEqual(sat.tieneAcceso, false);
    assert.ok(sat.secciones.every((s) => s.nivel === 'sin_acceso'));
    const resumen = (await resumenDeCuentas()).find((c) => c.id === otro.id);
    assert.ok(!resumen.modulos.some((m) => m.modulo === 'sat'));

    await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'sat'", [otro.id]);
    assert.strictEqual((await leer(token)).statusCode, 200);
  });
});
