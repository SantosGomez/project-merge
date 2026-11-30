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
const CaseModel = require('../src/models/CaseModel');
const { formatLocalDate, formatearFechaISO } = require('../src/utils/dateUtils');

// Formato de hora local de RNF-2: sin `T`, sin `Z` y sin milisegundos.
const FORMATO_FECHA_LOCAL = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

// El contador captura el vencimiento; en las altas de prueba va después de cualquier fecha de inicio usada.
const VENCE = '2027-02-26';

/**
 * Pruebas de integración de las rutas de casos (caseRoutes).
 * RF-09, RF-10, RF-15, RF-16, RF-17 a RF-22, RF-23, RF-46, RF-48, RNF-2, RNF-5, RNF-6.
 *
 * Levanta la aplicación real en un puerto libre y hace peticiones HTTP reales.
 * Requiere MariaDB en marcha (XAMPP, puerto 3306, base delgrow_contadores).
 *
 * Aislamiento (plan 9.2 y 9.3): cada ejecución crea sus propios contadores y su
 * propio administrador con prefijo `zz_test_` en vez de depender de
 * `contador_seed`/`admin_seed`; el `after` cierra el servidor, borra solo los
 * datos que este proceso registró (casos por contador_id y sesiones por
 * usuario_id) y cierra el pool.
 */

let servidor;
let contador;
let contadorAjeno;
let administrador;
let tokenContador;
let tokenAjeno;
let tokenAdmin;
let clienteDelContador;
let otroClienteDelContador;

async function iniciarSesionDe(usuario) {
  return iniciarSesion(servidor.puerto, usuario.correo, usuario.password);
}

/**
 * Calcula un id de caso que no existe: el máximo actual más un margen amplio.
 * Evita depender de un número fijo (aislamiento, plan 9.3).
 * @returns {Promise<number>} Id de caso inexistente.
 */
async function idDeCasoInexistente() {
  const filas = await query('SELECT COALESCE(MAX(id), 0) + 1000 AS id FROM casos');
  return Number(filas[0].id);
}

// ---------- RF-17, RF-18: registrar caso con cliente y prioridad válidos ----------
async function testRegistrarCasoValido() {
  const respuesta = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', fecha_vencimiento: VENCE },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 201, 'debe responder 201 al crear caso');
  assert.ok(respuesta.body.mensaje.includes('Caso registrado correctamente'), 'debe incluir mensaje de éxito');
  assert.ok(respuesta.body.caso, 'debe incluir el caso creado');
  assert.strictEqual(respuesta.body.caso.cliente, clienteDelContador.nombre, 'cliente debe ser el nombre del catálogo');
  assert.strictEqual(respuesta.body.caso.cliente_id, clienteDelContador.id, 'cliente_id debe coincidir');
  assert.strictEqual(respuesta.body.caso.prioridad, 'Alta', 'prioridad debe coincidir');
  assert.strictEqual(respuesta.body.caso.estado, 'Pendiente', 'estado debe ser Pendiente automático (RF-18)');

  // El id devuelto es un número y el caso queda asignado al contador autenticado (RF-17).
  const casoId = respuesta.body.caso.id;
  assert.ok(Number.isInteger(casoId) && casoId > 0, 'el id del caso creado debe ser un número entero');
  assert.strictEqual(
    respuesta.body.caso.contador_id,
    contador.id,
    'el caso debe quedar asignado al contador que inició sesión'
  );

  // El registro deja exactamente un caso para ese contador, sin duplicados (plan 9.9).
  const misCasos = await peticion(servidor.puerto, 'GET', '/casos/mis-casos', null, tokenContador);
  assert.strictEqual(misCasos.statusCode, 200, 'debe responder 200 al consultar los casos propios');
  assert.ok(Array.isArray(misCasos.body.casos), 'debe devolver un array de casos propios');
  assert.strictEqual(misCasos.body.casos.length, 1, 'el contador debe tener exactamente un caso, sin duplicados');
  assert.strictEqual(misCasos.body.casos[0].id, casoId, 'los casos propios deben incluir el caso recién creado');
}

// ---------- RF-19: cliente faltante ----------
async function testRegistroSinClienteRechaza() {
  const respuesta = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { prioridad: 'Alta' },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 400, 'debe responder 400 sin cliente');
  assert.ok(respuesta.body.mensaje.includes('cliente'), 'mensaje debe mencionar cliente');
}

// ---------- RF-20: prioridad inválida ----------
async function testRegistroConPrioridadInvalidaRechaza() {
  const respuesta = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Urgente' },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 400, 'debe responder 400 con prioridad inválida');
  assert.ok(respuesta.body.mensaje.includes('prioridad'), 'mensaje debe mencionar prioridad');
}

// ---------- RF-21: cliente demasiado largo (> 80 caracteres) ----------
async function testRegistroClienteDemasiadoLargoRechaza() {
  const clienteLargo = 'A'.repeat(81);
  const respuesta = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente: clienteLargo, prioridad: 'Media', fecha_vencimiento: VENCE },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 400, 'debe responder 400 con cliente demasiado largo');
  assert.ok(respuesta.body.mensaje.includes('80'), 'mensaje debe indicar el máximo de 80 caracteres');
}

