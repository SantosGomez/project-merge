const assert = require('node:assert');
const crypto = require('node:crypto');
const { describe, test, before, beforeEach, afterEach, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearClienteDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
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
let ordenAnterior; // registrar una e.firma crea la orden de descarga (rebanada 174): se repone la que había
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
  await query("DELETE FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
  await query("UPDATE clientes SET rfc = NULL WHERE rfc LIKE 'ZZT%'");
  llaveAnterior = await guardada();
  ordenAnterior = (await query("SELECT valor FROM sat_ajustes WHERE clave = 'orden_descarga'"))[0];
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
  await query("DELETE FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
  await query("DELETE FROM sat_ajustes WHERE clave = 'orden_descarga'");
  if (ordenAnterior) await query("INSERT INTO sat_ajustes (clave, valor) VALUES ('orden_descarga', ?)", [ordenAnterior.valor]);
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

describe('Buzón SAT: subir, consultar y cancelar solicitudes de e.firma', () => {
  const RUTA = '/sat/efirma/solicitudes';
  const RFC = 'ZZT010101AA1'; // RFC del certificado vigente de prueba (vence en 2036)
  const RFC_VENCIDA = 'ZZT010101AA2'; // certificado ya vencido
  // Certificados públicos de prueba (DER en base64, sin llave privada), generados con openssl para estas pruebas:
  // titular `ZZT010101AA1` con vigencia hasta 2036-01-01 y `ZZT010101AA2`, vencido el 2024-01-01.
  const cerVigente = Buffer.from(
    'MIIDdzCCAl+gAwIBAgIUUeJClsnxQ9Cni8InILfdJR2QvFowDQYJKoZIhvcNAQELBQAwSzEdMBsGA1UEAwwUWlogVEVTVCBaWlQwMTAxMDFBQTExKjAoBgNVBC0MIVpaVDAxMDEwMUFBMSAvIFpaVFgwMTAxMDFIREZBQUEwMDAeFw0yNjAxMDEwMDAwMDBaFw0zNjAxMDEwMDAwMDBaMEsxHTAbBgNVBAMMFFpaIFRFU1QgWlpUMDEwMTAxQUExMSowKAYDVQQtDCFaWlQwMTAxMDFBQTEgLyBaWlRYMDEwMTAxSERGQUFBMDAwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCpFBYykEtqnJ6LcJ5O11BWJivv1Hhh0dOoSKgLV76VeUFQoHn3MN8UVY3s90d2+JLHiQeth5v+20Z2v9rLu8kGCnW5+mZIfDeLjk/c2WZD0yIYzhUl+TJzA0JTDAgk8w+Gp2py9ZxuwmjU4j6GBOv+iNe5EB/PV3quuiWpBKlycL5P/1jk+VT7+jdpnDpR5tJkIbq85dS1ce31enE7PcwC9jrNXvbVhDxXRw21rzXaCWN5yB8sZu6anhUhfyGj4oi80HF8q+Rli1S4KbFkvmyMIpQIIrTIvnslLBgppGTkdMZ++4aglBwaZt2ylgaXStAJCtbGXNRNl4v3RYTB5RnBAgMBAAGjUzBRMB0GA1UdDgQWBBQwkwBkw/dozPiXD95PDYD7gxUSRzAfBgNVHSMEGDAWgBQwkwBkw/dozPiXD95PDYD7gxUSRzAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3DQEBCwUAA4IBAQAHFTvMw6HW7YOWDkdyjwQZapg03af1YtiT6ce9S9qQ/3/DYM2lNfgWwhdAMkFE/RPrVNk1Yp5SEhOLpnLYItHrGVQv9+B2aSGhYM9Ln9KeUIlEl9Mw6O9IK/UOcCteTF+mkasMVsbWz4+YPq3VVoISc7sgGPMy0vGNvb8Q7EUsXQrFGwRTlxIkmyGfCHZD5NH9IXjFc9IlLfdQQEJGxwPsmwJNdXrI+aRo/CIbm00SHbZvGyqMWLb/bXobo0J1AHX15bdSGW62YfUMPxze7jO3ppsac7qB4DUUAXCPckdhUeKPZhTjBUftyEN1/B5REcdqtYiaMiL1In9P/hFh0s2l',
    'base64'
  );
  const cerVencida = Buffer.from(
    'MIIDdzCCAl+gAwIBAgIUaQEA1ZKHZsJXtPajpEowtRhmNwowDQYJKoZIhvcNAQELBQAwSzEdMBsGA1UEAwwUWlogVEVTVCBaWlQwMTAxMDFBQTIxKjAoBgNVBC0MIVpaVDAxMDEwMUFBMiAvIFpaVFgwMTAxMDFIREZBQUEwMDAeFw0yMDAxMDEwMDAwMDBaFw0yNDAxMDEwMDAwMDBaMEsxHTAbBgNVBAMMFFpaIFRFU1QgWlpUMDEwMTAxQUEyMSowKAYDVQQtDCFaWlQwMTAxMDFBQTIgLyBaWlRYMDEwMTAxSERGQUFBMDAwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCaj8beTtlxp4PF22NaRxz4Cmm5EO3CiRnDQCp8hFpa6L5fTVQ7lDJpQrAalrPFHT7BcPXWwzX3evuhTV9YBlMcPqSw3ntblppoc6Euaaql/VDKbHQv7ZJxo/AJ3CBPmkZm8F9XHKU/c+fuSA+IJQ1drQ2Oy8gyVOXjfFYscl9qWPu0mBVwsdu2pPPdWdUddU8VRcKEeX1PJeDYbmiVrB+hgqyTEaB+BsIrxtwCM7MQKXOs9rOrkmGDYBNb4oOiAxjIuWCqlC8WjczU+w3uZPhE9EnJoaETGujCcMzphMGjCxIqoI2mVntmQGIBRdYha5ulEVyvcfrNB+vnGHjZxTZrAgMBAAGjUzBRMB0GA1UdDgQWBBTdnOtqvl9p3TSDNLzmMix0Yg6XNjAfBgNVHSMEGDAWgBTdnOtqvl9p3TSDNLzmMix0Yg6XNjAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3DQEBCwUAA4IBAQCS+7ZA2OCJLSHLFphYXbSfPkQnNJM6QZljvBfh3/trJAfeJw27joB9fQPljW/H4x2OR0X9dtz318xfwSDqR9xqRPTVT9jy65YDZodjHvndgquz59WqfRG/SB9vW4v6HBJ7xJrd/1J47piLlwd2DPvoNWX8Yorb9a/bO8M1ugq+vckF2XU6PoF6vGSe0uPMP/2bdQ5pl0RHr49kV0y1NxowAByMq20yQF8uiidmF/qV/Hjnp7QumqAytYJEr8idZ/5GRHMJ7GMxVNKSvCgUWAi7aY7s3G91liCqQK0bTKAYDJes32a4YpZQb9cBEmZ8UHBEq6fHkaQoyRfyeYjV1ykv',
    'base64'
  );
  // Titular con un valor en 2.5.4.45 que no tiene forma de RFC ("NO ES RFC ZZT"), y otro con dos valores (ZZT010101AA1 y ZZT010101AA3).
  const cerRfcBasura = Buffer.from(
    'MIIDNTCCAh2gAwIBAgIUY+zkvHS0MfmJAsM7OZqPBYli1pkwDQYJKoZIhvcNAQELBQAwKjEQMA4GA1UEAwwHWlogVEVTVDEWMBQGA1UELQwNTk8gRVMgUkZDIFpaVDAeFw0yNjEyMTgyMjE0MjhaFw0zNjEyMTUyMjE0MjhaMCoxEDAOBgNVBAMMB1paIFRFU1QxFjAUBgNVBC0MDU5PIEVTIFJGQyBaWlQwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQDWVAN2QprU7oCvMyAG9Hd4xsimGMB8iMH07QNmxn31CmhgDtt7wJUy+WJsd17KvduVT0nTLmVOG2z2YpQXjGhqUk68OyszPxeDJtf1diLBAeLlGZsB6RseTU+Su4DJtusi+33SeZ2J5T9JQpxx00DOrj5vM5BguDtxJk2Mjlpc9mN3Z1u46AIRgzOQGMKQg6l1wZfuUF+vdbH8eC4j0UPU6rPlpxcw5zYbOkIaMA4w2+Dz2z1yVn3q4w/n19IFtvIMPMKbv50Ph0bPXInoA9581vBlugNHKvaKlnt/3wjgn1GKUK/eAOI0NeKwU+VOC3cn6Sr+fh6t115KkMpzUyfjAgMBAAGjUzBRMB0GA1UdDgQWBBQOs/FnaZUtiPh+swihqSKP+ieJsjAfBgNVHSMEGDAWgBQOs/FnaZUtiPh+swihqSKP+ieJsjAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3DQEBCwUAA4IBAQC+MNlDJIqS8+dKO8SfZYMib+sV9LjD2BLer8uosk25JF5GUnjKNCQ2Bdu54klWZGokcMLOdMOZ1tOQJ9CMLzTrj/5zBzs4EGQn/rYC6gTDZi/YaCzP5ZF/2B9DcIyGQ5j9gZwegx54w9kxRtDDDITwKeGj1l9HHgT+vScs7Q+s5lRdERGMJbzqGtunGh5mTpCcd4gofj7pEkTO5wKfuBJAVb/yYPKyx15nD2VjaxV2NNsejVP84bxt2CkqMf/uuR+eLv25I1HlKyE9ivV7goe6j/JU6yjHOx4epp8u4sLnPXkpAuSlYM3uK8tCP7ljh4DO2kB/+qfw6yqtu85G3Mdn',
    'base64'
  );
  const cerDosRfc = Buffer.from(
    'MIIDYTCCAkmgAwIBAgIUEBY96TkEGmqFMyG1FUOKovWhFUUwDQYJKoZIhvcNAQELBQAwQDEQMA4GA1UEAwwHWlogVEVTVDEVMBMGA1UELQwMWlpUMDEwMTAxQUExMRUwEwYDVQQtDAxaWlQwMTAxMDFBQTMwHhcNMjYxMjE4MjIxNDI5WhcNMzYxMjE1MjIxNDI5WjBAMRAwDgYDVQQDDAdaWiBURVNUMRUwEwYDVQQtDAxaWlQwMTAxMDFBQTExFTATBgNVBC0MDFpaVDAxMDEwMUFBMzCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAN5Rg2VbU84znRXXOVudcPtoyAktWw9ffAhRvd/LAXFiDo/tUqsEhiVofq6iU2l4u9HI9sU8myA4zEU7KqHYGFPD7AkqBebCmHYuDkMymylFk8DVznVv24IAXC4M22tD8aPXaojc5g7f6fxk2OJHV0mZFtZ8P8jwxspCMo5vInaO6hqm+2o/cdsmnxt34vhkPItseVZfowuzJUpXmNNwrKgyjP+51ZoZaetmtzEBC2DulbfxgZqi+2sOhP7spjYvxWMm6oDaO1eNBgKAPmwg7vCDBeLSU2D/FpUL60SsAWBYHKkqtmRcpEsoNyth+k4ViseshWK4dN4gaIha4LIWnPcCAwEAAaNTMFEwHQYDVR0OBBYEFB+hnVCu5cM6LomgglSDarVtsKF+MB8GA1UdIwQYMBaAFB+hnVCu5cM6LomgglSDarVtsKF+MA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAKbkBofJMKZ776x/FRj2dlGN0eLlYLQA8iJrfuNA2fH4/091jZcsI9gtHDGYXAnPuXocRzFdufE1oEWUiQi0c27zTiDPOwO1OSMqLso8T2OE+GpFVKtFMvpDf4ZyqGDz1aKb41N/e4t5douydSDa+m96Zsl4CnZwuWof8WdWVH6BkWOfFCRelrYJRcMzTPcW3/hpOKEvWs1kVuNgmBfMF/zw87UA4/DcVc5TXPh4PsbRcmxYg3JFJQmyhzW2Cyruyj0aCrngiZDLe4+RvC3JHwBaHHTx4y9RUhdcVxaVGb4DChte785PNnfGS2yhp5ZJ198hdJspXACWvk+auUT+W54=',
    'base64'
  );
  const b64 = (n) => crypto.randomBytes(n).toString('base64');
  const cuerpo = (cambios = {}) => ({
    cer_b64: cerVigente.toString('base64'),
    llave_cifrada: b64(384),
    iv: b64(12),
    paquete_cifrado: b64(300),
    ...cambios,
  });
  const subirSolicitud = (token, datos) => peticion(servidor.puerto, 'POST', RUTA, datos, token);
  const listar = (token) => peticion(servidor.puerto, 'GET', RUTA, undefined, token);
  const cancelar = (token, id) => peticion(servidor.puerto, 'DELETE', `${RUTA}/${id}`, undefined, token);
  const filaDe = async (id) => (await query('SELECT * FROM sat_solicitudes_efirma WHERE id = ?', [id]))[0];
  const ponerRfc = (clienteId, rfc) => query('UPDATE clientes SET rfc = ? WHERE id = ?', [rfc, clienteId]);

  let conta;
  let otroConta;
  let tokenConta;
  let tokenOtro;
  let cliente;

  before(async () => {
    conta = await crearUsuarioDePrueba('contador');
    otroConta = await crearUsuarioDePrueba('contador');
    for (const u of [conta, otroConta]) {
      await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', 'contador')", [u.id]);
    }
    tokenConta = await iniciarSesion(servidor.puerto, conta.correo, conta.password);
    tokenOtro = await iniciarSesion(servidor.puerto, otroConta.correo, otroConta.password);
    cliente = await crearClienteDePrueba(conta.id);
    await ponerRfc(cliente.id, RFC);
  });

  beforeEach(async () => {
    await query("DELETE FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
  });

  test('sin sesión da 401', async () => {
    assert.strictEqual((await subirSolicitud(null, cuerpo())).statusCode, 401);
    assert.strictEqual((await listar(null)).statusCode, 401);
    assert.strictEqual((await cancelar(null, 1)).statusCode, 401);
  });

  test('un contador sube la e.firma de un cliente de su cartera: 201, el servidor lee RFC y vigencia del .cer y la bitácora no lleva contenido', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    let r;
    const datos = cuerpo();
    try {
      r = await subirSolicitud(tokenConta, datos);
    } finally {
      restaurar();
    }
    assert.strictEqual(r.statusCode, 201);
    assert.strictEqual(r.body.rfc, RFC);
    assert.strictEqual(r.body.nombre_cliente, cliente.nombre);
    assert.strictEqual(r.body.vence_efirma, '2036-01-01');
    assert.strictEqual(r.body.estado, 'pendiente');
    assert.ok(Number.isInteger(r.body.id));
    assert.ok(!('paquete_cifrado' in r.body) && !('llave_cifrada' in r.body) && !('cer' in r.body));
    const fila = await filaDe(r.body.id);
    assert.strictEqual(fila.usuario_id, conta.id);
    assert.strictEqual(fila.cliente_id, cliente.id);
    assert.ok(Buffer.compare(fila.cer, cerVigente) === 0);
    assert.strictEqual(fila.paquete_cifrado.toString('base64'), datos.paquete_cifrado);
    const evento = lineas.map((l) => JSON.parse(l)).find((l) => l.evento === 'sat_efirma_solicitada');
    assert.ok(evento);
    assert.strictEqual(evento.rfc, RFC);
    assert.ok(!lineas.some((l) => l.includes(datos.paquete_cifrado) || l.includes(datos.llave_cifrada) || l.includes(datos.cer_b64)));
  });

  test('un .cer inválido, o campos que no son base64 o con tamaños que no corresponden, dan 400', async () => {
    const malos = [
      cuerpo({ cer_b64: Buffer.from('esto no es un certificado').toString('base64') }),
      cuerpo({ cer_b64: undefined }),
      cuerpo({ cer_b64: '' }),
      cuerpo({ llave_cifrada: '***' }),
      cuerpo({ llave_cifrada: b64(100) }),
      cuerpo({ iv: b64(16) }),
      cuerpo({ iv: undefined }),
      cuerpo({ paquete_cifrado: '' }),
      cuerpo({ paquete_cifrado: 'no es base64!!' }),
    ];
    for (const datos of malos) {
      const r = await subirSolicitud(tokenConta, datos);
      assert.strictEqual(r.statusCode, 400, JSON.stringify(r.body));
      assert.ok(r.body.mensaje);
    }
    const [{ n }] = await query("SELECT COUNT(*) n FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
    assert.strictEqual(Number(n), 0);
  });

  test('una e.firma vencida se rechaza con 400 y mensaje claro', async () => {
    const r = await subirSolicitud(tokenConta, cuerpo({ cer_b64: cerVencida.toString('base64') }));
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, /vencid/i);
  });

  test('un RFC que no es de un cliente activo del catálogo pide elegir cliente (422 RFC_SIN_CLIENTE)', async () => {
    await ponerRfc(cliente.id, null);
    try {
      const sinCliente = await subirSolicitud(tokenConta, cuerpo());
      assert.strictEqual(sinCliente.statusCode, 422);
      assert.strictEqual(sinCliente.body.codigo, 'RFC_SIN_CLIENTE');
      await ponerRfc(cliente.id, RFC);
      await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
      assert.strictEqual((await subirSolicitud(tokenConta, cuerpo())).statusCode, 422);
    } finally {
      await query('UPDATE clientes SET activo = 1 WHERE id = ?', [cliente.id]);
      await ponerRfc(cliente.id, RFC);
    }
  });

  test('un cliente fuera de la cartera del contador da 403; el administrador sí puede con cualquier cliente', async () => {
    const r = await subirSolicitud(tokenOtro, cuerpo());
    assert.strictEqual(r.statusCode, 403);
    assert.match(r.body.mensaje, /cartera/i);
    assert.strictEqual((await subirSolicitud(tokenAdmin, cuerpo())).statusCode, 201);
  });

  test('un .cer con RFC sin forma válida, o con más de un RFC, se rechaza con 400', async () => {
    for (const cer of [cerRfcBasura, cerDosRfc]) {
      const r = await subirSolicitud(tokenConta, cuerpo({ cer_b64: cer.toString('base64') }));
      assert.strictEqual(r.statusCode, 400, JSON.stringify(r.body));
      assert.match(r.body.mensaje, /RFC/);
    }
    const [{ n }] = await query("SELECT COUNT(*) n FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
    assert.strictEqual(Number(n), 0);
  });

  test('envíos simultáneos del mismo RFC: uno da 201, los demás 409, y queda una sola fila', async () => {
    const respuestas = await Promise.all(Array.from({ length: 6 }, () => subirSolicitud(tokenConta, cuerpo())));
    assert.deepStrictEqual(respuestas.map((r) => r.statusCode).sort(), [201, 409, 409, 409, 409, 409]);
    const [{ n }] = await query("SELECT COUNT(*) n FROM sat_solicitudes_efirma WHERE rfc = ? AND estado = 'pendiente'", [RFC]);
    assert.strictEqual(Number(n), 1);
  });

  test('con dos clientes del mismo RFC se usa el activo aunque el inactivo tenga el id menor', async () => {
    const activo = await crearClienteDePrueba(conta.id);
    await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
    await ponerRfc(activo.id, RFC);
    try {
      const r = await subirSolicitud(tokenConta, cuerpo());
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual((await filaDe(r.body.id)).cliente_id, activo.id);
    } finally {
      await ponerRfc(activo.id, null);
      await query('UPDATE clientes SET activo = 1 WHERE id = ?', [cliente.id]);
    }
  });

  test('la clave del programa no sustituye a la sesión en el POST ni en el GET de solicitudes', async () => {
    const r1 = await peticion(servidor.puerto, 'POST', RUTA, cuerpo(), null, conClave);
    const r2 = await peticion(servidor.puerto, 'GET', RUTA, undefined, null, conClave);
    assert.strictEqual(r1.statusCode, 401);
    assert.strictEqual(r2.statusCode, 401);
    const [{ n }] = await query("SELECT COUNT(*) n FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
    assert.strictEqual(Number(n), 0);
  });

  test('un contador con la fila de sat pero sin Monitoreo recibe 403 en el POST', async () => {
    await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'sat', 'monitoreo', 'sin_acceso')", [conta.id]);
    try {
      const r = await subirSolicitud(tokenConta, cuerpo());
      assert.strictEqual(r.statusCode, 403);
      const [{ n }] = await query("SELECT COUNT(*) n FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
      assert.strictEqual(Number(n), 0);
    } finally {
      await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'sat'", [conta.id]);
    }
  });

  test('un paquete cifrado de más de 64 KB se rechaza con 413', async () => {
    const r = await subirSolicitud(tokenConta, cuerpo({ paquete_cifrado: b64(64 * 1024 + 1) }));
    assert.strictEqual(r.statusCode, 413);
    assert.strictEqual((await subirSolicitud(tokenConta, cuerpo({ paquete_cifrado: b64(64 * 1024) }))).statusCode, 201);
  });

  test('una segunda solicitud pendiente del mismo RFC da 409', async () => {
    assert.strictEqual((await subirSolicitud(tokenConta, cuerpo())).statusCode, 201);
    const r = await subirSolicitud(tokenConta, cuerpo());
    assert.strictEqual(r.statusCode, 409);
    assert.match(r.body.mensaje, /pendiente/i);
  });

  test('el contador lista solo las suyas y el administrador todas, sin .cer ni campos cifrados', async () => {
    const mia = (await subirSolicitud(tokenConta, cuerpo())).body;
    const clienteOtro = await crearClienteDePrueba(otroConta.id);
    await ponerRfc(clienteOtro.id, RFC_VENCIDA);
    // La solicitud de otro contador se inserta directo: el certificado vencido no pasaría por la API.
    const ajena = await query(
      "INSERT INTO sat_solicitudes_efirma (rfc, cliente_id, usuario_id, nombre_cliente, vence_efirma, cer, llave_cifrada, iv, paquete_cifrado) VALUES (?, ?, ?, ?, '2036-01-01', ?, ?, ?, ?)",
      [RFC_VENCIDA, clienteOtro.id, otroConta.id, clienteOtro.nombre, cerVigente, Buffer.alloc(384), Buffer.alloc(12), Buffer.alloc(10)]
    );
    const propias = await listar(tokenConta);
    assert.strictEqual(propias.statusCode, 200);
    assert.deepStrictEqual(propias.body.map((s) => s.id), [mia.id]);
    const todas = await listar(tokenAdmin);
    const ids = todas.body.map((s) => s.id);
    assert.ok(ids.includes(mia.id) && ids.includes(ajena.insertId));
    for (const s of [...propias.body, ...todas.body]) {
      for (const campo of ['cer', 'llave_cifrada', 'iv', 'paquete_cifrado']) assert.ok(!(campo in s), campo);
      assert.ok(['id', 'rfc', 'nombre_cliente', 'vence_efirma', 'estado', 'mensaje', 'creado_en', 'procesado_en'].every((c) => c in s));
    }
  });

  test('cancelar: solo una pendiente, solo quien la subió o el administrador; la fila se borra', async () => {
    const id = (await subirSolicitud(tokenConta, cuerpo())).body.id;
    assert.strictEqual((await cancelar(tokenOtro, id)).statusCode, 403);
    assert.ok(await filaDe(id));
    assert.strictEqual((await cancelar(tokenConta, id)).statusCode, 200);
    assert.strictEqual(await filaDe(id), undefined);
    assert.strictEqual((await cancelar(tokenConta, id)).statusCode, 404);

    const otra = (await subirSolicitud(tokenConta, cuerpo())).body.id;
    assert.strictEqual((await cancelar(tokenAdmin, otra)).statusCode, 200);

    const procesada = (await subirSolicitud(tokenConta, cuerpo())).body.id;
    await query("UPDATE sat_solicitudes_efirma SET estado = 'registrado' WHERE id = ?", [procesada]);
    const r = await cancelar(tokenConta, procesada);
    assert.strictEqual(r.statusCode, 409);
    assert.ok(await filaDe(procesada));
  });

  test('cancelar queda en la bitácora sin contenido cifrado', async () => {
    const id = (await subirSolicitud(tokenConta, cuerpo())).body.id;
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    try {
      await cancelar(tokenConta, id);
    } finally {
      restaurar();
    }
    const evento = lineas.map((l) => JSON.parse(l)).find((l) => l.evento === 'sat_efirma_cancelada');
    assert.ok(evento);
    assert.strictEqual(evento.rfc, RFC);
  });

  test('una pendiente con más de 7 días pasa a «vencida» al consultar, sin .cer ni paquete, y ya no bloquea una nueva', async () => {
    const id = (await subirSolicitud(tokenConta, cuerpo())).body.id;
    await query('UPDATE sat_solicitudes_efirma SET creado_en = DATE_SUB(NOW(), INTERVAL 8 DAY) WHERE id = ?', [id]);
    const lista = await listar(tokenConta);
    const vieja = lista.body.find((s) => s.id === id);
    assert.strictEqual(vieja.estado, 'vencida');
    const fila = await filaDe(id);
    assert.strictEqual(fila.cer, null);
    assert.strictEqual(fila.llave_cifrada, null);
    assert.strictEqual(fila.iv, null);
    assert.strictEqual(fila.paquete_cifrado, null);

    const otra = await query("INSERT INTO sat_solicitudes_efirma (rfc, cliente_id, usuario_id, nombre_cliente, cer, llave_cifrada, iv, paquete_cifrado, creado_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?, DATE_SUB(NOW(), INTERVAL 9 DAY))", [RFC, cliente.id, conta.id, cliente.nombre, cerVigente, Buffer.alloc(384), Buffer.alloc(12), Buffer.alloc(10)]);
    assert.strictEqual((await subirSolicitud(tokenConta, cuerpo())).statusCode, 201);
    assert.strictEqual((await filaDe(otra.insertId)).estado, 'vencida');
    assert.strictEqual((await cancelar(tokenConta, otra.insertId)).statusCode, 409);
  });

  // Rebanada 135: registrar la e.firma de un cliente que aún no tiene RFC en el catálogo.
  describe('elegir el cliente cuando el RFC del .cer no está en el catálogo', () => {
    const rfcDe = async (id) => (await query('SELECT rfc FROM clientes WHERE id = ?', [id]))[0].rfc;
    const totalSolicitudes = async () => Number((await query("SELECT COUNT(*) n FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'"))[0].n);
    const capturarBitacora = async (accion) => {
      const lineas = [];
      const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
      let r;
      try {
        r = await accion();
      } finally {
        restaurar();
      }
      return { r, eventos: lineas.map((l) => JSON.parse(l)), lineas };
    };
    let libre; // cliente de la cartera de `conta` sin RFC
    let libre2;

    beforeEach(async () => {
      await query("UPDATE clientes SET rfc = NULL WHERE nombre LIKE 'zz_test_cliente_%'");
      libre = await crearClienteDePrueba(conta.id);
      libre2 = await crearClienteDePrueba(conta.id);
    });

    afterEach(async () => {
      await query("UPDATE clientes SET rfc = NULL WHERE nombre LIKE 'zz_test_cliente_%'");
      await query('UPDATE clientes SET activo = 1 WHERE id = ?', [cliente.id]);
      await ponerRfc(cliente.id, RFC);
    });

    test('sin cliente_id y sin cliente con ese RFC responde 422 RFC_SIN_CLIENTE con RFC y titular, sin guardar nada', async () => {
      const r = await subirSolicitud(tokenConta, cuerpo());
      assert.strictEqual(r.statusCode, 422);
      assert.strictEqual(r.body.codigo, 'RFC_SIN_CLIENTE');
      assert.strictEqual(r.body.rfc, RFC);
      assert.strictEqual(r.body.titular, 'ZZ TEST ZZT010101AA1');
      assert.ok(r.body.mensaje);
      assert.strictEqual(await totalSolicitudes(), 0);
      assert.strictEqual(await rfcDe(libre.id), null);
    });

    test('un RFC que solo tiene un cliente inactivo también pide elegir cliente (422)', async () => {
      await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
      await ponerRfc(cliente.id, RFC);
      const r = await subirSolicitud(tokenConta, cuerpo());
      assert.strictEqual(r.statusCode, 422);
      assert.strictEqual(r.body.codigo, 'RFC_SIN_CLIENTE');
    });

    test('con cliente_id de un cliente sin RFC: 201, se guarda el RFC del .cer en el cliente y se registra en la bitácora', async () => {
      const datos = cuerpo({ cliente_id: libre.id });
      const { r, eventos, lineas } = await capturarBitacora(() => subirSolicitud(tokenConta, datos));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.rfc_completado, true);
      assert.strictEqual(r.body.nombre_cliente, libre.nombre);
      assert.strictEqual(await rfcDe(libre.id), RFC);
      assert.strictEqual((await query('SELECT tipo_persona FROM clientes WHERE id = ?', [libre.id]))[0].tipo_persona, 'moral');
      const fila = await filaDe(r.body.id);
      assert.strictEqual(fila.cliente_id, libre.id);
      assert.strictEqual(fila.nombre_cliente, libre.nombre);
      const evento = eventos.find((e) => e.evento === 'sat_cliente_rfc_completado');
      assert.ok(evento);
      assert.strictEqual(evento.cliente_id, libre.id);
      assert.strictEqual(evento.rfc, RFC);
      assert.ok(!lineas.some((l) => l.includes(datos.paquete_cifrado) || l.includes(datos.llave_cifrada) || l.includes(datos.cer_b64)));
    });

    test('tras completar el RFC, el siguiente envío sin cliente_id ya encuentra al cliente (igual que antes)', async () => {
      assert.strictEqual((await subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id }))).statusCode, 201);
      await query("DELETE FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
      const r = await subirSolicitud(tokenConta, cuerpo());
      assert.strictEqual(r.statusCode, 201);
      assert.strictEqual(r.body.rfc_completado, false);
      assert.strictEqual(r.body.nombre_cliente, libre.nombre);
    });

    test('sin cliente_id y con el RFC en un cliente activo: igual que antes, con rfc_completado en falso y sin evento de RFC', async () => {
      await ponerRfc(cliente.id, RFC);
      const { r, eventos } = await capturarBitacora(() => subirSolicitud(tokenConta, cuerpo()));
      assert.strictEqual(r.statusCode, 201);
      assert.strictEqual(r.body.rfc_completado, false);
      assert.strictEqual(r.body.nombre_cliente, cliente.nombre);
      assert.ok(!eventos.some((e) => e.evento === 'sat_cliente_rfc_completado'));
    });

    test('con cliente_id de un cliente que ya tiene ese mismo RFC (aunque escrito en minúsculas y con espacios) se usa normal', async () => {
      await ponerRfc(libre.id, 'zzt010101 aa1');
      await ponerRfc(cliente.id, null);
      const { r, eventos } = await capturarBitacora(() => subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id })));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.rfc_completado, false);
      assert.ok(!eventos.some((e) => e.evento === 'sat_cliente_rfc_completado'));
      assert.strictEqual(await rfcDe(libre.id), 'zzt010101 aa1');
    });

    test('sin cliente_id encuentra al cliente aunque su RFC esté en minúsculas o con espacios', async () => {
      await ponerRfc(cliente.id, ' zzt010101aa1');
      const r = await subirSolicitud(tokenConta, cuerpo());
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.nombre_cliente, cliente.nombre);
    });

    test('con cliente_id de un cliente con otro RFC: 409 que lo dice y no cambia nada', async () => {
      await ponerRfc(libre.id, RFC_VENCIDA);
      await ponerRfc(cliente.id, null);
      const r = await subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id }));
      assert.strictEqual(r.statusCode, 409);
      assert.match(r.body.mensaje, /Ese cliente ya tiene otro RFC \(ZZT010101AA2\)/);
      assert.strictEqual(await rfcDe(libre.id), RFC_VENCIDA);
      assert.strictEqual(await totalSolicitudes(), 0);
    });

    test('si otro cliente (activo o no) ya tiene el RFC del .cer: 409 y el elegido sigue sin RFC', async () => {
      await ponerRfc(cliente.id, RFC);
      const r1 = await subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id }));
      assert.strictEqual(r1.statusCode, 409);
      assert.match(r1.body.mensaje, /otro cliente/i);
      await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
      await ponerRfc(cliente.id, ' zzt010101aa1');
      const r2 = await subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id }));
      assert.strictEqual(r2.statusCode, 409);
      assert.strictEqual(await rfcDe(libre.id), null);
      assert.strictEqual(await totalSolicitudes(), 0);
    });

    test('un cliente fuera de la cartera, inexistente o inactivo da 403 y no escribe; un cliente_id mal formado da 400', async () => {
      const ajeno = await crearClienteDePrueba(otroConta.id);
      const inactivo = await crearClienteDePrueba(conta.id, { activo: false });
      for (const id of [ajeno.id, inactivo.id, 2147483000]) {
        const r = await subirSolicitud(tokenConta, cuerpo({ cliente_id: id }));
        assert.strictEqual(r.statusCode, 403, JSON.stringify(r.body));
        assert.ok(r.body.mensaje);
      }
      for (const id of ['abc', 0, -3, 1.5, {}, [libre.id]]) {
        assert.strictEqual((await subirSolicitud(tokenConta, cuerpo({ cliente_id: id }))).statusCode, 400);
      }
      assert.strictEqual(await rfcDe(ajeno.id), null);
      assert.strictEqual(await rfcDe(inactivo.id), null);
      assert.strictEqual(await totalSolicitudes(), 0);
    });

    test('el administrador puede elegir cualquier cliente activo', async () => {
      const ajeno = await crearClienteDePrueba(otroConta.id);
      const r = await subirSolicitud(tokenAdmin, cuerpo({ cliente_id: ajeno.id }));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.rfc_completado, true);
      assert.strictEqual(await rfcDe(ajeno.id), RFC);
    });

    test('con una pendiente de ese RFC: 409 y el RFC del cliente elegido no se queda a medias', async () => {
      await query(
        "INSERT INTO sat_solicitudes_efirma (rfc, cliente_id, usuario_id, nombre_cliente, cer, llave_cifrada, iv, paquete_cifrado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [RFC, cliente.id, conta.id, cliente.nombre, cerVigente, Buffer.alloc(384), Buffer.alloc(12), Buffer.alloc(10)]
      );
      await ponerRfc(cliente.id, null);
      const r = await subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id }));
      assert.strictEqual(r.statusCode, 409);
      assert.match(r.body.mensaje, /pendiente/i);
      assert.strictEqual(await rfcDe(libre.id), null);
      assert.strictEqual(await totalSolicitudes(), 1);
    });

    test('envíos simultáneos con el mismo cliente sin RFC: uno da 201, los demás 409, una fila y el RFC guardado una vez', async () => {
      const respuestas = await Promise.all(Array.from({ length: 6 }, () => subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id }))));
      assert.deepStrictEqual(respuestas.map((r) => r.statusCode).sort(), [201, 409, 409, 409, 409, 409]);
      assert.strictEqual(await totalSolicitudes(), 1);
      assert.strictEqual(await rfcDe(libre.id), RFC);
    });

    test('envíos simultáneos con dos clientes sin RFC distintos: solo uno se queda con el RFC', async () => {
      const [a, b] = await Promise.all([
        subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id })),
        subirSolicitud(tokenConta, cuerpo({ cliente_id: libre2.id })),
      ]);
      assert.deepStrictEqual([a.statusCode, b.statusCode].sort(), [201, 409]);
      const [{ n }] = await query('SELECT COUNT(*) n FROM clientes WHERE id IN (?, ?) AND rfc = ?', [libre.id, libre2.id, RFC]);
      assert.strictEqual(Number(n), 1);
      assert.strictEqual(await totalSolicitudes(), 1);
    });

    test('un RFC que solo tiene espacios, tabulador o saltos de línea cuenta como vacío y se completa', async () => {
      await ponerRfc(libre.id, '\t');
      await ponerRfc(libre2.id, ' \r\n ');
      const a = await subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id }));
      assert.strictEqual(a.statusCode, 201, JSON.stringify(a.body));
      assert.strictEqual(a.body.rfc_completado, true);
      assert.strictEqual(await rfcDe(libre.id), RFC);
      await query("DELETE FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
      await ponerRfc(libre.id, null);
      const b = await subirSolicitud(tokenConta, cuerpo({ cliente_id: libre2.id }));
      assert.strictEqual(b.statusCode, 201, JSON.stringify(b.body));
      assert.strictEqual(await rfcDe(libre2.id), RFC);
    });

    test('el mismo cliente sin RFC con dos solicitudes a la vez de RFC distintos: una completa el RFC y la otra da 409 CLIENTE_CON_OTRO_RFC', async () => {
      // Certificado público vigente de prueba para ZZT010101AA2 (el de arriba está vencido).
      const cerVigente2 = Buffer.from(
        'MIIDdzCCAl+gAwIBAgIUONU1dhmpG3U5jz+vKeA53vB9TCIwDQYJKoZIhvcNAQELBQAwSzEdMBsGA1UEAwwUWlogVEVTVCBaWlQwMTAxMDFBQTIxKjAoBgNVBC0MIVpaVDAxMDEwMUFBMiAvIFpaVFgwMTAxMDFIREZBQUEwMDAeFw0yNjAxMDEwMDAwMDBaFw0zNjEyMTgwMDAwMDBaMEsxHTAbBgNVBAMMFFpaIFRFU1QgWlpUMDEwMTAxQUEyMSowKAYDVQQtDCFaWlQwMTAxMDFBQTIgLyBaWlRYMDEwMTAxSERGQUFBMDAwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQC5Gc3U6CeADa4hENkKTM+0+i9H5R9B77FJtob5aIqGwSPuOIDD2j8OE4ByMk94B7ToG/ustMRCr/IeMJCa2XKBuKJaOqkEn2M7OCsUys8sUbYxDHn/ky9TblxVsAlTOe4iNoNvNOPSRYo0U5JvtRf9yDOFJE5UZUSMFV0mDoWzrYieoU1E1Za4/l2e0oEZsXxzsT7lCQvVbY6e/dsZktEF0jncKA7bXvj+va+9ySV3VzvyBeCpFuYmSHRD0tMWNriqiEBFN/tDeszlHeaQcAl0ONz7pUATyTvR/jmXW5ZqXIRhbxW/iGUhJk5+Dm5VFL32wzUhoBbyimk7q7oUzZARAgMBAAGjUzBRMB0GA1UdDgQWBBRX1fahUQD3UQtsOAE8+Fcj8peHbTAfBgNVHSMEGDAWgBRX1fahUQD3UQtsOAE8+Fcj8peHbTAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3DQEBCwUAA4IBAQApad8miWhSwHXqSl6ECA6OqxwK8wdXuSUAe4G483W3JSyb28XGNg7ZieqmgGjPXdUcW8Xa65v9jw2D52QyWfaUbalEg8Cya6MbT9jhgUCllj9VmixsCzGMSXy2qdi67ffadCA/Uz+dqemobbWyQj2g2XSmTJwrQUuLL/DzKNVgmN3EbGyOmf9xr6EDczomwKmrbM79p2FLWAcrHpnVkfxkh+tazKYVak5HsWaLBOE0KniyqO+1RhN63FGF3rynuHUH93oBb9t0YqoVQaIlT17UounHsBoZjObPub9EcAIEqsVfHEMBo3/BZXqdJ/STE6BXGM/PWVwWlMLw7bOE1qtx',
        'base64'
      );
      const [a, b] = await Promise.all([
        subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id })),
        subirSolicitud(tokenConta, cuerpo({ cliente_id: libre.id, cer_b64: cerVigente2.toString('base64') })),
      ]);
      assert.deepStrictEqual([a.statusCode, b.statusCode].sort(), [201, 409], JSON.stringify([a.body, b.body]));
      const perdedora = a.statusCode === 409 ? a : b;
      assert.strictEqual(perdedora.body.codigo, 'CLIENTE_CON_OTRO_RFC');
      const ganadora = a.statusCode === 201 ? RFC : 'ZZT010101AA2';
      assert.strictEqual(await rfcDe(libre.id), ganadora);
      assert.strictEqual(await totalSolicitudes(), 1);
    });
  });
});

