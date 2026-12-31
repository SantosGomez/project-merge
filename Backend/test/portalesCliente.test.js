const assert = require('node:assert');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { describe, test, before, beforeEach, after, afterEach } = require('node:test');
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

/**
 * Portales del cliente (rebanada 201): la e.firma para el REPSE y accesos a portales, cifrados en el navegador y
 * recogidos por el motor. Requiere MariaDB. Los certificados son de prueba (RFC ZZT…, sin llave privada).
 */

const CLAVE = 'zz_test_clave_sat_para_pruebas_0123456789';
const conClave = { 'X-Api-Key': CLAVE };
// El mismo RFC de CER_REPRESENTANTE: para el REPSE, el .cer debe ser del cliente.
const RFC_CLIENTE = 'ZZTX010101AA1';

const CER_REPRESENTANTE = 'MIIDJjCCAg6gAwIBAgIUHECWU77qosatNJUAndoOvhTcDgswDQYJKoZIhvcNAQELBQAwTTEeMBwGA1UEAwwVWlogVEVTVCBaWlRYMDEwMTAxQUExMSswKQYDVQQtDCJaWlRYMDEwMTAxQUExIC8gWlpUWDAzMDMwM0hERkFBQTAwMB4XDTI2MDEwMTAwMDAwMFoXDTM2MDEwMTAwMDAwMFowTTEeMBwGA1UEAwwVWlogVEVTVCBaWlRYMDEwMTAxQUExMSswKQYDVQQtDCJaWlRYMDEwMTAxQUExIC8gWlpUWDAzMDMwM0hERkFBQTAwMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA0DE3g0MMZJE9DfHWVSnYjY0OYKPrfx1bSACk11793EJ8arMw3zDYyH+8dkuYM3ocGurAHws0PXBoNaa0DExMEv4MUpVnOrsLsmxTc4gfI2CYtq7O0vsYLGyw39On24IyRnyUcaaxHb/cbILoleG5fRdXhVSxWgSCN714IdUmTGFmrinezGMMDkXKPl+qvmDnN5KLLutWL7E3mfKiLE/SS6hd3CGo52y4jbAbUk65Y5cBWITd11nlbc6bHhudBZ6XTaYps8GaZ8SAe8KHQouSgYhBgBHzau8WSakb4+LKDf4Z/jSPmrGV1U5eyK+95ZNdz8kP9GftOYljFzyKsFFI1wIDAQABMA0GCSqGSIb3DQEBCwUAA4IBAQCV/CmZ6CCG2IWP7CG+wc8wGigm6BAQDPBVlH7kmpOOw2kL8I+zcinN4HpiheXqc/xKSv8nkcLwLl/Vsrq+qA0p+WHlSGLsqrq01kIX/9D/Y2VvZvWmPLF0y2Sdr3jzvuUyAx+3w9gMwthYQrzOnfLrauF5iUa0JW8u4f5O2QrVs2S95BI3791X8D7JwRTH9XoEGCsyPLG+GJfa1UN0aG3LZ9Iqj1GLwCyMRdPnP+0yZ+G0E+W7mDN8Jd5ATBTjQW9X6Z6lYnOaYz6Vr4SE4G0Dhr95IzJx/dkB+9Qqd2cyWQopCqGsUtwVy+YvORWX4g3d3MY/7f/jDDFcV8F/De+3';
const CER_OTRO_REPRESENTANTE = 'MIIDJjCCAg6gAwIBAgIUegOV+ESScViUTafgzkOLVYHc7BwwDQYJKoZIhvcNAQELBQAwTTEeMBwGA1UEAwwVWlogVEVTVCBaWlRZMDEwMTAxQUEyMSswKQYDVQQtDCJaWlRZMDEwMTAxQUEyIC8gWlpUWDAzMDMwM0hERkFBQTAwMB4XDTI2MDEwMTAwMDAwMFoXDTM2MDEwMTAwMDAwMFowTTEeMBwGA1UEAwwVWlogVEVTVCBaWlRZMDEwMTAxQUEyMSswKQYDVQQtDCJaWlRZMDEwMTAxQUEyIC8gWlpUWDAzMDMwM0hERkFBQTAwMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqrvgD+X6n75FaZp4tv6sYNWsc/KVyvxKrztlzxbyFD8GgW/MaSape56sZCOGHQ67BGBA1qLSrOphcUQYpFEsFTCA2903vrZh5m7RLSlueRlXwzXbjJzmBSprL0AqIk4KAIl1meSe8Vu/iv/M6SDq/+cokmBNuhk0PISba9PkqKIK/hAkesaSfvlGSJTcI9iLF/HkYG+adYGfI73TXaa8DY+cj7YgSoXS2BviFjA2aRoNF6WK5AtsnZtL5M92gT11yZ5qLzYqVGdrD5ibzJjH/WkP1VOV++501zheaZQCFdD4b/KSToBlgm9ADWoziQzonPBmhi9ewyVwloeEZYDJmwIDAQABMA0GCSqGSIb3DQEBCwUAA4IBAQAwdSHfpjMMm0BYfzLU/ec2fnknq5Ohwgjf9HVNacTA7rsodabEn75j1tEyeu1sj7O9WShlKEqJkN7R3aGJl7dqkH1TX2ZyJnPPq1ddqzmnj8JHqX6rPDbX94QdXzJ1s+483m3cm4OEEE1vFQxmfnlj9yzgGckxD333Luf65wXkYWNw5dQFzWKutayN3WjibVfTJrTifbDGuelC22x/1tk4EeO+ZYee4qUExJvcPlzmu37Nic/vl4osFgTpbpOpRK0CGeeSNiZsDmn2qHB9wJWVubDsPOMyvrNQMo1XnZ1Q8sXOuwNVVUYVrbElRHNS0ez+yk+2XsvyTVPLuGVbVbk4';
const CER_VENCIDO = 'MIIDJjCCAg6gAwIBAgIUHjylFbUfkIKlRQ7LJsRh7G7/raEwDQYJKoZIhvcNAQELBQAwTTEeMBwGA1UEAwwVWlogVEVTVCBaWlRYMDEwMTAxQUExMSswKQYDVQQtDCJaWlRYMDEwMTAxQUExIC8gWlpUWDAzMDMwM0hERkFBQTAwMB4XDTIwMDEwMTAwMDAwMFoXDTI0MDEwMTAwMDAwMFowTTEeMBwGA1UEAwwVWlogVEVTVCBaWlRYMDEwMTAxQUExMSswKQYDVQQtDCJaWlRYMDEwMTAxQUExIC8gWlpUWDAzMDMwM0hERkFBQTAwMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAzb4vNIvvwIVxaQlfg+RJOaqahODfD7AVRf5RYWenwXhS329aUWr6EWzdM7fl2/gFzA55I7MqP6KYZ6Vl42nogRCEbQQh8+FfT6bsuSqVd0Lf66iIF6G9PyeirKpm+AbtitkOl5F2GmSeV0MBT0k2GbgKJxqi3s739HPrl9mG/wk74eU7gdAs6ei8Ne3ZMW9b+j5rkEeZezCVZgpfYum2UnH9KUclOxJZBCE5/6Obl2SucaW+/bqN4eJhtWEAeO9HsQSlPMQQhsDROGE0PKeRqEzdb4KrxO+dvWgHBpXxdI4gxhtw13hJNFGPuXz8+CNTHeokYUokrmUWqIaWl9UnzQIDAQABMA0GCSqGSIb3DQEBCwUAA4IBAQBd9KaeDAEmmJeIaTN2y2mLqqhiyBA2ADu8fAVHgiMFjrC1qbh3LGebO3Zsl3dgXBGY8nW0XuOBID+TtO6zyxwUsJqfR5n8pU70vB4GQiu3B1y0bBsmm6WQUfk9pzTRLzlw0DeBUa+cicH0B1Jgyc+L8CwCnrbGE90RuJqzbJDi3bJek+FJCqBVJdSE09qQ8Z/5KhpYRUhYf/o1O5VbqmoLZpFz1xgB3RYIHkfxyAhcv2YbXxHsZi7aC8xeuhUkPh5BzaFD7yy/W2XMkmudZ0riM5vFqa0AElT/CrF2MT22DpX+XfK2B2HI1ew6Qgy/1OH/wtTpdgKI2Ow0Ly6ihCoj';
const CER_MORAL = 'MIIDIjCCAgqgAwIBAgIUUZZDDuM0mjRC8eCtBfcGOTbjC2wwDQYJKoZIhvcNAQELBQAwSzEdMBsGA1UEAwwUWlogVEVTVCBaWlQwMTAxMDFBQTExKjAoBgNVBC0MIVpaVDAxMDEwMUFBMSAvIFpaVFgwMzAzMDNIREZBQUEwMDAeFw0yNjAxMDEwMDAwMDBaFw0zNjAxMDEwMDAwMDBaMEsxHTAbBgNVBAMMFFpaIFRFU1QgWlpUMDEwMTAxQUExMSowKAYDVQQtDCFaWlQwMTAxMDFBQTEgLyBaWlRYMDMwMzAzSERGQUFBMDAwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCl9r8H0e3GQGcAIxCBHcNW/H1oznvtzdQcGFub4Pjd1bKxpCR9EpAY1rEftLRtD05Zb5d8Q9xB0M8dy0icm8+KZidIfla/xoiPRgyq0R3eLw7fN3LA+r3uzlJAJY245lxlP4VYGY+JKwoaBw7nUPTAGtwH1uLxOSfZoU+aHxFLS0gf/B91m4CbLHVImRQzCVttO4yJsuds+Rg8Dpf5c/IT7VPlxzSbpgnk5MttAz2d3WdbZDCR7t+Gs1yR10Jn7OYQVw1dVJuSu0ofHDpRgrraNfdJzUm2ezkZP191OoFvGA+hXYs37k3EtHqC71o9MsndG9oGY0YG6Ahjxsqidj4fAgMBAAEwDQYJKoZIhvcNAQELBQADggEBAAPv1/SQvzsFu5rDb9HRVMqTIw8qpVDeZqUzXvU6K1UxO6E5/Z/JhKh/phDNuM06fQ58JPVHtSN89AtnG0JBRfV5O1xWP1mQSbQqVltN6mK1siOHQnx3exT6M7ZEM0VNvkGA3si85n85ck7WErIBbMS20j9bJZBTp8s/MKjAHyAVIg8zEdjyUkccGad3tl72aJiV3B96xA1SGIjIQA7LBHH7cSrXTzFNciqPrwyhy2K52RPMkBomixIEeJ7G+vsZ0AFxBfQI/6DQMlmcZrr/dICsHAj7xjbl4emoFEG6lzPL5x0thCut7KTuDMJfeMvTCmJrbDr0kEsJ0MVH4i/mxU4=';

