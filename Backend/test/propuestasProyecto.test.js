const assert = require('node:assert');
const { describe, test, before, after, mock } = require('node:test');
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
const NotificacionModel = require('../src/models/NotificacionModel');
const { migrarProyectos } = require('../src/utils/seed');
const { formatearFechaISO, nowLocal } = require('../src/utils/dateUtils');

/**
 * Proponer, aprobar y rechazar proyectos especiales (rebanada 131): un contador o auxiliar propone, gerencia (nivel
 * `edicion` en la sección `proyectos`) aprueba o rechaza, y todos reciben su aviso. Requiere MariaDB. Solo crea y
 * borra datos `zz_test_`.
 */

const ID_INEXISTENTE = 99999999;

let servidor;
const cuentas = {};
const tokens = {};
let cliente;
let clienteInactivo;
let contador = 0;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

const nombreNuevo = () => {
  contador += 1;
  return `zz_test_ Propuesta ${contador}`;
};

async function proponer(quien, cuerpo = {}) {
  return pedir(quien, 'POST', '/proyectos/propuestas', { nombre: nombreNuevo(), ...cuerpo });
}

async function proponerOk(quien, cuerpo = {}) {
  const r = await proponer(quien, cuerpo);
  assert.strictEqual(r.statusCode, 201, `propuesta → ${r.statusCode} ${JSON.stringify(r.body)}`);
  return r.body.proyecto;
}

async function fijar(quien, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'proyectos', ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, nivel],
  );
}

const vaciarProyectos = () =>
  query(
    "DELETE FROM registros_tiempo WHERE proyecto_id IN (SELECT id FROM proyectos WHERE nombre LIKE 'zz\\_test\\_%')",
  ).then(() => query("DELETE FROM proyectos WHERE nombre LIKE 'zz\\_test\\_%'"));

const avisosDe = (quien) =>
  query('SELECT mensaje, ruta FROM notificaciones WHERE usuario_id = ? ORDER BY id ASC', [cuentas[quien].id]);

