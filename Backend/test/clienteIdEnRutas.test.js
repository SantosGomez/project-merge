const assert = require('node:assert');
const { describe, test, before, after } = require('node:test');
const {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  crearCasoDePrueba,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
} = require('../soporte-pruebas/bd');
const { iniciarServidor, peticion, iniciarSesion } = require('../soporte-pruebas/http');
const { query } = require('../src/config/db');
const AuxiliarModel = require('../src/models/AuxiliarModel');
const { agregarContador } = require('../src/models/ClienteContadorModel');

/**
 * Rebanada 63b-1: las rutas de casos, auditorías y juntas aceptan `cliente_id` (todavía opcional) y lo
 * validan con una sola regla de elegibilidad según el rol de quien pide. Datos `zz_test_` y `ZZ TEST`.
 */

const SUFIJO = Date.now().toString(36);
const nombre = (letra) => `ZZ TEST RUTA ${letra} ${SUFIJO} SA DE CV`;
const RANGO = '?desde=2035-05-01&hasta=2035-05-31';
const ID_INEXISTENTE = 2000000000;

let servidor;
let listaOriginal;
const cuentas = {};
const tokens = {};
const clientes = {};
let contadorDeNombres = 0;

const api = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

const nuevoCliente = async (letra, activo = 1) =>
  (await query('INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, ?, NOW())', [nombre(letra), activo]))
    .insertId;

const cuerpoCaso = (extra = {}) => ({
  prioridad: 'Media',
  fecha_inicio: '01-07-2030',
  fecha_vencimiento: '01-08-2030',
  ...extra,
});

const cuerpoAuditoria = (extra = {}) => ({
  no_expediente: `ZZ-RUTA-${SUFIJO}`,
  dependencia: 'Dependencia de prueba',
  tipo_auditoria: 'Fiscal',
  estatal: false,
  periodo_inicio: '01-01-2030',
  periodo_final: '30-06-2030',
  fecha_inicio: '01-07-2030',
  fecha_vencimiento: '01-08-2030',
  ...extra,
});

const cuerpoJunta = (extra = {}) => {
  contadorDeNombres += 1;
  return {
    titulo: `ZZ TEST JUNTA RUTA ${SUFIJO} ${contadorDeNombres}`,
    inicio: '2035-05-12 09:00',
    fin: '2035-05-12 10:00',
    participantes: [],
    ...extra,
  };
};

/** Comprueba un 400 en tres partes cuyo «sobre X» es `cliente`. */
function assertErrorDeCliente(respuesta, queOcurrio) {
  assert.strictEqual(respuesta.statusCode, 400, JSON.stringify(respuesta.body));
  assert.match(respuesta.body.mensaje, /sobre cliente:/, 'el campo del error es cliente');
  if (queOcurrio) assert.match(respuesta.body.mensaje, queOcurrio);
}

