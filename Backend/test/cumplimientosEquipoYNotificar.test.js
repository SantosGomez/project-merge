const assert = require('node:assert');
const { describe, test, before, after, beforeEach, afterEach } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, crearClienteDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const { asignarAuxiliar } = require('../src/models/AuxiliarModel');
const { configurarCorreoPrueba } = require('../src/utils/correo');
const { configurarSalida } = require('../src/utils/bitacoraSeguridad');
const { limites } = require('../src/controllers/cumplimientoNotificarController');
const { armarAviso, armarAvisoDeObligacion } = require('../src/utils/avisoCumplimientoCliente');

/**
 * Rebanada 147: cumplimientos por persona para «Resumen del despacho» y notificación por correo al cliente.
 * Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`; el correo nunca sale.
 */

const PERIODO = '2026-05';
const AYER = '2020-01-01';
const LEJOS = '2099-12-31';
let servidor;
const cuentas = {};
const tokens = {};
let obligaciones;
let enviados;
let falla = false;
let colgado = false;
let restaurarCorreo;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const verAviso = (quien, cliente) => pedir(quien, 'GET', `/cumplimientos/clientes/${cliente.id}/notificacion?periodo=${PERIODO}`);
const notificar = (quien, cliente, cuerpo) =>
  pedir(quien, 'POST', `/cumplimientos/clientes/${cliente.id}/notificacion`, { periodo: PERIODO, ...cuerpo });

async function fijar(quien, seccion, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', ?, ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, seccion, nivel]
  );
}

async function clienteCon(contadorId, posiciones, { email = 'zz_test_cliente@ejemplo.com', ...opciones } = {}) {
  const cliente = await crearClienteDePrueba(contadorId, opciones);
  await query('UPDATE clientes SET email = ? WHERE id = ?', [email, cliente.id]);
  for (const posicion of posiciones) {
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, obligaciones[posicion].id]);
  }
  return cliente;
}