before(async () => {
  await prepararBaseDeDatos();
  await vaciarProyectos();
  servidor = await iniciarServidor();
  const roles = {
    administrador: 'administrador',
    administrativo: 'administrativo',
    administrativoConEdicion: 'administrativo',
    contador: 'contador',
    otroContador: 'contador',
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

describe('esquema', () => {
  test('el estado admite propuesto y rechazado y hay columnas de quién propone y quién resuelve', async () => {
    const columnas = await query(
      `SELECT COLUMN_NAME AS nombre, COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'proyectos'`,
    );
    const porNombre = Object.fromEntries(columnas.map((c) => [c.nombre, c]));
    assert.strictEqual(
      porNombre.estado?.tipo,
      "enum('activo','en_pausa','terminado','propuesto','rechazado')",
    );
    for (const c of ['propuesto_por', 'resuelto_por', 'resuelto_en', 'motivo_rechazo']) {
      assert.strictEqual(porNombre[c]?.nulo, 'YES', c);
    }
    assert.strictEqual(porNombre.propuesto_por.tipo, 'int(11)');
    assert.strictEqual(porNombre.motivo_rechazo.tipo, 'text');
  });

  test('la migración es repetible y deja intactos los proyectos que ya existían', async () => {
    const { insertId } = await query(
      `INSERT INTO proyectos (nombre, responsable_id, estado, fecha_inicio, creado_por)
       VALUES ('zz_test_ Existente', ?, 'en_pausa', '2026-12-01', ?)`,
      [cuentas.contador.id, cuentas.administrador.id],
    );
    const id = Number(insertId);
    await migrarProyectos();
    await migrarProyectos();
    const [fila] = await query('SELECT estado, propuesto_por, resuelto_por FROM proyectos WHERE id = ?', [id]);
    assert.strictEqual(fila.estado, 'en_pausa');
    assert.strictEqual(fila.propuesto_por, null);
    assert.strictEqual(fila.resuelto_por, null);
  });
});

describe('proponer', () => {
  test('un contador y un auxiliar proponen sin tener la sección proyectos', async () => {
    for (const quien of ['contador', 'auxiliar']) {
      const p = await proponerOk(quien, { descripcion: 'zz_test_ detalle' });
      assert.strictEqual(p.estado, 'propuesto');
      assert.strictEqual(p.propuesto_por, cuentas[quien].id);
      assert.strictEqual(p.responsable_id, cuentas[quien].id);
      assert.strictEqual(p.creado_por, cuentas[quien].id);
      assert.strictEqual(p.descripcion, 'zz_test_ detalle');
      assert.strictEqual(p.cliente_id, null);
      assert.strictEqual(p.fecha_fin, null);
    }
  });

  test('la fecha de inicio es hoy por omisión y se puede indicar; el cliente es opcional pero debe estar activo', async () => {
    const hoy = formatearFechaISO(nowLocal());
    const sinFecha = await proponerOk('contador', { cliente_id: cliente.id });
    assert.strictEqual(sinFecha.fecha_inicio, hoy);
    assert.strictEqual(sinFecha.cliente_id, cliente.id);
    const conFecha = await proponerOk('contador', { fecha_inicio: '2027-01-15' });
    assert.strictEqual(conFecha.fecha_inicio, '2027-01-15');
    for (const cliente_id of [clienteInactivo.id, ID_INEXISTENTE]) {
      const r = await proponer('contador', { cliente_id });
      assert.strictEqual(r.statusCode, 400);
      assert.match(r.body.mensaje, /sobre el campo cliente_id: /);
    }
  });

  test('valida nombre, fecha y campos que solo fija gerencia', async () => {
    const casos = [
      [{ nombre: '   ' }, 'nombre'],
      [{ nombre: 'x'.repeat(151) }, 'nombre'],
      [{ fecha_inicio: '2026-02-31' }, 'fecha_inicio'],
      [{ descripcion: 'x'.repeat(2001) }, 'descripcion'],
      [{ estado: 'activo' }, 'estado'],
      [{ responsable_id: cuentas.auxiliar.id }, 'responsable_id'],
      [{ propuesto_por: cuentas.auxiliar.id }, 'propuesto_por'],
      [{ fecha_fin: '2027-01-01' }, 'fecha_fin'],
    ];
    for (const [cambio, campo] of casos) {
      const r = await pedir('contador', 'POST', '/proyectos/propuestas', { nombre: nombreNuevo(), ...cambio });
      assert.strictEqual(r.statusCode, 400, JSON.stringify(cambio));
      assert.match(r.body.mensaje, new RegExp(`sobre el campo ${campo}: `), JSON.stringify(cambio));
    }
    const sinNombre = await pedir('contador', 'POST', '/proyectos/propuestas', {});
    assert.strictEqual(sinNombre.statusCode, 400);
    assert.match(sinNombre.body.mensaje, /sobre el campo nombre: /);
  });

  test('el nombre es único sin importar mayúsculas (409), también frente a proyectos de gerencia', async () => {
    const p = await proponerOk('contador', { nombre: 'zz_test_ Repetida' });
    const r = await proponer('auxiliar', { nombre: 'ZZ_TEST_ REPETIDA' });
    assert.strictEqual(r.statusCode, 409, JSON.stringify(r.body));
    assert.match(r.body.mensaje, /ya existe/i);
    assert.ok(p.id);
    const creado = await pedir('administrador', 'POST', '/proyectos', {
      nombre: 'zz_test_ De gerencia',
      responsable_id: cuentas.contador.id,
      fecha_inicio: '2026-12-01',
    });
    assert.strictEqual(creado.statusCode, 201);
    assert.strictEqual((await proponer('contador', { nombre: 'zz_test_ de gerencia' })).statusCode, 409);
  });

  test('solo contador y auxiliar pueden proponer', async () => {
    for (const quien of ['administrador', 'administrativo', 'administrativoConEdicion', 'recepcionista', 'sistema']) {
      const r = await proponer(quien);
      assert.strictEqual(r.statusCode, 403, quien);
    }
  });

  test('máximo 10 propuestas en revisión por persona: la 11 da 400 en tres partes y en tú', async () => {
    await vaciarProyectos();
    for (let i = 0; i < 10; i += 1) await proponerOk('otroContador');
    const r = await proponer('otroContador');
    assert.strictEqual(r.statusCode, 400, JSON.stringify(r.body));
    assert.match(r.body.mensaje, /^.+ sobre .+: .+/);
    assert.match(r.body.mensaje, /tienes/i);
    // Otra persona no se ve afectada y, al resolverse una, la persona vuelve a poder proponer.
    assert.strictEqual((await proponer('auxiliar')).statusCode, 201);
    const [primera] = await query(
      'SELECT id FROM proyectos WHERE propuesto_por = ? ORDER BY id ASC LIMIT 1',
      [cuentas.otroContador.id],
    );
    assert.strictEqual((await pedir('administrador', 'POST', `/proyectos/${primera.id}/rechazar`, {})).statusCode, 200);
    assert.strictEqual((await proponer('otroContador')).statusCode, 201);
    await vaciarProyectos();
  });
});

describe('propuestas simultáneas', () => {
  test('dos personas distintas proponiendo a la vez: las dos dan 201 (sin interbloqueo)', async () => {
    for (let vuelta = 0; vuelta < 6; vuelta += 1) {
      await vaciarProyectos();
      const rs = await Promise.all([proponer('otroContador'), proponer('auxiliar')]);
      assert.deepStrictEqual(rs.map((r) => r.statusCode), [201, 201], JSON.stringify(rs.map((r) => r.body)));
    }
    await vaciarProyectos();
  });

  test('dos de la misma persona por debajo del tope: las dos dan 201', async () => {
    for (let vuelta = 0; vuelta < 6; vuelta += 1) {
      await vaciarProyectos();
      const rs = await Promise.all([proponer('otroContador'), proponer('otroContador')]);
      assert.deepStrictEqual(rs.map((r) => r.statusCode), [201, 201], JSON.stringify(rs.map((r) => r.body)));
    }
    await vaciarProyectos();
  });

  test('15 a la vez de la misma persona: exactamente 10 dan 201, el resto 400 y nunca hay 5xx', async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      await vaciarProyectos();
      const rs = await Promise.all(Array.from({ length: 15 }, () => proponer('otroContador')));
      const codigos = rs.map((r) => r.statusCode);
      assert.strictEqual(codigos.filter((c) => c === 201).length, 10, codigos.join(','));
      assert.strictEqual(codigos.filter((c) => c === 400).length, 5, codigos.join(','));
      const [{ total }] = await query(
        "SELECT COUNT(*) AS total FROM proyectos WHERE propuesto_por = ? AND estado = 'propuesto'",
        [cuentas.otroContador.id],
      );
      assert.strictEqual(Number(total), 10);
    }
    await vaciarProyectos();
  });
});

describe('mis propuestas', () => {
  test('cada quien ve solo las suyas, con su estado y el motivo de un rechazo', async () => {
    await vaciarProyectos();
    const enRevision = await proponerOk('contador');
    const aprobada = await proponerOk('contador');
    const rechazada = await proponerOk('contador');
    const ajena = await proponerOk('auxiliar');
    await pedir('administrador', 'POST', `/proyectos/${aprobada.id}/aprobar`, {});
    await pedir('administrador', 'POST', `/proyectos/${rechazada.id}/rechazar`, { motivo: 'zz_test_ Ya existe uno parecido' });

    const r = await pedir('contador', 'GET', '/proyectos/mis-propuestas');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const porId = new Map(r.body.propuestas.map((x) => [x.id, x]));
    assert.deepStrictEqual([...porId.keys()].sort(), [enRevision.id, aprobada.id, rechazada.id].sort());
    assert.strictEqual(porId.get(enRevision.id).estado, 'propuesto');
    assert.strictEqual(porId.get(aprobada.id).estado, 'activo');
    assert.strictEqual(porId.get(rechazada.id).estado, 'rechazado');
    assert.strictEqual(porId.get(rechazada.id).motivo_rechazo, 'zz_test_ Ya existe uno parecido');
    assert.strictEqual(porId.get(enRevision.id).motivo_rechazo, null);
    assert.ok(!porId.has(ajena.id), 'no ve la propuesta de otro');
    assert.ok(
      r.body.propuestas.every((x) => !('propuesto_por' in x) && !('responsable_id' in x)),
      'solo los datos propios de la propuesta',
    );

    const deAuxiliar = await pedir('auxiliar', 'GET', '/proyectos/mis-propuestas');
    assert.deepStrictEqual(deAuxiliar.body.propuestas.map((x) => x.id), [ajena.id]);
    await vaciarProyectos();
  });

  test('un proyecto creado por gerencia no sale en «mis propuestas» aunque yo sea su responsable', async () => {
    await vaciarProyectos();
    const creado = await pedir('administrador', 'POST', '/proyectos', {
      nombre: 'zz_test_ Mío pero de gerencia',
      responsable_id: cuentas.contador.id,
      fecha_inicio: '2026-12-01',
    });
    assert.strictEqual(creado.statusCode, 201);
    const r = await pedir('contador', 'GET', '/proyectos/mis-propuestas');
    assert.deepStrictEqual(r.body.propuestas, []);
  });

  test('solo contador y auxiliar la consultan', async () => {
    for (const quien of ['administrador', 'administrativoConEdicion', 'recepcionista', 'sistema']) {
      assert.strictEqual((await pedir(quien, 'GET', '/proyectos/mis-propuestas')).statusCode, 403, quien);
    }
  });
});

describe('aprobar y rechazar', () => {
  test('requiere nivel edicion en la sección proyectos', async () => {
    const p = await proponerOk('contador');
    for (const quien of ['contador', 'auxiliar', 'contadorConLectura', 'administrativo', 'recepcionista', 'sistema']) {
      for (const accion of ['aprobar', 'rechazar']) {
        const r = await pedir(quien, 'POST', `/proyectos/${p.id}/${accion}`, {});
        assert.strictEqual(r.statusCode, 403, `${quien} ${accion}`);
      }
    }
    const [{ estado }] = await query('SELECT estado FROM proyectos WHERE id = ?', [p.id]);
    assert.strictEqual(estado, 'propuesto');
    for (const quien of ['administrativoConEdicion', 'contadorConEdicion']) {
      const otra = await proponerOk('auxiliar');
      assert.strictEqual((await pedir(quien, 'POST', `/proyectos/${otra.id}/aprobar`, {})).statusCode, 200, quien);
    }
  });

  test('aprobar pasa a activo y deja quién y cuándo resolvió', async () => {
    const p = await proponerOk('contador');
    const r = await pedir('administrador', 'POST', `/proyectos/${p.id}/aprobar`, {});
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.proyecto.estado, 'activo');
    assert.strictEqual(r.body.proyecto.resuelto_por, cuentas.administrador.id);
    assert.ok(r.body.proyecto.resuelto_en, 'fecha de resolución');
    assert.strictEqual(r.body.proyecto.propuesto_por, cuentas.contador.id);
    assert.strictEqual(r.body.proyecto.motivo_rechazo, null);
  });

  test('rechazar pasa a rechazado, con motivo opcional de hasta 500 caracteres', async () => {
    const conMotivo = await proponerOk('contador');
    const r = await pedir('administrador', 'POST', `/proyectos/${conMotivo.id}/rechazar`, { motivo: '  zz_test_ No aplica  ' });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.proyecto.estado, 'rechazado');
    assert.strictEqual(r.body.proyecto.motivo_rechazo, 'zz_test_ No aplica');
    assert.strictEqual(r.body.proyecto.resuelto_por, cuentas.administrador.id);

    const sinMotivo = await proponerOk('contador');
    const s = await pedir('administrador', 'POST', `/proyectos/${sinMotivo.id}/rechazar`, {});
    assert.strictEqual(s.statusCode, 200);
    assert.strictEqual(s.body.proyecto.motivo_rechazo, null);

    const largo = await proponerOk('contador');
    for (const motivo of ['x'.repeat(501), 42, ['a']]) {
      const m = await pedir('administrador', 'POST', `/proyectos/${largo.id}/rechazar`, { motivo });
      assert.strictEqual(m.statusCode, 400, JSON.stringify(motivo));
      assert.match(m.body.mensaje, /sobre el campo motivo: /);
    }
    const justo = await pedir('administrador', 'POST', `/proyectos/${largo.id}/rechazar`, { motivo: 'x'.repeat(500) });
    assert.strictEqual(justo.statusCode, 200);
  });

  test('resolver dos veces da 409 en tres partes y no cambia nada', async () => {
    const p = await proponerOk('contador');
    assert.strictEqual((await pedir('administrador', 'POST', `/proyectos/${p.id}/aprobar`, {})).statusCode, 200);
    for (const accion of ['aprobar', 'rechazar']) {
      const r = await pedir('administrador', 'POST', `/proyectos/${p.id}/${accion}`, { motivo: 'zz_test_ tarde' });
      assert.strictEqual(r.statusCode, 409, accion);
      assert.match(r.body.mensaje, /^.+ sobre .+: .+/);
    }
    const [fila] = await query('SELECT estado, motivo_rechazo FROM proyectos WHERE id = ?', [p.id]);
    assert.strictEqual(fila.estado, 'activo');
    assert.strictEqual(fila.motivo_rechazo, null);
  });

  test('un proyecto que nunca fue propuesta (creado por gerencia) tampoco se aprueba ni se rechaza: 409', async () => {
    const creado = await pedir('administrador', 'POST', '/proyectos', {
      nombre: nombreNuevo(),
      responsable_id: cuentas.contador.id,
      fecha_inicio: '2026-12-01',
    });
    for (const accion of ['aprobar', 'rechazar']) {
      const r = await pedir('administrador', 'POST', `/proyectos/${creado.body.proyecto.id}/${accion}`, {});
      assert.strictEqual(r.statusCode, 409, accion);
    }
  });

  test('dos gerentes a la vez: uno gana (200) y el otro recibe 409', async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const p = await proponerOk('contador');
      const [a, b] = await Promise.all([
        pedir('administrador', 'POST', `/proyectos/${p.id}/aprobar`, {}),
        pedir('administrativoConEdicion', 'POST', `/proyectos/${p.id}/rechazar`, { motivo: 'zz_test_ carrera' }),
      ]);
      assert.deepStrictEqual([a.statusCode, b.statusCode].sort(), [200, 409], `vuelta ${vuelta}`);
      const [fila] = await query('SELECT estado, resuelto_por, motivo_rechazo FROM proyectos WHERE id = ?', [p.id]);
      if (a.statusCode === 200) {
        assert.strictEqual(fila.estado, 'activo');
        assert.strictEqual(fila.motivo_rechazo, null);
        assert.strictEqual(fila.resuelto_por, cuentas.administrador.id);
      } else {
        assert.strictEqual(fila.estado, 'rechazado');
        assert.strictEqual(fila.motivo_rechazo, 'zz_test_ carrera');
        assert.strictEqual(fila.resuelto_por, cuentas.administrativoConEdicion.id);
      }
    }
  });

  test('id inexistente da 404 e id no válido 400', async () => {
    for (const accion of ['aprobar', 'rechazar']) {
      assert.strictEqual((await pedir('administrador', 'POST', `/proyectos/${ID_INEXISTENTE}/${accion}`, {})).statusCode, 404);
      assert.strictEqual((await pedir('administrador', 'POST', `/proyectos/abc/${accion}`, {})).statusCode, 400);
    }
  });

  test('una propuesta se puede editar antes de aprobarla, pero su estado no se cambia con PATCH', async () => {
    const p = await proponerOk('contador');
    const editada = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, {
      responsable_id: cuentas.auxiliar.id,
      fecha_fin: '2027-02-01',
    });
    assert.strictEqual(editada.statusCode, 200, JSON.stringify(editada.body));
    assert.strictEqual(editada.body.proyecto.estado, 'propuesto');
    assert.strictEqual(editada.body.proyecto.responsable_id, cuentas.auxiliar.id);
    const salto = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { estado: 'activo' });
    assert.strictEqual(salto.statusCode, 400, 'aprobar es con «Aprobar», no con PATCH');
    assert.match(salto.body.mensaje, /sobre el campo estado: /);
    const [{ estado }] = await query('SELECT estado FROM proyectos WHERE id = ?', [p.id]);
    assert.strictEqual(estado, 'propuesto');
  });
});

