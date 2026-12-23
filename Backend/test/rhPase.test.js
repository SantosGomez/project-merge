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
const { seedDatabase } = require('../src/utils/seed');
const { formatearFechaISO } = require('../src/utils/dateUtils');

/**
 * Rebanada 161: el pase de un permiso aprobado, con sus firmas, guardado en el sistema.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo crea y borra datos `zz_test_`.
 */

const CABECERA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const firma = (marca) => `data:image/png;base64,${Buffer.concat([CABECERA_PNG, Buffer.alloc(20, marca)]).toString('base64')}`;

let servidor;
const cuentas = {};
const tokens = {};

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);
const pase = (quien, id) => pedir(quien, 'GET', `/rh/solicitudes/${id}/pase`);

function enDias(dias) {
  const hoy = new Date();
  return formatearFechaISO(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + dias));
}

let diaLibre = 200;
const permiso = () => {
  const dia = enDias((diaLibre += 1));
  return { fecha_inicio: dia, fecha_fin: dia, tipo_motivo: 'salud', motivo: 'zz_test_ pase', firma: firma(1) };
};

async function nuevaCuenta(clave, rolGeneral, rolRh, excepciones = {}) {
  cuentas[clave] = await crearUsuarioDePrueba(rolGeneral);
  if (rolRh) {
    await query(
      "INSERT INTO usuario_modulos (usuario_id, modulo, rol) VALUES (?, 'rh', ?) ON DUPLICATE KEY UPDATE rol = VALUES(rol)",
      [cuentas[clave].id, rolRh],
    );
  }
  for (const [seccion, nivel] of Object.entries(excepciones)) {
    await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'rh', ?, ?)", [
      cuentas[clave].id,
      seccion,
      nivel,
    ]);
  }
  tokens[clave] = await iniciarSesion(servidor.puerto, cuentas[clave].correo, cuentas[clave].password);
}

const fijarEncargado = (persona, encargado) =>
  query('UPDATE usuarios SET encargado_id = ? WHERE id = ?', [encargado ? cuentas[encargado].id : null, cuentas[persona].id]);

async function crear(quien, cuerpo = permiso()) {
  const r = await pedir(quien, 'POST', '/rh/solicitudes', cuerpo);
  assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
  return r.body.solicitud.id;
}

async function ok(quien, id, ruta, marca) {
  const r = await pedir(quien, 'PATCH', `/rh/solicitudes/${id}/${ruta}`, {
    decision: 'aprobar',
    ...(marca ? { firma: firma(marca) } : {}),
  });
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
}

/** Permiso de Ana aprobado por su encargado y por RH. */
async function aprobado(cuerpo) {
  const id = await crear('ana', cuerpo);
  await ok('jefe', id, 'visto-bueno', 2);
  await ok('rh', id, 'resolver', 3);
  return id;
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  await nuevaCuenta('rh', 'administrativo', 'rh');
  await nuevaCuenta('jefeRh', 'administrativo', 'rh');
  await nuevaCuenta('jefe', 'contador', 'empleado');
  await nuevaCuenta('ana', 'auxiliar', 'empleado');
  await nuevaCuenta('beto', 'auxiliar', 'empleado');
  await nuevaCuenta('consulta', 'contador', 'rh', { aprobaciones: 'lectura', mis_solicitudes: 'sin_acceso' });
  await nuevaCuenta('cerrada', 'contador', 'empleado', { mis_solicitudes: 'sin_acceso' });
  await fijarEncargado('ana', 'jefe');
});

after(async () => {
  for (const c of Object.values(cuentas)) {
    await query('DELETE FROM rh_solicitudes WHERE usuario_id = ?', [c.id]);
  }
  await limpiarDatosDePrueba();
  await servidor.cerrar();
  await cerrarBaseDeDatos();
});

