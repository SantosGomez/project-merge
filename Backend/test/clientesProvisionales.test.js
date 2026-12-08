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
 * Clientes provisionales: quien no encuentra a su cliente en el catálogo lo escribe a mano y queda dado de alta
 * como «provisional» (activo, sin clave) hasta que administración lo complete. Requiere MariaDB (XAMPP, 3306).
 * Solo usa y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
let secuencia = 0;

const pedir = (metodo, ruta, token, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, token);
const nombreNuevo = (texto) => `zz_test_ ${texto} ${(secuencia += 1)}`;

describe('clientes provisionales', () => {
  before(async () => {
    await prepararBaseDeDatos();
    servidor = await iniciarServidor();
    for (const rol of ['administrador', 'usuarios_de_sistema', 'recepcionista', 'contador', 'auxiliar']) {
      cuentas[rol] = await crearUsuarioDePrueba(rol);
      tokens[rol] = await iniciarSesion(servidor.puerto, cuentas[rol].correo, cuentas[rol].password);
    }
  });

  after(async () => {
    await servidor.cerrar();
    await query("DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_%'");
    await limpiarDatosDePrueba();
    const [restos] = await query("SELECT COUNT(*) AS n FROM clientes WHERE nombre LIKE 'zz\\_test\\_%'");
    assert.strictEqual(Number(restos.n), 0, 'no deben quedar clientes zz_test_');
    await cerrarBaseDeDatos();
  });

  test('un contador lo crea: queda provisional, activo, sin clave y en su cartera', async () => {
    const nombre = nombreNuevo('Cliente a mano');
    const respuesta = await pedir('POST', '/clientes/provisional', tokens.contador, { nombre });
    assert.strictEqual(respuesta.statusCode, 201, JSON.stringify(respuesta.body));
    assert.strictEqual(respuesta.body.cliente.nombre, nombre);
    assert.strictEqual(respuesta.body.cliente.provisional, true);

    const [fila] = await query('SELECT clave, activo, provisional FROM clientes WHERE id = ?', [respuesta.body.cliente.id]);
    assert.strictEqual(fila.clave, null);
    assert.strictEqual(Number(fila.activo), 1);
    assert.strictEqual(Number(fila.provisional), 1);

    const vinculos = await query('SELECT usuario_id FROM cliente_contador WHERE cliente_id = ?', [respuesta.body.cliente.id]);
    assert.deepStrictEqual(vinculos.map((v) => v.usuario_id), [cuentas.contador.id]);

    // Ya se puede elegir en los formularios: aparece en sus clientes elegibles.
    const elegibles = await pedir('GET', `/clientes/elegibles?q=${encodeURIComponent(nombre)}`, tokens.contador);
    assert.deepStrictEqual(elegibles.body.clientes.map((c) => c.id), [respuesta.body.cliente.id]);
  });

  test('un auxiliar lo crea y lo puede elegir', async () => {
    const respuesta = await pedir('POST', '/clientes/provisional', tokens.auxiliar, { nombre: nombreNuevo('Aux') });
    assert.strictEqual(respuesta.statusCode, 201, JSON.stringify(respuesta.body));
    const elegibles = await pedir('GET', `/clientes/elegibles?q=Aux`, tokens.auxiliar);
    assert.ok(elegibles.body.clientes.some((c) => c.id === respuesta.body.cliente.id));
  });

  test('un administrador lo crea sin quedar en ninguna cartera', async () => {
    const respuesta = await pedir('POST', '/clientes/provisional', tokens.administrador, { nombre: nombreNuevo('Admin') });
    assert.strictEqual(respuesta.statusCode, 201, JSON.stringify(respuesta.body));
    const vinculos = await query('SELECT 1 FROM cliente_contador WHERE cliente_id = ?', [respuesta.body.cliente.id]);
    assert.strictEqual(vinculos.length, 0);
  });

  test('un nombre repetido (sin importar mayúsculas) da 409 en tres partes y no crea otro', async () => {
    const nombre = nombreNuevo('Repetido');
    await pedir('POST', '/clientes/provisional', tokens.contador, { nombre });
    const antes = Number((await query('SELECT COUNT(*) AS n FROM clientes'))[0].n);
    const otra = await pedir('POST', '/clientes/provisional', tokens.contador, { nombre: nombre.toUpperCase() });
    assert.strictEqual(otra.statusCode, 409);
    assert.match(otra.body.mensaje, / sobre .+: .+/);
    assert.match(otra.body.mensaje, /ya existe/i);
    assert.strictEqual(Number((await query('SELECT COUNT(*) AS n FROM clientes'))[0].n), antes);
  });

  test('un nombre vacío, solo espacios, que no es texto o de más de 150 caracteres da 400', async () => {
    for (const nombre of ['', '   ', 5, null, 'x'.repeat(151)]) {
      const respuesta = await pedir('POST', '/clientes/provisional', tokens.contador, { nombre });
      assert.strictEqual(respuesta.statusCode, 400, `nombre ${JSON.stringify(nombre)}`);
      assert.match(respuesta.body.mensaje, / sobre .+: .+/);
    }
  });

  test('sin sesión da 401', async () => {
    const respuesta = await pedir('POST', '/clientes/provisional', null, { nombre: nombreNuevo('Sin sesion') });
    assert.strictEqual(respuesta.statusCode, 401);
  });

  test('Ajustes marca el cliente como provisional en su lista', async () => {
    const nombre = nombreNuevo('En Ajustes');
    const creado = await pedir('POST', '/clientes/provisional', tokens.contador, { nombre });
    const lista = await pedir('GET', '/ajustes/clientes', tokens.administrador);
    assert.strictEqual(lista.statusCode, 200, JSON.stringify(lista.body));
    const fila = lista.body.clientes.find((c) => c.id === creado.body.cliente.id);
    assert.ok(fila, 'el cliente aparece en Ajustes');
    assert.strictEqual(fila.provisional, true);
  });

  test('completar al cliente en Ajustes (clave) lo deja de marcar como provisional', async () => {
    const creado = await pedir('POST', '/clientes/provisional', tokens.contador, { nombre: nombreNuevo('Completar') });
    const id = creado.body.cliente.id;
    const clave = `Z${String(secuencia).padStart(3, '0')}`;
    const editado = await pedir('PATCH', `/ajustes/clientes/${id}`, tokens.administrador, { clave });
    assert.strictEqual(editado.statusCode, 200, JSON.stringify(editado.body));
    const [fila] = await query('SELECT provisional FROM clientes WHERE id = ?', [id]);
    assert.strictEqual(Number(fila.provisional), 0);
  });
});