describe('estados que solo fijan proponer y rechazar', () => {
  test('ni POST ni PATCH de /proyectos aceptan propuesto o rechazado', async () => {
    for (const estado of ['propuesto', 'rechazado']) {
      const alta = await pedir('administrador', 'POST', '/proyectos', {
        nombre: nombreNuevo(),
        responsable_id: cuentas.contador.id,
        fecha_inicio: '2026-12-01',
        estado,
      });
      assert.strictEqual(alta.statusCode, 400, estado);
      assert.match(alta.body.mensaje, /sobre el campo estado: /);
      const normal = await pedir('administrador', 'POST', '/proyectos', {
        nombre: nombreNuevo(),
        responsable_id: cuentas.contador.id,
        fecha_inicio: '2026-12-01',
      });
      const edicion = await pedir('administrador', 'PATCH', `/proyectos/${normal.body.proyecto.id}`, { estado });
      assert.strictEqual(edicion.statusCode, 400, estado);
      assert.match(edicion.body.mensaje, /sobre el campo estado: /);
    }
  });

  test('un proyecto rechazado no se reabre con PATCH', async () => {
    const p = await proponerOk('contador');
    await pedir('administrador', 'POST', `/proyectos/${p.id}/rechazar`, {});
    for (const estado of ['activo', 'en_pausa', 'terminado']) {
      const r = await pedir('administrador', 'PATCH', `/proyectos/${p.id}`, { estado });
      assert.strictEqual(r.statusCode, 400, estado);
    }
  });

  test('la lista de gerencia filtra por «propuesto» y «rechazado» y trae quién propuso', async () => {
    await vaciarProyectos();
    const revision = await proponerOk('contador');
    const rechazado = await proponerOk('auxiliar');
    await pedir('administrador', 'POST', `/proyectos/${rechazado.id}/rechazar`, { motivo: 'zz_test_ no' });
    const enRevision = await pedir('administrador', 'GET', '/proyectos?estado=propuesto');
    assert.deepStrictEqual(enRevision.body.proyectos.map((x) => x.id), [revision.id]);
    assert.strictEqual(enRevision.body.proyectos[0].propuesto_por_nombre, cuentas.contador.nombre);
    const rechazados = await pedir('administrador', 'GET', '/proyectos?estado=rechazado');
    assert.deepStrictEqual(rechazados.body.proyectos.map((x) => x.id), [rechazado.id]);
    assert.strictEqual(rechazados.body.proyectos[0].motivo_rechazo, 'zz_test_ no');
    const todos = await pedir('administrador', 'GET', '/proyectos');
    assert.strictEqual(todos.body.proyectos.filter((x) => x.nombre.startsWith('zz_test_'))[0].id, revision.id, 'las propuestas van primero');
    await vaciarProyectos();
  });

  test('los contadores no ven la lista completa por esta vía: /proyectos sigue pidiendo la sección', async () => {
    assert.strictEqual((await pedir('contador', 'GET', '/proyectos')).statusCode, 403);
    assert.strictEqual((await pedir('contador', 'GET', '/proyectos?estado=propuesto')).statusCode, 403);
  });
});