describe('Buzón SAT: recoger pendientes y reportar el resultado (solo con la clave del programa)', () => {
  const RUTA_PENDIENTES = '/sat/buzon/pendientes';
  const rutaResultado = (id) => `/sat/buzon/solicitudes/${id}/resultado`;
  const RFC_A = 'ZZT020202AA1';
  const RFC_B = 'ZZT020202AA2';
  const cer = crypto.randomBytes(40);
  const llave = crypto.randomBytes(384);
  const iv = crypto.randomBytes(12);
  const paquete = crypto.randomBytes(200);

  const pendientes = (token = null, cabeceras = conClave) => peticion(servidor.puerto, 'GET', RUTA_PENDIENTES, undefined, token, cabeceras);
  const resultado = (id, cuerpo, token = null, cabeceras = conClave) =>
    peticion(servidor.puerto, 'POST', rutaResultado(id), cuerpo, token, cabeceras);
  const insertar = async (rfc, estado = 'pendiente', diasAtras = 0) => {
    const r = await query(
      `INSERT INTO sat_solicitudes_efirma (rfc, nombre_cliente, cer, llave_cifrada, iv, paquete_cifrado, estado, creado_en)
       VALUES (?, 'zz_test_ cliente buzón', ?, ?, ?, ?, ?, DATE_SUB(NOW(), INTERVAL ? DAY))`,
      [rfc, cer, llave, iv, paquete, estado, diasAtras]
    );
    return r.insertId;
  };
  const filaDe = async (id) => (await query('SELECT * FROM sat_solicitudes_efirma WHERE id = ?', [id]))[0];

  beforeEach(async () => {
    await query("DELETE FROM sat_solicitudes_efirma WHERE rfc LIKE 'ZZT%'");
  });

  test('sin clave, con clave errónea o con sesión (aunque sea de administrador) responde 401', async () => {
    const id = await insertar(RFC_A);
    assert.strictEqual((await pendientes(null, {})).statusCode, 401);
    assert.strictEqual((await pendientes(null, { 'X-Api-Key': `${CLAVE}x` })).statusCode, 401);
    assert.strictEqual((await pendientes(tokenAdmin, {})).statusCode, 401);
    assert.strictEqual((await resultado(id, { ok: true, mensaje: 'x' }, null, {})).statusCode, 401);
    assert.strictEqual((await resultado(id, { ok: true, mensaje: 'x' }, tokenAdmin, {})).statusCode, 401);
    assert.strictEqual((await filaDe(id)).estado, 'pendiente');
  });

  test('devuelve solo las pendientes con .cer, llave, iv y paquete en base64 más rfc e id', async () => {
    const a = await insertar(RFC_A);
    await insertar(RFC_B, 'registrado');
    const r = await pendientes();
    assert.strictEqual(r.statusCode, 200);
    const mias = r.body.filter((s) => s.rfc.startsWith('ZZT'));
    assert.strictEqual(mias.length, 1);
    assert.strictEqual(mias[0].id, a);
    assert.strictEqual(mias[0].rfc, RFC_A);
    assert.strictEqual(mias[0].nombre_cliente, 'zz_test_ cliente buzón');
    assert.strictEqual(mias[0].cer, cer.toString('base64'));
    assert.strictEqual(mias[0].llave_cifrada, llave.toString('base64'));
    assert.strictEqual(mias[0].iv, iv.toString('base64'));
    assert.strictEqual(mias[0].paquete_cifrado, paquete.toString('base64'));
  });

  test('la bitácora del recogido dice solo la cantidad, sin .cer, llave, iv ni paquete', async () => {
    await insertar(RFC_A);
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    try {
      await pendientes();
    } finally {
      restaurar();
    }
    const evento = lineas.map((l) => JSON.parse(l)).find((l) => l.evento === 'sat_efirma_recogida');
    assert.ok(evento);
    assert.strictEqual(typeof evento.cantidad, 'number');
    assert.ok(!lineas.some((l) => [cer, llave, iv, paquete].some((b) => l.includes(b.toString('base64')))));
  });

  test('antes de listar vence las pendientes con más de 7 días y no las devuelve', async () => {
    const vieja = await insertar(RFC_A, 'pendiente', 8);
    const r = await pendientes();
    assert.ok(!r.body.some((s) => s.id === vieja));
    const fila = await filaDe(vieja);
    assert.strictEqual(fila.estado, 'vencida');
    assert.strictEqual(fila.paquete_cifrado, null);
  });

  test('resultado ok: queda «registrado», con mensaje y fecha, y se borran .cer, llave, iv y paquete', async () => {
    const id = await insertar(RFC_A);
    const r = await resultado(id, { ok: true, mensaje: 'Registrada en el motor' });
    assert.strictEqual(r.statusCode, 200);
    const fila = await filaDe(id);
    assert.strictEqual(fila.estado, 'registrado');
    assert.strictEqual(fila.mensaje, 'Registrada en el motor');
    assert.ok(fila.procesado_en);
    for (const campo of ['cer', 'llave_cifrada', 'iv', 'paquete_cifrado']) assert.strictEqual(fila[campo], null, campo);
  });

  test('resultado con error: queda «error» con el mensaje y los campos en NULL', async () => {
    const id = await insertar(RFC_A);
    assert.strictEqual((await resultado(id, { ok: false, mensaje: 'La contraseña no corresponde a la llave privada' })).statusCode, 200);
    const fila = await filaDe(id);
    assert.strictEqual(fila.estado, 'error');
    assert.strictEqual(fila.mensaje, 'La contraseña no corresponde a la llave privada');
    for (const campo of ['cer', 'llave_cifrada', 'iv', 'paquete_cifrado']) assert.strictEqual(fila[campo], null, campo);
  });

  test('una falla del equipo (reintentar) conserva lo cifrado, se reintenta tras una hora y cede el turno a las nuevas', async () => {
    const fallida = await insertar(RFC_A);
    const nueva = await insertar(RFC_B);
    const r = await resultado(fallida, { ok: false, mensaje: 'Falla del equipo', reintentar: true });
    assert.strictEqual(r.statusCode, 200);
    const fila = await filaDe(fallida);
    assert.strictEqual(fila.estado, 'pendiente');
    assert.strictEqual(fila.mensaje, 'Falla del equipo');
    assert.ok(fila.procesado_en);
    assert.ok(fila.cer.equals(cer) && fila.llave_cifrada.equals(llave) && fila.iv.equals(iv) && fila.paquete_cifrado.equals(paquete));

    const idsPendientes = async () => (await pendientes()).body.filter((s) => s.rfc.startsWith('ZZT')).map((s) => s.id);
    assert.deepStrictEqual(await idsPendientes(), [nueva]);
    await query('UPDATE sat_solicitudes_efirma SET procesado_en = DATE_SUB(NOW(), INTERVAL 61 MINUTE) WHERE id = ?', [fallida]);
    assert.deepStrictEqual(await idsPendientes(), [nueva, fallida]);

    assert.strictEqual((await resultado(fallida, { ok: true, mensaje: 'Registrada' })).statusCode, 200);
    const cerrada = await filaDe(fallida);
    assert.strictEqual(cerrada.estado, 'registrado');
    assert.strictEqual(cerrada.paquete_cifrado, null);
  });

  test('«reintentar» que no es booleano da 400; con ok no conserva nada y una ya cerrada sigue dando 409', async () => {
    const id = await insertar(RFC_A);
    assert.strictEqual((await resultado(id, { ok: false, mensaje: 'x', reintentar: 'si' })).statusCode, 400);
    assert.strictEqual((await resultado(id, { ok: true, mensaje: 'x', reintentar: true })).statusCode, 200);
    const fila = await filaDe(id);
    assert.strictEqual(fila.estado, 'registrado');
    assert.strictEqual(fila.paquete_cifrado, null);
    assert.strictEqual((await resultado(id, { ok: false, mensaje: 'x', reintentar: true })).statusCode, 409);
  });

  test('una falla que se reintenta también vence a los 7 días y se le borra lo cifrado', async () => {
    const id = await insertar(RFC_A, 'pendiente', 8);
    await resultado(id, { ok: false, mensaje: 'x', reintentar: true });
    await pendientes();
    const fila = await filaDe(id);
    assert.strictEqual(fila.estado, 'vencida');
    assert.strictEqual(fila.paquete_cifrado, null);
  });

  test('un cuerpo inválido (ok no booleano, mensaje no texto o de más de 500) da 400 y no cambia nada', async () => {
    const id = await insertar(RFC_A);
    for (const cuerpo of [{}, { ok: 'true', mensaje: 'x' }, { ok: true, mensaje: 5 }, { ok: true, mensaje: 'x'.repeat(501) }, { ok: true }]) {
      assert.strictEqual((await resultado(id, cuerpo)).statusCode, 400, JSON.stringify(cuerpo).slice(0, 40));
    }
    assert.strictEqual((await filaDe(id)).estado, 'pendiente');
    assert.strictEqual((await resultado(id, { ok: true, mensaje: 'x'.repeat(500) })).statusCode, 200);
  });

  test('una solicitud que ya no está pendiente da 409 y no se toca; una inexistente da 404', async () => {
    const id = await insertar(RFC_A, 'registrado');
    assert.strictEqual((await resultado(id, { ok: false, mensaje: 'otra vez' })).statusCode, 409);
    assert.strictEqual((await filaDe(id)).estado, 'registrado');
    assert.strictEqual((await resultado(2147483000, { ok: true, mensaje: 'x' })).statusCode, 404);
    assert.strictEqual((await resultado('abc', { ok: true, mensaje: 'x' })).statusCode, 404);
  });

  test('dos resultados simultáneos de la misma solicitud: uno da 200 y el otro 409', async () => {
    const id = await insertar(RFC_A);
    const rs = await Promise.all([resultado(id, { ok: true, mensaje: 'a' }), resultado(id, { ok: false, mensaje: 'b' })]);
    assert.deepStrictEqual(rs.map((r) => r.statusCode).sort(), [200, 409]);
  });

  test('la bitácora registra el recogido y el resultado sin contenido cifrado ni mensaje', async () => {
    const id = await insertar(RFC_A);
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    try {
      await resultado(id, { ok: true, mensaje: 'mensaje-secreto-zz' });
    } finally {
      restaurar();
    }
    const evento = lineas.map((l) => JSON.parse(l)).find((l) => l.evento === 'sat_efirma_procesada');
    assert.ok(evento);
    assert.strictEqual(evento.solicitud_id, id);
    assert.strictEqual(evento.rfc, RFC_A);
    assert.strictEqual(evento.ok, true);
    assert.ok(!lineas.some((l) => l.includes('mensaje-secreto-zz') || l.includes(paquete.toString('base64'))));
  });
});