let servidor;
let claveAnterior;
let conta;
let tokenAdmin;
let tokenConta;
let tokenOtro;
let tokenAuxiliar;
let cliente;
let ajeno;

const b64 = (n) => crypto.randomBytes(n).toString('base64');
const cifrado = (cambios = {}) => ({ llave_cifrada: b64(384), iv: b64(12), paquete_cifrado: b64(200), ...cambios });
const infonavit = (cambios = {}) =>
  cifrado({ portal: 'infonavit', identificador: 'A1234567890', correo: 'zz_test_portal@ejemplo.com', ...cambios });
const idse = (cer = CER_REPRESENTANTE, cambios = {}) => cifrado({ portal: 'idse', cer_b64: cer, ...cambios });

const pedir = (metodo, ruta, token, cuerpo, cabeceras) => peticion(servidor.puerto, metodo, ruta, cuerpo, token, cabeceras);
const efirmaRepse = (cer = CER_REPRESENTANTE) => cifrado({ portal: 'repse', cer_b64: cer });
const repse = (token, id) => pedir('GET', `/sat/repse/${id}`, token);
const capturar = (token, id, cuerpo) => pedir('POST', `/sat/accesos/${id}`, token, cuerpo);
const listar = (token, id) => pedir('GET', `/sat/accesos/${id}`, token);
const quitar = (token, id, acceso) => pedir('DELETE', `/sat/accesos/${id}/${acceso}`, token);
const recoger = () => pedir('GET', '/sat/buzon/accesos', null, undefined, conClave);
const resultado = (id, cuerpo) => pedir('POST', `/sat/buzon/accesos/${id}/resultado`, null, cuerpo, conClave);
const filaDe = async (id) => (await query('SELECT * FROM cliente_accesos WHERE id = ?', [id]))[0];
const sinCifrado = (fila) => ['cer', 'llave_cifrada', 'iv', 'paquete_cifrado'].every((c) => fila[c] === null);
/** Los que el motor recogería de entre los ids dados. */
const recogidos = async (...ids) => (await recoger()).body.filter((a) => ids.includes(a.id));

