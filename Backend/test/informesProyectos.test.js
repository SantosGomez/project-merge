const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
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
const ProyectoModel = require('../src/models/ProyectoModel');

/**
 * Informe de horas por proyecto especial para gerencia (rebanada 130): `GET /informes/proyectos`.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`; los bloques de proyecto se
 * borran antes que los proyectos (la llave es RESTRICT). Los totales se comparan con consultas SQL independientes.
 */

const PREFIJO = 'zz_test_ Informe proyecto';
const FORMATO_FECHA_HORA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

let servidor;
const cuentas = {};
const tokens = {};
let proyectoA;
let proyectoB;
let proyectoC;
let cliente;
let tipo;

const pedir = (quien, ruta) => peticion(servidor.puerto, 'GET', ruta, null, tokens[quien]);

async function fijar(quien, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'proyectos', ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, nivel]
  );
}

async function nuevoProyecto(nombre, { estado = 'activo', conCliente = true } = {}) {
  const id = await ProyectoModel.crear(
    {
      nombre: `${PREFIJO} ${nombre}`,
      descripcion: null,
      cliente_id: conCliente ? cliente.id : null,
      responsable_id: cuentas.contador.id,
      estado,
      fecha_inicio: '2026-10-01',
      fecha_fin: null,
    },
    cuentas.contador.id
  );
  return { id, nombre: `${PREFIJO} ${nombre}` };
}

/** Inserta un bloque de proyecto ya terminado (o en marcha si `fin` es null). */
async function bloque(quien, proyecto, inicio, minutos, { manual = 0, enMarcha = false } = {}) {
  const fin = enMarcha ? null : new Date(new Date(inicio.replace(' ', 'T')).getTime() + minutos * 60000);
  const finTexto = fin
    ? `${fin.getFullYear()}-${String(fin.getMonth() + 1).padStart(2, '0')}-${String(fin.getDate()).padStart(2, '0')} ${String(
        fin.getHours()
      ).padStart(2, '0')}:${String(fin.getMinutes()).padStart(2, '0')}:00`
    : null;
  const resultado = await query(
    `INSERT INTO registros_tiempo (usuario_id, cliente_id, tipo_id, proyecto_id, mes, inicio, fin, minutos, cobrable, manual)
     VALUES (?, NULL, NULL, ?, ?, ?, ?, ?, 0, ?)`,
    [cuentas[quien].id, proyecto.id, inicio.slice(0, 7), inicio, finTexto, enMarcha ? null : minutos, manual]
  );
  return resultado.insertId;
}

async function bloqueDeRenglon(quien, inicio, minutos) {
  await query(
    `INSERT INTO registros_tiempo (usuario_id, cliente_id, tipo_id, proyecto_id, mes, inicio, fin, minutos, cobrable, manual)
     VALUES (?, ?, ?, NULL, ?, ?, DATE_ADD(?, INTERVAL ? MINUTE), ?, 1, 0)`,
    [cuentas[quien].id, cliente.id, tipo.id, inicio.slice(0, 7), inicio, inicio, minutos, minutos]
  );
}

async function limpiarProyectosDePrueba() {
  await query("DELETE FROM registros_tiempo WHERE proyecto_id IN (SELECT id FROM proyectos WHERE nombre LIKE 'zz\\_test\\_%')");
  await query("DELETE FROM proyectos WHERE nombre LIKE 'zz\\_test\\_%'");
}

const PERIODO = 'desde=2026-11-01&hasta=2026-11-30';
const RUTA = `/informes/proyectos?${PERIODO}`;

