const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const { prepararBaseDeDatos, crearUsuarioDePrueba, limpiarDatosDePrueba, cerrarBaseDeDatos } = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const { formatearFechaISO } = require('../src/utils/dateUtils');
const bitacora = require('../src/utils/bitacoraSeguridad');

/**
 * Rebanada 142: incapacidades registradas por RH (sin aprobación).
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

const hoy = new Date();
const iso = (fecha) => formatearFechaISO(fecha);
/** Fecha de hoy desplazada `n` días. */
const dia = (n) => iso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + n));
const cuerpo = (desde, hasta, extra = {}) => ({
  usuario_id: cuentas.ana.id,
  tipo: 'enfermedad_general',
  fecha_inicio: dia(desde),
  fecha_fin: dia(hasta),
  ...extra,
});

async function nuevaCuenta(clave, rolGeneral, rolRh) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
  if (rolRh) {
    await query(
      "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
      [cuentas[clave].id, rolRh],
    );
  }
  tokens[clave] = await iniciarSesion(servidor.puerto, cuentas[clave].correo, cuentas[clave].password);
}

async function registrar(quien, c) {
  const r = await pedir(quien, 'POST', '/rh/incapacidades', c);
  assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
  return r.body.incapacidad;
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await nuevaCuenta('rh', 'administrativo', 'rh');
  await nuevaCuenta('rh2', 'administrativo', 'rh');
  await nuevaCuenta('ana', 'auxiliar', 'empleado');
  await nuevaCuenta('beto', 'contador', 'rh');
  await nuevaCuenta('sinModulo', 'contador', null);
  await nuevaCuenta('admin', 'administrador', null);
});