// ---------- RF-22: cambiar estado y prioridad de caso propio ----------
async function testCambiarEstadoYPrioridadCasoPropio() {
  // Crear un caso primero
  const crearResp = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Media', fecha_vencimiento: VENCE },
    tokenContador
  );
  assert.strictEqual(crearResp.statusCode, 201, 'caso debe crearse');
  const casoId = crearResp.body.caso.id;
  assert.ok(Number.isInteger(casoId) && casoId > 0, 'el caso creado debe tener un id numérico');

  // Cambiar estado a "En proceso"
  const estadoResp = await peticion(
    servidor.puerto,
    'PATCH',
    `/casos/${casoId}`,
    { estado: 'En proceso' },
    tokenContador
  );
  assert.strictEqual(estadoResp.statusCode, 200, 'debe responder 200 al cambiar estado');
  assert.strictEqual(estadoResp.body.caso.estado, 'En proceso', 'estado debe ser En proceso');

  // Cambiar prioridad a "Alta"
  const prioridadResp = await peticion(
    servidor.puerto,
    'PATCH',
    `/casos/${casoId}`,
    { prioridad: 'Alta' },
    tokenContador
  );
  assert.strictEqual(prioridadResp.statusCode, 200, 'debe responder 200 al cambiar prioridad');
  assert.strictEqual(prioridadResp.body.caso.prioridad, 'Alta', 'prioridad debe ser Alta');

  // Cliente no editable: seguir siendo el mismo
  assert.strictEqual(prioridadResp.body.caso.cliente, clienteDelContador.nombre, 'cliente no debe cambiar');
}

// ---------- RF-10 y RF-09: cambiar caso ajeno es acceso denegado ----------
async function testCambiarCasoAjenoEsDenegado() {
  // Crear un caso como el contador dueño
  const crearResp = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Baja', fecha_vencimiento: VENCE },
    tokenContador
  );
  assert.strictEqual(crearResp.statusCode, 201, 'el caso ajeno debe crearse');
  const casoId = crearResp.body.caso.id;

  // Comprobación 1 (RF-10): otro contador intenta cambiar el caso y recibe acceso denegado.
  const patchAjeno = await peticion(
    servidor.puerto,
    'PATCH',
    `/casos/${casoId}`,
    { estado: 'Finalizado' },
    tokenAjeno
  );
  assert.strictEqual(patchAjeno.statusCode, 403, 'otro contador debe recibir 403 al intentar cambiar caso ajeno');
  assert.ok(patchAjeno.body.mensaje.includes('Acceso denegado'), 'mensaje debe ser de acceso denegado');

  // Comprobación 2 (RF-09): el administrador es de solo consulta y tampoco puede cambiar el caso.
  const patchAdmin = await peticion(
    servidor.puerto,
    'PATCH',
    `/casos/${casoId}`,
    { estado: 'Finalizado' },
    tokenAdmin
  );
  assert.strictEqual(patchAdmin.statusCode, 403, 'el administrador debe recibir 403 al intentar cambiar un caso');
  assert.ok(
    patchAdmin.body.mensaje.includes('Acceso denegado') || patchAdmin.body.mensaje.includes('Rol insuficiente'),
    'mensaje debe ser de acceso denegado'
  );

  // Ninguno de los dos intentos modificó el caso: sigue Pendiente para su dueño.
  const misCasos = await peticion(servidor.puerto, 'GET', '/casos/mis-casos', null, tokenContador);
  const caso = misCasos.body.casos.find((fila) => fila.id === casoId);
  assert.ok(caso, 'el caso ajeno debe seguir existiendo para su dueño');
  assert.strictEqual(caso.estado, 'Pendiente', 'los intentos denegados no deben modificar el caso');
}

// ---------- RF-16: caso inexistente devuelve 404 ----------
async function testCasoInexistenteDevuelve404() {
  const casoInexistente = await idDeCasoInexistente();

  const respuesta = await peticion(
    servidor.puerto,
    'PATCH',
    `/casos/${casoInexistente}`,
    { estado: 'Finalizado' },
    tokenContador
  );
  assert.strictEqual(respuesta.statusCode, 404, 'debe responder 404 para caso inexistente');
  assert.ok(respuesta.body.mensaje.includes('No se encontró el caso'), 'mensaje debe indicar no encontrado');
}

/**
 * Comprueba que las fechas del caso devuelto son texto en hora local y que
 * coinciden con la fila guardada (RF-48, RNF-2, criterio 23).
 * @param {Object} caso - Caso devuelto por la API.
 * @param {string} origen - Petición que lo devolvió, para el mensaje del aserto.
 */
