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
const { seedDatabase } = require('../src/utils/seed');
const { asignarAuxiliar } = require('../src/models/AuxiliarModel');

/**
 * Rebanada 104a: base del tablero de cumplimientos fiscal (tablas, catálogo de obligaciones y obligaciones por
 * cliente). Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

const OBLIGACIONES_INICIALES = [
  'Pagos Provisionales de ISR',
  'Pagos Definitivos de IVA',
  'DIOT',
  'Retenciones de ISR/IVA enteradas',
  'Cuotas IMSS (SUA)',
  'ISN (impuesto sobre nómina)',
  'Balanza de comprobación (contabilidad electrónica)',
];
// Rebanada 146: dejaron de usarse; no se ofrecen aunque sigan en la base.
const OBLIGACIONES_RETIRADAS = ['Timbrado de nómina y conciliación', 'Buzón tributario y opinión de cumplimiento'];

let servidor;
const cuentas = {};
const tokens = {};
const nombreInactiva = `zz_test_obligacion_inactiva_${Math.random().toString(36).slice(2, 8)}`;
let idInactiva;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

async function fijar(quien, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'cumplimientos', ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, nivel],
  );
}

async function restablecer() {
  const ids = Object.values(cuentas).map((c) => c.id);
  await query(
    `DELETE FROM usuario_permisos WHERE seccion = 'cumplimientos' AND usuario_id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
}

const idsCatalogo = async () => (await pedir('administrador', 'GET', '/cumplimientos/obligaciones')).body.obligaciones;
const guardadas = async (clienteId) =>
  (await query('SELECT obligacion_id FROM cliente_obligaciones WHERE cliente_id = ? ORDER BY obligacion_id', [clienteId])).map(
    (f) => f.obligacion_id,
  );

before(async () => {
  await prepararBaseDeDatos();
  const [base] = await query('SELECT DATABASE() AS base');
  assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
  servidor = await iniciarServidor();
  const roles = {
    administrador: 'administrador',
    sistemas: 'usuarios_de_sistema',
    contador: 'contador',
    contadorOtro: 'contador',
    auxiliar: 'auxiliar',
    auxiliarLibre: 'auxiliar',
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  await asignarAuxiliar(cuentas.contador.id, cuentas.auxiliar.id);
  const insertada = await query('INSERT INTO cumplimiento_obligaciones (nombre, activo) VALUES (?, 0)', [nombreInactiva]);
  idInactiva = insertada.insertId;
});

afterEach(restablecer);

after(async () => {
  await restablecer();
  await servidor.cerrar();
  await query('DELETE FROM cumplimiento_obligaciones WHERE nombre LIKE ?', ['zz\\_test\\_%']);
  await limpiarDatosDePrueba();
  const [restos] = await query('SELECT COUNT(*) AS n FROM cumplimiento_obligaciones WHERE nombre LIKE ?', ['zz\\_test\\_%']);
  assert.strictEqual(Number(restos.n), 0, 'no deben quedar obligaciones zz_test_');
  await cerrarBaseDeDatos();
});

describe('esquema y catálogo sembrado', () => {
  test('existen las tres tablas, con el estado de cumplimientos en su ENUM', async () => {
    const tablas = await query(
      `SELECT table_name AS nombre FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_name IN ('cumplimiento_obligaciones', 'cliente_obligaciones', 'cumplimientos')`,
    );
    assert.strictEqual(tablas.length, 3);
    const [estado] = await query(
      `SELECT column_type AS tipo, column_default AS defecto FROM information_schema.columns
       WHERE table_schema = DATABASE() AND table_name = 'cumplimientos' AND column_name = 'estado'`,
    );
    assert.strictEqual(estado.tipo, "enum('pendiente','en_proceso','presentado','pagado','no_aplica')");
    assert.match(estado.defecto, /pendiente/);
  });

  test('el catálogo trae las 7 obligaciones iniciales y sembrar otra vez no las duplica', async () => {
    await seedDatabase({ cuentasDemo: false });
    await seedDatabase({ cuentasDemo: false });
    const filas = await query(
      `SELECT nombre, COUNT(*) AS n FROM cumplimiento_obligaciones WHERE nombre IN (${OBLIGACIONES_INICIALES.map(() => '?').join(', ')}) GROUP BY nombre`,
      OBLIGACIONES_INICIALES,
    );
    assert.strictEqual(filas.length, OBLIGACIONES_INICIALES.length);
    assert.ok(filas.every((f) => Number(f.n) === 1));
  });

  test('un cliente solo puede tener una vez cada obligación y un cumplimiento por mes (únicos)', async () => {
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const [{ id: obligacionId }] = await query("SELECT id FROM cumplimiento_obligaciones WHERE nombre = 'DIOT'");
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, obligacionId]);
    await assert.rejects(query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, obligacionId]));
    await query('INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo) VALUES (?, ?, ?)', [cliente.id, obligacionId, '2026-12']);
    await assert.rejects(query('INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo) VALUES (?, ?, ?)', [cliente.id, obligacionId, '2026-12']));
    const [fila] = await query('SELECT estado FROM cumplimientos WHERE cliente_id = ?', [cliente.id]);
    assert.strictEqual(fila.estado, 'pendiente');
    // Al borrarse el cliente (la limpieza) se van sus filas: nada queda huérfano.
    await query('DELETE FROM cumplimientos WHERE cliente_id = ?', [cliente.id]);
  });
});

describe('cliente con una obligación retirada (rebanada 146)', () => {
  test('no se le muestra y sus obligaciones se pueden volver a guardar', async () => {
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const [{ id: diot }] = await query("SELECT id FROM cumplimiento_obligaciones WHERE nombre = 'DIOT'");
    for (const id of [diot, idInactiva]) {
      await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, id]);
    }
    const ruta = `/cumplimientos/clientes/${cliente.id}/obligaciones`;
    const { obligaciones } = (await pedir('contador', 'GET', ruta)).body;
    assert.deepStrictEqual(obligaciones, [diot]);
    assert.strictEqual((await pedir('contador', 'PUT', ruta, { obligaciones })).statusCode, 200);
  });
});

describe('GET /cumplimientos/obligaciones', () => {
  test('con permiso devuelve solo las obligaciones activas', async () => {
    const r = await pedir('administrador', 'GET', '/cumplimientos/obligaciones');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const nombres = r.body.obligaciones.map((o) => o.nombre);
    for (const nombre of OBLIGACIONES_INICIALES) assert.ok(nombres.includes(nombre), nombre);
    assert.ok(!nombres.includes(nombreInactiva));
    for (const nombre of OBLIGACIONES_RETIRADAS) assert.ok(!nombres.includes(nombre), nombre);
    assert.ok(r.body.obligaciones.every((o) => Number.isInteger(o.id)));
  });

  test('vienen agrupadas por sección y en el orden acordado (rebanada 146)', async () => {
    const { obligaciones } = (await pedir('administrador', 'GET', '/cumplimientos/obligaciones')).body;
    assert.deepStrictEqual(
      obligaciones.filter((o) => OBLIGACIONES_INICIALES.includes(o.nombre)).map((o) => [o.seccion, o.nombre]),
      [
        ['Parte fiscal', 'Pagos Provisionales de ISR'],
        ['Parte fiscal', 'Pagos Definitivos de IVA'],
        ['Parte fiscal', 'Retenciones de ISR/IVA enteradas'],
        ['Parte fiscal', 'DIOT'],
        ['Parte fiscal', 'Balanza de comprobación (contabilidad electrónica)'],
        ['Seguro social', 'Cuotas IMSS (SUA)'],
        ['Otros', 'ISN (impuesto sobre nómina)'],
      ],
    );
  });

  test('el contador también la lee; sistemas y el auxiliar sin excepción reciben 403', async () => {
    assert.strictEqual((await pedir('contador', 'GET', '/cumplimientos/obligaciones')).statusCode, 200);
    for (const quien of ['sistemas', 'auxiliar']) {
      const r = await pedir(quien, 'GET', '/cumplimientos/obligaciones');
      assert.strictEqual(r.statusCode, 403, quien);
      assert.match(r.body.mensaje, / sobre .+: .+/);
    }
  });

  test('el auxiliar con la excepción «lectura» la lee', async () => {
    await fijar('auxiliar', 'lectura');
    assert.strictEqual((await pedir('auxiliar', 'GET', '/cumplimientos/obligaciones')).statusCode, 200);
    await restablecer();
  });
});

describe('permisos de la sección «cumplimientos»', () => {
  const guardar = (quien, nivel) =>
    pedir('administrador', 'PUT', `/ajustes/usuarios/${cuentas[quien].id}/permisos`, {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'cumplimientos', nivel }] }],
    });

  test('el auxiliar la puede recibir; sistemas no (400)', async () => {
    const ok = await guardar('auxiliar', 'edicion');
    assert.strictEqual(ok.statusCode, 200, JSON.stringify(ok.body));
    const perfil = await pedir('auxiliar', 'GET', '/auth/perfil');
    assert.strictEqual(perfil.body.permisos.seguimiento.cumplimientos, 'edicion');
    await restablecer();
    const mal = await guardar('sistemas', 'edicion');
    assert.strictEqual(mal.statusCode, 400);
    assert.match(mal.body.mensaje, /Cumplimientos/);
  });

  test('administrador y contador la tienen en «edicion» por su rol', async () => {
    for (const quien of ['administrador', 'contador']) {
      const perfil = await pedir(quien, 'GET', '/auth/perfil');
      assert.strictEqual(perfil.body.permisos.seguimiento.cumplimientos, 'edicion', quien);
    }
  });
});

describe('GET y PUT /cumplimientos/clientes/:clienteId/obligaciones', () => {
  test('el contador guarda las obligaciones de un cliente de su cartera y las vuelve a leer', async () => {
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const catalogo = await idsCatalogo();
    const elegidas = catalogo.slice(0, 3).map((o) => o.id);
    const r = await pedir('contador', 'PUT', `/cumplimientos/clientes/${cliente.id}/obligaciones`, { obligaciones: elegidas });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.deepStrictEqual([...r.body.obligaciones].sort((a, b) => a - b), [...elegidas].sort((a, b) => a - b));
    assert.deepStrictEqual(await guardadas(cliente.id), [...elegidas].sort((a, b) => a - b));
    const lectura = await pedir('contador', 'GET', `/cumplimientos/clientes/${cliente.id}/obligaciones`);
    assert.strictEqual(lectura.statusCode, 200);
    assert.deepStrictEqual([...lectura.body.obligaciones].sort((a, b) => a - b), [...elegidas].sort((a, b) => a - b));
  });

  test('guardar reemplaza el conjunto, no lo acumula; una lista vacía las quita todas', async () => {
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const catalogo = (await idsCatalogo()).map((o) => o.id);
    await pedir('contador', 'PUT', `/cumplimientos/clientes/${cliente.id}/obligaciones`, { obligaciones: [catalogo[0], catalogo[1]] });
    await pedir('contador', 'PUT', `/cumplimientos/clientes/${cliente.id}/obligaciones`, { obligaciones: [catalogo[1], catalogo[2]] });
    assert.deepStrictEqual(await guardadas(cliente.id), [catalogo[1], catalogo[2]].sort((a, b) => a - b));
    const vacio = await pedir('contador', 'PUT', `/cumplimientos/clientes/${cliente.id}/obligaciones`, { obligaciones: [] });
    assert.strictEqual(vacio.statusCode, 200);
    assert.deepStrictEqual(await guardadas(cliente.id), []);
  });

  test('el administrador ve y edita cualquier cliente', async () => {
    const cliente = await crearClienteDePrueba(cuentas.contadorOtro.id);
    const catalogo = (await idsCatalogo()).map((o) => o.id);
    const r = await pedir('administrador', 'PUT', `/cumplimientos/clientes/${cliente.id}/obligaciones`, { obligaciones: [catalogo[0]] });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(await guardadas(cliente.id), [catalogo[0]]);
  });

  test('un cliente ajeno o inexistente da 404 igual (no se revela si existe), en lectura y escritura', async () => {
    const ajeno = await crearClienteDePrueba(cuentas.contadorOtro.id);
    const catalogo = (await idsCatalogo()).map((o) => o.id);
    const ruta = (id) => `/cumplimientos/clientes/${id}/obligaciones`;
    const lecturaAjena = await pedir('contador', 'GET', ruta(ajeno.id));
    const lecturaInexistente = await pedir('contador', 'GET', ruta(99999999));
    assert.strictEqual(lecturaAjena.statusCode, 404);
    assert.deepStrictEqual(lecturaAjena.body, lecturaInexistente.body);
    const escrituraAjena = await pedir('contador', 'PUT', ruta(ajeno.id), { obligaciones: [catalogo[0]] });
    assert.strictEqual(escrituraAjena.statusCode, 404);
    assert.match(escrituraAjena.body.mensaje, / sobre .+: .+/);
    assert.deepStrictEqual(await guardadas(ajeno.id), []);
  });

  test('un id de cliente que no es entero positivo da 400', async () => {
    const r = await pedir('administrador', 'GET', '/cumplimientos/clientes/abc/obligaciones');
    assert.strictEqual(r.statusCode, 400);
  });

  test('el cuerpo se valida: lista obligatoria, ids enteros, sin repetir, existentes y activos (400, sin cambios)', async () => {
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const catalogo = (await idsCatalogo()).map((o) => o.id);
    const ruta = `/cumplimientos/clientes/${cliente.id}/obligaciones`;
    await pedir('contador', 'PUT', ruta, { obligaciones: [catalogo[0]] });
    const malos = [
      {},
      { obligaciones: 'a' },
      { obligaciones: ['x'] },
      { obligaciones: [catalogo[0], catalogo[0]] },
      { obligaciones: [catalogo[1], 99999999] },
      { obligaciones: [catalogo[1], idInactiva] },
      { obligaciones: [catalogo[1], -3] },
    ];
    for (const cuerpo of malos) {
      const r = await pedir('contador', 'PUT', ruta, cuerpo);
      assert.strictEqual(r.statusCode, 400, JSON.stringify(cuerpo));
      assert.match(r.body.mensaje, / sobre .+: .+/);
    }
    assert.deepStrictEqual(await guardadas(cliente.id), [catalogo[0]], 'ninguna petición inválida cambia lo guardado');
  });

  test('el auxiliar sin excepción recibe 403; con «edicion» edita la cartera de su contador y la ajena da 404', async () => {
    const delContador = await crearClienteDePrueba(cuentas.contador.id);
    const ajeno = await crearClienteDePrueba(cuentas.contadorOtro.id);
    const catalogo = (await idsCatalogo()).map((o) => o.id);
    const sin = await pedir('auxiliar', 'PUT', `/cumplimientos/clientes/${delContador.id}/obligaciones`, { obligaciones: [catalogo[0]] });
    assert.strictEqual(sin.statusCode, 403);

    await fijar('auxiliar', 'edicion');
    const ok = await pedir('auxiliar', 'PUT', `/cumplimientos/clientes/${delContador.id}/obligaciones`, { obligaciones: [catalogo[0]] });
    assert.strictEqual(ok.statusCode, 200, JSON.stringify(ok.body));
    const ajena = await pedir('auxiliar', 'PUT', `/cumplimientos/clientes/${ajeno.id}/obligaciones`, { obligaciones: [catalogo[0]] });
    assert.strictEqual(ajena.statusCode, 404);
    // Un auxiliar que no apoya a nadie tampoco ve la cartera del contador.
    await fijar('auxiliarLibre', 'edicion');
    const libre = await pedir('auxiliarLibre', 'GET', `/cumplimientos/clientes/${delContador.id}/obligaciones`);
    assert.strictEqual(libre.statusCode, 404);
  });

  test('con «lectura» el contador-excepción lee pero no guarda (403)', async () => {
    await fijar('auxiliar', 'lectura');
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const catalogo = (await idsCatalogo()).map((o) => o.id);
    const lee = await pedir('auxiliar', 'GET', `/cumplimientos/clientes/${cliente.id}/obligaciones`);
    assert.strictEqual(lee.statusCode, 200, JSON.stringify(lee.body));
    const guarda = await pedir('auxiliar', 'PUT', `/cumplimientos/clientes/${cliente.id}/obligaciones`, { obligaciones: [catalogo[0]] });
    assert.strictEqual(guarda.statusCode, 403);
  });

  test('sistemas recibe 403 en las tres rutas', async () => {
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const ruta = `/cumplimientos/clientes/${cliente.id}/obligaciones`;
    assert.strictEqual((await pedir('sistemas', 'GET', ruta)).statusCode, 403);
    assert.strictEqual((await pedir('sistemas', 'PUT', ruta, { obligaciones: [] })).statusCode, 403);
  });
});
