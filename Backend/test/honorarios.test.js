const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearClienteDePrueba,
  crearCasoDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const bitacora = require('../src/utils/bitacoraSeguridad');
const HonorarioModel = require('../src/models/HonorarioModel');
const { nivelPorOmision, puedeRecibirSeccion } = require('../src/config/permisos');
const {
  migrarHonorarios,
  convertirParticipacionesAPorcentaje,
  copiarFechaCobroAlCobro1,
  migrarCobrosDeFechas,
  asignarCantidadDeCobros,
} = require('../src/utils/seed');

/**
 * Honorarios por mes (rebanada 66b): tabla, sección `honorarios`, API y alcance.
 * Solo el nivel `edicion` entra (rebanada 107): administrador y administrativo por su rol, y un contador por
 * excepción desde «Permisos». Requiere MariaDB. Solo crea y borra datos `zz_test_`.
 */

const ID_INEXISTENTE = 99999999;
const PERIODO = '2026-06';
const OTRO_PERIODO = '2026-07';

let servidor;
const cuentas = {};
const tokens = {};
let cliente;
let otroCliente;
let clienteInactivo;
let casoDelCliente;
let casoDeOtroCliente;

const pedir = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

/** Cuerpo de alta válido; `encargado` es la clave de la cuenta de prueba que será la encargada. */
function fila(sobrescribir = {}) {
  return {
    periodo: PERIODO,
    encargado_id: cuentas.contador.id,
    cliente_id: cliente.id,
    concepto: 'zz_test_ Regularización 2014-2018',
    honorarios_total: '80000.00',
    pct_encargado: '18.75',
    pct_equipo: '0',
    pct_alex: '81.25',
    ...sobrescribir,
  };
}

async function crear(quien, sobrescribir) {
  const r = await pedir(quien, 'POST', '/honorarios', fila(sobrescribir));
  assert.strictEqual(r.statusCode, 201, `alta → ${r.statusCode} ${JSON.stringify(r.body)}`);
  return r.body.honorario;
}

async function fijar(quien, nivel) {
  await query(
    `INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'honorarios', ?)
     ON DUPLICATE KEY UPDATE nivel = VALUES(nivel)`,
    [cuentas[quien].id, nivel],
  );
}

