const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { pool, query } = require('../src/config/db');
const { seedDatabase } = require('../src/utils/seed');
const UserModel = require('../src/models/UserModel');
const CaseModel = require('../src/models/CaseModel');
const { hashPassword } = require('../src/utils/passwordUtils');
const { agregarContador } = require('../src/models/ClienteContadorModel');

/**
 * Apoyos de base de datos para las pruebas de integración.
 * Cada archivo de prueba corre en su propio proceso, con su propia copia de este
 * módulo y su propio pool: la limpieza borra solo lo que este proceso registró.
 */

// Nombre del cerrojo que serializa el seed entre archivos que corren en paralelo.
const LOCK_SEED = 'delgrow_pruebas_seed';
// Contraseña fija de los usuarios de prueba (no es un dato sensible real).
const PASSWORD_PRUEBA = 'PruebaClave123';

// Memoria del proceso: ids de cuentas creadas, correos de cuentas dadas de alta
// por la API y ids de casos creados. Nunca se borra por prefijo.
const usuariosCreados = [];
const correosRegistrados = [];
const casosCreados = [];
const clientesCreados = [];

/**
 * Ejecuta el seed de datos maestros serializado con un cerrojo de MariaDB, para
 * que dos archivos en paralelo no inserten a la vez las cuentas del seed (RF-27).
 * @returns {Promise<void>}
 */
async function prepararBaseDeDatos() {
  const conexion = await pool.getConnection();
  try {
    await conexion.query('SELECT GET_LOCK(?, 30)', [LOCK_SEED]);
    try {
      await seedDatabase({ cuentasDemo: true });
    } finally {
      await conexion.query('SELECT RELEASE_LOCK(?)', [LOCK_SEED]);
    }
  } finally {
    conexion.release();
  }
}

/**
 * Crea una cuenta de prueba con nombre y correo únicos y contraseña hasheada con Argon2id.
 * @param {string} rol - Rol de la cuenta (contador, administrador, usuarios_de_sistema).
 * @returns {Promise<{id: number, nombre: string, correo: string, password: string}>} Datos de la cuenta creada.
 */
async function crearUsuarioDePrueba(rol) {
  const sufijo = crypto.randomBytes(4).toString('hex');
  const nombre = `zz_test_${rol}_${sufijo}`;
  const correo = `${nombre}@prueba.local`;
  const passwordHash = await hashPassword(PASSWORD_PRUEBA);
  const id = await UserModel.create({ nombre, correo, passwordHash, rol });
  usuariosCreados.push(id);
  return { id, nombre, correo, password: PASSWORD_PRUEBA };
}

/**
 * Registra una cuenta creada por la API dentro de una prueba para que la limpieza
 * la borre. La limpieza resuelve el correo a id cuando llega el momento.
 * @param {string} correo - Correo de la cuenta creada.
 */
function registrarUsuarioCreado(correo) {
  correosRegistrados.push(correo);
}

/**
 * Crea un caso de prueba asignado a un contador propio y lo registra para la limpieza.
 * @param {number} contadorId - Id del contador propietario.
 * @param {Object} [datos] - Valores opcionales del caso.
 * @returns {Promise<number>} Id del caso creado.
 */
async function crearCasoDePrueba(
  contadorId,
  { cliente = 'Cliente de prueba', estado = 'Pendiente', prioridad = 'Media' } = {}
) {
  const id = await CaseModel.create({
    contador_id: contadorId,
    cliente,
    estado,
    prioridad,
  });
  casosCreados.push(id);
  return id;
}

/**
 * Crea un cliente de prueba `zz_test_cliente_*` en el catálogo y, si se indica una cuenta, lo pone en su
 * cartera (`cliente_contador`). Se registra para que la limpieza lo borre. Desde la rebanada 63b-2 los casos
 * y las auditorías creados por la API exigen `cliente_id`: las pruebas lo obtienen de aquí.
 * @param {number|null} [usuarioId] - Cuenta (contador o auxiliar) que lo lleva; sin cuenta queda sin contador.
 * @param {{ activo?: boolean }} [opciones] - `activo: false` lo crea desactivado.
 * @returns {Promise<{ id: number, nombre: string }>} Id y nombre del cliente creado.
 */