describe('cronómetro y tiempo a mano', () => {
  test('un proyecto propuesto o rechazado no acepta ni cronómetro ni tiempo a mano (400)', async () => {
    const propuesto = await proponerOk('contador');
    const rechazado = await proponerOk('contador');
    await pedir('administrador', 'POST', `/proyectos/${rechazado.id}/rechazar`, {});
    const mes = formatearFechaISO(nowLocal()).slice(0, 7);
    for (const p of [propuesto, rechazado]) {
      const iniciar = await pedir('contador', 'POST', '/tiempo/iniciar', { proyecto_id: p.id, mes });
      assert.strictEqual(iniciar.statusCode, 400, `iniciar ${p.estado}`);
      const manual = await pedir('contador', 'POST', '/tiempo/manual', { proyecto_id: p.id, mes, minutos: 15 });
      assert.strictEqual(manual.statusCode, 400, `manual ${p.estado}`);
    }
    const lista = await pedir('contador', 'GET', `/tiempo/proyectos?mes=${mes}`);
    const ids = lista.body.proyectos.map((x) => x.id);
    assert.ok(!ids.includes(propuesto.id) && !ids.includes(rechazado.id), 'no salen para iniciar el cronómetro');
  });

  test('al aprobarse, el proyecto sí acepta tiempo', async () => {
    const p = await proponerOk('contador');
    await pedir('administrador', 'POST', `/proyectos/${p.id}/aprobar`, {});
    const mes = formatearFechaISO(nowLocal()).slice(0, 7);
    const manual = await pedir('contador', 'POST', '/tiempo/manual', { proyecto_id: p.id, mes, minutos: 15 });
    assert.strictEqual(manual.statusCode, 201, JSON.stringify(manual.body));
  });
});

