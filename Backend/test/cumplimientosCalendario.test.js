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
const { calcularFechaLimite, fechaLimiteDeCliente, mesDeTrabajo } = require('../src/utils/fechaLimiteCumplimiento');

/**
 * Rebanadas 178 y 179: cumplimientos sin terminar agrupados por día y obligación (ISR, IVA y retenciones en una sola
 * «Declaración mensual»), con sus clientes, para «Mi Calendario».
 * Requiere MariaDB (XAMPP, 3306), base `delgrow_merge`. Solo usa y borra datos `zz_test_`.
 */

const desplazar = (periodo, meses) => {
  const [anio, mes] = periodo.split('-').map(Number);
  const total = anio * 12 + (mes - 1) + meses;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
};
const ultimoDia = (mes) => new Date(Number(mes.slice(0, 4)), Number(mes.slice(5)), 0).getDate();

const TRABAJO = mesDeTrabajo();
const FUTURO = desplazar(TRABAJO, 3);
const PASADO = desplazar(TRABAJO, -4);
const ISR = 'Pagos Provisionales de ISR';
const IVA = 'Pagos Definitivos de IVA';
// Rebanada 187: la retención junta llega hasta noviembre de 2026; después se usa una de las separadas.
const RETENCIONES = TRABAJO >= '2026-12' ? 'Pagos Definitivos de IVA Retenciones' : 'Retenciones de ISR/IVA enteradas';
const DIOT = 'DIOT';
const DECLARACION = 'Declaración mensual';
const IMSS = 'Cuotas IMSS (SUA)';
const ISN = 'ISN (impuesto sobre nómina)';

let servidor;
const cuentas = {};
const tokens = {};
let catalogo;

const idDe = (nombre) => catalogo.find((o) => o.nombre === nombre).id;
const pedir = (quien, ruta) => peticion(servidor.puerto, 'GET', ruta, undefined, tokens[quien]);

/** Vencimientos del mes en que se entrega el periodo. */
async function calendarioDe(quien, periodo) {
  const mes = desplazar(periodo, 1);
  const r = await pedir(quien, `/cumplimientos/calendario?desde=${mes}-01&hasta=${mes}-${ultimoDia(mes)}`);
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  return r.body.vencimientos;
}

async function clienteCon(nombres, dueno = 'contador') {
  const cliente = await crearClienteDePrueba(cuentas[dueno].id);
  for (const nombre of nombres) {
    await query('INSERT INTO cliente_obligaciones (cliente_id, obligacion_id) VALUES (?, ?)', [cliente.id, idDe(nombre)]);
  }
  return cliente;
}

const guardar = (cliente, nombre, periodo, estado, fecha) =>
  query('INSERT INTO cumplimientos (cliente_id, obligacion_id, periodo, estado, fecha_limite) VALUES (?, ?, ?, ?, ?)', [
    cliente.id,
    idDe(nombre),
    periodo,
    estado,
    fecha,
  ]);

before(async () => {
  await prepararBaseDeDatos();
  const [base] = await query('SELECT DATABASE() AS base');
  assert.strictEqual(base.base, 'delgrow_merge', 'las pruebas solo corren contra delgrow_merge');
  servidor = await iniciarServidor();
  const roles = { administrador: 'administrador', contador: 'contador', otro: 'contador', auxiliar: 'auxiliar' };
  for (const [quien, rol] of Object.entries(roles)) {
    cuentas[quien] = await crearUsuarioDePrueba(rol);
    tokens[quien] = await iniciarSesion(servidor.puerto, cuentas[quien].correo, cuentas[quien].password);
  }
  catalogo = (await pedir('administrador', '/cumplimientos/obligaciones')).body.obligaciones;
});

