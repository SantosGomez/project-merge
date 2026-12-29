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
const { asignarAuxiliar } = require('../src/models/AuxiliarModel');

/**
 * Rebanada 104b: tablero mensual (GET /cumplimientos) y captura de una celda
 * (PUT /cumplimientos/clientes/:clienteId/obligaciones/:obligacionId/:periodo).
 * Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
let obligaciones;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const rutaCelda = (clienteId, obligacionId, periodo) => `/cumplimientos/clientes/${clienteId}/obligaciones/${obligacionId}/${periodo}`;

function fechaLocal(desplazamientoDias) {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() + desplazamientoDias);
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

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

/** Crea un cliente de prueba del contador y le asigna las obligaciones indicadas (por posición en el catálogo). */
async function clienteConObligaciones(contadorId, posiciones) {
  const cliente = await crearClienteDePrueba(contadorId);
  for (const posicion of posiciones) {
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, obligaciones[posicion].id]);
  }
  return cliente;
}

const filasGuardadas = (clienteId) =>
  query('SELECT obligacion_id, periodo, estado FROM cumplimientos WHERE cliente_id = ?', [clienteId]);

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
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  await asignarAuxiliar(cuentas.contador.id, cuentas.auxiliar.id);
  // Rebanada 187: las separadas empiezan en 2026-12; el periodo de estas pruebas es anterior.
  obligaciones = (await pedir('administrador', 'GET', '/cumplimientos/obligaciones')).body.obligaciones.filter((o) => !o.desde);
});

afterEach(restablecer);

