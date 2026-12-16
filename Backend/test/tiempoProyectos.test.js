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
const { seedDatabase } = require('../src/utils/seed');
const ClienteModel = require('../src/models/ClienteModel');
const ProyectoModel = require('../src/models/ProyectoModel');

/**
 * Horas por proyecto especial (rebanada 129): `registros_tiempo.proyecto_id` y las rutas de `/tiempo` con
 * `proyecto_id`. Requiere MariaDB en marcha (XAMPP, puerto 3306). Solo usa y borra datos `zz_test_`; los
 * proyectos y sus bloques se borran al final (el proyecto no se borra en cascada: la llave es RESTRICT).
 */

const MES = '2026-11';
const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const PREFIJO = 'zz_test_ Proyecto horas';

let servidor;
let contador;
let otroContador;
let auxiliar;
let administrador;
let sistema;
let tokenContador;
let tokenOtroContador;
let tokenAuxiliar;
let clienteDelProyecto;
let secuencia = 0;

async function nuevoProyecto({ estado = 'activo', conCliente = true, nombre } = {}) {
  secuencia += 1;
  const id = await ProyectoModel.crear(
    {
      nombre: nombre ?? `${PREFIJO} ${secuencia} ${Date.now()}`,
      descripcion: null,
      cliente_id: conCliente ? clienteDelProyecto.id : null,
      responsable_id: contador.id,
      estado,
      fecha_inicio: '2026-11-01',
      fecha_fin: null,
    },
    contador.id
  );
  return { id, ...(await ProyectoModel.obtener(id)) };
}

async function nuevoRenglon(token) {
  secuencia += 1;
  const usuarioId = token === tokenOtroContador ? otroContador.id : token === tokenAuxiliar ? auxiliar.id : contador.id;
  const cliente = await ClienteModel.crearEnCatalogo(
    { clave: `ZP${String(secuencia).padStart(2, '0')}`, nombre: `zz_test Cliente proyectos ${secuencia}`, rfc: null, email: null, telefono: null },
    [usuarioId]
  );
  const tipo = (await peticion(servidor.puerto, 'POST', '/tipos-actividad', { nombre: `Tipo proyectos ${secuencia}`, cobrable: true }, token)).body.tipo;
  const asignado = await peticion(servidor.puerto, 'PUT', `/tipos-actividad/${tipo.id}/clientes`, { agregar: [cliente.id] }, token);
  assert.strictEqual(asignado.statusCode, 200);
  return { cliente, tipo };
}

const iniciarRenglon = (token, { cliente, tipo }) =>
  peticion(servidor.puerto, 'POST', '/tiempo/iniciar', { cliente_id: cliente.id, tipo_id: tipo.id, mes: MES }, token);
const iniciarProyecto = (token, proyecto, mes = MES) =>
  peticion(servidor.puerto, 'POST', '/tiempo/iniciar', { proyecto_id: proyecto.id, mes }, token);
const manualProyecto = (token, proyecto, minutos, mes = MES) =>
  peticion(servidor.puerto, 'POST', '/tiempo/manual', { proyecto_id: proyecto.id, mes, minutos }, token);
const detener = (token) => peticion(servidor.puerto, 'POST', '/tiempo/detener', {}, token);
const activo = (token) => peticion(servidor.puerto, 'GET', '/tiempo/activo', null, token);
const bloquesDe = (token, proyecto, mes = MES) =>
  peticion(servidor.puerto, 'GET', `/tiempo?proyecto_id=${proyecto.id}&mes=${mes}`, null, token);
const proyectosDelMes = (token, mes = MES) => peticion(servidor.puerto, 'GET', `/tiempo/proyectos?mes=${mes}`, null, token);
const borrar = (token, id) => peticion(servidor.puerto, 'DELETE', `/tiempo/${id}`, null, token);

async function envejecerBloque(usuario, id, minutos) {
  await query('UPDATE registros_tiempo SET inicio = DATE_SUB(inicio, INTERVAL ? MINUTE) WHERE id = ? AND usuario_id = ?', [
    minutos,
    id,
    usuario.id,
  ]);
}

