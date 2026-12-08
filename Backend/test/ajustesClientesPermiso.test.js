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

/**
 * Rebanada 75: permiso «Modificar clientes (Ajustes)» por persona (sección `clientes_ajustes` de Seguimiento).
 * Un contador o administrativo con la excepción edita los datos de TODOS los clientes (no solo su cartera) y lista
 * el catálogo; nunca cambia `activo`, los contadores ni da de alta. Administrador y sistemas siguen igual.
 * Requiere MariaDB (XAMPP, puerto 3306). Solo usa y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
let clienteAjeno;
let secuencia = 0;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

async function fijar(quien, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'clientes_ajustes', ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, nivel],
  );
}

async function restablecer() {
  const ids = Object.values(cuentas).map((c) => c.id);
  await query(
    `DELETE FROM usuario_permisos WHERE seccion = 'clientes_ajustes' AND usuario_id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
}

const filaDe = async (id) => (await query('SELECT * FROM clientes WHERE id = ?', [id]))[0];
const clave = () => `Z${String((secuencia += 1)).padStart(3, '0')}`;

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  const roles = {
    administrador: 'administrador',
    sistemas: 'usuarios_de_sistema',
    recepcionista: 'recepcionista',
    contador: 'contador',
    contadorSin: 'contador',
    administrativo: 'administrativo',
    auxiliar: 'auxiliar',
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  // Cliente de otra persona: la excepción no se limita a la cartera propia.
  clienteAjeno = await crearClienteDePrueba(cuentas.administrador.id);
});

afterEach(restablecer);

after(async () => {
  await restablecer();
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('contador sin la excepción', () => {
  test('no edita ni lista el catálogo (403)', async () => {
    const editar = await pedir('contadorSin', 'PATCH', `/ajustes/clientes/${clienteAjeno.id}`, { telefono: '5512345678' });
    assert.strictEqual(editar.statusCode, 403);
    assert.strictEqual((await pedir('contadorSin', 'GET', '/ajustes/clientes')).statusCode, 403);
    assert.strictEqual((await pedir('contadorSin', 'GET', '/ajustes/contadores')).statusCode, 403);
  });

  test('con solo «lectura» en la sección tampoco edita', async () => {
    await fijar('contador', 'lectura');
    const editar = await pedir('contador', 'PATCH', `/ajustes/clientes/${clienteAjeno.id}`, { telefono: '5512345678' });
    assert.strictEqual(editar.statusCode, 403);
  });
});

for (const quien of ['contador', 'administrativo']) {
  describe(`${quien} con la excepción «edicion»`, () => {
    test('edita los datos de un cliente que no es de su cartera y ve el catálogo', async () => {
      await fijar(quien, 'edicion');
      const nuevaClave = clave();
      const r = await pedir(quien, 'PATCH', `/ajustes/clientes/${clienteAjeno.id}`, {
        nombre: `zz_test_ editado ${nuevaClave}`,
        clave: nuevaClave,
        rfc: 'XAXX010101000',
        email: 'zz_test_cliente@ejemplo.com',
        telefono: '5512345678',
      });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      const fila = await filaDe(clienteAjeno.id);
      assert.strictEqual(fila.nombre, `zz_test_ editado ${nuevaClave}`);
      assert.strictEqual(fila.clave, nuevaClave);
      assert.strictEqual(fila.telefono, '5512345678');

      const lista = await pedir(quien, 'GET', '/ajustes/clientes');
      assert.strictEqual(lista.statusCode, 200);
      assert.ok(lista.body.clientes.some((c) => c.id === clienteAjeno.id));
      assert.strictEqual((await pedir(quien, 'GET', '/ajustes/contadores')).statusCode, 200);
    });

    test('recibe 403 si envía `activo` y no cambia nada del cliente', async () => {
      await fijar(quien, 'edicion');
      const antes = await filaDe(clienteAjeno.id);
      const r = await pedir(quien, 'PATCH', `/ajustes/clientes/${clienteAjeno.id}`, {
        telefono: '5500000000',
        activo: false,
      });
      assert.strictEqual(r.statusCode, 403);
      assert.match(r.body.mensaje, / sobre .+: .+/);
      const despues = await filaDe(clienteAjeno.id);
      assert.strictEqual(despues.activo, antes.activo);
      assert.strictEqual(despues.telefono, antes.telefono);
    });

    test('recibe 403 al cambiar contadores', async () => {
      await fijar(quien, 'edicion');
      const contadores = await pedir(quien, 'PUT', `/ajustes/clientes/${clienteAjeno.id}/contadores`, { contadores: [] });
      assert.strictEqual(contadores.statusCode, 403);
    });

    test('da de alta un cliente con «edicion» y recibe 403 sin ella', async () => {
      await fijar(quien, 'edicion');
      const alta = await pedir(quien, 'POST', '/ajustes/clientes', { clave: clave(), nombre: 'zz_test_ alta permiso' });
      assert.strictEqual(alta.statusCode, 201, JSON.stringify(alta.body));
      await query('DELETE FROM cliente_contador WHERE cliente_id = ?', [alta.body.cliente.id]);
      await query('DELETE FROM clientes WHERE id = ?', [alta.body.cliente.id]);

      await fijar(quien, 'lectura');
      const sin = await pedir(quien, 'POST', '/ajustes/clientes', { clave: clave(), nombre: 'zz_test_ alta sin' });
      assert.strictEqual(sin.statusCode, 403);
    });

    test('su perfil trae la sección en edición (la usa el frontend)', async () => {
      await fijar(quien, 'edicion');
      const perfil = await pedir(quien, 'GET', '/auth/perfil');
      assert.strictEqual(perfil.body.permisos.seguimiento.clientes_ajustes, 'edicion');
    });
  });
}

describe('quién puede recibir la excepción', () => {
  // Nunca se editan los propios permisos: el administrador lo hace sobre sistemas y viceversa.
  const guardar = (quien, nivel) =>
    pedir(quien === 'administrador' ? 'sistemas' : 'administrador', 'PUT', `/ajustes/usuarios/${cuentas[quien].id}/permisos`, {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'clientes_ajustes', nivel }] }],
    });

  test('contador y administrativo sí', async () => {
    for (const quien of ['contador', 'administrativo']) {
      const r = await guardar(quien, 'edicion');
      assert.strictEqual(r.statusCode, 200, `${quien}: ${JSON.stringify(r.body)}`);
    }
  });

  test('auxiliar y recepcionista no (400)', async () => {
    for (const quien of ['auxiliar', 'recepcionista']) {
      const r = await guardar(quien, 'edicion');
      assert.strictEqual(r.statusCode, 400, quien);
      assert.match(r.body.mensaje, /Modificar clientes \(Ajustes\)/);
    }
  });

  test('a administrador y sistemas no se les puede quitar ni bajar (400) y no queda nada guardado (77)', async () => {
    for (const quien of ['administrador', 'sistemas']) {
      for (const nivel of ['sin_acceso', 'lectura']) {
        const r = await guardar(quien, nivel);
        assert.strictEqual(r.statusCode, 400, `${quien} ${nivel}`);
        assert.match(r.body.mensaje, /contadores y administrativos/);
      }
      const filas = await query(
        "SELECT 1 FROM usuario_permisos WHERE usuario_id = ? AND seccion = 'clientes_ajustes'",
        [cuentas[quien].id],
      );
      assert.strictEqual(filas.length, 0, quien);
    }
  });
});

describe('administrador, sistemas y recepcionista siguen como antes', () => {
  test('una fila `sin_acceso` guardada a mano se ignora: conservan el PATCH y su perfil en edición (77)', async () => {
    for (const quien of ['administrador', 'sistemas']) {
      await fijar(quien, 'sin_acceso');
      const cliente = await crearClienteDePrueba();
      const r = await pedir(quien, 'PATCH', `/ajustes/clientes/${cliente.id}`, { telefono: '5522222222' });
      assert.strictEqual(r.statusCode, 200, `${quien}: ${JSON.stringify(r.body)}`);
      const perfil = await pedir(quien, 'GET', '/auth/perfil');
      assert.strictEqual(perfil.body.permisos.seguimiento.clientes_ajustes, 'edicion', quien);
    }
  });

  test('administrador y sistemas editan todo, incluido `activo`, sin excepción', async () => {
    for (const quien of ['administrador', 'sistemas']) {
      const cliente = await crearClienteDePrueba();
      const r = await pedir(quien, 'PATCH', `/ajustes/clientes/${cliente.id}`, { telefono: '5511111111', activo: false });
      assert.strictEqual(r.statusCode, 200, `${quien}: ${JSON.stringify(r.body)}`);
      assert.strictEqual((await filaDe(cliente.id)).activo, 0);
    }
  });

  test('la recepcionista lista y da de alta, pero no edita', async () => {
    assert.strictEqual((await pedir('recepcionista', 'GET', '/ajustes/clientes')).statusCode, 200);
    assert.strictEqual((await pedir('recepcionista', 'GET', '/ajustes/contadores')).statusCode, 200);
    const alta = await pedir('recepcionista', 'POST', '/ajustes/clientes', { clave: clave(), nombre: 'zz_test_ alta recep' });
    assert.strictEqual(alta.statusCode, 201, JSON.stringify(alta.body));
    await query('DELETE FROM cliente_contador WHERE cliente_id = ?', [alta.body.cliente.id]);
    await query('DELETE FROM clientes WHERE id = ?', [alta.body.cliente.id]);
    const editar = await pedir('recepcionista', 'PATCH', `/ajustes/clientes/${clienteAjeno.id}`, { telefono: '5512345678' });
    assert.strictEqual(editar.statusCode, 403);
  });
});