async function capturarBitacora(accion) {
  const lineas = [];
  const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
  try {
    return { r: await accion(), lineas, eventos: lineas.map((l) => JSON.parse(l)) };
  } finally {
    restaurar();
  }
}

const limpiarPortales = async () => {
  if ((await query("SHOW TABLES LIKE 'cliente_accesos'")).length === 0) return;
  // Las filas que se quedan sin cliente no caen en cascada: se borran por su captura de prueba.
  await query(
    `DELETE FROM cliente_accesos WHERE cliente_id IN (SELECT id FROM clientes WHERE nombre LIKE 'zz\\_test\\_%')
       OR capturado_por IN (SELECT id FROM usuarios WHERE nombre LIKE 'zz\\_test\\_%')`
  );
};

before(async () => {
  claveAnterior = process.env.SAT_API_KEY;
  process.env.SAT_API_KEY = CLAVE;
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  const admin = await crearUsuarioDePrueba('administrador');
  conta = await crearUsuarioDePrueba('contador');
  const otro = await crearUsuarioDePrueba('contador');
  const auxiliar = await crearUsuarioDePrueba('auxiliar');
  for (const u of [conta, otro]) {
    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', 'contador')", [u.id]);
  }
  await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', 'auxiliar')", [auxiliar.id]);
  [tokenAdmin, tokenConta, tokenOtro, tokenAuxiliar] = await Promise.all(
    [admin, conta, otro, auxiliar].map((u) => iniciarSesion(servidor.puerto, u.correo, u.password))
  );
  cliente = await crearClienteDePrueba(conta.id);
  ajeno = await crearClienteDePrueba(otro.id);
  await query('UPDATE clientes SET rfc = ? WHERE id = ?', [RFC_CLIENTE, cliente.id]);
  await query('INSERT INTO contador_auxiliar (contador_id, auxiliar_id) VALUES (?, ?)', [conta.id, auxiliar.id]);
});