async function comprobarFechasEnHoraLocal(caso, origen) {
  const filas = await query('SELECT creado_en, actualizado_en FROM casos WHERE id = ?', [caso.id]);
  for (const campo of ['creado_en', 'actualizado_en']) {
    assert.strictEqual(typeof caso[campo], 'string', `${origen}: ${campo} debe llegar como texto`);
    assert.match(caso[campo], FORMATO_FECHA_LOCAL, `${origen}: ${campo} debe tener el formato YYYY-MM-DD HH:mm:ss`);
    assert.strictEqual(
      caso[campo],
      formatLocalDate(filas[0][campo]),
      `${origen}: ${campo} debe coincidir con la hora local guardada en la base de datos`
    );
  }
}

// ---------- RF-48, RNF-2, criterio 23: fechas del caso en hora local ----------
async function testFechasDelCasoEnHoraLocal() {
  const crearResp = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Baja', fecha_vencimiento: VENCE },
    tokenContador
  );
  assert.strictEqual(crearResp.statusCode, 201, 'el caso debe crearse');
  await comprobarFechasEnHoraLocal(crearResp.body.caso, 'POST /casos');

  const patchResp = await peticion(
    servidor.puerto,
    'PATCH',
    `/casos/${crearResp.body.caso.id}`,
    { estado: 'En proceso' },
    tokenContador
  );
  assert.strictEqual(patchResp.statusCode, 200, 'el caso debe actualizarse');
  await comprobarFechasEnHoraLocal(patchResp.body.caso, 'PATCH /casos/:id');

  const misCasos = await peticion(servidor.puerto, 'GET', '/casos/mis-casos', null, tokenContador);
  assert.strictEqual(misCasos.statusCode, 200, 'los casos propios deben listarse');
  const propio = misCasos.body.casos.find((caso) => caso.id === crearResp.body.caso.id);
  assert.ok(propio, 'el caso creado debe aparecer en los casos propios');
  await comprobarFechasEnHoraLocal(propio, 'GET /casos/mis-casos');
}

// ---------- RF-46, RF-09, RF-16, criterios 13 y 37: el perfil se comprueba antes de buscar el caso ----------
async function testPerfilSeCompruebaAntesDelCaso() {
  const sistema = await crearUsuarioDePrueba('usuarios_de_sistema');
  const tokenSistema = await iniciarSesionDe(sistema);
  const casoInexistente = await idDeCasoInexistente();

  const crearResp = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Media', fecha_vencimiento: VENCE },
    tokenContador
  );
  assert.strictEqual(crearResp.statusCode, 201, 'el caso del contador debe crearse');
  const casoExistente = crearResp.body.caso.id;

  // Ni el administrador ni usuarios_de_sistema averiguan si el caso existe: siempre acceso denegado.
  for (const [perfil, token] of [['administrador', tokenAdmin], ['usuarios_de_sistema', tokenSistema]]) {
    for (const [descripcion, casoId] of [['inexistente', casoInexistente], ['existente', casoExistente]]) {
      for (const cambio of [{ estado: 'Finalizado' }, { prioridad: 'Alta' }]) {
        const respuesta = await peticion(servidor.puerto, 'PATCH', `/casos/${casoId}`, cambio, token);
        assert.strictEqual(respuesta.statusCode, 403, `${perfil} sobre un caso ${descripcion} debe recibir 403`);
        assert.match(
          String(respuesta.body.mensaje),
          /Acceso denegado|Rol insuficiente/,
          `${perfil} sobre un caso ${descripcion}: el aviso debe ser de acceso denegado`
        );
      }
    }
  }

  // Un contador sí recibe no encontrado para un caso inexistente (RF-16).
  const contadorInexistente = await peticion(
    servidor.puerto,
    'PATCH',
    `/casos/${casoInexistente}`,
    { estado: 'Finalizado' },
    tokenContador
  );
  assert.strictEqual(contadorInexistente.statusCode, 404, 'un contador sobre un caso inexistente debe recibir 404');
  assert.ok(contadorInexistente.body.mensaje.includes('No se encontró'), 'el aviso debe ser de no encontrado');

  // Registrar un caso como administrador sigue denegado (criterio 13).
  const registroAdmin = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', fecha_vencimiento: VENCE },
    tokenAdmin
  );
  assert.strictEqual(registroAdmin.statusCode, 403, 'el administrador no debe poder registrar casos');

  // Registrar un caso como usuarios_de_sistema también está denegado y no crea nada (criterios 13 y 37).
  const registroSistema = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', fecha_vencimiento: VENCE },
    tokenSistema
  );
  assert.strictEqual(registroSistema.statusCode, 403, 'usuarios_de_sistema no debe poder registrar casos');
  const casosSistema = await query('SELECT COUNT(*) AS total FROM casos WHERE contador_id = ?', [sistema.id]);
  assert.strictEqual(Number(casosSistema[0].total), 0, 'usuarios_de_sistema no debe tener casos');

  // Ningún intento denegado modificó el caso existente.
  const filas = await query('SELECT estado, prioridad FROM casos WHERE id = ?', [casoExistente]);
  assert.strictEqual(filas[0].estado, 'Pendiente', 'los intentos denegados no deben modificar el estado');
  assert.strictEqual(filas[0].prioridad, 'Media', 'los intentos denegados no deben modificar la prioridad');
}