async function restablecer() {
  const ids = Object.values(cuentas).map((c) => c.id);
  await query(
    `DELETE FROM usuario_permisos WHERE modulo = 'seguimiento' AND seccion = 'honorarios'
       AND usuario_id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
}

async function vaciarFilas() {
  await query('DELETE FROM honorarios WHERE cliente_id IN (?, ?)', [cliente.id, otroCliente.id]);
}

before(async () => {
  await prepararBaseDeDatos();
  servidor = await iniciarServidor();
  const roles = {
    administrador: 'administrador',
    administrativo: 'administrativo',
    contador: 'contador',
    contadorConEdicion: 'contador',
    contadorSinFilas: 'contador',
    otroContador: 'contador',
    auxiliar: 'auxiliar',
    recepcionista: 'recepcionista',
    sistema: 'usuarios_de_sistema',
  };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  cliente = await crearClienteDePrueba(cuentas.contador.id);
  otroCliente = await crearClienteDePrueba(cuentas.contador.id);
  clienteInactivo = await crearClienteDePrueba(cuentas.contador.id, { activo: false });
  casoDelCliente = await crearCasoDePrueba(cuentas.contador.id, { cliente: cliente.nombre });
  casoDeOtroCliente = await crearCasoDePrueba(cuentas.contador.id, { cliente: otroCliente.nombre });
  await query('UPDATE casos SET cliente_id = ? WHERE id = ?', [cliente.id, casoDelCliente]);
  await query('UPDATE casos SET cliente_id = ? WHERE id = ?', [otroCliente.id, casoDeOtroCliente]);
  await fijar('contadorConEdicion', 'edicion');
});

after(async () => {
  await restablecer();
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('tabla y catálogo', () => {
  test('la tabla honorarios guarda los montos en DECIMAL(12,2) y los minutos en INT', async () => {
    const columnas = await query(
      `SELECT COLUMN_NAME AS nombre, COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'honorarios'`,
    );
    const porNombre = Object.fromEntries(columnas.map((c) => [c.nombre, c]));
    // Las columnas `participacion_*` en pesos quedan sin uso (rebanada 109), pero siguen ahí.
    for (const monto of ['honorarios_total', 'participacion_encargado', 'participacion_equipo', 'participacion_alex']) {
      assert.strictEqual(porNombre[monto]?.tipo, 'decimal(12,2)', monto);
    }
    for (const pct of ['pct_encargado', 'pct_equipo', 'pct_alex', 'pct_otros']) {
      assert.strictEqual(porNombre[pct]?.tipo, 'decimal(5,2)', pct);
      assert.strictEqual(porNombre[pct]?.nulo, 'NO', pct);
    }
    assert.strictEqual(porNombre.minutos_trabajo?.nulo, 'YES');
    // Las columnas de cobro de la 111 (y la vieja `fecha_cobro`) quedan sin uso desde la 113, pero siguen ahí.
    for (const sinUso of ['fecha_cobro', 'fecha_cobro_1', 'fecha_cobro_2']) {
      assert.ok(porNombre[sinUso], `${sinUso} se conserva sin uso`);
    }
    assert.strictEqual(porNombre.caso_id?.nulo, 'YES');
  });

  test('la sección honorarios: administrador y administrativo editan, el resto (contador incluido) sin acceso', () => {
    const esperado = {
      administrador: 'edicion',
      administrativo: 'edicion',
      contador: 'sin_acceso',
      auxiliar: 'sin_acceso',
      recepcionista: 'sin_acceso',
      usuarios_de_sistema: 'sin_acceso',
    };
    for (const [rol, nivel] of Object.entries(esperado)) {
      assert.strictEqual(nivelPorOmision('seguimiento', rol, 'honorarios'), nivel, rol);
    }
    assert.strictEqual(puedeRecibirSeccion('seguimiento', 'administrativo', 'honorarios'), true);
    assert.strictEqual(puedeRecibirSeccion('seguimiento', 'contador', 'honorarios'), true);
    assert.strictEqual(puedeRecibirSeccion('seguimiento', 'auxiliar', 'honorarios'), false);
    assert.strictEqual(puedeRecibirSeccion('seguimiento', 'recepcionista', 'honorarios'), false);
    assert.strictEqual(puedeRecibirSeccion('seguimiento', 'usuarios_de_sistema', 'honorarios'), false);
  });
});

describe('acceso total: administrador, administrativo y contador con excepción edicion', () => {
  for (const quien of ['administrador', 'administrativo', 'contadorConEdicion']) {
    test(`${quien} crea, ve todas las filas, edita y borra`, async () => {
      await vaciarFilas();
      const propia = await crear(quien, { encargado_id: cuentas.contador.id });
      const deOtro = await crear(quien, { encargado_id: cuentas.otroContador.id, cliente_id: otroCliente.id });

      const lista = await pedir(quien, 'GET', `/honorarios?periodo=${PERIODO}`);
      assert.strictEqual(lista.statusCode, 200);
      assert.deepStrictEqual(lista.body.honorarios.map((h) => h.id).sort(), [propia.id, deOtro.id].sort());

      const editada = await pedir(quien, 'PATCH', `/honorarios/${deOtro.id}`, {
        concepto: 'zz_test_ concepto nuevo',
        honorarios_total: '90000.00',
        pct_alex: '70.00',
        pct_equipo: '5.00',
        minutos_trabajo: 450,
      });
      assert.strictEqual(editada.statusCode, 200, JSON.stringify(editada.body));
      assert.strictEqual(editada.body.honorario.concepto, 'zz_test_ concepto nuevo');
      assert.strictEqual(editada.body.honorario.honorarios_total, '90000.00');
      assert.strictEqual(editada.body.honorario.participacion_equipo, '4500.00');
      assert.deepStrictEqual(editada.body.honorario.cobros, []);
      assert.strictEqual(editada.body.honorario.cobrado, '0.00');
      for (const retirado of ['fecha_cobro', 'fecha_cobro_1', 'fecha_cobro_2']) {
        assert.strictEqual(retirado in editada.body.honorario, false, retirado);
      }
      assert.strictEqual(editada.body.honorario.minutos_trabajo, 450);

      const borrada = await pedir(quien, 'DELETE', `/honorarios/${propia.id}`);
      assert.strictEqual(borrada.statusCode, 200);
      const [{ total }] = await query('SELECT COUNT(*) AS total FROM honorarios WHERE id = ?', [propia.id]);
      assert.strictEqual(Number(total), 0);
    });
  }
});

describe('contador sin excepción (rebanada 107): ni siquiera siendo encargado de una fila', () => {
  let propia;

  before(async () => {
    await vaciarFilas();
    propia = await crear('administrador', { encargado_id: cuentas.contador.id });
  });

  test('recibe 403 en el listado del mes, el del año y las listas del formulario', async () => {
    for (const ruta of [
      `/honorarios?periodo=${PERIODO}`,
      `/honorarios?anio=2026`,
      '/honorarios/opciones/encargados',
      '/honorarios/opciones/clientes',
    ]) {
      const r = await pedir('contador', 'GET', ruta);
      assert.strictEqual(r.statusCode, 403, ruta);
      assert.match(r.body.mensaje, /Honorarios/);
    }
  });

  test('recibe 403 al editar los minutos de su fila, al crear y al borrar, y no cambia nada', async () => {
    const edicion = await pedir('contador', 'PATCH', `/honorarios/${propia.id}`, { minutos_trabajo: 90 });
    const alta = await pedir('contador', 'POST', '/honorarios', fila());
    const baja = await pedir('contador', 'DELETE', `/honorarios/${propia.id}`);
    for (const r of [edicion, alta, baja]) assert.strictEqual(r.statusCode, 403);
    const [dato] = await query('SELECT minutos_trabajo FROM honorarios WHERE id = ?', [propia.id]);
    assert.strictEqual(dato.minutos_trabajo, null);
  });

  test('una excepción lectura guardada no le da acceso', async () => {
    await fijar('contador', 'lectura');
    try {
      const lista = await pedir('contador', 'GET', `/honorarios?periodo=${PERIODO}`);
      const edicion = await pedir('contador', 'PATCH', `/honorarios/${propia.id}`, { minutos_trabajo: 90 });
      assert.strictEqual(lista.statusCode, 403);
      assert.strictEqual(edicion.statusCode, 403);
    } finally {
      await query(
        "DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'seguimiento' AND seccion = 'honorarios'",
        [cuentas.contador.id],
      );
    }
  });
});

describe('cuentas sin acceso', () => {
  for (const quien of ['auxiliar', 'recepcionista', 'sistema']) {
    test(`${quien} recibe 403 en todas las rutas`, async () => {
      const respuestas = [
        await pedir(quien, 'GET', `/honorarios?periodo=${PERIODO}`),
        await pedir(quien, 'POST', '/honorarios', fila()),
        await pedir(quien, 'PATCH', `/honorarios/${ID_INEXISTENTE}`, { minutos_trabajo: 1 }),
        await pedir(quien, 'DELETE', `/honorarios/${ID_INEXISTENTE}`),
      ];
      for (const r of respuestas) {
        assert.strictEqual(r.statusCode, 403);
        assert.match(r.body.mensaje, /Honorarios/);
      }
    });
  }
});

describe('excepciones desde «Permisos»', () => {
  async function quitarExcepcion(quien) {
    await query(
      "DELETE FROM usuario_permisos WHERE usuario_id = ? AND modulo = 'seguimiento' AND seccion = 'honorarios'",
      [cuentas[quien].id],
    );
  }

  for (const quien of ['administrador', 'administrativo']) {
    test(`sin_acceso deja fuera a un ${quien} aunque su rol dé edición`, async () => {
      await fijar(quien, 'sin_acceso');
      try {
        const lista = await pedir(quien, 'GET', `/honorarios?periodo=${PERIODO}`);
        const alta = await pedir(quien, 'POST', '/honorarios', fila());
        assert.strictEqual(lista.statusCode, 403);
        assert.strictEqual(alta.statusCode, 403);
      } finally {
        await quitarExcepcion(quien);
      }
      const deNuevo = await pedir(quien, 'GET', `/honorarios?periodo=${PERIODO}`);
      assert.strictEqual(deNuevo.statusCode, 200);
    });
  }

  test('una excepción edicion guardada para un auxiliar se ignora (su rol no puede recibir la sección)', async () => {
    await fijar('auxiliar', 'edicion');
    try {
      const lista = await pedir('auxiliar', 'GET', `/honorarios?periodo=${PERIODO}`);
      const alta = await pedir('auxiliar', 'POST', '/honorarios', fila());
      assert.strictEqual(lista.statusCode, 403);
      assert.strictEqual(alta.statusCode, 403);
    } finally {
      await quitarExcepcion('auxiliar');
    }
  });
});

describe('montos y validaciones', () => {
  before(vaciarFilas);

  test('los montos y porcentajes se guardan exactos y los pesos salen calculados a partir del porcentaje', async () => {
    const f = await crear('administrador', {
      honorarios_total: '80000.30',
      pct_encargado: '18.75',
      pct_equipo: 0.2,
      pct_alex: '0',
      pct_otros: '10.5',
    });
    assert.strictEqual(f.honorarios_total, '80000.30');
    assert.strictEqual(f.pct_encargado, '18.75');
    assert.strictEqual(f.pct_equipo, '0.20');
    assert.strictEqual(f.pct_alex, '0.00');
    assert.strictEqual(f.pct_otros, '10.50');
    // 80000.30 * 18.75 % = 15000.05625 → 15000.06; * 0.20 % = 160.0006 → 160.00; * 10.5 % = 8400.0315 → 8400.03
    assert.strictEqual(f.participacion_encargado, '15000.06');
    assert.strictEqual(f.participacion_equipo, '160.00');
    assert.strictEqual(f.participacion_alex, '0.00');
    assert.strictEqual(f.participacion_otros, '8400.03');
    const [dato] = await query('SELECT honorarios_total, pct_equipo, pct_otros, participacion_equipo FROM honorarios WHERE id = ?', [f.id]);
    assert.strictEqual(dato.honorarios_total, '80000.30');
    assert.strictEqual(dato.pct_equipo, '0.20');
    assert.strictEqual(dato.pct_otros, '10.50');
    // Las columnas en pesos ya no se escriben.
    assert.strictEqual(dato.participacion_equipo, '0.00');
  });

  test('los pesos se calculan en centavos enteros y se redondean a centavo (casos raros)', async () => {
    // 0.10 * 33.33 % = 0.03333 → 0.03; 0.10 * 33.34 % = 0.03334 → 0.03; 0.10 * 33.33 % otra vez → 0.03
    const a = await crear('administrador', { honorarios_total: '0.10', pct_encargado: '33.33', pct_equipo: '33.34', pct_alex: '33.33', pct_otros: '0' });
    assert.deepStrictEqual(
      [a.participacion_encargado, a.participacion_equipo, a.participacion_alex, a.participacion_otros],
      ['0.03', '0.03', '0.03', '0.00'],
    );
    // 0.05 * 10 % = 0.005 → medio centavo sube a 0.01
    const b = await crear('administrador', { honorarios_total: '0.05', pct_encargado: '10', pct_equipo: '0', pct_alex: '0' });
    assert.strictEqual(b.participacion_encargado, '0.01');
    // Total de 10 dígitos: 9999999999.99 * 99.99 % sin perder centavos por punto flotante
    const c = await crear('administrador', { honorarios_total: '9999999999.99', pct_encargado: '99.99', pct_equipo: '0', pct_alex: '0' });
    assert.strictEqual(c.participacion_encargado, '9998999999.99');
    // 100 % reparte todo el total
    const d = await crear('administrador', { honorarios_total: '12345.67', pct_encargado: '100', pct_equipo: '0', pct_alex: '0' });
    assert.strictEqual(d.participacion_encargado, '12345.67');
  });

  test('los porcentajes omitidos o null valen 0 y el periodo se guarda como primer día del mes', async () => {
    const f = await crear('administrador', { pct_encargado: undefined, pct_equipo: undefined, pct_alex: undefined });
    assert.strictEqual(f.pct_alex, '0.00');
    assert.strictEqual(f.pct_otros, '0.00');
    assert.strictEqual(f.participacion_otros, '0.00');
    assert.strictEqual(f.periodo, '2026-06-01');
    assert.strictEqual(f.minutos_trabajo, null);
    assert.deepStrictEqual(f.cobros, []);
    assert.strictEqual(f.cobrado, '0.00');
    assert.strictEqual(f.caso_id, null);
    const g = await crear('administrador', { pct_encargado: null, pct_equipo: null, pct_alex: null, pct_otros: null });
    assert.strictEqual(g.pct_encargado, '0.00');
  });

  test('la suma de los porcentajes puede llegar a 100 pero no pasarlo (400, nombra los cuatro campos)', async () => {
    await crear('administrador', { pct_encargado: '40.00', pct_equipo: '30.00', pct_alex: '20.00', pct_otros: '10.00' });
    const r = await pedir('administrador', 'POST', '/honorarios', fila({ pct_encargado: '40.00', pct_equipo: '30.00', pct_alex: '20.00', pct_otros: '10.01' }));
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, / sobre el campo pct_encargado, pct_equipo, pct_alex y pct_otros: /);
    // 33.33 * 3 + 0.01 = 100.00 exacto (sin arrastrar errores de punto flotante)
    await crear('administrador', { pct_encargado: '33.33', pct_equipo: '33.33', pct_alex: '33.33', pct_otros: '0.01' });
    const pasa = await pedir('administrador', 'POST', '/honorarios', fila({ pct_encargado: '33.33', pct_equipo: '33.33', pct_alex: '33.33', pct_otros: '0.02' }));
    assert.strictEqual(pasa.statusCode, 400);
  });

  test('editar una fila revalida con los porcentajes que ya tenía (subir uno por encima de 100 en total da 400)', async () => {
    const f = await crear('administrador', {});
    const r = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { pct_otros: '0.01' });
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, / sobre el campo pct_encargado, pct_equipo, pct_alex y pct_otros: /);
    const [dato] = await query('SELECT pct_otros FROM honorarios WHERE id = ?', [f.id]);
    assert.strictEqual(dato.pct_otros, '0.00');
    // Bajar el total no es problema: los porcentajes siguen siendo del nuevo total.
    const baja = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { honorarios_total: '1000.00' });
    assert.strictEqual(baja.statusCode, 200);
    assert.strictEqual(baja.body.honorario.participacion_encargado, '187.50');
    assert.strictEqual(baja.body.honorario.participacion_alex, '812.50');
  });

  test('participacion_* en el cuerpo ya no se acepta (400, campo no editable), en alta y en edición', async () => {
    for (const campo of ['participacion_encargado', 'participacion_equipo', 'participacion_alex', 'participacion_otros']) {
      const alta = await pedir('administrador', 'POST', '/honorarios', fila({ [campo]: '10.00' }));
      assert.strictEqual(alta.statusCode, 400, campo);
      assert.match(alta.body.mensaje, new RegExp(` sobre [^:]*${campo}[^:]*: `), campo);
      const f = await crear('administrador', {});
      const edicion = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { [campo]: '10.00' });
      assert.strictEqual(edicion.statusCode, 400, campo);
      assert.match(edicion.body.mensaje, new RegExp(`${campo}`), campo);
      assert.match(edicion.body.mensaje, /no se puede editar/);
    }
  });

  test('un caso de otro cliente da 400; uno del mismo cliente se acepta', async () => {
    const malo = await pedir('administrador', 'POST', '/honorarios', fila({ caso_id: casoDeOtroCliente }));
    assert.strictEqual(malo.statusCode, 400);
    assert.match(malo.body.mensaje, /caso_id/);
    const inexistente = await pedir('administrador', 'POST', '/honorarios', fila({ caso_id: ID_INEXISTENTE }));
    assert.strictEqual(inexistente.statusCode, 400);
    const bueno = await crear('administrador', { caso_id: casoDelCliente });
    assert.strictEqual(bueno.caso_id, casoDelCliente);
  });

  test('el encargado puede ser un contador o un administrador', async () => {
    const deAdministrador = await crear('administrativo', { encargado_id: cuentas.administrador.id });
    assert.strictEqual(deAdministrador.encargado_id, cuentas.administrador.id);
    const r = await pedir('administrativo', 'PATCH', `/honorarios/${deAdministrador.id}`, {
      encargado_id: cuentas.contador.id,
    });
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  });

  test('cada campo inválido da 400 con un mensaje que nombra el campo y no guarda la fila', async () => {
    const [{ antes }] = await query('SELECT COUNT(*) AS antes FROM honorarios');
    const casos = [
      ['periodo', { periodo: '2026-13' }],
      ['periodo', { periodo: '2026-6' }],
      ['periodo', { periodo: undefined }],
      ['honorarios_total', { honorarios_total: '-1' }],
      ['honorarios_total', { honorarios_total: 'abc' }],
      ['honorarios_total', { honorarios_total: '10.001' }],
      ['honorarios_total', { honorarios_total: undefined }],
      ['pct_alex', { pct_alex: '-0.01' }],
      ['pct_equipo', { pct_equipo: 'mucho' }],
      ['pct_encargado', { pct_encargado: '100.01' }],
      ['pct_encargado', { pct_encargado: '10.001' }],
      ['pct_otros', { pct_otros: '101' }],
      ['pct_otros', { pct_otros: '' }],
      ['pct_otros', { pct_otros: true }],
      ['pct_alex', { pct_alex: '1e1' }],
      ['minutos_trabajo', { minutos_trabajo: -5 }],
      ['minutos_trabajo', { minutos_trabajo: 2.5 }],
      ['encargado_id', { encargado_id: cuentas.auxiliar.id }],
      ['encargado_id', { encargado_id: cuentas.administrativo.id }],
      ['encargado_id', { encargado_id: ID_INEXISTENTE }],
      ['encargado_id', { encargado_id: undefined }],
      ['cliente_id', { cliente_id: ID_INEXISTENTE }],
      ['cliente_id', { cliente_id: clienteInactivo.id }],
      ['cliente_id', { cliente_id: undefined }],
      ['concepto', { concepto: '' }],
      ['concepto', { concepto: '   ' }],
      ['concepto', { concepto: 'x'.repeat(256) }],
      ['concepto', { concepto: undefined }],
    ];
    for (const [campo, cambio] of casos) {
      const r = await pedir('administrador', 'POST', '/honorarios', fila(cambio));
      assert.strictEqual(r.statusCode, 400, `${campo} ${JSON.stringify(cambio)}`);
      assert.match(r.body.mensaje, new RegExp(` sobre [^:]*${campo}[^:]*: `), `${campo}: ${r.body.mensaje}`);
    }
    const [{ despues }] = await query('SELECT COUNT(*) AS despues FROM honorarios');
    assert.strictEqual(Number(despues), Number(antes));
  });

  test('los minutos aceptan null (sin tiempo)', async () => {
    const f = await crear('administrador', { minutos_trabajo: 60 });
    const r = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { minutos_trabajo: null });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.honorario.minutos_trabajo, null);
  });

  test('las columnas de cobro de la 111 y la vieja fecha_cobro ya no se aceptan (400, campo no editable), en alta y edición', async () => {
    const f = await crear('administrador', {});
    for (const campo of ['fecha_cobro', 'fecha_cobro_1', 'fecha_cobro_2']) {
      const edicion = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { [campo]: '2026-06-12' });
      assert.strictEqual(edicion.statusCode, 400, campo);
      assert.match(edicion.body.mensaje, new RegExp(` sobre el campo ${campo}: `));
    }
  });

  test('PATCH y DELETE de una fila que no existe dan 404; un id no numérico da 400', async () => {
    assert.strictEqual((await pedir('administrador', 'PATCH', `/honorarios/${ID_INEXISTENTE}`, { concepto: 'x' })).statusCode, 404);
    assert.strictEqual((await pedir('administrador', 'DELETE', `/honorarios/${ID_INEXISTENTE}`)).statusCode, 404);
    assert.strictEqual((await pedir('administrador', 'PATCH', '/honorarios/abc', { concepto: 'x' })).statusCode, 400);
    assert.strictEqual((await pedir('administrador', 'DELETE', '/honorarios/abc')).statusCode, 400);
  });

  test('un PATCH sin campos o con un campo que no se edita da 400', async () => {
    const f = await crear('administrador', {});
    assert.strictEqual((await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, {})).statusCode, 400);
    assert.strictEqual((await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { creado_por: 1 })).statusCode, 400);
  });
});

describe('listado del mes y totales', () => {
  before(async () => {
    await vaciarFilas();
  });

  test('filtra por mes, trae encargado, cliente y caso, y suma total, participaciones y minutos', async () => {
    const a = await crear('administrador', {
      honorarios_total: '80000.10',
      pct_encargado: '18.75',
      pct_equipo: '0',
      pct_alex: '81.25',
      pct_otros: '0',
      minutos_trabajo: 480,
      caso_id: casoDelCliente,
    });
    const b = await crear('administrador', {
      encargado_id: cuentas.otroContador.id,
      cliente_id: otroCliente.id,
      honorarios_total: '0.20',
      pct_encargado: '50',
      pct_equipo: '25',
      pct_alex: '0',
      pct_otros: '25',
      minutos_trabajo: 30,
    });
    await crear('administrador', { periodo: OTRO_PERIODO, honorarios_total: '999.00', pct_encargado: '0', pct_alex: '0' });

    const r = await pedir('administrador', 'GET', `/honorarios?periodo=${PERIODO}`);
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.periodo, '2026-06');
    assert.deepStrictEqual(r.body.honorarios.map((h) => h.id), [a.id, b.id]);
    // a: 80000.10 * 18.75 % = 15000.01875 → 15000.02 y * 81.25 % = 65000.08125 → 65000.08
    // b: 0.20 * 50 % = 0.10, * 25 % = 0.05 y * 25 % = 0.05
    assert.deepStrictEqual(r.body.totales, {
      honorarios_total: '80000.30',
      participacion_encargado: '15000.12',
      participacion_equipo: '0.05',
      participacion_alex: '65000.08',
      participacion_otros: '0.05',
      minutos_trabajo: 510,
    });
    assert.strictEqual(r.body.honorarios[1].pct_otros, '25.00');
    assert.strictEqual('pct_otros' in r.body.totales, false, 'los porcentajes no se suman');
    const primera = r.body.honorarios[0];
    assert.strictEqual(primera.encargado_nombre, cuentas.contador.nombre);
    assert.strictEqual(primera.cliente_nombre, cliente.nombre);
    assert.strictEqual(primera.caso_id, casoDelCliente);
    assert.ok('caso_descripcion' in primera);
    assert.ok('cliente_clave' in primera);
    assert.strictEqual(primera.periodo, '2026-06-01');

    const julio = await pedir('administrador', 'GET', `/honorarios?periodo=${OTRO_PERIODO}`);
    assert.strictEqual(julio.body.honorarios.length, 1);
    assert.strictEqual(julio.body.totales.honorarios_total, '999.00');
  });

  test('un periodo mal escrito da 400; sin periodo se usa el mes actual', async () => {
    for (const periodo of ['2026-13', '2026', 'junio', '2026-06-01']) {
      const r = await pedir('administrador', 'GET', `/honorarios?periodo=${periodo}`);
      assert.strictEqual(r.statusCode, 400, periodo);
      assert.match(r.body.mensaje, /periodo/);
    }
    const sin = await pedir('administrador', 'GET', '/honorarios');
    assert.strictEqual(sin.statusCode, 200);
    const hoy = new Date();
    assert.strictEqual(sin.body.periodo, `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`);
  });

  test('si el caso ligado se borra, la fila se queda con caso null (ON DELETE SET NULL)', async () => {
    const f = await crear('administrador', { caso_id: casoDelCliente });
    const extra = await crearCasoDePrueba(cuentas.contador.id, { cliente: cliente.nombre });
    await query('UPDATE casos SET cliente_id = ? WHERE id = ?', [cliente.id, extra]);
    const g = await crear('administrador', { caso_id: extra });
    await query('DELETE FROM casos WHERE id = ?', [extra]);
    const [dato] = await query('SELECT caso_id FROM honorarios WHERE id = ?', [g.id]);
    assert.strictEqual(dato.caso_id, null);
    assert.ok(f.id);
  });
});

describe('listado del año (66f)', () => {
  const ANIO = '2031';

  before(async () => {
    await vaciarFilas();
  });

  test('trae los 12 meses en orden, con totales por mes y del año exactos en centavos, sin filas de otros años', async () => {
    await crear('administrador', { periodo: `${ANIO}-03`, honorarios_total: '0.10', pct_encargado: '0', pct_alex: '0', minutos_trabajo: 10 });
    await crear('administrador', { periodo: `${ANIO}-03`, honorarios_total: '0.20', pct_encargado: '50', pct_otros: '25', pct_alex: '0', minutos_trabajo: 20 });
    await crear('administrador', { periodo: `${ANIO}-11`, honorarios_total: '5.05', pct_encargado: '0', pct_alex: '0' });
    await crear('administrador', { periodo: '2030-12', honorarios_total: '999.00', pct_encargado: '0', pct_alex: '0' });
    await crear('administrador', { periodo: '2032-01', honorarios_total: '888.00', pct_encargado: '0', pct_alex: '0' });

    const r = await pedir('administrador', 'GET', `/honorarios?anio=${ANIO}`);
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.anio, ANIO);
    assert.deepStrictEqual(
      r.body.meses.map((m) => m.periodo),
      Array.from({ length: 12 }, (_, i) => `${ANIO}-${String(i + 1).padStart(2, '0')}`),
    );
    const marzo = r.body.meses[2];
    assert.strictEqual(marzo.honorarios.length, 2);
    assert.strictEqual(marzo.honorarios[0].periodo, `${ANIO}-03-01`);
    assert.deepStrictEqual(marzo.totales, {
      honorarios_total: '0.30',
      participacion_encargado: '0.10',
      participacion_equipo: '0.00',
      participacion_alex: '0.00',
      participacion_otros: '0.05',
      minutos_trabajo: 30,
    });
    const vacio = r.body.meses[0];
    assert.deepStrictEqual(vacio.honorarios, []);
    assert.deepStrictEqual(vacio.totales, {
      honorarios_total: '0.00',
      participacion_encargado: '0.00',
      participacion_equipo: '0.00',
      participacion_alex: '0.00',
      participacion_otros: '0.00',
      minutos_trabajo: 0,
    });
    assert.strictEqual(r.body.meses[10].honorarios.length, 1);
    assert.deepStrictEqual(r.body.totales, {
      honorarios_total: '5.35',
      participacion_encargado: '0.10',
      participacion_equipo: '0.00',
      participacion_alex: '0.00',
      participacion_otros: '0.05',
      minutos_trabajo: 30,
    });
  });

  test('el contador con excepción edicion ve las filas de todos; sin excepción da 403', async () => {
    await crear('administrador', { periodo: `${ANIO}-05`, encargado_id: cuentas.otroContador.id, cliente_id: otroCliente.id });
    const r = await pedir('contadorConEdicion', 'GET', `/honorarios?anio=${ANIO}`);
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.meses[4].honorarios.length, 1);
    assert.strictEqual(r.body.meses[4].honorarios[0].encargado_id, cuentas.otroContador.id);

    const sinExcepcion = await pedir('contador', 'GET', `/honorarios?anio=${ANIO}`);
    assert.strictEqual(sinExcepcion.statusCode, 403);
  });

  test('un anio inválido, o anio junto con periodo, da 400', async () => {
    for (const anio of ['26', '1999', '2101', 'abcd', '20260', '2026-06']) {
      const r = await pedir('administrador', 'GET', `/honorarios?anio=${anio}`);
      assert.strictEqual(r.statusCode, 400, anio);
      assert.match(r.body.mensaje, /sobre el campo anio/);
    }
    const ambos = await pedir('administrador', 'GET', `/honorarios?anio=${ANIO}&periodo=${ANIO}-03`);
    assert.strictEqual(ambos.statusCode, 400);
    assert.match(ambos.body.mensaje, /anio/);
  });
});

describe('login y perfil ya no traen honorarios_propios (rebanada 107)', () => {
  test('el campo se retiró aunque la cuenta sea encargada de una fila', async () => {
    await vaciarFilas();
    await crear('administrador', { encargado_id: cuentas.contador.id });
    const login = await peticion(servidor.puerto, 'POST', '/auth/login', {
      correo: cuentas.contador.correo,
      password: cuentas.contador.password,
    });
    assert.strictEqual('honorarios_propios' in login.body, false);
    const perfil = await pedir('contador', 'GET', '/auth/perfil');
    assert.strictEqual('honorarios_propios' in perfil.body, false);
  });
});

describe('bitácora', () => {
  test('cada alta, edición y borrado queda registrado', async () => {
    const lineas = [];
    const restaurar = bitacora.configurarSalida((linea) => lineas.push(JSON.parse(linea)));
    try {
      const f = await crear('administrador', {});
      await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { concepto: 'zz_test_ editado' });
      await pedir('contadorConEdicion', 'PATCH', `/honorarios/${f.id}`, { minutos_trabajo: 20 });
      await pedir('administrador', 'DELETE', `/honorarios/${f.id}`);
    } finally {
      restaurar();
    }
    const propias = lineas.filter((l) => l.evento.startsWith('honorario_'));
    assert.deepStrictEqual(propias.map((l) => l.evento), ['honorario_creado', 'honorario_editado', 'honorario_editado', 'honorario_borrado']);
    assert.ok(propias.every((l) => l.honorarioId === propias[0].honorarioId));
  });
});

describe('listas para elegir en el formulario (66d)', () => {
  for (const quien of ['administrador', 'administrativo', 'contadorConEdicion']) {
    test(`${quien} obtiene encargados, clientes activos y casos del cliente pedido`, async () => {
      const encargados = await pedir(quien, 'GET', '/honorarios/opciones/encargados');
      assert.strictEqual(encargados.statusCode, 200, JSON.stringify(encargados.body));
      const porId = new Map(encargados.body.encargados.map((e) => [e.id, e]));
      assert.strictEqual(porId.get(cuentas.contador.id)?.rol, 'contador');
      assert.strictEqual(porId.get(cuentas.administrador.id)?.rol, 'administrador');
      assert.ok(typeof porId.get(cuentas.contador.id).nombre === 'string');
      assert.ok(!porId.has(cuentas.auxiliar.id) && !porId.has(cuentas.administrativo.id));
      const nombres = encargados.body.encargados.map((e) => e.nombre);
      assert.deepStrictEqual(nombres, [...nombres].sort((a, b) => a.localeCompare(b, 'es')));

      const clientes = await pedir(quien, 'GET', `/honorarios/opciones/clientes?q=${encodeURIComponent('zz_test_cliente_')}`);
      assert.strictEqual(clientes.statusCode, 200, JSON.stringify(clientes.body));
      const idsClientes = clientes.body.clientes.map((c) => c.id);
      assert.ok(idsClientes.includes(cliente.id) && idsClientes.includes(otroCliente.id));
      assert.ok(!idsClientes.includes(clienteInactivo.id), 'un cliente inactivo no se ofrece');
      assert.deepStrictEqual(Object.keys(clientes.body.clientes[0]).sort(), ['clave', 'id', 'nombre', 'rfc']);
      const filtrado = await pedir(quien, 'GET', `/honorarios/opciones/clientes?q=${encodeURIComponent(cliente.nombre)}`);
      assert.deepStrictEqual(filtrado.body.clientes.map((c) => c.id), [cliente.id]);

      const casos = await pedir(quien, 'GET', `/honorarios/opciones/casos?cliente_id=${cliente.id}`);
      assert.strictEqual(casos.statusCode, 200, JSON.stringify(casos.body));
      assert.deepStrictEqual(casos.body.casos.map((c) => c.id), [casoDelCliente]);
      assert.deepStrictEqual(Object.keys(casos.body.casos[0]).sort(), ['descripcion', 'estado', 'id']);
    });
  }

  test('casos: cliente_id faltante o no numérico da 400 y un cliente sin casos da lista vacía', async () => {
    for (const ruta of ['/honorarios/opciones/casos', '/honorarios/opciones/casos?cliente_id=abc', '/honorarios/opciones/casos?cliente_id=0']) {
      const r = await pedir('administrador', 'GET', ruta);
      assert.strictEqual(r.statusCode, 400, ruta);
      assert.match(r.body.mensaje, /cliente_id/);
    }
    const vacio = await pedir('administrador', 'GET', `/honorarios/opciones/casos?cliente_id=${clienteInactivo.id}`);
    assert.deepStrictEqual(vacio.body.casos, []);
  });

  test('la búsqueda de clientes trata % y _ como texto, no como comodines, y limita q a 100 caracteres', async () => {
    const sufijo = Math.random().toString(16).slice(2, 10);
    const raro = await crearClienteDePrueba(cuentas.contador.id);
    await query('UPDATE clientes SET nombre = ? WHERE id = ?', [`zz_test_aXb_${sufijo}`, raro.id]);
    const buscar = async (q) => {
      const r = await pedir('administrador', 'GET', `/honorarios/opciones/clientes?q=${encodeURIComponent(q)}`);
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      return r.body.clientes.map((c) => c.id);
    };
    assert.deepStrictEqual(await buscar(`zz_test_aXb_${sufijo}`), [raro.id]);
    assert.deepStrictEqual(await buscar(`zz_test_a_b_${sufijo}`), [], '«_» no debe comportarse como comodín');
    assert.deepStrictEqual(await buscar(`zz_test_%${sufijo}`), [], '«%» no debe comportarse como comodín');
    const larga = await pedir('administrador', 'GET', `/honorarios/opciones/clientes?q=${'a'.repeat(101)}`);
    assert.strictEqual(larga.statusCode, 400);
    assert.match(larga.body.mensaje, /sobre el campo q/);
    const justa = await pedir('administrador', 'GET', `/honorarios/opciones/clientes?q=${'a'.repeat(100)}`);
    assert.strictEqual(justa.statusCode, 200);
  });

  test('con más de 50 clientes activos salen todos (sin tope) y los inactivos no (rebanada 117)', async () => {
    const creados = [];
    for (let i = 0; i < 55; i += 1) creados.push(await crearClienteDePrueba(cuentas.contador.id));
    const r = await pedir('administrador', 'GET', '/honorarios/opciones/clientes');
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const ids = new Set(r.body.clientes.map((c) => c.id));
    assert.ok(creados.every((c) => ids.has(c.id)), 'faltan clientes activos de prueba');
    assert.ok(!ids.has(clienteInactivo.id), 'un cliente inactivo no se ofrece');
    const [{ total }] = await query('SELECT COUNT(*) AS total FROM clientes WHERE activo = 1');
    assert.strictEqual(r.body.clientes.length, Number(total));
    assert.ok(r.body.clientes.length > 50);
  });

  test('contador sin excepción, auxiliar, recepcionista y sistemas reciben 403 en las tres listas', async () => {
    for (const quien of ['contador', 'contadorSinFilas', 'auxiliar', 'recepcionista', 'sistema']) {
      for (const ruta of [
        '/honorarios/opciones/encargados',
        '/honorarios/opciones/clientes',
        `/honorarios/opciones/casos?cliente_id=${cliente.id}`,
      ]) {
        const r = await pedir(quien, 'GET', ruta);
        assert.strictEqual(r.statusCode, 403, `${quien} ${ruta}`);
      }
    }
  });
});

describe('migración a porcentajes (rebanada 109)', () => {
  const insertarVieja = async ({ total, encargado, equipo, alex, pcts = [0, 0, 0, 0] }) =>
    (
      await query(
        `INSERT INTO honorarios (periodo, encargado_id, cliente_id, concepto, honorarios_total,
           participacion_encargado, participacion_equipo, participacion_alex,
           pct_encargado, pct_equipo, pct_alex, pct_otros, creado_por)
         VALUES ('2026-06-01', ?, ?, 'zz_test_ fila vieja', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [cuentas.contador.id, cliente.id, total, encargado, equipo, alex, ...pcts, cuentas.administrador.id],
      )
    ).insertId;
  const leerPct = async (id) => {
    const [f] = await query('SELECT pct_encargado, pct_equipo, pct_alex, pct_otros FROM honorarios WHERE id = ?', [id]);
    return [f.pct_encargado, f.pct_equipo, f.pct_alex, f.pct_otros];
  };

  before(vaciarFilas);
  after(vaciarFilas);

  test('convierte las filas viejas (pesos) a porcentaje del total con 2 decimales y 0 si el total es 0', async () => {
    const reparto = await insertarVieja({ total: '80000.00', encargado: '15000.00', equipo: '0', alex: '65000.00' });
    const raro = await insertarVieja({ total: '300.00', encargado: '100.00', equipo: '100.00', alex: '99.00' });
    const enCero = await insertarVieja({ total: '0.00', encargado: '0', equipo: '0', alex: '0' });
    await convertirParticipacionesAPorcentaje();
    assert.deepStrictEqual(await leerPct(reparto), ['18.75', '0.00', '81.25', '0.00']);
    assert.deepStrictEqual(await leerPct(raro), ['33.33', '33.33', '33.00', '0.00']);
    assert.deepStrictEqual(await leerPct(enCero), ['0.00', '0.00', '0.00', '0.00']);
  });

  test('es idempotente: migrar otra vez no cambia los porcentajes ya capturados ni las filas nuevas', async () => {
    const capturada = await insertarVieja({
      total: '1000.00',
      encargado: '0',
      equipo: '0',
      alex: '0',
      pcts: [12.5, 0, 50, 5],
    });
    const nueva = await crear('administrador', { honorarios_total: '500.00', pct_encargado: '20', pct_equipo: '0', pct_alex: '30' });
    await migrarHonorarios();
    await migrarHonorarios();
    await convertirParticipacionesAPorcentaje();
    assert.deepStrictEqual(await leerPct(capturada), ['12.50', '0.00', '50.00', '5.00']);
    assert.deepStrictEqual(await leerPct(nueva.id), ['20.00', '0.00', '30.00', '0.00']);
    const columnas = await query(
      `SELECT COLUMN_NAME AS nombre FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'honorarios' AND COLUMN_NAME LIKE 'pct\\_%'`,
    );
    assert.strictEqual(columnas.length, 4);
  });
});