after(async () => {
  await servidor.cerrar();
  await limpiarPortales();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
  if (claveAnterior === undefined) delete process.env.SAT_API_KEY;
  else process.env.SAT_API_KEY = claveAnterior;
});

beforeEach(async () => {
  await limpiarPortales();
});

describe('Constancia y opinión 32-D: descargarlas o no (rebanada 208)', () => {
  const marca = (token, id) => pedir('GET', `/sat/efirma/clientes/${id}`, token);
  const marcar = (token, id, descargar) => pedir('PATCH', `/sat/efirma/clientes/${id}`, token, { descargar });
  const sinDescarga = async () => (await pedir('GET', '/sat/buzon/sin-descarga', null, undefined, conClave)).body.rfcs;
  afterEach(() => query('DELETE FROM sat_clientes WHERE cliente_id IN (?, ?)', [cliente.id, ajeno.id]));

  test('sin elegir es «Sí»; se guarda «No» y se puede regresar a «Sí»', async () => {
    assert.deepStrictEqual((await marca(tokenConta, cliente.id)).body, { descargar: true });
    assert.ok(!(await sinDescarga()).includes(RFC_CLIENTE));
    const { r, eventos } = await capturarBitacora(() => marcar(tokenConta, cliente.id, false));
    assert.deepStrictEqual([r.statusCode, r.body], [200, { descargar: false }]);
    assert.ok(eventos.some((e) => e.evento === 'sat_descarga_marcada' && e.clienteId === cliente.id && e.descargar === false));
    assert.deepStrictEqual((await marca(tokenConta, cliente.id)).body, { descargar: false });
    assert.ok((await sinDescarga()).includes(RFC_CLIENTE));
    await marcar(tokenConta, cliente.id, true);
    assert.deepStrictEqual((await marca(tokenAdmin, cliente.id)).body, { descargar: true });
    assert.ok(!(await sinDescarga()).includes(RFC_CLIENTE));
  });

  test('rechaza valores que no son Sí o No, clientes ajenos, inexistentes y a quien no edita la e.firma', async () => {
    for (const malo of [null, undefined, 1, 'false']) assert.strictEqual((await marcar(tokenConta, cliente.id, malo)).statusCode, 400);
    assert.strictEqual((await marcar(tokenConta, ajeno.id, false)).statusCode, 403);
    assert.strictEqual((await marca(tokenConta, ajeno.id)).statusCode, 403);
    assert.strictEqual((await marcar(tokenAdmin, 99999999, false)).statusCode, 404);
    assert.strictEqual((await marcar(tokenAuxiliar, cliente.id, false)).statusCode, 403);
    assert.strictEqual((await query('SELECT * FROM sat_clientes WHERE cliente_id IN (?, ?)', [cliente.id, ajeno.id])).length, 0);
    assert.strictEqual((await pedir('GET', '/sat/buzon/sin-descarga', tokenAdmin)).statusCode, 401);
  });

  test('dar de baja al cliente no reactiva la descarga; otro cliente activo con el mismo RFC en «Sí» sí la pide', async () => {
    await marcar(tokenConta, cliente.id, false);
    try {
      await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
      assert.ok((await sinDescarga()).includes(RFC_CLIENTE));
      await query('UPDATE clientes SET rfc = ? WHERE id = ?', [RFC_CLIENTE.toLowerCase(), ajeno.id]);
      assert.ok(!(await sinDescarga()).includes(RFC_CLIENTE));
      await query('UPDATE clientes SET activo = 0 WHERE id = ?', [ajeno.id]);
      assert.ok((await sinDescarga()).includes(RFC_CLIENTE));
    } finally {
      await query('UPDATE clientes SET activo = 1 WHERE id IN (?, ?)', [cliente.id, ajeno.id]);
      await query('UPDATE clientes SET rfc = NULL WHERE id = ?', [ajeno.id]);
    }
  });
});