describe('el pase de un permiso aprobado', () => {
  test('trae los datos, el nombre, el área y las tres firmas, sin caché', async () => {
    await query("UPDATE usuarios SET area = 'zz_test_ Contabilidad' WHERE id = ?", [cuentas.ana.id]);
    const cuerpo = permiso();
    const id = await aprobado(cuerpo);
    const r = await pase('ana', id);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.headers['cache-control'], 'no-store');
    const p = r.body.pase;
    assert.deepStrictEqual(
      [p.id, p.fecha_inicio, p.motivo, p.tipo_motivo, p.estado, p.nombre, p.area, p.nombre_encargado, p.nombre_resuelto_por],
      [id, cuerpo.fecha_inicio, 'zz_test_ pase', 'salud', 'aprobada', cuentas.ana.nombre, 'zz_test_ Contabilidad', cuentas.jefe.nombre, cuentas.rh.nombre],
    );
    assert.deepStrictEqual(
      p.firmas.map((f) => [f.paso, f.nombre, f.imagen]),
      [
        ['empleado', cuentas.ana.nombre, firma(1)],
        ['encargado', cuentas.jefe.nombre, firma(2)],
        ['rh', cuentas.rh.nombre, firma(3)],
      ],
    );
    for (const f of p.firmas) assert.match(f.firmado_en, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  test('lo ven quien lo pidió, su encargado y quien consulta Aprobaciones; a los demás, 404 como uno inexistente', async () => {
    const id = await aprobado();
    for (const quien of ['ana', 'jefe', 'rh', 'jefeRh', 'consulta']) {
      assert.strictEqual((await pase(quien, id)).statusCode, 200, quien);
    }
    const ajena = await pase('beto', id);
    const inexistente = await pase('beto', 999999999);
    assert.strictEqual(ajena.statusCode, 404);
    assert.strictEqual(inexistente.statusCode, 404);
    assert.deepStrictEqual(ajena.body, inexistente.body);
    assert.strictEqual((await pase('beto', 'abc')).statusCode, 404);
    assert.strictEqual((await pase('cerrada', id)).statusCode, 403);
  });

  test('sin encargado salen la firma del empleado y la de RH', async () => {
    const id = await crear('beto');
    await ok('rh', id, 'resolver', 3);
    const r = await pase('beto', id);
    assert.deepStrictEqual(r.body.pase.firmas.map((f) => f.paso), ['empleado', 'rh']);
  });

  test('el encargado que también es RH sale en los dos espacios, y el nombre y el área quedan guardados', async () => {
    await fijarEncargado('beto', 'jefeRh');
    await query("UPDATE usuarios SET area = 'zz_test_ Nóminas' WHERE id = ?", [cuentas.beto.id]);
    try {
      for (const [ruta, marca] of [['visto-bueno', 2], ['resolver', 3]]) {
        const id = await crear('beto');
        await ok('jefeRh', id, ruta, marca);
        const [guardado] = await query('SELECT pase_nombre, pase_area FROM rh_solicitudes WHERE id = ?', [id]);
        assert.deepStrictEqual([guardado.pase_nombre, guardado.pase_area], [cuentas.beto.nombre, 'zz_test_ Nóminas']);
        const r = await pase('beto', id);
        assert.deepStrictEqual(
          r.body.pase.firmas.slice(1).map((f) => [f.paso, f.nombre, f.imagen]),
          [
            ['encargado', cuentas.jefeRh.nombre, firma(marca)],
            ['rh', cuentas.jefeRh.nombre, firma(marca)],
          ],
        );
      }
    } finally {
      await fijarEncargado('beto', null);
    }
  });

  test('cambiar el nombre o el área después de aprobar no altera el pase; uno de antes usa los actuales', async () => {
    await query('UPDATE usuarios SET area = NULL WHERE id = ?', [cuentas.ana.id]);
    const sinArea = await aprobado();
    await query("UPDATE usuarios SET area = 'zz_test_ Fiscal' WHERE id = ?", [cuentas.ana.id]);
    const conArea = await aprobado();
    await query("UPDATE usuarios SET nombre = 'zz_test_ otro nombre', area = 'zz_test_ otra' WHERE id = ?", [cuentas.ana.id]);
    try {
      const leer = async (id) => {
        const { nombre, area } = (await pase('ana', id)).body.pase;
        return [nombre, area];
      };
      assert.deepStrictEqual(await leer(conArea), [cuentas.ana.nombre, 'zz_test_ Fiscal']);
      assert.deepStrictEqual(await leer(sinArea), [cuentas.ana.nombre, null]);
      await query('UPDATE rh_solicitudes SET pase_nombre = NULL, pase_area = NULL WHERE id = ?', [conArea]);
      assert.deepStrictEqual(await leer(conArea), ['zz_test_ otro nombre', 'zz_test_ otra']);
    } finally {
      await query('UPDATE usuarios SET nombre = ? WHERE id = ?', [cuentas.ana.nombre, cuentas.ana.id]);
    }
  });
});

describe('solo permisos aprobados', () => {
  test('pendiente, rechazado o cancelado responden 409; quien no puede verlo sigue recibiendo 404', async () => {
    const pendiente = await crear('ana');
    const rechazado = await crear('beto');
    const r = await pedir('rh', 'PATCH', `/rh/solicitudes/${rechazado}/resolver`, { decision: 'rechazar', motivo_rechazo: 'No' });
    assert.strictEqual(r.statusCode, 200);
    const cancelado = await crear('beto');
    assert.strictEqual((await pedir('beto', 'PATCH', `/rh/solicitudes/${cancelado}/cancelar`, {})).statusCode, 200);
    for (const [quien, id] of [['ana', pendiente], ['beto', rechazado], ['beto', cancelado]]) {
      const respuesta = await pase(quien, id);
      assert.strictEqual(respuesta.statusCode, 409, JSON.stringify(respuesta.body));
      assert.strictEqual(respuesta.headers['cache-control'], 'no-store');
    }
    assert.strictEqual((await pase('beto', pendiente)).statusCode, 404);
  });

  test('las vacaciones aprobadas responden 409 y no guardan copia', async () => {
    await query('UPDATE usuarios SET fecha_ingreso = ? WHERE id = ?', [enDias(-800), cuentas.beto.id]);
    let lunes = 7;
    while (new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + lunes).getDay() !== 1) lunes += 1;
    const id = await crear('beto', { tipo: 'vacaciones', fecha_inicio: enDias(lunes + 210), fecha_fin: enDias(lunes + 210) });
    await ok('rh', id, 'resolver');
    assert.strictEqual((await pase('beto', id)).statusCode, 409);
    const [fila] = await query('SELECT pase_nombre FROM rh_solicitudes WHERE id = ?', [id]);
    assert.strictEqual(fila.pase_nombre, null);
  });
});

describe('cuentas y migración', () => {
  const reglaDeLaLlave = async () => {
    const filas = await query(
      `SELECT DELETE_RULE AS regla FROM information_schema.REFERENTIAL_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'rh_solicitudes' AND CONSTRAINT_NAME = 'fk_rh_solicitudes_usuario'`,
    );
    return filas.map((f) => f.regla);
  };

  test('no se puede borrar una cuenta con solicitudes', async () => {
    const efimera = await crearUsuarioDePrueba('auxiliar');
    cuentas.efimera = efimera;
    const dia = enDias(400);
    await query(
      "INSERT INTO rh_solicitudes (usuario_id, fecha_inicio, fecha_fin, motivo) VALUES (?, ?, ?, 'zz_test_ pase')",
      [efimera.id, dia, dia],
    );
    await assert.rejects(query('DELETE FROM usuarios WHERE id = ?', [efimera.id]), { code: 'ER_ROW_IS_REFERENCED_2' });
  });

  test('la migración cambia la llave de CASCADE a RESTRICT, repetible y sin borrar datos', async () => {
    const id = await aprobado();
    // Como quedó en las bases anteriores. MariaDB no cambia una llave en un solo ALTER.
    await query('ALTER TABLE rh_solicitudes DROP FOREIGN KEY fk_rh_solicitudes_usuario');
    await query(
      'ALTER TABLE rh_solicitudes ADD CONSTRAINT fk_rh_solicitudes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE',
    );
    await seedDatabase({ cuentasDemo: false });
    assert.deepStrictEqual(await reglaDeLaLlave(), ['RESTRICT']);
    await seedDatabase({ cuentasDemo: false });
    assert.deepStrictEqual(await reglaDeLaLlave(), ['RESTRICT']);
    assert.strictEqual((await pase('ana', id)).body.pase.firmas.length, 3);
    const columnas = await query(
      `SELECT CONCAT(COLUMN_NAME, ' ', COLUMN_TYPE, ' ', IS_NULLABLE) AS c FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rh_solicitudes' AND COLUMN_NAME LIKE 'pase\\_%' ORDER BY c`,
    );
    assert.deepStrictEqual(columnas.map((f) => f.c), ['pase_area varchar(80) YES', 'pase_nombre varchar(150) YES']);
  });
});
