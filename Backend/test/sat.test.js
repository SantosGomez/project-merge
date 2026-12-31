const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { describe, test, before, after } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const ClienteModel = require('../src/models/ClienteModel');
const bitacora = require('../src/utils/bitacoraSeguridad');

/**
 * Monitoreo SAT (rebanada 105): recepción de revisiones y PDFs con la clave del programa de descarga y consulta
 * con sesión y permiso de la sección. Requiere MariaDB. Solo crea y borra datos `zz_test_` (RFC `ZZT…`).
 */

const CLAVE = 'zz_test_clave_sat_para_pruebas_0123456789';
const RFC_A = 'ZZT010101AA1';
const RFC_B = 'ZZT020202BB2';
const PDF = Buffer.from('%PDF-1.4\n%zz_test contenido de prueba\n');

let servidor;
let carpeta;
let admin;
let contador;
let tokenAdmin;
let tokenContador;
let claveAnterior;
let carpetaAnterior;

const dos = (n) => String(n).padStart(2, '0');
const fechaLocal = (d) =>
  `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
const ahora = () => fechaLocal(new Date());
const haceDias = (n) => fechaLocal(new Date(Date.now() - n * 86400000));

const revision = (extra = {}) => ({
  rfc: RFC_A,
  nombre: 'zz_test cliente SAT A',
  fecha_revision: ahora(),
  metodo: 'efirma',
  csf_ok: true,
  opinion_ok: true,
  opinion: 'positivo',
  folio_32d: '25NA1234567',
  estatus: 'ACTIVO',
  regimenes: ['Régimen General de Ley Personas Morales'],
  codigo_postal: '88000',
  efirma_vence: '2027-05-01',
  efirma_dias: 400,
  alertas: [],
  errores: [],
  ...extra,
});

const conClave = { 'X-Api-Key': CLAVE };
const enviar = (revisiones, cabeceras = conClave) => peticion(servidor.puerto, 'POST', '/sat/revisiones', { revisiones }, null, cabeceras);

/** PUT con cuerpo en crudo (la ayuda `peticion` solo envía JSON). */
function subirPdf(ruta, contenido, cabeceras = conClave) {
  return new Promise((resolve, reject) => {
    const solicitud = http.request(
      {
        host: '127.0.0.1',
        port: servidor.puerto,
        path: ruta,
        method: 'PUT',
        headers: { 'Content-Type': 'application/pdf', 'Content-Length': contenido.length, ...cabeceras },
        agent: false,
      },
      (respuesta) => {
        const trozos = [];
        respuesta.on('data', (t) => trozos.push(t));
        respuesta.on('end', () => {
          const texto = Buffer.concat(trozos).toString('utf8');
          let body = texto;
          try {
            body = texto ? JSON.parse(texto) : null;
          } catch {
            /* texto plano */
          }
          resolve({ statusCode: respuesta.statusCode, body });
        });
      }
    );
    solicitud.on('error', reject);
    solicitud.end(contenido);
  });
}

const limpiarSat = async () => {
  await query("DELETE FROM sat_revisiones WHERE rfc LIKE 'ZZT%'");
  await query("DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_%' AND rfc LIKE 'ZZT%'");
};

before(async () => {
  claveAnterior = process.env.SAT_API_KEY;
  carpetaAnterior = process.env.SAT_CARPETA;
  carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'zz_test_sat_'));
  process.env.SAT_API_KEY = CLAVE;
  process.env.SAT_CARPETA = carpeta;
  await prepararBaseDeDatos();
  await limpiarSat();
  servidor = await iniciarServidor();
  admin = await crearUsuarioDePrueba('administrador');
  contador = await crearUsuarioDePrueba('contador');
  tokenAdmin = await iniciarSesion(servidor.puerto, admin.correo, admin.password);
  tokenContador = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
});

after(async () => {
  await servidor.cerrar();
  await limpiarSat();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
  fs.rmSync(carpeta, { recursive: true, force: true });
  if (claveAnterior === undefined) delete process.env.SAT_API_KEY;
  else process.env.SAT_API_KEY = claveAnterior;
  if (carpetaAnterior === undefined) delete process.env.SAT_CARPETA;
  else process.env.SAT_CARPETA = carpetaAnterior;
});

describe('SAT: la recepción exige la clave del programa', () => {
  test('sin clave configurada en el servidor responde 503 y no guarda nada', async () => {
    delete process.env.SAT_API_KEY;
    try {
      const r = await enviar([revision()]);
      assert.strictEqual(r.statusCode, 503);
      assert.match(r.body.mensaje, /SAT_API_KEY/);
    } finally {
      process.env.SAT_API_KEY = CLAVE;
    }
  });

  test('una clave demasiado corta tampoco habilita la recepción', async () => {
    process.env.SAT_API_KEY = 'corta';
    try {
      assert.strictEqual((await enviar([revision()], { 'X-Api-Key': 'corta' })).statusCode, 503);
    } finally {
      process.env.SAT_API_KEY = CLAVE;
    }
  });

  test('sin cabecera o con clave errónea responde 401 y lo registra sin escribir la clave', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((l) => lineas.push(l));
    try {
      assert.strictEqual((await enviar([revision()], {})).statusCode, 401);
      assert.strictEqual((await enviar([revision()], { 'X-Api-Key': `${CLAVE}x` })).statusCode, 401);
    } finally {
      restaurar();
    }
    assert.ok(lineas.some((l) => l.includes('sat_clave_invalida')));
    assert.ok(!lineas.some((l) => l.includes(CLAVE)));
    const [{ n }] = await query("SELECT COUNT(*) n FROM sat_revisiones WHERE rfc LIKE 'ZZT%'");
    assert.strictEqual(Number(n), 0);
  });

  test('un token de sesión no sustituye a la clave del programa', async () => {
    const r = await peticion(servidor.puerto, 'POST', '/sat/revisiones', { revisiones: [revision()] }, tokenAdmin);
    assert.strictEqual(r.statusCode, 401);
  });
});

describe('SAT: recepción de revisiones', () => {
  test('guarda un lote, devuelve el id de cada una y enlaza al cliente por su RFC', async () => {
    const cliente = await ClienteModel.crearEnCatalogo(
      { clave: 'ZT01', nombre: 'zz_test_cliente_sat', rfc: RFC_A, email: null, telefono: null },
      []
    );
    const r = await enviar([revision(), revision({ rfc: RFC_B, nombre: 'zz_test cliente SAT B', opinion: 'negativo' })]);
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(
      r.body.revisiones.map((x) => [x.rfc, typeof x.id, x.clienteId]),
      [
        [RFC_A, 'number', cliente.id],
        [RFC_B, 'number', null],
      ]
    );
  });

  test('reenviar la misma revisión la actualiza sin duplicarla', async () => {
    const fecha = haceDias(3);
    const primera = await enviar([revision({ rfc: RFC_B, fecha_revision: fecha, estatus: 'ACTIVO' })]);
    const segunda = await enviar([revision({ rfc: RFC_B, fecha_revision: fecha, estatus: 'SUSPENDIDO' })]);
    assert.strictEqual(primera.body.revisiones[0].id, segunda.body.revisiones[0].id);
    const filas = await query('SELECT estatus FROM sat_revisiones WHERE rfc = ? AND fecha_revision = ?', [RFC_B, fecha]);
    assert.deepStrictEqual(filas.map((f) => f.estatus), ['SUSPENDIDO']);
  });

  test('normaliza el RFC a mayúsculas y recorta el texto', async () => {
    const fecha = haceDias(5);
    const r = await enviar([revision({ rfc: RFC_B.toLowerCase(), fecha_revision: fecha, nombre: `  ${'N'.repeat(300)}  ` })]);
    assert.strictEqual(r.statusCode, 200);
    const [fila] = await query('SELECT rfc, nombre FROM sat_revisiones WHERE id = ?', [r.body.revisiones[0].id]);
    assert.strictEqual(fila.rfc, RFC_B);
    assert.strictEqual(fila.nombre.length, 255);
  });

  test('rechaza lo que no es válido con 400 y mensaje de tres partes, sin guardar nada del lote', async () => {
    const malos = [
      [[], 'lista vacía'],
      [[revision({ rfc: 'XX' })], 'RFC inválido'],
      [[revision({ fecha_revision: '08/12/2026 13:30' })], 'fecha con otro formato'],
      [[revision({ fecha_revision: '2026-02-31 10:00:00' })], 'fecha que no existe'],
      [[revision({ opinion: 'quizá' })], 'opinión desconocida'],
      [[revision({ efirma_vence: '01/05/2027' })], 'e.firma con otro formato'],
      [[revision({ efirma_dias: 'muchos' })], 'días no entero'],
      [[revision({ rfc: 'ZZT990101AA9', fecha_revision: haceDias(9) }), null], 'una buena y una que no es objeto'],
    ];
    for (const [lote, motivo] of malos) {
      const r = await enviar(lote);
      assert.strictEqual(r.statusCode, 400, motivo);
      assert.match(r.body.mensaje, /sobre/, motivo);
    }
    const sinLista = await peticion(servidor.puerto, 'POST', '/sat/revisiones', { otra: 1 }, null, conClave);
    assert.strictEqual(sinLista.statusCode, 400);
    const [{ n }] = await query("SELECT COUNT(*) n FROM sat_revisiones WHERE rfc = 'ZZT990101AA9'");
    assert.strictEqual(Number(n), 0, 'un lote con una revisión mala no se guarda');
  });

  test('un lote de más de 200 revisiones se rechaza', async () => {
    const lote = Array.from({ length: 201 }, () => revision());
    assert.strictEqual((await enviar(lote)).statusCode, 400);
  });
});

describe('SAT: PDFs', () => {
  let revisionId;

  before(async () => {
    revisionId = (await enviar([revision({ rfc: RFC_A, fecha_revision: ahora() })])).body.revisiones[0].id;
  });

  test('guarda la constancia y la opinión y las sirve a quien tiene acceso', async () => {
    assert.strictEqual((await subirPdf(`/sat/revisiones/${revisionId}/pdf/csf`, PDF)).statusCode, 200);
    assert.strictEqual((await subirPdf(`/sat/revisiones/${revisionId}/pdf/32d`, PDF)).statusCode, 200);
    for (const tipo of ['csf', '32d']) {
      const r = await peticion(servidor.puerto, 'GET', `/sat/clientes/${RFC_A}/pdf/${tipo}`, undefined, tokenAdmin);
      assert.strictEqual(r.statusCode, 200);
      assert.match(r.headers['content-type'], /application\/pdf/);
      assert.strictEqual(r.headers['cache-control'], 'private, no-store');
      assert.match(String(r.body), /^%PDF/);
    }
    const [fila] = await query('SELECT csf_archivo, opinion_archivo FROM sat_revisiones WHERE id = ?', [revisionId]);
    assert.match(fila.csf_archivo, new RegExp(`^${RFC_A}/${RFC_A}_CSF_\\d{8}\\.pdf$`));
    assert.match(fila.opinion_archivo, new RegExp(`^${RFC_A}/${RFC_A}_32D_\\d{8}\\.pdf$`));
    assert.ok(fs.existsSync(path.join(carpeta, fila.csf_archivo)));
  });

  test('rechaza lo que no es un PDF, el tipo desconocido y la revisión inexistente', async () => {
    assert.strictEqual((await subirPdf(`/sat/revisiones/${revisionId}/pdf/csf`, Buffer.from('<html>no soy pdf</html>'))).statusCode, 400);
    assert.strictEqual((await subirPdf(`/sat/revisiones/${revisionId}/pdf/xyz`, PDF)).statusCode, 400);
    assert.strictEqual((await subirPdf('/sat/revisiones/99999999/pdf/csf', PDF)).statusCode, 404);
    assert.strictEqual((await subirPdf(`/sat/revisiones/${revisionId}/pdf/csf`, PDF, {})).statusCode, 401);
  });

  test('un cliente sin PDF responde 404 y un RFC con ruta falsa no sale de la carpeta', async () => {
    const sinPdf = await peticion(servidor.puerto, 'GET', '/sat/clientes/ZZT777777ZZ7/pdf/csf', undefined, tokenAdmin);
    assert.strictEqual(sinPdf.statusCode, 404);
    const raro = await peticion(servidor.puerto, 'GET', '/sat/clientes/..%2F..%2Fetc/pdf/csf', undefined, tokenAdmin);
    assert.strictEqual(raro.statusCode, 404);
  });

  test('el PDF vigente es el de la revisión más reciente que lo tenga', async () => {
    const antigua = (await enviar([revision({ rfc: RFC_A, fecha_revision: haceDias(30) })])).body.revisiones[0].id;
    await subirPdf(`/sat/revisiones/${antigua}/pdf/csf`, Buffer.from('%PDF-1.4\nantiguo\n'));
    const r = await peticion(servidor.puerto, 'GET', `/sat/clientes/${RFC_A}/pdf/csf`, undefined, tokenAdmin);
    assert.match(String(r.body), /zz_test contenido de prueba/, 'gana la de hoy, no la antigua');

    const hist = await peticion(servidor.puerto, 'GET', `/sat/clientes/${RFC_A}/revisiones`, undefined, tokenAdmin);
    assert.strictEqual(hist.statusCode, 200);
    assert.ok(hist.body.revisiones.length >= 2);

    const rAntiguo = await peticion(servidor.puerto, 'GET', `/sat/revisiones/${antigua}/pdf/csf`, undefined, tokenAdmin);
    assert.strictEqual(rAntiguo.statusCode, 200);
    assert.match(String(rAntiguo.body), /antiguo/);
  });
});

describe('SAT: consulta y permisos', () => {
  test('el resumen trae la última revisión de cada RFC con lo que pinta la pantalla', async () => {
    await enviar([
      revision({ rfc: RFC_B, fecha_revision: ahora(), opinion: 'negativo', alertas: ['Opinión 32-D NEGATIVA'], efirma_vence: null, efirma_dias: 20 }),
      revision({ rfc: RFC_B, fecha_revision: haceDias(2), opinion: 'positivo' }),
    ]);
    const r = await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenAdmin);
    assert.strictEqual(r.statusCode, 200);
    const filas = r.body.revisiones.filter((x) => x.rfc.startsWith('ZZT'));
    assert.strictEqual(filas.filter((x) => x.rfc === RFC_B).length, 1, 'una fila por RFC');
    const b = filas.find((x) => x.rfc === RFC_B);
    assert.strictEqual(b.opinion, 'negativo');
    assert.strictEqual(b.constancia, 'hoy');
    assert.strictEqual(b.efirmaDias, 20);
    assert.strictEqual(b.observaciones, 'Opinión 32-D NEGATIVA');
    assert.ok(r.body.ultimaRevision);
    const a = filas.find((x) => x.rfc === RFC_A);
    assert.strictEqual(a.enCatalogo, true);
    assert.strictEqual(a.observaciones, 'Sin novedades');
    assert.strictEqual(a.tieneConstancia, true);
  });

  test('el resumen marca «sinDescarga» solo a los clientes con «No» en Portales (210)', async () => {
    const rfc = 'ZZT210210AA2';
    await enviar([revision({ rfc, fecha_revision: haceDias(4) })]);
    const { insertId } = await query("INSERT INTO clientes (nombre, rfc, activo) VALUES ('zz_test_ sin descarga', ?, 1)", [rfc]);
    const marca = async () => {
      const r = await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenAdmin);
      return r.body.revisiones.filter((x) => x.sinDescarga !== false && x.rfc.startsWith('ZZT')).map((x) => x.rfc);
    };
    assert.deepStrictEqual(await marca(), []);
    await query('INSERT INTO sat_clientes (cliente_id, descargar) VALUES (?, 0)', [insertId]);
    assert.deepStrictEqual(await marca(), [rfc]);
    await query('UPDATE sat_clientes SET descargar = 1 WHERE cliente_id = ?', [insertId]);
    assert.deepStrictEqual(await marca(), []);
  });

  test('una revisión de otro día se ve «pendiente» hasta que llegue la de hoy', async () => {
    const rfc = 'ZZT030303CC3';
    await enviar([revision({ rfc, fecha_revision: haceDias(4) })]);
    const r = await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenAdmin);
    const c = r.body.revisiones.find((x) => x.rfc === rfc);
    assert.deepStrictEqual([c.constancia, c.opinion], ['pendiente', 'pendiente']);
  });

  test('una opinión de otro día conserva su último resultado conocido en «opinionResultado»', async () => {
    const rfc = 'ZZT080808HH8';
    await enviar([revision({ rfc, fecha_revision: haceDias(3), opinion: 'negativo' })]);
    const r = await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenAdmin);
    const c = r.body.revisiones.find((x) => x.rfc === rfc);
    assert.strictEqual(c.opinion, 'pendiente', 'la frescura sigue diciendo que falta la de hoy');
    assert.strictEqual(c.opinionResultado, 'negativo');
  });

  test('sin opinión descargada, «opinionResultado» es null', async () => {
    const rfc = 'ZZT050505EE5';
    await enviar([revision({ rfc, opinion_ok: false, opinion: null })]);
    const r = await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenAdmin);
    const c = r.body.revisiones.find((x) => x.rfc === rfc);
    assert.strictEqual(c.opinionResultado, null);
  });

  // Rebanada 195: la opinión puede no ser positiva ni negativa; llega aparte en `sentido_32d`.
  test('«INSCRITO SIN OBLIGACIONES» se guarda como resultado propio y se explica en observaciones', async () => {
    const rfc = 'ZZT141414NN4';
    await enviar([revision({ rfc, opinion: '', sentido_32d: 'INSCRITO SIN OBLIGACIONES', alertas: ['La e.firma vence pronto'], errores: ['Constancia: falló'] })]);
    const r = await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenAdmin);
    const c = r.body.revisiones.find((x) => x.rfc === rfc);
    assert.deepStrictEqual([c.opinion, c.opinionResultado], ['sin_obligaciones', 'sin_obligaciones']);
    assert.match(c.observaciones, /sin obligaciones fiscales.*contratar con el gobierno.*La e\.firma vence pronto.*Constancia: falló/);
  });

  test('«NO INSCRITO» también se distingue y un sentido desconocido no rechaza el lote', async () => {
    const r = await enviar([
      revision({ rfc: 'ZZT151515OO5', opinion: '', sentido_32d: 'NO INSCRITO' }),
      revision({ rfc: 'ZZT161616PP6', opinion: '', sentido_32d: 'OTRA COSA' }),
      revision({ rfc: 'ZZT171717QQ7', opinion: 'negativo', sentido_32d: 'INSCRITO SIN OBLIGACIONES' }),
    ]);
    assert.strictEqual(r.statusCode, 200);
    const filas = await query("SELECT opinion FROM sat_revisiones WHERE rfc IN ('ZZT151515OO5', 'ZZT161616PP6', 'ZZT171717QQ7') ORDER BY rfc");
    assert.deepStrictEqual(filas.map((f) => f.opinion), ['no_inscrito', '', 'negativo']);
  });

  // Rebanada 183: un fallo al descargar la 32-D no borra el último resultado conocido.
  const resumenDe = async (rfc, token = tokenAdmin) =>
    (await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, token)).body.revisiones.filter((x) => x.rfc === rfc);
  const diaDe = (valor) => fechaLocal(new Date(String(valor).replace(' ', 'T'))).slice(0, 10);

  test('si la descarga de hoy falla, se conserva el negativo anterior con su fecha y su PDF', async () => {
    const rfc = 'ZZT111111KK1';
    const antes = haceDias(2);
    const r = await enviar([
      revision({ rfc, fecha_revision: haceDias(6), opinion: 'positivo' }),
      revision({ rfc, fecha_revision: antes, opinion: 'negativo' }),
      revision({ rfc, fecha_revision: ahora(), opinion_ok: false, opinion: '' }),
    ]);
    await subirPdf(`/sat/revisiones/${r.body.revisiones[1].id}/pdf/32d`, PDF);
    const filas = await resumenDe(rfc);
    assert.strictEqual(filas.length, 1, 'una fila por RFC');
    const [c] = filas;
    assert.strictEqual(c.opinion, 'pendiente', 'sigue faltando la de hoy');
    assert.strictEqual(c.constancia, 'hoy');
    assert.strictEqual(c.opinionResultado, 'negativo');
    assert.strictEqual(diaDe(c.fechaOpinion), antes.slice(0, 10));
    assert.strictEqual(diaDe(c.fechaRevision), ahora().slice(0, 10), 'la fecha de la revisión no cambia');
    assert.strictEqual(c.tieneOpinion, true, 'el PDF anterior se puede abrir');
  });

  test('si ya se obtuvo la opinión hoy, un intento posterior fallido no la vuelve pendiente', async () => {
    const rfc = 'ZZT121212LL2';
    const hoy = ahora().slice(0, 10);
    await enviar([
      revision({ rfc, fecha_revision: `${hoy} 00:00:01`, opinion: 'positivo' }),
      revision({ rfc, fecha_revision: `${hoy} 23:59:58`, opinion_ok: false, opinion: '' }),
    ]);
    const [c] = await resumenDe(rfc);
    assert.deepStrictEqual([c.opinion, c.opinionResultado], ['positivo', 'positivo']);
    assert.strictEqual(diaDe(c.fechaOpinion), hoy);
  });

  test('sin ninguna opinión, no hay fecha ni PDF que mostrar', async () => {
    const rfc = 'ZZT131313MM3';
    await enviar([revision({ rfc, opinion_ok: false, opinion: '' })]);
    const [c] = await resumenDe(rfc);
    assert.deepStrictEqual([c.opinion, c.opinionResultado, c.fechaOpinion, c.tieneOpinion], ['pendiente', null, null, false]);
  });

  test('los días de la e.firma se cuentan desde su vencimiento contra la fecha de hoy', async () => {
    const rfc = 'ZZT060606FF6';
    const en10 = new Date();
    en10.setDate(en10.getDate() + 10);
    const vence = `${en10.getFullYear()}-${dos(en10.getMonth() + 1)}-${dos(en10.getDate())}`;
    await enviar([revision({ rfc, fecha_revision: haceDias(4), efirma_vence: vence, efirma_dias: 400 })]);
    const r = await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenAdmin);
    const c = r.body.revisiones.find((x) => x.rfc === rfc);
    assert.strictEqual(c.efirmaDias, 10);
  });

  test('sin vencimiento, los días guardados de la e.firma descuentan los días desde la revisión', async () => {
    const rfc = 'ZZT070707GG7';
    await enviar([revision({ rfc, fecha_revision: haceDias(4), efirma_vence: null, efirma_dias: 20 })]);
    const r = await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenAdmin);
    const c = r.body.revisiones.find((x) => x.rfc === rfc);
    assert.strictEqual(c.efirmaDias, 16);
  });

  test('un contador sin la fila del módulo recibe 403; con ella solo ve los clientes de su cartera', async () => {
    for (const ruta of ['/sat/resumen', `/sat/clientes/${RFC_A}/pdf/csf`]) {
      assert.strictEqual((await peticion(servidor.puerto, 'GET', ruta, undefined, tokenContador)).statusCode, 403, ruta);
    }
    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', 'contador')", [contador.id]);

    const sinCartera = await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenContador);
    assert.strictEqual(sinCartera.statusCode, 200);
    assert.strictEqual(sinCartera.body.revisiones.some((x) => x.rfc === RFC_A || x.rfc === RFC_B), false);
    assert.strictEqual((await peticion(servidor.puerto, 'GET', `/sat/clientes/${RFC_A}/pdf/csf`, undefined, tokenContador)).statusCode, 404);

    const [clienteA] = await query('SELECT id FROM clientes WHERE rfc = ?', [RFC_A]);
    await query('INSERT INTO cliente_contador (cliente_id, usuario_id) VALUES (?, ?)', [clienteA.id, contador.id]);

    const conCartera = await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenContador);
    assert.strictEqual(conCartera.statusCode, 200);
    assert.strictEqual(conCartera.body.revisiones.some((x) => x.rfc === RFC_A), true);
    assert.strictEqual(conCartera.body.revisiones.some((x) => x.rfc === RFC_B), false);
    assert.strictEqual((await peticion(servidor.puerto, 'GET', `/sat/clientes/${RFC_A}/pdf/csf`, undefined, tokenContador)).statusCode, 200);

    await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'sat', 'monitoreo', 'sin_acceso')", [contador.id]);
    assert.strictEqual((await peticion(servidor.puerto, 'GET', '/sat/resumen', undefined, tokenContador)).statusCode, 403, 'una excepción lo quita');
  });

  test('un auxiliar con el módulo encendido solo consulta los clientes de su contador y no puede modificar nada (186)', async () => {
    const auxiliar = await crearUsuarioDePrueba('auxiliar');
    const jefe = await crearUsuarioDePrueba('contador');
    const token = await iniciarSesion(servidor.puerto, auxiliar.correo, auxiliar.password);
    const pedir = (metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, token);
    assert.strictEqual((await pedir('GET', '/sat/resumen')).statusCode, 403, 'sin el módulo no entra');

    await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', 'auxiliar')", [auxiliar.id]);
    await query('INSERT INTO contador_auxiliar (contador_id, auxiliar_id) VALUES (?, ?)', [jefe.id, auxiliar.id]);
    const [clienteA] = await query('SELECT id FROM clientes WHERE rfc = ?', [RFC_A]);
    await query('INSERT INTO cliente_contador (cliente_id, usuario_id) VALUES (?, ?)', [clienteA.id, jefe.id]);

    const resumen = await pedir('GET', '/sat/resumen');
    assert.strictEqual(resumen.statusCode, 200);
    assert.deepStrictEqual(resumen.body.revisiones.map((x) => x.rfc), [RFC_A]);
    assert.strictEqual((await pedir('GET', `/sat/clientes/${RFC_A}/pdf/csf`)).statusCode, 200);
    const historial = await pedir('GET', `/sat/clientes/${RFC_A}/revisiones`);
    assert.strictEqual(historial.statusCode, 200);
    assert.ok(historial.body.revisiones.length > 0);
    assert.strictEqual((await pedir('GET', `/sat/clientes/${RFC_B}/pdf/csf`)).statusCode, 404, 'cliente ajeno');

    for (const [metodo, ruta, cuerpo] of [
      ['POST', '/sat/importar/revisiones', { revisiones: [revision()] }],
      ['PUT', '/sat/importar/revisiones/1/pdf/csf', {}],
      ['GET', '/sat/descarga/orden'],
      ['POST', '/sat/descarga/orden', {}],
      ['GET', '/sat/motor/clientes'],
      ['POST', '/sat/motor/detener', {}],
      ['GET', '/sat/efirma/llave-publica'],
      ['GET', '/sat/efirma/solicitudes'],
      ['POST', '/sat/efirma/solicitudes', {}],
    ]) {
      assert.strictEqual((await pedir(metodo, ruta, cuerpo)).statusCode, 403, `${metodo} ${ruta}`);
    }
  });

  test('el contador ve también los clientes de sus auxiliares; los compañeros no ven los propios del otro (188)', async () => {
    const RFC_EQUIPO = 'ZZT090909EQ8';
    const cuentas = {
      jefe: await crearUsuarioDePrueba('contador'),
      otroContador: await crearUsuarioDePrueba('contador'),
      auxiliar: await crearUsuarioDePrueba('auxiliar'),
      companero: await crearUsuarioDePrueba('auxiliar'),
    };
    const { jefe, otroContador, auxiliar, companero } = cuentas;
    const tokens = {};
    for (const [quien, cuenta] of Object.entries(cuentas)) {
      const rol = quien === 'jefe' || quien === 'otroContador' ? 'contador' : 'auxiliar';
      await query("INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'sat', ?)", [cuenta.id, rol]);
      tokens[quien] = await iniciarSesion(servidor.puerto, cuenta.correo, cuenta.password);
    }
    await query('INSERT INTO contador_auxiliar (contador_id, auxiliar_id) VALUES (?, ?), (?, ?)', [jefe.id, auxiliar.id, jefe.id, companero.id]);
    const cliente = await query("INSERT INTO clientes (nombre, rfc) VALUES ('zz_test_cliente SAT equipo', ?)", [RFC_EQUIPO]);
    await query('INSERT INTO cliente_contador (cliente_id, usuario_id) VALUES (?, ?)', [cliente.insertId, auxiliar.id]);
    const { id } = (await enviar([revision({ rfc: RFC_EQUIPO, nombre: 'zz_test_cliente SAT equipo' })])).body.revisiones[0];
    assert.strictEqual((await subirPdf(`/sat/revisiones/${id}/pdf/csf`, PDF)).statusCode, 200);

    const loVe = async (quien) => {
      const pedir = (ruta) => peticion(servidor.puerto, 'GET', ruta, undefined, tokens[quien]);
      return {
        tabla: (await pedir('/sat/resumen')).body.revisiones.some((x) => x.rfc === RFC_EQUIPO),
        historial: (await pedir(`/sat/clientes/${RFC_EQUIPO}/revisiones`)).body.revisiones?.length > 0,
        pdf: (await pedir(`/sat/clientes/${RFC_EQUIPO}/pdf/csf`)).statusCode === 200,
        pdfPorId: (await pedir(`/sat/revisiones/${id}/pdf/csf`)).statusCode === 200,
      };
    };
    const todo = { tabla: true, historial: true, pdf: true, pdfPorId: true };
    const nada = { tabla: false, historial: false, pdf: false, pdfPorId: false };
    assert.deepStrictEqual(await loVe('auxiliar'), todo, 'es su cliente');
    assert.deepStrictEqual(await loVe('jefe'), todo, 'es de su equipo');
    assert.deepStrictEqual(await loVe('companero'), nada, 'es del otro auxiliar');
    assert.deepStrictEqual(await loVe('otroContador'), nada, 'es de otro equipo');

    await query('DELETE FROM contador_auxiliar WHERE auxiliar_id = ?', [auxiliar.id]);
    assert.deepStrictEqual(await loVe('jefe'), nada, 'el auxiliar dejó el equipo');
  });

  test('sin sesión el resumen y los PDFs dan 401', async () => {
    assert.strictEqual((await peticion(servidor.puerto, 'GET', '/sat/resumen')).statusCode, 401);
    assert.strictEqual((await peticion(servidor.puerto, 'GET', `/sat/clientes/${RFC_A}/pdf/csf`)).statusCode, 401);
  });
});

describe('SAT: historial del visor (177)', () => {
  const RFC_H = 'ZZT050505EE5';
  const insertar = (fecha, csf, opinion) =>
    query('INSERT INTO sat_revisiones (rfc, nombre, fecha_revision, csf_ok, opinion_ok, csf_archivo, opinion_archivo) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      RFC_H,
      'zz_test historial',
      fecha,
      csf ? 1 : 0,
      opinion ? 1 : 0,
      csf ? 'zz/csf.pdf' : null,
      opinion ? 'zz/32d.pdf' : null,
    ]);
  const historial = async () =>
    (await peticion(servidor.puerto, 'GET', `/sat/clientes/${RFC_H}/revisiones`, undefined, tokenAdmin)).body.revisiones;

  test('manda el primer intento del día de cada documento, no todas las corridas', async () => {
    await insertar('2026-01-05 07:00:00', false, false);
    await insertar('2026-01-05 10:30:00', true, false);
    await insertar('2026-01-05 13:30:00', true, true);
    await insertar('2026-01-05 16:00:00', true, true);
    await insertar('2026-01-06 07:00:00', true, true);
    await insertar('2026-01-06 10:30:00', true, true);
    const horas = (await historial()).map((x) => fechaLocal(new Date(String(x.fechaRevision).replace(' ', 'T'))));
    assert.deepStrictEqual(horas, ['2026-01-06 07:00:00', '2026-01-05 13:30:00', '2026-01-05 10:30:00']);
  });

  test('llega más allá de 60 corridas', async () => {
    for (let i = 0; i < 70; i += 1) {
      const d = new Date(2025, 0, 1 + i, 7, 0, 0);
      await insertar(fechaLocal(d), true, true);
    }
    assert.strictEqual((await historial()).length, 73);
  });
});

describe('SAT: importación desde el navegador (con sesión)', () => {
  const importar = (revisiones, token = tokenAdmin) =>
    peticion(servidor.puerto, 'POST', '/sat/importar/revisiones', { revisiones }, token);
  const RFC_C = 'ZZT040404DD4';

  test('el administrador importa un lote y sube su PDF sin usar la clave del programa', async () => {
    const r = await importar([revision({ rfc: RFC_C, nombre: 'zz_test importada' })]);
    assert.strictEqual(r.statusCode, 200);
    const id = r.body.revisiones[0].id;
    const pdf = await subirPdf(`/sat/importar/revisiones/${id}/pdf/csf`, PDF, { Authorization: `Bearer ${tokenAdmin}` });
    assert.strictEqual(pdf.statusCode, 200);
    const g = await peticion(servidor.puerto, 'GET', `/sat/clientes/${RFC_C}/pdf/csf`, undefined, tokenAdmin);
    assert.strictEqual(g.statusCode, 200);
  });

  test('aplica las mismas validaciones que la recepción del programa', async () => {
    assert.strictEqual((await importar([revision({ rfc: 'XX' })])).statusCode, 400);
    assert.strictEqual((await importar([])).statusCode, 400);
    const nofdf = await subirPdf('/sat/importar/revisiones/1/pdf/csf', Buffer.from('no'), { Authorization: `Bearer ${tokenAdmin}` });
    assert.ok([400, 404].includes(nofdf.statusCode));
  });

  test('sin sesión da 401, y con solo lectura o sin acceso da 403', async () => {
    assert.strictEqual((await importar([revision()], null)).statusCode, 401);
    assert.strictEqual((await importar([revision()], tokenContador)).statusCode, 403);
    await query("UPDATE usuario_permisos SET nivel = 'lectura' WHERE usuario_id = ? AND modulo = 'sat'", [contador.id]);
    assert.strictEqual((await importar([revision()], tokenContador)).statusCode, 403);
    assert.strictEqual(
      (await subirPdf('/sat/importar/revisiones/1/pdf/csf', PDF, { Authorization: `Bearer ${tokenContador}` })).statusCode,
      403
    );
  });

  test('la clave del programa no sirve en las rutas de importación', async () => {
    const r = await peticion(servidor.puerto, 'POST', '/sat/importar/revisiones', { revisiones: [revision()] }, null, conClave);
    assert.strictEqual(r.statusCode, 401);
  });
});

describe('SAT: administración y ejecución del motor', () => {
  test('exige sesión y permiso de edición', async () => {
    assert.strictEqual((await peticion(servidor.puerto, 'GET', '/sat/motor/estado')).statusCode, 401);
    assert.strictEqual((await peticion(servidor.puerto, 'GET', '/sat/motor/estado', undefined, tokenContador)).statusCode, 403);
    assert.strictEqual((await peticion(servidor.puerto, 'POST', '/sat/motor/ejecutar', {}, tokenContador)).statusCode, 403);
    assert.strictEqual((await peticion(servidor.puerto, 'POST', '/sat/motor/detener', {})).statusCode, 401);
    assert.strictEqual((await peticion(servidor.puerto, 'POST', '/sat/motor/detener', {}, tokenContador)).statusCode, 403);
  });

  test('detener sin una descarga en curso responde 409', async () => {
    const respuesta = await peticion(servidor.puerto, 'POST', '/sat/motor/detener', {}, tokenAdmin);
    assert.strictEqual(respuesta.statusCode, 409);
    assert.match(respuesta.body.mensaje, /no hay una descarga en curso/i);
  });

  test('al detener, el candado del motor se borra solo si su proceso ya no existe', () => {
    const { soltarCandadoHuerfano } = require('../src/controllers/satMotorController');
    const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'zz_test_sat_candado_'));
    const candado = path.join(carpeta, 'corrida_en_curso.json');
    try {
      fs.writeFileSync(candado, JSON.stringify({ pid: process.pid }));
      assert.strictEqual(soltarCandadoHuerfano(candado), false, 'un proceso vivo conserva su candado');
      assert.ok(fs.existsSync(candado));

      fs.writeFileSync(candado, JSON.stringify({ pid: 2147483646 }));
      assert.strictEqual(soltarCandadoHuerfano(candado), true, 'el candado de un proceso terminado se borra');
      assert.ok(!fs.existsSync(candado));

      assert.strictEqual(soltarCandadoHuerfano(candado), false, 'sin candado no hay nada que borrar');
    } finally {
      fs.rmSync(carpeta, { recursive: true, force: true });
    }
  });

  test('reporta disponibilidad y valida datos de registro y ejecución', async () => {
    const estado = await peticion(servidor.puerto, 'GET', '/sat/motor/estado', undefined, tokenAdmin);
    assert.strictEqual(estado.statusCode, 200);
    assert.strictEqual(typeof estado.body.disponible, 'boolean');
    assert.strictEqual(estado.body.enCurso, false);

    const sinCer = await peticion(servidor.puerto, 'POST', '/sat/motor/clientes', { keyBase64: 'AA==', contrasena: '123' }, tokenAdmin);
    assert.ok([400, 503].includes(sinCer.statusCode));

    const rfcMalo = await peticion(servidor.puerto, 'PATCH', '/sat/motor/clientes/INVALIDO', { activo: true }, tokenAdmin);
    assert.ok([400, 503].includes(rfcMalo.statusCode));

    const soloMalo = await peticion(servidor.puerto, 'POST', '/sat/motor/ejecutar', { solo: 'XX' }, tokenAdmin);
    assert.ok([400, 503].includes(soloMalo.statusCode));
  });

  test('sin entorno de Python responde disponible: false y 503 al operar', async () => {
    const anterior = process.env.SAT_HERRAMIENTAS_DIR;
    process.env.SAT_HERRAMIENTAS_DIR = path.join(os.tmpdir(), 'zz_test_sat_inexistente');
    try {
      const estado = await peticion(servidor.puerto, 'GET', '/sat/motor/estado', undefined, tokenAdmin);
      assert.strictEqual(estado.statusCode, 200);
      assert.strictEqual(estado.body.disponible, false);

      const lista = await peticion(servidor.puerto, 'GET', '/sat/motor/clientes', undefined, tokenAdmin);
      assert.strictEqual(lista.statusCode, 200);
      assert.strictEqual(lista.body.disponible, false);
      assert.deepStrictEqual(lista.body.clientes, []);

      const ejec = await peticion(servidor.puerto, 'POST', '/sat/motor/ejecutar', {}, tokenAdmin);
      assert.strictEqual(ejec.statusCode, 503);
    } finally {
      if (anterior === undefined) delete process.env.SAT_HERRAMIENTAS_DIR;
      else process.env.SAT_HERRAMIENTAS_DIR = anterior;
    }
  });
});