describe('REPSE: si lo requiere y su e.firma en Monitoreo SAT', () => {
  const solicitud = (estado, vence, dias = 0) =>
    query(
      `INSERT INTO sat_solicitudes_efirma (rfc, usuario_id, nombre_cliente, vence_efirma, estado, creado_en)
       VALUES (?, ?, 'zz_test_', ?, ?, DATE_SUB(NOW(), INTERVAL ? DAY))`,
      [RFC_CLIENTE, conta.id, vence, estado, dias]
    );
  beforeEach(() => query('DELETE FROM sat_solicitudes_efirma WHERE rfc = ?', [RFC_CLIENTE]));
  after(() => query('DELETE FROM sat_solicitudes_efirma WHERE rfc = ?', [RFC_CLIENTE]));

  test('devuelve lo mismo que se marca en la vista REPSE; sin e.firma registrada, null', async () => {
    assert.deepStrictEqual((await repse(tokenConta, cliente.id)).body, { requiere: null, efirma_sat: null });
    for (const requiere of [true, false]) {
      assert.strictEqual((await pedir('PATCH', `/sat/repse/${cliente.id}`, tokenConta, { requiere })).statusCode, 200);
      assert.strictEqual((await repse(tokenConta, cliente.id)).body.requiere, requiere);
    }
  });

  test('cuenta la registrada y la que está por registrarse, no la rechazada ni la que caducó en el buzón', async () => {
    await solicitud('error', '2037-01-01');
    await solicitud('pendiente', '2037-01-01', 8);
    assert.strictEqual((await repse(tokenConta, cliente.id)).body.efirma_sat, null);
    await solicitud('registrado', '2020-05-06');
    assert.deepStrictEqual((await repse(tokenConta, cliente.id)).body.efirma_sat, { vence: '2020-05-06', vigente: false });
    await solicitud('pendiente', '2036-07-08');
    assert.deepStrictEqual((await repse(tokenConta, cliente.id)).body.efirma_sat, { vence: '2036-07-08', vigente: true });
  });

  test('también cuenta la que ya usa el motor, según la última revisión del SAT', async () => {
    const [{ vence }] = await query("SELECT DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 40 DAY), '%Y-%m-%d') AS vence");
    const { insertId } = await query(
      "INSERT INTO sat_revisiones (rfc, cliente_id, nombre, fecha_revision, efirma_vence) VALUES (?, ?, 'zz_test_', NOW(), ?)",
      [RFC_CLIENTE, cliente.id, vence]
    );
    try {
      assert.deepStrictEqual((await repse(tokenConta, cliente.id)).body.efirma_sat, { vence, vigente: true });
    } finally {
      await query('DELETE FROM sat_revisiones WHERE id = ?', [insertId]);
    }
  });

  test('sin sesión 401; cliente ajeno o inexistente 404', async () => {
    assert.strictEqual((await repse(null, cliente.id)).statusCode, 401);
    assert.strictEqual((await repse(tokenConta, ajeno.id)).statusCode, 404);
    assert.strictEqual((await repse(tokenAdmin, 99999999)).statusCode, 404);
  });
});

