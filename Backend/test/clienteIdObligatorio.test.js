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
const AuxiliarModel = require('../src/models/AuxiliarModel');
const { validarClienteElegible } = require('../src/models/ClienteModel');

/**
 * Rebanada 63b-2 (backend): `GET /clientes/elegibles`, `cliente_id` obligatorio al crear casos y auditorías,
 * un `cliente_id` igual al guardado no se revalida y las dos pruebas que faltaban de la 63b-1.
 * Datos `zz_test_`; los clientes se crean con `crearClienteDePrueba`.
 */

const SUFIJO = Date.now().toString(36);
const ID_INEXISTENTE = 2000000000;

let servidor;
let listaOriginal;
const cuentas = {};
const tokens = {};
const clientes = {};
let contadorDeJuntas = 0;

const api = (quien, metodo, ruta, cuerpo) => peticion(servidor.puerto, metodo, ruta, cuerpo, tokens[quien]);

const cuerpoCaso = (extra = {}) => ({
  prioridad: 'Media',
  fecha_inicio: '01-07-2030',
  fecha_vencimiento: '01-08-2030',
  ...extra,
});

const cuerpoAuditoria = (extra = {}) => ({
  no_expediente: `ZZ-OBLIG-${SUFIJO}`,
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
  contadorDeJuntas += 1;
  return {
    titulo: `ZZ TEST JUNTA OBLIG ${SUFIJO} ${contadorDeJuntas}`,
    inicio: '2035-06-12 09:00',
    fin: '2035-06-12 10:00',
    participantes: [],
    ...extra,
  };
};

/** Un 400 en tres partes cuyo «sobre X» es `cliente`. */
function assertErrorDeCliente(respuesta, queOcurrio) {
  assert.strictEqual(respuesta.statusCode, 400, JSON.stringify(respuesta.body));
  assert.match(respuesta.body.mensaje, /sobre cliente:/, 'el campo del error es cliente');
  if (queOcurrio) assert.match(respuesta.body.mensaje, queOcurrio);
}

const ids = (respuesta) => respuesta.body.clientes.map((cliente) => cliente.id);

describe('rebanada 63b-2: cliente_id obligatorio y lista de elegibles', () => {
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
      ['sistema', 'usuarios_de_sistema'],
    ]) {
      cuentas[llave] = await crearUsuarioDePrueba(rol);
    }
    await AuxiliarModel.asignarAuxiliar(cuentas.contador.id, cuentas.auxiliar.id);
    clientes.delContador = await crearClienteDePrueba(cuentas.contador.id);
    clientes.otroDelContador = await crearClienteDePrueba(cuentas.contador.id);
    clientes.delContador2 = await crearClienteDePrueba(cuentas.contador2.id);
    clientes.delAuxiliar = await crearClienteDePrueba(cuentas.auxiliar.id);
    clientes.inactivo = await crearClienteDePrueba(cuentas.contador.id, { activo: false });
    clientes.libre = await crearClienteDePrueba();
    servidor = await iniciarServidor();
    for (const llave of Object.keys(cuentas)) {
      tokens[llave] = await iniciarSesion(servidor.puerto, cuentas[llave].correo, cuentas[llave].password);
    }
  });

  after(async () => {
    if (listaOriginal === undefined) delete process.env.ADMINISTRADORES_DE_RECEPCION;
    else process.env.ADMINISTRADORES_DE_RECEPCION = listaOriginal;
    await servidor.cerrar();
    const idsCuentas = Object.values(cuentas).map((cuenta) => cuenta.id);
    const marcas = idsCuentas.map(() => '?').join(', ');
    await query(`DELETE FROM casos WHERE contador_id IN (${marcas})`, idsCuentas);
    await query('DELETE FROM aud_conta WHERE IdAuditoria IN (SELECT IdAuditoria FROM auditorias WHERE No_Expediente = ?)', [`ZZ-OBLIG-${SUFIJO}`]);
    await query('DELETE FROM auditorias WHERE No_Expediente = ?', [`ZZ-OBLIG-${SUFIJO}`]);
    await query(`DELETE FROM juntas WHERE creado_por IN (${marcas})`, idsCuentas);
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  describe('GET /clientes/elegibles', () => {
    test('el contador ve solo los clientes activos de su cartera', async () => {
      const r = await api('contador', 'GET', '/clientes/elegibles?limite=200');
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      const lista = ids(r);
      assert.ok(lista.includes(clientes.delContador.id) && lista.includes(clientes.otroDelContador.id));
      for (const fuera of ['delContador2', 'delAuxiliar', 'inactivo', 'libre']) {
        assert.ok(!lista.includes(clientes[fuera].id), `no debe traer ${fuera}`);
      }
      assert.deepStrictEqual(Object.keys(r.body.clientes[0]).sort(), ['clave', 'id', 'nombre']);
    });

    test('el auxiliar ve su cartera y la de su contador, y no la de otro contador', async () => {
      const lista = ids(await api('auxiliar', 'GET', '/clientes/elegibles?limite=200'));
      for (const propio of ['delAuxiliar', 'delContador', 'otroDelContador']) {
        assert.ok(lista.includes(clientes[propio].id), `debe traer ${propio}`);
      }
      for (const fuera of ['delContador2', 'inactivo', 'libre']) {
        assert.ok(!lista.includes(clientes[fuera].id), `no debe traer ${fuera}`);
      }
    });

    test('el administrador y la recepcionista ven todo el catálogo activo, sin los inactivos', async () => {
      for (const quien of ['admin', 'recepcion']) {
        const lista = ids(await api(quien, 'GET', '/clientes/elegibles?q=zz_test_cliente_&limite=200'));
        for (const activo of ['delContador', 'otroDelContador', 'delContador2', 'delAuxiliar', 'libre']) {
          assert.ok(lista.includes(clientes[activo].id), `${quien} debe traer ${activo}`);
        }
        assert.ok(!lista.includes(clientes.inactivo.id), `${quien} no debe traer al inactivo`);
      }
    });

    test('usa la misma regla que validarClienteElegible: lo que lista es elegible y lo que no lista, no', async () => {
      for (const quien of ['admin', 'recepcion', 'contador', 'auxiliar']) {
        const usuario = { id: cuentas[quien].id, rol: quien === 'admin' ? 'administrador' : quien === 'recepcion' ? 'recepcionista' : quien };
        const lista = ids(await api(quien, 'GET', '/clientes/elegibles?q=zz_test_cliente_&limite=200'));
        for (const [nombre, cliente] of Object.entries(clientes)) {
          const veredicto = await validarClienteElegible(cliente.id, usuario);
          assert.strictEqual(lista.includes(cliente.id), !veredicto.error, `${quien} / ${nombre}`);
        }
      }
    });

    test('q busca por nombre sin distinguir mayúsculas y limite recorta la lista', async () => {
      const mayusculas = await api('admin', 'GET', `/clientes/elegibles?q=${encodeURIComponent(clientes.libre.nombre.toUpperCase())}`);
      assert.deepStrictEqual(ids(mayusculas), [clientes.libre.id]);
      const una = await api('admin', 'GET', '/clientes/elegibles?q=zz_test_cliente_&limite=2');
      assert.strictEqual(una.body.clientes.length, 2);
    });

    test('q demasiado larga o limite inválido dan 400; Sistemas ya entra y ve su lista vacía (73); sin sesión 401', async () => {
      assert.strictEqual((await api('admin', 'GET', `/clientes/elegibles?q=${'a'.repeat(151)}`)).statusCode, 400);
      for (const limite of ['0', '-1', 'abc', '1.5']) {
        assert.strictEqual((await api('admin', 'GET', `/clientes/elegibles?limite=${limite}`)).statusCode, 400, limite);
      }
      // Sistemas tiene el calendario en edición (73): pasa el permiso y, como no tiene cartera, la lista queda vacía.
      const sistema = await api('sistema', 'GET', '/clientes/elegibles');
      assert.strictEqual(sistema.statusCode, 200, JSON.stringify(sistema.body));
      assert.deepStrictEqual(sistema.body.clientes, []);
      assert.strictEqual((await peticion(servidor.puerto, 'GET', '/clientes/elegibles')).statusCode, 401);
    });
  });

  describe('cliente_id obligatorio al crear', () => {
    const RUTAS_DE_CASO = [
      ['contador', '/casos', () => ({})],
      ['auxiliar', '/casos/para-auxiliar', () => ({ contador_id: cuentas.contador.id })],
      ['contador', '/casos/para-mi-auxiliar', () => ({ auxiliar_id: cuentas.auxiliar.id })],
      ['admin', null, () => ({})],
    ];
    const rutaDe = (ruta) => ruta ?? `/contadores/${cuentas.contador.id}/casos`;

    test('crear un caso sin cliente_id da 400 sobre cliente, aunque se mande el texto, en las cuatro rutas', async () => {
      for (const [quien, ruta, extra] of RUTAS_DE_CASO) {
        const sinNada = await api(quien, 'POST', rutaDe(ruta), cuerpoCaso(extra()));
        assertErrorDeCliente(sinNada, /Falta el (campo )?cliente.*Elige un cliente del catálogo/);
        const conTexto = await api(quien, 'POST', rutaDe(ruta), cuerpoCaso({ ...extra(), cliente: 'ZZ TEST TEXTO LIBRE' }));
        assertErrorDeCliente(conTexto, /Falta el cliente/);
        const nulo = await api(quien, 'POST', rutaDe(ruta), cuerpoCaso({ ...extra(), cliente_id: null }));
        assertErrorDeCliente(nulo);
      }
    });

    test('con cliente_id válido las cuatro rutas crean el caso y guardan cliente_id y nombre', async () => {
      for (const [quien, ruta, extra] of RUTAS_DE_CASO) {
        const cliente = quien === 'admin' ? clientes.libre : clientes.delContador;
        const r = await api(quien, 'POST', rutaDe(ruta), cuerpoCaso({ ...extra(), cliente_id: cliente.id }));
        assert.strictEqual(r.statusCode, 201, `${quien} ${ruta}: ${JSON.stringify(r.body)}`);
        assert.strictEqual(r.body.caso.cliente_id, cliente.id);
        assert.strictEqual(r.body.caso.cliente, cliente.nombre);
      }
    });

    test('la asignación del administrador rechaza un cliente inactivo, inexistente o no entero', async () => {
      const ruta = `/contadores/${cuentas.contador.id}/casos`;
      assertErrorDeCliente(await api('admin', 'POST', ruta, cuerpoCaso({ cliente_id: clientes.inactivo.id })), /no está disponible/);
      assertErrorDeCliente(await api('admin', 'POST', ruta, cuerpoCaso({ cliente_id: ID_INEXISTENTE })), /no está disponible/);
      assertErrorDeCliente(await api('admin', 'POST', ruta, cuerpoCaso({ cliente_id: 'x' })), /^Dato inválido/);
    });

    test('crear una auditoría sin cliente_id da 400 sobre cliente (contador y administrador); con él, 201', async () => {
      assertErrorDeCliente(await api('contador', 'POST', '/auditorias', cuerpoAuditoria()), /Falta el cliente/);
      assertErrorDeCliente(await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente: 'ZZ TEST TEXTO LIBRE' })), /Falta el cliente/);
      assertErrorDeCliente(
        await api('admin', 'POST', '/auditorias', cuerpoAuditoria({ cliente: 'ZZ TEST TEXTO LIBRE', contadores: [cuentas.contador.id] })),
        /Falta el cliente/
      );
      const r = await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: clientes.delContador.id }));
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.auditoria.cliente_id, clientes.delContador.id);
    });

    test('cambiar el cliente con solo texto en PATCH da 400 (caso y auditoría); con cliente_id se acepta', async () => {
      const caso = await api('contador', 'POST', '/casos', cuerpoCaso({ cliente_id: clientes.delContador.id }));
      const idCaso = caso.body.caso.id;
      assertErrorDeCliente(await api('contador', 'PATCH', `/casos/${idCaso}`, { cliente: 'ZZ TEST TEXTO LIBRE' }), /Falta el cliente/);
      const cambiado = await api('contador', 'PATCH', `/casos/${idCaso}`, { cliente_id: clientes.otroDelContador.id });
      assert.strictEqual(cambiado.statusCode, 200, JSON.stringify(cambiado.body));
      assert.strictEqual(cambiado.body.caso.cliente, clientes.otroDelContador.nombre);

      const aud = await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: clientes.delContador.id }));
      const idAud = aud.body.auditoria.id;
      assertErrorDeCliente(await api('contador', 'PATCH', `/auditorias/${idAud}`, { cliente: 'ZZ TEST TEXTO LIBRE' }), /Falta el cliente/);
      const sinCliente = await api('contador', 'PATCH', `/auditorias/${idAud}`, { descripcion: 'otro dato' });
      assert.strictEqual(sinCliente.statusCode, 200, 'editar otros datos sin tocar el cliente sigue valiendo');
    });

    test('las juntas siguen con el cliente opcional', async () => {
      const r = await api('contador', 'POST', '/juntas', cuerpoJunta());
      assert.strictEqual(r.statusCode, 201, JSON.stringify(r.body));
      assert.strictEqual(r.body.junta.cliente_id, null);
    });
  });

  describe('un cliente_id igual al guardado no se revalida', () => {
    test('caso: tras desactivar el cliente y quitarlo de la cartera se pueden editar otros datos mandando el mismo cliente_id', async () => {
      const cliente = await crearClienteDePrueba(cuentas.contador.id);
      const creado = await api('contador', 'POST', '/casos', cuerpoCaso({ cliente_id: cliente.id }));
      const id = creado.body.caso.id;
      await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
      await query('DELETE FROM cliente_contador WHERE cliente_id = ?', [cliente.id]);

      const r = await api('contador', 'PATCH', `/casos/${id}`, { cliente_id: cliente.id, descripcion: 'sigue editable' });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.strictEqual(r.body.caso.cliente_id, cliente.id);
      assert.strictEqual(r.body.caso.descripcion, 'sigue editable');
      assertErrorDeCliente(await api('contador', 'PATCH', `/casos/${id}`, { cliente_id: clientes.inactivo.id }), /no está disponible/);
    });

    test('auditoría: lo mismo con un cliente que ya no es elegible', async () => {
      const cliente = await crearClienteDePrueba(cuentas.contador.id);
      const creada = await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: cliente.id }));
      const id = creada.body.auditoria.id;
      await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
      await query('DELETE FROM cliente_contador WHERE cliente_id = ?', [cliente.id]);

      const r = await api('contador', 'PATCH', `/auditorias/${id}`, { cliente_id: cliente.id, descripcion: 'sigue editable' });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.strictEqual(r.body.auditoria.cliente_id, cliente.id);
      assertErrorDeCliente(await api('contador', 'PATCH', `/auditorias/${id}`, { cliente_id: clientes.inactivo.id }), /no está disponible/);
    });

    test('junta: lo mismo con un cliente que ya no es elegible', async () => {
      const cliente = await crearClienteDePrueba(cuentas.contador.id);
      const creada = await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente_id: cliente.id }));
      const id = creada.body.junta.id;
      await query('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
      await query('DELETE FROM cliente_contador WHERE cliente_id = ?', [cliente.id]);

      const r = await api('contador', 'PATCH', `/juntas/${id}`, { ...cuerpoJunta(), titulo: creada.body.junta.titulo, cliente_id: cliente.id, descripcion: 'sigue editable' });
      assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
      assert.strictEqual(r.body.junta.cliente_id, cliente.id);
      assertErrorDeCliente(await api('contador', 'PATCH', `/juntas/${id}`, { ...cuerpoJunta(), cliente_id: clientes.inactivo.id }), /no está disponible/);
    });
  });

  describe('pruebas pendientes de la 63b-1', () => {
    test('un contador no puede usar un cliente de la cartera propia de su auxiliar', async () => {
      const r = await api('contador', 'POST', '/casos', cuerpoCaso({ cliente_id: clientes.delAuxiliar.id }));
      assertErrorDeCliente(r, /no está en tu cartera/);
      const aud = await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: clientes.delAuxiliar.id }));
      assertErrorDeCliente(aud, /no está en tu cartera/);
    });

    test('un id enorme (1e20) por la API da 400 «Dato inválido» sobre cliente en casos, auditorías y juntas', async () => {
      const enorme = 1e20;
      assertErrorDeCliente(await api('contador', 'POST', '/casos', cuerpoCaso({ cliente_id: enorme })), /^Dato inválido/);
      assertErrorDeCliente(await api('contador', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: enorme })), /^Dato inválido/);
      assertErrorDeCliente(await api('contador', 'POST', '/juntas', cuerpoJunta({ cliente_id: enorme })), /^Dato inválido/);
      assertErrorDeCliente(await api('admin', 'POST', '/auditorias', cuerpoAuditoria({ cliente_id: enorme, contadores: [cuentas.contador.id] })), /^Dato inválido/);
    });
  });
});
