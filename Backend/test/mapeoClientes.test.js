const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearCasoDePrueba,
  crearClienteDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const AuxiliarModel = require('../src/models/AuxiliarModel');
const AuditoriaModel = require('../src/models/AuditoriaModel');
const CaseModel = require('../src/models/CaseModel');
const { agregarContador } = require('../src/models/ClienteContadorModel');
const bitacora = require('../src/utils/bitacoraSeguridad');

/**
 * Rebanada 63c (backend): mapeo asistido. Cada quien liga lo suyo: casos sin `cliente_id` (contador y auxiliar,
 * `contador_id` = la cuenta) y auditorías sin `cliente_id` (administrador y contador, `CreadoPor` = la cuenta),
 * con sugerencias entre los clientes que la persona puede elegir. Ligar pone solo `cliente_id`, no cambia el texto.
 * Más las limpiezas de la 63b-2. Datos `zz_test_`.
 */

const SUFIJO = Date.now().toString(36);
const EXPEDIENTE = `ZZ-MAPEO-${SUFIJO}`;
const ID_INEXISTENTE = 2000000000;

let servidor;
const cuentas = {};
const tokens = {};
const clientes = {};
const eventosDeBitacora = [];
let restaurarBitacora;

const api = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

/** Crea un cliente `zz_test_` con un nombre elegido (para probar sugerencias) y lo pone en la cartera de una cuenta. */
async function crearClienteConNombre(nombre, usuarioId = null) {
  const insertado = await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, 1, NOW())', [nombre]);
  if (usuarioId !== null) await agregarContador(insertado.insertId, usuarioId);
  return { id: insertado.insertId, nombre };
}

/** Crea una auditoría «antigua» (solo texto, sin `cliente_id`) hecha por `creadoPor` y asignada a `contadores`. */
function crearAuditoriaAntigua(cliente, creadoPor, contadores) {
  return AuditoriaModel.create(
    {
      cliente,
      no_expediente: EXPEDIENTE,
      dependencia: 'Dependencia de prueba',
      tipo_auditoria: 'Fiscal',
      estatal: false,
      periodo_inicio: '2030-01-01',
      periodo_final: '2030-06-30',
      fecha_inicio: '2030-07-01',
      fecha_vencimiento: '2030-08-01',
    },
    contadores,
    creadoPor
  );
}

const filaDe = async (tabla, id) =>
  (await query(tabla === 'casos' ? 'SELECT * FROM casos WHERE id = ?' : 'SELECT * FROM auditorias WHERE IdAuditoria = ?', [id]))[0];

function assertErrorDeCliente(respuesta) {
  assert.strictEqual(respuesta.statusCode, 400, JSON.stringify(respuesta.body));
  assert.match(respuesta.body.mensaje, /sobre cliente:/);
}