describe('Accesos a portales: capturar, ver y quitar', () => {
  test('captura un registro de Infonavit normalizado y lo lista sin nada cifrado', async () => {
    const r = await capturar(tokenConta, cliente.id, infonavit({ identificador: ' a12-34567890 ' }));
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    const lista = await listar(tokenConta, cliente.id);
    assert.strictEqual(lista.statusCode, 200);
    assert.strictEqual(lista.body.accesos.length, 1);
    const acceso = lista.body.accesos[0];
    assert.deepStrictEqual(Object.keys(acceso).sort(), [
      'capturado_en',
      'capturado_por',
      'correo',
      'estado',
      'id',
      'identificador',
      'mensaje',
      'portal',
      'vence_efirma',
    ]);
    assert.strictEqual(acceso.identificador, 'A1234567890');
    assert.strictEqual(acceso.estado, 'pendiente');
    assert.strictEqual(acceso.capturado_por, conta.nombre);
  });

  test('reemplazar conserva el id, sube la versión y vuelve a pendiente', async () => {
    const { body: primero } = await capturar(tokenConta, cliente.id, infonavit());
    await query("UPDATE cliente_accesos SET estado = 'error', mensaje = 'x', procesado_en = NOW() WHERE id = ?", [primero.id]);
    const { body: segundo } = await capturar(tokenConta, cliente.id, infonavit({ correo: 'zz_test_otro@ejemplo.com' }));
    assert.strictEqual(segundo.id, primero.id);
    const fila = await filaDe(primero.id);
    assert.deepStrictEqual([fila.version, fila.estado, fila.mensaje, fila.procesado_en, fila.correo], [2, 'pendiente', null, null, 'zz_test_otro@ejemplo.com']);
  });

  test('registro patronal, correo, portal y datos cifrados no válidos dan 400 (413 si el paquete es enorme)', async () => {
    const malos = [
      infonavit({ identificador: 'A123' }),
      infonavit({ identificador: 'AB234567890' }),
      infonavit({ correo: 'no-es-correo' }),
      infonavit({ correo: undefined }),
      infonavit({ llave_cifrada: b64(100) }),
      infonavit({ iv: b64(16) }),
      infonavit({ paquete_cifrado: '***' }),
      infonavit({ portal: 'sat' }),
      idse(Buffer.from('nada').toString('base64')),
      idse(CER_VENCIDO),
      idse(CER_MORAL),
    ];
    for (const datos of malos) {
      const r = await capturar(tokenConta, cliente.id, datos);
      assert.strictEqual(r.statusCode, 400, JSON.stringify(r.body));
      assert.ok(r.body.mensaje);
    }
    assert.strictEqual((await capturar(tokenConta, cliente.id, infonavit({ paquete_cifrado: b64(64 * 1024 + 1) }))).statusCode, 413);
    assert.deepStrictEqual((await listar(tokenConta, cliente.id)).body.accesos, []);
  });

  test('IDSE: el RFC y el vencimiento salen del .cer; un segundo representante da 409 hasta quitar el anterior', async () => {
    const r = await capturar(tokenConta, cliente.id, idse(CER_REPRESENTANTE, { identificador: 'OTRO', correo: 'zz_test@ejemplo.com' }));
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    const [acceso] = (await listar(tokenConta, cliente.id)).body.accesos;
    assert.deepStrictEqual([acceso.identificador, acceso.vence_efirma, acceso.correo], ['ZZTX010101AA1', '2036-01-01', null]);

    const segundo = await capturar(tokenConta, cliente.id, idse(CER_OTRO_REPRESENTANTE));
    assert.strictEqual(segundo.statusCode, 409);
    assert.match(segundo.body.mensaje, /representante/i);
    assert.strictEqual((await quitar(tokenConta, cliente.id, acceso.id)).statusCode, 200);
    assert.strictEqual((await capturar(tokenConta, cliente.id, idse(CER_OTRO_REPRESENTANTE))).statusCode, 201);
  });

  test('REPSE: solo acepta la e.firma del propio cliente, sea persona moral o física', async () => {
    const r = await capturar(tokenConta, cliente.id, efirmaRepse());
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    const [acceso] = (await listar(tokenConta, cliente.id)).body.accesos;
    assert.deepStrictEqual([acceso.portal, acceso.identificador, acceso.vence_efirma], ['repse', RFC_CLIENTE, '2036-01-01']);
    // El representante del IDSE es otro acceso, aunque sea la misma persona.
    assert.strictEqual((await capturar(tokenConta, cliente.id, idse())).statusCode, 201);

    for (const cer of [CER_OTRO_REPRESENTANTE, CER_MORAL, CER_VENCIDO]) {
      assert.strictEqual((await capturar(tokenConta, cliente.id, efirmaRepse(cer))).statusCode, 400);
    }
    const sinRfc = await capturar(tokenOtro, ajeno.id, efirmaRepse());
    assert.strictEqual(sinRfc.statusCode, 400);
    assert.match(sinRfc.body.mensaje, /RFC/);

    await query("UPDATE clientes SET rfc = ' zzt010101aa1 ' WHERE id = ?", [cliente.id]);
    try {
      // Cambió el RFC del cliente: la anterior se quita antes de poner la nueva.
      assert.strictEqual((await capturar(tokenConta, cliente.id, efirmaRepse(CER_MORAL))).statusCode, 409);
      await quitar(tokenConta, cliente.id, acceso.id);
      assert.strictEqual((await capturar(tokenConta, cliente.id, efirmaRepse(CER_MORAL))).statusCode, 201);
    } finally {
      await query('UPDATE clientes SET rfc = ? WHERE id = ?', [RFC_CLIENTE, cliente.id]);
    }
  });

  test('quitar borra lo cifrado, deja «borrar» (ya no se lista) y capturar de nuevo lo revive', async () => {
    const { body } = await capturar(tokenConta, cliente.id, idse());
    assert.strictEqual((await quitar(tokenConta, cliente.id, body.id)).statusCode, 200);
    const fila = await filaDe(body.id);
    assert.deepStrictEqual([fila.estado, fila.version, sinCifrado(fila)], ['borrar', 2, true]);
    assert.deepStrictEqual((await listar(tokenConta, cliente.id)).body.accesos, []);
    assert.strictEqual((await quitar(tokenConta, cliente.id, body.id)).statusCode, 404);
    const otra = await capturar(tokenConta, cliente.id, idse());
    assert.strictEqual(otra.body.id, body.id);
    const revivida = await filaDe(body.id);
    assert.deepStrictEqual([revivida.estado, revivida.version], ['pendiente', 3]);
  });

  test('sin sesión 401; ajeno 403; el auxiliar sin la sección 403; no se quita el de otro cliente', async () => {
    const { body } = await capturar(tokenConta, cliente.id, infonavit());
    assert.strictEqual((await listar(null, cliente.id)).statusCode, 401);
    assert.strictEqual((await listar(tokenOtro, cliente.id)).statusCode, 403);
    assert.strictEqual((await capturar(tokenOtro, cliente.id, infonavit())).statusCode, 403);
    assert.strictEqual((await quitar(tokenOtro, cliente.id, body.id)).statusCode, 403);
    assert.strictEqual((await listar(tokenAuxiliar, cliente.id)).statusCode, 403);
    assert.strictEqual((await quitar(tokenOtro, ajeno.id, body.id)).statusCode, 404);
    assert.strictEqual((await filaDe(body.id)).estado, 'pendiente');
    assert.strictEqual((await listar(tokenAdmin, 99999999)).statusCode, 404);
    // La clave del motor no sustituye a la sesión.
    assert.strictEqual((await pedir('GET', `/sat/accesos/${cliente.id}`, null, undefined, conClave)).statusCode, 401);
  });
});