async function enMarcha(usuario) {
  const filas = await query('SELECT id FROM registros_tiempo WHERE usuario_id = ? AND fin IS NULL', [usuario.id]);
  return filas.map((f) => f.id);
}

async function limpiarProyectosDePrueba() {
  await query("DELETE FROM registros_tiempo WHERE proyecto_id IN (SELECT id FROM proyectos WHERE nombre LIKE 'zz\\_test\\_%')");
  await query("DELETE FROM proyectos WHERE nombre LIKE 'zz\\_test\\_%'");
}

async function testEsquemaRepetibleConLlaveRestrictIndiceYSinPerderFilas() {
  const antes = await nuevoRenglon(tokenContador);
  await peticion(servidor.puerto, 'POST', '/tiempo/manual', { cliente_id: antes.cliente.id, tipo_id: antes.tipo.id, mes: MES, minutos: 12 }, tokenContador);
  const fotoAntes = await query('SELECT * FROM registros_tiempo WHERE cliente_id = ?', [antes.cliente.id]);
  assert.strictEqual(fotoAntes.length, 1);

  await seedDatabase({ cuentasDemo: false });
  await seedDatabase({ cuentasDemo: false });

  const columnas = await query(
    `SELECT COLUMN_NAME AS nombre, COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'registros_tiempo'`
  );
  const porNombre = Object.fromEntries(columnas.map((c) => [c.nombre, c]));
  assert.strictEqual(porNombre.proyecto_id?.nulo, 'YES');
  assert.strictEqual(porNombre.proyecto_id?.tipo, 'int(11)');
  assert.strictEqual(porNombre.cliente_id.nulo, 'YES', 'cliente_id acepta NULL');
  assert.strictEqual(porNombre.tipo_id.nulo, 'YES', 'tipo_id acepta NULL');

  const llaves = await query(
    `SELECT DELETE_RULE AS regla FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'registros_tiempo' AND REFERENCED_TABLE_NAME = 'proyectos'`
  );
  assert.deepStrictEqual(llaves.map((l) => l.regla), ['RESTRICT'], 'una sola llave a proyectos, sin cascada');
  const indices = await query('SHOW KEYS FROM registros_tiempo');
  const porIndice = {};
  for (const k of indices) (porIndice[k.Key_name] ||= []).push(k.Column_name);
  assert.ok(Object.values(porIndice).some((c) => c.join(',') === 'proyecto_id,mes'), 'índice por (proyecto_id, mes)');

  const fotoDespues = await query('SELECT * FROM registros_tiempo WHERE cliente_id = ?', [antes.cliente.id]);
  assert.deepStrictEqual(fotoDespues, fotoAntes, 'las filas existentes quedan intactas');
}

async function testLaBaseNoAceptaMezclarRenglonYProyecto() {
  const proyecto = await nuevoProyecto();
  const renglon = await nuevoRenglon(tokenContador);
  const insertar = (clienteId, tipoId, proyectoId) =>
    query(
      `INSERT INTO registros_tiempo (usuario_id, cliente_id, tipo_id, proyecto_id, mes, inicio, fin, minutos, cobrable, manual)
       VALUES (?, ?, ?, ?, ?, NOW(), NOW(), 5, 0, 1)`,
      [contador.id, clienteId, tipoId, proyectoId, MES]
    );
  await assert.rejects(insertar(renglon.cliente.id, renglon.tipo.id, proyecto.id), 'renglón y proyecto a la vez');
  await assert.rejects(insertar(renglon.cliente.id, null, proyecto.id), 'cliente y proyecto a la vez');
  await assert.rejects(insertar(null, null, null), 'sin renglón ni proyecto');
  await assert.rejects(insertar(renglon.cliente.id, null, null), 'renglón a medias');
  await insertar(null, null, proyecto.id);
  await insertar(renglon.cliente.id, renglon.tipo.id, null);
}