after(async () => {
  await restablecer();
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('GET /cumplimientos', () => {
  test('el periodo es obligatorio y debe ser AAAA-MM con mes de 01 a 12 (400 de tres partes)', async () => {
    for (const ruta of ['/cumplimientos', '/cumplimientos?periodo=2026-13', '/cumplimientos?periodo=2026-00', '/cumplimientos?periodo=26-05', '/cumplimientos?periodo=2026-5']) {
      const r = await pedir('administrador', 'GET', ruta);
      assert.strictEqual(r.statusCode, 400, ruta);
      assert.match(r.body.mensaje, / sobre .+: .+/);
    }
  });

  test('devuelve la cartera del contador con su obligación pendiente implícita y sin ver clientes ajenos', async () => {
    const propio = await clienteConObligaciones(cuentas.contador.id, [0, 1]);
    const ajeno = await clienteConObligaciones(cuentas.contadorOtro.id, [0]);
    const r = await pedir('contador', 'GET', '/cumplimientos?periodo=2026-05&limite=100');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.periodo, '2026-05');
    const ids = r.body.clientes.map((c) => c.id);
    assert.ok(ids.includes(propio.id));
    assert.ok(!ids.includes(ajeno.id));
    const fila = r.body.clientes.find((c) => c.id === propio.id);
    assert.deepStrictEqual(
      fila.obligaciones.map((o) => [o.obligacion_id, o.estado, o.fecha_limite, o.fecha_cumplimiento]),
      [
        [obligaciones[0].id, 'pendiente', null, null],
        [obligaciones[1].id, 'pendiente', null, null],
      ],
    );
    assert.strictEqual(fila.obligaciones[0].nombre, obligaciones[0].nombre);
  });

  test('un cliente sin obligaciones sale con lista vacía; uno inactivo no sale', async () => {
    const sinObligaciones = await crearClienteDePrueba(cuentas.contador.id);
    const inactivo = await crearClienteDePrueba(cuentas.contador.id, { activo: false });
    const r = await pedir('contador', 'GET', '/cumplimientos?periodo=2026-05&limite=100');
    const ids = r.body.clientes.map((c) => c.id);
    assert.ok(ids.includes(sinObligaciones.id));
    assert.ok(!ids.includes(inactivo.id));
    assert.deepStrictEqual(r.body.clientes.find((c) => c.id === sinObligaciones.id).obligaciones, []);
  });

  test('trae lo capturado de ese mes y los demás meses siguen pendientes', async () => {
    const cliente = await clienteConObligaciones(cuentas.contador.id, [2]);
    await query(
      `INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite, observaciones)
       VALUES (?, ?, '2026-05', 'en_proceso', '2026-05-17', 'zz_test nota')`,
      [cliente.id, obligaciones[2].id],
    );
    const mayo = (await pedir('contador', 'GET', '/cumplimientos?periodo=2026-05&limite=100')).body.clientes.find((c) => c.id === cliente.id);
    assert.deepStrictEqual(
      { estado: mayo.obligaciones[0].estado, limite: mayo.obligaciones[0].fecha_limite, obs: mayo.obligaciones[0].observaciones },
      { estado: 'en_proceso', limite: '2026-05-17', obs: 'zz_test nota' },
    );
    const junio = (await pedir('contador', 'GET', '/cumplimientos?periodo=2026-06&limite=100')).body.clientes.find((c) => c.id === cliente.id);
    assert.strictEqual(junio.obligaciones[0].estado, 'pendiente');
    assert.strictEqual(junio.obligaciones[0].fecha_limite, null);
  });

  test('el administrador ve a todos; el auxiliar con excepción, la cartera de su contador; sin ella, 403', async () => {
    const deContador = await clienteConObligaciones(cuentas.contador.id, [0]);
    const deOtro = await clienteConObligaciones(cuentas.contadorOtro.id, [0]);
    const admin = await pedir('administrador', 'GET', '/cumplimientos?periodo=2026-05&limite=100&q=zz_test_cliente');
    const idsAdmin = admin.body.clientes.map((c) => c.id);
    assert.ok(idsAdmin.includes(deContador.id) && idsAdmin.includes(deOtro.id));

    assert.strictEqual((await pedir('auxiliar', 'GET', '/cumplimientos?periodo=2026-05')).statusCode, 403);
    await fijar('auxiliar', 'lectura');
    const aux = await pedir('auxiliar', 'GET', '/cumplimientos?periodo=2026-05&limite=100&q=zz_test_cliente');
    assert.strictEqual(aux.statusCode, 200, JSON.stringify(aux.body));
    const idsAux = aux.body.clientes.map((c) => c.id);
    assert.ok(idsAux.includes(deContador.id));
    assert.ok(!idsAux.includes(deOtro.id));
  });

  test('sistemas recibe 403', async () => {
    assert.strictEqual((await pedir('sistemas', 'GET', '/cumplimientos?periodo=2026-05')).statusCode, 403);
  });

  test('busca por nombre o clave y pagina con total', async () => {
    const a = await clienteConObligaciones(cuentas.contador.id, [0]);
    const b = await clienteConObligaciones(cuentas.contador.id, [0]);
    await query('UPDATE clientes SET clave = ? WHERE id = ?', ['ZZQ1', a.id]);
    const porClave = await pedir('contador', 'GET', '/cumplimientos?periodo=2026-05&q=zzq1');
    assert.deepStrictEqual(porClave.body.clientes.map((c) => c.id), [a.id]);
    assert.strictEqual(porClave.body.total, 1);

    const porNombre = await pedir('contador', 'GET', `/cumplimientos?periodo=2026-05&q=${encodeURIComponent(b.nombre)}`);
    assert.deepStrictEqual(porNombre.body.clientes.map((c) => c.id), [b.id]);

    // El comodín % no se interpreta: no devuelve todo.
    const comodin = await pedir('contador', 'GET', '/cumplimientos?periodo=2026-05&q=%25');
    assert.strictEqual(comodin.body.total, 0);

    const pagina1 = await pedir('contador', 'GET', '/cumplimientos?periodo=2026-05&q=zz_test_cliente&limite=1&pagina=1');
    const pagina2 = await pedir('contador', 'GET', '/cumplimientos?periodo=2026-05&q=zz_test_cliente&limite=1&pagina=2');
    assert.strictEqual(pagina1.body.limite, 1);
    assert.ok(pagina1.body.total >= 2);
    assert.strictEqual(pagina1.body.clientes.length, 1);
    assert.strictEqual(pagina2.body.clientes.length, 1);
    assert.notStrictEqual(pagina1.body.clientes[0].id, pagina2.body.clientes[0].id);
  });

  test('límite y página fuera de rango se acotan (tope de 100 por página)', async () => {
    const r = await pedir('administrador', 'GET', '/cumplimientos?periodo=2026-05&limite=100000&pagina=-4');
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.limite, 100);
    assert.strictEqual(r.body.pagina, 1);
  });
});

