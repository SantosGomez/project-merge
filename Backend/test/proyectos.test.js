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
const { nivelPorOmision, puedeRecibirSeccion, admiteLectura } = require('../src/config/permisos');
const { migrarProyectos } = require('../src/utils/seed');
const { proyectosEspecialesHabilitados } = require('../src/config/modulos');
const { seccionesDe } = require('../src/config/permisos');

/**
 * Proyectos especiales (rebanada 128): tabla, sección `proyectos`, API de catálogo y bitácora.
 * Por omisión solo el administrador (edicion); administrador, administrativo y contador pueden recibir la
 * sección por excepción, y una excepción `lectura` sí da acceso (a diferencia de Honorarios).
 * Requiere MariaDB. Solo crea y borra datos `zz_test_`.
 */

const ID_INEXISTENTE = 99999999;

let servidor;
const cuentas = {};
const tokens = {};
let cliente;
let clienteInactivo;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

/** Cuerpo de alta válido; el nombre es único por llamada. */
let contador = 0;
function proyecto(sobrescribir = {}) {
  contador += 1;
  return {
    nombre: `zz_test_ Proyecto ${contador}`,
    descripcion: 'zz_test_ descripción',
    cliente_id: cliente.id,
    responsable_id: cuentas.contador.id,
    estado: 'activo',
    fecha_inicio: '2026-12-01',
    fecha_fin: '2026-12-31',
    ...sobrescribir,
  };
}

async function crear(quien, sobrescribir) {
  const r = await pedir(quien, 'POST', '/proyectos', proyecto(sobrescribir));
  assert.strictEqual(r.statusCode, 201, `alta → ${r.statusCode} ${JSON.stringify(r.body)}`);
  return r.body.proyecto;
}

async function fijar(quien, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'proyectos', ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, nivel],
  );
}

async function vaciarProyectos() {
  await query("DELETE FROM proyectos WHERE nombre LIKE 'zz\\_test\\_%'");
}