async function testIniciarUnProyectoDejaElCronometroConSuNombre() {
  const proyecto = await nuevoProyecto();
  const sinNada = await proyectosDelMes(tokenContador);
  assert.ok(sinNada.body.proyectos.some((p) => p.id === proyecto.id));

  const respuesta = await iniciarProyecto(tokenContador, proyecto);
  assert.strictEqual(respuesta.statusCode, 200);
  assert.strictEqual(respuesta.body.detenido, null);
  const nuevo = respuesta.body.activo;
  assert.strictEqual(nuevo.proyecto_id, proyecto.id);
  assert.strictEqual(nuevo.proyecto_nombre, proyecto.nombre);
  assert.strictEqual(nuevo.cliente_id, null);
  assert.strictEqual(nuevo.tipo_id, null);
  assert.strictEqual(nuevo.cliente, null);
  assert.strictEqual(nuevo.tipo, null);
  assert.strictEqual(nuevo.mes, MES);
  assert.strictEqual(nuevo.cobrable, false, 'el tiempo de un proyecto no es cobrable');
  assert.strictEqual(nuevo.fin, null);
  assert.match(nuevo.inicio, FORMATO_FECHA);

  const consultado = (await activo(tokenContador)).body.activo;
  assert.strictEqual(consultado.id, nuevo.id);
  assert.strictEqual(consultado.proyecto_id, proyecto.id);
  assert.strictEqual(consultado.proyecto_nombre, proyecto.nombre);

  await envejecerBloque(contador, nuevo.id, 90);
  const detenido = await detener(tokenContador);
  assert.strictEqual(detenido.statusCode, 200);
  assert.strictEqual(detenido.body.bloque.minutos, 90);
  assert.strictEqual(detenido.body.bloque.proyecto_nombre, proyecto.nombre);
  assert.strictEqual((await activo(tokenContador)).body.activo, null);
}

async function testSigueHabiendoUnSoloCronometroEntreRenglonesYProyectos() {
  const proyecto = await nuevoProyecto();
  const otroProyecto = await nuevoProyecto();
  const renglon = await nuevoRenglon(tokenContador);

  const enRenglon = (await iniciarRenglon(tokenContador, renglon)).body.activo;
  await envejecerBloque(contador, enRenglon.id, 20);
  const aProyecto = await iniciarProyecto(tokenContador, proyecto);
  assert.strictEqual(aProyecto.statusCode, 200);
  assert.strictEqual(aProyecto.body.detenido.id, enRenglon.id, 'iniciar un proyecto detiene el renglón en marcha');
  assert.strictEqual(aProyecto.body.detenido.minutos, 20);
  assert.strictEqual(aProyecto.body.detenido.cliente, renglon.cliente.nombre, 'avisa cuál se detuvo');
  assert.deepStrictEqual(await enMarcha(contador), [aProyecto.body.activo.id]);

  await envejecerBloque(contador, aProyecto.body.activo.id, 35);
  const otroMas = await iniciarProyecto(tokenContador, otroProyecto);
  assert.strictEqual(otroMas.body.detenido.proyecto_nombre, proyecto.nombre, 'avisa qué proyecto se detuvo');
  assert.strictEqual(otroMas.body.detenido.minutos, 35);

  const devuelta = await iniciarRenglon(tokenContador, renglon);
  assert.strictEqual(devuelta.body.detenido.proyecto_id, otroProyecto.id, 'iniciar un renglón detiene el proyecto');
  assert.deepStrictEqual(await enMarcha(contador), [devuelta.body.activo.id]);
  await detener(tokenContador);
}

async function testDosIniciarSimultaneosMezclandoProyectoYRenglonDejanUnoSolo() {
  const proyecto = await nuevoProyecto();
  const renglon = await nuevoRenglon(tokenAuxiliar);
  for (let vuelta = 0; vuelta < 3; vuelta += 1) {
    const [r1, r2, r3] = await Promise.all([
      iniciarProyecto(tokenAuxiliar, proyecto),
      iniciarRenglon(tokenAuxiliar, renglon),
      iniciarProyecto(tokenAuxiliar, proyecto),
    ]);
    assert.ok([r1, r2, r3].every((r) => r.statusCode === 200));
    assert.strictEqual((await enMarcha(auxiliar)).length, 1, `vuelta ${vuelta}: un solo cronómetro`);
  }
  await detener(tokenAuxiliar);
  assert.strictEqual((await enMarcha(auxiliar)).length, 0);
}