describe('PUT /cumplimientos/clientes/:clienteId/obligaciones/:obligacionId/:periodo', () => {
  test('guarda la celda, la vuelve a leer y reintentar no duplica la fila', async () => {
    const cliente = await clienteConObligaciones(cuentas.contador.id, [0]);
    const cuerpo = { estado: 'presentado', fecha_limite: '2026-05-17', fecha_cumplimiento: fechaLocal(-1), observaciones: '  zz_test listo  ' };
    const ruta = rutaCelda(cliente.id, obligaciones[0].id, '2026-05');
    const primera = await pedir('contador', 'PUT', ruta, cuerpo);
    assert.strictEqual(primera.statusCode, 200, JSON.stringify(primera.body));
    assert.deepStrictEqual(primera.body.cumplimiento, {
      obligacion_id: obligaciones[0].id,
      periodo: '2026-05',
      estado: 'presentado',
      fecha_limite: '2026-05-17',
      fecha_cumplimiento: cuerpo.fecha_cumplimiento,
      observaciones: 'zz_test listo',
    });
    const segunda = await pedir('contador', 'PUT', ruta, { ...cuerpo, estado: 'pagado' });
    assert.strictEqual(segunda.statusCode, 200);
    assert.strictEqual((await filasGuardadas(cliente.id)).length, 1);
    const [{ actualizado_por: autor }] = await query('SELECT actualizado_por FROM cumplimientos WHERE cliente_id = ?', [cliente.id]);
    assert.strictEqual(Number(autor), Number(cuentas.contador.id));
    const lectura = (await pedir('contador', 'GET', '/cumplimientos?periodo=2026-05&limite=100')).body.clientes.find((c) => c.id === cliente.id);
    assert.strictEqual(lectura.obligaciones[0].estado, 'pagado');
  });

  test('cambiar de mes no toca lo capturado en otro mes', async () => {
    const cliente = await clienteConObligaciones(cuentas.contador.id, [1]);
    await pedir('contador', 'PUT', rutaCelda(cliente.id, obligaciones[1].id, '2026-04'), { estado: 'en_proceso', fecha_limite: '2026-04-17' });
    await pedir('contador', 'PUT', rutaCelda(cliente.id, obligaciones[1].id, '2026-05'), { estado: 'pendiente', fecha_limite: null });
    const filas = await filasGuardadas(cliente.id);
    assert.strictEqual(filas.length, 2);
    assert.strictEqual(filas.find((f) => f.periodo === '2026-04').estado, 'en_proceso');
  });

  test('los campos opcionales ausentes se guardan como vacíos', async () => {
    const cliente = await clienteConObligaciones(cuentas.contador.id, [0]);
    const r = await pedir('contador', 'PUT', rutaCelda(cliente.id, obligaciones[0].id, '2026-05'), { estado: 'no_aplica' });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(
      [r.body.cumplimiento.fecha_limite, r.body.cumplimiento.fecha_cumplimiento, r.body.cumplimiento.observaciones],
      [null, null, null],
    );
  });

  test('valida el cuerpo y no guarda nada si algo está mal (400 de tres partes)', async () => {
    const cliente = await clienteConObligaciones(cuentas.contador.id, [0]);
    const ruta = rutaCelda(cliente.id, obligaciones[0].id, '2026-05');
    const hoyMas = fechaLocal(3);
    const malos = [
      {},
      { estado: 'terminado' },
      { estado: 5 },
      { estado: 'pendiente', fecha_limite: '2026-02-31' },
      { estado: 'pendiente', fecha_limite: '17-05-2026' },
      { estado: 'pendiente', fecha_limite: 20260517 },
      { estado: 'presentado', fecha_cumplimiento: '2026-13-01' },
      { estado: 'presentado', fecha_cumplimiento: hoyMas },
      { estado: 'pendiente', fecha_cumplimiento: '2026-05-10' },
      { estado: 'en_proceso', fecha_cumplimiento: '2026-05-10' },
      { estado: 'no_aplica', fecha_cumplimiento: '2026-05-10' },
      { estado: 'pendiente', observaciones: 'x'.repeat(1001) },
      { estado: 'pendiente', observaciones: 7 },
    ];
    for (const cuerpo of malos) {
      const r = await pedir('contador', 'PUT', ruta, cuerpo);
      assert.strictEqual(r.statusCode, 400, JSON.stringify(cuerpo));
      assert.match(r.body.mensaje, / sobre .+: .+/);
    }
    assert.strictEqual((await filasGuardadas(cliente.id)).length, 0);
  });

  test('un periodo o ids inválidos dan 400', async () => {
    const cliente = await clienteConObligaciones(cuentas.contador.id, [0]);
    for (const ruta of [
      rutaCelda(cliente.id, obligaciones[0].id, '2026-13'),
      rutaCelda(cliente.id, obligaciones[0].id, 'mayo'),
      rutaCelda('abc', obligaciones[0].id, '2026-05'),
      rutaCelda(cliente.id, 'abc', '2026-05'),
    ]) {
      const r = await pedir('contador', 'PUT', ruta, { estado: 'pendiente' });
      assert.strictEqual(r.statusCode, 400, ruta);
    }
  });

  test('una obligación que no está asignada al cliente da 400 y no guarda', async () => {
    const cliente = await clienteConObligaciones(cuentas.contador.id, [0]);
    const r = await pedir('contador', 'PUT', rutaCelda(cliente.id, obligaciones[1].id, '2026-05'), { estado: 'pendiente' });
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, / sobre .+: .+/);
    const inexistente = await pedir('contador', 'PUT', rutaCelda(cliente.id, 99999999, '2026-05'), { estado: 'pendiente' });
    assert.strictEqual(inexistente.statusCode, 400);
    assert.strictEqual((await filasGuardadas(cliente.id)).length, 0);
  });

  test('un cliente ajeno o inexistente da 404 igual y no guarda', async () => {
    const ajeno = await clienteConObligaciones(cuentas.contadorOtro.id, [0]);
    const cuerpo = { estado: 'pendiente' };
    const ajena = await pedir('contador', 'PUT', rutaCelda(ajeno.id, obligaciones[0].id, '2026-05'), cuerpo);
    const inexistente = await pedir('contador', 'PUT', rutaCelda(99999999, obligaciones[0].id, '2026-05'), cuerpo);
    assert.strictEqual(ajena.statusCode, 404);
    assert.deepStrictEqual(ajena.body, inexistente.body);
    assert.strictEqual((await filasGuardadas(ajeno.id)).length, 0);
  });

  test('el administrador captura en cualquier cliente', async () => {
    const cliente = await clienteConObligaciones(cuentas.contadorOtro.id, [0]);
    const r = await pedir('administrador', 'PUT', rutaCelda(cliente.id, obligaciones[0].id, '2026-05'), { estado: 'en_proceso' });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  });

  test('el auxiliar sin excepción y con «lectura» recibe 403; con «edicion» captura en la cartera de su contador', async () => {
    const cliente = await clienteConObligaciones(cuentas.contador.id, [0]);
    const ruta = rutaCelda(cliente.id, obligaciones[0].id, '2026-05');
    assert.strictEqual((await pedir('auxiliar', 'PUT', ruta, { estado: 'pendiente' })).statusCode, 403);
    await fijar('auxiliar', 'lectura');
    assert.strictEqual((await pedir('auxiliar', 'PUT', ruta, { estado: 'pendiente' })).statusCode, 403);
    await fijar('auxiliar', 'edicion');
    const ok = await pedir('auxiliar', 'PUT', ruta, { estado: 'en_proceso' });
    assert.strictEqual(ok.statusCode, 200, JSON.stringify(ok.body));
    assert.strictEqual((await filasGuardadas(cliente.id)).length, 1);
  });

  test('sistemas recibe 403', async () => {
    const cliente = await clienteConObligaciones(cuentas.contador.id, [0]);
    assert.strictEqual(
      (await pedir('sistemas', 'PUT', rutaCelda(cliente.id, obligaciones[0].id, '2026-05'), { estado: 'pendiente' })).statusCode,
      403,
    );
  });
});

describe('clientes inactivos', () => {
  test('no se leen ni se capturan cumplimientos de un cliente inactivo (404 igual que un cliente inexistente)', async () => {
    const inactivo = await crearClienteDePrueba(cuentas.contador.id, { activo: false });
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [inactivo.id, obligaciones[0].id]);
    const celda = await pedir('contador', 'PUT', rutaCelda(inactivo.id, obligaciones[0].id, '2026-05'), { estado: 'en_proceso' });
    assert.strictEqual(celda.statusCode, 404, JSON.stringify(celda.body));
    const lista = await pedir('contador', 'PUT', `/cumplimientos/clientes/${inactivo.id}/obligaciones`, { obligaciones: [obligaciones[1].id] });
    assert.strictEqual(lista.statusCode, 404, JSON.stringify(lista.body));
    const lectura = await pedir('contador', 'GET', `/cumplimientos/clientes/${inactivo.id}/obligaciones`);
    assert.strictEqual(lectura.statusCode, 404, JSON.stringify(lectura.body));
    assert.deepStrictEqual(await filasGuardadas(inactivo.id), []);
  });
});