describe('avisos', () => {
  test('al proponer avisan a quien tiene edicion en proyectos, no al resto ni a quien propone', async () => {
    const antes = {};
    const quienes = ['administrador', 'administrativoConEdicion', 'contadorConEdicion', 'contadorConLectura', 'administrativo', 'contador', 'auxiliar'];
    for (const q of quienes) antes[q] = (await avisosDe(q)).length;
    const p = await proponerOk('contador', { nombre: 'zz_test_ Aviso nuevo' });
    const nuevos = async (q) => (await avisosDe(q)).slice(antes[q]);
    for (const q of ['administrador', 'administrativoConEdicion', 'contadorConEdicion']) {
      const avisos = await nuevos(q);
      assert.strictEqual(avisos.length, 1, q);
      assert.strictEqual(avisos[0].mensaje, `${cuentas.contador.nombre} propuso el proyecto «zz_test_ Aviso nuevo».`);
    }
    for (const q of ['contadorConLectura', 'administrativo', 'contador', 'auxiliar']) {
      assert.strictEqual((await nuevos(q)).length, 0, q);
    }
    assert.ok(p.id);
  });

  test('quien propone y tiene edicion no se avisa a sí mismo', async () => {
    const antes = (await avisosDe('contadorConEdicion')).length;
    await proponerOk('contadorConEdicion');
    assert.strictEqual((await avisosDe('contadorConEdicion')).length, antes);
  });

  test('al aprobar y al rechazar se avisa a quien propuso (con el motivo si lo hay)', async () => {
    const a = await proponerOk('auxiliar', { nombre: 'zz_test_ Para aprobar' });
    const r = await proponerOk('auxiliar', { nombre: 'zz_test_ Para rechazar' });
    const s = await proponerOk('auxiliar', { nombre: 'zz_test_ Sin motivo' });
    const antes = (await avisosDe('auxiliar')).length;
    await pedir('administrador', 'POST', `/proyectos/${a.id}/aprobar`, {});
    await pedir('administrador', 'POST', `/proyectos/${r.id}/rechazar`, { motivo: 'zz_test_ Ya lo cubre otro' });
    await pedir('administrador', 'POST', `/proyectos/${s.id}/rechazar`, {});
    const avisos = (await avisosDe('auxiliar')).slice(antes).map((x) => x.mensaje);
    assert.strictEqual(avisos.length, 3);
    assert.match(avisos[0], /Gerencia aprobó tu propuesta «zz_test_ Para aprobar»/);
    assert.match(avisos[0], /ya puedes registrar horas/i);
    assert.match(avisos[1], /Gerencia rechazó tu propuesta «zz_test_ Para rechazar»/);
    assert.match(avisos[1], /Motivo: zz_test_ Ya lo cubre otro/);
    assert.match(avisos[2], /Gerencia rechazó tu propuesta «zz_test_ Sin motivo»/);
    assert.ok(!/Motivo/.test(avisos[2]));
  });

  test('un fallo al avisar nunca rompe proponer, aprobar ni rechazar', async () => {
    const fallo = mock.method(NotificacionModel, 'crear', async () => {
      throw new Error('aviso caído');
    });
    try {
      const p = await proponerOk('contador');
      const q = await proponerOk('contador');
      assert.strictEqual((await pedir('administrador', 'POST', `/proyectos/${p.id}/aprobar`, {})).statusCode, 200);
      assert.strictEqual((await pedir('administrador', 'POST', `/proyectos/${q.id}/rechazar`, {})).statusCode, 200);
      assert.ok(fallo.mock.callCount() >= 3, 'sí intentó avisar');
    } finally {
      fallo.mock.restore();
    }
  });
});