before(async () => {
  await prepararBaseDeDatos();
  await vaciarProyectos();
  servidor = await iniciarServidor();
  const roles = {
    administrador: 'administrador',
    administrativo: 'administrativo',
    administrativoConEdicion: 'administrativo',
    contador: 'contador',
    contadorConLectura: 'contador',
    contadorConEdicion: 'contador',
    auxiliar: 'auxiliar',
    recepcionista: 'recepcionista',
    sistema: 'usuarios_de_sistema',
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  cliente = await crearClienteDePrueba(cuentas.contador.id);
  clienteInactivo = await crearClienteDePrueba(cuentas.contador.id, { activo: false });
  await fijar('administrativoConEdicion', 'edicion');
  await fijar('contadorConLectura', 'lectura');
  await fijar('contadorConEdicion', 'edicion');
});

after(async () => {
  await vaciarProyectos();
  const ids = Object.values(cuentas).map((c) => c.id);
  await query(
    `DELETE FROM usuario_permisos WHERE modulo = 'seguimiento' AND seccion = 'proyectos'
       AND usuario_id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('tabla y catálogo', () => {
  test('la tabla proyectos tiene las columnas, el nombre único y el cliente en SET NULL', async () => {
    const columnas = await query(
      `SELECT COLUMN_NAME AS nombre, COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'proyectos'`,
    );
    const porNombre = Object.fromEntries(columnas.map((c) => [c.nombre, c]));
    assert.strictEqual(porNombre.nombre?.tipo, 'varchar(150)');
    assert.strictEqual(porNombre.descripcion?.nulo, 'YES');
    assert.strictEqual(porNombre.cliente_id?.nulo, 'YES');
    assert.strictEqual(porNombre.responsable_id?.nulo, 'NO');
    assert.strictEqual(porNombre.estado?.tipo, "enum('activo','en_pausa','terminado','propuesto','rechazado')");
    assert.strictEqual(porNombre.fecha_inicio?.tipo, 'date');
    assert.strictEqual(porNombre.fecha_fin?.nulo, 'YES');
    for (const c of ['creado_por', 'creado_en', 'actualizado_en']) assert.ok(porNombre[c], c);
    const indices = await query(
      `SELECT NON_UNIQUE AS no_unico FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'proyectos' AND COLUMN_NAME = 'nombre'`,
    );
    assert.ok(indices.some((i) => Number(i.no_unico) === 0), 'el nombre tiene índice único');
    const [fk] = await query(
      `SELECT DELETE_RULE AS regla FROM information_schema.REFERENTIAL_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'proyectos' AND REFERENCED_TABLE_NAME = 'clientes'`,
    );
    assert.strictEqual(fk?.regla, 'SET NULL');
  });

  test('la migración es repetible y no borra filas', async () => {
    const p = await crear('administrador', {});
    await migrarProyectos();
    await migrarProyectos();
    const [fila] = await query('SELECT id FROM proyectos WHERE id = ?', [p.id]);
    assert.ok(fila);
  });

  test('la sección proyectos: solo el administrador la tiene por omisión', () => {
    assert.strictEqual(nivelPorOmision('seguimiento', 'administrador', 'proyectos'), 'edicion');
    for (const rol of ['administrativo', 'contador', 'auxiliar', 'recepcionista', 'usuarios_de_sistema']) {
      assert.strictEqual(nivelPorOmision('seguimiento', rol, 'proyectos'), 'sin_acceso', rol);
    }
  });

  test('la reciben por excepción administrador, administrativo y contador; lectura sí da acceso', () => {
    for (const rol of ['administrador', 'administrativo', 'contador']) {
      assert.strictEqual(puedeRecibirSeccion('seguimiento', rol, 'proyectos'), true, rol);
    }
    for (const rol of ['auxiliar', 'recepcionista', 'usuarios_de_sistema']) {
      assert.strictEqual(puedeRecibirSeccion('seguimiento', rol, 'proyectos'), false, rol);
    }
    assert.strictEqual(admiteLectura('seguimiento', 'proyectos'), true);
  });
});

describe('acceso por nivel', () => {
  test('sin la sección (contador, administrativo, auxiliar, recepcionista y sistemas) todo da 403', async () => {
    for (const quien of ['contador', 'administrativo', 'auxiliar', 'recepcionista', 'sistema']) {
      for (const [metodo, ruta, cuerpo] of [
        ['GET', '/proyectos'],
        ['GET', `/proyectos/${ID_INEXISTENTE}`],
        ['GET', '/proyectos/opciones/responsables'],
        ['GET', '/proyectos/opciones/clientes'],
        ['POST', '/proyectos', {}],
        ['PATCH', `/proyectos/${ID_INEXISTENTE}`, {}],
      ]) {
        const r = await pedir(quien, metodo, ruta, cuerpo);
        assert.strictEqual(r.statusCode, 403, `${quien} ${metodo} ${ruta} → ${r.statusCode}`);
      }
    }
  });

  test('con lectura se consulta la lista y un proyecto, pero no se crea ni se edita', async () => {
    const p = await crear('administrador', {});
    const lista = await pedir('contadorConLectura', 'GET', '/proyectos');
    assert.strictEqual(lista.statusCode, 200, JSON.stringify(lista.body));
    assert.ok(lista.body.proyectos.some((x) => x.id === p.id));
    const uno = await pedir('contadorConLectura', 'GET', `/proyectos/${p.id}`);
    assert.strictEqual(uno.statusCode, 200);
    assert.strictEqual((await pedir('contadorConLectura', 'POST', '/proyectos', proyecto())).statusCode, 403);
    assert.strictEqual((await pedir('contadorConLectura', 'PATCH', `/proyectos/${p.id}`, { estado: 'en_pausa' })).statusCode, 403);
    assert.strictEqual((await pedir('contadorConLectura', 'GET', '/proyectos/opciones/responsables')).statusCode, 403);
  });

  test('con edicion (administrativo o contador por excepción) se crea y se edita', async () => {
    for (const quien of ['administrativoConEdicion', 'contadorConEdicion']) {
      const p = await crear(quien, {});
      const r = await pedir(quien, 'PATCH', `/proyectos/${p.id}`, { estado: 'en_pausa' });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.strictEqual(r.body.proyecto.estado, 'en_pausa');
    }
  });

  test('una excepción guardada a un rol que no puede recibirla no da acceso', async () => {
    await fijar('sistema', 'edicion');
    try {
      assert.strictEqual((await pedir('sistema', 'GET', '/proyectos')).statusCode, 403);
    } finally {
      await query("DELETE FROM usuario_permisos WHERE usuario_id = ? AND seccion = 'proyectos'", [cuentas.sistema.id]);
    }
  });

  test('no existe DELETE: un proyecto se cierra con el estado terminado', async () => {
    const p = await crear('administrador', {});
    const r = await pedir('administrador', 'DELETE', `/proyectos/${p.id}`);
    assert.strictEqual(r.statusCode, 404);
    const [fila] = await query('SELECT id FROM proyectos WHERE id = ?', [p.id]);
    assert.ok(fila);
  });
});

describe('alta', () => {
  test('crea con cliente y responsable y devuelve los nombres', async () => {
    const r = await pedir('administrador', 'POST', '/proyectos', proyecto({ nombre: '  zz_test_ Con espacios  ' }));
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    const p = r.body.proyecto;
    assert.strictEqual(p.nombre, 'zz_test_ Con espacios');
    assert.strictEqual(p.cliente_id, cliente.id);
    assert.strictEqual(p.cliente_nombre, cliente.nombre);
    assert.strictEqual(p.responsable_id, cuentas.contador.id);
    assert.strictEqual(p.responsable_nombre, cuentas.contador.nombre);
    assert.strictEqual(p.estado, 'activo');
    assert.strictEqual(p.fecha_inicio, '2026-12-01');
    assert.strictEqual(p.fecha_fin, '2026-12-31');
    assert.strictEqual(p.creado_por, cuentas.administrador.id);
  });

  test('el cliente, la descripción, el estado y la fecha final son opcionales', async () => {
    const r = await pedir('administrador', 'POST', '/proyectos', {
      nombre: 'zz_test_ Interno',
      responsable_id: cuentas.auxiliar.id,
      fecha_inicio: '2026-12-02',
    });
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
    assert.strictEqual(r.body.proyecto.cliente_id, null);
    assert.strictEqual(r.body.proyecto.cliente_nombre, null);
    assert.strictEqual(r.body.proyecto.descripcion, null);
    assert.strictEqual(r.body.proyecto.estado, 'activo');
    assert.strictEqual(r.body.proyecto.fecha_fin, null);
  });

  test('los datos obligatorios faltantes dan 400 en tres partes', async () => {
    for (const campo of ['nombre', 'responsable_id', 'fecha_inicio']) {
      const cuerpo = proyecto();
      delete cuerpo[campo];
      const r = await pedir('administrador', 'POST', '/proyectos', cuerpo);
      assert.strictEqual(r.statusCode, 400, campo);
      assert.match(r.body.mensaje, new RegExp(`sobre el campo ${campo}: `), campo);
    }
  });

  test('rechaza nombre vacío o de más de 150 caracteres, estado y fechas no válidos', async () => {
    const casos = [
      [{ nombre: '   ' }, 'nombre'],
      [{ nombre: 'x'.repeat(151) }, 'nombre'],
      [{ estado: 'cancelado' }, 'estado'],
      [{ fecha_inicio: '2026-02-31' }, 'fecha_inicio'],
      [{ fecha_inicio: '01-12-2026' }, 'fecha_inicio'],
      [{ fecha_fin: 'mañana' }, 'fecha_fin'],
      [{ fecha_inicio: '2026-12-10', fecha_fin: '2026-12-09' }, 'fecha_fin'],
      [{ descripcion: 'x'.repeat(2001) }, 'descripcion'],
      [{ cliente_id: 'abc' }, 'cliente_id'],
      [{ responsable_id: 'abc' }, 'responsable_id'],
    ];
    for (const [cambio, campo] of casos) {
      const r = await pedir('administrador', 'POST', '/proyectos', proyecto(cambio));
      assert.strictEqual(r.statusCode, 400, JSON.stringify(cambio));
      assert.match(r.body.mensaje, new RegExp(`sobre el campo ${campo}: `), JSON.stringify(cambio));
    }
  });

  test('la fecha final igual a la de inicio es válida', async () => {
    const r = await pedir('administrador', 'POST', '/proyectos', proyecto({ fecha_inicio: '2026-12-10', fecha_fin: '2026-12-10' }));
    assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
  });

  test('el cliente debe existir y estar activo', async () => {
    for (const cliente_id of [clienteInactivo.id, ID_INEXISTENTE]) {
      const r = await pedir('administrador', 'POST', '/proyectos', proyecto({ cliente_id }));
      assert.strictEqual(r.statusCode, 400);
      assert.match(r.body.mensaje, /sobre el campo cliente_id: /);
    }
  });

  test('el responsable debe ser contador, auxiliar o administrador', async () => {
    for (const quien of ['contador', 'auxiliar', 'administrador']) {
      const r = await pedir('administrador', 'POST', '/proyectos', proyecto({ responsable_id: cuentas[quien].id }));
      assert.strictEqual(r.statusCode, 201, `${quien} ${JSON.stringify(r.body)}`);
    }
    for (const responsable_id of [cuentas.administrativo.id, cuentas.recepcionista.id, cuentas.sistema.id, ID_INEXISTENTE]) {
      const r = await pedir('administrador', 'POST', '/proyectos', proyecto({ responsable_id }));
      assert.strictEqual(r.statusCode, 400, String(responsable_id));
      assert.match(r.body.mensaje, /sobre el campo responsable_id: /);
    }
  });

  test('el nombre es único sin importar mayúsculas: da 409 con «ya existe»', async () => {
    const p = await crear('administrador', { nombre: 'zz_test_ Único' });
    const r = await pedir('administrador', 'POST', '/proyectos', proyecto({ nombre: 'ZZ_TEST_ ÚNICO' }));
    assert.strictEqual(r.statusCode, 409, JSON.stringify(r.body));
    assert.match(r.body.mensaje, /ya existe/i);
    assert.match(r.body.mensaje, /sobre el campo nombre: /);
    assert.ok(p.id);
  });

  test('un cuerpo con campos desconocidos se rechaza', async () => {
    const r = await pedir('administrador', 'POST', '/proyectos', proyecto({ creado_por: 1 }));
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, /sobre el campo creado_por: /);
  });
});

describe('edición', () => {
  test('cambia campos sueltos y deja el resto igual', async () => {
    const p = await crear('administrador', {});
    const r = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, {
      estado: 'terminado',
      descripcion: null,
      cliente_id: null,
      fecha_fin: '2026-12-20',
    });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.proyecto.estado, 'terminado');
    assert.strictEqual(r.body.proyecto.descripcion, null);
    assert.strictEqual(r.body.proyecto.cliente_id, null);
    assert.strictEqual(r.body.proyecto.fecha_fin, '2026-12-20');
    assert.strictEqual(r.body.proyecto.nombre, p.nombre);
    assert.strictEqual(r.body.proyecto.responsable_id, p.responsable_id);
  });

  test('revisa la fecha final contra la inicial que ya tenía', async () => {
    const p = await crear('administrador', { fecha_inicio: '2026-12-10', fecha_fin: null });
    const mala = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { fecha_fin: '2026-12-01' });
    assert.strictEqual(mala.statusCode, 400);
    assert.match(mala.body.mensaje, /sobre el campo fecha_fin: /);
    const mover = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { fecha_fin: '2026-12-15' });
    assert.strictEqual(mover.statusCode, 200);
    const adelantar = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { fecha_inicio: '2026-12-16' });
    assert.strictEqual(adelantar.statusCode, 400, 'el inicio no puede pasar de la fecha final');
  });

  test('no permite renombrar a un nombre que ya existe, pero sí guardar el mismo', async () => {
    const a = await crear('administrador', {});
    const b = await crear('administrador', {});
    const choque = await pedir('administrador', 'PATCH', `/proyectos/${b.id}`, { nombre: a.nombre.toUpperCase() });
    assert.strictEqual(choque.statusCode, 409);
    const igual = await pedir('administrador', 'PATCH', `/proyectos/${b.id}`, { nombre: b.nombre });
    assert.strictEqual(igual.statusCode, 200, JSON.stringify(igual.body));
  });

  test('cambia el responsable solo a una cuenta válida y el cliente solo a uno activo', async () => {
    const p = await crear('administrador', {});
    const malo = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { responsable_id: cuentas.administrativo.id });
    assert.strictEqual(malo.statusCode, 400);
    const inactivo = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { cliente_id: clienteInactivo.id });
    assert.strictEqual(inactivo.statusCode, 400);
    const bueno = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { responsable_id: cuentas.auxiliar.id });
    assert.strictEqual(bueno.statusCode, 200);
    assert.strictEqual(bueno.body.proyecto.responsable_nombre, cuentas.auxiliar.nombre);
  });

  test('un proyecto cuyo cliente quedó inactivo se puede seguir editando sin tocar el cliente', async () => {
    const p = await crear('administrador', {});
    await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
    try {
      const r = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { estado: 'en_pausa' });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    } finally {
      await query('UPDATE clientes SET activo = 1 WHERE id = ?', [cliente.id]);
    }
  });

  test('id inválido da 400, inexistente 404, cuerpo vacío 400 y campo desconocido 400', async () => {
    const p = await crear('administrador', {});
    assert.strictEqual((await pedir('administrador', 'PATCH', '/proyectos/abc', { estado: 'activo' })).statusCode, 400);
    assert.strictEqual((await pedir('administrador', 'PATCH', `/proyectos/${ID_INEXISTENTE}`, { estado: 'activo' })).statusCode, 404);
    assert.strictEqual((await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, {})).statusCode, 400);
    assert.strictEqual((await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { creado_en: '2020-01-01' })).statusCode, 400);
  });

  test('si se borra el cliente, el proyecto se conserva sin cliente', async () => {
    const temporal = await crearClienteDePrueba(null);
    const p = await crear('administrador', { cliente_id: temporal.id });
    await query('DELETE FROM clientes WHERE id = ?', [temporal.id]);
    const r = await pedir('administrador', 'GET', `/proyectos/${p.id}`);
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.proyecto.cliente_id, null);
  });
});

describe('consulta', () => {
  test('GET /proyectos/:id devuelve el proyecto; inexistente 404 e id inválido 400', async () => {
    const p = await crear('administrador', {});
    const r = await pedir('administrador', 'GET', `/proyectos/${p.id}`);
    assert.strictEqual(r.statusCode, 200);
    assert.deepStrictEqual(r.body.proyecto, p);
    assert.strictEqual((await pedir('administrador', 'GET', `/proyectos/${ID_INEXISTENTE}`)).statusCode, 404);
    assert.strictEqual((await pedir('administrador', 'GET', '/proyectos/abc')).statusCode, 400);
  });

  test('la lista filtra por estado y por nombre (sin mayúsculas ni comodines) y ordena activos primero', async () => {
    await vaciarProyectos();
    const terminado = await crear('administrador', { nombre: 'zz_test_ Beta cierre', estado: 'terminado' });
    const pausa = await crear('administrador', { nombre: 'zz_test_ Alfa pausa', estado: 'en_pausa' });
    const activo = await crear('administrador', { nombre: 'zz_test_ Gamma activo', estado: 'activo' });
    const propios = (lista) => lista.proyectos.filter((x) => x.nombre.startsWith('zz_test_'));

    const todos = await pedir('administrador', 'GET', '/proyectos');
    assert.strictEqual(todos.statusCode, 200);
    assert.deepStrictEqual(propios(todos.body).map((x) => x.id), [activo.id, pausa.id, terminado.id]);

    const soloPausa = await pedir('administrador', 'GET', '/proyectos?estado=en_pausa');
    assert.deepStrictEqual(propios(soloPausa.body).map((x) => x.id), [pausa.id]);

    const porNombre = await pedir('administrador', 'GET', `/proyectos?q=${encodeURIComponent('ZZ_TEST_ gamma')}`);
    assert.deepStrictEqual(propios(porNombre.body).map((x) => x.id), [activo.id]);

    const comodin = await pedir('administrador', 'GET', `/proyectos?q=${encodeURIComponent('%')}`);
    assert.deepStrictEqual(propios(comodin.body), []);

    assert.strictEqual((await pedir('administrador', 'GET', '/proyectos?estado=otro')).statusCode, 400);
    assert.strictEqual((await pedir('administrador', 'GET', `/proyectos?q=${'x'.repeat(101)}`)).statusCode, 400);
  });

  test('las opciones de responsable traen solo contadores, auxiliares y administradores, por nombre', async () => {
    const r = await pedir('administrador', 'GET', '/proyectos/opciones/responsables');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const porId = new Map(r.body.responsables.map((x) => [x.id, x]));
    assert.strictEqual(porId.get(cuentas.contador.id)?.rol, 'contador');
    assert.strictEqual(porId.get(cuentas.auxiliar.id)?.rol, 'auxiliar');
    assert.strictEqual(porId.get(cuentas.administrador.id)?.rol, 'administrador');
    for (const fuera of ['administrativo', 'recepcionista', 'sistema']) {
      assert.ok(!porId.has(cuentas[fuera].id), fuera);
    }
    assert.deepStrictEqual(Object.keys(r.body.responsables[0]).sort(), ['id', 'nombre', 'rol']);
  });
});

describe('clientes para elegir', () => {
  test('trae clientes activos con id, clave, nombre y RFC, filtra por texto y rechaza búsquedas largas', async () => {
    const r = await pedir('administrador', 'GET', `/proyectos/opciones/clientes?q=${encodeURIComponent('zz_test_cliente_')}`);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const ids = r.body.clientes.map((c) => c.id);
    assert.ok(ids.includes(cliente.id));
    assert.ok(!ids.includes(clienteInactivo.id), 'un cliente inactivo no se ofrece');
    assert.deepStrictEqual(Object.keys(r.body.clientes[0]).sort(), ['clave', 'id', 'nombre', 'rfc']);
    const filtrado = await pedir('administrador', 'GET', `/proyectos/opciones/clientes?q=${encodeURIComponent(cliente.nombre)}`);
    assert.deepStrictEqual(filtrado.body.clientes.map((c) => c.id), [cliente.id]);
    assert.strictEqual((await pedir('administrador', 'GET', `/proyectos/opciones/clientes?q=${'x'.repeat(101)}`)).statusCode, 400);
  });
});

describe('bitácora', () => {
  test('el alta y la edición quedan registradas con ids y nombres de campo, nunca la descripción', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((linea) => lineas.push(JSON.parse(linea)));
    try {
      const p = await crear('administrador', { descripcion: 'zz_test_ texto secreto de la descripción' });
      await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { estado: 'terminado', descripcion: 'zz_test_ otro texto' });
    } finally {
      restaurar();
    }
    const propias = lineas.filter((l) => l.evento.startsWith('proyecto_'));
    assert.deepStrictEqual(propias.map((l) => l.evento), ['proyecto_creado', 'proyecto_editado']);
    assert.ok(propias.every((l) => l.proyectoId === propias[0].proyectoId));
    assert.strictEqual(propias[1].campos, 'estado,descripcion');
    assert.ok(!JSON.stringify(propias).includes('texto'), 'la descripción no va a la bitácora');
  });
});

describe('interruptor PROYECTOS_ESPECIALES_HABILITADOS (apagado en producción hasta que se avise)', () => {
  const VARIABLE = 'PROYECTOS_ESPECIALES_HABILITADOS';
  let original;

  before(() => {
    original = process.env[VARIABLE];
  });
  after(() => {
    if (original === undefined) delete process.env[VARIABLE];
    else process.env[VARIABLE] = original;
  });

  test('sin definir abre en desarrollo y pruebas y cierra en producción; solo «true» abre si está definida', () => {
    assert.strictEqual(proyectosEspecialesHabilitados({}), true);
    assert.strictEqual(proyectosEspecialesHabilitados({ NODE_ENV: 'production' }), false);
    assert.strictEqual(proyectosEspecialesHabilitados({ NODE_ENV: 'production', [VARIABLE]: 'true' }), true);
    assert.strictEqual(proyectosEspecialesHabilitados({ NODE_ENV: 'production', [VARIABLE]: ' TRUE ' }), true);
    for (const valor of ['', 'false', '0', '*', 'si']) {
      assert.strictEqual(proyectosEspecialesHabilitados({ [VARIABLE]: valor }), false, `«${valor}» cierra`);
    }
  });

  test('apagado, la sección desaparece del catálogo y encendido vuelve', () => {
    process.env[VARIABLE] = 'false';
    assert.ok(!seccionesDe('seguimiento').includes('proyectos'));
    assert.ok(seccionesDe('seguimiento').includes('honorarios'), 'las demás secciones siguen');
    process.env[VARIABLE] = 'true';
    assert.ok(seccionesDe('seguimiento').includes('proyectos'));
  });

  test('apagado, nadie la tiene en su sesión ni entra a las rutas, ni el administrador', async () => {
    process.env[VARIABLE] = 'false';
    for (const quien of ['administrador', 'contadorConEdicion', 'administrativoConEdicion']) {
      const perfil = await pedir(quien, 'GET', '/auth/perfil');
      assert.strictEqual(perfil.statusCode, 200);
      assert.ok(!('proyectos' in perfil.body.permisos.seguimiento), `${quien} no trae la sección`);
      for (const ruta of ['/proyectos', '/proyectos/opciones/responsables', '/informes/proyectos?desde=2026-12-01&hasta=2026-12-31']) {
        const r = await pedir(quien, 'GET', ruta);
        assert.strictEqual(r.statusCode, 403, `${quien} ${ruta} → ${r.statusCode}`);
      }
      const alta = await pedir(quien, 'POST', '/proyectos', proyecto());
      assert.strictEqual(alta.statusCode, 403, `${quien} no crea proyectos`);
    }
  });

  test('apagado, tampoco se pueden proponer ni consultar propuestas (contador y auxiliar)', async () => {
    process.env[VARIABLE] = 'false';
    for (const quien of ['contador', 'auxiliar']) {
      const propuesta = await pedir(quien, 'POST', '/proyectos/propuestas', { nombre: 'zz_test_ Propuesta apagada' });
      assert.strictEqual(propuesta.statusCode, 403, `${quien} propone → ${propuesta.statusCode}`);
      assert.match(propuesta.body.mensaje, /sobre proyectos especiales/);
      assert.strictEqual((await pedir(quien, 'GET', '/proyectos/mis-propuestas')).statusCode, 403);
    }
    const filas = await query("SELECT COUNT(*) AS n FROM proyectos WHERE nombre = 'zz_test_ Propuesta apagada'");
    assert.strictEqual(Number(filas[0].n), 0, 'no se guardó nada');
  });

  test('apagado, la lista de proyectos del cronómetro responde vacía y avisa que está apagado', async () => {
    process.env[VARIABLE] = 'false';
    const r = await pedir('contador', 'GET', '/tiempo/proyectos?mes=2026-12');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.deepStrictEqual(r.body, { proyectos: [], habilitado: false });
    process.env[VARIABLE] = 'true';
    const abierto = await pedir('contador', 'GET', '/tiempo/proyectos?mes=2026-12');
    assert.strictEqual(abierto.body.habilitado, true);
  });

  test('apagado, el diálogo «Permisos» no ofrece la sección y guardarla se rechaza', async () => {
    process.env[VARIABLE] = 'false';
    const detalle = await pedir('administrador', 'GET', `/ajustes/usuarios/${cuentas.contador.id}/permisos`);
    assert.strictEqual(detalle.statusCode, 200, JSON.stringify(detalle.body));
    const seguimiento = detalle.body.modulos.find((m) => m.modulo === 'seguimiento');
    assert.ok(!seguimiento.secciones.some((s) => s.seccion === 'proyectos'));
    const guardar = await pedir('administrador', 'PUT', `/ajustes/usuarios/${cuentas.contador.id}/permisos`, {
      modulos: [{ modulo: 'seguimiento', secciones: [{ seccion: 'proyectos', nivel: 'edicion' }] }],
    });
    assert.strictEqual(guardar.statusCode, 400);
  });
});