// ---------- Fecha de inicio: sin desplazamiento y sin colgar el servidor ----------
async function testFechaInicioSeGuardaSinDesplazar() {
  const crear = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', fecha_inicio: '31-12-2026', fecha_vencimiento: VENCE },
    tokenContador
  );

  assert.strictEqual(crear.statusCode, 201, 'debe aceptar una fecha real DD-MM-AAAA');
  assert.match(
    String(crear.body.caso.fecha_inicio),
    /^2026-12-31/,
    'la fecha de inicio no debe desplazarse al día anterior por la zona horaria'
  );
  assert.strictEqual(
    String(crear.body.caso.fecha_vencimiento).slice(0, 10),
    VENCE,
    'el vencimiento es el que capturó el contador, no depende de la prioridad'
  );
}

// ---------- Vencimiento capturado por el contador ----------
async function testVencimientoCapturadoEnDDMMAAAA() {
  const crear = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Baja', fecha_inicio: '01-12-2026', fecha_vencimiento: '03-12-2026' },
    tokenContador
  );

  assert.strictEqual(crear.statusCode, 201, 'acepta el vencimiento en DD-MM-AAAA');
  assert.strictEqual(String(crear.body.caso.fecha_vencimiento).slice(0, 10), '2026-12-03', 'sin desplazarse un día');
}

async function testVencimientoFaltanteOInvalidoResponde400() {
  const antes = await query('SELECT COUNT(*) AS total FROM casos WHERE contador_id = ?', [contador.id]);
  const invalidos = [
    {},
    { fecha_vencimiento: '' },
    { fecha_vencimiento: '31-02-2027' },
    { fecha_vencimiento: 20270101 },
    { fecha_inicio: '10-12-2026', fecha_vencimiento: '09-12-2026' },
  ];

  for (const extra of invalidos) {
    const respuesta = await peticion(
      servidor.puerto,
      'POST',
      '/casos',
      { cliente_id: clienteDelContador.id, prioridad: 'Alta', ...extra },
      tokenContador
    );
    assert.strictEqual(respuesta.statusCode, 400, `${JSON.stringify(extra)} debe responder 400`);
    assert.match(String(respuesta.body.mensaje), /vencimiento/i, 'el aviso va sobre el vencimiento');
  }

  const despues = await query('SELECT COUNT(*) AS total FROM casos WHERE contador_id = ?', [contador.id]);
  assert.strictEqual(Number(despues[0].total), Number(antes[0].total), 'ningún intento inválido registra un caso');
}

async function testVencimientoAnteriorAHoySinFechaInicioResponde400() {
  // Sin fecha de inicio se usa hoy: un vencimiento de ayer no es válido
  const respuesta = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', fecha_vencimiento: '2020-01-01' },
    tokenContador
  );
  assert.strictEqual(respuesta.statusCode, 400);
  assert.match(String(respuesta.body.mensaje), /vencimiento/i);
}

async function testFechaInicioInvalidaResponde400() {
  const antes = await query('SELECT COUNT(*) AS total FROM casos WHERE contador_id = ?', [contador.id]);

  const respuesta = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', fecha_inicio: '31-02-2026', fecha_vencimiento: VENCE },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 400, 'una fecha imposible debe rechazarse con 400');
  assert.match(String(respuesta.body.mensaje), /Fecha de inicio no válida/, 'el aviso va sobre la fecha');

  const despues = await query('SELECT COUNT(*) AS total FROM casos WHERE contador_id = ?', [contador.id]);
  assert.strictEqual(
    Number(despues[0].total),
    Number(antes[0].total),
    'una fecha inválida no debe registrar ningún caso'
  );
}

// ---------- Descripción y observaciones (RF-21, RF-37) ----------
async function testCasoConDescripcionYObservacionesSeGuarda() {
  const descripcion = 'Cliente distribuidora de abarrotes, zona centro';
  const observaciones = 'Lunes y miércoles de 9 a 14. Contacto: María López.';

  const crear = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', descripcion, observaciones, fecha_vencimiento: VENCE },
    tokenContador
  );

  assert.strictEqual(crear.statusCode, 201, 'debe aceptar descripción y observaciones');
  assert.strictEqual(crear.body.caso.descripcion, descripcion, 'descripción se guarda');
  assert.strictEqual(crear.body.caso.observaciones, observaciones, 'observaciones se guarda');

  const misCasos = await peticion(servidor.puerto, 'GET', '/casos/mis-casos', null, tokenContador);
  assert.strictEqual(misCasos.statusCode, 200, 'debe listar los casos propios');
  const propio = misCasos.body.casos.find((caso) => caso.id === crear.body.caso.id);
  assert.ok(propio, 'el caso creado aparece en los casos propios');
  assert.strictEqual(propio.descripcion, descripcion, 'descripción se lee desde mis casos');
  assert.strictEqual(propio.observaciones, observaciones, 'observaciones se lee desde mis casos');
}