const capturar = (cliente, posicion, estado, { limite = null, cumplida = null, observaciones = null } = {}) =>
  query(
    `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite, fecha_cumplimiento, observaciones)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [cliente.id, obligaciones[posicion].id, PERIODO, estado, limite, cumplida, observaciones]
  );

before(async () => {
  await prepararBaseDeDatos();
  const [base] = await query('SELECT DATABASE() AS base');
  assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
  servidor = await iniciarServidor();
  const roles = { administrador: 'administrador', apoyo: 'contador', contador: 'contador', auxiliar: 'auxiliar', recepcion: 'recepcionista' };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  await asignarAuxiliar(cuentas.contador.id, cuentas.auxiliar.id);
  // Rebanada 187: las separadas empiezan en 2026-12; el periodo de estas pruebas es anterior.
  obligaciones = (await pedir('administrador', 'GET', '/cumplimientos/obligaciones')).body.obligaciones.filter((o) => !o.desde);
});

beforeEach(() => {
  enviados = [];
  falla = false;
  colgado = false;
  restaurarCorreo = configurarCorreoPrueba({
    async sendMail(opciones) {
      if (colgado) return new Promise(() => {});
      if (falla) throw new Error('servidor de correo caído');
      enviados.push(opciones);
    },
  });
});

afterEach(async () => {
  restaurarCorreo();
  const ids = Object.values(cuentas).map((c) => c.id);
  await query(`DELETE FROM usuario_permisos WHERE usuario_id IN (${ids.map(() => '?').join(', ')})`, ids);
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
});

after(async () => {
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('GET /cumplimientos/equipo', () => {
  const persona = (r, quien) => r.body.personas.find((p) => p.id === cuentas[quien].id);

  test('cuenta solo la cartera propia de cada quien y, aparte, lo que capturó', async () => {
    const delAuxiliar = await clienteCon(cuentas.auxiliar.id, [0, 1, 2, 3]);
    await capturar(delAuxiliar, 0, 'pendiente', { limite: AYER });
    await capturar(delAuxiliar, 1, 'presentado', { cumplida: AYER });
    await capturar(delAuxiliar, 2, 'no_aplica');
    const delContador = await clienteCon(cuentas.contador.id, [0]);
    await fijar('auxiliar', 'cumplimientos', 'edicion');
    // El auxiliar captura dos veces la misma celda del cliente de su contador: cuenta una sola obligación.
    for (const estado of ['en_proceso', 'presentado']) {
      const r = await pedir('auxiliar', 'PUT', `/cumplimientos/clientes/${delContador.id}/obligaciones/${obligaciones[0].id}/${PERIODO}`, { estado });
      assert.strictEqual(r.statusCode, 200);
    }
    const r = await pedir('administrador', 'GET', `/cumplimientos/equipo?periodo=${PERIODO}`);
    assert.strictEqual(r.statusCode, 200);
    const { nombre: _nombre, ...auxiliar } = persona(r, 'auxiliar');
    assert.deepStrictEqual(auxiliar, {
      id: cuentas.auxiliar.id, rol: 'auxiliar', clientes: 1, vencidos: 1, porVencer: 0, sinFecha: 1, pendientes: 2, cumplidos: 1, capturadas: 1,
    });
    const contador = persona(r, 'contador');
    assert.strictEqual(contador.clientes, 1);
    assert.strictEqual(contador.cumplidos, 1);
    assert.strictEqual(contador.capturadas, 0);
  });

  test('una persona sin clientes sale en cero; un cliente inactivo no cuenta; no salen otros roles', async () => {
    await clienteCon(cuentas.contador.id, [0], { activo: false });
    const r = await pedir('administrador', 'GET', `/cumplimientos/equipo?periodo=${PERIODO}`);
    assert.strictEqual(persona(r, 'contador').clientes, 0);
    assert.strictEqual(persona(r, 'contador').pendientes, 0);
    assert.strictEqual(persona(r, 'auxiliar').clientes, 0);
    assert.strictEqual(persona(r, 'recepcion'), undefined);
    assert.strictEqual(persona(r, 'administrador'), undefined);
    const roles = r.body.personas.map((p) => p.rol);
    assert.ok(roles.lastIndexOf('auxiliar') < roles.indexOf('contador'), 'primero los auxiliares');
  });

  test('sin «Resumen del despacho» da 403; con «lectura» se consulta', async () => {
    await fijar('auxiliar', 'cumplimientos', 'edicion');
    const rutas = [`/cumplimientos/equipo?periodo=${PERIODO}`, `/cumplimientos/equipo/${cuentas.auxiliar.id}?periodo=${PERIODO}`];
    for (const ruta of rutas) {
      for (const quien of ['apoyo', 'auxiliar', 'recepcion']) assert.strictEqual((await pedir(quien, 'GET', ruta)).statusCode, 403, `${quien} ${ruta}`);
    }
    await fijar('apoyo', 'resumen_despacho', 'lectura');
    for (const ruta of rutas) assert.strictEqual((await pedir('apoyo', 'GET', ruta)).statusCode, 200, ruta);
  });

  test('el detalle trae solo los clientes de esa persona, con filtro por semáforo', async () => {
    await fijar('apoyo', 'resumen_despacho', 'edicion');
    const vencido = await clienteCon(cuentas.auxiliar.id, [0]);
    await capturar(vencido, 0, 'pendiente', { limite: AYER });
    const alDia = await clienteCon(cuentas.auxiliar.id, [0]);
    await capturar(alDia, 0, 'pendiente', { limite: LEJOS });
    await clienteCon(cuentas.contador.id, [0]);
    const ruta = `/cumplimientos/equipo/${cuentas.auxiliar.id}?periodo=${PERIODO}`;
    const todos = await pedir('apoyo', 'GET', ruta);
    assert.deepStrictEqual(todos.body.clientes.map((c) => c.id).sort((a, b) => a - b), [vencido.id, alDia.id]);
    assert.strictEqual(todos.body.totales.pendientes, 2);
    const filtrado = await pedir('apoyo', 'GET', `${ruta}&semaforo=vencido`);
    assert.deepStrictEqual(filtrado.body.clientes.map((c) => c.id), [vencido.id]);
  });

  test('«sin asignar»: clientes activos sin contador ni auxiliar, en el resumen y en su propio tablero', async () => {
    await fijar('apoyo', 'resumen_despacho', 'lectura');
    const rutaDetalle = `/cumplimientos/equipo/sin-asignar?periodo=${PERIODO}&limite=100`;
    const leerCifras = async () => (await pedir('apoyo', 'GET', `/cumplimientos/equipo?periodo=${PERIODO}`)).body.sin_asignar;
    // La base local puede traer clientes sin asignar: se compara lo que agrega esta prueba.
    const antes = await leerCifras();
    const suelto = await clienteCon(null, [0, 1, 2]);
    await capturar(suelto, 0, 'pendiente', { limite: AYER });
    await capturar(suelto, 1, 'presentado', { cumplida: AYER });
    // Quien lo lleva no es contador ni auxiliar: tampoco sale en la lista por persona.
    const deRecepcion = await clienteCon(cuentas.recepcion.id, [0]);
    await capturar(deRecepcion, 0, 'pendiente', { limite: AYER });
    const asignado = await clienteCon(cuentas.auxiliar.id, [0]);
    await capturar(asignado, 0, 'pendiente', { limite: AYER });
    await clienteCon(null, [0], { activo: false });

    const despues = await leerCifras();
    const agregado = Object.fromEntries(Object.keys(despues).map((clave) => [clave, despues[clave] - antes[clave]]));
    assert.deepStrictEqual(agregado, { clientes: 2, vencidos: 2, porVencer: 0, sinFecha: 1, pendientes: 3, cumplidos: 1 });

    const detalle = await pedir('apoyo', 'GET', `${rutaDetalle}&semaforo=vencido`);
    assert.strictEqual(detalle.statusCode, 200);
    const ids = detalle.body.clientes.map((c) => c.id);
    assert.ok(ids.includes(suelto.id) && ids.includes(deRecepcion.id));
    assert.ok(!ids.includes(asignado.id));
    assert.strictEqual(detalle.body.totales.vencidos, despues.vencidos);
    const todos = await pedir('apoyo', 'GET', rutaDetalle);
    assert.strictEqual(todos.body.total, despues.clientes);
    assert.strictEqual((await pedir('contador', 'GET', rutaDetalle)).statusCode, 403);
  });

  test('valida el mes y la persona', async () => {
    assert.strictEqual((await pedir('administrador', 'GET', '/cumplimientos/equipo?periodo=mayo')).statusCode, 400);
    assert.strictEqual((await pedir('administrador', 'GET', `/cumplimientos/equipo/abc?periodo=${PERIODO}`)).statusCode, 400);
    assert.strictEqual((await pedir('administrador', 'GET', `/cumplimientos/equipo/${cuentas.recepcion.id}?periodo=${PERIODO}`)).statusCode, 404);
  });

  test('ver el despacho no deja editar clientes ajenos ni abre el tablero completo', async () => {
    await fijar('apoyo', 'resumen_despacho', 'edicion');
    const ajeno = await clienteCon(cuentas.auxiliar.id, [0]);
    const ruta = `/cumplimientos/clientes/${ajeno.id}/obligaciones/${obligaciones[0].id}/${PERIODO}`;
    assert.strictEqual((await pedir('apoyo', 'PUT', ruta, { estado: 'presentado' })).statusCode, 404);
    assert.strictEqual((await pedir('apoyo', 'GET', `/cumplimientos?periodo=${PERIODO}`)).body.total, 0);
  });
});

describe('Notificación al cliente', () => {
  test('la vista previa y el correo rápido recuerdan lo pendiente, sin observaciones ni nombres internos', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0, 1, 2]);
    await capturar(cliente, 0, 'en_proceso', { limite: '2026-06-18', observaciones: 'nota interna secreta' });
    await capturar(cliente, 1, 'pagado', { cumplida: '2026-06-10' });
    const previa = await verAviso('contador', cliente);
    assert.strictEqual(previa.statusCode, 200);
    assert.strictEqual(previa.body.correo, 'zz_test_cliente@ejemplo.com');
    assert.strictEqual(previa.body.aviso.tipo, 'pendientes');
    assert.deepStrictEqual(previa.body.aviso.detalles, [
      { etiqueta: obligaciones[0].nombre, valor: 'Fecha límite: 18 de junio de 2026' },
      { etiqueta: obligaciones[2].nombre, valor: 'Pendiente' },
    ]);
    const r = await notificar('contador', cliente, { tipo: 'pendientes' });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(enviados.length, 1);
    assert.strictEqual(enviados[0].to, 'zz_test_cliente@ejemplo.com');
    const [quien] = await query('SELECT nombre FROM usuarios WHERE id = ?', [cuentas.contador.id]);
    for (const cuerpo of [enviados[0].text, enviados[0].html]) {
      assert.match(cuerpo, /18 de junio de 2026/);
      assert.ok(!cuerpo.includes('nota interna secreta'));
      assert.ok(!cuerpo.includes(quien.nombre));
      assert.ok(!cuerpo.includes('http'));
    }
  });

  test('si el estado cambió desde la vista previa responde 409 y no envía', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    await capturar(cliente, 0, 'presentado', { cumplida: '2026-06-10' });
    const r = await notificar('contador', cliente, { tipo: 'pendientes' });
    assert.strictEqual(r.statusCode, 409);
    assert.strictEqual(enviados.length, 0);
  });

  test('la personalizada usa el texto escrito, con o sin la lista de obligaciones', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    const cuerpo = { personalizada: true, asunto: 'Estados de cuenta', mensaje: 'Hola <b>\nEnvíalos hoy' };
    assert.strictEqual((await notificar('contador', cliente, { ...cuerpo, incluir_obligaciones: true, tipo: 'pendientes' })).statusCode, 200);
    assert.strictEqual((await notificar('contador', cliente, cuerpo)).statusCode, 200);
    assert.strictEqual(enviados[0].subject, 'Estados de cuenta');
    assert.ok(enviados[0].text.includes(obligaciones[0].nombre));
    assert.ok(!enviados[1].text.includes(obligaciones[0].nombre));
    assert.ok(enviados[0].html.includes('Hola &lt;b&gt;<br />Envíalos hoy'), 'escapa el HTML y conserva los renglones');
  });

  test('la personalizada con lista responde 409 si el estado cambió desde la vista previa', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    await capturar(cliente, 0, 'presentado');
    const cuerpo = { personalizada: true, asunto: 'A', mensaje: 'Siguen pendientes', tipo: 'pendientes' };
    assert.strictEqual((await notificar('contador', cliente, { ...cuerpo, incluir_obligaciones: true })).statusCode, 409);
    assert.strictEqual(enviados.length, 0);
    assert.strictEqual((await notificar('contador', cliente, cuerpo)).statusCode, 200);
  });

  test('si el correo no responde a tiempo dice que no se sabe si salió (504)', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    const original = limites.envioMs;
    limites.envioMs = 50;
    colgado = true;
    try {
      const r = await notificar('contador', cliente, { tipo: 'pendientes' });
      assert.strictEqual(r.statusCode, 504);
      assert.match(r.body.mensaje, /no sabemos si el correo salió/);
    } finally {
      limites.envioMs = original;
    }
  });

  test('valida asunto, mensaje y mes de la personalizada', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    const malos = [
      [{ asunto: '', mensaje: 'x' }, 'asunto'],
      [{ asunto: 'a\nBcc: otro@ejemplo.com', mensaje: 'x' }, 'asunto'],
      [{ asunto: 'a'.repeat(151), mensaje: 'x' }, 'asunto'],
      [{ asunto: 'a', mensaje: '  ' }, 'mensaje'],
      [{ asunto: 'a', mensaje: 'x'.repeat(2001) }, 'mensaje'],
    ];
    for (const [cuerpo, campo] of malos) {
      const r = await notificar('contador', cliente, { personalizada: true, ...cuerpo });
      assert.strictEqual(r.statusCode, 400);
      assert.strictEqual(r.body.campo, campo);
    }
    assert.strictEqual((await notificar('contador', cliente, { periodo: 'mayo', tipo: 'pendientes' })).statusCode, 400);
    assert.strictEqual(enviados.length, 0);
  });

  test('sin correo válido no envía y la vista previa lo dice', async () => {
    for (const email of [null, 'sin-arroba', 'a@ejemplo.com, b@ejemplo.com']) {
      const cliente = await clienteCon(cuentas.contador.id, [0], { email });
      assert.strictEqual((await verAviso('contador', cliente)).body.correo, null);
      assert.strictEqual((await notificar('contador', cliente, { tipo: 'pendientes' })).statusCode, 400);
    }
    assert.strictEqual(enviados.length, 0);
  });

  test('sin nada que avisar la rápida da 400 y la personalizada sí sale', async () => {
    const cliente = await clienteCon(cuentas.contador.id, []);
    assert.strictEqual((await verAviso('contador', cliente)).body.aviso, null);
    assert.strictEqual((await notificar('contador', cliente, { tipo: 'pendientes' })).statusCode, 400);
    assert.strictEqual((await notificar('contador', cliente, { personalizada: true, asunto: 'A', mensaje: 'B' })).statusCode, 200);
  });

  test('si el servidor de correo falla responde 502, nunca éxito', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    falla = true;
    assert.strictEqual((await notificar('contador', cliente, { tipo: 'pendientes' })).statusCode, 502);
  });

  test('si falla el correo de un cumplimiento, la bitácora conserva el motivo del aviso y aparte la causa', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    falla = true;
    const lineas = [];
    const restaurar = configurarSalida((linea) => lineas.push(linea));
    try {
      const cuerpo = { obligacion_id: obligaciones[0].id, motivo: 'aprobacion', tipo: 'aprobacion' };
      assert.strictEqual((await notificar('contador', cliente, cuerpo)).statusCode, 502);
    } finally {
      restaurar();
    }
    const linea = lineas.find((l) => l.includes('cumplimiento_notificacion_fallida'));
    assert.match(linea, /"motivo":"aprobacion"/);
    assert.match(linea, /"causa":"/);
  });

  test('la personalizada de un cumplimiento lista solo esa obligación', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0, 1]);
    const cuerpo = { obligacion_id: obligaciones[0].id, motivo: 'informacion', tipo: 'informacion', personalizada: true, asunto: 'A', mensaje: 'B' };
    assert.strictEqual((await notificar('contador', cliente, { ...cuerpo, incluir_obligaciones: true })).statusCode, 200);
    assert.ok(enviados[0].text.includes(obligaciones[0].nombre));
    assert.ok(!enviados[0].text.includes(obligaciones[1].nombre));
  });

  test('alcance: cartera propia con Cumplimientos en edición; cualquier cliente solo con el despacho en edición', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    assert.strictEqual((await notificar('apoyo', cliente, { tipo: 'pendientes' })).statusCode, 404, 'cliente ajeno');
    await fijar('apoyo', 'resumen_despacho', 'lectura');
    assert.strictEqual((await notificar('apoyo', cliente, { tipo: 'pendientes' })).statusCode, 404, 'solo consulta el despacho');
    assert.strictEqual((await verAviso('apoyo', cliente)).statusCode, 404);
    await fijar('apoyo', 'resumen_despacho', 'edicion');
    assert.strictEqual((await notificar('apoyo', cliente, { tipo: 'pendientes' })).statusCode, 200);
    assert.strictEqual((await notificar('auxiliar', cliente, { tipo: 'pendientes' })).statusCode, 403, 'auxiliar sin la sección');
    await fijar('auxiliar', 'cumplimientos', 'lectura');
    assert.strictEqual((await notificar('auxiliar', cliente, { tipo: 'pendientes' })).statusCode, 403);
    await fijar('auxiliar', 'cumplimientos', 'edicion');
    assert.strictEqual((await notificar('auxiliar', cliente, { tipo: 'pendientes' })).statusCode, 200);
    const inactivo = await clienteCon(cuentas.contador.id, [0], { activo: false });
    assert.strictEqual((await notificar('administrador', inactivo, { tipo: 'pendientes' })).statusCode, 404);
    assert.strictEqual(enviados.length, 2);
  });
});

describe('Notificar a varios contactos (173)', () => {
  const PRINCIPAL = 'zz_test_cliente@ejemplo.com';
  const PAGOS = 'zz_test_pagos@ejemplo.com';
  const SOCIO = 'zz_test_socio@ejemplo.com';

  async function clienteConContactos() {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    await query("UPDATE clientes SET telefono = '55 1111 2222' WHERE id = ?", [cliente.id]);
    const contactos = [
      ['correo', PAGOS, 'Pagos', 1],
      ['correo', SOCIO, null, 0],
      ['correo', PRINCIPAL.toUpperCase(), null, 1],
      ['whatsapp', '+525533334444', 'Dueño', 1],
      ['whatsapp', '+525511112222', null, 1],
    ];
    for (const [orden, contacto] of contactos.entries()) {
      await query('INSERT INTO cliente_contactos (cliente_id, tipo, valor, nombre, recibe_avisos, orden) VALUES (?, ?, ?, ?, ?, ?)', [
        cliente.id,
        ...contacto,
        orden,
      ]);
    }
    return cliente;
  }

  test('la vista previa lista los contactos sin repetir y dice cuáles van marcados', async () => {
    const { body } = await verAviso('contador', await clienteConContactos());
    assert.deepStrictEqual(body.correos, [
      { valor: PRINCIPAL, nombre: null, principal: true, marcado: true },
      { valor: PAGOS, nombre: 'Pagos', principal: false, marcado: true },
      { valor: SOCIO, nombre: null, principal: false, marcado: false },
    ]);
    assert.deepStrictEqual(body.whatsapps, [
      { valor: '+525511112222', nombre: null, principal: true, marcado: true },
      { valor: '+525533334444', nombre: 'Dueño', principal: false, marcado: true },
    ]);
  });

  test('cada quien recibe su propio correo y nadie ve a los demás', async () => {
    const r = await notificar('contador', await clienteConContactos(), { tipo: 'pendientes', correos: [PRINCIPAL, PAGOS, PAGOS] });
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(r.body.resultados, [
      { correo: PRINCIPAL, estado: 'enviado' },
      { correo: PAGOS, estado: 'enviado' },
    ]);
    assert.deepStrictEqual(enviados.map((e) => e.to).sort(), [PRINCIPAL, PAGOS].sort());
    for (const correo of enviados) assert.ok(!correo.cc && !correo.bcc);
  });

  test('sin elegir destinatarios va solo al principal; ajenos dan 409 y listas vacías 400', async () => {
    const cliente = await clienteConContactos();
    assert.strictEqual((await notificar('contador', cliente, { tipo: 'pendientes', correos: [PRINCIPAL, 'ajeno@ejemplo.com'] })).statusCode, 409);
    for (const correos of [[], 'texto', [5]]) {
      assert.strictEqual((await notificar('contador', cliente, { tipo: 'pendientes', correos })).statusCode, 400);
    }
    assert.strictEqual(enviados.length, 0);
    assert.strictEqual((await notificar('contador', cliente, { tipo: 'pendientes' })).statusCode, 200);
    assert.deepStrictEqual(enviados.map((e) => e.to), [PRINCIPAL]);
  });

  test('un cliente sin correo principal puede avisarse a un contacto adicional', async () => {
    const cliente = await clienteConContactos();
    await query('UPDATE clientes SET email = NULL WHERE id = ?', [cliente.id]);
    assert.strictEqual((await notificar('contador', cliente, { tipo: 'pendientes' })).statusCode, 400);
    assert.strictEqual((await notificar('contador', cliente, { tipo: 'pendientes', correos: [PAGOS] })).statusCode, 200);
  });

  test('si uno falla y otro sale lo dice por correo; la bitácora solo guarda cantidades', async () => {
    const cliente = await clienteConContactos();
    const restaurarOtro = configurarCorreoPrueba({
      async sendMail(opciones) {
        if (opciones.to === PAGOS) throw new Error('buzón lleno');
        if (opciones.to === SOCIO) return new Promise(() => {});
        enviados.push(opciones);
      },
    });
    const original = limites.envioMs;
    limites.envioMs = 50;
    const lineas = [];
    const restaurar = configurarSalida((linea) => lineas.push(linea));
    try {
      const mixto = await notificar('contador', cliente, { tipo: 'pendientes', correos: [PAGOS, PRINCIPAL, SOCIO] });
      assert.strictEqual(mixto.statusCode, 200);
      assert.strictEqual(mixto.body.correo, PRINCIPAL);
      assert.deepStrictEqual(mixto.body.resultados.map((x) => x.estado), ['fallido', 'enviado', 'sin_confirmar']);
      const ninguno = await notificar('contador', cliente, { tipo: 'pendientes', correos: [PAGOS] });
      assert.strictEqual(ninguno.statusCode, 502);
      assert.deepStrictEqual(ninguno.body.resultados, [{ correo: PAGOS, estado: 'fallido' }]);
      assert.strictEqual((await notificar('contador', cliente, { tipo: 'pendientes', correos: [PAGOS, SOCIO] })).statusCode, 504);
    } finally {
      restaurar();
      restaurarOtro();
      limites.envioMs = original;
    }
    const linea = lineas.find((l) => l.includes('"cumplimiento_notificado"'));
    assert.match(linea, /"enviados":1,"fallidos":1,"sinConfirmar":1/);
    assert.ok(!lineas.filter((l) => l.includes('cumplimiento_')).some((l) => l.includes('@ejemplo.com')));
  });
});

describe('Notificación de un solo cumplimiento (147b)', () => {
  const posicionDe = (nombre) => obligaciones.findIndex((o) => o.nombre === nombre);
  const verUna = (quien, cliente, posicion, motivo) =>
    pedir(quien, 'GET', `/cumplimientos/clientes/${cliente.id}/notificacion?periodo=${PERIODO}&obligacion_id=${obligaciones[posicion].id}&motivo=${motivo}`);
  const una = (posicion, motivo) => ({ obligacion_id: obligaciones[posicion].id, motivo });

  test('cada motivo avisa solo de esa obligación, sin observaciones', async () => {
    const isr = posicionDe('Pagos Provisionales de ISR');
    const iva = posicionDe('Pagos Definitivos de IVA');
    const cliente = await clienteCon(cuentas.contador.id, [isr, iva]);
    await capturar(cliente, isr, 'en_proceso', { limite: '2026-06-18', observaciones: 'nota interna secreta' });
    const casos = [
      [
        'informacion',
        `Información pendiente: ${obligaciones[isr].nombre} de mayo de 2026`,
        `Nos falta información de tu parte para cumplir con la obligación «${obligaciones[isr].nombre}» de mayo de 2026. Envíanosla lo antes posible para poder presentarla.`,
      ],
      [
        'aprobacion',
        `Falta tu aprobación: ${obligaciones[isr].nombre} de mayo de 2026`,
        `Necesitamos tu aprobación para generar la línea de captura de «${obligaciones[isr].nombre}» de mayo de 2026, con la que podrás hacer el pago. Confírmanosla lo antes posible.`,
      ],
    ];
    for (const [motivo, asunto, mensaje] of casos) {
      enviados = [];
      const previa = await verUna('contador', cliente, isr, motivo);
      assert.strictEqual(previa.statusCode, 200);
      assert.deepStrictEqual(previa.body.aviso, {
        tipo: motivo,
        asunto,
        mensaje,
        detalles: [{ etiqueta: obligaciones[isr].nombre, valor: 'Fecha límite: 18 de junio de 2026' }],
      });
      const r = await notificar('contador', cliente, { ...una(isr, motivo), tipo: motivo });
      assert.strictEqual(r.statusCode, 200);
      assert.strictEqual(enviados.length, 1);
      assert.strictEqual(enviados[0].subject, asunto);
      for (const cuerpo of [enviados[0].text, enviados[0].html]) {
        assert.match(cuerpo, /18 de junio de 2026/);
        assert.ok(!cuerpo.includes(obligaciones[iva].nombre), 'no lista las demás pendientes');
        assert.ok(!cuerpo.includes('nota interna secreta'));
      }
    }
  });

  test('la aprobación de una obligación sin pago no habla de línea de captura', async () => {
    const diot = posicionDe('DIOT');
    const cliente = await clienteCon(cuentas.contador.id, [diot]);
    const { body } = await verUna('contador', cliente, diot, 'aprobacion');
    assert.strictEqual(
      body.aviso.mensaje,
      'Necesitamos tu aprobación para presentar «DIOT» de mayo de 2026. Confírmanosla lo antes posible.'
    );
    assert.deepStrictEqual(body.aviso.detalles, [{ etiqueta: 'DIOT', valor: 'Pendiente' }]);
  });

  test('si la obligación ya se cumplió, la rápida y la lista dan 409 y no envían', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0, 1]);
    await capturar(cliente, 0, 'presentado', { cumplida: '2026-06-10' });
    assert.strictEqual((await verUna('contador', cliente, 0, 'informacion')).body.aviso, null);
    assert.strictEqual((await notificar('contador', cliente, { ...una(0, 'informacion'), tipo: 'informacion' })).statusCode, 409);
    const propia = { ...una(0, 'informacion'), personalizada: true, asunto: 'A', mensaje: 'B' };
    assert.strictEqual((await notificar('contador', cliente, { ...propia, incluir_obligaciones: true, tipo: 'informacion' })).statusCode, 409);
    assert.strictEqual((await notificar('contador', cliente, { ...propia, incluir_obligaciones: true })).statusCode, 409);
    assert.strictEqual(enviados.length, 0);
    assert.strictEqual((await notificar('contador', cliente, propia)).statusCode, 200);
  });

  test('la obligación y el motivo van juntos y deben ser válidos (400)', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    const id = obligaciones[0].id;
    const malos = [{ obligacion_id: id }, { motivo: 'informacion' }, { obligacion_id: 'abc', motivo: 'informacion' }, { obligacion_id: id, motivo: 'otro' }];
    for (const datos of malos) {
      const ruta = `/cumplimientos/clientes/${cliente.id}/notificacion?periodo=${PERIODO}&${new URLSearchParams(datos)}`;
      assert.strictEqual((await pedir('contador', 'GET', ruta)).statusCode, 400, ruta);
      assert.strictEqual((await notificar('contador', cliente, { ...datos, tipo: 'pendientes' })).statusCode, 400, JSON.stringify(datos));
    }
    assert.strictEqual(enviados.length, 0);
  });

  test('una obligación que no es del cliente o está inactiva, o un cliente ajeno, dan 404', async () => {
    const cliente = await clienteCon(cuentas.contador.id, [0]);
    const [inactiva] = await query('SELECT id FROM cumplimiento_obligaciones WHERE activo = 0 LIMIT 1');
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, inactiva.id]);
    for (const obligacion_id of [obligaciones[1].id, inactiva.id]) {
      const r = await notificar('contador', cliente, { obligacion_id, motivo: 'informacion', tipo: 'informacion' });
      assert.strictEqual(r.statusCode, 404);
    }
    assert.strictEqual((await verUna('contador', cliente, 1, 'informacion')).statusCode, 404);
    assert.strictEqual((await verUna('apoyo', cliente, 0, 'informacion')).statusCode, 404);
    assert.strictEqual((await notificar('apoyo', cliente, { ...una(0, 'informacion'), tipo: 'informacion' })).statusCode, 404);
    assert.strictEqual(enviados.length, 0);
  });
});

test('armarAvisoDeObligacion: una obligación fuera del catálogo no lleva pago; cumplida o «No aplica» no avisa', () => {
  const o = (estado) => ({ nombre: 'Otra obligación', estado, fecha_limite: null, fecha_cumplimiento: null });
  assert.match(armarAvisoDeObligacion('2026-11', o('pendiente'), 'aprobacion').mensaje, /tu aprobación para presentar «Otra obligación» de noviembre de 2026\./);
  for (const estado of ['presentado', 'pagado', 'no_aplica']) assert.strictEqual(armarAvisoDeObligacion('2026-11', o(estado), 'informacion'), null);
});

test('armarAviso: todo cumplido informa lo presentado y pagado; solo «No aplica» no avisa', () => {
  const o = (nombre, estado, fecha_cumplimiento = null) => ({ nombre, estado, fecha_limite: null, fecha_cumplimiento });
  const aviso = armarAviso('2026-11', [o('IVA', 'presentado', '2026-12-09'), o('ISR', 'pagado'), o('DIOT', 'no_aplica')]);
  assert.strictEqual(aviso.tipo, 'cumplidas');
  assert.match(aviso.asunto, /noviembre de 2026/);
  assert.deepStrictEqual(aviso.detalles, [
    { etiqueta: 'IVA', valor: 'Presentada el 9 de diciembre de 2026' },
    { etiqueta: 'ISR', valor: 'Pagada' },
  ]);
  assert.strictEqual(armarAviso('2026-11', [o('DIOT', 'no_aplica')]), null);
});
