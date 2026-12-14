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
const { nivelPorOmision, puedeRecibirSeccion } = require('../src/config/permisos');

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
    participacion_encargado: '15000.00',
    participacion_equipo: '0',
    participacion_alex: '65000.00',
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
    for (const monto of ['honorarios_total', 'participacion_encargado', 'participacion_equipo', 'participacion_alex']) {
      assert.strictEqual(porNombre[monto]?.tipo, 'decimal(12,2)', monto);
    }
    assert.strictEqual(porNombre.minutos_trabajo?.nulo, 'YES');
    assert.strictEqual(porNombre.fecha_cobro?.nulo, 'YES');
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
        participacion_equipo: '5000.00',
        fecha_cobro: '2026-06-12',
        minutos_trabajo: 450,
      });
      assert.strictEqual(editada.statusCode, 200, JSON.stringify(editada.body));
      assert.strictEqual(editada.body.honorario.concepto, 'zz_test_ concepto nuevo');
      assert.strictEqual(editada.body.honorario.honorarios_total, '90000.00');
      assert.strictEqual(editada.body.honorario.fecha_cobro, '2026-06-12');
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

  test('los montos se guardan exactos y se devuelven con dos decimales', async () => {
    const f = await crear('administrador', {
      honorarios_total: '80000.30',
      participacion_encargado: '80000.10',
      participacion_equipo: 0.2,
      participacion_alex: '0',
    });
    assert.strictEqual(f.honorarios_total, '80000.30');
    assert.strictEqual(f.participacion_encargado, '80000.10');
    assert.strictEqual(f.participacion_equipo, '0.20');
    assert.strictEqual(f.participacion_alex, '0.00');
    const [dato] = await query('SELECT honorarios_total, participacion_equipo FROM honorarios WHERE id = ?', [f.id]);
    assert.strictEqual(dato.honorarios_total, '80000.30');
    assert.strictEqual(dato.participacion_equipo, '0.20');
  });

  test('las participaciones omitidas valen 0 y el periodo se guarda como primer día del mes', async () => {
    const f = await crear('administrador', { participacion_encargado: undefined, participacion_equipo: undefined, participacion_alex: undefined });
    assert.strictEqual(f.participacion_alex, '0.00');
    assert.strictEqual(f.periodo, '2026-06-01');
    assert.strictEqual(f.minutos_trabajo, null);
    assert.strictEqual(f.fecha_cobro, null);
    assert.strictEqual(f.caso_id, null);
  });

  test('la suma de las participaciones puede igualar el total pero no pasarlo (400)', async () => {
    await crear('administrador', { honorarios_total: '100.00', participacion_encargado: '40.00', participacion_equipo: '30.00', participacion_alex: '30.00' });
    const r = await pedir('administrador', 'POST', '/honorarios', fila({ honorarios_total: '100.00', participacion_encargado: '40.00', participacion_equipo: '30.00', participacion_alex: '30.01' }));
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.mensaje, /participaci/);
  });

  test('editar una fila revalida con los valores que ya tenía (bajar el total por debajo de la suma da 400)', async () => {
    const f = await crear('administrador', {});
    const r = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { honorarios_total: '1000.00' });
    assert.strictEqual(r.statusCode, 400);
    const [dato] = await query('SELECT honorarios_total FROM honorarios WHERE id = ?', [f.id]);
    assert.strictEqual(dato.honorarios_total, '80000.00');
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
      ['participacion_alex', { participacion_alex: '-0.01' }],
      ['participacion_equipo', { participacion_equipo: 'mucho' }],
      ['minutos_trabajo', { minutos_trabajo: -5 }],
      ['minutos_trabajo', { minutos_trabajo: 2.5 }],
      ['encargado_id', { encargado_id: cuentas.auxiliar.id }],
      ['encargado_id', { encargado_id: cuentas.administrativo.id }],
      ['encargado_id', { encargado_id: ID_INEXISTENTE }],
      ['encargado_id', { encargado_id: undefined }],
      ['cliente_id', { cliente_id: ID_INEXISTENTE }],
      ['cliente_id', { cliente_id: clienteInactivo.id }],
      ['cliente_id', { cliente_id: undefined }],
      ['fecha_cobro', { fecha_cobro: '2026-02-30' }],
      ['fecha_cobro', { fecha_cobro: '12-06-2026' }],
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

  test('la fecha de cobro y los minutos aceptan null (por cobrar, sin tiempo)', async () => {
    const f = await crear('administrador', { fecha_cobro: '2026-06-15', minutos_trabajo: 60 });
    const r = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { fecha_cobro: null, minutos_trabajo: null });
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.honorario.fecha_cobro, null);
    assert.strictEqual(r.body.honorario.minutos_trabajo, null);
  });

  test('una fecha de cobro posterior a hoy da 400 en alta y edición; hoy se acepta', async () => {
    const aTexto = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const hoy = new Date();
    const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
    const [{ antes }] = await query('SELECT COUNT(*) AS antes FROM honorarios');

    const altaFutura = await pedir('administrador', 'POST', '/honorarios', fila({ fecha_cobro: aTexto(manana) }));
    assert.strictEqual(altaFutura.statusCode, 400);
    assert.match(altaFutura.body.mensaje, / sobre [^:]*fecha_cobro[^:]*: /);
    const [{ despues }] = await query('SELECT COUNT(*) AS despues FROM honorarios');
    assert.strictEqual(Number(despues), Number(antes));

    const altaHoy = await crear('administrador', { fecha_cobro: aTexto(hoy) });
    assert.strictEqual(altaHoy.fecha_cobro, aTexto(hoy));

    const f = await crear('administrador', {});
    const edicionFutura = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { fecha_cobro: aTexto(manana) });
    assert.strictEqual(edicionFutura.statusCode, 400);
    assert.match(edicionFutura.body.mensaje, / sobre [^:]*fecha_cobro[^:]*: /);
    const [dato] = await query('SELECT fecha_cobro FROM honorarios WHERE id = ?', [f.id]);
    assert.strictEqual(dato.fecha_cobro, null);

    const edicionHoy = await pedir('administrador', 'PATCH', `/honorarios/${f.id}`, { fecha_cobro: aTexto(hoy) });
    assert.strictEqual(edicionHoy.statusCode, 200);
    assert.strictEqual(edicionHoy.body.honorario.fecha_cobro, aTexto(hoy));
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
      participacion_encargado: '15000.10',
      participacion_equipo: '0',
      participacion_alex: '65000.00',
      minutos_trabajo: 480,
      caso_id: casoDelCliente,
    });
    const b = await crear('administrador', {
      encargado_id: cuentas.otroContador.id,
      cliente_id: otroCliente.id,
      honorarios_total: '0.20',
      participacion_encargado: '0.10',
      participacion_equipo: '0.10',
      participacion_alex: '0',
      minutos_trabajo: 30,
    });
    await crear('administrador', { periodo: OTRO_PERIODO, honorarios_total: '999.00', participacion_encargado: '0', participacion_alex: '0' });

    const r = await pedir('administrador', 'GET', `/honorarios?periodo=${PERIODO}`);
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.periodo, '2026-06');
    assert.deepStrictEqual(r.body.honorarios.map((h) => h.id), [a.id, b.id]);
    assert.deepStrictEqual(r.body.totales, {
      honorarios_total: '80000.30',
      participacion_encargado: '15000.20',
      participacion_equipo: '0.10',
      participacion_alex: '65000.00',
      minutos_trabajo: 510,
    });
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
    await crear('administrador', { periodo: `${ANIO}-03`, honorarios_total: '0.10', participacion_encargado: '0', participacion_alex: '0', minutos_trabajo: 10 });
    await crear('administrador', { periodo: `${ANIO}-03`, honorarios_total: '0.20', participacion_encargado: '0.10', participacion_alex: '0', minutos_trabajo: 20 });
    await crear('administrador', { periodo: `${ANIO}-11`, honorarios_total: '5.05', participacion_encargado: '0', participacion_alex: '0' });
    await crear('administrador', { periodo: '2030-12', honorarios_total: '999.00', participacion_encargado: '0', participacion_alex: '0' });
    await crear('administrador', { periodo: '2032-01', honorarios_total: '888.00', participacion_encargado: '0', participacion_alex: '0' });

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
      minutos_trabajo: 30,
    });
    const vacio = r.body.meses[0];
    assert.deepStrictEqual(vacio.honorarios, []);
    assert.deepStrictEqual(vacio.totales, {
      honorarios_total: '0.00',
      participacion_encargado: '0.00',
      participacion_equipo: '0.00',
      participacion_alex: '0.00',
      minutos_trabajo: 0,
    });
    assert.strictEqual(r.body.meses[10].honorarios.length, 1);
    assert.deepStrictEqual(r.body.totales, {
      honorarios_total: '5.35',
      participacion_encargado: '0.10',
      participacion_equipo: '0.00',
      participacion_alex: '0.00',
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
      assert.deepStrictEqual(Object.keys(clientes.body.clientes[0]).sort(), ['clave', 'id', 'nombre']);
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