describe('largo del aviso', () => {
  test('rechazar con nombre de 150 y motivo de 500 deja un aviso de 500 caracteres o menos', async () => {
    await vaciarProyectos();
    const nombre = `zz_test_${'N'.repeat(142)}`;
    assert.strictEqual(nombre.length, 150);
    const propuesta = await proponerOk('otroContador', { nombre });
    const antes = (await avisosDe('otroContador')).length;
    const r = await pedir('administrador', 'POST', `/proyectos/${propuesta.id}/rechazar`, { motivo: 'M'.repeat(500) });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const avisos = await avisosDe('otroContador');
    assert.strictEqual(avisos.length, antes + 1, 'el aviso de rechazo debe existir');
    const mensaje = avisos[avisos.length - 1].mensaje;
    assert.ok(mensaje.length <= 500, `mide ${mensaje.length}`);
    assert.match(mensaje, /rechaz/i);
    // «Mis propuestas» está en la pestaña «Mis actividades», no en «Mis casos» (159).
    assert.strictEqual(avisos[avisos.length - 1].ruta, '/contador/casos?tab=actividades');
    assert.ok(mensaje.endsWith('…'), 'el motivo largo se recorta con «…», no lo corta la base');
    assert.ok(mensaje.includes(nombre), 'el nombre va completo');
    await vaciarProyectos();
  });
});