describe('rebanada 63c: mapeo asistido de casos y auditorías', () => {
  const casos = {};
  const auditorias = {};

  before(async () => {
    await prepararBaseDeDatos();
    for (const [llave, rol] of [
      ['admin', 'administrador'],
      ['admin2', 'administrador'],
      ['contador', 'contador'],
      ['contador2', 'contador'],
      ['auxiliar', 'auxiliar'],
      ['recepcion', 'recepcionista'],
      ['sistema', 'usuarios_de_sistema'],
    ]) {
      cuentas[llave] = await crearUsuarioDePrueba(rol);
    }
    await AuxiliarModel.asignarAuxiliar(cuentas.contador.id, cuentas.auxiliar.id);
    clientes.aurora = await crearClienteConNombre('zz_test_ Ñandú Aurora Café', cuentas.contador.id);
    clientes.auroraAjena = await crearClienteConNombre('zz_test_ Ñandú Aurora Café Sur', cuentas.contador2.id);
    clientes.delAuxiliar = await crearClienteConNombre('zz_test_ Molinos Rivera', cuentas.auxiliar.id);
    clientes.otro = await crearClienteDePrueba(cuentas.contador.id);
    clientes.inactivo = await crearClienteDePrueba(cuentas.contador.id, { activo: false });
    clientes.libre = await crearClienteDePrueba();

    casos.sinCliente = await crearCasoDePrueba(cuentas.contador.id, { cliente: 'ZZ_TEST_  ñandu aurora CAFE ' });
    casos.sinParecido = await crearCasoDePrueba(cuentas.contador.id, { cliente: 'zz_test_ Xylofonos Inexistentes' });
    casos.yaLigado = await crearCasoDePrueba(cuentas.contador.id, { cliente: 'zz_test_ Ya ligado' });
    await query('UPDATE casos SET cliente_id = ? WHERE id = ?', [clientes.otro.id, casos.yaLigado]);
    casos.delAuxiliar = await crearCasoDePrueba(cuentas.auxiliar.id, { cliente: 'zz_test_ molinos RIVERA' });
    casos.delContador2 = await crearCasoDePrueba(cuentas.contador2.id, { cliente: 'zz_test_ Caso del otro contador' });

    auditorias.admin = await crearAuditoriaAntigua('zz_test_ ñandu aurora cafe', cuentas.admin.id, [cuentas.contador.id]);
    auditorias.contador = await crearAuditoriaAntigua('zz_test_ Auditoria del contador', cuentas.contador.id, [cuentas.contador.id]);
    auditorias.ligada = await crearAuditoriaAntigua('zz_test_ Auditoria ligada', cuentas.contador.id, [cuentas.contador.id]);
    await query('UPDATE auditorias SET cliente_id = ? WHERE IdAuditoria = ?', [clientes.otro.id, auditorias.ligada]);

    restaurarBitacora = bitacora.configurarSalida((linea) => eventosDeBitacora.push(JSON.parse(linea)));
    servidor = await iniciarServidor();
    for (const llave of Object.keys(cuentas)) {
      tokens[llave] = await iniciarSesion(servidor.puerto, cuentas[llave].correo, cuentas[llave].password);
    }
  });

  after(async () => {
    restaurarBitacora();
    await servidor.cerrar();
    const idsCuentas = Object.values(cuentas).map((cuenta) => cuenta.id);
    const marcas = idsCuentas.map(() => '?').join(', ');
    await query(`DELETE FROM casos WHERE contador_id IN (${marcas})`, idsCuentas);
    await query('DELETE FROM aud_conta WHERE IdAuditoria IN (SELECT IdAuditoria FROM auditorias WHERE No_Expediente = ?)', [EXPEDIENTE]);
    await query('DELETE FROM auditorias WHERE No_Expediente = ?', [EXPEDIENTE]);
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  describe('GET /casos/sin-cliente', () => {
    test('el contador ve solo sus casos sin cliente del catálogo, con su texto y sugerencias', async () => {
      const r = await api('contador', 'GET', '/casos/sin-cliente');
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      const idsLista = r.body.casos.map((caso) => caso.id).sort((a, b) => a - b);
      assert.deepStrictEqual(idsLista, [casos.sinCliente, casos.sinParecido].sort((a, b) => a - b));
      const fila = r.body.casos.find((caso) => caso.id === casos.sinCliente);
      assert.strictEqual(fila.cliente, 'ZZ_TEST_  ñandu aurora CAFE ', 'devuelve el texto tal como está guardado');
      assert.strictEqual(fila.sugerencias[0].id, clientes.aurora.id, 'la mejor sugerencia es la coincidencia por palabras sin acentos');
      assert.deepStrictEqual(Object.keys(fila.sugerencias[0]).sort(), ['clave', 'id', 'nombre']);
    });

    test('solo sugiere clientes que la persona puede elegir y nunca más de tres', async () => {
      const r = await api('contador', 'GET', '/casos/sin-cliente');
      for (const caso of r.body.casos) {
        assert.ok(caso.sugerencias.length <= 3);
        const sugeridos = caso.sugerencias.map((cliente) => cliente.id);
        for (const fuera of [clientes.auroraAjena, clientes.inactivo, clientes.libre, clientes.delAuxiliar]) {
          assert.ok(!sugeridos.includes(fuera.id), `no debe sugerir ${fuera.nombre}`);
        }
      }
      const sinParecido = r.body.casos.find((caso) => caso.id === casos.sinParecido);
      assert.deepStrictEqual(sinParecido.sugerencias, []);
    });

    test('el auxiliar ve solo los suyos y sugiere entre su cartera y la de su contador', async () => {
      const r = await api('auxiliar', 'GET', '/casos/sin-cliente');
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.deepStrictEqual(r.body.casos.map((caso) => caso.id), [casos.delAuxiliar]);
      assert.strictEqual(r.body.casos[0].sugerencias[0].id, clientes.delAuxiliar.id);
    });

    test('administrador, Sistemas y recepcionista reciben 403 y sin sesión 401', async () => {
      for (const quien of ['admin', 'sistema', 'recepcion']) {
        assert.strictEqual((await api(quien, 'GET', '/casos/sin-cliente')).statusCode, 403, quien);
      }
      assert.strictEqual((await peticion(servidor.puerto, 'GET', '/casos/sin-cliente')).statusCode, 401);
    });
  });

  describe('PUT /casos/:id/cliente', () => {
    test('el dueño liga su caso: solo cambia cliente_id, el texto queda igual y se registra en la bitácora', async () => {
      const antes = await filaDe('casos', casos.sinCliente);
      eventosDeBitacora.length = 0;
      const r = await api('contador', 'PUT', `/casos/${casos.sinCliente}/cliente`, { cliente_id: clientes.aurora.id });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      const despues = await filaDe('casos', casos.sinCliente);
      assert.strictEqual(despues.cliente_id, clientes.aurora.id);
      assert.strictEqual(despues.cliente, antes.cliente, 'no cambia el texto');
      assert.strictEqual(despues.actualizado_en.getTime(), antes.actualizado_en.getTime(), 'no toca la fecha de actualización');
      const evento = eventosDeBitacora.find((e) => e.evento === 'caso_ligado_a_cliente');
      assert.ok(evento, 'queda en la bitácora');
      assert.strictEqual(String(evento.usuarioId), String(cuentas.contador.id));
      assert.strictEqual(evento.tabla, 'casos');
      assert.strictEqual(evento.registroId, casos.sinCliente);
      assert.strictEqual(evento.clienteId, clientes.aurora.id);
      const lista = await api('contador', 'GET', '/casos/sin-cliente');
      assert.ok(!lista.body.casos.some((caso) => caso.id === casos.sinCliente), 'ya no aparece como pendiente');
    });

    test('el auxiliar liga el suyo con un cliente de la cartera de su contador', async () => {
      const r = await api('auxiliar', 'PUT', `/casos/${casos.delAuxiliar}/cliente`, { cliente_id: clientes.aurora.id });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.strictEqual((await filaDe('casos', casos.delAuxiliar)).cliente_id, clientes.aurora.id);
    });

    test('un caso ya ligado da 409 y no se cambia', async () => {
      const r = await api('contador', 'PUT', `/casos/${casos.yaLigado}/cliente`, { cliente_id: clientes.aurora.id });
      assert.strictEqual(r.statusCode, 409, JSON.stringify(r.body));
      assert.strictEqual((await filaDe('casos', casos.yaLigado)).cliente_id, clientes.otro.id);
    });

    test('nadie liga el caso de otra persona: 403 y nada cambia', async () => {
      for (const [quien, caso] of [
        ['contador', casos.delContador2],
        ['auxiliar', casos.sinParecido],
        ['contador2', casos.sinParecido],
      ]) {
        const r = await api(quien, 'PUT', `/casos/${caso}/cliente`, { cliente_id: clientes.auroraAjena.id });
        assert.strictEqual(r.statusCode, 403, `${quien}: ${JSON.stringify(r.body)}`);
        assert.strictEqual((await filaDe('casos', caso)).cliente_id, null);
      }
    });

    test('cliente inexistente, inactivo, ajeno a la cartera o ausente da 400 sobre cliente', async () => {
      for (const cuerpo of [
        { cliente_id: ID_INEXISTENTE },
        { cliente_id: clientes.inactivo.id },
        { cliente_id: clientes.auroraAjena.id },
        { cliente_id: clientes.libre.id },
        { cliente_id: 'texto' },
        { cliente_id: null },
        {},
      ]) {
        assertErrorDeCliente(await api('contador', 'PUT', `/casos/${casos.sinParecido}/cliente`, cuerpo));
      }
      assert.strictEqual((await filaDe('casos', casos.sinParecido)).cliente_id, null);
    });

    test('un id inexistente da 404 y uno mal escrito, 400', async () => {
      assert.strictEqual((await api('contador', 'PUT', `/casos/${ID_INEXISTENTE}/cliente`, { cliente_id: clientes.aurora.id })).statusCode, 404);
      assert.strictEqual((await api('contador', 'PUT', '/casos/abc/cliente', { cliente_id: clientes.aurora.id })).statusCode, 400);
    });

    test('administrador, Sistemas y recepcionista reciben 403', async () => {
      for (const quien of ['admin', 'sistema', 'recepcion']) {
        const r = await api(quien, 'PUT', `/casos/${casos.sinParecido}/cliente`, { cliente_id: clientes.aurora.id });
        assert.strictEqual(r.statusCode, 403, quien);
      }
    });
  });

  describe('GET /auditorias/sin-cliente', () => {
    test('el administrador ve solo las que creó él, con su texto y sugerencias', async () => {
      const r = await api('admin', 'GET', '/auditorias/sin-cliente');
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      const mias = r.body.auditorias.filter((fila) => fila.no_expediente === EXPEDIENTE);
      assert.deepStrictEqual(mias.map((fila) => fila.id), [auditorias.admin]);
      assert.strictEqual(mias[0].cliente, 'zz_test_ ñandu aurora cafe');
      assert.ok(Array.isArray(mias[0].sugerencias));
      assert.ok(mias[0].sugerencias.length >= 1, 'el administrador elige de todo el catálogo');
    });

    test('el contador ve solo las que creó, no las asignadas por otros ni las ya ligadas', async () => {
      const r = await api('contador', 'GET', '/auditorias/sin-cliente');
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.deepStrictEqual(r.body.auditorias.map((fila) => fila.id), [auditorias.contador]);
    });

    test('auxiliar, Sistemas y recepcionista reciben 403', async () => {
      for (const quien of ['auxiliar', 'sistema', 'recepcion']) {
        assert.strictEqual((await api(quien, 'GET', '/auditorias/sin-cliente')).statusCode, 403, quien);
      }
    });
  });

  describe('PUT /auditorias/:id/cliente', () => {
    test('quien la creó la liga: solo cambia cliente_id, el texto queda igual y se registra en la bitácora', async () => {
      eventosDeBitacora.length = 0;
      const r = await api('contador', 'PUT', `/auditorias/${auditorias.contador}/cliente`, { cliente_id: clientes.aurora.id });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      const fila = await filaDe('auditorias', auditorias.contador);
      assert.strictEqual(fila.cliente_id, clientes.aurora.id);
      assert.strictEqual(fila.Cliente, 'zz_test_ Auditoria del contador');
      const evento = eventosDeBitacora.find((e) => e.evento === 'auditoria_ligada_a_cliente');
      assert.ok(evento, 'queda en la bitácora');
      assert.strictEqual(evento.tabla, 'auditorias');
      assert.strictEqual(evento.registroId, auditorias.contador);
      assert.strictEqual(evento.clienteId, clientes.aurora.id);
    });

    test('el administrador liga la suya con cualquier cliente activo del catálogo', async () => {
      const r = await api('admin', 'PUT', `/auditorias/${auditorias.admin}/cliente`, { cliente_id: clientes.libre.id });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.strictEqual((await filaDe('auditorias', auditorias.admin)).cliente_id, clientes.libre.id);
    });

    test('una ya ligada da 409', async () => {
      const r = await api('contador', 'PUT', `/auditorias/${auditorias.ligada}/cliente`, { cliente_id: clientes.aurora.id });
      assert.strictEqual(r.statusCode, 409, JSON.stringify(r.body));
      assert.strictEqual((await filaDe('auditorias', auditorias.ligada)).cliente_id, clientes.otro.id);
    });

    test('quien no la creó recibe 403, aunque esté asignado o sea administrador', async () => {
      const otra = await crearAuditoriaAntigua('zz_test_ Ajena', cuentas.contador2.id, [cuentas.contador2.id, cuentas.contador.id]);
      for (const quien of ['contador', 'admin', 'admin2']) {
        const r = await api(quien, 'PUT', `/auditorias/${otra}/cliente`, { cliente_id: clientes.otro.id });
        assert.strictEqual(r.statusCode, 403, `${quien}: ${JSON.stringify(r.body)}`);
      }
      assert.strictEqual((await filaDe('auditorias', otra)).cliente_id, null);
    });

    test('cliente fuera de lo elegible o ausente da 400 sobre cliente; id inexistente da 404', async () => {
      const propia = await crearAuditoriaAntigua('zz_test_ Propia', cuentas.contador.id, [cuentas.contador.id]);
      for (const cuerpo of [{ cliente_id: ID_INEXISTENTE }, { cliente_id: clientes.inactivo.id }, { cliente_id: clientes.auroraAjena.id }, {}]) {
        assertErrorDeCliente(await api('contador', 'PUT', `/auditorias/${propia}/cliente`, cuerpo));
      }
      assert.strictEqual((await filaDe('auditorias', propia)).cliente_id, null);
      assert.strictEqual((await api('contador', 'PUT', `/auditorias/${ID_INEXISTENTE}/cliente`, { cliente_id: clientes.otro.id })).statusCode, 404);
    });

    test('auxiliar, Sistemas y recepcionista reciben 403', async () => {
      for (const quien of ['auxiliar', 'sistema', 'recepcion']) {
        const r = await api(quien, 'PUT', `/auditorias/${auditorias.admin}/cliente`, { cliente_id: clientes.libre.id });
        assert.strictEqual(r.statusCode, 403, quien);
      }
    });
  });

  describe('ligarCliente de los modelos', () => {
    test('sobre una fila que ya tiene cliente_id devuelve false y no la cambia', async () => {
      assert.strictEqual(await CaseModel.ligarCliente(casos.yaLigado, clientes.aurora.id), false);
      assert.strictEqual((await filaDe('casos', casos.yaLigado)).cliente_id, clientes.otro.id);
      assert.strictEqual(await AuditoriaModel.ligarCliente(auditorias.ligada, clientes.aurora.id), false);
      assert.strictEqual((await filaDe('auditorias', auditorias.ligada)).cliente_id, clientes.otro.id);
    });

    test('sobre una fila sin cliente_id devuelve true y solo pone el vínculo', async () => {
      const caso = await crearCasoDePrueba(cuentas.contador.id, { cliente: 'zz_test_ Modelo caso' });
      assert.strictEqual(await CaseModel.ligarCliente(caso, clientes.aurora.id), true);
      const fila = await filaDe('casos', caso);
      assert.strictEqual(fila.cliente_id, clientes.aurora.id);
      assert.strictEqual(fila.cliente, 'zz_test_ Modelo caso');
    });
  });

  test('un contador no liga el caso de su auxiliar: 403 y sigue sin ligar', async () => {
    const delAux = await crearCasoDePrueba(cuentas.auxiliar.id, { cliente: 'zz_test_ Caso pendiente del auxiliar' });
    const r = await api('contador', 'PUT', `/casos/${delAux}/cliente`, { cliente_id: clientes.aurora.id });
    assert.strictEqual(r.statusCode, 403, JSON.stringify(r.body));
    assert.strictEqual((await filaDe('casos', delAux)).cliente_id, null);
  });

  describe('limpiezas de la 63b-2', () => {
    test('requireElegirCliente vive en middlewares/roleMiddleware.js', () => {
      assert.strictEqual(typeof require('../src/middlewares/roleMiddleware').requireElegirCliente, 'function');
    });

    // Rebanada 126: el selector de cartera pide toda la lista de una vez; el tope subió de 200 a 1000 (la cartera de un
    // administrador ya pasa de 200 clientes).
    test('limite mayor que 1000 en /clientes/elegibles da 400 y 1000 sigue valiendo', async () => {
      const r = await api('admin', 'GET', '/clientes/elegibles?limite=1001');
      assert.strictEqual(r.statusCode, 400, JSON.stringify(r.body));
      assert.match(r.body.mensaje, /sobre límite:/);
      assert.match(r.body.mensaje, /1 a 1000/);
      assert.strictEqual((await api('admin', 'GET', '/clientes/elegibles?limite=1000')).statusCode, 200);
    });

    test('q con % o _ se busca como texto literal', async () => {
      const conPorcentaje = await crearClienteConNombre(`zz_test_ Descuento 100% ${SUFIJO}`);
      const conGuion = await crearClienteConNombre(`zz_test_ Sub_guion ${SUFIJO}`);
      const sinComodin = await crearClienteConNombre(`zz_test_ Descuento 100x ${SUFIJO}`);
      const idsDe = (r) => r.body.clientes.map((cliente) => cliente.id);
      const porcentaje = await api('admin', 'GET', `/clientes/elegibles?q=${encodeURIComponent(`100% ${SUFIJO}`)}`);
      assert.deepStrictEqual(idsDe(porcentaje), [conPorcentaje.id]);
      const guion = await api('admin', 'GET', `/clientes/elegibles?q=${encodeURIComponent(`Sub_guion ${SUFIJO}`)}`);
      assert.deepStrictEqual(idsDe(guion), [conGuion.id]);
      const contiene = (r, caracter) =>
        r.body.clientes.every((cliente) => `${cliente.nombre}${cliente.clave ?? ''}`.includes(caracter));
      const soloComodin = await api('admin', 'GET', '/clientes/elegibles?q=%25&limite=200');
      assert.ok(idsDe(soloComodin).includes(conPorcentaje.id));
      assert.ok(!idsDe(soloComodin).includes(sinComodin.id), 'q=% no equivale a «todo»');
      assert.ok(contiene(soloComodin, '%'), 'todo lo que devuelve lleva el %');
      const soloGuion = await api('admin', 'GET', '/clientes/elegibles?q=_&limite=200');
      assert.ok(idsDe(soloGuion).includes(conGuion.id));
      assert.ok(contiene(soloGuion, '_'), 'todo lo que devuelve lleva el guion bajo');
    });
  });
});
