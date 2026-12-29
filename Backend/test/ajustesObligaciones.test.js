const assert = require('node:assert');
const { describe, test, before, after, afterEach } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * Rebanada 121: «Días límite de obligaciones (Ajustes)» (sección `obligaciones_ajustes` de Seguimiento).
 * Administrador y sistemas la tienen por su rol; un contador la recibe por excepción. Solo se edita el día límite
 * de las obligaciones activas del catálogo. Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`.
 * Solo usa y borra datos `zz_test_`; el día que cambia lo restablece.
 */

let servidor;
const cuentas = {};
const tokens = {};
let obligacion;
let diaOriginal;
let inactivaId;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const diaEnBase = async (id) => (await query('SELECT dia_limite FROM cumplimiento_obligaciones WHERE id = ?', [id]))[0].dia_limite;

async function fijar(quien, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'obligaciones_ajustes', ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, nivel],
  );
}

async function restablecer() {
  const ids = Object.values(cuentas).map((c) => c.id);
  await query(
    `DELETE FROM usuario_permisos WHERE seccion = 'obligaciones_ajustes' AND usuario_id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
  await query('UPDATE cumplimiento_obligaciones SET dia_limite = ? WHERE id = ?', [diaOriginal, obligacion.id]);
}

before(async () => {
  await prepararBaseDeDatos();
  const [base] = await query('SELECT DATABASE() AS base');
  assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
  servidor = await iniciarServidor();
  const roles = {
    administrador: 'administrador',
    sistemas: 'usuarios_de_sistema',
    contador: 'contador',
    contadorSin: 'contador',
    auxiliar: 'auxiliar',
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  [obligacion] = await query("SELECT id, nombre, dia_limite FROM cumplimiento_obligaciones WHERE activo = 1 ORDER BY id LIMIT 1");
  diaOriginal = obligacion.dia_limite;
  const alta = await query("INSERT INTO cumplimiento_obligaciones (nombre, activo) VALUES ('zz_test_ obligacion inactiva', 0)");
  inactivaId = alta.insertId;
});

afterEach(restablecer);

after(async () => {
  await restablecer();
  await query('DELETE FROM cumplimiento_obligaciones WHERE id = ?', [inactivaId]);
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('catálogo en Ajustes (GET /ajustes/obligaciones)', () => {
  for (const quien of ['administrador', 'sistemas']) {
    test(`${quien} ve las obligaciones activas con su día límite`, async () => {
      const r = await pedir(quien, 'GET', '/ajustes/obligaciones');
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      const fila = r.body.obligaciones.find((o) => o.id === obligacion.id);
      assert.deepStrictEqual(fila, { id: obligacion.id, nombre: obligacion.nombre, dia_limite: diaOriginal, mes_entrega: null, desde: null, hasta: null });
      assert.ok(!r.body.obligaciones.some((o) => o.id === inactivaId), 'no lista las inactivas');
    });
  }

  test('un contador con «lectura» o «edicion» la ve; sin la excepción recibe 403', async () => {
    assert.strictEqual((await pedir('contadorSin', 'GET', '/ajustes/obligaciones')).statusCode, 403);
    for (const nivel of ['lectura', 'edicion']) {
      await fijar('contador', nivel);
      assert.strictEqual((await pedir('contador', 'GET', '/ajustes/obligaciones')).statusCode, 200, nivel);
    }
  });

  test('el auxiliar recibe 403', async () => {
    assert.strictEqual((await pedir('auxiliar', 'GET', '/ajustes/obligaciones')).statusCode, 403);
  });
});

describe('cambiar el día (PATCH /ajustes/obligaciones/:id)', () => {
  for (const quien of ['administrador', 'sistemas']) {
    test(`${quien} cambia el día por su rol y puede dejarlo vacío`, async () => {
      const r = await pedir(quien, 'PATCH', `/ajustes/obligaciones/${obligacion.id}`, { dia_limite: 21 });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.deepStrictEqual(r.body.obligacion, { id: obligacion.id, nombre: obligacion.nombre, dia_limite: 21 });
      assert.strictEqual(await diaEnBase(obligacion.id), 21);

      const vacio = await pedir(quien, 'PATCH', `/ajustes/obligaciones/${obligacion.id}`, { dia_limite: null });
      assert.strictEqual(vacio.statusCode, 200);
      assert.strictEqual(vacio.body.obligacion.dia_limite, null);
      assert.strictEqual(await diaEnBase(obligacion.id), null);
    });
  }

  test('un contador con la excepción «edicion» lo cambia; con «lectura» o sin ella, 403 y no cambia nada', async () => {
    const sin = await pedir('contadorSin', 'PATCH', `/ajustes/obligaciones/${obligacion.id}`, { dia_limite: 5 });
    assert.strictEqual(sin.statusCode, 403);
    await fijar('contador', 'lectura');
    const lectura = await pedir('contador', 'PATCH', `/ajustes/obligaciones/${obligacion.id}`, { dia_limite: 5 });
    assert.strictEqual(lectura.statusCode, 403);
    assert.match(lectura.body.mensaje, / sobre .+: .+/);
    assert.match(lectura.body.mensaje, /Días límite de obligaciones \(Ajustes\)/);
    assert.strictEqual(await diaEnBase(obligacion.id), diaOriginal);

    await fijar('contador', 'edicion');
    const ok = await pedir('contador', 'PATCH', `/ajustes/obligaciones/${obligacion.id}`, { dia_limite: 5 });
    assert.strictEqual(ok.statusCode, 200, JSON.stringify(ok.body));
    assert.strictEqual(await diaEnBase(obligacion.id), 5);
  });

  test('el auxiliar recibe 403', async () => {
    const r = await pedir('auxiliar', 'PATCH', `/ajustes/obligaciones/${obligacion.id}`, { dia_limite: 5 });
    assert.strictEqual(r.statusCode, 403);
  });

  test('acepta los extremos 1 y 31', async () => {
    for (const dia of [1, 31]) {
      const r = await pedir('administrador', 'PATCH', `/ajustes/obligaciones/${obligacion.id}`, { dia_limite: dia });
      assert.strictEqual(r.statusCode, 200, String(dia));
      assert.strictEqual(await diaEnBase(obligacion.id), dia);
    }
  });

  test('rechaza un día inválido con 400 en tres partes y no cambia nada', async () => {
    for (const dia of [0, 32, -1, 1.5, '17', 'abc', true, undefined]) {
      const cuerpo = dia === undefined ? {} : { dia_limite: dia };
      const r = await pedir('administrador', 'PATCH', `/ajustes/obligaciones/${obligacion.id}`, cuerpo);
      assert.strictEqual(r.statusCode, 400, String(dia));
      assert.match(r.body.mensaje, /^.+ sobre .+: .+/);
      assert.strictEqual(await diaEnBase(obligacion.id), diaOriginal, String(dia));
    }
  });

  test('responde 404 si la obligación no existe o está inactiva, y 400 con un id inválido', async () => {
    assert.strictEqual((await pedir('administrador', 'PATCH', '/ajustes/obligaciones/99999999', { dia_limite: 5 })).statusCode, 404);
    assert.strictEqual((await pedir('administrador', 'PATCH', `/ajustes/obligaciones/${inactivaId}`, { dia_limite: 5 })).statusCode, 404);
    assert.strictEqual((await pedir('administrador', 'PATCH', '/ajustes/obligaciones/abc', { dia_limite: 5 })).statusCode, 400);
  });
});

describe('quién puede recibir «obligaciones_ajustes»', () => {
  const guardar = (quien, nivel) =>
    pedir('administrador', 'PUT', `/ajustes/usuarios/${cuentas[quien].id}/permisos`, {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'obligaciones_ajustes', nivel }] }],
    });

  test('el administrador se la da a un contador y llega a su perfil', async () => {
    const r = await guardar('contador', 'edicion');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const perfil = await pedir('contador', 'GET', '/auth/perfil');
    assert.strictEqual(perfil.body.permisos.seguimiento.obligaciones_ajustes, 'edicion');
  });

  test('no se guarda para un auxiliar ni para administrador o sistemas', async () => {
    for (const quien of ['auxiliar', 'administrador', 'sistemas']) {
      const r = await guardar(quien, 'edicion');
      assert.ok([200, 400, 403].includes(r.statusCode), quien);
      const filas = await query(
        "SELECT 1 FROM usuario_permisos WHERE usuario_id = ? AND seccion = 'obligaciones_ajustes'",
        [cuentas[quien].id],
      );
      assert.strictEqual(filas.length, 0, quien);
    }
    for (const quien of ['administrador', 'sistemas']) {
      const perfil = await pedir(quien, 'GET', '/auth/perfil');
      assert.strictEqual(perfil.body.permisos.seguimiento.obligaciones_ajustes, 'edicion', quien);
    }
  });
});
