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
 * Rebanada 100: alta y edición de clientes desde «Mi perfil» (sección `cartera_clientes` de Seguimiento).
 * El contador con la excepción «edicion» da de alta y edita clientes de su cartera; el auxiliar solo edita los de su
 * cartera o la de su contador. Requiere MariaDB (XAMPP, 3306). Solo usa y borra datos `zz_test_`.
 */

let servidor;
const cuentas = {};
const tokens = {};
let secuencia = 0;
const sufijo = Math.random().toString(36).slice(2, 4).toUpperCase().replace(/[^A-Z0-9]/g, 'X').padEnd(2, 'X');

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
// Claves de 4 caracteres, únicas por corrida (el catálogo exige clave única).
let secuenciaClaves = 0;
const claveNueva = () => `Y${sufijo}${(secuenciaClaves += 1).toString(36)}`.slice(0, 4);
const nombreNuevo = (texto) => `zz_test_ ${texto} ${(secuencia += 1)}`;
// RFC válido de persona moral, distinto en cada llamada: tres letras + fecha + homoclave de 3 (ZZT010101 + 3).
const rfcNuevo = () => `ZZT010101${String.fromCharCode(65 + (sufijo.charCodeAt(0) % 26))}${String(100 + (secuencia += 1)).slice(-2)}`;

async function fijar(quien, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'cartera_clientes', ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, nivel],
  );
}