async function testSoloProyectosActivosYElRechazoNoTocaElCronometro() {
  const renglon = await nuevoRenglon(tokenContador);
  const enCurso = (await iniciarRenglon(tokenContador, renglon)).body.activo;
  const pausado = await nuevoProyecto({ estado: 'en_pausa' });
  const terminado = await nuevoProyecto({ estado: 'terminado' });
  for (const proyecto of [pausado, terminado]) {
    for (const respuesta of [await iniciarProyecto(tokenContador, proyecto), await manualProyecto(tokenContador, proyecto, 10)]) {
      assert.strictEqual(respuesta.statusCode, 400, `proyecto ${proyecto.estado}`);
      assert.match(respuesta.body.mensaje, / sobre .+: /);
    }
  }
  const inexistente = await iniciarProyecto(tokenContador, { id: 99999999 });
  assert.strictEqual(inexistente.statusCode, 404);
  assert.match(inexistente.body.mensaje, / sobre .+: /);
  assert.strictEqual((await manualProyecto(tokenContador, { id: 99999999 }, 5)).statusCode, 404);
  for (const proyectoId of ['abc', 0, -3, '1.5']) {
    const respuesta = await peticion(servidor.puerto, 'POST', '/tiempo/iniciar', { proyecto_id: proyectoId, mes: MES }, tokenContador);
    assert.strictEqual(respuesta.statusCode, 400, `proyecto_id ${proyectoId}`);
    assert.match(respuesta.body.mensaje, / sobre .+: /);
  }
  assert.deepStrictEqual(await enMarcha(contador), [enCurso.id], 'ningún rechazo detuvo el cronómetro en marcha');
  const lista = (await proyectosDelMes(tokenContador)).body.proyectos;
  assert.ok(!lista.some((p) => p.id === pausado.id || p.id === terminado.id), 'la lista solo trae activos');
  await detener(tokenContador);
}

async function testNoSeMezclaRenglonYProyectoNiSeAceptaUnoIncompleto() {
  const proyecto = await nuevoProyecto();
  const renglon = await nuevoRenglon(tokenContador);
  const mezclas = [
    { proyecto_id: proyecto.id, cliente_id: renglon.cliente.id, mes: MES },
    { proyecto_id: proyecto.id, tipo_id: renglon.tipo.id, mes: MES },
    { proyecto_id: proyecto.id, cliente_id: renglon.cliente.id, tipo_id: renglon.tipo.id, mes: MES },
  ];
  for (const cuerpo of mezclas) {
    for (const ruta of ['/tiempo/iniciar', '/tiempo/manual']) {
      const respuesta = await peticion(servidor.puerto, 'POST', ruta, { ...cuerpo, minutos: 5 }, tokenContador);
      assert.strictEqual(respuesta.statusCode, 400, `${ruta} ${JSON.stringify(cuerpo)}`);
      assert.match(respuesta.body.mensaje, / sobre .+: /);
    }
  }
  const sinMes = await peticion(servidor.puerto, 'POST', '/tiempo/iniciar', { proyecto_id: proyecto.id }, tokenContador);
  assert.strictEqual(sinMes.statusCode, 400);
  const mesMalo = await peticion(servidor.puerto, 'POST', '/tiempo/manual', { proyecto_id: proyecto.id, mes: '2026-13', minutos: 5 }, tokenContador);
  assert.strictEqual(mesMalo.statusCode, 400);
  const mezclaEnLista = await peticion(
    servidor.puerto, 'GET', `/tiempo?proyecto_id=${proyecto.id}&cliente_id=${renglon.cliente.id}&mes=${MES}`, null, tokenContador
  );
  assert.strictEqual(mezclaEnLista.statusCode, 400);
  const filas = await query('SELECT COUNT(*) AS n FROM registros_tiempo WHERE proyecto_id = ?', [proyecto.id]);
  assert.strictEqual(filas[0].n, 0, 'los rechazados no guardaron nada');
  assert.deepStrictEqual(await enMarcha(contador), []);
}

