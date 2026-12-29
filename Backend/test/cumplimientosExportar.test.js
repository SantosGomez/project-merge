const assert = require('node:assert');
const { describe, test, before, after, afterEach } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearClienteDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const { escaparCelda, armarCsv } = require('../src/utils/cumplimientosCsv');

/**
 * Rebanada 124: GET /cumplimientos/exportar descarga el tablero del mes (todas las filas del alcance y de los filtros)
 * como CSV para Excel: BOM, coma, comillas escapadas y protección contra fórmulas. Requiere MariaDB (XAMPP, 3306),
 * base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

const PERIODO = '2026-05';
const BOM = '﻿';

let servidor;
const cuentas = {};
const tokens = {};
let iva;
let diot;

const pedir = (quien, ruta) => peticion(servidor.puerto, 'GET', ruta, undefined, tokens[quien]);
const exportar = (quien, extra = '') => pedir(quien, `/cumplimientos/exportar?periodo=${PERIODO}&q=zz_test_cliente_${extra}`);

/** Lector mínimo de CSV (comillas dobles escapadas con comillas) para comprobar el resultado. */
function leerCsv(texto) {
  const filas = [];
  let fila = [];
  let celda = '';
  let entreComillas = false;
  const cuerpo = texto.startsWith(BOM) ? texto.slice(1) : texto;
  for (let i = 0; i < cuerpo.length; i += 1) {
    const c = cuerpo[i];
    if (entreComillas) {
      if (c === '"' && cuerpo[i + 1] === '"') {
        celda += '"';
        i += 1;
      } else if (c === '"') entreComillas = false;
      else celda += c;
    } else if (c === '"') entreComillas = true;
    else if (c === ',') {
      fila.push(celda);
      celda = '';
    } else if (c === '\r' && cuerpo[i + 1] === '\n') {
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = '';
      i += 1;
    } else celda += c;
  }
  if (celda !== '' || fila.length > 0) {
    fila.push(celda);
    filas.push(fila);
  }
  return filas;
}

async function clienteDe(quien, obligaciones = [iva]) {
  const cliente = await crearClienteDePrueba(cuentas[quien].id);
  for (const o of obligaciones) {
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, o.id]);
  }
  return cliente;
}

const celda = (clienteId, obligacionId, estado, fechaLimite = null) =>
  query(
    `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE estado = VALUES(estado), fecha_limite = VALUES(fecha_limite)`,
    [clienteId, obligacionId, PERIODO, estado, fechaLimite],
  );

before(async () => {
  await prepararBaseDeDatos();
  const [base] = await query('SELECT DATABASE() AS base');
  assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
  servidor = await iniciarServidor();
  const roles = { administrador: 'administrador', contador: 'contador', contadorOtro: 'contador', sistemas: 'usuarios_de_sistema' };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  const catalogo = (await pedir('administrador', '/cumplimientos/obligaciones')).body.obligaciones;
  iva = catalogo.find((o) => o.nombre === 'Pagos Definitivos de IVA');
  diot = catalogo.find((o) => o.nombre === 'DIOT');
});

afterEach(async () => {
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
});