afterEach(() => query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`));

after(async () => {
  await query(`DELETE FROM clientes WHERE nombre LIKE 'zz\\_test\\_cliente\\_%'`);
  await servidor.cerrar();
  await limpiarDatosDePrueba();
  await cerrarBaseDeDatos();
});

describe('GET /cumplimientos/calendario', () => {
  test('agrupa por obligación y día, con sus clientes por nombre y su RFC', async () => {
    const uno = await clienteCon([IMSS]);
    const dos = await clienteCon([IMSS]);
    await query("UPDATE clientes SET nombre = 'zz_test_cliente_b', rfc = 'ZZT010105AA1' WHERE id = ?", [uno.id]);
    await query("UPDATE clientes SET nombre = 'zz_test_cliente_a' WHERE id = ?", [dos.id]);
    assert.deepStrictEqual(await calendarioDe('contador', TRABAJO), [
      {
        fecha: calcularFechaLimite(TRABAJO, 17),
        periodo: TRABAJO,
        obligacion: IMSS,
        clientes: [
          { id: dos.id, nombre: 'zz_test_cliente_a', rfc: null, obligaciones: [IMSS] },
          { id: uno.id, nombre: 'zz_test_cliente_b', rfc: 'ZZT010105AA1', obligaciones: [IMSS] },
        ],
      },
    ]);
  });

  test('ISR, IVA y retenciones son una sola declaración que cuenta una vez a cada cliente; la DIOT va aparte', async () => {
    const completo = await clienteCon([RETENCIONES, DIOT, IVA, ISR]);
    const soloIva = await clienteCon([IVA]);
    const lista = await calendarioDe('contador', TRABAJO);
    assert.deepStrictEqual(lista.map((v) => [v.obligacion, v.clientes.length]), [[DECLARACION, 2], [DIOT, 1]]);
    const impuestosDe = (id) => lista[0].clientes.find((c) => c.id === id).obligaciones;
    assert.deepStrictEqual(impuestosDe(completo.id), [ISR, IVA, RETENCIONES]);
    assert.deepStrictEqual(impuestosDe(soloIva.id), [IVA]);
  });

  test('en la declaración solo salen los impuestos que faltan; terminados todos, el cliente se va', async () => {
    const cliente = await clienteCon([ISR, IVA]);
    const fecha = calcularFechaLimite(TRABAJO, 17);
    await guardar(cliente, ISR, TRABAJO, 'presentado', fecha);
    const [declaracion] = await calendarioDe('contador', TRABAJO);
    assert.deepStrictEqual(declaracion.clientes[0].obligaciones, [IVA]);
    await guardar(cliente, IVA, TRABAJO, 'pagado', fecha);
    assert.deepStrictEqual(await calendarioDe('contador', TRABAJO), []);
  });

  test('junta lo guardado con lo calculado, y un impuesto con otra fecha sale en su propio día', async () => {
    const cliente = await clienteCon([ISR, IVA, RETENCIONES]);
    const fecha = calcularFechaLimite(TRABAJO, 17);
    const otra = `${desplazar(TRABAJO, 1)}-25`;
    await guardar(cliente, ISR, TRABAJO, 'en_proceso', fecha);
    await guardar(cliente, IVA, TRABAJO, 'pendiente', otra);
    const lista = await calendarioDe('contador', TRABAJO);
    assert.deepStrictEqual(
      lista.map((v) => [v.obligacion, v.fecha, v.clientes.map((c) => c.obligaciones)]),
      [[DECLARACION, fecha, [[ISR, RETENCIONES]]], [DECLARACION, otra, [[IVA]]]],
    );
  });

  test('calcula los meses futuros y el mes de trabajo sin guardar nada', async () => {
    const cliente = await clienteCon([IMSS]);
    assert.strictEqual((await calendarioDe('contador', FUTURO))[0].fecha, calcularFechaLimite(FUTURO, 17));
    assert.strictEqual((await calendarioDe('contador', TRABAJO)).length, 1);
    assert.deepStrictEqual(await query('SELECT id FROM cumplimientos WHERE cliente_id = ?', [cliente.id]), []);
  });

  test('suma los días del RFC: la misma obligación sale en dos días', async () => {
    await clienteCon([ISR]);
    const conRfc = await clienteCon([ISR]);
    const rfc = 'ZZT010105AA1';
    await query('UPDATE clientes SET rfc = ? WHERE id = ?', [rfc, conRfc.id]);
    const fechas = (await calendarioDe('contador', FUTURO)).map((v) => v.fecha);
    const esperada = fechaLimiteDeCliente(FUTURO, { nombre: ISR, dia_limite: 17 }, { rfc, dictaminada: false });
    assert.deepStrictEqual(fechas, [calcularFechaLimite(FUTURO, 17), esperada]);
  });

  test('no inventa meses anteriores, pero sí muestra lo guardado sin terminar', async () => {
    const cliente = await clienteCon([IMSS, ISR]);
    assert.deepStrictEqual(await calendarioDe('contador', PASADO), []);
    const fecha = `${desplazar(PASADO, 1)}-20`;
    await guardar(cliente, IMSS, PASADO, 'en_proceso', fecha);
    const lista = await calendarioDe('contador', PASADO);
    assert.deepStrictEqual(lista.map((v) => [v.obligacion, v.fecha, v.periodo]), [[IMSS, fecha, PASADO]]);
  });

  test('la fecha capturada gana a la calculada, aunque caiga en otro mes', async () => {
    const cliente = await clienteCon([IMSS]);
    const otroMes = desplazar(TRABAJO, 3);
    await guardar(cliente, IMSS, TRABAJO, 'pendiente', `${otroMes}-09`);
    assert.deepStrictEqual(await calendarioDe('contador', TRABAJO), []);
    const enOtroMes = await calendarioDe('contador', desplazar(TRABAJO, 2));
    assert.ok(enOtroMes.some((v) => v.fecha === `${otroMes}-09` && v.periodo === TRABAJO));
  });

  test('lo guardado sin fecha límite y sin terminar sigue saliendo, con la fecha calculada', async () => {
    const cliente = await clienteCon([IMSS]);
    for (const periodo of [TRABAJO, FUTURO]) {
      await guardar(cliente, IMSS, periodo, 'en_proceso', null);
      assert.deepStrictEqual((await calendarioDe('contador', periodo)).map((v) => v.fecha), [calcularFechaLimite(periodo, 17)]);
    }
    await query("UPDATE cumplimientos SET estado = 'presentado' WHERE cliente_id = ?", [cliente.id]);
    assert.deepStrictEqual(await calendarioDe('contador', FUTURO), []);
  });

  test('los doce meses siguientes salen en su fecha, también al cambiar de año', async () => {
    await clienteCon([IMSS]);
    for (let i = 1; i <= 12; i += 1) {
      const periodo = desplazar(TRABAJO, i);
      const lista = await calendarioDe('contador', periodo);
      assert.deepStrictEqual(lista.map((v) => [v.periodo, v.fecha]), [[periodo, calcularFechaLimite(periodo, 17)]]);
    }
  });

  for (const estado of ['presentado', 'pagado', 'no_aplica']) {
    test(`lo que está en «${estado}» no sale`, async () => {
      const cliente = await clienteCon([IMSS]);
      await guardar(cliente, IMSS, TRABAJO, estado, calcularFechaLimite(TRABAJO, 17));
      assert.deepStrictEqual(await calendarioDe('contador', TRABAJO), []);
    });
  }

  test('sin día límite, cliente inactivo u obligación retirada al cliente no salen', async () => {
    await clienteCon([ISN]);
    const inactivo = await clienteCon([IMSS]);
    await query('UPDATE clientes SET activo = 0 WHERE id = ?', [inactivo.id]);
    const retirada = await clienteCon([]);
    await guardar(retirada, IMSS, TRABAJO, 'pendiente', calcularFechaLimite(TRABAJO, 17));
    assert.deepStrictEqual(await calendarioDe('contador', TRABAJO), []);
  });

  test('un cliente anual solo sale en su mes de entrega, en su fecha', async () => {
    const cliente = await clienteCon([IMSS]);
    const entrega = desplazar(FUTURO, 1);
    await query('UPDATE clientes SET anual_mes = ?, anual_dia = 9 WHERE id = ?', [Number(entrega.slice(5)), cliente.id]);
    assert.deepStrictEqual((await calendarioDe('contador', FUTURO)).map((v) => v.fecha), [`${entrega}-09`]);
    assert.deepStrictEqual(await calendarioDe('contador', desplazar(FUTURO, 1)), []);
  });

  test('respeta los dos extremos del rango', async () => {
    await clienteCon([IMSS]);
    const fecha = calcularFechaLimite(FUTURO, 17);
    const [anio, mes, dia] = fecha.split('-').map(Number);
    const vecino = (d) => `${anio}-${String(mes).padStart(2, '0')}-${String(dia + d).padStart(2, '0')}`;
    const cuantos = async (desde, hasta) =>
      (await pedir('contador', `/cumplimientos/calendario?desde=${desde}&hasta=${hasta}`)).body.vencimientos.length;
    assert.strictEqual(await cuantos(fecha, fecha), 1);
    assert.strictEqual(await cuantos(vecino(-3), vecino(-1)), 0);
    assert.strictEqual(await cuantos(vecino(1), vecino(3)), 0);
  });
});

describe('alcance y permisos', () => {
  test('un contador no ve los clientes de otro; el administrador ve los de ambos', async () => {
    await clienteCon([IMSS], 'contador');
    await clienteCon([IMSS], 'otro');
    assert.strictEqual((await calendarioDe('contador', FUTURO))[0].clientes.length, 1);
    assert.strictEqual((await calendarioDe('otro', FUTURO))[0].clientes.length, 1);
    const todos = (await calendarioDe('administrador', FUTURO)).find((v) => v.obligacion === IMSS);
    assert.ok(todos.clientes.length >= 2);
  });

  test('el auxiliar recibe 403 y, con la excepción, solo su alcance', async () => {
    const ruta = `/cumplimientos/calendario?desde=${FUTURO}-01&hasta=${FUTURO}-02`;
    assert.strictEqual((await pedir('auxiliar', ruta)).statusCode, 403);
    await clienteCon([IMSS], 'contador');
    await query("INSERT INTO usuario_permisos (usuario_id, modulo, seccion, nivel) VALUES (?, 'seguimiento', 'cumplimientos', 'lectura')", [
      cuentas.auxiliar.id,
    ]);
    assert.deepStrictEqual(await calendarioDe('auxiliar', FUTURO), []);
    await clienteCon([IMSS], 'auxiliar');
    assert.strictEqual((await calendarioDe('auxiliar', FUTURO))[0].clientes.length, 1);
  });

  test('un rango ausente, al revés o que no existe da 400', async () => {
    for (const consulta of ['', '?desde=2026-02-10&hasta=2026-02-01', '?desde=2026-02-30&hasta=2026-03-01']) {
      const r = await pedir('contador', `/cumplimientos/calendario${consulta}`);
      assert.strictEqual(r.statusCode, 400, consulta);
      assert.match(r.body.mensaje, /rango de fechas/);
    }
  });
});