async function testTiempoManualEnProyectoYSuListaPropia() {
  const proyecto = await nuevoProyecto();
  const uno = await manualProyecto(tokenContador, proyecto, 1);
  assert.strictEqual(uno.statusCode, 201);
  assert.strictEqual(uno.body.bloque.minutos, 1);
  assert.strictEqual(uno.body.bloque.manual, true);
  assert.strictEqual(uno.body.bloque.cobrable, false);
  assert.strictEqual(uno.body.bloque.proyecto_id, proyecto.id);
  assert.strictEqual(uno.body.bloque.proyecto_nombre, proyecto.nombre);
  assert.strictEqual(uno.body.bloque.cliente_id, null);
  assert.match(uno.body.bloque.inicio, FORMATO_FECHA);
  const maximo = await manualProyecto(tokenContador, proyecto, 1440);
  assert.strictEqual(maximo.statusCode, 201);
  for (const minutos of [0, -5, 1441, 1.5, '30', null, undefined, 'abc', true]) {
    const respuesta = await manualProyecto(tokenContador, proyecto, minutos);
    assert.strictEqual(respuesta.statusCode, 400, `minutos ${JSON.stringify(minutos)}`);
    assert.match(respuesta.body.mensaje, / sobre .+: /);
  }
  const otroMes = await manualProyecto(tokenContador, proyecto, 7, '2026-10');
  assert.strictEqual(otroMes.statusCode, 201);

  const propios = await bloquesDe(tokenContador, proyecto);
  assert.strictEqual(propios.statusCode, 200);
  assert.deepStrictEqual(propios.body.bloques.map((b) => b.id), [uno.body.bloque.id, maximo.body.bloque.id], 'solo el mes pedido, en orden');
  assert.deepStrictEqual(Object.keys(propios.body.bloques[0]).sort(), [
    'cliente', 'cliente_id', 'cobrable', 'fin', 'id', 'inicio', 'manual', 'mes', 'minutos', 'proyecto_id', 'proyecto_nombre', 'tipo', 'tipo_id',
  ]);

  const ajeno = await bloquesDe(tokenOtroContador, proyecto);
  assert.strictEqual(ajeno.statusCode, 200);
  assert.deepStrictEqual(ajeno.body.bloques, [], 'otro usuario no ve mis bloques del proyecto');
  assert.strictEqual((await bloquesDe(tokenContador, { id: 'abc' })).statusCode, 400);
  assert.strictEqual((await bloquesDe(tokenContador, { id: 99999999 })).statusCode, 404);
}

async function testBorrarYDetenerSiguenSiendoSoloDeLoPropio() {
  const proyecto = await nuevoProyecto();
  const mio = (await manualProyecto(tokenContador, proyecto, 15)).body.bloque;
  const arrancado = (await iniciarProyecto(tokenContador, proyecto)).body.activo;

  assert.strictEqual((await borrar(tokenOtroContador, mio.id)).statusCode, 404, 'no borra el bloque ajeno');
  assert.strictEqual((await borrar(tokenOtroContador, arrancado.id)).statusCode, 404);
  assert.strictEqual((await detener(tokenOtroContador)).statusCode, 404, 'no detiene el ajeno');
  assert.strictEqual((await activo(tokenOtroContador)).body.activo, null);
  assert.strictEqual((await activo(tokenContador)).body.activo.id, arrancado.id);

  assert.strictEqual((await borrar(tokenContador, mio.id)).statusCode, 200);
  assert.deepStrictEqual((await bloquesDe(tokenContador, proyecto)).body.bloques, []);
  await detener(tokenContador);
}