async function crearClienteDePrueba(usuarioId = null, { activo = true } = {}) {
  const nombre = `zz_test_cliente_${crypto.randomBytes(5).toString('hex')}`;
  const insertado = await query(
    'INSERT INTO clientes (usuario_id, nombre, activo, creado_en) VALUES (NULL, ?, ?, NOW())',
    [nombre, activo ? 1 : 0]
  );
  clientesCreados.push(insertado.insertId);
  if (usuarioId !== null) await agregarContador(insertado.insertId, usuarioId);
  return { id: insertado.insertId, nombre };
}

/**
 * Envejece la última actividad de una sesión para probar la inactividad (RF-25).
 * La sesión se identifica por el jti propio del token (RF-41).
 * @param {string} token - Token de acceso emitido por el login.
 * @param {number} minutos - Minutos a restar.
 * @returns {Promise<void>}
 */
async function envejecerSesion(token, minutos) {
  await query(
    'UPDATE sesiones SET ultima_actividad = DATE_SUB(ultima_actividad, INTERVAL ? MINUTE) WHERE jti = ?',
    [minutos, jwt.decode(token).jti]
  );
}

/**
 * Resuelve los ids de todos los usuarios registrados en este proceso.
 * @returns {Promise<Array<number>>} Ids únicos.
 */
async function idsDeUsuariosRegistrados() {
  const ids = [...usuariosCreados];
  for (const correo of correosRegistrados) {
    const fila = await UserModel.findByCorreo(correo);
    if (fila) {
      ids.push(fila.id);
    }
  }
  return [...new Set(ids)];
}

/**
 * Borra solo los datos creados por este proceso, respetando las claves foráneas:
 * primero casos, después sesiones y por último usuarios.
 * @returns {Promise<void>}
 */