describe('bitácora', () => {
  test('proponer, aprobar y rechazar quedan registrados con ids, sin nombre, descripción ni motivo', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((linea) => lineas.push(JSON.parse(linea)));
    let a;
    let r;
    try {
      a = await proponerOk('contador', { nombre: 'zz_test_ Nombre secreto', descripcion: 'zz_test_ descripción secreta' });
      r = await proponerOk('contador');
      await pedir('administrador', 'POST', `/proyectos/${a.id}/aprobar`, {});
      await pedir('administrador', 'POST', `/proyectos/${r.id}/rechazar`, { motivo: 'zz_test_ motivo secreto' });
    } finally {
      restaurar();
    }
    const propias = lineas.filter((l) => /^proyecto_(propuesto|aprobado|rechazado)$/.test(l.evento));
    assert.deepStrictEqual(
      propias.map((l) => l.evento),
      ['proyecto_propuesto', 'proyecto_propuesto', 'proyecto_aprobado', 'proyecto_rechazado'],
    );
    assert.strictEqual(propias[0].proyectoId, a.id);
    assert.strictEqual(propias[2].proyectoId, a.id);
    assert.strictEqual(propias[3].proyectoId, r.id);
    const texto = JSON.stringify(propias);
    assert.ok(!texto.includes('secret') && !texto.includes('Nombre'), 'nada de texto libre en la bitácora');
  });
});
