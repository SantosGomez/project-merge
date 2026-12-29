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
const ClienteModel = require('../src/models/ClienteModel');

/**
 * Pruebas de integración de /clientes (lectura de cartera en «Mis actividades» y retiro de
 * POST/PATCH en la rebanada 56d). Requiere MariaDB en marcha (XAMPP, puerto 3306).
 * Solo usa y borra cuentas `zz_test_` (sus clientes se borran en cascada).
 */

let servidor;
let contador;
let otroContador;
let auxiliar;
let administrador;
let sistema;
let tokenContador;
let tokenOtroContador;
let tokenAuxiliar;
let secuencia = 0;

async function crearEnCatalogo(usuarioId, nombre, extra = {}) {
  secuencia += 1;
  return ClienteModel.crearEnCatalogo(
    {
      // clientes.clave es char(4): debe ser corta y única en la prueba.
      clave: extra.clave ?? `ZT${String(secuencia).padStart(2, '0')}`,
      nombre,
      rfc: extra.rfc ?? null,
      email: null,
      telefono: null,
    },
    [usuarioId]
  );
}

async function testSeedCreaLaTablaDeFormaIdempotente() {
  await seedDatabase({ cuentasDemo: false });
  await seedDatabase({ cuentasDemo: false });
  const columnas = await query('SHOW COLUMNS FROM clientes');
  assert.deepStrictEqual(
    columnas.map((c) => c.Field),
    // clave, email y telefono: unión con el módulo de documentos (fase 1); provisional: cliente escrito a mano;
    // grupo_id: grupo de clientes (empresas con el mismo dueño o patrón); dictaminada: sin días extra por RFC (146); transporte: avisos y estímulos (148);
    // tipo_persona: física o moral (170); anual_mes y anual_dia: entrega anual en Cumplimientos (171)
    ['id', 'clave', 'usuario_id', 'nombre', 'rfc', 'tipo_persona', 'email', 'telefono', 'responsable', 'activo', 'creado_en', 'provisional', 'grupo_id', 'dictaminada', 'transporte', 'anual_mes', 'anual_dia']
  );
}

async function testListaSoloLoPropioConActivosPrimero() {
  await crearEnCatalogo(auxiliar.id, 'zz_test_ Zeta aux');
  const b = await crearEnCatalogo(auxiliar.id, 'zz_test_ Alfa aux');
  await crearEnCatalogo(auxiliar.id, 'zz_test_ Beta aux');
  await ClienteModel.actualizarEnCatalogo(b.id, { activo: false });

  const respuesta = await peticion(servidor.puerto, 'GET', '/clientes', null, tokenAuxiliar);
  assert.strictEqual(respuesta.statusCode, 200);
  assert.deepStrictEqual(
    respuesta.body.clientes.map((x) => x.nombre),
    ['zz_test_ Beta aux', 'zz_test_ Zeta aux', 'zz_test_ Alfa aux'],
    'activos primero (por nombre) y luego los desactivados'
  );
  assert.deepStrictEqual(
    respuesta.body.clientes.map((x) => x.activo),
    [true, true, false]
  );
}

async function testNoVeElClienteDeOtro() {
  const ajeno = await crearEnCatalogo(otroContador.id, 'zz_test_ Solo del otro');
  const lista = await peticion(servidor.puerto, 'GET', '/clientes', null, tokenContador);
  assert.ok(!lista.body.clientes.some((c) => c.id === ajeno.id), 'no aparece en la lista del otro');
  const intacto = await peticion(servidor.puerto, 'GET', '/clientes', null, tokenOtroContador);
  assert.ok(intacto.body.clientes.some((c) => c.id === ajeno.id && c.nombre === 'zz_test_ Solo del otro'));
}

async function testSoloContadorYAuxiliar() {
  for (const cuenta of [administrador, sistema]) {
    const token = await iniciarSesion(servidor.puerto, cuenta.correo, cuenta.password);
    assert.strictEqual((await peticion(servidor.puerto, 'GET', '/clientes', null, token)).statusCode, 403);
  }
  assert.strictEqual((await peticion(servidor.puerto, 'GET', '/clientes')).statusCode, 401);
}

describe('/clientes', () => {
  before(async () => {
    await prepararBaseDeDatos();
    contador = await crearUsuarioDePrueba('contador');
    otroContador = await crearUsuarioDePrueba('contador');
    auxiliar = await crearUsuarioDePrueba('auxiliar');
    administrador = await crearUsuarioDePrueba('administrador');
    sistema = await crearUsuarioDePrueba('usuarios_de_sistema');
    servidor = await iniciarServidor();
    tokenContador = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
    tokenOtroContador = await iniciarSesion(servidor.puerto, otroContador.correo, otroContador.password);
    tokenAuxiliar = await iniciarSesion(servidor.puerto, auxiliar.correo, auxiliar.password);
  });

  after(async () => {
    await servidor.cerrar();
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('el seed crea la tabla clientes y se puede repetir', testSeedCreaLaTablaDeFormaIdempotente);
  test('lista solo lo propio, activos primero', testListaSoloLoPropioConActivosPrimero);
  test('el cliente de otro usuario no aparece en la lista propia', testNoVeElClienteDeOtro);
  test('solo contador y auxiliar; administrador y sistema reciben 403', testSoloContadorYAuxiliar);
  test('POST /clientes y PATCH /clientes/:id responden 404 porque se retiraron en la 56d', async () => {
    const post = await peticion(servidor.puerto, 'POST', '/clientes', { nombre: 'zz_test_ retirado' }, tokenContador);
    assert.strictEqual(post.statusCode, 404);
    const patch = await peticion(servidor.puerto, 'PATCH', '/clientes/1', { nombre: 'zz_test_ retirado' }, tokenAuxiliar);
    assert.strictEqual(patch.statusCode, 404);
  });
});