async function testDescripcionDemasiadoLargaResponde400() {
  const descripcion = 'x'.repeat(1001);

  const respuesta = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', descripcion, fecha_vencimiento: VENCE },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 400, 'descripción de 1001 caracteres debe rechazarse');
  assert.match(String(respuesta.body.mensaje), /descripción/, 'el aviso va sobre la descripción');
}

async function testObservacionesDemasiadoLargaResponde400() {
  const observaciones = 'x'.repeat(2001);

  const respuesta = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', observaciones, fecha_vencimiento: VENCE },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 400, 'observaciones de 2001 caracteres debe rechazarse');
  assert.match(String(respuesta.body.mensaje), /observaciones/, 'el aviso va sobre las observaciones');
}

async function testDescripcionYObservacionesNoTextoResponde400() {
  const respuesta = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', descripcion: 42, observaciones: ['no'], fecha_vencimiento: VENCE },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 400, 'descripción y observaciones no texto deben rechazarse');
  assert.match(
    String(respuesta.body.mensaje),
    /descripción|observaciones/,
    'el aviso va sobre el campo que no es texto'
  );
}

async function testCambiarPrioridadNoMueveVencimiento() {
  // Primero creamos un caso vía API con una fecha de inicio conocida
  const crear = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', fecha_inicio: '31-12-2026', fecha_vencimiento: VENCE },
    tokenContador
  );
  assert.strictEqual(crear.statusCode, 201, 'caso debe crearse');
  const casoId = crear.body.caso.id;

  // Cambiar la prioridad de Alta a Baja ya no mueve el vencimiento capturado
  const respuesta = await peticion(
    servidor.puerto,
    'PATCH',
    `/casos/${casoId}`,
    { prioridad: 'Baja' },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 200, 'debe actualizarse cambiando prioridad');
  assert.strictEqual(respuesta.body.caso.prioridad, 'Baja');
  assert.strictEqual(
    String(respuesta.body.caso.fecha_vencimiento).slice(0, 10),
    VENCE,
    'el vencimiento no depende de la prioridad'
  );
  // La fecha de inicio no cambió, debe mantenerse
  assert.match(
    String(respuesta.body.caso.fecha_inicio),
    /^2026-12-31/,
    'la fecha de inicio no debió cambiar'
  );
}

async function testCambiarSoloEstadoNoRecalculaVencimiento() {
  // Primero creamos un caso vía API
  const crear = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Alta', fecha_inicio: '31-12-2026', fecha_vencimiento: VENCE },
    tokenContador
  );
  assert.strictEqual(crear.statusCode, 201, 'caso debe crearse');
  const casoId = crear.body.caso.id;

  // Al cambiar solo el estado a 'Finalizado', el vencimiento no debería cambiar
  const respuesta = await peticion(
    servidor.puerto,
    'PATCH',
    `/casos/${casoId}`,
    { estado: 'Finalizado' },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 200, 'debe actualizarse cambiando solo estado');
  assert.strictEqual(
    String(respuesta.body.caso.fecha_vencimiento).slice(0, 10),
    VENCE,
    'el vencimiento no cambia al cambiar solo el estado'
  );
}

async function testCambiarPrioridadYEstadoTransaccional() {
  // Primero creamos un caso vía API
  const crear = await peticion(
    servidor.puerto,
    'POST',
    '/casos',
    { cliente_id: clienteDelContador.id, prioridad: 'Media', fecha_inicio: '31-12-2026', fecha_vencimiento: VENCE },
    tokenContador
  );
  assert.strictEqual(crear.statusCode, 201, 'debe crearse el caso');
  const casoId = crear.body.caso.id;

  // Cambiar prioridad a Alta Y estado a En proceso en una sola petición
  const respuesta = await peticion(
    servidor.puerto,
    'PATCH',
    `/casos/${casoId}`,
    { prioridad: 'Alta', estado: 'En proceso' },
    tokenContador
  );

  assert.strictEqual(respuesta.statusCode, 200, 'debe actualizarse');
  assert.strictEqual(respuesta.body.caso.prioridad, 'Alta', 'la prioridad también debe actualizarse');
  assert.match(
    String(respuesta.body.caso.estado),
    /En proceso/,
    'el estado también debe actualizarse'
  );
}