describe('Accesos a portales: recogida del motor', () => {
  test('solo con la clave; entrega lo cifrado de las pendientes', async () => {
    assert.strictEqual((await pedir('GET', '/sat/buzon/accesos', tokenAdmin)).statusCode, 401);
    const datos = idse();
    const { body } = await capturar(tokenConta, cliente.id, datos);
    const [acceso] = await recogidos(body.id);
    assert.deepStrictEqual(acceso, {
      id: body.id,
      version: 1,
      estado: 'pendiente',
      portal: 'idse',
      identificador: 'ZZTX010101AA1',
      correo: null,
      cer: CER_REPRESENTANTE,
      llave_cifrada: datos.llave_cifrada,
      iv: datos.iv,
      paquete_cifrado: datos.paquete_cifrado,
    });
  });

  test('ok marca «guardado» y limpia lo cifrado; un error deja «error»; reintentar conserva todo y espera', async () => {
    const { body: a } = await capturar(tokenConta, cliente.id, infonavit());
    const { body: b } = await capturar(tokenConta, cliente.id, infonavit({ identificador: 'B1234567890' }));
    const { body: c } = await capturar(tokenConta, cliente.id, infonavit({ identificador: 'C1234567890' }));
    assert.strictEqual((await resultado(a.id, { version: 1, ok: true, mensaje: 'listo' })).statusCode, 200);
    assert.strictEqual((await resultado(b.id, { version: 1, ok: false, mensaje: 'mala' })).statusCode, 200);
    assert.strictEqual((await resultado(c.id, { version: 1, ok: false, mensaje: 'equipo', reintentar: true })).statusCode, 200);
    const [fa, fb, fc] = [await filaDe(a.id), await filaDe(b.id), await filaDe(c.id)];
    assert.deepStrictEqual([fa.estado, sinCifrado(fa)], ['guardado', true]);
    assert.deepStrictEqual([fb.estado, fb.mensaje, sinCifrado(fb)], ['error', 'mala', true]);
    assert.deepStrictEqual([fc.estado, fc.mensaje, sinCifrado(fc)], ['pendiente', 'equipo', false]);
    assert.deepStrictEqual(await recogidos(a.id, b.id, c.id), []);
    await query('UPDATE cliente_accesos SET procesado_en = DATE_SUB(NOW(), INTERVAL 61 MINUTE) WHERE id = ?', [c.id]);
    assert.strictEqual((await recogidos(c.id)).length, 1);
  });

  test('si se reemplazó o quitó mientras el motor procesaba, el resultado viejo da 409 y no toca nada', async () => {
    const { body } = await capturar(tokenConta, cliente.id, infonavit());
    await capturar(tokenConta, cliente.id, infonavit());
    for (const cambios of [{ ok: true }, { ok: false }, { ok: false, reintentar: true }]) {
      assert.strictEqual((await resultado(body.id, { version: 1, mensaje: 'viejo', ...cambios })).statusCode, 409);
    }
    let fila = await filaDe(body.id);
    assert.deepStrictEqual([fila.estado, fila.version, fila.mensaje, sinCifrado(fila)], ['pendiente', 2, null, false]);
    await quitar(tokenConta, cliente.id, body.id);
    assert.strictEqual((await resultado(body.id, { version: 2, ok: true, mensaje: 'viejo' })).statusCode, 409);
    fila = await filaDe(body.id);
    assert.strictEqual(fila.estado, 'borrar');
  });

  test('una quitada se entrega sin datos; si el motor falla se conserva y al confirmar desaparece', async () => {
    const { body } = await capturar(tokenConta, cliente.id, infonavit());
    await quitar(tokenConta, cliente.id, body.id);
    assert.deepStrictEqual(await recogidos(body.id), [
      { id: body.id, version: 2, estado: 'borrar', portal: 'infonavit', identificador: 'A1234567890' },
    ]);
    assert.strictEqual((await resultado(body.id, { version: 2, ok: false, mensaje: 'no se pudo' })).statusCode, 200);
    assert.strictEqual((await filaDe(body.id)).estado, 'borrar');
    assert.strictEqual((await resultado(body.id, { version: 2, ok: true, mensaje: 'borrado' })).statusCode, 200);
    assert.strictEqual(await filaDe(body.id), undefined);
  });

  test('una fila sin cliente se trata como «borrar», aunque el motor ya la estuviera guardando', async () => {
    const temporal = await crearClienteDePrueba(conta.id);
    const { body } = await capturar(tokenConta, temporal.id, infonavit());
    await query('DELETE FROM cliente_contador WHERE cliente_id = ?', [temporal.id]);
    await query('DELETE FROM clientes WHERE id = ?', [temporal.id]);
    assert.strictEqual((await resultado(body.id, { version: 1, ok: true, mensaje: 'listo' })).statusCode, 409);
    const fila = await filaDe(body.id);
    assert.deepStrictEqual([fila.cliente_id, fila.estado, sinCifrado(fila)], [null, 'borrar', true]);
    const [acceso] = await recogidos(body.id);
    assert.strictEqual(acceso.estado, 'borrar');
    assert.strictEqual((await resultado(body.id, { version: acceso.version, ok: true, mensaje: 'borrado' })).statusCode, 200);
    assert.strictEqual(await filaDe(body.id), undefined);
  });

  test('resultado mal formado 400, id inexistente 404, sin clave 401', async () => {
    for (const cuerpo of [{}, { version: '1', ok: true, mensaje: '' }, { version: 1, ok: 'si', mensaje: '' }, { version: 1, ok: true, mensaje: 'x'.repeat(501) }]) {
      assert.strictEqual((await resultado(1, cuerpo)).statusCode, 400);
    }
    assert.strictEqual((await resultado(99999999, { version: 1, ok: true, mensaje: '' })).statusCode, 404);
    assert.strictEqual((await pedir('POST', '/sat/buzon/accesos/1/resultado', tokenAdmin, { version: 1, ok: true, mensaje: '' })).statusCode, 401);
  });
});