async function testProyectoConBloquesNoSePuedeBorrar() {
  const proyecto = await nuevoProyecto();
  await manualProyecto(tokenContador, proyecto, 10);
  await assert.rejects(query('DELETE FROM proyectos WHERE id = ?', [proyecto.id]), /foreign key/i);
  assert.ok(await ProyectoModel.obtener(proyecto.id), 'el proyecto sigue ahí');
  const sinBloques = await nuevoProyecto();
  await query('DELETE FROM proyectos WHERE id = ?', [sinBloques.id]);
}

async function testListaDeProyectosConMinutosPropiosDelMes() {
  const conCliente = await nuevoProyecto({ nombre: 'zz_test_ Proyecto horas A' });
  const sinCliente = await nuevoProyecto({ nombre: 'zz_test_ Proyecto horas B', conCliente: false });
  const pausado = await nuevoProyecto({ estado: 'en_pausa' });
  await manualProyecto(tokenContador, conCliente, 30);
  await manualProyecto(tokenContador, conCliente, 45);
  await manualProyecto(tokenContador, conCliente, 500, '2026-10'); // otro mes: no cuenta
  await manualProyecto(tokenOtroContador, conCliente, 200); // de otra persona: no cuenta
  const enCurso = (await iniciarProyecto(tokenContador, sinCliente)).body.activo; // en marcha: no suma
  await envejecerBloque(contador, enCurso.id, 300);

  const { statusCode, body } = await proyectosDelMes(tokenContador);
  assert.strictEqual(statusCode, 200);
  assert.deepStrictEqual(Object.keys(body), ['proyectos', 'habilitado']);
  assert.strictEqual(body.habilitado, true);
  const mios = body.proyectos.filter((p) => p.id === conCliente.id || p.id === sinCliente.id || p.id === pausado.id);
  assert.deepStrictEqual(
    mios.map((p) => [p.id, p.nombre, p.cliente_nombre, p.minutos]),
    [
      [conCliente.id, conCliente.nombre, clienteDelProyecto.nombre, 75],
      [sinCliente.id, sinCliente.nombre, null, 0],
    ],
    'solo activos, por nombre, con los minutos propios y terminados del mes'
  );
  assert.deepStrictEqual(Object.keys(mios[0]).sort(), ['cliente_nombre', 'id', 'minutos', 'nombre']);
  assert.strictEqual(typeof mios[0].minutos, 'number');
  await detener(tokenContador);
  const alDetener = (await proyectosDelMes(tokenContador)).body.proyectos.find((p) => p.id === sinCliente.id);
  assert.strictEqual(alDetener.minutos, 300, 'al detener ya suma');

  const delOtro = (await proyectosDelMes(tokenOtroContador)).body.proyectos.find((p) => p.id === conCliente.id);
  assert.strictEqual(delOtro.minutos, 200, 'cada quien ve sus propios minutos');
  assert.strictEqual((await proyectosDelMes(tokenAuxiliar)).statusCode, 200, 'el auxiliar también registra horas');
  assert.strictEqual((await proyectosDelMes(tokenContador, '2026-13')).statusCode, 400);
  assert.strictEqual((await peticion(servidor.puerto, 'GET', '/tiempo/proyectos', null, tokenContador)).statusCode, 400);
}

async function testLosBloquesDeProyectoNoRompenLaListaDelMesNiSuman() {
  const proyecto = await nuevoProyecto();
  const renglon = await nuevoRenglon(tokenContador);
  await peticion(servidor.puerto, 'POST', '/tiempo/manual', { cliente_id: renglon.cliente.id, tipo_id: renglon.tipo.id, mes: MES, minutos: 40 }, tokenContador);
  await manualProyecto(tokenContador, proyecto, 90);
  const lista = await peticion(servidor.puerto, 'GET', `/actividades?mes=${MES}`, null, tokenContador);
  assert.strictEqual(lista.statusCode, 200);
  assert.ok(lista.body.actividades.every((r) => r.cliente_id !== null && r.tipo_id !== null), 'ningún renglón sin cliente ni tipo');
  const mio = lista.body.actividades.find((r) => r.cliente_id === renglon.cliente.id && r.tipo_id === renglon.tipo.id);
  assert.strictEqual(mio.minutos, 40, 'el renglón no suma el tiempo del proyecto');
}