describe('rutas de casos', () => {
  before(async () => {
    await prepararBaseDeDatos();
    contador = await crearUsuarioDePrueba('contador');
    contadorAjeno = await crearUsuarioDePrueba('contador');
    administrador = await crearUsuarioDePrueba('administrador');
    clienteDelContador = await crearClienteDePrueba(contador.id);
    otroClienteDelContador = await crearClienteDePrueba(contador.id);
    servidor = await iniciarServidor();
    tokenContador = await iniciarSesionDe(contador);
    tokenAjeno = await iniciarSesionDe(contadorAjeno);
    tokenAdmin = await iniciarSesionDe(administrador);
  });

  after(async () => {
    await servidor.cerrar();
    await limpiarDatosDePrueba();
    await cerrarBaseDeDatos();
  });

  test('registrar un caso válido crea un solo caso Pendiente del contador', testRegistrarCasoValido);
  test('registrar sin cliente responde 400', testRegistroSinClienteRechaza);
  test('registrar con prioridad inválida responde 400', testRegistroConPrioridadInvalidaRechaza);
  test('registrar con cliente de más de 80 caracteres responde 400', testRegistroClienteDemasiadoLargoRechaza);
  test('descripción y observaciones se guardan y aparecen en mis casos', testCasoConDescripcionYObservacionesSeGuarda);
  test('descripción de más de 1000 caracteres responde 400', testDescripcionDemasiadoLargaResponde400);
  test('observaciones de más de 2000 caracteres responde 400', testObservacionesDemasiadoLargaResponde400);
  test('descripción y observaciones que no son texto responden 400', testDescripcionYObservacionesNoTextoResponde400);
  test('cambiar estado y prioridad de un caso propio actualiza el caso', testCambiarEstadoYPrioridadCasoPropio);
  test('cambiar un caso ajeno es acceso denegado para otro contador y para el administrador', testCambiarCasoAjenoEsDenegado);
  test('un caso inexistente responde 404', testCasoInexistenteDevuelve404);
  test('crear y cambiar un caso devuelve las fechas en hora local YYYY-MM-DD HH:mm:ss', testFechasDelCasoEnHoraLocal);
  test('la fecha de inicio se guarda sin desplazarse y calcula el vencimiento', testFechaInicioSeGuardaSinDesplazar);
  test(
    'una fecha de inicio imposible responde 400 sin colgar el servidor',
    { timeout: 5000 },
    testFechaInicioInvalidaResponde400
  );
  test('un perfil que no es contador recibe 403 exista o no el caso, y un contador recibe 404', testPerfilSeCompruebaAntesDelCaso);
  test('el vencimiento se acepta en DD-MM-AAAA sin desplazarse', testVencimientoCapturadoEnDDMMAAAA);
  test('registrar sin vencimiento, con uno inválido o anterior al inicio responde 400', testVencimientoFaltanteOInvalidoResponde400);
  test('sin fecha de inicio, un vencimiento anterior a hoy responde 400', testVencimientoAnteriorAHoySinFechaInicioResponde400);
  test('cambiar prioridad no mueve el vencimiento', testCambiarPrioridadNoMueveVencimiento);
  test('cambiar solo estado no recalcula el vencimiento', testCambiarSoloEstadoNoRecalculaVencimiento);
  test('cambiar prioridad y estado actualiza todo en una transacción', testCambiarPrioridadYEstadoTransaccional);
  test('editar cliente, descripción y observaciones los guarda', testEditarClienteDescripcionYObservaciones);
  test('vaciar descripción y observaciones guarda null', testVaciarDescripcionYObservacionesGuardaNull);
  test('cambiar la fecha de inicio no mueve el vencimiento', testCambiarFechaInicioNoMueveVencimiento);
  test('el vencimiento se edita y debe quedar en o después del inicio', testEditarVencimiento);
  test('una edición con un dato inválido responde 400 y no guarda nada', testEdicionInvalidaNoGuardaNada);
  test('sin campos editables responde 400', testEdicionSinCamposEditablesResponde400);
  test('un caso nuevo no es importante ni tiene fecha de en proceso', testCasoNuevoNoEsImportanteNiEstaEnProceso);
  test('pasar a En proceso guarda la fecha en hora local', testPasarAEnProcesoGuardaLaFecha);
  test('volver a En proceso conserva la primera fecha', testVolverAEnProcesoConservaLaPrimeraFecha);
  test('un caso se registra, marca y desmarca como importante', testRegistrarYMarcarImportante);
  test('importante que no es true/false responde 400 y no guarda nada', testImportanteNoBooleanoResponde400);
});

// ---------- Edición del caso: cliente, descripción, observaciones y fecha de inicio ----------
async function crearCasoParaEditar(cuerpo) {
  const crear = await peticion(servidor.puerto, 'POST', '/casos', cuerpo, tokenContador);
  assert.strictEqual(crear.statusCode, 201, 'el caso a editar debe crearse');
  return crear.body.caso.id;
}

function editarCaso(casoId, cuerpo) {
  return peticion(servidor.puerto, 'PATCH', `/casos/${casoId}`, cuerpo, tokenContador);
}

async function testEditarClienteDescripcionYObservaciones() {
  const casoId = await crearCasoParaEditar({ cliente_id: clienteDelContador.id, prioridad: 'Media', descripcion: 'Vieja', fecha_vencimiento: VENCE });

  const respuesta = await editarCaso(casoId, {
    cliente_id: otroClienteDelContador.id,
    descripcion: 'Nueva descripción',
    observaciones: 'Primera observación',
  });

  assert.strictEqual(respuesta.statusCode, 200, 'la edición debe aceptarse');
  assert.strictEqual(respuesta.body.caso.cliente, otroClienteDelContador.nombre, 'el cliente se cambia por el del catálogo');
  assert.strictEqual(respuesta.body.caso.cliente_id, otroClienteDelContador.id);
  assert.strictEqual(respuesta.body.caso.descripcion, 'Nueva descripción');
  assert.strictEqual(respuesta.body.caso.observaciones, 'Primera observación');
  assert.strictEqual(respuesta.body.caso.prioridad, 'Media', 'lo que no se envía no cambia');
}