describe('fechas de inicio y fin, factura y comentarios (rebanada 110)', () => {
  before(vaciarFilas);
  after(vaciarFilas);

  test('esquema: fecha_inicio y fecha_fin DATE NULL, factura TINYINT(1) NOT NULL DEFAULT 0, comentarios TEXT NULL', async () => {
    const columnas = await query(
      `SELECT COLUMN_NAME AS nombre, COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo, COLUMN_DEFAULT AS omision
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'honorarios'`,
    );
    const por = Object.fromEntries(columnas.map((c) => [c.nombre, c]));
    assert.strictEqual(por.fecha_inicio?.tipo, 'date');
    assert.strictEqual(por.fecha_inicio?.nulo, 'YES');
    assert.strictEqual(por.fecha_fin?.tipo, 'date');
    assert.strictEqual(por.fecha_fin?.nulo, 'YES');
    assert.strictEqual(por.factura?.tipo, 'tinyint(1)');
    assert.strictEqual(por.factura?.nulo, 'NO');
    assert.strictEqual(String(por.factura?.omision), '0');
    assert.strictEqual(por.comentarios?.tipo, 'text');
    assert.strictEqual(por.comentarios?.nulo, 'YES');
  });

  test('alta sin los campos nuevos: fechas null, factura false y comentarios null', async () => {
    const f = await crear('administrador');
    assert.strictEqual(f.fecha_inicio, null);
    assert.strictEqual(f.fecha_fin, null);
    assert.strictEqual(f.factura, false);
    assert.strictEqual(f.comentarios, null);
  });

  test('alta con los campos nuevos: fechas AAAA-MM-DD (pueden ser futuras), factura booleano y comentarios', async () => {
    const f = await crear('administrador', {
      fecha_inicio: '2026-06-01',
      fecha_fin: '2099-12-31',
      factura: true,
      comentarios: 'Se entrega en dos partes',
    });
    assert.strictEqual(f.fecha_inicio, '2026-06-01');
    assert.strictEqual(f.fecha_fin, '2099-12-31');
    assert.strictEqual(f.factura, true);
    assert.strictEqual(f.comentarios, 'Se entrega en dos partes');
    const [dato] = await query('SELECT factura FROM honorarios WHERE id = ?', [f.id]);
    assert.strictEqual(Number(dato.factura), 1);
    const lista = await pedir('administrador', 'GET', `/honorarios?periodo=${PERIODO}`);
    const leida = lista.body.honorarios.find((h) => h.id === f.id);
    assert.strictEqual(leida.fecha_inicio, '2026-06-01');
    assert.strictEqual(leida.factura, true);
    const anio = await pedir('administrador', 'GET', '/honorarios?anio=2026');
    const delAnio = anio.body.meses[5].honorarios.find((h) => h.id === f.id);
    assert.strictEqual(delAnio.fecha_fin, '2099-12-31');
  });

  test('una fecha de inicio igual a la final es válida y la final puede quedar sin inicio', async () => {
    const igual = await crear('administrador', { fecha_inicio: '2026-06-10', fecha_fin: '2026-06-10' });
    assert.strictEqual(igual.fecha_fin, '2026-06-10');
    const soloFin = await crear('administrador', { fecha_fin: '2026-06-10' });
    assert.strictEqual(soloFin.fecha_inicio, null);
  });

  test('fecha final anterior a la de inicio da 400 en fecha_fin (alta)', async () => {
    const r = await pedir('administrador', 'POST', '/honorarios', fila({ fecha_inicio: '2026-06-10', fecha_fin: '2026-06-09' }));
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, / sobre el campo fecha_fin: /);
  });

  test('PATCH usa la fila resultante: cambiar solo una de las fechas puede dejarlas al revés', async () => {
    const f = await crear('administrador', { fecha_inicio: '2026-06-01', fecha_fin: '2026-06-30' });
    const inicio = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { fecha_inicio: '2026-07-01' });
    assert.strictEqual(inicio.statusCode, 400);
    assert.match(inicio.body.mensaje, / sobre el campo fecha_fin: /);
    const fin = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { fecha_fin: '2026-05-31' });
    assert.strictEqual(fin.statusCode, 400);
    const [dato] = await query("SELECT DATE_FORMAT(fecha_inicio, '%Y-%m-%d') AS i, DATE_FORMAT(fecha_fin, '%Y-%m-%d') AS f FROM honorarios WHERE id = ?", [f.id]);
    assert.deepStrictEqual([dato.i, dato.f], ['2026-06-01', '2026-06-30']);
    const ok = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { fecha_inicio: null, fecha_fin: '2026-05-31' });
    assert.strictEqual(ok.statusCode, 200, JSON.stringify(ok.body));
    assert.strictEqual(ok.body.honorario.fecha_inicio, null);
  });

  test('fechas inexistentes o con otro formato dan 400 con el campo', async () => {
    for (const [campo, valor] of [
      ['fecha_inicio', '2026-02-30'],
      ['fecha_fin', '2026-02-30'],
      ['fecha_inicio', '10-06-2026'],
      ['fecha_fin', 20260610],
    ]) {
      const r = await pedir('administrador', 'POST', '/honorarios', fila({ [campo]: valor }));
      assert.strictEqual(r.statusCode, 400, `${campo} ${valor}`);
      assert.match(r.body.mensaje, new RegExp(` sobre el campo ${campo}: `));
    }
  });

  test('factura solo acepta true o false', async () => {
    for (const valor of ['si', 'true', 1, 0, null, '']) {
      const r = await pedir('administrador', 'POST', '/honorarios', fila({ factura: valor }));
      assert.strictEqual(r.statusCode, 400, String(valor));
      assert.match(r.body.mensaje, / sobre el campo factura: /);
    }
    const f = await crear('administrador', { factura: true });
    const r = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { factura: false });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.honorario.factura, false);
    const mala = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { factura: 'no' });
    assert.strictEqual(mala.statusCode, 400);
  });

  test('comentarios: se recortan, vacío es null, 1000 caracteres entra y 1001 da 400', async () => {
    const conEspacios = await crear('administrador', { comentarios: '  hola  ' });
    assert.strictEqual(conEspacios.comentarios, 'hola');
    const vacio = await crear('administrador', { comentarios: '   ' });
    assert.strictEqual(vacio.comentarios, null);
    const justo = await crear('administrador', { comentarios: 'x'.repeat(1000) });
    assert.strictEqual(justo.comentarios.length, 1000);
    const largo = await pedir('administrador', 'POST', '/honorarios', fila({ comentarios: 'x'.repeat(1001) }));
    assert.strictEqual(largo.statusCode, 400);
    assert.match(largo.body.mensaje, / sobre el campo comentarios: /);
    const noTexto = await pedir('administrador', 'POST', '/honorarios', fila({ comentarios: 5 }));
    assert.strictEqual(noTexto.statusCode, 400);
    const quitar = await pedir('administrador', 'PATCH', `/honorarios/${justo.id}`, { comentarios: null });
    assert.strictEqual(quitar.body.honorario.comentarios, null);
  });

  test('la migración es idempotente y conserva lo capturado (sin DROP)', async () => {
    const f = await crear('administrador', { fecha_inicio: '2026-06-01', factura: true, comentarios: 'zz_test_ nota' });
    await migrarHonorarios();
    await migrarHonorarios();
    const leida = (await pedir('administrador', 'GET', `/honorarios?periodo=${PERIODO}`)).body.honorarios.find((h) => h.id === f.id);
    assert.strictEqual(leida.fecha_inicio, '2026-06-01');
    assert.strictEqual(leida.factura, true);
    assert.strictEqual(leida.comentarios, 'zz_test_ nota');
    const columnas = await query(
      `SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'honorarios'
       AND COLUMN_NAME IN ('fecha_inicio', 'fecha_fin', 'factura', 'comentarios')`,
    );
    assert.strictEqual(Number(columnas[0].n), 4);
  });

  test('migración del cobro de la 111: fecha_cobro se copia a fecha_cobro_1 solo al crear la columna, nunca al repetir el arranque', async () => {
    // Fila «vieja»: solo fecha_cobro (la columna sin uso). Repetir la migración no la copia (las columnas ya existen).
    const f = await crear('administrador', {});
    await query("UPDATE honorarios SET fecha_cobro = '2026-05-05', fecha_cobro_1 = NULL, fecha_cobro_2 = NULL WHERE id = ?", [f.id]);
    await migrarHonorarios();
    const [sinCopiar] = await query('SELECT fecha_cobro_1 FROM honorarios WHERE id = ?', [f.id]);
    assert.strictEqual(sinCopiar.fecha_cobro_1, null);
    // La copia única (la que corre al crear la columna) deja el cobro 1 con la fecha vieja y no pisa lo capturado.
    const g = await crear('administrador', {});
    await query("UPDATE honorarios SET fecha_cobro = '2026-05-09', fecha_cobro_1 = '2026-06-01' WHERE id = ?", [g.id]);
    await copiarFechaCobroAlCobro1([f.id, g.id]);
    const [copiada] = await query('SELECT DATE_FORMAT(fecha_cobro_1, "%Y-%m-%d") AS c1 FROM honorarios WHERE id = ?', [f.id]);
    const [intacta] = await query('SELECT DATE_FORMAT(fecha_cobro_1, "%Y-%m-%d") AS c1 FROM honorarios WHERE id = ?', [g.id]);
    assert.strictEqual(copiada.c1, '2026-05-05');
    assert.strictEqual(intacta.c1, '2026-06-01');
  });
});