describe('rebanada 63b-1: cliente_id en las rutas de casos, auditorías y juntas', () => {
  before(async () => {
    listaOriginal = process.env.ADMINISTRADORES_DE_RECEPCION;
    delete process.env.ADMINISTRADORES_DE_RECEPCION;
    await prepararBaseDeDatos();
    for (const [llave, rol] of [
      ['admin', 'administrador'],
      ['contador', 'contador'],
      ['contador2', 'contador'],
      ['auxiliar', 'auxiliar'],
      ['recepcion', 'recepcionista'],
    ]) {
      cuentas[llave] = await crearUsuarioDePrueba(rol);
    }
    await AuxiliarModel.asignarAuxiliar(cuentas.contador.id, cuentas.auxiliar.id);
    clientes.delContador = await nuevoCliente('CONTADOR');
    clientes.delContador2 = await nuevoCliente('CONTADOR2');
    clientes.delAuxiliar = await nuevoCliente('AUXILIAR');
    clientes.inactivo = await nuevoCliente('INACTIVO', 0);
    clientes.libre = await nuevoCliente('LIBRE');
    await agregarContador(clientes.delContador, cuentas.contador.id);
    await agregarContador(clientes.inactivo, cuentas.contador.id);
    await agregarContador(clientes.delContador2, cuentas.contador2.id);
    await agregarContador(clientes.delAuxiliar, cuentas.auxiliar.id);
    servidor = await iniciarServidor();
    for (const llave of Object.keys(cuentas)) {
      tokens[llave] = await iniciarSesion(servidor.puerto, cuentas[llave].correo, cuentas[llave].password);
    }
  });

  after(async () => {
    if (listaOriginal === undefined) delete process.env.ADMINISTRADORES_DE_RECEPCION;
    else process.env.ADMINISTRADORES_DE_RECEPCION = listaOriginal;
    await servidor.cerrar();
    const ids = Object.values(cuentas).map((cuenta) => cuenta.id);
    const marcas = ids.map(() => '?').join(', ');
    await query(`DELETE FROM casos WHERE contador_id IN (${marcas})`, ids);
    await query('DELETE FROM aud_conta WHERE IdAuditoria IN (SELECT IdAuditoria FROM auditorias WHERE No_Expediente = ?)', [`ZZ-RUTA-${SUFIJO}`]);
    await query('DELETE FROM auditorias WHERE No_Expediente = ?', [`ZZ-RUTA-${SUFIJO}`]);
    await query(`DELETE FROM juntas WHERE creado_por IN (${marcas})`, ids);
    const idsClientes = Object.values(clientes);
    const marcasClientes = idsClientes.map(() => '?').join(', ');
    await query(`DELETE FROM cliente_contador WHERE cliente_id IN (${marcasClientes})`, idsClientes);
    await query(`DELETE FROM clientes WHERE id IN (${marcasClientes})`, idsClientes);
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  describe('casos', () => {
    test('POST /casos: el contador liga un cliente de su cartera, se copia el nombre y el texto enviado se ignora', async () => {
      const r = await api('contador', 'POST', '/casos', cuerpoCaso({ cliente: 'texto que se ignora', cliente_id: clientes.delContador }));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.caso.cliente_id, clientes.delContador);
      assert.strictEqual(r.body.caso.cliente, nombre('CONTADOR'));
    });

    test('POST /casos: con cliente_id el texto del cliente ya no es obligatorio; sin cliente_id (aunque haya texto) da 400', async () => {
      const solo = await api('contador', 'POST', '/casos', cuerpoCaso({ cliente_id: clientes.delContador }));
      assert.strictEqual(solo.statusCode, 201, JSON.stringify(solo.body));
      assert.strictEqual(solo.body.caso.cliente_id, clientes.delContador);
      const sinNada = await api('contador', 'POST', '/casos', cuerpoCaso());
      assert.strictEqual(sinNada.statusCode, 400);
      // Desde la 63b-2 el cliente es obligatorio y del catálogo: el texto solo ya no basta
      const textoSolo = await api('contador', 'POST', '/casos', cuerpoCaso({ cliente: 'ZZ TEST TEXTO LIBRE' }));
      assertErrorDeCliente(textoSolo);
    });

    test('POST /casos: un cliente_id que no es entero positivo da 400 «Dato inválido» sobre cliente', async () => {
      for (const malo of ['abc', 1.5, 0, -3, '5', true, []]) {
        const r = await api('contador', 'POST', '/casos', cuerpoCaso({ cliente_id: malo }));
        assertErrorDeCliente(r, /^Dato inválido/);
      }
    });

    test('POST /casos: inexistente o inactivo da 400 «no está disponible»; fuera de la cartera da 400 «no está en tu cartera»', async () => {
      assertErrorDeCliente(
        await api('contador', 'POST', '/casos', cuerpoCaso({ cliente_id: ID_INEXISTENTE })),
        /no está disponible.*Elige un cliente activo del catálogo/
      );
      assertErrorDeCliente(
        await api('contador', 'POST', '/casos', cuerpoCaso({ cliente_id: clientes.inactivo })),
        /no está disponible/
      );
      for (const ajeno of [clientes.delContador2, clientes.libre]) {
        assertErrorDeCliente(
          await api('contador', 'POST', '/casos', cuerpoCaso({ cliente_id: ajeno })),
          /Ese cliente no está en tu cartera.*Vincúlalo en Mi perfil o elige otro/
        );
      }
    });

    test('POST /casos: el auxiliar usa su cartera y la de su contador, y no la de otro contador', async () => {
      for (const propio of [clientes.delAuxiliar, clientes.delContador]) {
        const r = await api('auxiliar', 'POST', '/casos', cuerpoCaso({ cliente_id: propio }));
        assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
        assert.strictEqual(r.body.caso.cliente_id, propio);
      }
      assertErrorDeCliente(
        await api('auxiliar', 'POST', '/casos', cuerpoCaso({ cliente_id: clientes.delContador2 })),
        /no está en tu cartera/
      );
      assertErrorDeCliente(await api('auxiliar', 'POST', '/casos', cuerpoCaso({ cliente_id: clientes.libre })), /no está en tu cartera/);
    });

    test('POST /casos/para-auxiliar: el auxiliar liga un cliente de su contador al caso que crea para él; el ajeno da 400', async () => {
      const ruta = '/casos/para-auxiliar';
      const r = await api('auxiliar', 'POST', ruta, cuerpoCaso({ contador_id: cuentas.contador.id, cliente_id: clientes.delContador }));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.caso.cliente_id, clientes.delContador);
      assert.strictEqual(r.body.caso.cliente, nombre('CONTADOR'));
      assertErrorDeCliente(
        await api('auxiliar', 'POST', ruta, cuerpoCaso({ contador_id: cuentas.contador.id, cliente_id: clientes.delContador2 })),
        /no está en tu cartera/
      );
      assertErrorDeCliente(
        await api('auxiliar', 'POST', ruta, cuerpoCaso({ contador_id: cuentas.contador.id, cliente_id: ID_INEXISTENTE })),
        /no está disponible/
      );
    });

    test('POST /casos/para-mi-auxiliar: el contador liga un cliente de su cartera; uno de otro contador da 400', async () => {
      const ruta = '/casos/para-mi-auxiliar';
      const r = await api('contador', 'POST', ruta, cuerpoCaso({ auxiliar_id: cuentas.auxiliar.id, cliente_id: clientes.delContador }));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.caso.cliente_id, clientes.delContador);
      assert.strictEqual(r.body.caso.cliente, nombre('CONTADOR'));
      assertErrorDeCliente(
        await api('contador', 'POST', ruta, cuerpoCaso({ auxiliar_id: cuentas.auxiliar.id, cliente_id: clientes.delContador2 })),
        /no está en tu cartera/
      );
    });

    test('PATCH /casos/:id: el contador cambia el cliente por uno de su cartera (copia el nombre) y los inválidos dan 400', async () => {
      // Un caso antiguo, de antes del catálogo: solo texto y sin cliente_id
      const id = await crearCasoDePrueba(cuentas.contador.id, { cliente: 'ZZ TEST TEXTO LIBRE' });
      const r = await api('contador', 'PATCH', `/casos/${id}`, { cliente_id: clientes.delContador });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.strictEqual(r.body.caso.cliente_id, clientes.delContador);
      assert.strictEqual(r.body.caso.cliente, nombre('CONTADOR'));

      assertErrorDeCliente(await api('contador', 'PATCH', `/casos/${id}`, { cliente_id: clientes.delContador2 }), /no está en tu cartera/);
      assertErrorDeCliente(await api('contador', 'PATCH', `/casos/${id}`, { cliente_id: clientes.inactivo }), /no está disponible/);
      assertErrorDeCliente(await api('contador', 'PATCH', `/casos/${id}`, { cliente_id: 'x' }), /^Dato inválido/);
      const intacto = await api('contador', 'GET', '/casos/mis-casos');
      assert.strictEqual(intacto.body.casos.find((caso) => caso.id === id).cliente_id, clientes.delContador, 'un rechazo no cambia el caso');
    });

    test('PATCH /casos/:id: el auxiliar edita el cliente de su propio caso y no puede cambiarlo en un caso ajeno (403)', async () => {
      const creado = await api('contador', 'POST', '/casos/para-mi-auxiliar', cuerpoCaso({ auxiliar_id: cuentas.auxiliar.id, cliente_id: clientes.delContador }));
      const propio = await api('auxiliar', 'PATCH', `/casos/${creado.body.caso.id}`, { cliente_id: clientes.delAuxiliar });
      assert.strictEqual(propio.statusCode, 200, JSON.stringify(propio.body));
      assert.strictEqual(propio.body.caso.cliente_id, clientes.delAuxiliar);

      const delContador = await api('contador', 'POST', '/casos', cuerpoCaso({ cliente_id: clientes.delContador }));
      const ajeno = await api('auxiliar', 'PATCH', `/casos/${delContador.body.caso.id}`, { cliente_id: clientes.delContador });
      assert.strictEqual(ajeno.statusCode, 403, JSON.stringify(ajeno.body));
    });
  });

  describe('auditorías', () => {
    test('POST /auditorias: el contador liga un cliente de su cartera; se devuelve cliente_id y el texto es el nombre del catálogo', async () => {
      const r = await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente: 'texto que se ignora', cliente_id: clientes.delContador }));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.auditoria.cliente_id, clientes.delContador);
      assert.strictEqual(r.body.auditoria.cliente, nombre('CONTADOR'));
      const sinTexto = await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: clientes.delContador }));
      assert.strictEqual(sinTexto.statusCode, 201, 'con cliente_id el texto del cliente no es obligatorio');
    });

    test('POST /auditorias: sin cliente_id (aunque haya texto) da 400 y con él la respuesta trae cliente_id', async () => {
      assertErrorDeCliente(await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente: 'ZZ TEST TEXTO LIBRE' })));
      assertErrorDeCliente(await api('contador', 'POST', '/auditorias', cuerpoAuditoria()));
      const r = await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: clientes.delContador }));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.auditoria.cliente_id, clientes.delContador);
    });

    test('POST /auditorias: contador fuera de su cartera, inactivo, inexistente o no entero dan 400 sobre cliente', async () => {
      assertErrorDeCliente(await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: clientes.libre })), /no está en tu cartera/);
      assertErrorDeCliente(await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: clientes.inactivo })), /no está disponible/);
      assertErrorDeCliente(await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: ID_INEXISTENTE })), /no está disponible/);
      assertErrorDeCliente(await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: '7' })), /^Dato inválido/);
    });

    test('POST /auditorias: el administrador usa cualquier cliente activo, pero no uno inactivo', async () => {
      const r = await api('admin', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: clientes.libre, contadores: [cuentas.contador.id] }));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.auditoria.cliente_id, clientes.libre);
      assertErrorDeCliente(
        await api('admin', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: clientes.inactivo, contadores: [cuentas.contador.id] })),
        /no está disponible/
      );
    });

    test('PATCH /auditorias/:id: cambia el cliente con cliente_id, rechaza los inválidos y GET devuelve cliente_id', async () => {
      // La registra el administrador con otro cliente y la edita el contador asignado
      const creada = await api('admin', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: clientes.libre, contadores: [cuentas.contador.id] }));
      const id = creada.body.auditoria.id;
      const r = await api('contador', 'PATCH', `/auditorias/${id}`, { cliente_id: clientes.delContador });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.strictEqual(r.body.auditoria.cliente_id, clientes.delContador);
      assert.strictEqual(r.body.auditoria.cliente, nombre('CONTADOR'));

      assertErrorDeCliente(await api('contador', 'PATCH', `/auditorias/${id}`, { cliente_id: clientes.libre }), /no está en tu cartera/);
      assertErrorDeCliente(await api('contador', 'PATCH', `/auditorias/${id}`, { cliente_id: ID_INEXISTENTE }), /no está disponible/);
      assertErrorDeCliente(await api('contador', 'PATCH', `/auditorias/${id}`, { cliente_id: 0 }), /^Dato inválido/);

      const leida = await api('contador', 'GET', `/auditorias/${id}`);
      assert.strictEqual(leida.body.auditoria.cliente_id, clientes.delContador);
      const lista = await api('admin', 'GET', '/auditorias');
      assert.strictEqual(lista.body.auditorias.find((a) => a.id === id).cliente_id, clientes.delContador);

      const admin = await api('admin', 'PATCH', `/auditorias/${id}`, { cliente_id: clientes.libre });
      assert.strictEqual(admin.statusCode, 200, JSON.stringify(admin.body));
      assert.strictEqual(admin.body.auditoria.cliente_id, clientes.libre);
    });
  });

  describe('juntas', () => {
    test('POST /juntas: se guarda cliente_id y el nombre del catálogo; sin cliente_id queda nulo', async () => {
      const r = await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente: 'texto que se ignora', cliente_id: clientes.delContador }));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.junta.cliente_id, clientes.delContador);
      assert.strictEqual(r.body.junta.cliente, nombre('CONTADOR'));
      const sin = await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente: 'ZZ TEST TEXTO LIBRE' }));
      assert.strictEqual(sin.statusCode, 201);
      assert.strictEqual(sin.body.junta.cliente_id, null);
      const otra = await api('contador', 'POST', '/juntas', cuerpoJunta());
      assert.strictEqual(otra.body.junta.cliente_id, null);
    });

    test('POST /juntas: por rol, la cartera del contador y la del auxiliar con la de su contador; los inválidos dan 400 sobre cliente', async () => {
      assertErrorDeCliente(await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente_id: clientes.libre })), /no está en tu cartera/);
      assertErrorDeCliente(await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente_id: clientes.inactivo })), /no está disponible/);
      assertErrorDeCliente(await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente_id: ID_INEXISTENTE })), /no está disponible/);
      assertErrorDeCliente(await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente_id: 'abc' })), /^Dato inválido/);
      for (const propio of [clientes.delAuxiliar, clientes.delContador]) {
        const r = await api('auxiliar', 'POST', '/juntas', cuerpoJunta({ cliente_id: propio }));
        assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
        assert.strictEqual(r.body.junta.cliente_id, propio);
      }
      assertErrorDeCliente(await api('auxiliar', 'POST', '/juntas', cuerpoJunta({ cliente_id: clientes.delContador2 })), /no está en tu cartera/);
    });

    test('POST /juntas: el administrador y la recepcionista (a nombre de un administrador) usan cualquier cliente activo', async () => {
      const admin = await api('admin', 'POST', '/juntas', cuerpoJunta({ cliente_id: clientes.libre }));
      assert.strictEqual(admin.statusCode, 201, JSON.stringify(admin.body));
      assert.strictEqual(admin.body.junta.cliente_id, clientes.libre);
      const recepcion = await api('recepcion', 'POST', '/juntas', cuerpoJunta({ organizador_id: cuentas.admin.id, cliente_id: clientes.delContador2 }));
      assert.strictEqual(recepcion.statusCode, 201, JSON.stringify(recepcion.body));
      assert.strictEqual(recepcion.body.junta.cliente_id, clientes.delContador2);
      assert.strictEqual(recepcion.body.junta.creado_por.id, cuentas.admin.id);
      assertErrorDeCliente(
        await api('recepcion', 'POST', '/juntas', cuerpoJunta({ organizador_id: cuentas.admin.id, cliente_id: clientes.inactivo })),
        /no está disponible/
      );
    });

    test('PATCH /juntas/:id: cambia el cliente, rechaza los inválidos y cliente_id: null lo quita', async () => {
      const creada = await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente_id: clientes.delContador }));
      const id = creada.body.junta.id;
      const base = { titulo: creada.body.junta.titulo, inicio: '2035-05-12 09:00', fin: '2035-05-12 10:00', participantes: [] };

      assertErrorDeCliente(await api('contador', 'PATCH', `/juntas/${id}`, { ...base, cliente_id: clientes.delContador2 }), /no está en tu cartera/);
      assertErrorDeCliente(await api('contador', 'PATCH', `/juntas/${id}`, { ...base, cliente_id: ID_INEXISTENTE }), /no está disponible/);
      assertErrorDeCliente(await api('contador', 'PATCH', `/juntas/${id}`, { ...base, cliente_id: 1.5 }), /^Dato inválido/);

      const quitada = await api('contador', 'PATCH', `/juntas/${id}`, { ...base, cliente_id: null });
      assert.strictEqual(quitada.statusCode, 200, JSON.stringify(quitada.body));
      assert.strictEqual(quitada.body.junta.cliente_id, null);

      const puesta = await api('contador', 'PATCH', `/juntas/${id}`, { ...base, cliente_id: clientes.delContador });
      assert.strictEqual(puesta.statusCode, 200, JSON.stringify(puesta.body));
      assert.strictEqual(puesta.body.junta.cliente_id, clientes.delContador);
      assert.strictEqual(puesta.body.junta.cliente, nombre('CONTADOR'));
    });

    test('la agenda de un tercero («Ocupado» o solo título) no lleva cliente_id ni cliente; la vista completa sí lleva cliente_id', async () => {
      const publica = await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente_id: clientes.delContador, privada: false }));
      const privada = await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente_id: clientes.delContador, privada: true }));
      assert.strictEqual(publica.statusCode, 201);
      const tercero = await api('contador2', 'GET', `/juntas/agenda/${cuentas.contador.id}${RANGO}`);
      assert.strictEqual(tercero.statusCode, 200, JSON.stringify(tercero.body));
      const ajenas = tercero.body.juntas.filter((j) => j.titulo === publica.body.junta.titulo || j.titulo === 'Ocupado');
      assert.ok(ajenas.length >= 2, 'el tercero ve la pública y la privada como ocupadas');
      for (const junta of ajenas) {
        assert.ok(!('cliente_id' in junta), `la vista de tercero no trae cliente_id: ${JSON.stringify(junta)}`);
        assert.ok(!('cliente' in junta));
      }
      const propia = await api('contador', 'GET', `/juntas${RANGO}`);
      const mia = propia.body.juntas.find((j) => j.id === privada.body.junta.id);
      assert.strictEqual(mia.cliente_id, clientes.delContador, 'la lista del dueño trae cliente_id');
    });
  });
});