describe('Accesos a portales: la contraseña y el .key no aparecen en ningún lado', () => {
  test('cifrado como en el navegador, ni la base, ni la API, ni la bitácora los contienen', async () => {
    const CONTRASENA = 'zz_test_CENTINELA_contrasena_ñ_201';
    const KEY = Buffer.from('zz_test_CENTINELA_key_201');
    const modulo = path.join(__dirname, '../../Seguimiento-proyectos/src/modulos/sat/logica/cifrarEfirma.js');
    const { cifrarPaquete } = await import(pathToFileURL(modulo).href);
    const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
    const datos = await cifrarPaquete({
      llavePublicaPem: publicKey.export({ type: 'spki', format: 'pem' }),
      texto: JSON.stringify({ contrasena: CONTRASENA, key_b64: KEY.toString('base64') }),
      subtle: crypto.webcrypto.subtle,
    });
    const { r, lineas, eventos } = await capturarBitacora(async () => {
      // Aunque alguien mandara los datos en claro de más, no se guardan ni se devuelven.
      const alta = await capturar(tokenConta, cliente.id, idse(CER_REPRESENTANTE, { ...datos, contrasena: CONTRASENA, key_b64: KEY.toString('base64') }));
      const vista = await listar(tokenConta, cliente.id);
      const motor = await recoger();
      const fila = await filaDe(alta.body.id);
      const cierre = await resultado(alta.body.id, { version: 1, ok: true, mensaje: 'listo' });
      await quitar(tokenConta, cliente.id, alta.body.id);
      return { alta, vista, motor, fila, cierre };
    });
    const todo = JSON.stringify([r.alta.body, r.vista.body, r.motor.body, r.cierre.body, lineas]) +
      Object.values(r.fila).map((v) => (Buffer.isBuffer(v) ? v.toString('latin1') : String(v))).join('|');
    for (const secreto of [CONTRASENA, 'CENTINELA', KEY.toString('base64')]) assert.ok(!todo.includes(secreto), secreto);
    for (const prohibido of [datos.paquete_cifrado, datos.llave_cifrada, CER_REPRESENTANTE, 'ejemplo.com']) {
      assert.ok(!lineas.some((l) => l.includes(prohibido)));
    }
    for (const nombre of ['capturado', 'recogida', 'resultado', 'retirado']) {
      const evento = eventos.find((e) => e.evento === `cliente_acceso_${nombre}` && e.acceso_id === r.alta.body.id);
      assert.ok(evento, nombre);
      assert.deepStrictEqual([evento.portal, evento.cliente_id], ['idse', cliente.id], nombre);
    }
  });
});