describe('cobros en partes iguales (rebanadas 113 y 114)', () => {
  const aTexto = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hoy = new Date();
  const HOY = aTexto(hoy);
  const MANANA = aTexto(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1));

  const cobrar = (quien, id, cuerpo) => pedir(quien, 'POST', `/honorarios/${id}/cobros`, cuerpo);
  const filaDe20000 = (cantidad = 2) =>
    crear('administrador', { honorarios_total: '20000.00', cantidad_cobros: cantidad });
  const montos = (honorario) => honorario.cobros.map((c) => c.monto);
  const sumaGuardada = async (id) => {
    const [{ suma }] = await query('SELECT COALESCE(SUM(monto), 0) AS suma FROM honorario_cobros WHERE honorario_id = ?', [id]);
    return String(suma);
  };
  const editar = (quien, id, cuerpo) => pedir(quien, 'PATCH', `/honorarios/${id}`, cuerpo);

  before(vaciarFilas);
  after(vaciarFilas);

  test('esquema: honorario_cobros con fecha DATE y monto DECIMAL(12,2) obligatorios, índice por honorario y borrado en cascada', async () => {
    const columnas = await query(
      `SELECT COLUMN_NAME AS nombre, COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'honorario_cobros'`,
    );
    const por = Object.fromEntries(columnas.map((c) => [c.nombre, c]));
    assert.strictEqual(por.fecha?.tipo, 'date');
    assert.strictEqual(por.fecha?.nulo, 'NO');
    assert.strictEqual(por.monto?.tipo, 'decimal(12,2)');
    assert.strictEqual(por.monto?.nulo, 'NO');
    for (const c of ['id', 'honorario_id', 'creado_por', 'creado_en']) assert.ok(por[c], c);
    const [{ indices }] = await query(
      `SELECT COUNT(*) AS indices FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'honorario_cobros' AND COLUMN_NAME = 'honorario_id'`,
    );
    assert.ok(Number(indices) >= 1);
    const [{ regla }] = await query(
      `SELECT DELETE_RULE AS regla FROM information_schema.REFERENTIAL_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'honorario_cobros' AND REFERENCED_TABLE_NAME = 'honorarios'`,
    );
    assert.strictEqual(regla, 'CASCADE');
  });

  test('esquema 114: honorarios.cantidad_cobros es TINYINT UNSIGNED NOT NULL con 1 por omisión', async () => {
    const [col] = await query(
      `SELECT COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo, COLUMN_DEFAULT AS valor FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'honorarios' AND COLUMN_NAME = 'cantidad_cobros'`,
    );
    assert.strictEqual(col?.tipo, 'tinyint(3) unsigned');
    assert.strictEqual(col?.nulo, 'NO');
    assert.strictEqual(String(col?.valor), '1');
  });

  test('un honorario nuevo sin «cantidad_cobros» se divide en 1 cobro y no tiene cobros: cobros [] y cobrado 0.00', async () => {
    const f = await crear('administrador', { honorarios_total: '20000.00' });
    assert.strictEqual(f.cantidad_cobros, 1);
    assert.deepStrictEqual(f.cobros, []);
    assert.strictEqual(f.cobrado, '0.00');
  });

  test('cantidad_cobros acepta enteros de 1 a 12 en el alta y el PATCH; fuera de rango, con decimales o texto da 400 sobre el campo', async () => {
    const f = await filaDe20000(2);
    assert.strictEqual(f.cantidad_cobros, 2);
    for (const bueno of [1, 12]) {
      const r = await editar('administrador', f.id, { cantidad_cobros: bueno });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.strictEqual(r.body.honorario.cantidad_cobros, bueno);
    }
    for (const malo of [0, 13, -1, 1.5, '2', 'abc', null, true, 100000]) {
      const alta = await pedir('administrador', 'POST', '/honorarios', fila({ cantidad_cobros: malo }));
      assert.strictEqual(alta.statusCode, 400, `alta ${JSON.stringify(malo)}`);
      assert.match(alta.body.mensaje, / sobre el campo cantidad_cobros: /, JSON.stringify(malo));
      const cambio = await editar('administrador', f.id, { cantidad_cobros: malo });
      assert.strictEqual(cambio.statusCode, 400, `patch ${JSON.stringify(malo)}`);
      assert.match(cambio.body.mensaje, / sobre el campo cantidad_cobros: /, JSON.stringify(malo));
    }
  });

  test('20,000 en 2 cobros: cada cobro vale 10,000.00 sin capturar monto, el segundo deja el honorario cobrado y un tercero se rechaza', async () => {
    const f = await filaDe20000(2);
    const primero = await cobrar('administrador', f.id, { fecha: '2026-06-10' });
    assert.strictEqual(primero.statusCode, 201, JSON.stringify(primero.body));
    assert.deepStrictEqual(primero.body.honorario.cobros.map(({ fecha, monto }) => ({ fecha, monto })), [
      { fecha: '2026-06-10', monto: '10000.00' },
    ]);
    assert.strictEqual(primero.body.honorario.cobrado, '10000.00');
    assert.ok(Number.isInteger(primero.body.honorario.cobros[0].id));

    const segundo = await cobrar('administrador', f.id, { fecha: HOY });
    assert.strictEqual(segundo.statusCode, 201, JSON.stringify(segundo.body));
    assert.deepStrictEqual(montos(segundo.body.honorario), ['10000.00', '10000.00']);
    assert.strictEqual(segundo.body.honorario.cobrado, '20000.00');

    const tercero = await cobrar('administrador', f.id, { fecha: HOY });
    assert.strictEqual(tercero.statusCode, 400);
    assert.match(tercero.body.mensaje, / sobre el campo cantidad_cobros: /);
    assert.strictEqual(await sumaGuardada(f.id), '20000.00');

    const lista = await pedir('administrador', 'GET', `/honorarios?periodo=${PERIODO}`);
    const leida = lista.body.honorarios.find((h) => h.id === f.id);
    assert.strictEqual(leida.cobrado, '20000.00');
    assert.deepStrictEqual(leida.cobros.map((c) => c.fecha), ['2026-06-10', HOY]);
    const anual = await pedir('administrador', 'GET', '/honorarios?anio=2026');
    const delAnio = anual.body.meses.find((m) => m.periodo === PERIODO).honorarios.find((h) => h.id === f.id);
    assert.strictEqual(delAnio.cobros.length, 2);
    assert.strictEqual(delAnio.cantidad_cobros, 2);
  });

  test('30,000 en 3 cobros valen 10,000.00 cada uno; con 1 cobro el único toma todo el total', async () => {
    const f = await crear('administrador', { honorarios_total: '30000.00', cantidad_cobros: 3 });
    let ultimo;
    for (let i = 0; i < 3; i += 1) ultimo = await cobrar('administrador', f.id, { fecha: HOY });
    assert.deepStrictEqual(montos(ultimo.body.honorario), ['10000.00', '10000.00', '10000.00']);

    const g = await crear('administrador', { honorarios_total: '1234.56', cantidad_cobros: 1 });
    const unico = await cobrar('administrador', g.id, { fecha: HOY });
    assert.deepStrictEqual(montos(unico.body.honorario), ['1234.56']);
  });

  test('100.00 en 3 cobros: 33.33, 33.33 y 33.34 (el último toma el sobrante de centavos y todo suma exacto)', async () => {
    const f = await crear('administrador', { honorarios_total: '100.00', cantidad_cobros: 3 });
    let ultimo;
    for (let i = 0; i < 3; i += 1) ultimo = await cobrar('administrador', f.id, { fecha: HOY });
    assert.deepStrictEqual(montos(ultimo.body.honorario), ['33.33', '33.33', '33.34']);
    assert.strictEqual(ultimo.body.honorario.cobrado, '100.00');
    assert.strictEqual(await sumaGuardada(f.id), '100.00');
  });

  test('montoDeCobroEnCentavos: el saldo entre los cobros pendientes, truncado, y el último cobro toma todo el saldo', () => {
    // [saldo en centavos, cobros pendientes, monto esperado en centavos]. Misma tabla que la prueba del frontend.
    const casos = [
      [2000000, 2, 1000000],
      [2000000, 1, 2000000],
      [10000, 3, 3333],
      [6667, 2, 3333],
      [3334, 1, 3334],
      [3000000, 3, 1000000],
      [123456, 1, 123456],
      [1, 2, 0],
      [100, 12, 8],
      [99999999999, 7, 14285714285],
    ];
    for (const [saldo, pendientes, esperado] of casos) {
      assert.strictEqual(HonorarioModel.montoDeCobroEnCentavos(saldo, pendientes), esperado, `${saldo} entre ${pendientes}`);
    }
  });

  test('fecha posterior a hoy, irreal o ausente dan 400 sobre fecha y no guardan; hoy se acepta', async () => {
    const f = await filaDe20000(2);
    const casos = [{ fecha: MANANA }, { fecha: '2026-02-30' }, { fecha: '12-06-2026' }, { fecha: null }, {}];
    for (const cuerpo of casos) {
      const r = await cobrar('administrador', f.id, cuerpo);
      assert.strictEqual(r.statusCode, 400, JSON.stringify(cuerpo));
      assert.match(r.body.mensaje, / sobre el campo fecha: /, JSON.stringify(cuerpo));
    }
    assert.strictEqual(await sumaGuardada(f.id), '0.00');
    assert.strictEqual((await cobrar('administrador', f.id, { fecha: HOY })).statusCode, 201);
  });

  test('el monto ya no se captura: monto y cualquier otro campo extra dan 400 sobre ese campo, en el alta y en el PATCH del cobro', async () => {
    const f = await filaDe20000(2);
    const r = await cobrar('administrador', f.id, { fecha: HOY, monto: '100' });
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, / sobre el campo monto: /);
    const otro = await cobrar('administrador', f.id, { fecha: HOY, creado_por: 1 });
    assert.strictEqual(otro.statusCode, 400);
    assert.match(otro.body.mensaje, / sobre el campo creado_por: /);
    assert.strictEqual(await sumaGuardada(f.id), '0.00');

    const cobro = (await cobrar('administrador', f.id, { fecha: '2026-06-01' })).body.honorario.cobros[0];
    const ruta = `/honorarios/${f.id}/cobros/${cobro.id}`;
    const conMonto = await pedir('administrador', 'PATCH', ruta, { monto: '1' });
    assert.strictEqual(conMonto.statusCode, 400);
    assert.match(conMonto.body.mensaje, / sobre el campo monto: /);
    const conAmbos = await pedir('administrador', 'PATCH', ruta, { fecha: '2026-06-02', monto: '1' });
    assert.strictEqual(conAmbos.statusCode, 400);
    assert.strictEqual(await sumaGuardada(f.id), '10000.00');
  });

  test('editar un cobro solo cambia la fecha (el monto no se toca) y la fecha sigue sin poder ser futura', async () => {
    const f = await filaDe20000(2);
    const a = (await cobrar('administrador', f.id, { fecha: '2026-06-01' })).body.honorario.cobros[0];
    const ruta = `/honorarios/${f.id}/cobros/${a.id}`;
    const cambio = await pedir('administrador', 'PATCH', ruta, { fecha: '2026-06-05' });
    assert.strictEqual(cambio.statusCode, 200, JSON.stringify(cambio.body));
    assert.deepStrictEqual(cambio.body.honorario.cobros.map(({ id, fecha, monto }) => ({ id, fecha, monto })), [
      { id: a.id, fecha: '2026-06-05', monto: '10000.00' },
    ]);
    assert.strictEqual((await pedir('administrador', 'PATCH', ruta, { fecha: MANANA })).statusCode, 400);
    assert.strictEqual((await pedir('administrador', 'PATCH', ruta, { fecha: 'x' })).statusCode, 400);
    assert.strictEqual((await pedir('administrador', 'PATCH', ruta, {})).statusCode, 400);
    assert.strictEqual(await sumaGuardada(f.id), '10000.00');
  });

  test('solo se puede quitar el último cobro registrado (por fecha e id); los demás dan 400 y no cambian nada', async () => {
    const f = await filaDe20000(3);
    const uno = (await cobrar('administrador', f.id, { fecha: '2026-06-01' })).body.honorario.cobros[0];
    const dos = (await cobrar('administrador', f.id, { fecha: '2026-06-02' })).body.honorario.cobros.find((c) => c.id !== uno.id);
    const ruta = (cobro) => `/honorarios/${f.id}/cobros/${cobro.id}`;

    const noUltimo = await pedir('administrador', 'DELETE', ruta(uno));
    assert.strictEqual(noUltimo.statusCode, 400);
    assert.match(noUltimo.body.mensaje, /último cobro/);
    assert.strictEqual(await sumaGuardada(f.id), '13333.33');

    // Con las fechas cambiadas el «último» es otro: manda la fecha y, a igualdad, el id.
    await pedir('administrador', 'PATCH', ruta(uno), { fecha: '2026-06-09' });
    assert.strictEqual((await pedir('administrador', 'DELETE', ruta(dos))).statusCode, 400);
    const quitaUno = await pedir('administrador', 'DELETE', ruta(uno));
    assert.strictEqual(quitaUno.statusCode, 200, JSON.stringify(quitaUno.body));
    assert.strictEqual(quitaUno.body.honorario.cobros.length, 1);

    const quitaDos = await pedir('administrador', 'DELETE', ruta(dos));
    assert.strictEqual(quitaDos.statusCode, 200);
    assert.deepStrictEqual(quitaDos.body.honorario.cobros, []);
    assert.strictEqual(quitaDos.body.honorario.cobrado, '0.00');

    // Mismo día: el de id mayor es el último.
    const a = (await cobrar('administrador', f.id, { fecha: HOY })).body.honorario.cobros[0];
    const b = (await cobrar('administrador', f.id, { fecha: HOY })).body.honorario.cobros.find((c) => c.id !== a.id);
    assert.ok(b.id > a.id);
    assert.strictEqual((await pedir('administrador', 'DELETE', ruta(a))).statusCode, 400);
    assert.strictEqual((await pedir('administrador', 'DELETE', ruta(b))).statusCode, 200);
  });

  test('al quitar el último y registrar otro, el monto se recalcula con el saldo (sigue siendo la parte igual)', async () => {
    const f = await filaDe20000(2);
    await cobrar('administrador', f.id, { fecha: '2026-06-01' });
    const dos = (await cobrar('administrador', f.id, { fecha: '2026-06-02' })).body.honorario.cobros[1];
    await pedir('administrador', 'DELETE', `/honorarios/${f.id}/cobros/${dos.id}`);
    const otra = await cobrar('administrador', f.id, { fecha: '2026-06-03' });
    assert.deepStrictEqual(montos(otra.body.honorario), ['10000.00', '10000.00']);
  });

  test('un cobro que no existe o es de otro honorario da 404; ids no numéricos, 400; el honorario inexistente, 404', async () => {
    const f = await filaDe20000();
    const g = await filaDe20000();
    const ajeno = (await cobrar('administrador', g.id, { fecha: HOY })).body.honorario.cobros[0];
    for (const metodo of ['PATCH', 'DELETE']) {
      const cuerpo = metodo === 'PATCH' ? { fecha: HOY } : undefined;
      assert.strictEqual((await pedir('administrador', metodo, `/honorarios/${f.id}/cobros/${ajeno.id}`, cuerpo)).statusCode, 404);
      assert.strictEqual((await pedir('administrador', metodo, `/honorarios/${f.id}/cobros/${ID_INEXISTENTE}`, cuerpo)).statusCode, 404);
      assert.strictEqual((await pedir('administrador', metodo, `/honorarios/${f.id}/cobros/abc`, cuerpo)).statusCode, 400);
      assert.strictEqual((await pedir('administrador', metodo, `/honorarios/abc/cobros/${ajeno.id}`, cuerpo)).statusCode, 400);
    }
    assert.strictEqual((await cobrar('administrador', ID_INEXISTENTE, { fecha: HOY })).statusCode, 404);
    assert.strictEqual((await cobrar('administrador', 'abc', { fecha: HOY })).statusCode, 400);
    assert.strictEqual(await sumaGuardada(g.id), '10000.00', 'el cobro ajeno quedó intacto');
  });

  test('concurrencia: cinco cobros simultáneos en un honorario de 2 cobros dejan exactamente dos, de 10,000.00 (nunca pasa de N)', async () => {
    const f = await filaDe20000(2);
    const respuestas = await Promise.all(Array.from({ length: 5 }, () => cobrar('administrador', f.id, { fecha: HOY })));
    const codigos = respuestas.map((r) => r.statusCode).sort();
    assert.deepStrictEqual(codigos, [201, 201, 400, 400, 400]);
    assert.strictEqual(await sumaGuardada(f.id), '20000.00');
    const montosGuardados = (await query('SELECT monto FROM honorario_cobros WHERE honorario_id = ?', [f.id])).map((c) => String(c.monto));
    assert.deepStrictEqual(montosGuardados, ['10000.00', '10000.00']);
  });

  test('cambiar «cantidad_cobros»: no baja de lo registrado, no deja un esquema imposible y los montos ya registrados no se tocan', async () => {
    const f = await filaDe20000(2);
    await cobrar('administrador', f.id, { fecha: HOY });
    const rechazado = async (cuerpo, campo) => {
      const r = await editar('administrador', f.id, cuerpo);
      assert.strictEqual(r.statusCode, 400, JSON.stringify(cuerpo));
      assert.match(r.body.mensaje, new RegExp(` sobre el campo ${campo}: `), JSON.stringify(cuerpo));
    };
    // Con un cobro de dos registrado y 10,000 por cobrar: pasar a 1 cobro dejaría el saldo sin cobro donde cobrarlo.
    await rechazado({ cantidad_cobros: 1 }, 'cantidad_cobros');
    // El total no baja de lo cobrado; igualarlo con cobros pendientes deja un cobro de 0.00.
    await rechazado({ honorarios_total: '9999.99' }, 'honorarios_total');
    await rechazado({ honorarios_total: '10000.00' }, 'honorarios_total');
    const [intacta] = await query('SELECT honorarios_total, cantidad_cobros FROM honorarios WHERE id = ?', [f.id]);
    assert.strictEqual(String(intacta.honorarios_total), '20000.00');
    assert.strictEqual(intacta.cantidad_cobros, 2);

    // Subir N sí: el cobro registrado se conserva tal cual y el siguiente vale la parte de lo que falta.
    const sube = await editar('administrador', f.id, { cantidad_cobros: 4 });
    assert.strictEqual(sube.statusCode, 200, JSON.stringify(sube.body));
    assert.deepStrictEqual(montos(sube.body.honorario), ['10000.00']);
    const siguiente = await cobrar('administrador', f.id, { fecha: HOY });
    assert.deepStrictEqual(montos(siguiente.body.honorario), ['10000.00', '3333.33']);

    // Bajar total y N juntos hasta lo cobrado, con un cobro: cobrado completo y coherente.
    const g = await filaDe20000(2);
    await cobrar('administrador', g.id, { fecha: HOY });
    const junto = await editar('administrador', g.id, { cantidad_cobros: 1, honorarios_total: '10000.00' });
    assert.strictEqual(junto.statusCode, 200, JSON.stringify(junto.body));
    assert.strictEqual(junto.body.honorario.cobrado, '10000.00');
  });

  test('con todos los cobros registrados no se puede bajar «cantidad_cobros» ni subirla (quedaría un cobro sin saldo) ni subir el total', async () => {
    const f = await filaDe20000(2);
    await cobrar('administrador', f.id, { fecha: HOY });
    await cobrar('administrador', f.id, { fecha: HOY });
    for (const [cuerpo, campo] of [
      [{ cantidad_cobros: 1 }, 'cantidad_cobros'],
      [{ cantidad_cobros: 3 }, 'cantidad_cobros'],
      [{ honorarios_total: '25000.00' }, 'honorarios_total'],
      [{ honorarios_total: '19999.99' }, 'honorarios_total'],
    ]) {
      const r = await editar('administrador', f.id, cuerpo);
      assert.strictEqual(r.statusCode, 400, JSON.stringify(cuerpo));
      assert.match(r.body.mensaje, new RegExp(` sobre el campo ${campo}: `), JSON.stringify(cuerpo));
    }
    // Lo que no toca el total ni la cantidad se sigue pudiendo editar.
    const otros = await editar('administrador', f.id, { comentarios: 'zz_test_ nota' });
    assert.strictEqual(otros.statusCode, 200);
    // Quitar el último cobro devuelve la libertad de cambiar el esquema.
    const ultimo = (await pedir('administrador', 'GET', `/honorarios?periodo=${PERIODO}`)).body.honorarios.find((h) => h.id === f.id).cobros[1];
    await pedir('administrador', 'DELETE', `/honorarios/${f.id}/cobros/${ultimo.id}`);
    assert.strictEqual((await editar('administrador', f.id, { cantidad_cobros: 3 })).statusCode, 200);
  });

  test('permisos: administrador, administrativo y contador con edicion cobran; el resto recibe 403 y no cambia nada', async () => {
    const f = await filaDe20000(12);
    for (const quien of ['administrador', 'administrativo', 'contadorConEdicion']) {
      assert.strictEqual((await cobrar(quien, f.id, { fecha: HOY })).statusCode, 201, quien);
    }
    const [cobro] = await query('SELECT id FROM honorario_cobros WHERE honorario_id = ? ORDER BY id DESC LIMIT 1', [f.id]);
    for (const quien of ['contador', 'otroContador', 'auxiliar', 'recepcionista', 'sistema']) {
      const respuestas = [
        await cobrar(quien, f.id, { fecha: HOY }),
        await pedir(quien, 'PATCH', `/honorarios/${f.id}/cobros/${cobro.id}`, { fecha: HOY }),
        await pedir(quien, 'DELETE', `/honorarios/${f.id}/cobros/${cobro.id}`),
      ];
      assert.deepStrictEqual(respuestas.map((r) => r.statusCode), [403, 403, 403], quien);
    }
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM honorario_cobros WHERE honorario_id = ?', [f.id]);
    assert.strictEqual(Number(n), 3);

    await fijar('contadorConEdicion', 'lectura');
    try {
      assert.strictEqual((await cobrar('contadorConEdicion', f.id, { fecha: HOY })).statusCode, 403);
    } finally {
      await fijar('contadorConEdicion', 'edicion');
    }
    assert.strictEqual((await pedir('contador', 'GET', `/honorarios?periodo=${PERIODO}`)).statusCode, 403);
  });

  test('borrar el honorario borra sus cobros (cascada) y deja los de los demás', async () => {
    const f = await filaDe20000();
    const g = await filaDe20000();
    await cobrar('administrador', f.id, { fecha: HOY });
    await cobrar('administrador', f.id, { fecha: HOY });
    await cobrar('administrador', g.id, { fecha: HOY });
    const r = await pedir('administrador', 'DELETE', `/honorarios/${f.id}`);
    assert.strictEqual(r.statusCode, 200);
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM honorario_cobros WHERE honorario_id = ?', [f.id]);
    assert.strictEqual(Number(n), 0);
    assert.strictEqual(await sumaGuardada(g.id), '10000.00');
  });

  test('bitácora: agregar, editar la fecha y quitar un cobro quedan registrados con el honorario y el cobro', async () => {
    const f = await filaDe20000();
    const lineas = [];
    const restaurar = bitacora.configurarSalida((linea) => lineas.push(JSON.parse(linea)));
    let cobro;
    try {
      cobro = (await cobrar('administrador', f.id, { fecha: HOY })).body.honorario.cobros[0];
      await pedir('administrador', 'PATCH', `/honorarios/${f.id}/cobros/${cobro.id}`, { fecha: '2026-06-01' });
      await pedir('administrador', 'DELETE', `/honorarios/${f.id}/cobros/${cobro.id}`);
    } finally {
      restaurar();
    }
    const propias = lineas.filter((l) => l.evento.startsWith('honorario_cobro_'));
    assert.deepStrictEqual(propias.map((l) => l.evento), ['honorario_cobro_agregado', 'honorario_cobro_editado', 'honorario_cobro_quitado']);
    assert.ok(propias.every((l) => l.honorarioId === f.id && l.cobroId === cobro.id));
  });

  describe('migración de fecha_cobro_1 y fecha_cobro_2 a cobros', () => {
    const insertarVieja = async (total, fecha1, fecha2) =>
      (
        await query(
          `INSERT INTO honorarios (periodo, encargado_id, cliente_id, concepto, honorarios_total, fecha_cobro_1, fecha_cobro_2, creado_por)
           VALUES ('2026-06-01', ?, ?, 'zz_test_ fila vieja', ?, ?, ?, ?)`,
          [cuentas.contador.id, cliente.id, total, fecha1, fecha2, cuentas.administrador.id],
        )
      ).insertId;
    const cobrosDe = async (id) =>
      (await query("SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, monto FROM honorario_cobros WHERE honorario_id = ? ORDER BY fecha, id", [id])).map(
        (c) => ({ fecha: c.fecha, monto: String(c.monto) }),
      );

    test('dos fechas → dos cobros que suman exactamente el total (el primero redondea hacia abajo); una fecha → un cobro por el total; sin fechas → ninguno', async () => {
      const dos = await insertarVieja('100.01', '2026-05-01', '2026-05-20');
      const par = await insertarVieja('80000.00', '2026-05-02', '2026-05-21');
      const una = await insertarVieja('1500.50', '2026-05-03', null);
      const ninguna = await insertarVieja('900.00', null, null);
      const ids = [dos, par, una, ninguna];
      await migrarCobrosDeFechas(ids);
      assert.deepStrictEqual(await cobrosDe(dos), [
        { fecha: '2026-05-01', monto: '50.00' },
        { fecha: '2026-05-20', monto: '50.01' },
      ]);
      assert.deepStrictEqual(await cobrosDe(par), [
        { fecha: '2026-05-02', monto: '40000.00' },
        { fecha: '2026-05-21', monto: '40000.00' },
      ]);
      assert.deepStrictEqual(await cobrosDe(una), [{ fecha: '2026-05-03', monto: '1500.50' }]);
      assert.deepStrictEqual(await cobrosDe(ninguna), []);
      const lista = (await pedir('administrador', 'GET', `/honorarios?periodo=${PERIODO}`)).body.honorarios;
      assert.strictEqual(lista.find((h) => h.id === dos).cobrado, '100.01');
      assert.strictEqual(lista.find((h) => h.id === una).cobrado, '1500.50');
    });

    test('es idempotente: repetirla no duplica cobros, ni pisa lo que ya se cobró, ni corre en un arranque normal', async () => {
      const id = await insertarVieja('1000.00', '2026-05-04', '2026-05-22');
      await migrarCobrosDeFechas([id]);
      await migrarCobrosDeFechas([id]);
      assert.strictEqual((await cobrosDe(id)).length, 2);

      // Ya con cobros propios (capturados con la 113), la migración no agrega nada.
      const f = await insertarVieja('1000.00', '2026-05-04', '2026-05-22');
      await query('INSERT INTO honorario_cobros (honorario_id, fecha, monto, creado_por) VALUES (?, ?, ?, ?)', [f, '2026-06-01', '100.00', cuentas.administrador.id]);
      await migrarCobrosDeFechas([f]);
      assert.deepStrictEqual(await cobrosDe(f), [{ fecha: '2026-06-01', monto: '100.00' }]);

      // Un arranque normal (la tabla ya existe) no migra: un honorario con fechas viejas y sin cobros sigue sin ellos.
      const g = await insertarVieja('1000.00', '2026-05-04', null);
      await migrarHonorarios();
      await migrarHonorarios();
      assert.deepStrictEqual(await cobrosDe(g), []);
    });

    test('un total de un centavo con dos fechas deja un solo cobro (nunca uno de 0.00)', async () => {
      const id = await insertarVieja('0.01', '2026-05-04', '2026-05-22');
      await migrarCobrosDeFechas([id]);
      assert.deepStrictEqual(await cobrosDe(id), [{ fecha: '2026-05-22', monto: '0.01' }]);
    });
  });

  describe('migración de cantidad_cobros (114)', () => {
    const insertarConCobros = async (total, montosCobrados) => {
      const id = (
        await query(
          `INSERT INTO honorarios (periodo, encargado_id, cliente_id, concepto, honorarios_total, creado_por)
           VALUES ('2026-06-01', ?, ?, 'zz_test_ fila de la 113', ?, ?)`,
          [cuentas.contador.id, cliente.id, total, cuentas.administrador.id],
        )
      ).insertId;
      for (const [i, monto] of montosCobrados.entries()) {
        await query('INSERT INTO honorario_cobros (honorario_id, fecha, monto, creado_por) VALUES (?, ?, ?, ?)', [
          id,
          `2026-06-0${i + 1}`,
          monto,
          cuentas.administrador.id,
        ]);
      }
      return id;
    };
    const estadoDe = async (id) => {
      const [h] = await query('SELECT cantidad_cobros FROM honorarios WHERE id = ?', [id]);
      const cobros = (await query('SELECT monto FROM honorario_cobros WHERE honorario_id = ? ORDER BY id', [id])).map((c) => String(c.monto));
      return { cantidad: h.cantidad_cobros, cobros };
    };

    test('completos: N = cantidad de cobros (mínimo 1); parciales: cobros + 1 (mínimo 2); sin cobros: 1; los montos no se reescriben', async () => {
      const completoDos = await insertarConCobros('1000.00', ['300.00', '700.00']);
      const completoUno = await insertarConCobros('500.00', ['500.00']);
      const parcialUno = await insertarConCobros('1000.00', ['400.00']);
      const parcialDos = await insertarConCobros('1000.00', ['100.00', '250.50']);
      const sinCobros = await insertarConCobros('800.00', []);
      const ids = [completoDos, completoUno, parcialUno, parcialDos, sinCobros];
      await query(`UPDATE honorarios SET cantidad_cobros = 1 WHERE id IN (${ids.map(() => '?').join(', ')})`, ids);
      await asignarCantidadDeCobros(ids);
      assert.deepStrictEqual(await estadoDe(completoDos), { cantidad: 2, cobros: ['300.00', '700.00'] });
      assert.deepStrictEqual(await estadoDe(completoUno), { cantidad: 1, cobros: ['500.00'] });
      assert.deepStrictEqual(await estadoDe(parcialUno), { cantidad: 2, cobros: ['400.00'] });
      assert.deepStrictEqual(await estadoDe(parcialDos), { cantidad: 3, cobros: ['100.00', '250.50'] });
      assert.deepStrictEqual(await estadoDe(sinCobros), { cantidad: 1, cobros: [] });
      // El esquema resultante es coherente: el parcial puede cobrar su siguiente parte (lo que falta entre lo pendiente).
      const siguiente = await cobrar('administrador', parcialUno, { fecha: HOY });
      assert.strictEqual(siguiente.statusCode, 201, JSON.stringify(siguiente.body));
      assert.deepStrictEqual(montos(siguiente.body.honorario), ['400.00', '600.00']);
    });

    test('es idempotente y no corre en cada arranque: repetirla da lo mismo y migrarHonorarios no pisa una cantidad ya elegida', async () => {
      const id = await insertarConCobros('1000.00', ['400.00']);
      await query('UPDATE honorarios SET cantidad_cobros = 1 WHERE id = ?', [id]);
      await asignarCantidadDeCobros([id]);
      await asignarCantidadDeCobros([id]);
      assert.strictEqual((await estadoDe(id)).cantidad, 2);

      await query('UPDATE honorarios SET cantidad_cobros = 5 WHERE id = ?', [id]);
      await migrarHonorarios();
      await migrarHonorarios();
      assert.strictEqual((await estadoDe(id)).cantidad, 5, 'un arranque normal no recalcula la cantidad');
    });

    test('el tope de N es 12: un honorario con 13 cobros parciales queda en 12, igual que la validación de la API', async () => {
      const id = await insertarConCobros('1000.00', Array.from({ length: 9 }, () => '10.00'));
      for (let i = 0; i < 4; i += 1) {
        await query('INSERT INTO honorario_cobros (honorario_id, fecha, monto, creado_por) VALUES (?, ?, ?, ?)', [
          id,
          `2026-07-0${i + 1}`,
          '10.00',
          cuentas.administrador.id,
        ]);
      }
      await asignarCantidadDeCobros([id]);
      const estado = await estadoDe(id);
      assert.strictEqual(estado.cobros.length, 13, 'los cobros existentes no se tocan');
      assert.strictEqual(estado.cantidad, 12);
    });
  });

  describe('recuperación de la migración de la 113/114 tras un fallo a medias', () => {
    const defectoDeCantidad = async () =>
      (
        await query(
          "SELECT COLUMN_DEFAULT AS d FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'honorarios' AND COLUMN_NAME = 'cantidad_cobros'",
        )
      )[0].d;

    test('con la migración pendiente (tabla ya creada, sin migrar), el arranque migra las fechas y la cantidad una sola vez y sin duplicar', async () => {
      // Simula el proceso muerto a medias: la marca de «pendiente» es que `cantidad_cobros` aún tiene el defecto 0.
      const insertar = async (total, fecha1, fecha2) =>
        (
          await query(
            `INSERT INTO honorarios (periodo, encargado_id, cliente_id, concepto, honorarios_total, fecha_cobro_1, fecha_cobro_2, creado_por)
             VALUES ('2026-06-01', ?, ?, 'zz_test_ fila a medias', ?, ?, ?, ?)`,
            [cuentas.contador.id, cliente.id, total, fecha1, fecha2, cuentas.administrador.id],
          )
        ).insertId;
      // `migrarHonorarios` recalcula toda la tabla con el defecto en 0: se guarda el estado de los honorarios que no
      // son de prueba para devolverlos tal cual y no alterar datos reales de la base.
      const ajenos = await query("SELECT id, cantidad_cobros FROM honorarios WHERE concepto NOT LIKE 'zz\\_test\\_%'");
      const [{ ultimoCobro }] = await query('SELECT COALESCE(MAX(id), 0) AS ultimoCobro FROM honorario_cobros');
      try {
        await query('ALTER TABLE honorarios ALTER COLUMN cantidad_cobros SET DEFAULT 0');
        const dos = await insertar('1000.00', '2026-05-01', '2026-05-20');
        const una = await insertar('500.00', '2026-05-03', null);
        const sin = await insertar('900.00', null, null);
        await migrarHonorarios();
        await migrarHonorarios();
        const leer = async (id) => ({
          cobros: (await query('SELECT monto FROM honorario_cobros WHERE honorario_id = ? ORDER BY fecha', [id])).map((c) => String(c.monto)),
          cantidad: (await query('SELECT cantidad_cobros FROM honorarios WHERE id = ?', [id]))[0].cantidad_cobros,
        });
        assert.deepStrictEqual(await leer(dos), { cobros: ['500.00', '500.00'], cantidad: 2 });
        assert.deepStrictEqual(await leer(una), { cobros: ['500.00'], cantidad: 1 });
        assert.deepStrictEqual(await leer(sin), { cobros: [], cantidad: 1 });
        assert.strictEqual(String(await defectoDeCantidad()), '1', 'al terminar la migración el defecto vuelve a 1');
      } finally {
        await query('ALTER TABLE honorarios ALTER COLUMN cantidad_cobros SET DEFAULT 1');
        // Se quitan los cobros que la migración creó a honorarios ajenos y se restituye su cantidad original.
        const idsAjenos = ajenos.map((h) => h.id);
        const enLista = (ids) => ids.map(() => '?').join(', ');
        if (idsAjenos.length > 0) {
          await query(`DELETE FROM honorario_cobros WHERE id > ? AND honorario_id IN (${enLista(idsAjenos)})`, [ultimoCobro, ...idsAjenos]);
          for (const cantidad of new Set(ajenos.map((h) => h.cantidad_cobros))) {
            const ids = ajenos.filter((h) => h.cantidad_cobros === cantidad).map((h) => h.id);
            await query(`UPDATE honorarios SET cantidad_cobros = ? WHERE id IN (${enLista(ids)})`, [cantidad, ...ids]);
          }
        }
      }
    });
  });
});