async function testSoloContadorYAuxiliarEnLasRutasNuevas() {
  for (const cuenta of [administrador, sistema]) {
    const token = await iniciarSesion(servidor.puerto, cuenta.correo, cuenta.password);
    assert.strictEqual((await proyectosDelMes(token)).statusCode, 403);
    assert.strictEqual((await peticion(servidor.puerto, 'POST', '/tiempo/iniciar', { proyecto_id: 1, mes: MES }, token)).statusCode, 403);
    assert.strictEqual((await peticion(servidor.puerto, 'POST', '/tiempo/manual', { proyecto_id: 1, mes: MES, minutos: 5 }, token)).statusCode, 403);
    assert.strictEqual((await peticion(servidor.puerto, 'GET', `/tiempo?proyecto_id=1&mes=${MES}`, null, token)).statusCode, 403);
  }
  assert.strictEqual((await proyectosDelMes(undefined)).statusCode, 401);
}

describe('/tiempo con proyectos especiales (rebanada 129)', () => {
  before(async () => {
    await prepararBaseDeDatos();
    await limpiarProyectosDePrueba();
    contador = await crearUsuarioDePrueba('contador');
    otroContador = await crearUsuarioDePrueba('contador');
    auxiliar = await crearUsuarioDePrueba('auxiliar');
    administrador = await crearUsuarioDePrueba('administrador');
    sistema = await crearUsuarioDePrueba('usuarios_de_sistema');
    clienteDelProyecto = await crearClienteDePrueba(contador.id);
    servidor = await iniciarServidor();
    tokenContador = await iniciarSesion(servidor.puerto, contador.correo, contador.password);
    tokenOtroContador = await iniciarSesion(servidor.puerto, otroContador.correo, otroContador.password);
    tokenAuxiliar = await iniciarSesion(servidor.puerto, auxiliar.correo, auxiliar.password);
  });

  after(async () => {
    await servidor.cerrar();
    await limpiarProyectosDePrueba();
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('el esquema es repetible, tiene llave RESTRICT e índice y no toca las filas existentes', testEsquemaRepetibleConLlaveRestrictIndiceYSinPerderFilas);
  test('la base no acepta mezclar renglón y proyecto en un bloque', testLaBaseNoAceptaMezclarRenglonYProyecto);
  test('iniciar un proyecto deja el cronómetro con su nombre y sin cobrable', testIniciarUnProyectoDejaElCronometroConSuNombre);
  test('sigue habiendo un solo cronómetro entre renglones y proyectos', testSigueHabiendoUnSoloCronometroEntreRenglonesYProyectos);
  test('iniciar simultáneo de proyecto y renglón deja un solo cronómetro', testDosIniciarSimultaneosMezclandoProyectoYRenglonDejanUnoSolo);
  test('solo proyectos activos; el rechazo no toca el cronómetro en marcha', testSoloProyectosActivosYElRechazoNoTocaElCronometro);
  test('no se mezcla renglón y proyecto (400)', testNoSeMezclaRenglonYProyectoNiSeAceptaUnoIncompleto);
  test('tiempo manual en un proyecto y su lista propia', testTiempoManualEnProyectoYSuListaPropia);
  test('borrar y detener siguen siendo solo de lo propio', testBorrarYDetenerSiguenSiendoSoloDeLoPropio);
  test('un proyecto con bloques no se puede borrar', testProyectoConBloquesNoSePuedeBorrar);
  test('GET /tiempo/proyectos: activos con los minutos propios del mes', testListaDeProyectosConMinutosPropiosDelMes);
  test('los bloques de proyecto no rompen ni suman en la lista del mes', testLosBloquesDeProyectoNoRompenLaListaDelMesNiSuman);
  test('las rutas nuevas son solo de contador y auxiliar', testSoloContadorYAuxiliarEnLasRutasNuevas);
});