async function limpiarDatosDePrueba() {
  const idsUsuarios = await idsDeUsuariosRegistrados();
  const idsCasos = [...casosCreados];

  // Honorarios de las cuentas y de los clientes de prueba (tienen llaves hacia usuarios y clientes).
  if (idsUsuarios.length > 0) {
    const marcas = idsUsuarios.map(() => '?').join(', ');
    await query(`DELETE FROM honorarios WHERE encargado_id IN (${marcas}) OR creado_por IN (${marcas})`, [
      ...idsUsuarios,
      ...idsUsuarios,
    ]);
  }
  if (clientesCreados.length > 0) {
    const marcas = clientesCreados.map(() => '?').join(', ');
    await query(`DELETE FROM honorarios WHERE cliente_id IN (${marcas})`, clientesCreados);
  }

  if (idsCasos.length > 0) {
    const marcas = idsCasos.map(() => '?').join(', ');
    await query(`DELETE FROM casos WHERE id IN (${marcas})`, idsCasos);
  }

  if (clientesCreados.length > 0) {
    const marcasClientes = clientesCreados.map(() => '?').join(', ');
    await query(`DELETE FROM cliente_contador WHERE cliente_id IN (${marcasClientes})`, clientesCreados);
    await query(`DELETE FROM clientes WHERE id IN (${marcasClientes})`, clientesCreados);
  }

  if (idsUsuarios.length > 0) {
    const marcas = idsUsuarios.map(() => '?').join(', ');
    // Casos creados por la API en nombre de los usuarios registrados.
    await query(`DELETE FROM casos WHERE contador_id IN (${marcas})`, idsUsuarios);
    // Auditorías registradas por ellos (sus asignaciones y bitácora se borran en cascada)
    // y asignaciones suyas en auditorías de otros.
    // Mensajes de chat que escribieron en auditorías de otros.
    await query(`DELETE FROM auditoria_mensajes WHERE IdUsuario IN (${marcas})`, idsUsuarios);
    await query(`DELETE FROM auditorias WHERE CreadoPor IN (${marcas})`, idsUsuarios);
    await query(`DELETE FROM auditoria_dtl WHERE Contador_id IN (${marcas})`, idsUsuarios);
    await query(`DELETE FROM aud_conta WHERE IdContador IN (${marcas})`, idsUsuarios);
    // Vínculos cliente-contador de los usuarios de prueba (antes de borrar usuarios).
    await query(`DELETE FROM cliente_contador WHERE usuario_id IN (${marcas})`, idsUsuarios);
    // Clientes de prueba huérfanos (sin vínculo contador). Solo zz_test_, para no tocar
    // clientes reales. Se borran documentos y su historial antes por FK.
    await query(
      `DELETE h FROM documento_historial h
       INNER JOIN documentos d ON d.id = h.documento_id
       INNER JOIN clientes c ON c.id = d.cliente_id
       LEFT JOIN cliente_contador cc ON cc.cliente_id = c.id
       WHERE cc.cliente_id IS NULL
         AND (c.nombre LIKE 'zz\\_test\\_%' OR c.clave LIKE 'zz\\_test%')`,
    );
    await query(
      `DELETE a FROM documento_archivos a
       INNER JOIN documentos d ON d.id = a.documento_id
       INNER JOIN clientes c ON c.id = d.cliente_id
       LEFT JOIN cliente_contador cc ON cc.cliente_id = c.id
       WHERE cc.cliente_id IS NULL
         AND (c.nombre LIKE 'zz\\_test\\_%' OR c.clave LIKE 'zz\\_test%')`,
    );
    await query(
      `DELETE doc FROM documentos doc
       INNER JOIN clientes c ON c.id = doc.cliente_id
       LEFT JOIN cliente_contador cc ON cc.cliente_id = c.id
       WHERE cc.cliente_id IS NULL
         AND (c.nombre LIKE 'zz\\_test\\_%' OR c.clave LIKE 'zz\\_test%')`,
    );
    await query(
      `DELETE c FROM clientes c
       LEFT JOIN cliente_contador cc ON cc.cliente_id = c.id
       WHERE cc.cliente_id IS NULL
         AND (c.nombre LIKE 'zz\\_test\\_%' OR c.clave LIKE 'zz\\_test%')`,
    );
    await query(`DELETE FROM sesiones WHERE usuario_id IN (${marcas})`, idsUsuarios);
    // Una cuenta con solicitudes de RH no se puede borrar (rebanada 161): las solicitudes van antes.
    await query(`DELETE FROM rh_solicitudes WHERE usuario_id IN (${marcas})`, idsUsuarios);
    await query(`DELETE FROM usuarios WHERE id IN (${marcas})`, idsUsuarios);
  }

  // Áreas de prueba de Recursos Humanos (rebanada 163), también las que la migración copia de `usuarios.area`.
  await query("DELETE FROM rh_areas WHERE nombre LIKE 'zz\\_test\\_%'");

  // Avisos que nombran a cuentas de prueba y llegaron a cuentas ajenas a este proceso
  // (p. ej. a los administradores cuando un contador de prueba cambia su equipo).
  await query("DELETE FROM notificaciones WHERE mensaje LIKE '%zz\\_test\\_%'");

  usuariosCreados.length = 0;
  correosRegistrados.length = 0;
  casosCreados.length = 0;
  clientesCreados.length = 0;
}

/**
 * Cierra el pool de conexiones de este proceso para que `node --test` termine.
 * @returns {Promise<void>}
 */
async function cerrarBaseDeDatos() {
  await pool.end();
}

module.exports = {
  prepararBaseDeDatos,
  crearUsuarioDePrueba,
  registrarUsuarioCreado,
  crearCasoDePrueba,
  crearClienteDePrueba,
  envejecerSesion,
  limpiarDatosDePrueba,
  cerrarBaseDeDatos,
};