after(async () => {
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('escaparCelda (protección y comillas)', () => {
  test('prefija con apóstrofo lo que Excel leería como fórmula', () => {
    for (const texto of ['=1+1', '+1', '-1', '@SUMA(A1)', '\tx', '\rx']) {
      assert.ok(escaparCelda(texto).includes(`'${texto}`), texto);
    }
  });

  test('no toca el texto normal ni los números', () => {
    assert.strictEqual(escaparCelda('Pendiente (17-06-2026)'), 'Pendiente (17-06-2026)');
    assert.strictEqual(escaparCelda(null), '');
    assert.strictEqual(escaparCelda(undefined), '');
    assert.strictEqual(escaparCelda(5), '5');
  });

  test('encierra entre comillas lo que lleva coma, comillas o saltos, y duplica las comillas', () => {
    assert.strictEqual(escaparCelda('a,b'), '"a,b"');
    assert.strictEqual(escaparCelda('di "hola"'), '"di ""hola"""');
    assert.strictEqual(escaparCelda('una\nlínea'), '"una\nlínea"');
  });

  test('armarCsv pone BOM, separa con coma y termina las filas con CRLF', () => {
    const csv = armarCsv([['A', 'B'], ['1', 'x,y']]);
    assert.strictEqual(csv, `${BOM}A,B\r\n1,"x,y"\r\n`);
  });
});

describe('GET /cumplimientos/exportar', () => {
  test('responde CSV UTF-8 con BOM, nombre de archivo fijo y encabezado esperado', async () => {
    await clienteDe('contador');
    const r = await exportar('contador');
    assert.strictEqual(r.statusCode, 200);
    assert.match(r.headers['content-type'], /^text\/csv; charset=utf-8/);
    assert.strictEqual(r.headers['content-disposition'], `attachment; filename="cumplimientos-${PERIODO}.csv"`);
    assert.strictEqual(typeof r.body, 'string');
    assert.ok(r.body.startsWith(BOM));
    const [encabezado] = leerCsv(r.body);
    assert.deepStrictEqual(encabezado.slice(0, 3), ['Cliente', 'RFC', 'Contador']);
    // Rebanada 148: las anuales solo salen en su mes, y mayo no es el suyo.
    const catalogo = (await pedir('contador', '/cumplimientos/obligaciones')).body.obligaciones.filter((o) => !o.mes_entrega && !o.desde);
    assert.strictEqual(encabezado.length, 3 + catalogo.length * 2);
    assert.strictEqual(encabezado[3], catalogo[0].nombre);
    assert.strictEqual(encabezado[4], `${catalogo[0].nombre}: semáforo`);
  });

  test('una fila por cliente con cliente, RFC, contador, estado con fecha límite y semáforo', async () => {
    const a = await clienteDe('contador', [iva, diot]);
    await query('UPDATE clientes SET rfc = ? WHERE id = ?', ['AAA010101AAA', a.id]);
    await celda(a.id, iva.id, 'pendiente', '2026-06-17');
    await celda(a.id, diot.id, 'presentado', '2026-06-17');
    const r = await exportar('contador');
    const filas = leerCsv(r.body);
    const encabezado = filas[0];
    const fila = filas.find((f) => f[0] === a.nombre);
    assert.ok(fila);
    assert.strictEqual(fila[1], 'AAA010101AAA');
    assert.strictEqual(fila[2], cuentas.contador.nombre);
    const columna = (nombre) => encabezado.indexOf(nombre);
    assert.strictEqual(fila[columna('Pagos Definitivos de IVA')], 'Pendiente (17-06-2026)');
    assert.strictEqual(fila[columna('Pagos Definitivos de IVA: semáforo')], 'Vencido');
    assert.strictEqual(fila[columna('DIOT')], 'Presentado (17-06-2026)');
    assert.strictEqual(fila[columna('DIOT: semáforo')], 'Cumplido');
  });

  test('una obligación que no aplica al cliente queda vacía; sin celda guardada sale Pendiente y Sin fecha', async () => {
    const a = await clienteDe('contador', [iva]);
    const r = await exportar('contador');
    const filas = leerCsv(r.body);
    const fila = filas.find((f) => f[0] === a.nombre);
    assert.strictEqual(fila[filas[0].indexOf('Pagos Definitivos de IVA')], 'Pendiente');
    assert.strictEqual(fila[filas[0].indexOf('Pagos Definitivos de IVA: semáforo')], 'Sin fecha');
    assert.strictEqual(fila[filas[0].indexOf('DIOT')], '');
    assert.strictEqual(fila[filas[0].indexOf('DIOT: semáforo')], '');
  });

  test('escapa comas y comillas del nombre y neutraliza fórmulas del RFC', async () => {
    const a = await clienteDe('contador');
    const nombre = `${a.nombre} "S.A., de C.V."`;
    await query('UPDATE clientes SET nombre = ?, rfc = ? WHERE id = ?', [nombre, '=1+1', a.id]);
    const r = await exportar('contador');
    assert.ok(r.body.includes('"' + nombre.replace(/"/g, '""') + '"'));
    const fila = leerCsv(r.body).find((f) => f[0] === nombre);
    assert.strictEqual(fila[1], "'=1+1");
  });

  test('trae todas las filas, no solo la primera página', async () => {
    for (let i = 0; i < 27; i += 1) await clienteDe('contador');
    const r = await exportar('contador');
    assert.strictEqual(leerCsv(r.body).length - 1, 27);
  });

  test('varios contadores del cliente se separan con punto y coma', async () => {
    const a = await clienteDe('contador');
    await query('INSERT INTO cliente_contador (cliente_id, usuario_id) VALUES (?, ?)', [a.id, cuentas.contadorOtro.id]);
    const r = await exportar('administrador');
    const fila = leerCsv(r.body).find((f) => f[0] === a.nombre);
    const nombres = fila[2].split('; ').sort();
    assert.deepStrictEqual(nombres, [cuentas.contador.nombre, cuentas.contadorOtro.nombre].sort());
  });

  test('alcance: el contador solo exporta su cartera; el administrador, todo', async () => {
    const mio = await clienteDe('contador');
    const ajeno = await clienteDe('contadorOtro');
    const delContador = leerCsv((await exportar('contador')).body).map((f) => f[0]);
    assert.ok(delContador.includes(mio.nombre));
    assert.ok(!delContador.includes(ajeno.nombre));
    const delAdmin = leerCsv((await exportar('administrador')).body).map((f) => f[0]);
    assert.ok(delAdmin.includes(mio.nombre) && delAdmin.includes(ajeno.nombre));
  });

  test('respeta los filtros: contador (administrador), semáforo, búsqueda y orden', async () => {
    const a = await clienteDe('contador');
    const b = await clienteDe('contadorOtro');
    await celda(a.id, iva.id, 'pendiente', '2026-06-17');
    const porContador = leerCsv((await exportar('administrador', `&contadorId=${cuentas.contador.id}`)).body).map((f) => f[0]);
    assert.ok(porContador.includes(a.nombre) && !porContador.includes(b.nombre));
    const vencidos = leerCsv((await exportar('administrador', '&semaforo=vencido')).body).map((f) => f[0]);
    assert.ok(vencidos.includes(a.nombre) && !vencidos.includes(b.nombre));
    const buscado = leerCsv((await pedir('administrador', `/cumplimientos/exportar?periodo=${PERIODO}&q=${a.nombre}`)).body);
    assert.deepStrictEqual(buscado.slice(1).map((f) => f[0]), [a.nombre]);
    assert.strictEqual((await exportar('administrador', '&orden=fecha_limite')).statusCode, 200);
  });

  test('el contador no puede filtrar por contador (403) y los parámetros inválidos dan 400', async () => {
    assert.strictEqual((await exportar('contador', `&contadorId=${cuentas.contadorOtro.id}`)).statusCode, 403);
    for (const ruta of [
      '/cumplimientos/exportar',
      '/cumplimientos/exportar?periodo=2026-13',
      `/cumplimientos/exportar?periodo=${PERIODO}&semaforo=otro`,
      `/cumplimientos/exportar?periodo=${PERIODO}&orden=otro`,
    ]) {
      const r = await pedir('administrador', ruta);
      assert.strictEqual(r.statusCode, 400, ruta);
      assert.ok(r.body.mensaje);
    }
  });

  test('sin sesión 401 y sin permiso en cumplimientos 403', async () => {
    assert.strictEqual((await peticion(servidor.puerto, 'GET', `/cumplimientos/exportar?periodo=${PERIODO}`)).statusCode, 401);
    assert.strictEqual((await exportar('sistemas')).statusCode, 403);
  });
});