async function testVaciarDescripcionYObservacionesGuardaNull() {
  const casoId = await crearCasoParaEditar({
    cliente_id: clienteDelContador.id,
    prioridad: 'Baja',
    descripcion: 'Algo',
    observaciones: 'Algo más',
    fecha_vencimiento: VENCE,
  });

  const respuesta = await editarCaso(casoId, { descripcion: '   ', observaciones: null });

  assert.strictEqual(respuesta.statusCode, 200);
  assert.strictEqual(respuesta.body.caso.descripcion, null, 'una descripción vacía se borra');
  assert.strictEqual(respuesta.body.caso.observaciones, null, 'observaciones null se borran');
}

async function testCambiarFechaInicioNoMueveVencimiento() {
  const casoId = await crearCasoParaEditar({ cliente_id: clienteDelContador.id, prioridad: 'Media', fecha_inicio: '01-12-2026', fecha_vencimiento: VENCE });

  const respuesta = await editarCaso(casoId, { fecha_inicio: '31-12-2026', prioridad: 'Alta' });

  assert.strictEqual(respuesta.statusCode, 200);
  assert.match(String(respuesta.body.caso.fecha_inicio), /^2026-12-31/, 'la fecha de inicio cambia sin desplazarse');
  assert.strictEqual(String(respuesta.body.caso.fecha_vencimiento).slice(0, 10), VENCE, 'el vencimiento no se recalcula');
}

async function testEditarVencimiento() {
  const casoId = await crearCasoParaEditar({ cliente_id: clienteDelContador.id, prioridad: 'Media', fecha_inicio: '01-12-2026', fecha_vencimiento: VENCE });

  const cambio = await editarCaso(casoId, { fecha_vencimiento: '15-01-2027' });
  assert.strictEqual(cambio.statusCode, 200, 'el vencimiento basta para editar');
  assert.strictEqual(String(cambio.body.caso.fecha_vencimiento).slice(0, 10), '2027-01-15');

  const invalidos = [
    { fecha_vencimiento: '' },
    { fecha_vencimiento: '30-02-2027' },
    { fecha_vencimiento: null },
    { fecha_vencimiento: '30-11-2026' },
    // La fecha de inicio nueva no puede quedar después del vencimiento guardado
    { fecha_inicio: '16-01-2027' },
    { fecha_inicio: '01-03-2027', fecha_vencimiento: '28-02-2027' },
  ];
  for (const cuerpo of invalidos) {
    const respuesta = await editarCaso(casoId, { descripcion: 'No se guarda', ...cuerpo });
    assert.strictEqual(respuesta.statusCode, 400, `${JSON.stringify(cuerpo)} debe responder 400`);
    assert.match(String(respuesta.body.mensaje), /vencimiento/i, 'el aviso va sobre el vencimiento');
  }

  const caso = await CaseModel.findById(casoId);
  assert.strictEqual(caso.descripcion, null, 'ningún intento inválido guarda nada');
  assert.strictEqual(formatearFechaISO(caso.fecha_inicio), '2026-12-01');
  assert.strictEqual(formatearFechaISO(caso.fecha_vencimiento), '2027-01-15');
}

async function testEdicionInvalidaNoGuardaNada() {
  const casoId = await crearCasoParaEditar({ cliente_id: clienteDelContador.id, prioridad: 'Media', descripcion: 'Intacta', fecha_vencimiento: VENCE });
  const invalidos = [
    [{ descripcion: 'Cambio', fecha_inicio: '31-02-2026' }, /fecha_inicio/],
    [{ descripcion: 'Cambio', fecha_inicio: '' }, /fecha_inicio/],
    [{ descripcion: 'Cambio', cliente: '   ' }, /cliente/],
    [{ descripcion: 'Cambio', cliente: 'x'.repeat(81) }, /80/],
    [{ cliente_id: otroClienteDelContador.id, descripcion: 'x'.repeat(1001) }, /1000/],
    [{ cliente_id: otroClienteDelContador.id, observaciones: 'x'.repeat(2001) }, /2000/],
    [{ cliente_id: otroClienteDelContador.id, observaciones: 5 }, /observaciones/],
  ];

  for (const [cuerpo, mensaje] of invalidos) {
    const respuesta = await editarCaso(casoId, cuerpo);
    assert.strictEqual(respuesta.statusCode, 400, `${JSON.stringify(cuerpo).slice(0, 60)} debe responder 400`);
    assert.match(respuesta.body.mensaje, mensaje);
  }

  const caso = await CaseModel.findById(casoId);
  assert.strictEqual(caso.cliente_id, clienteDelContador.id, 'ningún intento inválido guarda el cliente');
  assert.strictEqual(caso.descripcion, 'Intacta', 'ningún intento inválido guarda la descripción');
}