after(async () => {
  await query('DELETE FROM rh_incapacidades WHERE usuario_id IN (?, ?, ?, ?, ?, ?)', Object.values(cuentas).map((c) => c.id));
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('estructura', () => {
  test('la tabla existe con sus columnas e índices', async () => {
    const columnas = (await query('SHOW COLUMNS FROM rh_incapacidades')).map((c) => c.Field);
    for (const c of ['id', 'usuario_id', 'tipo', 'fecha_inicio', 'fecha_fin', 'folio', 'observaciones', 'registrado_por', 'creado_en', 'actualizado_en']) {
      assert.ok(columnas.includes(c), c);
    }
    const indices = (await query('SHOW INDEX FROM rh_incapacidades')).map((i) => i.Key_name);
    assert.ok(indices.includes('idx_rh_incapacidades_usuario_inicio'));
    assert.ok(indices.includes('idx_rh_incapacidades_inicio'));
  });
});

describe('permisos por rol', () => {
  test('empleado y quien no tiene el módulo reciben 403 en todo', async () => {
    for (const quien of ['ana', 'sinModulo']) {
      for (const [metodo, ruta] of [
        ['GET', '/rh/incapacidades'],
        ['GET', '/rh/incapacidades/personas'],
        ['POST', '/rh/incapacidades'],
        ['PATCH', '/rh/incapacidades/1'],
      ]) {
        assert.strictEqual((await pedir(quien, metodo, ruta, cuerpo(1, 2))).statusCode, 403, `${quien} ${metodo} ${ruta}`);
      }
    }
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM rh_incapacidades WHERE usuario_id = ?', [cuentas.ana.id]);
    assert.strictEqual(Number(n), 0);
  });

  test('RH y el administrador registran y consultan', async () => {
    assert.strictEqual((await pedir('rh', 'GET', '/rh/incapacidades')).statusCode, 200);
    assert.strictEqual((await pedir('admin', 'GET', '/rh/incapacidades')).statusCode, 200);
    const creada = await registrar('admin', cuerpo(-300, -299));
    assert.strictEqual(creada.registrado_por, cuentas.admin.id);
  });

  test('con la sección en lectura RH solo consulta', async () => {
    await query(
      "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', 'incapacidades', 'lectura') ON DUPLICATE KEY UPDATE nivel = 'lectura'",
      [cuentas.beto.id],
    );
    assert.strictEqual((await pedir('beto', 'GET', '/rh/incapacidades')).statusCode, 200);
    assert.strictEqual((await pedir('beto', 'GET', '/rh/incapacidades/personas')).statusCode, 200);
    assert.strictEqual((await pedir('beto', 'POST', '/rh/incapacidades', cuerpo(-250, -249))).statusCode, 403);
    assert.strictEqual((await pedir('beto', 'PATCH', '/rh/incapacidades/1', { tipo: 'maternidad' })).statusCode, 403);
    await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND seccion = 'incapacidades'", [cuentas.beto.id]);
  });
});

describe('registrar', () => {
  test('guarda y devuelve persona, días calculados y quién registró', async () => {
    const i = await registrar('rh', cuerpo(-200, -196, { tipo: 'riesgo_trabajo', folio: 'ZZ-001', observaciones: 'reposo' }));
    assert.strictEqual(i.usuario_id, cuentas.ana.id);
    assert.strictEqual(i.nombre_persona, cuentas.ana.nombre);
    assert.strictEqual(i.tipo, 'riesgo_trabajo');
    assert.strictEqual(i.fecha_inicio, dia(-200));
    assert.strictEqual(i.fecha_fin, dia(-196));
    assert.strictEqual(i.dias, 5);
    assert.strictEqual(i.folio, 'ZZ-001');
    assert.strictEqual(i.observaciones, 'reposo');
    assert.strictEqual(i.registrado_por, cuentas.rh.id);
    assert.strictEqual(i.nombre_registrado_por, cuentas.rh.nombre);
  });

  test('el folio y las observaciones son opcionales', async () => {
    const i = await registrar('rh', cuerpo(-190, -190, { tipo: 'maternidad' }));
    assert.strictEqual(i.folio, null);
    assert.strictEqual(i.observaciones, null);
    assert.strictEqual(i.dias, 1);
  });

  test('validaciones: 400 con mensaje y nada guardado', async () => {
    const [{ antes }] = await query('SELECT COUNT(*) AS antes FROM rh_incapacidades WHERE usuario_id = ?', [cuentas.ana.id]);
    for (const malo of [
      cuerpo(-100, -101),
      cuerpo(-100, -99, { tipo: 'otro' }),
      cuerpo(-100, -99, { fecha_inicio: '2026-02-30' }),
      cuerpo(-100, -99, { folio: 'AB 1' }),
      cuerpo(-100, -99, { observaciones: 'a'.repeat(501) }),
      cuerpo(-400, -390),
      cuerpo(10, 400),
      cuerpo(-100, 300),
      cuerpo(-100, -99, { usuario_id: 'abc' }),
      cuerpo(-100, -99, { usuario_id: undefined }),
    ]) {
      const r = await pedir('rh', 'POST', '/rh/incapacidades', malo);
      assert.strictEqual(r.statusCode, 400, JSON.stringify(malo));
      assert.ok(r.body.mensaje);
    }
    const [{ despues }] = await query('SELECT COUNT(*) AS despues FROM rh_incapacidades WHERE usuario_id = ?', [cuentas.ana.id]);
    assert.strictEqual(Number(despues), Number(antes));
  });

  test('una persona inexistente o sin acceso al módulo da 400 y no se guarda', async () => {
    for (const id of [cuentas.sinModulo.id, 2147483000]) {
      const r = await pedir('rh', 'POST', '/rh/incapacidades', cuerpo(-100, -99, { usuario_id: id }));
      assert.strictEqual(r.statusCode, 400, JSON.stringify(r.body));
    }
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM rh_incapacidades WHERE usuario_id = ?', [cuentas.sinModulo.id]);
    assert.strictEqual(Number(n), 0);
  });

  test('un administrador sin fila de módulo sí se puede elegir', async () => {
    const i = await registrar('rh', cuerpo(-60, -59, { usuario_id: cuentas.admin.id }));
    assert.strictEqual(i.usuario_id, cuentas.admin.id);
  });
});

describe('traslape', () => {
  test('409 si comparte algún día con otra de la misma persona; contiguas sí', async () => {
    await registrar('rh', cuerpo(20, 25));
    for (const [d, h] of [[20, 25], [25, 30], [15, 20], [22, 23], [10, 40]]) {
      const r = await pedir('rh', 'POST', '/rh/incapacidades', cuerpo(d, h));
      assert.strictEqual(r.statusCode, 409, `${d}..${h}`);
    }
    await registrar('rh', cuerpo(26, 28));
    await registrar('rh', cuerpo(17, 19));
  });

  test('otra persona no choca', async () => {
    await registrar('rh', cuerpo(20, 25, { usuario_id: cuentas.beto.id }));
  });

  test('dos peticiones iguales a la vez: una pasa y la otra da 409', async () => {
    const c = cuerpo(100, 105);
    const [a, b] = await Promise.all([pedir('rh', 'POST', '/rh/incapacidades', c), pedir('rh2', 'POST', '/rh/incapacidades', c)]);
    assert.deepStrictEqual([a.statusCode, b.statusCode].sort(), [201, 409]);
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM rh_incapacidades WHERE usuario_id = ? AND fecha_inicio = ?', [cuentas.ana.id, dia(100)]);
    assert.strictEqual(Number(n), 1);
  });
});

describe('editar', () => {
  test('corrige tipo, fechas, folio y observaciones; no cambia a la persona', async () => {
    const i = await registrar('rh', cuerpo(-150, -148, { folio: 'ZZ-A' }));
    const r = await pedir('rh2', 'PATCH', `/rh/incapacidades/${i.id}`, {
      usuario_id: cuentas.beto.id,
      tipo: 'maternidad',
      fecha_inicio: dia(-150),
      fecha_fin: dia(-145),
      folio: null,
      observaciones: 'corregida',
    });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const e = r.body.incapacidad;
    assert.strictEqual(e.usuario_id, cuentas.ana.id);
    assert.strictEqual(e.tipo, 'maternidad');
    assert.strictEqual(e.dias, 6);
    assert.strictEqual(e.folio, null);
    assert.strictEqual(e.observaciones, 'corregida');
    assert.strictEqual(e.registrado_por, cuentas.rh.id);
  });

  test('puede conservar sus propias fechas y cambiar solo el folio (no choca consigo misma)', async () => {
    const i = await registrar('rh', cuerpo(-140, -138));
    const r = await pedir('rh', 'PATCH', `/rh/incapacidades/${i.id}`, { tipo: i.tipo, fecha_inicio: i.fecha_inicio, fecha_fin: i.fecha_fin, folio: 'ZZ-NUEVO' });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.incapacidad.folio, 'ZZ-NUEVO');
  });

  test('409 si el cambio choca con otra de la misma persona', async () => {
    const a = await registrar('rh', cuerpo(-130, -128));
    const b = await registrar('rh', cuerpo(-120, -118));
    const r = await pedir('rh', 'PATCH', `/rh/incapacidades/${b.id}`, { tipo: b.tipo, fecha_inicio: dia(-129), fecha_fin: dia(-118) });
    assert.strictEqual(r.statusCode, 409);
    const [fila] = await query('SELECT fecha_inicio FROM rh_incapacidades WHERE id = ?', [b.id]);
    assert.strictEqual(iso(fila.fecha_inicio), dia(-120));
    assert.ok(a.id);
  });

  test('400 con datos inválidos, 404 si no existe', async () => {
    const i = await registrar('rh', cuerpo(-110, -109));
    assert.strictEqual((await pedir('rh', 'PATCH', `/rh/incapacidades/${i.id}`, { tipo: 'x', fecha_inicio: dia(-110), fecha_fin: dia(-109) })).statusCode, 400);
    for (const id of ['2147483000', 'abc']) {
      const r = await pedir('rh', 'PATCH', `/rh/incapacidades/${id}`, { tipo: 'maternidad', fecha_inicio: dia(-110), fecha_fin: dia(-109) });
      assert.strictEqual(r.statusCode, 404, id);
    }
  });

  test('no hay ruta para borrar', async () => {
    const i = await registrar('rh', cuerpo(-95, -94));
    const r = await pedir('rh', 'DELETE', `/rh/incapacidades/${i.id}`);
    assert.ok(r.statusCode === 404 || r.statusCode === 405);
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM rh_incapacidades WHERE id = ?', [i.id]);
    assert.strictEqual(Number(n), 1);
  });
});

describe('listar y filtrar', () => {
  test('lista más recientes primero con nombre, días y quién registró', async () => {
    const r = await pedir('rh', 'GET', '/rh/incapacidades');
    assert.strictEqual(r.statusCode, 200);
    const lista = r.body.incapacidades.filter((i) => i.usuario_id === cuentas.ana.id);
    assert.ok(lista.length >= 3);
    const inicios = lista.map((i) => i.fecha_inicio);
    assert.deepStrictEqual(inicios, [...inicios].sort().reverse());
    for (const i of lista) {
      assert.strictEqual(i.nombre_persona, cuentas.ana.nombre);
      assert.ok(Number.isInteger(i.dias) && i.dias >= 1);
      assert.match(i.fecha_inicio, /^\d{4}-\d{2}-\d{2}$/);
    }
  });

  test('filtra por persona', async () => {
    const r = await pedir('rh', 'GET', `/rh/incapacidades?usuario_id=${cuentas.beto.id}`);
    assert.strictEqual(r.statusCode, 200);
    assert.ok(r.body.incapacidades.length >= 1);
    assert.ok(r.body.incapacidades.every((i) => i.usuario_id === cuentas.beto.id));
  });

  test('filtra por año, incluso una que cruza de un año a otro', async () => {
    const anioHoy = hoy.getFullYear();
    // Cruza el fin del año en curso al siguiente (sin chocar con lo anterior: persona propia).
    const i = await registrar('rh', {
      usuario_id: cuentas.rh2.id,
      tipo: 'enfermedad_general',
      fecha_inicio: `${anioHoy}-12-30`,
      fecha_fin: `${anioHoy + 1}-01-02`,
    });
    const del = async (anio) => (await pedir('rh', 'GET', `/rh/incapacidades?usuario_id=${cuentas.rh2.id}&anio=${anio}`)).body.incapacidades;
    assert.ok((await del(anioHoy)).some((x) => x.id === i.id));
    assert.ok((await del(anioHoy + 1)).some((x) => x.id === i.id));
    assert.ok(!(await del(anioHoy - 1)).some((x) => x.id === i.id));
  });

  test('filtros inválidos dan 400', async () => {
    for (const q of ['usuario_id=abc', 'anio=20x6', 'anio=99999', 'usuario_id=1&usuario_id=2']) {
      assert.strictEqual((await pedir('rh', 'GET', `/rh/incapacidades?${q}`)).statusCode, 400, q);
    }
  });

  test('personas: cuentas con el módulo y administradores, sin quien no lo tiene', async () => {
    const r = await pedir('rh', 'GET', '/rh/incapacidades/personas');
    assert.strictEqual(r.statusCode, 200);
    const ids = r.body.personas.map((p) => p.id);
    for (const c of ['rh', 'ana', 'beto', 'admin']) assert.ok(ids.includes(cuentas[c].id), c);
    assert.ok(!ids.includes(cuentas.sinModulo.id));
    assert.deepStrictEqual(Object.keys(r.body.personas[0]).sort(), ['id', 'nombre']);
  });
});

describe('datos de salud', () => {
  test('la bitácora no lleva tipo ni observaciones', async () => {
    const eventos = [];
    const restaurar = bitacora.configurarSalida((l) => eventos.push(l));
    try {
      const i = await registrar('rh', cuerpo(-80, -79, { tipo: 'maternidad', observaciones: 'zzsecreto-salud' }));
      await pedir('rh', 'PATCH', `/rh/incapacidades/${i.id}`, { tipo: 'riesgo_trabajo', fecha_inicio: dia(-80), fecha_fin: dia(-79), observaciones: 'zzsecreto-salud' });
    } finally {
      restaurar();
    }
    assert.ok(eventos.some((l) => l.includes('rh_incapacidad_registrada')));
    assert.ok(eventos.some((l) => l.includes('rh_incapacidad_actualizada')));
    const texto = eventos.join('\n');
    assert.doesNotMatch(texto, /zzsecreto-salud|maternidad|riesgo_trabajo/);
  });

  test('no se crea ningún aviso por una incapacidad', async () => {
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM notificaciones WHERE usuario_id = ?', [cuentas.ana.id]);
    assert.strictEqual(Number(n), 0);
  });
});