describe('informe de horas por proyecto (130)', () => {
  before(async () => {
    await prepararBaseDeDatos();
    await limpiarProyectosDePrueba();
    for (const [quien, rol] of Object.entries({
      administrador: 'administrador',
      contador: 'contador',
      contadorLectura: 'contador',
      contadorEdicion: 'contador',
      auxiliar: 'auxiliar',
      sistema: 'usuarios_de_sistema',
    })) {
      cuentas[quien] = await crearUsuarioDePrueba(rol);
    }
    servidor = await iniciarServidor();
    for (const quien of Object.keys(cuentas)) {
      tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
    }
    await fijar('contadorLectura', 'lectura');
    await fijar('contadorEdicion', 'edicion');
    cliente = await crearClienteDePrueba(cuentas.contador.id);
    const alta = await peticion(servidor.puerto, 'POST', '/tipos-actividad', { nombre: 'zz_test_ Tipo informe', cobrable: true }, tokens.contador);
    tipo = alta.body.tipo;

    proyectoA = await nuevoProyecto('A');
    proyectoB = await nuevoProyecto('B', { estado: 'en_pausa', conCliente: false });
    proyectoC = await nuevoProyecto('C sin horas', { estado: 'terminado' });

    // Noviembre: A = contador 90 + 30 (a mano) + auxiliar 60; B = auxiliar 45 + contador 15.
    await bloque('contador', proyectoA, '2026-11-02 09:00:00', 90);
    await bloque('contador', proyectoA, '2026-11-02 11:00:00', 30, { manual: 1 });
    await bloque('auxiliar', proyectoA, '2026-11-10 08:00:00', 60);
    await bloque('auxiliar', proyectoB, '2026-11-10 10:00:00', 45);
    await bloque('contador', proyectoB, '2026-11-20 16:00:00', 15);
    // Fuera del periodo (octubre y diciembre) y de periodo largo.
    await bloque('contador', proyectoA, '2026-10-30 09:00:00', 120);
    await bloque('auxiliar', proyectoB, '2026-12-01 09:00:00', 25);
    // Cronómetro en marcha de un tercero: no cuenta.
    await bloque('administrador', proyectoA, '2026-11-15 09:00:00', 0, { enMarcha: true });
    // Bloque de renglón (cliente y tipo): no entra.
    await bloqueDeRenglon('contador', '2026-11-05 09:00:00', 200);
  });

  after(async () => {
    await servidor.cerrar();
    await limpiarProyectosDePrueba();
    await query('DELETE FROM usuario_permisos WHERE usuario_id IN (?, ?)', [cuentas.contadorLectura.id, cuentas.contadorEdicion.id]);
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('exige sesión y la sección proyectos: sin ella 403, con lectura o edicion 200, administrador por su rol', async () => {
    const sinSesion = await peticion(servidor.puerto, 'GET', RUTA, null, null);
    assert.strictEqual(sinSesion.statusCode, 401);
    for (const quien of ['contador', 'auxiliar', 'sistema']) {
      const r = await pedir(quien, RUTA);
      assert.strictEqual(r.statusCode, 403, `${quien} sin la sección`);
      assert.ok(r.body.mensaje);
    }
    for (const quien of ['administrador', 'contadorLectura', 'contadorEdicion']) {
      const r = await pedir(quien, RUTA);
      assert.strictEqual(r.statusCode, 200, `${quien} → ${r.statusCode} ${JSON.stringify(r.body)}`);
    }
  });

  test('el resumen y las listas coinciden con una consulta SQL independiente (todos los bloques, no solo los propios)', async () => {
    const r = await pedir('contadorLectura', RUTA);
    assert.strictEqual(r.statusCode, 200);
    const { resumen, por_proyecto, por_persona, por_mes, bloques } = r.body;
    const filtro = `proyecto_id IN (?, ?, ?) AND fin IS NOT NULL AND DATE(inicio) BETWEEN '2026-11-01' AND '2026-11-30'`;
    const ids = [proyectoA.id, proyectoB.id, proyectoC.id];

    const [total] = await query(
      `SELECT SUM(minutos) AS minutos, COUNT(DISTINCT proyecto_id) AS proyectos, COUNT(DISTINCT usuario_id) AS personas,
              COUNT(DISTINCT DATE(inicio)) AS dias, COUNT(*) AS bloques FROM registros_tiempo WHERE ${filtro}`,
      ids
    );
    assert.strictEqual(Number(total.minutos), 240, 'dato de partida: 90+30+60+45+15');
    assert.deepStrictEqual(resumen, {
      minutos_total: Number(total.minutos),
      proyectos_con_horas: Number(total.proyectos),
      personas_con_horas: Number(total.personas),
      dias_con_tiempo: Number(total.dias),
    });
    assert.strictEqual(bloques.length, Number(total.bloques));

    const porProyectoSql = await query(
      `SELECT proyecto_id, SUM(minutos) AS minutos, COUNT(DISTINCT usuario_id) AS personas
         FROM registros_tiempo WHERE ${filtro} GROUP BY proyecto_id`,
      ids
    );
    assert.strictEqual(por_proyecto.length, porProyectoSql.length);
    for (const esperado of porProyectoSql) {
      const fila = por_proyecto.find((p) => p.proyecto_id === esperado.proyecto_id);
      assert.ok(fila, `proyecto ${esperado.proyecto_id}`);
      assert.strictEqual(fila.minutos, Number(esperado.minutos));
      assert.strictEqual(fila.personas, Number(esperado.personas));
    }

    const porPersonaSql = await query(
      `SELECT usuario_id, SUM(minutos) AS minutos FROM registros_tiempo WHERE ${filtro} GROUP BY usuario_id`,
      ids
    );
    assert.strictEqual(por_persona.length, porPersonaSql.length);
    for (const esperado of porPersonaSql) {
      const fila = por_persona.find((p) => p.usuario_id === esperado.usuario_id);
      assert.ok(fila);
      assert.strictEqual(fila.minutos, Number(esperado.minutos));
    }

    const porMesSql = await query(`SELECT DATE_FORMAT(inicio, '%Y-%m') AS mes, SUM(minutos) AS minutos FROM registros_tiempo WHERE ${filtro} GROUP BY mes`, ids);
    assert.deepStrictEqual(
      por_mes.map((m) => [m.mes, m.minutos]),
      porMesSql.map((m) => [m.mes, Number(m.minutos)])
    );
  });

  test('por proyecto: de mayor a menor, estado, personas, porcentajes que suman 100 y desglose por persona', async () => {
    const { body } = await pedir('administrador', RUTA);
    assert.deepStrictEqual(
      body.por_proyecto.map((p) => [p.proyecto_id, p.minutos]),
      [
        [proyectoA.id, 180],
        [proyectoB.id, 60],
      ]
    );
    assert.deepStrictEqual(
      body.por_proyecto.map((p) => [p.proyecto, p.estado, p.personas, p.porcentaje]),
      [
        [proyectoA.nombre, 'activo', 2, 75],
        [proyectoB.nombre, 'en_pausa', 2, 25],
      ]
    );
    assert.strictEqual(body.por_proyecto.reduce((s, p) => s + p.porcentaje, 0), 100);
    const desgloseA = body.por_proyecto[0].por_persona;
    assert.deepStrictEqual(
      desgloseA.map((p) => [p.usuario_id, p.persona, p.minutos, p.porcentaje]),
      [
        [cuentas.contador.id, cuentas.contador.nombre, 120, 67],
        [cuentas.auxiliar.id, cuentas.auxiliar.nombre, 60, 33],
      ]
    );
    assert.ok(!body.por_proyecto.some((p) => p.proyecto_id === proyectoC.id), 'un proyecto sin horas no sale');
  });

  test('por persona y por mes: ordenadas, con porcentaje; el cronómetro en marcha y los renglones no cuentan', async () => {
    const { body } = await pedir('administrador', RUTA);
    assert.deepStrictEqual(
      body.por_persona.map((p) => [p.usuario_id, p.persona, p.minutos, p.porcentaje]),
      [
        [cuentas.contador.id, cuentas.contador.nombre, 135, 56],
        [cuentas.auxiliar.id, cuentas.auxiliar.nombre, 105, 44],
      ]
    );
    assert.deepStrictEqual(body.por_mes, [{ mes: '2026-11', minutos: 240, porcentaje: 100 }]);
    assert.ok(!body.bloques.some((b) => b.usuario_id === cuentas.administrador.id), 'el cronómetro en marcha no cuenta');
    assert.strictEqual(body.resumen.minutos_total, 240, 'los 200 min del renglón no entran');
  });

  test('varios meses: por_mes en orden cronológico y el detalle del más reciente al más antiguo', async () => {
    const { body } = await pedir('contadorEdicion', '/informes/proyectos?desde=2026-10-01&hasta=2026-12-31');
    assert.deepStrictEqual(body.por_mes.map((m) => [m.mes, m.minutos]), [
      ['2026-10', 120],
      ['2026-11', 240],
      ['2026-12', 25],
    ]);
    assert.strictEqual(body.por_mes.reduce((s, m) => s + m.porcentaje, 0), 100);
    const inicios = body.bloques.map((b) => b.inicio);
    assert.deepStrictEqual(inicios, [...inicios].sort().reverse());
    assert.strictEqual(body.bloques.length, 7, "5 de noviembre, 1 de octubre y 1 de diciembre");
  });

  test('cada bloque trae fecha, proyecto, persona, inicio, fin, minutos y «a mano»', async () => {
    const { body } = await pedir('administrador', `/informes/proyectos?desde=2026-11-02&hasta=2026-11-02`);
    assert.strictEqual(body.bloques.length, 2);
    const [reciente, antiguo] = body.bloques;
    assert.deepStrictEqual(
      { ...reciente, id: typeof reciente.id },
      {
        id: 'number',
        fecha: '2026-11-02',
        proyecto_id: proyectoA.id,
        proyecto: proyectoA.nombre,
        usuario_id: cuentas.contador.id,
        persona: cuentas.contador.nombre,
        inicio: '2026-11-02 11:00:00',
        fin: '2026-11-02 11:30:00',
        minutos: 30,
        manual: true,
      }
    );
    assert.match(antiguo.inicio, FORMATO_FECHA_HORA);
    assert.strictEqual(antiguo.manual, false);
  });

  test('filtra por proyecto y por persona; el filtro no cambia el formato', async () => {
    const porProyecto = (await pedir('administrador', `${RUTA}&proyecto_id=${proyectoB.id}`)).body;
    assert.strictEqual(porProyecto.resumen.minutos_total, 60);
    assert.strictEqual(porProyecto.por_proyecto.length, 1);
    assert.strictEqual(porProyecto.bloques.length, 2);

    const porPersona = (await pedir('administrador', `${RUTA}&usuario_id=${cuentas.auxiliar.id}`)).body;
    assert.strictEqual(porPersona.resumen.minutos_total, 105);
    assert.deepStrictEqual(porPersona.por_persona.map((p) => p.usuario_id), [cuentas.auxiliar.id]);

    const ambos = (await pedir('administrador', `${RUTA}&proyecto_id=${proyectoA.id}&usuario_id=${cuentas.auxiliar.id}`)).body;
    assert.strictEqual(ambos.resumen.minutos_total, 60);

    const sinCoincidencia = (await pedir('administrador', `${RUTA}&proyecto_id=99999999`)).body;
    assert.strictEqual(sinCoincidencia.resumen.minutos_total, 0);
  });

  test('un periodo sin horas devuelve ceros y listas vacías', async () => {
    const r = await pedir('administrador', '/informes/proyectos?desde=2025-01-01&hasta=2025-01-31');
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(r.body, {
      resumen: { minutos_total: 0, proyectos_con_horas: 0, personas_con_horas: 0, dias_con_tiempo: 0 },
      por_proyecto: [],
      por_persona: [],
      por_mes: [],
      bloques: [],
    });
  });

  test('valida el periodo y los filtros con errores de tres partes (400)', async () => {
    const casos = [
      '/informes/proyectos',
      '/informes/proyectos?desde=2026-11-01',
      '/informes/proyectos?desde=2026-13-01&hasta=2026-11-30',
      '/informes/proyectos?desde=2026-11-30&hasta=2026-11-01',
      '/informes/proyectos?desde=2025-01-01&hasta=2026-01-02',
      `${RUTA}&proyecto_id=abc`,
      `${RUTA}&proyecto_id=0`,
      `${RUTA}&usuario_id=-3`,
    ];
    for (const ruta of casos) {
      const r = await pedir('administrador', ruta);
      assert.strictEqual(r.statusCode, 400, ruta);
      assert.ok(r.body.mensaje && r.body.mensaje.length > 20, ruta);
    }
    assert.match((await pedir('administrador', casos[3])).body.mensaje, /Desde.*posterior.*Hasta/);
    assert.match((await pedir('administrador', casos[4])).body.mensaje, /366/);
    const exacto = await pedir('administrador', '/informes/proyectos?desde=2026-01-01&hasta=2026-12-31');
    assert.strictEqual(exacto.statusCode, 200, '365 días sí');
  });

  test('la bitácora registra la consulta con el periodo y el conteo, sin nombres', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((linea) => lineas.push(JSON.parse(linea)));
    try {
      await pedir('contadorLectura', RUTA);
      await pedir('contador', RUTA); // 403: no se registra como consulta
    } finally {
      restaurar();
    }
    const propias = lineas.filter((l) => l.evento === 'informe_proyectos_consultado');
    assert.strictEqual(propias.length, 1);
    assert.strictEqual(propias[0].desde, '2026-11-01');
    assert.strictEqual(propias[0].hasta, '2026-11-30');
    assert.strictEqual(propias[0].bloques, 5);
    const texto = JSON.stringify(propias[0]);
    assert.ok(!texto.includes('zz_test_'), 'sin nombres de proyectos ni de personas');
  });
});