async function testEdicionSinCamposEditablesResponde400() {
  const casoId = await crearCasoParaEditar({ cliente_id: clienteDelContador.id, prioridad: 'Media', fecha_vencimiento: VENCE });

  for (const cuerpo of [{}, { contador_id: 1, creado_en: '2030-01-01 00:00:00' }]) {
    const respuesta = await editarCaso(casoId, cuerpo);
    assert.strictEqual(respuesta.statusCode, 400, `${JSON.stringify(cuerpo)} debe responder 400`);
    assert.match(respuesta.body.mensaje, /Nada que actualizar/);
  }
}

// ---------- Importante / En proceso: fecha en que el caso empezó a atenderse ----------
async function testCasoNuevoNoEsImportanteNiEstaEnProceso() {
  const respuesta = await peticion(servidor.puerto, 'POST', '/casos', { cliente_id: clienteDelContador.id, prioridad: 'Media', fecha_vencimiento: VENCE }, tokenContador);

  assert.strictEqual(respuesta.statusCode, 201);
  assert.strictEqual(respuesta.body.caso.importante, false, 'un caso nuevo no es importante');
  assert.strictEqual(respuesta.body.caso.en_proceso_en, null, 'un caso Pendiente no tiene fecha de en proceso');
}

async function testPasarAEnProcesoGuardaLaFecha() {
  const casoId = await crearCasoParaEditar({ cliente_id: clienteDelContador.id, prioridad: 'Media', fecha_vencimiento: VENCE });

  const respuesta = await editarCaso(casoId, { estado: 'En proceso' });

  assert.strictEqual(respuesta.statusCode, 200);
  assert.match(String(respuesta.body.caso.en_proceso_en), FORMATO_FECHA_LOCAL, 'en hora local YYYY-MM-DD HH:mm:ss');
  assert.strictEqual(respuesta.body.caso.en_proceso_en, respuesta.body.caso.actualizado_en, 'es el momento del cambio');
}

async function testVolverAEnProcesoConservaLaPrimeraFecha() {
  const casoId = await crearCasoParaEditar({ cliente_id: clienteDelContador.id, prioridad: 'Media', fecha_vencimiento: VENCE });
  await editarCaso(casoId, { estado: 'En proceso' });
  // Se fija una primera fecha conocida para distinguirla de la del segundo cambio.
  await query('UPDATE casos SET en_proceso_en = ? WHERE id = ?', ['2026-01-05 09:00:00', casoId]);

  const pendiente = await editarCaso(casoId, { estado: 'Pendiente' });
  const otraVez = await editarCaso(casoId, { estado: 'En proceso' });
  const otroCambio = await editarCaso(casoId, { descripcion: 'Otro cambio' });

  assert.strictEqual(pendiente.body.caso.en_proceso_en, '2026-01-05 09:00:00', 'regresar a Pendiente no la borra');
  assert.strictEqual(otraVez.body.caso.en_proceso_en, '2026-01-05 09:00:00', 'volver a En proceso conserva la primera');
  assert.strictEqual(otroCambio.body.caso.en_proceso_en, '2026-01-05 09:00:00', 'otra edición no la toca');
}

async function testRegistrarYMarcarImportante() {
  const casoId = await crearCasoParaEditar({ cliente_id: clienteDelContador.id, prioridad: 'Baja', importante: true, fecha_vencimiento: VENCE });
  assert.strictEqual((await CaseModel.findById(casoId)).importante, 1, 'se registra como importante');

  const desmarcar = await editarCaso(casoId, { importante: false });
  assert.strictEqual(desmarcar.statusCode, 200, 'importante basta para editar');
  assert.strictEqual(desmarcar.body.caso.importante, false);

  const marcar = await editarCaso(casoId, { importante: true });
  assert.strictEqual(marcar.body.caso.importante, true);
  assert.strictEqual(marcar.body.caso.prioridad, 'Baja', 'lo que no se envía no cambia');
}

async function testImportanteNoBooleanoResponde400() {
  const casoId = await crearCasoParaEditar({ cliente_id: clienteDelContador.id, prioridad: 'Media', fecha_vencimiento: VENCE });

  for (const valor of ['true', 1, 0, null, 'sí']) {
    const registro = await peticion(
      servidor.puerto,
      'POST',
      '/casos',
      { cliente_id: clienteDelContador.id, prioridad: 'Media', importante: valor, fecha_vencimiento: VENCE },
      tokenContador
    );
    assert.strictEqual(registro.statusCode, 400, `registrar con ${JSON.stringify(valor)} debe responder 400`);
    assert.match(registro.body.mensaje, /importante/i);

    const edicion = await editarCaso(casoId, { descripcion: 'No se guarda', importante: valor });
    assert.strictEqual(edicion.statusCode, 400, `editar con ${JSON.stringify(valor)} debe responder 400`);
  }

  const caso = await CaseModel.findById(casoId);
  assert.strictEqual(caso.descripcion, null, 'un importante inválido no guarda nada');
}
