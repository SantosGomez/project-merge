const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');

/**
 * Grupos de clientes en Ajustes: GET/POST /ajustes/grupos, PATCH /ajustes/grupos/:id y
 * PUT /ajustes/grupos/:id/clientes. Requiere MariaDB (XAMPP, puerto 3306). Solo usa y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
const idsClientes = [];
let secuencia = 0;

const pedir = (metodo, ruta, token, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, token);
const nombreNuevo = (texto) => `zz_test_ ${texto} ${(secuencia += 1)}`;

async function crearGrupo(token = tokens.administrador) {
  const respuesta = await pedir('POST', '/ajustes/grupos', token, { nombre: nombreNuevo('Grupo') });
  assert.strictEqual(respuesta.statusCode, 201, JSON.stringify(respuesta.body));
  return respuesta.body.grupo;
}

async function crearCliente() {
  const resultado = await query('INSERT INTO clientes (usuario_id, nombre, activo) VALUES (NULL, ?, 1)', [
    nombreNuevo('Cliente'),
  ]);
  idsClientes.push(resultado.insertId);
  return resultado.insertId;
}

describe('grupos de clientes en Ajustes', () => {
  before(async () => {
    await prepararBaseDeDatos();
    servidor = await iniciarServidor();
    for (const rol of ['administrador', 'usuarios_de_sistema', 'recepcionista', 'contador']) {
      cuentas[rol] = await crearUsuarioDePrueba(rol);
      tokens[rol] = await iniciarSesion(servidor.puerto, cuentas[rol].correo, cuentas[rol].password);
    }
  });

  after(async () => {
    await servidor.cerrar();
    await query("DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_%'");
    await query("DELETE FROM grupos_clientes WHERE nombre LIKE 'zz\\_test\\_%'");
    await limpiarDatosDePrueba();
    const [restos] = await query("SELECT COUNT(*) AS n FROM grupos_clientes WHERE nombre LIKE 'zz\\_test\\_%'");
    assert.strictEqual(Number(restos.n), 0, 'no deben quedar grupos zz_test_');
    await cerrarBaseDeDatos();
  });

  test('sin sesión las rutas responden 401 y el contador sin el permiso, 403 al escribir', async () => {
    assert.strictEqual((await pedir('GET', '/ajustes/grupos', undefined)).statusCode, 401);
    assert.strictEqual((await pedir('POST', '/ajustes/grupos', undefined, { nombre: 'x' })).statusCode, 401);
    const respuesta = await pedir('POST', '/ajustes/grupos', tokens.contador, { nombre: nombreNuevo('Grupo') });
    assert.strictEqual(respuesta.statusCode, 403);
    assert.strictEqual((await pedir('GET', '/ajustes/grupos', tokens.contador)).statusCode, 403);
  });

  test('crear: valida el nombre y rechaza el repetido', async () => {
    for (const nombre of [undefined, '', '   ', 5, 'x'.repeat(151)]) {
      const mala = await pedir('POST', '/ajustes/grupos', tokens.administrador, { nombre });
      assert.strictEqual(mala.statusCode, 400, `debió rechazar ${String(nombre).slice(0, 10)}`);
      assert.match(mala.body.mensaje, / sobre .+: .+/);
    }
    const grupo = await crearGrupo();
    assert.deepStrictEqual(grupo.clientes, []);
    assert.strictEqual(grupo.activo, true);
    const repetido = await pedir('POST', '/ajustes/grupos', tokens.administrador, { nombre: grupo.nombre.toUpperCase() });
    assert.strictEqual(repetido.statusCode, 409);
  });

  test('la recepcionista consulta la lista pero no escribe', async () => {
    const grupo = await crearGrupo();
    const lista = await pedir('GET', '/ajustes/grupos', tokens.recepcionista);
    assert.strictEqual(lista.statusCode, 200);
    assert.ok(lista.body.grupos.some((g) => g.id === grupo.id));
    const escritura = await pedir('POST', '/ajustes/grupos', tokens.recepcionista, { nombre: nombreNuevo('Grupo') });
    assert.strictEqual(escritura.statusCode, 403);
  });

  test('renombrar y cambiar el estado (el estado solo administrador y sistemas)', async () => {
    const grupo = await crearGrupo();
    const nuevo = nombreNuevo('Renombrado');
    const renombrado = await pedir('PATCH', `/ajustes/grupos/${grupo.id}`, tokens.administrador, { nombre: nuevo });
    assert.strictEqual(renombrado.statusCode, 200);
    assert.strictEqual(renombrado.body.grupo.nombre, nuevo);

    const apagado = await pedir('PATCH', `/ajustes/grupos/${grupo.id}`, tokens.usuarios_de_sistema, { activo: false });
    assert.strictEqual(apagado.statusCode, 200);
    assert.strictEqual(apagado.body.grupo.activo, false);

    assert.strictEqual((await pedir('PATCH', `/ajustes/grupos/${grupo.id}`, tokens.administrador, {})).statusCode, 400);
    assert.strictEqual(
      (await pedir('PATCH', `/ajustes/grupos/${grupo.id}`, tokens.administrador, { activo: 'no' })).statusCode,
      400
    );
    assert.strictEqual((await pedir('PATCH', '/ajustes/grupos/99999999', tokens.administrador, { nombre: 'a' })).statusCode, 404);
    assert.strictEqual((await pedir('PATCH', '/ajustes/grupos/abc', tokens.administrador, { nombre: 'a' })).statusCode, 400);
  });

  test('asignar clientes: reemplaza la lista, no borra clientes y aparece en el catálogo', async () => {
    const grupo = await crearGrupo();
    const a = await crearCliente();
    const b = await crearCliente();

    const dos = await pedir('PUT', `/ajustes/grupos/${grupo.id}/clientes`, tokens.administrador, { clientes: [a, b] });
    assert.strictEqual(dos.statusCode, 200, JSON.stringify(dos.body));
    assert.deepStrictEqual(dos.body.grupo.clientes.map((c) => c.id).sort(), [a, b].sort());

    const catalogo = await pedir('GET', '/ajustes/clientes', tokens.administrador);
    const delCatalogo = catalogo.body.clientes.find((c) => c.id === a);
    assert.strictEqual(delCatalogo.grupo_id, grupo.id);
    assert.strictEqual(delCatalogo.grupo_nombre, grupo.nombre);

    const uno = await pedir('PUT', `/ajustes/grupos/${grupo.id}/clientes`, tokens.administrador, { clientes: [a] });
    assert.deepStrictEqual(uno.body.grupo.clientes.map((c) => c.id), [a]);
    const [fila] = await query('SELECT id, grupo_id FROM clientes WHERE id = ?', [b]);
    assert.ok(fila, 'el cliente que salió del grupo sigue existiendo');
    assert.strictEqual(fila.grupo_id, null);

    const vacio = await pedir('PUT', `/ajustes/grupos/${grupo.id}/clientes`, tokens.administrador, { clientes: [] });
    assert.deepStrictEqual(vacio.body.grupo.clientes, []);
  });

  test('un cliente solo puede estar en un grupo: 409 con quién y en cuál grupo', async () => {
    const g1 = await crearGrupo();
    const g2 = await crearGrupo();
    const cliente = await crearCliente();
    await pedir('PUT', `/ajustes/grupos/${g1.id}/clientes`, tokens.administrador, { clientes: [cliente] });

    const choque = await pedir('PUT', `/ajustes/grupos/${g2.id}/clientes`, tokens.administrador, { clientes: [cliente] });
    assert.strictEqual(choque.statusCode, 409);
    assert.strictEqual(choque.body.clientes[0].id, cliente);
    assert.strictEqual(choque.body.clientes[0].grupo, g1.nombre);
    const [fila] = await query('SELECT grupo_id FROM clientes WHERE id = ?', [cliente]);
    assert.strictEqual(fila.grupo_id, g1.id, 'no se movió nada');
  });

  test('listas inválidas: repetidos, ids raros, inexistentes y grupo inexistente', async () => {
    const grupo = await crearGrupo();
    const cliente = await crearCliente();
    const ruta = `/ajustes/grupos/${grupo.id}/clientes`;
    for (const clientes of [undefined, 'a', [cliente, cliente], ['x'], [0]]) {
      assert.strictEqual((await pedir('PUT', ruta, tokens.administrador, { clientes })).statusCode, 400);
    }
    assert.strictEqual((await pedir('PUT', ruta, tokens.administrador, { clientes: [99999999] })).statusCode, 400);
    assert.strictEqual(
      (await pedir('PUT', '/ajustes/grupos/99999999/clientes', tokens.administrador, { clientes: [] })).statusCode,
      404
    );
  });
});