async function restablecer() {
  const ids = Object.values(cuentas).map((c) => c.id);
  await query(
    `DELETE FROM usuario_permisos WHERE seccion = 'cartera_clientes' AND usuario_id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
}

const filaDe = async (id) => (await query('SELECT * FROM clientes WHERE id = ?', [id]))[0];

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  const roles = {
    administrador: 'administrador',
    sistemas: 'usuarios_de_sistema',
    contador: 'contador',
    contadorOtro: 'contador',
    contadorSin: 'contador',
    auxiliar: 'auxiliar',
    auxiliarSin: 'auxiliar',
    auxiliarLibre: 'auxiliar',
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  await asignarAuxiliar(cuentas.contador.id, cuentas.auxiliar.id);
  await asignarAuxiliar(cuentas.contador.id, cuentas.auxiliarSin.id);
});

afterEach(restablecer);

after(async () => {
  await restablecer();
  await servidor.cerrar();
  // Los clientes dados de alta por la API no pasan por el registro de limpieza: se borran por nombre.
  await query("DELETE FROM cliente_contador WHERE cliente_id IN (SELECT id FROM clientes WHERE nombre LIKE 'zz\\_test\\_%')");
  await query("DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_%'");
  await limpiarDatosDePrueba();
  const [restos] = await query("SELECT COUNT(*) AS n FROM clientes WHERE nombre LIKE 'zz\\_test\\_%'");
  assert.strictEqual(Number(restos.n), 0, 'no deben quedar clientes zz_test_');
  await cerrarBaseDeDatos();
});

describe('quién puede recibir la sección «cartera_clientes»', () => {
  const guardar = (quien, nivel) =>
    pedir('administrador', 'PUT', `/ajustes/usuarios/${cuentas[quien].id}/permisos`, {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'cartera_clientes', nivel }] }],
    });

  test('contador y auxiliar sí; su perfil trae la sección', async () => {
    for (const quien of ['contador', 'auxiliar']) {
      const r = await guardar(quien, 'edicion');
      assert.strictEqual(r.statusCode, 200, `${quien}: ${JSON.stringify(r.body)}`);
      const perfil = await pedir(quien, 'GET', '/auth/perfil');
      assert.strictEqual(perfil.body.permisos.seguimiento.cartera_clientes, 'edicion', quien);
    }
  });

  test('administrador y sistemas no la reciben (400)', async () => {
    for (const quien of ['sistemas']) {
      const r = await pedir('administrador', 'PUT', `/ajustes/usuarios/${cuentas[quien].id}/permisos`, {
        modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'cartera_clientes', nivel: 'edicion' }] }],
      });
      assert.strictEqual(r.statusCode, 400, quien);
      assert.match(r.body.mensaje, /Modificar mi cartera de clientes/);
    }
  });

  test('por omisión nadie la tiene y las rutas dan 403', async () => {
    for (const quien of ['contadorSin', 'auxiliarSin', 'administrador', 'sistemas']) {
      const alta = await pedir(quien, 'POST', '/clientes/propio', { clave: claveNueva(), nombre: nombreNuevo('sin permiso') });
      assert.strictEqual(alta.statusCode, 403, `${quien} POST`);
      const edita = await pedir(quien, 'PATCH', '/clientes/propio/1', { telefono: '5512345678' });
      assert.strictEqual(edita.statusCode, 403, `${quien} PATCH`);
    }
  });

  test('con solo «lectura» sigue sin poder escribir', async () => {
    await fijar('contador', 'lectura');
    const alta = await pedir('contador', 'POST', '/clientes/propio', { clave: claveNueva(), nombre: nombreNuevo('lectura') });
    assert.strictEqual(alta.statusCode, 403);
  });
});

describe('POST /clientes/propio', () => {
  test('el contador con «edicion» crea el cliente completo, en su cartera y visible en el catálogo', async () => {
    await fijar('contador', 'edicion');
    const clave = claveNueva();
    const nombre = nombreNuevo('alta propia');
    const r = await pedir('contador', 'POST', '/clientes/propio', {
      clave,
      nombre,
      rfc: ' zzt010101ab1 ',
      email: 'zz_test_cliente@ejemplo.com',
      telefono: '5512345678',
    });
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    const id = r.body.cliente.id;
    const fila = await filaDe(id);
    assert.strictEqual(fila.clave, clave);
    assert.strictEqual(fila.nombre, nombre);
    assert.strictEqual(fila.rfc, 'ZZT010101AB1');
    assert.strictEqual(Number(fila.provisional), 0);
    assert.strictEqual(Number(fila.activo), 1);
    const vinculos = await query('SELECT usuario_id FROM cliente_contador WHERE cliente_id = ?', [id]);
    assert.deepStrictEqual(vinculos.map((v) => v.usuario_id), [cuentas.contador.id]);

    const cartera = await pedir('contador', 'GET', '/clientes/mi-cartera');
    assert.ok(cartera.body.clientes.some((c) => c.id === id));
    // Mismo catálogo que ve Documentos y Ajustes.
    const catalogo = await pedir('administrador', 'GET', '/ajustes/clientes');
    assert.ok(catalogo.body.clientes.some((c) => c.id === id && c.clave === clave));
  });

  test('«dictaminada» (rebanada 146) se guarda al crear y al editar desde la cartera; solo verdadero o falso', async () => {
    await fijar('contador', 'edicion');
    const alta = await pedir('contador', 'POST', '/clientes/propio', { clave: claveNueva(), nombre: nombreNuevo('dictaminada'), dictaminada: true });
    assert.strictEqual(alta.body.cliente.dictaminada, true, JSON.stringify(alta.body));
    const { id } = alta.body.cliente;
    const editado = await pedir('contador', 'PATCH', `/clientes/propio/${id}`, { dictaminada: false });
    assert.strictEqual(editado.body.cliente.dictaminada, false, JSON.stringify(editado.body));
    assert.strictEqual((await pedir('contador', 'PATCH', `/clientes/propio/${id}`, { dictaminada: 1 })).statusCode, 400);
  });

  test('el auxiliar con «edicion» no da de alta (403)', async () => {
    await fijar('auxiliar', 'edicion');
    const r = await pedir('auxiliar', 'POST', '/clientes/propio', { clave: claveNueva(), nombre: nombreNuevo('aux alta') });
    assert.strictEqual(r.statusCode, 403);
    assert.match(r.body.mensaje, / sobre .+: .+/);
  });

  test('la clave es obligatoria y el nombre también (400 en tres partes)', async () => {
    await fijar('contador', 'edicion');
    const sinClave = await pedir('contador', 'POST', '/clientes/propio', { nombre: nombreNuevo('sin clave') });
    assert.strictEqual(sinClave.statusCode, 400);
    assert.match(sinClave.body.mensaje, / sobre clave: .+/);
    const sinNombre = await pedir('contador', 'POST', '/clientes/propio', { clave: claveNueva() });
    assert.strictEqual(sinNombre.statusCode, 400);
    assert.match(sinNombre.body.mensaje, / sobre nombre: .+/);
  });

  test('datos con formato inválido se rechazan (400)', async () => {
    await fijar('contador', 'edicion');
    for (const [campo, valor] of [
      ['rfc', 'no-es-rfc'],
      ['email', 'correo-malo'],
      ['telefono', '1'.repeat(21)],
      ['clave', 'ABCDE'],
    ]) {
      const cuerpo = { clave: claveNueva(), nombre: nombreNuevo('formato'), [campo]: valor };
      const r = await pedir('contador', 'POST', '/clientes/propio', cuerpo);
      assert.strictEqual(r.statusCode, 400, campo);
    }
  });

  test('clave repetida: 400 «ya existe»', async () => {
    await fijar('contador', 'edicion');
    const clave = claveNueva();
    const primero = await pedir('contador', 'POST', '/clientes/propio', { clave, nombre: nombreNuevo('clave uno') });
    assert.strictEqual(primero.statusCode, 201, JSON.stringify(primero.body));
    const repetido = await pedir('contador', 'POST', '/clientes/propio', { clave, nombre: nombreNuevo('clave dos') });
    assert.strictEqual(repetido.statusCode, 400);
    assert.match(repetido.body.mensaje, /ya existe/i);
    assert.match(repetido.body.mensaje, / sobre clave: .+/);
  });

  test('RFC repetido: 400 «ya existe» y no se crea el cliente', async () => {
    await fijar('contador', 'edicion');
    const rfc = rfcNuevo();
    const primero = await pedir('contador', 'POST', '/clientes/propio', { clave: claveNueva(), nombre: nombreNuevo('rfc uno'), rfc });
    assert.strictEqual(primero.statusCode, 201, JSON.stringify(primero.body));
    const nombre = nombreNuevo('rfc dos');
    const repetido = await pedir('contador', 'POST', '/clientes/propio', { clave: claveNueva(), nombre, rfc: rfc.toLowerCase() });
    assert.strictEqual(repetido.statusCode, 400);
    assert.match(repetido.body.mensaje, /ya existe/i);
    assert.match(repetido.body.mensaje, / sobre rfc: .+/);
    assert.strictEqual((await query('SELECT id FROM clientes WHERE nombre = ?', [nombre])).length, 0);
  });

  test('nombre repetido: 409 como en el resto del catálogo', async () => {
    await fijar('contador', 'edicion');
    const nombre = nombreNuevo('nombre repetido');
    assert.strictEqual((await pedir('contador', 'POST', '/clientes/propio', { clave: claveNueva(), nombre })).statusCode, 201);
    const r = await pedir('contador', 'POST', '/clientes/propio', { clave: claveNueva(), nombre });
    assert.strictEqual(r.statusCode, 409);
    assert.match(r.body.mensaje, /ya existe/i);
  });

  test('deja el hecho en la bitácora sin datos del cliente', async () => {
    await fijar('contador', 'edicion');
    const bitacora = require('../src/utils/bitacoraSeguridad');
    const original = bitacora.registrar;
    const eventos = [];
    bitacora.registrar = (evento, req, datos) => {
      eventos.push({ evento, datos });
      return original(evento, req, datos);
    };
    try {
      const nombre = nombreNuevo('bitacora');
      const r = await pedir('contador', 'POST', '/clientes/propio', { clave: claveNueva(), nombre, rfc: rfcNuevo() });
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      const evento = eventos.find((e) => e.evento === 'cliente_creado_propio');
      assert.ok(evento, 'falta cliente_creado_propio');
      assert.deepStrictEqual(Object.keys(evento.datos), ['clienteId']);
    } finally {
      bitacora.registrar = original;
    }
  });
});

describe('PATCH /clientes/propio/:id', () => {
  test('el contador edita nombre, RFC, correo y teléfono de un cliente de su cartera', async () => {
    await fijar('contador', 'edicion');
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const antes = await filaDe(cliente.id);
    const nombre = nombreNuevo('editado');
    const rfc = rfcNuevo();
    const r = await pedir('contador', 'PATCH', `/clientes/propio/${cliente.id}`, {
      nombre,
      rfc,
      email: 'zz_test_editado@ejemplo.com',
      telefono: '5598765432',
    });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const fila = await filaDe(cliente.id);
    assert.strictEqual(fila.nombre, nombre);
    assert.strictEqual(fila.rfc, rfc);
    assert.strictEqual(fila.email, 'zz_test_editado@ejemplo.com');
    assert.strictEqual(fila.telefono, '5598765432');
    assert.strictEqual(fila.clave, antes.clave);
    assert.strictEqual(Number(fila.activo), Number(antes.activo));
  });

  test('solo cambia lo enviado y una cadena vacía borra el dato', async () => {
    await fijar('contador', 'edicion');
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    await query("UPDATE clientes SET rfc = ?, telefono = '5511112222' WHERE id = ?", [rfcNuevo(), cliente.id]);
    const r = await pedir('contador', 'PATCH', `/clientes/propio/${cliente.id}`, { telefono: '' });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const fila = await filaDe(cliente.id);
    assert.strictEqual(fila.telefono, null);
    assert.notStrictEqual(fila.rfc, null);
    assert.strictEqual(fila.nombre, cliente.nombre);
  });

  test('un cliente fuera de su cartera da 404 y no se toca', async () => {
    await fijar('contador', 'edicion');
    const ajeno = await crearClienteDePrueba(cuentas.contadorOtro.id);
    const sinDuenio = await crearClienteDePrueba();
    for (const id of [ajeno.id, sinDuenio.id, 2147483000]) {
      const r = await pedir('contador', 'PATCH', `/clientes/propio/${id}`, { telefono: '5500000000' });
      assert.strictEqual(r.statusCode, 404, String(id));
      assert.match(r.body.mensaje, / sobre .+: .+/);
    }
    assert.strictEqual((await filaDe(ajeno.id)).telefono, null);
  });

  test('un id que no es número da 400', async () => {
    await fijar('contador', 'edicion');
    const r = await pedir('contador', 'PATCH', '/clientes/propio/abc', { telefono: '5500000000' });
    assert.strictEqual(r.statusCode, 400);
  });

  test('`clave`, `activo` y `contadores` se rechazan (400) y no cambian nada', async () => {
    await fijar('contador', 'edicion');
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const antes = await filaDe(cliente.id);
    for (const campo of [{ clave: 'ZZ99' }, { activo: false }, { contadores: [cuentas.contadorOtro.id] }]) {
      const r = await pedir('contador', 'PATCH', `/clientes/propio/${cliente.id}`, { telefono: '5500000000', ...campo });
      assert.strictEqual(r.statusCode, 400, JSON.stringify(campo));
      assert.match(r.body.mensaje, / sobre .+: .+/);
    }
    const despues = await filaDe(cliente.id);
    assert.strictEqual(despues.clave, antes.clave);
    assert.strictEqual(despues.telefono, antes.telefono);
    assert.strictEqual(Number(despues.activo), Number(antes.activo));
    const vinculos = await query('SELECT usuario_id FROM cliente_contador WHERE cliente_id = ?', [cliente.id]);
    assert.deepStrictEqual(vinculos.map((v) => v.usuario_id), [cuentas.contador.id]);
  });

  test('sin ningún dato para cambiar da 400', async () => {
    await fijar('contador', 'edicion');
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const r = await pedir('contador', 'PATCH', `/clientes/propio/${cliente.id}`, {});
    assert.strictEqual(r.statusCode, 400);
  });

  test('RFC repetido en otro cliente: 400 «ya existe»; el mismo RFC del propio cliente se acepta', async () => {
    await fijar('contador', 'edicion');
    const rfc = rfcNuevo();
    const otro = await crearClienteDePrueba(cuentas.contadorOtro.id);
    await query('UPDATE clientes SET rfc = ? WHERE id = ?', [rfc, otro.id]);
    const mio = await crearClienteDePrueba(cuentas.contador.id);

    const repetido = await pedir('contador', 'PATCH', `/clientes/propio/${mio.id}`, { rfc });
    assert.strictEqual(repetido.statusCode, 400);
    assert.match(repetido.body.mensaje, /ya existe/i);
    assert.strictEqual((await filaDe(mio.id)).rfc, null);

    const propio = rfcNuevo();
    assert.strictEqual((await pedir('contador', 'PATCH', `/clientes/propio/${mio.id}`, { rfc: propio })).statusCode, 200);
    const igual = await pedir('contador', 'PATCH', `/clientes/propio/${mio.id}`, { rfc: propio, telefono: '5500000000' });
    assert.strictEqual(igual.statusCode, 200, JSON.stringify(igual.body));
  });

  test('nombre repetido da 409', async () => {
    await fijar('contador', 'edicion');
    const a = await crearClienteDePrueba(cuentas.contador.id);
    const b = await crearClienteDePrueba(cuentas.contador.id);
    const r = await pedir('contador', 'PATCH', `/clientes/propio/${b.id}`, { nombre: a.nombre });
    assert.strictEqual(r.statusCode, 409);
  });

  test('editar un cliente provisional no lo deja de ser', async () => {
    await fijar('contador', 'edicion');
    const prov = await pedir('contador', 'POST', '/clientes/provisional', { nombre: nombreNuevo('provisional') });
    assert.strictEqual(prov.statusCode, 201, JSON.stringify(prov.body));
    const r = await pedir('contador', 'PATCH', `/clientes/propio/${prov.body.cliente.id}`, { telefono: '5500000000' });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const fila = await filaDe(prov.body.cliente.id);
    assert.strictEqual(Number(fila.provisional), 1);
    assert.strictEqual(fila.clave, null);
  });

  test('un cliente con varios contadores se puede editar', async () => {
    await fijar('contador', 'edicion');
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    await query('INSERT INTO cliente_contador (cliente_id, usuario_id, asignado_en) VALUES (?, ?, NOW())', [
      cliente.id,
      cuentas.contadorOtro.id,
    ]);
    const r = await pedir('contador', 'PATCH', `/clientes/propio/${cliente.id}`, { telefono: '5500000000' });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  });

  test('deja el hecho en la bitácora con ids y nombres de campo, nunca los datos', async () => {
    await fijar('contador', 'edicion');
    const bitacora = require('../src/utils/bitacoraSeguridad');
    const original = bitacora.registrar;
    const eventos = [];
    bitacora.registrar = (evento, req, datos) => {
      eventos.push({ evento, datos });
      return original(evento, req, datos);
    };
    try {
      const cliente = await crearClienteDePrueba(cuentas.contador.id);
      const r = await pedir('contador', 'PATCH', `/clientes/propio/${cliente.id}`, { telefono: '5500000000' });
      assert.strictEqual(r.statusCode, 200);
      const evento = eventos.find((e) => e.evento === 'cliente_editado_propio');
      assert.ok(evento, 'falta cliente_editado_propio');
      assert.deepStrictEqual(evento.datos, { clienteId: cliente.id, campos: 'telefono' });
    } finally {
      bitacora.registrar = original;
    }
  });
});

describe('el auxiliar con «edicion»', () => {
  test('edita un cliente de su cartera y uno de la cartera del contador al que apoya', async () => {
    await fijar('auxiliar', 'edicion');
    const propio = await crearClienteDePrueba(cuentas.auxiliar.id);
    const delContador = await crearClienteDePrueba(cuentas.contador.id);
    for (const cliente of [propio, delContador]) {
      const r = await pedir('auxiliar', 'PATCH', `/clientes/propio/${cliente.id}`, { telefono: '5533334444' });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.strictEqual((await filaDe(cliente.id)).telefono, '5533334444');
    }
  });

  test('un cliente de otro contador da 404', async () => {
    await fijar('auxiliar', 'edicion');
    const ajeno = await crearClienteDePrueba(cuentas.contadorOtro.id);
    const r = await pedir('auxiliar', 'PATCH', `/clientes/propio/${ajeno.id}`, { telefono: '5533334444' });
    assert.strictEqual(r.statusCode, 404);
    assert.strictEqual((await filaDe(ajeno.id)).telefono, null);
  });

  test('un auxiliar que no apoya a nadie solo edita los suyos', async () => {
    await fijar('auxiliarLibre', 'edicion');
    const delContador = await crearClienteDePrueba(cuentas.contador.id);
    const r = await pedir('auxiliarLibre', 'PATCH', `/clientes/propio/${delContador.id}`, { telefono: '5533334444' });
    assert.strictEqual(r.statusCode, 404);
  });

  test('el contador no queda habilitado por la excepción de su auxiliar', async () => {
    await fijar('auxiliar', 'edicion');
    const cliente = await crearClienteDePrueba(cuentas.contador.id);
    const r = await pedir('contadorSin', 'PATCH', `/clientes/propio/${cliente.id}`, { telefono: '5533334444' });
    assert.strictEqual(r.statusCode, 403);
  });
});

describe('GET /clientes/mi-cartera?detalle=1', () => {
  test('sin `detalle` conserva el contrato (id, clave, nombre, activo)', async () => {
    await crearClienteDePrueba(cuentas.contador.id);
    const r = await pedir('contador', 'GET', '/clientes/mi-cartera');
    assert.deepStrictEqual(Object.keys(r.body.clientes[0]).sort(), ['activo', 'clave', 'id', 'nombre']);
  });

  test('con `detalle=1` agrega RFC, correo, teléfono, si es provisional y si lo llevan otros contadores', async () => {
    const solo = await crearClienteDePrueba(cuentas.contador.id);
    const compartido = await crearClienteDePrueba(cuentas.contador.id);
    await query('INSERT INTO cliente_contador (cliente_id, usuario_id, asignado_en) VALUES (?, ?, NOW())', [
      compartido.id,
      cuentas.contadorOtro.id,
    ]);
    const rfc = rfcNuevo();
    await query("UPDATE clientes SET rfc = ?, email = 'zz_test_d@ejemplo.com', telefono = '5500000001' WHERE id = ?", [
      rfc,
      solo.id,
    ]);
    const r = await pedir('contador', 'GET', '/clientes/mi-cartera?detalle=1');
    assert.strictEqual(r.statusCode, 200);
    const porId = new Map(r.body.clientes.map((c) => [c.id, c]));
    assert.deepStrictEqual(Object.keys(porId.get(solo.id)).sort(), [
      'activo',
      'clave',
      'dictaminada',
      'email',
      'id',
      'nombre',
      'otros_contadores',
      'provisional',
      'rfc',
      'telefono',
      'transporte', // rebanada 148
    ]);
    assert.strictEqual(porId.get(solo.id).rfc, rfc);
    assert.strictEqual(porId.get(solo.id).email, 'zz_test_d@ejemplo.com');
    assert.strictEqual(porId.get(solo.id).telefono, '5500000001');
    assert.strictEqual(porId.get(solo.id).otros_contadores, false);
    assert.strictEqual(porId.get(compartido.id).otros_contadores, true);
    assert.strictEqual(porId.get(solo.id).provisional, false);
  });
});

describe('GET /clientes/mi-cartera?detalle=1 del auxiliar con «edicion»', () => {
  test('incluye los clientes de su contador marcados `es_de_mi_contador` y los propios sin marca', async () => {
    await fijar('auxiliar', 'edicion');
    const propio = await crearClienteDePrueba(cuentas.auxiliar.id);
    const delContador = await crearClienteDePrueba(cuentas.contador.id);
    const ajeno = await crearClienteDePrueba(cuentas.contadorOtro.id);
    const r = await pedir('auxiliar', 'GET', '/clientes/mi-cartera?detalle=1');
    assert.strictEqual(r.statusCode, 200);
    const porId = new Map(r.body.clientes.map((c) => [c.id, c]));
    assert.strictEqual(porId.get(propio.id).es_de_mi_contador, false);
    assert.strictEqual(porId.get(delContador.id).es_de_mi_contador, true);
    assert.ok(!porId.has(ajeno.id));
    // Un cliente que lleva él y su contador cuenta como propio (el vínculo es suyo).
    await query('INSERT INTO cliente_contador (cliente_id, usuario_id, asignado_en) VALUES (?, ?, NOW())', [
      delContador.id,
      cuentas.auxiliar.id,
    ]);
    const otra = await pedir('auxiliar', 'GET', '/clientes/mi-cartera?detalle=1');
    assert.strictEqual(otra.body.clientes.filter((c) => c.id === delContador.id).length, 1);
    assert.strictEqual(otra.body.clientes.find((c) => c.id === delContador.id).es_de_mi_contador, false);
  });

  test('sin la excepción, sin `detalle`, o sin contador, solo ve los suyos y sin la marca', async () => {
    const delContador = await crearClienteDePrueba(cuentas.contador.id);
    const sin = await pedir('auxiliar', 'GET', '/clientes/mi-cartera?detalle=1');
    assert.ok(!sin.body.clientes.some((c) => c.id === delContador.id));
    await fijar('auxiliar', 'edicion');
    const plano = await pedir('auxiliar', 'GET', '/clientes/mi-cartera');
    assert.ok(!plano.body.clientes.some((c) => c.id === delContador.id));
    await fijar('auxiliarLibre', 'edicion');
    const libre = await pedir('auxiliarLibre', 'GET', '/clientes/mi-cartera?detalle=1');
    assert.ok(!libre.body.clientes.some((c) => c.id === delContador.id));
  });

  test('el contador no cambia: ve solo los suyos y sin la marca', async () => {
    await fijar('contador', 'edicion');
    const r = await pedir('contador', 'GET', '/clientes/mi-cartera?detalle=1');
    assert.ok(r.body.clientes.every((c) => !('es_de_mi_contador' in c)));
  });
});
