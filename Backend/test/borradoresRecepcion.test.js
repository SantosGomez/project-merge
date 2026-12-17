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
 * Borradores de la recepción (/doc/borradores): compartidos por cliente o grupo, sin firmas ni archivos.
 * Los usa quien tiene «Nueva recepción» o «Borradores de recepción» (un contador por excepción), y este
 * último no puede registrar la recepción. Requiere MariaDB. Solo crea y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
const clientesCreados = [];
let clienteId;
let otroClienteId;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

async function crearCliente() {
  const r = await query(
    'INSERT INTO clientes (usuario_id, clave, nombre, rfc, activo, creado_en) VALUES (NULL, NULL, ?, NULL, 1, NOW())',
    [`zz_test_borrador_${Date.now()}_${clientesCreados.length}`],
  );
  clientesCreados.push(r.insertId);
  return r.insertId;
}

async function darModulo(usuarioId, rol) {
  await query(
    "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'documentos', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
    [usuarioId, rol],
  );
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  const roles = {
    ana: ['administrador', null],
    beto: ['contador', 'contador'], // con la sección «Borradores de recepción» por excepción
    carlos: ['contador', 'contador'], // contador sin la sección
  };
  for (const [quien, [rolGeneral, rolModulo]] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rolGeneral);
    if (rolModulo) await darModulo(cuentas[quien].id, rolModulo);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  await query(
    "INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'documentos', 'borradores', 'edicion')",
    [cuentas.beto.id],
  );
  clienteId = await crearCliente();
  otroClienteId = await crearCliente();
});

after(async () => {
  await servidor.cerrar();
  for (const id of clientesCreados) await query('DELETE FROM clientes WHERE id = ?', [id]);
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('borradores de la recepción', () => {
  test('guarda un borrador sin firmas ni archivos y lo lista con su autor', async () => {
    const guardado = await pedir('ana', 'PUT', '/doc/borradores', {
      clienteId,
      datos: {
        asunto: 'zz_test_ entrega',
        tiposDocumento: ['Facturas'],
        firmaCliente: 'data:image/png;base64,AAA',
        archivos: [{ name: 'a.pdf' }],
      },
    });
    assert.strictEqual(guardado.statusCode, 200);
    assert.strictEqual(guardado.body.borrador.clave, `c${clienteId}`);
    assert.deepStrictEqual(guardado.body.borrador.datos, {
      asunto: 'zz_test_ entrega',
      tiposDocumento: ['Facturas'],
    });

    const lista = await pedir('ana', 'GET', '/doc/borradores');
    assert.strictEqual(lista.statusCode, 200);
    assert.strictEqual(lista.body.borradores.length, 1);
    assert.strictEqual(lista.body.borradores[0].clienteId, clienteId);
    assert.strictEqual(lista.body.borradores[0].autor, cuentas.ana.nombre);
  });

  test('es compartido: otra cuenta con la sección lo ve y lo reemplaza, y queda a su nombre', async () => {
    const vista = await pedir('beto', 'GET', '/doc/borradores');
    assert.strictEqual(vista.statusCode, 200);
    assert.strictEqual(vista.body.borradores.length, 1);

    const reemplazo = await pedir('beto', 'PUT', '/doc/borradores', { clienteId, datos: { asunto: 'zz_test_ nuevo' } });
    assert.strictEqual(reemplazo.statusCode, 200);
    assert.strictEqual(reemplazo.body.borrador.autor, cuentas.beto.nombre);

    const lista = await pedir('ana', 'GET', '/doc/borradores');
    assert.strictEqual(lista.body.borradores.length, 1, 'no se duplica');
    assert.strictEqual(lista.body.borradores[0].datos.asunto, 'zz_test_ nuevo');
  });

  test('un contador con la sección ve los catálogos pero no puede registrar la recepción', async () => {
    assert.strictEqual((await pedir('beto', 'GET', '/doc/catalogos')).statusCode, 200);
    assert.strictEqual((await pedir('beto', 'POST', '/doc/documentos', {})).statusCode, 403);
    assert.strictEqual((await pedir('beto', 'GET', '/doc/clientes/frecuentes')).statusCode, 403);
  });

  test('un contador sin la sección no puede usar los borradores', async () => {
    assert.strictEqual((await pedir('carlos', 'GET', '/doc/borradores')).statusCode, 403);
    assert.strictEqual((await pedir('carlos', 'PUT', '/doc/borradores', { clienteId, datos: {} })).statusCode, 403);
  });

  test('un cliente distinto es otro borrador', async () => {
    await pedir('ana', 'PUT', '/doc/borradores', { clienteId: otroClienteId, datos: { asunto: 'zz_test_ otro' } });
    const lista = await pedir('ana', 'GET', '/doc/borradores');
    assert.strictEqual(lista.body.borradores.length, 2);
  });

  test('sin cliente ni grupo, o con un cliente inexistente, responde 400', async () => {
    assert.strictEqual((await pedir('ana', 'PUT', '/doc/borradores', { datos: {} })).statusCode, 400);
    assert.strictEqual((await pedir('ana', 'PUT', '/doc/borradores', { clienteId: 999999999, datos: {} })).statusCode, 400);
  });

  test('quien tiene la sección borra el borrador de otra persona; uno inexistente da 404', async () => {
    const { body } = await pedir('ana', 'GET', '/doc/borradores');
    assert.strictEqual((await pedir('carlos', 'DELETE', `/doc/borradores/${body.borradores[0].id}`)).statusCode, 403);
    for (const b of body.borradores) {
      assert.strictEqual((await pedir('beto', 'DELETE', `/doc/borradores/${b.id}`)).statusCode, 204);
    }
    assert.deepStrictEqual((await pedir('ana', 'GET', '/doc/borradores')).body.borradores, []);
    assert.strictEqual((await pedir('ana', 'DELETE', `/doc/borradores/${body.borradores[0].id}`)).statusCode, 404);
  });

  test('al borrarse el cliente se borran sus borradores', async () => {
    const temporal = await crearCliente();
    await pedir('ana', 'PUT', '/doc/borradores', { clienteId: temporal, datos: {} });
    await query('DELETE FROM clientes WHERE id = ?', [temporal]);
    clientesCreados.pop();
    assert.deepStrictEqual((await pedir('ana', 'GET', '/doc/borradores')).body.borradores, []);
  });
});
