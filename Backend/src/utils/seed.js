const { recalcularFechasDeCliente } = require('../models/CumplimientoFechaModel');
const { query } = require('../config/db');
const { formatearFechaISO, calcularFechaVencimiento } = require('../utils/dateUtils');
const { hashPassword } = require('../utils/passwordUtils');
const UserModel = require('../models/UserModel');
const { registrar } = require('./bitacoraSeguridad');
const { tipoDeRfc } = require('./datosCliente');
const { TIPOS_DOCUMENTO, TIPOS_DOCUMENTO_ANTERIORES } = require('../config/tiposDocumento');

// Cuentas demo del seed, solo para desarrollo y pruebas: se crean únicamente con SEED_CUENTAS_DEMO=true.
// Sus contraseñas están en el código, así que nunca deben existir en un servidor real.
// Las cuentas del seed se reconocen por su correo (rebanada 5c); el nombre es el mismo de siempre.
const ADMIN_NOMBRE = 'admin_seed';
const ADMIN_CORREO = 'admin_seed@prueba.local';
const ADMIN_PASSWORD = 'Admin1234';
const CONTADOR_NOMBRE = 'contador_seed';
const CONTADOR_CORREO = 'contador_seed@prueba.local';
const CONTADOR_PASSWORD = 'Contador1234';

/**
 * Crea las tablas de la base de datos si no existen: usuarios, casos y sesiones.
 * RF-27.
 */
async function crearTablasSiNoExisten() {
  await query(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nombre VARCHAR(150) NOT NULL,
      correo VARCHAR(150) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      rol ENUM('administrador', 'contador', 'usuarios_de_sistema', 'auxiliar', 'recepcionista', 'administrativo') NOT NULL,
      creado_en DATETIME NOT NULL,
      actualizado_en DATETIME NULL,
      ultimo_acceso_en DATETIME NULL,
      debe_cambiar_contrasena TINYINT(1) NOT NULL DEFAULT 0,
      UNIQUE KEY uq_usuarios_correo (correo)
    ) ENGINE=InnoDB
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS casos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      contador_id INT NOT NULL,
      cliente VARCHAR(200) NOT NULL,
      estado ENUM('Pendiente', 'En proceso', 'Finalizado') NOT NULL DEFAULT 'Pendiente',
      prioridad ENUM('Alta', 'Media', 'Baja') NOT NULL,
      importante TINYINT(1) NOT NULL DEFAULT 0,
      fecha_inicio DATE NOT NULL,
      fecha_vencimiento DATE NOT NULL,
      descripcion TEXT NULL,
      observaciones TEXT NULL,
      creado_en DATETIME NOT NULL,
      en_proceso_en DATETIME NULL,
      actualizado_en DATETIME NOT NULL,
      FOREIGN KEY (contador_id) REFERENCES usuarios(id)
    ) ENGINE=InnoDB
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS sesiones (
      jti VARCHAR(255) PRIMARY KEY,
      usuario_id INT NOT NULL,
      ultima_actividad DATETIME NOT NULL,
      revocado TINYINT(1) NOT NULL DEFAULT 0,
      persistente TINYINT(1) NOT NULL DEFAULT 0,
      creado_en DATETIME NOT NULL,
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
    ) ENGINE=InnoDB
  `);

  // Avisos dentro de la app (p. ej. el administrador cambió la prioridad de un caso).
  // Se borran solos con su cuenta o su caso para no bloquear esos borrados.
  await query(`
    CREATE TABLE IF NOT EXISTS notificaciones (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario_id INT NOT NULL,
      caso_id INT NULL,
      mensaje VARCHAR(500) NOT NULL,
      leida TINYINT(1) NOT NULL DEFAULT 0,
      creado_en DATETIME NOT NULL,
      INDEX idx_notificaciones_usuario (usuario_id, leida),
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
      FOREIGN KEY (caso_id) REFERENCES casos(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);

  // Equipos suscritos a los avisos push (Web Push). Una cuenta puede tener varios (teléfono, PC);
  // se borran con su cuenta. El endpoint es único: identifica al equipo.
  await query(`
    CREATE TABLE IF NOT EXISTS suscripciones_push (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario_id INT NOT NULL,
      endpoint VARCHAR(500) NOT NULL,
      p256dh VARCHAR(255) NOT NULL,
      auth VARCHAR(255) NOT NULL,
      user_agent VARCHAR(255) NULL,
      creada_en DATETIME NOT NULL,
      UNIQUE KEY uq_suscripciones_push_endpoint (endpoint),
      INDEX idx_suscripciones_push_usuario (usuario_id),
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);
}

/** Indica si la tabla usuarios todavía tiene la columna `usuario` (bases anteriores a la 5c). */
async function columnaUsuarioExiste() {
  return (await query("SHOW COLUMNS FROM usuarios LIKE 'usuario'")).length > 0;
}

/**
 * Migración de la tabla usuarios al formato con nombre y correo (login por correo).
 * Se puede correr varias veces: solo agrega lo que falta y conserva los datos.
 * En una base anterior, las cuentas sin correo reciben uno de prueba (`usuario@prueba.local`)
 * y después se borra la columna `usuario`, no sin antes copiar la tabla a `usuarios_respaldo_5c`.
 */
async function migrarUsuarios() {
  await query(`
    ALTER TABLE usuarios
      ADD COLUMN IF NOT EXISTS nombre VARCHAR(150) NULL AFTER id,
      ADD COLUMN IF NOT EXISTS correo VARCHAR(150) NULL AFTER nombre,
      ADD COLUMN IF NOT EXISTS actualizado_en DATETIME NULL AFTER creado_en,
      ADD COLUMN IF NOT EXISTS ultimo_acceso_en DATETIME NULL AFTER actualizado_en,
      ADD COLUMN IF NOT EXISTS debe_cambiar_contrasena TINYINT(1) NOT NULL DEFAULT 0 AFTER ultimo_acceso_en
  `);

  if (await columnaUsuarioExiste()) {
    await query(`
      UPDATE usuarios
      SET correo = IF(usuario LIKE '%@%', LOWER(usuario), CONCAT(LOWER(usuario), '@prueba.local'))
      WHERE correo IS NULL
    `);
    await query('UPDATE usuarios SET nombre = usuario WHERE nombre IS NULL');

    // El respaldo se toma una sola vez y antes de borrar: si ya existe, se conserva el primero.
    await query('CREATE TABLE IF NOT EXISTS usuarios_respaldo_5c AS SELECT * FROM usuarios');
    await query('ALTER TABLE usuarios DROP COLUMN usuario');
  }

  await query('UPDATE usuarios SET actualizado_en = creado_en WHERE actualizado_en IS NULL');

  await query('CREATE UNIQUE INDEX IF NOT EXISTS uq_usuarios_correo ON usuarios (correo)');

  // Rol auxiliar (2026-11-10): en minúscula como los demás; también corrige un 'Auxiliar'
  // agregado a mano (la comparación de ENUM no distingue mayúsculas y conserva los datos).
  // Roles recepcionista (2026-11-18) y administrativo (2026-12-02): si faltan en el ENUM, MariaDB sin modo estricto
  // deja '' en sus filas.
  await query(
    "ALTER TABLE usuarios MODIFY rol ENUM('administrador', 'contador', 'usuarios_de_sistema', 'auxiliar', 'recepcionista', 'administrativo') NOT NULL"
  );
}

/**
 * Verifica si ya existe una cuenta con el correo dado.
 * @param {string} correo - Correo de acceso.
 * @returns {Promise<boolean>} true si existe.
 */
async function cuentaExiste(correo) {
  return (await UserModel.findByCorreo(correo)) !== null;
}

/**
 * Inserta una cuenta con contraseña hasheada usando Argon2id (RNF-1).
 * @param {string} nombre - Nombre visible de la cuenta.
 * @param {string} correo - Correo de acceso.
 * @param {string} password - Contraseña en texto plano.
 * @param {string} rol - Rol de la cuenta.
 */
async function insertarCuenta(nombre, correo, password, rol) {
  // Mismo alta que la API: la cuenta nace con nombre, correo y actualizado_en.
  await UserModel.create({ nombre, correo, passwordHash: await hashPassword(password), rol });
}

/**
 * Indica si se deben sembrar las cuentas demo: solo con SEED_CUENTAS_DEMO igual a 'true' (apagada por defecto).
 * @param {Object} env - Variables de entorno (process.env).
 * @returns {boolean} true si hay que crear admin_seed y contador_seed.
 */
function debeSembrarCuentasDemo(env) {
  return env.SEED_CUENTAS_DEMO === 'true';
}

/**
 * Impide arrancar en producción con las cuentas demo activas: sus contraseñas están en el código.
 * @param {Object} env - Variables de entorno (process.env).
 * @throws {Error} Si NODE_ENV es production y SEED_CUENTAS_DEMO es true.
 */
function verificarSeedDemoEnProduccion(env) {
  if (env.NODE_ENV === 'production' && debeSembrarCuentasDemo(env)) {
    throw new Error('SEED_CUENTAS_DEMO=true no se permite en producción: apáguelo en .env antes de iniciar el servidor');
  }
}

/**
 * Seed de datos maestros: crea las tablas y migra la de usuarios. Las cuentas demo (un administrador y un
 * contador con contraseñas hasheadas) solo se crean si se piden; si ya existen no hace nada (idempotente). RF-27.
 * @param {{ cuentasDemo?: boolean }} [opciones] - cuentasDemo: por defecto sale de SEED_CUENTAS_DEMO.
 */
async function seedDatabase({ cuentasDemo = debeSembrarCuentasDemo(process.env) } = {}) {
  verificarSeedDemoEnProduccion(process.env);
  await crearTablasSiNoExisten();
  await migrarUsuarios();
  await migrarCasos();
  await migrarSesiones();
  await migrarAuditorias();
  await migrarContadorAuxiliar();
  await migrarClientesYTiposActividad();
  await migrarCarteraYActividadesMes();
  await migrarVencimientoDeTipos();
  await migrarRegistrosTiempo();
  await migrarJornadas();
  await migrarJuntas();
  await migrarUnificacion();
  await migrarClienteId();
  await migrarHonorarios();
  await migrarCumplimientos();
  await migrarSat();
  await migrarRh();
  await migrarProyectos();
  await migrarProyectoEnRegistrosTiempo();

  if (!cuentasDemo) return;

  if (!(await cuentaExiste(ADMIN_CORREO))) {
    await insertarCuenta(ADMIN_NOMBRE, ADMIN_CORREO, ADMIN_PASSWORD, 'administrador');
  }

  if (!(await cuentaExiste(CONTADOR_CORREO))) {
    await insertarCuenta(CONTADOR_NOMBRE, CONTADOR_CORREO, CONTADOR_PASSWORD, 'contador');
  }
}

/**
 * Migra los casos anteriores a las columnas de fechas, descripción y observaciones.
 * Corre siempre al arrancar (no depende de las cuentas demo) y es idempotente:
 * - sin fecha de inicio: se usa el día en que se creó el caso;
 * - sin vencimiento: se calcula desde la fecha de inicio según la prioridad (días hábiles);
 * - un caso con ambas fechas no se toca.
 * Al final las dos fechas quedan obligatorias, como en una base nueva.
 */
async function migrarCasos() {
  // Añade las columnas si la tabla vieja no las tiene (sin NOT NULL todavía)
  await query('ALTER TABLE casos ADD IF NOT EXISTS fecha_inicio DATE DEFAULT NULL AFTER prioridad');
  await query('ALTER TABLE casos ADD IF NOT EXISTS fecha_vencimiento DATE DEFAULT NULL AFTER fecha_inicio');
  await query('ALTER TABLE casos ADD IF NOT EXISTS descripcion TEXT NULL AFTER fecha_vencimiento');
  await query('ALTER TABLE casos ADD IF NOT EXISTS observaciones TEXT NULL AFTER descripcion');

  const pendientes = await query(
    'SELECT id, prioridad, creado_en, fecha_inicio FROM casos WHERE fecha_inicio IS NULL OR fecha_vencimiento IS NULL'
  );
  for (const caso of pendientes) {
    // mysql2 entrega DATE y DATETIME como fechas locales: se toma el día sin desplazarlo
    const inicio = caso.fecha_inicio ?? caso.creado_en;
    await query('UPDATE casos SET fecha_inicio = ?, fecha_vencimiento = ? WHERE id = ?', [
      formatearFechaISO(inicio),
      calcularFechaVencimiento(inicio, caso.prioridad),
      caso.id,
    ]);
  }

  // Solo se vuelven obligatorias si aún aceptan vacío y ya no queda ninguna vacía:
  // MariaDB sin modo estricto convertiría un NULL en una fecha 0000-00-00.
  const [{ opcionales }] = await query(
    "SELECT COUNT(*) AS opcionales FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'casos' AND COLUMN_NAME IN ('fecha_inicio', 'fecha_vencimiento') AND IS_NULLABLE = 'YES'"
  );
  const [{ vacias }] = await query(
    'SELECT COUNT(*) AS vacias FROM casos WHERE fecha_inicio IS NULL OR fecha_vencimiento IS NULL'
  );
  if (Number(opcionales) > 0 && Number(vacias) === 0) {
    await query('ALTER TABLE casos MODIFY fecha_inicio DATE NOT NULL, MODIFY fecha_vencimiento DATE NOT NULL');
  }

  await migrarImportanteYEnProceso();
}

/**
 * Deja las columnas `importante` y `en_proceso_en` de la tabla casos. Es idempotente.
 * - `Importante` (agregada a mano, sin valor por defecto) pasa a `importante` con 0 por defecto.
 * - `en_proceso_at` (TIMESTAMP con ON UPDATE: cambiaba con cualquier edición) pasa a
 *   `en_proceso_en` DATETIME vacía; los casos que ya están «En proceso» toman su
 *   `actualizado_en` como mejor aproximación y los demás quedan vacíos.
 */
async function migrarImportanteYEnProceso() {
  await query('ALTER TABLE casos ADD IF NOT EXISTS importante TINYINT(1) NOT NULL DEFAULT 0 AFTER prioridad');
  const [importante] = await query("SHOW COLUMNS FROM casos WHERE Field = 'importante'");
  if (importante.Field !== 'importante' || importante.Default !== '0') {
    await query('ALTER TABLE casos CHANGE importante importante TINYINT(1) NOT NULL DEFAULT 0');
  }

  const [anterior] = await query("SHOW COLUMNS FROM casos WHERE Field = 'en_proceso_at'");
  if (anterior) {
    await query('ALTER TABLE casos CHANGE en_proceso_at en_proceso_en DATETIME NULL DEFAULT NULL');
    await query("UPDATE casos SET en_proceso_en = IF(estado = 'En proceso', actualizado_en, NULL)");
  }
  await query('ALTER TABLE casos ADD IF NOT EXISTS en_proceso_en DATETIME NULL AFTER creado_en');
}

/**
 * Sesión persistente («Mantener sesión iniciada»): las sesiones que ya existían quedan
 * como no persistentes (30 min de inactividad). Idempotente.
 */
async function migrarSesiones() {
  await query(
    'ALTER TABLE sesiones ADD COLUMN IF NOT EXISTS persistente TINYINT(1) NOT NULL DEFAULT 0 AFTER revocado'
  );
}

// Las 6 fases del boceto de auditorías (iguales para todos los tipos de auditoría).
const FASES_AUDITORIA = [
  [1, 'Fase 1 · Notificación / inicio', 'La autoridad notifica la orden, el oficio de requerimiento o la resolución provisional.'],
  [2, 'Fase 2 · Requerimientos y desarrollo', 'Se piden y entregan información y documentos; actas parciales y requerimientos adicionales.'],
  [3, 'Fase 3 · Observaciones', 'Última acta parcial u oficio de observaciones con los hechos u omisiones detectados.'],
  [4, 'Fase 4 · Aclaración / desvirtuar', 'Escritos y pruebas, autocorrección o acuerdo conclusivo.'],
  [5, 'Fase 5 · Conclusión / resolución', 'Acta final, oficio de conclusión o resolución determinante.'],
  [6, 'Fase 6 · Post-resolución (pago o defensa)', 'Pago o garantía del crédito, recurso de revocación o juicio de nulidad.'],
];

async function tablaExiste(nombre) {
  const [{ total }] = await query(
    'SELECT COUNT(*) AS total FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [nombre]
  );
  return Number(total) > 0;
}

async function columnaExiste(tabla, columna) {
  const [{ total }] = await query(
    'SELECT COUNT(*) AS total FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [tabla, columna]
  );
  return Number(total) > 0;
}

/**
 * Retira una tabla de la beta de auditorías con el esquema anterior: si está vacía se borra;
 * si tiene datos se renombra a `<tabla>_respaldo_beta` para no perderlos.
 */
async function retirarTablaBeta(nombre) {
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM \`${nombre}\``);
  if (Number(total) === 0) {
    await query(`DROP TABLE \`${nombre}\``);
  } else {
    await query(`RENAME TABLE \`${nombre}\` TO \`${nombre}_respaldo_beta\``);
  }
}

/**
 * Tablas del módulo de auditorías (rebanada 1). Idempotente:
 * - una base con el esquema de la beta (sin CreadoPor / CreadoEn, o con `aud-conta`) lo retira primero;
 * - crea `fases_aud`, `auditorias`, `auditoria_dtl` (bitácora) y `aud_conta` (contadores asignados);
 * - siembra las 6 fases sin tocar las que ya existan.
 */
async function migrarAuditorias() {
  if (await tablaExiste('aud-conta')) await retirarTablaBeta('aud-conta');
  if ((await tablaExiste('auditoria_dtl')) && !(await columnaExiste('auditoria_dtl', 'CreadoEn'))) {
    await retirarTablaBeta('auditoria_dtl');
  }
  if ((await tablaExiste('auditorias')) && !(await columnaExiste('auditorias', 'CreadoPor'))) {
    await retirarTablaBeta('auditorias');
  }

  await query(`
    CREATE TABLE IF NOT EXISTS fases_aud (
      IdFase INT AUTO_INCREMENT PRIMARY KEY,
      Fase VARCHAR(50) NOT NULL,
      Descripcion VARCHAR(200) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS auditorias (
      IdAuditoria INT AUTO_INCREMENT PRIMARY KEY,
      Cliente VARCHAR(100) NOT NULL,
      No_Expediente VARCHAR(100) NOT NULL,
      Dependencia VARCHAR(200) NOT NULL,
      TipoAud VARCHAR(200) NOT NULL,
      Estatal TINYINT(1) NOT NULL DEFAULT 0,
      FechaPeriodo_inicio DATE NOT NULL,
      FechaPeriodo_final DATE NOT NULL,
      Estado ENUM('Pendiente', 'En Proceso', 'Completado', 'Aplazado por acta') NOT NULL DEFAULT 'Pendiente',
      FechaInicio DATE NOT NULL,
      FechaVencimiento DATE NOT NULL,
      Descripcion TEXT NULL,
      Observacion TEXT NULL,
      CreadoPor INT NOT NULL,
      CreadoEn DATETIME NOT NULL,
      ActualizadoEn DATETIME NOT NULL,
      CONSTRAINT fk_auditorias_creado_por FOREIGN KEY (CreadoPor) REFERENCES usuarios(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Bitácora de la auditoría: cada oficio, requerimiento o acta es un renglón.
  await query(`
    CREATE TABLE IF NOT EXISTS auditoria_dtl (
      Id_AudDtl INT AUTO_INCREMENT PRIMARY KEY,
      AudHdr_Id INT NOT NULL,
      Contador_id INT NOT NULL,
      Folio_Actas VARCHAR(200) NULL,
      Evento VARCHAR(200) NOT NULL,
      Fecha DATE NOT NULL,
      FechaLimite DATE NULL,
      FechaEntrega DATE NULL,
      Descripcion TEXT NULL,
      Fase_Id INT NOT NULL,
      Estado ENUM('Pendiente', 'Revision', 'En Proceso', 'Rechazado', 'Completado') NOT NULL DEFAULT 'Pendiente',
      Observaciones TEXT NULL,
      CreadoEn DATETIME NOT NULL,
      INDEX idx_auditoria_dtl_auditoria (AudHdr_Id, Fecha),
      CONSTRAINT fk_auditoria_dtl_auditoria FOREIGN KEY (AudHdr_Id) REFERENCES auditorias(IdAuditoria) ON DELETE CASCADE,
      CONSTRAINT fk_auditoria_dtl_contador FOREIGN KEY (Contador_id) REFERENCES usuarios(id),
      CONSTRAINT fk_auditoria_dtl_fase FOREIGN KEY (Fase_Id) REFERENCES fases_aud(IdFase)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS aud_conta (
      Id INT AUTO_INCREMENT PRIMARY KEY,
      IdAuditoria INT NOT NULL,
      IdContador INT NOT NULL,
      AsignadoEn DATETIME NOT NULL,
      UNIQUE KEY uq_aud_conta (IdAuditoria, IdContador),
      CONSTRAINT fk_aud_conta_auditoria FOREIGN KEY (IdAuditoria) REFERENCES auditorias(IdAuditoria) ON DELETE CASCADE,
      CONSTRAINT fk_aud_conta_contador FOREIGN KEY (IdContador) REFERENCES usuarios(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Chat de la auditoría: mensajes entre el administrador y los contadores asignados.
  await query(`
    CREATE TABLE IF NOT EXISTS auditoria_mensajes (
      IdMensaje INT AUTO_INCREMENT PRIMARY KEY,
      IdAuditoria INT NOT NULL,
      IdUsuario INT NOT NULL,
      Mensaje VARCHAR(1000) NOT NULL,
      CreadoEn DATETIME NOT NULL,
      INDEX idx_auditoria_mensajes_auditoria (IdAuditoria, IdMensaje),
      CONSTRAINT fk_auditoria_mensajes_auditoria FOREIGN KEY (IdAuditoria) REFERENCES auditorias(IdAuditoria) ON DELETE CASCADE,
      CONSTRAINT fk_auditoria_mensajes_usuario FOREIGN KEY (IdUsuario) REFERENCES usuarios(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  for (const [id, fase, descripcion] of FASES_AUDITORIA) {
    await query('INSERT IGNORE INTO fases_aud (IdFase, Fase, Descripcion) VALUES (?, ?, ?)', [id, fase, descripcion]);
  }
}

/**
 * Tabla de unión contador ↔ auxiliares (muchos a muchos entre contadores).
 * Un contador puede tener varios auxiliares; cada auxiliar también es contador.
 * Idempotente: se puede correr varias veces sin fallar.
 */
async function migrarContadorAuxiliar() {
  await query(`
    CREATE TABLE IF NOT EXISTS contador_auxiliar (
      contador_id INT NOT NULL,
      auxiliar_id INT NOT NULL,
      asignado_en DATETIME NOT NULL,
      PRIMARY KEY (contador_id, auxiliar_id),
      CONSTRAINT fk_ca_contador FOREIGN KEY (contador_id) REFERENCES usuarios(id) ON DELETE CASCADE,
      CONSTRAINT fk_ca_auxiliar FOREIGN KEY (auxiliar_id) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
}

/**
 * Tablas de «Mi trabajo > Mis actividades» (rebanada 10): los clientes y los tipos de actividad
 * son propios de cada contador o auxiliar. El nombre es único por usuario y, con la colación
 * `_ci`, sin distinguir mayúsculas ni acentos. Se borran en cascada con su cuenta. Idempotente.
 */
async function migrarClientesYTiposActividad() {
  await query(`
    CREATE TABLE IF NOT EXISTS clientes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario_id INT NOT NULL,
      nombre VARCHAR(150) NOT NULL,
      rfc VARCHAR(13) NULL,
      activo TINYINT(1) NOT NULL DEFAULT 1,
      creado_en DATETIME NOT NULL,
      UNIQUE KEY uq_clientes_usuario_nombre (usuario_id, nombre),
      CONSTRAINT fk_clientes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS tipos_actividad (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario_id INT NOT NULL,
      nombre VARCHAR(120) NOT NULL,
      cobrable TINYINT(1) NOT NULL DEFAULT 0,
      activo TINYINT(1) NOT NULL DEFAULT 1,
      creado_en DATETIME NOT NULL,
      UNIQUE KEY uq_tipos_actividad_usuario_nombre (usuario_id, nombre),
      CONSTRAINT fk_tipos_actividad_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
}

/**
 * Tablas de la cartera por tipo y la lista del mes (rebanada 11). `cartera_actividad` dice qué clientes
 * lleva cada usuario en cada tipo de actividad; `actividades_mes` guarda solo los renglones marcados como
 * hechos (lo pendiente no ocupa filas). Se borran en cascada con la cuenta, el cliente o el tipo. Idempotente.
 */
async function migrarCarteraYActividadesMes() {
  await query(`
    CREATE TABLE IF NOT EXISTS cartera_actividad (
      usuario_id INT NOT NULL,
      cliente_id INT NOT NULL,
      tipo_id INT NOT NULL,
      creado_en DATETIME NOT NULL,
      PRIMARY KEY (cliente_id, tipo_id),
      KEY idx_cartera_tipo (tipo_id),
      KEY idx_cartera_usuario (usuario_id),
      CONSTRAINT fk_cartera_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
      CONSTRAINT fk_cartera_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
      CONSTRAINT fk_cartera_tipo FOREIGN KEY (tipo_id) REFERENCES tipos_actividad(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS actividades_mes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario_id INT NOT NULL,
      cliente_id INT NOT NULL,
      tipo_id INT NOT NULL,
      mes CHAR(7) NOT NULL,
      estado ENUM('pendiente', 'hecha') NOT NULL DEFAULT 'pendiente',
      hecha_en DATETIME NULL,
      UNIQUE KEY uq_actividades_mes (cliente_id, tipo_id, mes),
      KEY idx_actividades_usuario_mes (usuario_id, mes),
      CONSTRAINT fk_actividades_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
      CONSTRAINT fk_actividades_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
      CONSTRAINT fk_actividades_tipo FOREIGN KEY (tipo_id) REFERENCES tipos_actividad(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
}

/**
 * Regla de vencimiento de cada tipo de actividad (rebanada 12). Los tipos que ya existían quedan en
 * `ninguna` (sin fecha). `dia_del_mes` solo se llena con la regla `dia_del_mes`. Idempotente.
 */
async function migrarVencimientoDeTipos() {
  await query(
    "ALTER TABLE tipos_actividad ADD COLUMN IF NOT EXISTS regla_vencimiento ENUM('ninguna', 'dia_del_mes', 'fin_de_mes', 'dia_17_rfc') NOT NULL DEFAULT 'ninguna'"
  );
  await query('ALTER TABLE tipos_actividad ADD COLUMN IF NOT EXISTS dia_del_mes TINYINT NULL');
}

/**
 * Bloques de tiempo del cronómetro (rebanada 14). `fin` NULL significa cronómetro en marcha (a lo más uno
 * por usuario, lo garantiza el modelo con transacción). `cobrable` es copia del tipo al crear el bloque.
 * Se borran en cascada con la cuenta, el cliente o el tipo. Idempotente.
 */
async function migrarRegistrosTiempo() {
  await query(`
    CREATE TABLE IF NOT EXISTS registros_tiempo (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario_id INT NOT NULL,
      cliente_id INT NOT NULL,
      tipo_id INT NOT NULL,
      mes CHAR(7) NOT NULL,
      inicio DATETIME NOT NULL,
      fin DATETIME NULL,
      minutos INT NULL,
      cobrable TINYINT(1) NOT NULL DEFAULT 0,
      manual TINYINT(1) NOT NULL DEFAULT 0,
      KEY idx_registros_usuario_mes (usuario_id, mes),
      KEY idx_registros_renglon (cliente_id, tipo_id, mes),
      CONSTRAINT fk_registros_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
      CONSTRAINT fk_registros_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
      CONSTRAINT fk_registros_tipo FOREIGN KEY (tipo_id) REFERENCES tipos_actividad(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
}

/**
 * Crea las tablas de la jornada (rebanada 15) si no existen; solo CREATE, nunca borra nada:
 * - `jornadas`: las cuatro horas del día de cada usuario (TIME NULL; lo vacío es lo que no ocurrió).
 * - `ajustes_actividades`: ajustes propios de «Mis actividades» (por ahora la jornada base en minutos).
 */
async function migrarJornadas() {
  await query(`
    CREATE TABLE IF NOT EXISTS jornadas (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario_id INT NOT NULL,
      fecha DATE NOT NULL,
      entrada TIME NULL,
      salida_descanso TIME NULL,
      regreso_descanso TIME NULL,
      salida TIME NULL,
      UNIQUE KEY uq_jornadas_usuario_fecha (usuario_id, fecha),
      CONSTRAINT fk_jornadas_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS ajustes_actividades (
      usuario_id INT NOT NULL PRIMARY KEY,
      jornada_base_minutos INT NOT NULL DEFAULT 480,
      CONSTRAINT fk_ajustes_actividades_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
}

/**
 * Crea las tablas de las juntas del calendario (rebanada 21a) si no existen; solo CREATE, nunca borra nada:
 * - `juntas`: título, descripción, inicio y fin (DATETIME local) y la cuenta que la organiza.
 * - `junta_participantes`: los invitados de cada junta y su respuesta (por ahora siempre `pendiente`).
 * Se borran en cascada con la cuenta del organizador o del invitado, y los invitados con su junta.
 */
async function migrarJuntas() {
  await query(`
    CREATE TABLE IF NOT EXISTS juntas (
      id INT AUTO_INCREMENT PRIMARY KEY,
      titulo VARCHAR(150) NOT NULL,
      descripcion VARCHAR(1000) NULL,
      inicio DATETIME NOT NULL,
      fin DATETIME NOT NULL,
      creado_por INT NOT NULL,
      creado_en DATETIME NOT NULL,
      actualizado_en DATETIME NOT NULL,
      KEY idx_juntas_inicio_fin (inicio, fin),
      CONSTRAINT fk_juntas_creado_por FOREIGN KEY (creado_por) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS junta_participantes (
      junta_id INT NOT NULL,
      usuario_id INT NOT NULL,
      respuesta ENUM('pendiente', 'aceptada', 'rechazada') NOT NULL DEFAULT 'pendiente',
      respondido_en DATETIME NULL,
      PRIMARY KEY (junta_id, usuario_id),
      KEY idx_junta_participantes_usuario (usuario_id),
      CONSTRAINT fk_junta_participantes_junta FOREIGN KEY (junta_id) REFERENCES juntas(id) ON DELETE CASCADE,
      CONSTRAINT fk_junta_participantes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  await migrarAvisosDeJuntas();
  await migrarRutaDeAvisos();
  await migrarJuntasPrivadas();
}

/**
 * Rebanada 23: agrega `juntas.privada` (0 por omisión) para que las juntas ya guardadas queden públicas.
 * Es idempotente y no toca las filas existentes.
 */
async function migrarJuntasPrivadas() {
  await query('ALTER TABLE juntas ADD COLUMN IF NOT EXISTS privada TINYINT(1) NOT NULL DEFAULT 0');
  // Rebanada 43: cliente, modalidad y lugar opcionales; las juntas ya guardadas quedan en NULL.
  await query(
    "ALTER TABLE juntas ADD COLUMN IF NOT EXISTS cliente VARCHAR(150) NULL, ADD COLUMN IF NOT EXISTS modalidad ENUM('presencial','virtual') NULL, ADD COLUMN IF NOT EXISTS lugar VARCHAR(255) NULL"
  );
}

/**
 * Rebanada 22: agrega `notificaciones.junta_id` (NULL) con su índice y su llave a `juntas` con borrado en cascada,
 * para que los avisos de una junta se vayan con ella. Es idempotente y no toca las filas existentes.
 */
async function migrarAvisosDeJuntas() {
  await query(
    'ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS junta_id INT NULL AFTER caso_id, ADD INDEX IF NOT EXISTS idx_notificaciones_junta (junta_id)'
  );
  const [{ total }] = await query(
    "SELECT COUNT(*) AS total FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'notificaciones' AND CONSTRAINT_NAME = 'fk_notificaciones_junta'"
  );
  if (Number(total) === 0) {
    await query(
      'ALTER TABLE notificaciones ADD CONSTRAINT fk_notificaciones_junta FOREIGN KEY (junta_id) REFERENCES juntas(id) ON DELETE CASCADE'
    );
  }
}

/**
 * Rebanada 158: agrega `notificaciones.ruta` (NULL), la pantalla que abre el aviso al tocarlo en la campana.
 * Es idempotente; los avisos anteriores quedan sin ruta y siguen sin enlace.
 */
async function migrarRutaDeAvisos() {
  await query('ALTER TABLE notificaciones ADD COLUMN IF NOT EXISTS ruta VARCHAR(255) NULL AFTER mensaje');
}

/**
 * Unión con Proyecto-documentos, fase 1 (una sola base). Idempotente y no borra datos:
 * - `usuarios.alias`: el nombre corto con el que se entraba a documentos (opcional y único);
 * - `usuario_modulos`: qué módulos ve cada cuenta y con qué rol dentro del módulo (NULL = su rol general).
 *   Toda cuenta sin ningún módulo recibe «seguimiento», que es lo que ya usaba;
 * - `clientes`: un solo catálogo para los dos módulos. El contador (`usuario_id`) pasa a ser opcional
 *   y se agregan `clave` (carpeta de documentos), `email` y `telefono`;
 * - `unificacion_mapa`: de qué id de la base de documentos salió cada fila importada (para deshacer);
 * - tablas y catálogos del módulo de documentos, con el mismo esquema que tenían allá.
 */
async function migrarUnificacion() {
  await query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS alias VARCHAR(50) NULL AFTER correo');
  await query('CREATE UNIQUE INDEX IF NOT EXISTS uq_usuarios_alias ON usuarios (alias)');
  // Última versión de «Novedades» que la persona ya vio (popup al entrar); NULL = ninguna.
  await query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ultima_version_vista VARCHAR(20) NULL');

  await query(`
    CREATE TABLE IF NOT EXISTS usuario_modulos (
      usuario_id INT NOT NULL,
      modulo VARCHAR(30) NOT NULL,
      rol VARCHAR(30) NULL,
      PRIMARY KEY (usuario_id, modulo),
      CONSTRAINT fk_usuario_modulos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Excepciones de permisos por sección (rebanada 65): solo lo que difiere del nivel por omisión del rol.
  await query(`
    CREATE TABLE IF NOT EXISTS usuario_permisos (
      usuario_id INT NOT NULL,
      modulo VARCHAR(30) NOT NULL,
      seccion VARCHAR(40) NOT NULL,
      nivel ENUM('sin_acceso','lectura','edicion') NOT NULL,
      actualizado_por INT NULL,
      actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (usuario_id, modulo, seccion),
      CONSTRAINT fk_usuario_permisos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  await query(`
    INSERT INTO usuario_modulos (usuario_id, modulo, rol)
    SELECT u.id, 'seguimiento', NULL FROM usuarios u
    WHERE NOT EXISTS (SELECT 1 FROM usuario_modulos m WHERE m.usuario_id = u.id)
  `);

  await query(`
    ALTER TABLE clientes
      MODIFY usuario_id INT NULL,
      ADD COLUMN IF NOT EXISTS clave CHAR(4) NULL AFTER id,
      ADD COLUMN IF NOT EXISTS email VARCHAR(150) NULL AFTER rfc,
      ADD COLUMN IF NOT EXISTS telefono VARCHAR(20) NULL AFTER email,
      ADD COLUMN IF NOT EXISTS provisional TINYINT(1) NOT NULL DEFAULT 0
  `);
  await query('CREATE UNIQUE INDEX IF NOT EXISTS uq_clientes_clave ON clientes (clave)');

  // Grupos de clientes (empresas con el mismo dueño o patrón): un cliente está en un solo grupo y
  // sigue existiendo por separado. Repetible y sin borrar datos.
  await query(`
    CREATE TABLE IF NOT EXISTS grupos_clientes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nombre VARCHAR(150) NOT NULL,
      activo TINYINT(1) NOT NULL DEFAULT 1,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_grupos_clientes_nombre (nombre)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  await query('ALTER TABLE clientes ADD COLUMN IF NOT EXISTS grupo_id INT NULL');
  await query(`
    ALTER TABLE clientes
      ADD CONSTRAINT fk_clientes_grupo
      FOREIGN KEY IF NOT EXISTS (grupo_id) REFERENCES grupos_clientes(id) ON DELETE SET NULL
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS unificacion_mapa (
      tabla VARCHAR(30) NOT NULL,
      id_origen INT NOT NULL,
      id_destino INT NOT NULL,
      accion ENUM('insertado', 'ligado') NOT NULL,
      creado_en DATETIME NOT NULL,
      PRIMARY KEY (tabla, id_origen)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  await migrarTablasDocumentos();
  await migrarClienteContador();
}

/**
 * Rebanada 128: catálogo de proyectos especiales. Solo CREATE (idempotente, no toca otras tablas).
 * El nombre es único sin importar mayúsculas (la colación `_general_ci` lo da). Si se borra el cliente, el proyecto
 * se conserva sin cliente. No hay borrado de proyectos: se cierran con el estado `terminado`.
 */
async function migrarProyectos() {
  await query(`
    CREATE TABLE IF NOT EXISTS proyectos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nombre VARCHAR(150) NOT NULL,
      descripcion TEXT NULL,
      cliente_id INT NULL,
      responsable_id INT NOT NULL,
      estado ENUM('activo', 'en_pausa', 'terminado') NOT NULL DEFAULT 'activo',
      fecha_inicio DATE NOT NULL,
      fecha_fin DATE NULL,
      creado_por INT NOT NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_proyectos_nombre (nombre),
      KEY idx_proyectos_responsable (responsable_id),
      KEY idx_proyectos_estado (estado),
      CONSTRAINT fk_proyectos_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL,
      CONSTRAINT fk_proyectos_responsable FOREIGN KEY (responsable_id) REFERENCES usuarios(id),
      CONSTRAINT fk_proyectos_creado_por FOREIGN KEY (creado_por) REFERENCES usuarios(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Rebanada 131: un contador o auxiliar propone y gerencia aprueba o rechaza. Repetible y no destructivo: el ENUM
  // solo se amplía (conserva los valores y las filas) y las columnas nuevas aceptan NULL (NULL = lo creó gerencia).
  const [{ tipo }] = await query(
    `SELECT COLUMN_TYPE AS tipo FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'proyectos' AND COLUMN_NAME = 'estado'`
  );
  if (!tipo.includes("'propuesto'")) {
    await query(
      `ALTER TABLE proyectos MODIFY estado
         ENUM('activo', 'en_pausa', 'terminado', 'propuesto', 'rechazado') NOT NULL DEFAULT 'activo'`
    );
  }
  await query(
    `ALTER TABLE proyectos
       ADD COLUMN IF NOT EXISTS propuesto_por INT NULL,
       ADD COLUMN IF NOT EXISTS resuelto_por INT NULL,
       ADD COLUMN IF NOT EXISTS resuelto_en DATETIME NULL,
       ADD COLUMN IF NOT EXISTS motivo_rechazo TEXT NULL`
  );
  await query(
    `ALTER TABLE proyectos
       ADD KEY IF NOT EXISTS idx_proyectos_propuesto_por (propuesto_por, estado),
       ADD FOREIGN KEY IF NOT EXISTS fk_proyectos_propuesto_por (propuesto_por) REFERENCES usuarios(id),
       ADD FOREIGN KEY IF NOT EXISTS fk_proyectos_resuelto_por (resuelto_por) REFERENCES usuarios(id)`
  );
}

/**
 * Rebanada 129: horas por proyecto especial en `registros_tiempo`. Repetible y no destructivo (no borra ni
 * reescribe filas): `proyecto_id` (llave a `proyectos` con RESTRICT, para no perder horas) e índice por
 * `(proyecto_id, mes)`; `cliente_id` y `tipo_id` pasan a aceptar NULL. Un bloque es de un renglón (cliente y
 * tipo, sin proyecto) o de un proyecto (solo proyecto): la restricción CHECK impide mezclarlos. Va después de
 * `migrarProyectos` porque la llave necesita esa tabla.
 */
async function migrarProyectoEnRegistrosTiempo() {
  const obligatorias = await query(
    `SELECT COLUMN_NAME AS nombre FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'registros_tiempo'
        AND COLUMN_NAME IN ('cliente_id', 'tipo_id') AND IS_NULLABLE = 'NO'`
  );
  for (const { nombre } of obligatorias) {
    await query(`ALTER TABLE registros_tiempo MODIFY ${nombre} INT NULL`);
  }
  await query('ALTER TABLE registros_tiempo ADD COLUMN IF NOT EXISTS proyecto_id INT NULL');
  await query('ALTER TABLE registros_tiempo ADD KEY IF NOT EXISTS idx_registros_proyecto (proyecto_id, mes)');
  await query(
    `ALTER TABLE registros_tiempo ADD FOREIGN KEY IF NOT EXISTS fk_registros_proyecto (proyecto_id)
       REFERENCES proyectos(id) ON DELETE RESTRICT`
  );
  await query(
    `ALTER TABLE registros_tiempo ADD CONSTRAINT IF NOT EXISTS chk_registros_destino CHECK (
       (proyecto_id IS NULL AND cliente_id IS NOT NULL AND tipo_id IS NOT NULL)
       OR (proyecto_id IS NOT NULL AND cliente_id IS NULL AND tipo_id IS NULL))`
  );
}

/**
 * Rebanada 66b: honorarios por mes. Idempotente y sin tocar las tablas existentes.
 * Los montos son DECIMAL (nunca FLOAT); el tiempo de trabajo se guarda en minutos; los cobros son filas de `honorario_cobros` con fecha y monto (rebanada 113; `fecha_cobro*` quedan sin uso).
 * Si se borra el caso ligado, la fila se conserva con `caso_id` en NULL.
 */
async function migrarHonorarios() {
  await query(`
    CREATE TABLE IF NOT EXISTS honorarios (
      id INT AUTO_INCREMENT PRIMARY KEY,
      periodo DATE NOT NULL,
      encargado_id INT NOT NULL,
      cliente_id INT NOT NULL,
      caso_id INT NULL,
      concepto VARCHAR(255) NOT NULL,
      honorarios_total DECIMAL(12,2) NOT NULL,
      participacion_encargado DECIMAL(12,2) NOT NULL DEFAULT 0,
      participacion_equipo DECIMAL(12,2) NOT NULL DEFAULT 0,
      participacion_alex DECIMAL(12,2) NOT NULL DEFAULT 0,
      pct_encargado DECIMAL(5,2) NOT NULL DEFAULT 0,
      pct_equipo DECIMAL(5,2) NOT NULL DEFAULT 0,
      pct_alex DECIMAL(5,2) NOT NULL DEFAULT 0,
      pct_otros DECIMAL(5,2) NOT NULL DEFAULT 0,
      minutos_trabajo INT NULL,
      fecha_cobro DATE NULL,
      fecha_cobro_1 DATE NULL,
      fecha_cobro_2 DATE NULL,
      fecha_inicio DATE NULL,
      fecha_fin DATE NULL,
      factura TINYINT(1) NOT NULL DEFAULT 0,
      comentarios TEXT NULL,
      creado_por INT NOT NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_honorarios_periodo (periodo),
      KEY idx_honorarios_encargado (encargado_id),
      CONSTRAINT fk_honorarios_encargado FOREIGN KEY (encargado_id) REFERENCES usuarios(id),
      CONSTRAINT fk_honorarios_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id),
      CONSTRAINT fk_honorarios_caso FOREIGN KEY (caso_id) REFERENCES casos(id) ON DELETE SET NULL,
      CONSTRAINT fk_honorarios_creado_por FOREIGN KEY (creado_por) REFERENCES usuarios(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Rebanada 109: las participaciones pasan de pesos a porcentaje del total (con IVA). Las columnas `participacion_*`
  // quedan sin uso y no se tocan. La conversión de las filas viejas corre solo en el arranque que agrega las columnas.
  if (!(await columnaExiste('honorarios', 'pct_encargado'))) {
    await query(`
      ALTER TABLE honorarios
        ADD COLUMN pct_encargado DECIMAL(5,2) NOT NULL DEFAULT 0 AFTER participacion_alex,
        ADD COLUMN pct_equipo DECIMAL(5,2) NOT NULL DEFAULT 0 AFTER pct_encargado,
        ADD COLUMN pct_alex DECIMAL(5,2) NOT NULL DEFAULT 0 AFTER pct_equipo,
        ADD COLUMN pct_otros DECIMAL(5,2) NOT NULL DEFAULT 0 AFTER pct_alex
    `);
    await convertirParticipacionesAPorcentaje();
  }
  // Rebanada 110: fechas de inicio y fin del trabajo, si se factura y comentarios. Solo ADD COLUMN, una por una.
  const columnasNuevas = [
    ['fecha_inicio', 'DATE NULL'],
    ['fecha_fin', 'DATE NULL'],
    ['factura', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['comentarios', 'TEXT NULL'],
  ];
  for (const [columna, definicion] of columnasNuevas) {
    if (!(await columnaExiste('honorarios', columna))) {
      await query(`ALTER TABLE honorarios ADD COLUMN ${columna} ${definicion}`);
    }
  }
  // Rebanada 111: el cobro se divide en dos fechas. `fecha_cobro` queda sin uso y no se toca; su valor pasa a
  // `fecha_cobro_1` una sola vez, en el arranque que crea la columna (después, un cobro 1 vacío es un cobro quitado).
  const faltaCobro1 = !(await columnaExiste('honorarios', 'fecha_cobro_1'));
  if (faltaCobro1) {
    await query('ALTER TABLE honorarios ADD COLUMN fecha_cobro_1 DATE NULL');
    await copiarFechaCobroAlCobro1();
  }
  if (!(await columnaExiste('honorarios', 'fecha_cobro_2'))) {
    await query('ALTER TABLE honorarios ADD COLUMN fecha_cobro_2 DATE NULL');
  }
  // Rebanada 113: cada cobro lleva fecha y monto, en cantidad libre. `fecha_cobro_1` y `fecha_cobro_2` quedan sin uso
  // (nunca DROP). Las fechas viejas pasan a cobros una sola vez, en el arranque que crea la tabla.
  await query(`
    CREATE TABLE IF NOT EXISTS honorario_cobros (
      id INT AUTO_INCREMENT PRIMARY KEY,
      honorario_id INT NOT NULL,
      fecha DATE NOT NULL,
      monto DECIMAL(12,2) NOT NULL,
      creado_por INT NOT NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_honorario_cobros_honorario (honorario_id),
      CONSTRAINT fk_honorario_cobros_honorario FOREIGN KEY (honorario_id) REFERENCES honorarios(id) ON DELETE CASCADE,
      CONSTRAINT fk_honorario_cobros_creado_por FOREIGN KEY (creado_por) REFERENCES usuarios(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Rebanada 114: el honorario se divide en N cobros (partes iguales). Las dos migraciones (fechas → cobros y cantidad)
  // se marcan con el defecto de `cantidad_cobros`: la columna nace con defecto 0 («migración pendiente») y solo al
  // terminar ambas pasa a 1. Si el proceso muere a medias, el defecto sigue en 0 y el siguiente arranque las repite;
  // ambas son seguras de repetir. Un arranque normal (defecto 1) no migra, así que no revive cobros quitados.
  if (!(await columnaExiste('honorarios', 'cantidad_cobros'))) {
    await query('ALTER TABLE honorarios ADD COLUMN cantidad_cobros TINYINT UNSIGNED NOT NULL DEFAULT 0');
  }
  const [{ defecto }] = await query(
    `SELECT COLUMN_DEFAULT AS defecto FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'honorarios' AND COLUMN_NAME = 'cantidad_cobros'`,
  );
  if (String(defecto) === '0') {
    await migrarCobrosDeFechas();
    await asignarCantidadDeCobros();
    await query('UPDATE honorarios SET cantidad_cobros = 1 WHERE cantidad_cobros = 0');
    await query('ALTER TABLE honorarios ALTER COLUMN cantidad_cobros SET DEFAULT 1');
  }
}

/**
 * Rebanada 114: fija `cantidad_cobros` de los honorarios que ya tienen cobros, sin tocar ningún monto. Si lo cobrado ya
 * es igual al total, N es la cantidad de cobros; si es menos, N es esa cantidad más uno (queda un cobro por registrar,
 * mínimo 2 en total). Sin cobros se queda en 1. Calcula siempre desde los cobros, así que repetirla da lo mismo. Corre
 * solo al crear la columna; `ids` (opcional) limita el cambio a esas filas.
 * @param {number[]|null} [ids]
 */
async function asignarCantidadDeCobros(ids = null) {
  const filtro = ids ? `WHERE h.id IN (${ids.map(() => '?').join(', ')})` : '';
  await query(
    `UPDATE honorarios h
       JOIN (SELECT honorario_id, COUNT(*) AS cobros, SUM(monto) AS cobrado FROM honorario_cobros GROUP BY honorario_id) c
         ON c.honorario_id = h.id
        SET h.cantidad_cobros = LEAST(12, IF(c.cobrado >= h.honorarios_total, c.cobros, c.cobros + 1)) ${filtro}`,
    ids ?? [],
  );
}

/**
 * Rebanada 113: convierte `fecha_cobro_1` y `fecha_cobro_2` en cobros con monto, en las filas que aún no tienen
 * ningún cobro (por eso repetirla no duplica). Con las dos fechas, el total se reparte en dos mitades en centavos:
 * el primero toma el redondeo hacia abajo y el segundo el resto, de modo que sumen exactamente el total; con solo la
 * primera, un cobro por el total completo. Nunca crea un cobro de 0.00. Corre solo al crear la tabla; `ids`
 * (opcional) limita la migración a esas filas.
 * @param {number[]|null} [ids]
 */
async function migrarCobrosDeFechas(ids = null) {
  const filtro = ids ? `AND h.id IN (${ids.map(() => '?').join(', ')})` : '';
  const filas = await query(
    `SELECT h.id, h.creado_por, h.honorarios_total,
            DATE_FORMAT(h.fecha_cobro_1, '%Y-%m-%d') AS fecha_cobro_1,
            DATE_FORMAT(h.fecha_cobro_2, '%Y-%m-%d') AS fecha_cobro_2
       FROM honorarios h
      WHERE h.fecha_cobro_1 IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM honorario_cobros c WHERE c.honorario_id = h.id) ${filtro}`,
    ids ?? [],
  );
  const aTexto = (centavos) => `${centavos / 100n}.${String(centavos % 100n).padStart(2, '0')}`;
  for (const fila of filas) {
    const [enteros, decimales = ''] = String(fila.honorarios_total).split('.');
    const total = BigInt(enteros) * 100n + BigInt(decimales.padEnd(2, '0').slice(0, 2));
    const partes = fila.fecha_cobro_2
      ? [
          [fila.fecha_cobro_1, total / 2n],
          [fila.fecha_cobro_2, total - total / 2n],
        ]
      : [[fila.fecha_cobro_1, total]];
    for (const [fecha, centavos] of partes) {
      if (centavos <= 0n) continue;
      await query('INSERT INTO honorario_cobros (honorario_id, fecha, monto, creado_por) VALUES (?, ?, ?, ?)', [
        fila.id,
        fecha,
        aTexto(centavos),
        fila.creado_por,
      ]);
    }
  }
}

/**
 * Rebanada 111: copia `fecha_cobro` a `fecha_cobro_1` en las filas que aún no tienen cobro 1. Corre solo al crear la
 * columna; `ids` (opcional) limita la copia a esas filas.
 * @param {number[]|null} [ids]
 */
async function copiarFechaCobroAlCobro1(ids = null) {
  const filtro = ids ? `AND id IN (${ids.map(() => '?').join(', ')})` : '';
  await query(
    `UPDATE honorarios SET fecha_cobro_1 = fecha_cobro WHERE fecha_cobro IS NOT NULL AND fecha_cobro_1 IS NULL ${filtro}`,
    ids ?? [],
  );
}

/**
 * Rebanada 109: `pct = ROUND(participacion / honorarios_total * 100, 2)` (0 si el total es 0). Solo toca filas
 * con los cuatro porcentajes en 0, así que nunca pisa un porcentaje ya capturado.
 */
async function convertirParticipacionesAPorcentaje() {
  const aPorcentaje = (columna) => `IF(honorarios_total > 0, ROUND(${columna} / honorarios_total * 100, 2), 0)`;
  await query(`
    UPDATE honorarios
       SET pct_encargado = ${aPorcentaje('participacion_encargado')},
           pct_equipo = ${aPorcentaje('participacion_equipo')},
           pct_alex = ${aPorcentaje('participacion_alex')}
     WHERE pct_encargado = 0 AND pct_equipo = 0 AND pct_alex = 0 AND pct_otros = 0
  `);
}

/**
 * Rebanada 105: Monitoreo SAT. Idempotente y sin borrar datos.
 * - `sat_revisiones`: una fila por cliente (RFC) y revisión del programa de descarga. `cliente_id` se llena si el RFC
 *   existe en `clientes` (si no, queda NULL y la revisión se conserva). Una misma revisión enviada dos veces
 *   (mismo RFC y fecha) se actualiza, no se duplica. Los PDFs se guardan en disco; aquí solo su nombre relativo.
 */
async function migrarSat() {
  await query(`
    CREATE TABLE IF NOT EXISTS sat_revisiones (
      id INT AUTO_INCREMENT PRIMARY KEY,
      rfc VARCHAR(13) NOT NULL,
      cliente_id INT NULL,
      nombre VARCHAR(255) NOT NULL DEFAULT '',
      fecha_revision DATETIME NOT NULL,
      metodo VARCHAR(10) NOT NULL DEFAULT 'efirma',
      csf_ok TINYINT(1) NOT NULL DEFAULT 0,
      opinion_ok TINYINT(1) NOT NULL DEFAULT 0,
      opinion ENUM('positivo','negativo','','sin_obligaciones','no_inscrito') NOT NULL DEFAULT '',
      folio_32d VARCHAR(60) NOT NULL DEFAULT '',
      estatus VARCHAR(40) NOT NULL DEFAULT '',
      regimenes TEXT NULL,
      codigo_postal CHAR(5) NULL,
      efirma_vence DATE NULL,
      efirma_dias INT NULL,
      alertas TEXT NULL,
      errores TEXT NULL,
      csf_archivo VARCHAR(255) NULL,
      opinion_archivo VARCHAR(255) NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_sat_revisiones_rfc_fecha (rfc, fecha_revision),
      KEY idx_sat_revisiones_cliente (cliente_id),
      CONSTRAINT fk_sat_revisiones_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Rebanada 195: resultados de la 32-D que no son positivo ni negativo. El MODIFY conserva los valores que ya hay.
  await query(`
    ALTER TABLE sat_revisiones
      MODIFY opinion ENUM('positivo','negativo','','sin_obligaciones','no_inscrito') NOT NULL DEFAULT ''
  `);
  // Rebanada 133: buzón cifrado de e.firma. `sat_solicitudes_efirma` guarda lo que sube el contador (el `.cer` en claro y
  // la llave y contraseña ya cifradas en el navegador); la PC del motor la recoge y se borran los campos cifrados.
  // `sat_ajustes` guarda valores sueltos, p. ej. la llave pública de la PC (`llave_publica_buzon`, PEM SPKI).
  await query(`
    CREATE TABLE IF NOT EXISTS sat_solicitudes_efirma (
      id INT AUTO_INCREMENT PRIMARY KEY,
      rfc VARCHAR(13) NOT NULL,
      cliente_id INT NULL,
      usuario_id INT NULL,
      nombre_cliente VARCHAR(255) NOT NULL DEFAULT '',
      vence_efirma DATE NULL,
      cer MEDIUMBLOB NULL,
      llave_cifrada BLOB NULL,
      iv VARBINARY(32) NULL,
      paquete_cifrado MEDIUMBLOB NULL,
      estado ENUM('pendiente','registrado','error','vencida') NOT NULL DEFAULT 'pendiente',
      mensaje TEXT NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      procesado_en DATETIME NULL,
      KEY idx_sat_solicitudes_estado (estado, creado_en),
      KEY idx_sat_solicitudes_rfc (rfc),
      KEY idx_sat_solicitudes_usuario (usuario_id),
      CONSTRAINT fk_sat_solicitudes_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL,
      CONSTRAINT fk_sat_solicitudes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS sat_ajustes (
      clave VARCHAR(60) NOT NULL PRIMARY KEY,
      valor TEXT NOT NULL,
      actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Rebanada 204b: opinión del IMSS, una por RFC y día (la última del día). El PDF va en disco; aquí su nombre relativo.
  await query(`
    CREATE TABLE IF NOT EXISTS imss_opiniones (
      id INT AUTO_INCREMENT PRIMARY KEY,
      rfc VARCHAR(13) NOT NULL,
      cliente_id INT NULL,
      dia DATE NOT NULL,
      fecha_consulta DATETIME NOT NULL,
      sentido ENUM('positiva','negativa','sin_opinion','') NOT NULL DEFAULT '',
      vigencia DATETIME NULL,
      archivo VARCHAR(255) NOT NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_imss_opiniones_rfc_dia (rfc, dia),
      KEY idx_imss_opiniones_cliente (cliente_id),
      CONSTRAINT fk_imss_opiniones_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Rebanada 204c: «¿Descargar opinión del IMSS?» (NULL: por definir) y la última falla de la descarga diaria.
  await query(`
    CREATE TABLE IF NOT EXISTS imss_clientes (
      cliente_id INT NOT NULL PRIMARY KEY,
      requiere TINYINT(1) NULL,
      rfc_intento VARCHAR(13) NULL,
      intento_en DATETIME NULL,
      error VARCHAR(20) NULL,
      CONSTRAINT fk_imss_clientes_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Rebanada 208: «¿Descargar constancia y opinión 32-D?». Sin fila es «Sí».
  await query(`
    CREATE TABLE IF NOT EXISTS sat_clientes (
      cliente_id INT NOT NULL PRIMARY KEY,
      descargar TINYINT(1) NOT NULL,
      CONSTRAINT fk_sat_clientes_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Rebanada 189: último resultado del padrón REPSE y «¿Requiere REPSE?» (NULL: por definir), una fila por cliente.
  await query(`
    CREATE TABLE IF NOT EXISTS repse_registros (
      cliente_id INT NOT NULL PRIMARY KEY,
      requiere TINYINT(1) NULL,
      rfc_consultado VARCHAR(13) NULL,
      resultado VARCHAR(20) NULL,
      folio VARCHAR(20) NULL,
      aviso VARCHAR(40) NULL,
      razon_social VARCHAR(255) NULL,
      entidad VARCHAR(80) NULL,
      municipio VARCHAR(120) NULL,
      fecha_registro DATE NULL,
      fecha_vencimiento DATE NULL,
      servicios TEXT NULL,
      consultado_en DATETIME NULL,
      consultado_por INT NULL,
      CONSTRAINT fk_repse_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
      CONSTRAINT fk_repse_usuario FOREIGN KEY (consultado_por) REFERENCES usuarios(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Rebanada 202: periodo leído en el portal con la e.firma. `portal_vencimiento` es el del padrón al leer: si cambia, el
  // dato ya no vale.
  await query(`
    ALTER TABLE repse_registros
      ADD COLUMN IF NOT EXISTS portal_folio VARCHAR(20) NULL,
      ADD COLUMN IF NOT EXISTS portal_inicio DATE NULL,
      ADD COLUMN IF NOT EXISTS portal_fin DATE NULL,
      ADD COLUMN IF NOT EXISTS portal_vencimiento DATE NULL,
      ADD COLUMN IF NOT EXISTS portal_leido_en DATETIME NULL,
      ADD COLUMN IF NOT EXISTS portal_intento_en DATETIME NULL,
      ADD COLUMN IF NOT EXISTS portal_error VARCHAR(20) NULL
  `);
  // Rebanada 201: accesos a portales (en «repse», solo si su e.firma no está en Monitoreo SAT). La contraseña y el `.key`
  // llegan cifrados en el navegador; sin cliente, el acceso se trata como «borrar».
  await query(`
    CREATE TABLE IF NOT EXISTS cliente_accesos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      cliente_id INT NULL,
      portal ENUM('infonavit','idse','repse') NOT NULL,
      identificador VARCHAR(13) NOT NULL,
      correo VARCHAR(150) NULL,
      vence_efirma DATE NULL,
      cer MEDIUMBLOB NULL,
      llave_cifrada BLOB NULL,
      iv VARBINARY(32) NULL,
      paquete_cifrado MEDIUMBLOB NULL,
      estado ENUM('pendiente','guardado','error','borrar') NOT NULL DEFAULT 'pendiente',
      mensaje VARCHAR(500) NULL,
      version INT NOT NULL DEFAULT 1,
      capturado_por INT NULL,
      capturado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      procesado_en DATETIME NULL,
      UNIQUE KEY uq_cliente_accesos (cliente_id, portal, identificador),
      KEY idx_cliente_accesos_estado (estado, procesado_en),
      CONSTRAINT fk_cliente_accesos_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE SET NULL,
      CONSTRAINT fk_cliente_accesos_usuario FOREIGN KEY (capturado_por) REFERENCES usuarios(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
}

/**
 * Rebanadas 140, 141 y 142: Recursos Humanos. Idempotente y sin borrar datos.
 * - `rh_solicitudes`: solicitudes de permiso (por día completo o por horas) de cada persona. `tipo` queda abierto
 *   para las vacaciones (141). Las horas van juntas o ambas NULL; el permiso por horas es de un solo día.
 *   No se puede borrar una cuenta con solicitudes (RESTRICT, rebanada 161): el pase se conserva. Si se borra quien
 *   resolvió, solo se pierde ese dato (SET NULL).
 */
async function migrarRh() {
  await query(`
    CREATE TABLE IF NOT EXISTS rh_solicitudes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario_id INT NOT NULL,
      tipo VARCHAR(20) NOT NULL DEFAULT 'permiso',
      fecha_inicio DATE NOT NULL,
      fecha_fin DATE NOT NULL,
      hora_inicio TIME NULL,
      hora_fin TIME NULL,
      motivo VARCHAR(500) NOT NULL,
      estado ENUM('pendiente','aprobada','rechazada','cancelada') NOT NULL DEFAULT 'pendiente',
      resuelto_por INT NULL,
      resuelto_en DATETIME NULL,
      motivo_rechazo VARCHAR(500) NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_rh_solicitudes_usuario_estado (usuario_id, estado),
      KEY idx_rh_solicitudes_estado_creado (estado, creado_en),
      CONSTRAINT fk_rh_solicitudes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE RESTRICT,
      CONSTRAINT fk_rh_solicitudes_resuelto_por FOREIGN KEY (resuelto_por) REFERENCES usuarios(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Rebanada 141: vacaciones. La fecha de ingreso la captura RH; `dias_habiles` se calcula al pedir vacaciones.
  if (!(await columnaExiste('usuarios', 'fecha_ingreso'))) {
    await query('ALTER TABLE usuarios ADD COLUMN fecha_ingreso DATE NULL');
  }
  if (!(await columnaExiste('rh_solicitudes', 'dias_habiles'))) {
    await query('ALTER TABLE rh_solicitudes ADD COLUMN dias_habiles INT NULL');
  }
  // Rebanada 155: tipo de motivo del pase de salida y reposición de horas. NULL en vacaciones y en lo anterior.
  for (const [columna, definicion] of [
    ['tipo_motivo', "ENUM('personal','salud','particular','comision') NULL"],
    ['reposicion_fecha', 'DATE NULL'],
    ['reposicion_hora_inicio', 'TIME NULL'],
    ['reposicion_hora_fin', 'TIME NULL'],
  ]) {
    if (!(await columnaExiste('rh_solicitudes', columna))) {
      await query(`ALTER TABLE rh_solicitudes ADD COLUMN ${columna} ${definicion}`);
    }
  }
  // Rebanadas 156 y 157: área de la persona, su encargado y el visto bueno de este en cada solicitud. La solicitud
  // guarda una copia del encargado; sin ella (lo anterior) va directo a RH. Si se borra el encargado, queda en NULL.
  for (const [tabla, columna, definicion] of [
    ['usuarios', 'area', 'VARCHAR(80) NULL'],
    ['usuarios', 'encargado_id', 'INT NULL'],
    ['rh_solicitudes', 'encargado_id', 'INT NULL'],
    ['rh_solicitudes', 'encargado_resuelto_en', 'DATETIME NULL'],
  ]) {
    if (!(await columnaExiste(tabla, columna))) {
      await query(`ALTER TABLE ${tabla} ADD COLUMN ${columna} ${definicion}`);
    }
  }
  await query(
    'ALTER TABLE usuarios ADD FOREIGN KEY IF NOT EXISTS fk_usuarios_encargado (encargado_id) REFERENCES usuarios(id) ON DELETE SET NULL'
  );
  await query(
    'ALTER TABLE rh_solicitudes ADD FOREIGN KEY IF NOT EXISTS fk_rh_solicitudes_encargado (encargado_id) REFERENCES usuarios(id) ON DELETE SET NULL'
  );
  // Rebanada 161: nombre y área de la persona tal como estaban al aprobarse el permiso (el pase no cambia después).
  for (const [columna, definicion] of [
    ['pase_nombre', 'VARCHAR(150) NULL'],
    ['pase_area', 'VARCHAR(80) NULL'],
  ]) {
    if (!(await columnaExiste('rh_solicitudes', columna))) {
      await query(`ALTER TABLE rh_solicitudes ADD COLUMN ${columna} ${definicion}`);
    }
  }
  // Rebanada 164: quién confirmó que se repusieron las horas y cuándo. Si se borra esa cuenta, la fecha se conserva.
  for (const [columna, definicion] of [
    ['reposicion_confirmada_por', 'INT NULL'],
    ['reposicion_confirmada_en', 'DATETIME NULL'],
  ]) {
    if (!(await columnaExiste('rh_solicitudes', columna))) {
      await query(`ALTER TABLE rh_solicitudes ADD COLUMN ${columna} ${definicion}`);
    }
  }
  await query(
    'ALTER TABLE rh_solicitudes ADD FOREIGN KEY IF NOT EXISTS fk_rh_solicitudes_reposicion (reposicion_confirmada_por) REFERENCES usuarios(id) ON DELETE SET NULL'
  );
  // Rebanada 165: vacaciones tomadas antes de usar el sistema, capturadas por RH.
  if (!(await columnaExiste('rh_solicitudes', 'registro_anterior'))) {
    await query('ALTER TABLE rh_solicitudes ADD COLUMN registro_anterior TINYINT(1) NOT NULL DEFAULT 0');
  }
  // 161: la llave de la persona pasa de CASCADE a RESTRICT. MariaDB no la cambia en un solo ALTER; si el proceso se
  // cortó entre los dos, el siguiente arranque la vuelve a crear.
  const [llave] = await query(
    `SELECT DELETE_RULE AS regla FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'rh_solicitudes' AND CONSTRAINT_NAME = 'fk_rh_solicitudes_usuario'`
  );
  if (llave?.regla === 'CASCADE') {
    await query('ALTER TABLE rh_solicitudes DROP FOREIGN KEY fk_rh_solicitudes_usuario');
  }
  if (!llave || llave.regla === 'CASCADE') {
    await query(
      'ALTER TABLE rh_solicitudes ADD CONSTRAINT fk_rh_solicitudes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE RESTRICT'
    );
  }
  // Días de vacaciones por año de servicio (LFT art. 76, reforma 2023); RH puede subirlos, nunca bajarlos del mínimo de ley.
  await query(`
    CREATE TABLE IF NOT EXISTS rh_vacaciones_politica (
      anios_desde INT NOT NULL PRIMARY KEY,
      dias INT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  await query(
    `INSERT IGNORE INTO rh_vacaciones_politica (anios_desde, dias)
     VALUES (1, 12), (2, 14), (3, 16), (4, 18), (5, 20), (6, 22), (11, 24), (16, 26), (21, 28), (26, 30), (31, 32)`
  );

  // Rebanada 180: la sección de incapacidades se retiró; la tabla se conserva con sus datos y nadie la lee ni la escribe.
  // Rebanada 142: incapacidades que registraba RH (sin aprobación). El tipo y las observaciones son datos de salud.
  // Se borran con la cuenta de la persona (CASCADE); si se borra quien las registró, solo se pierde ese dato (SET NULL).
  await query(`
    CREATE TABLE IF NOT EXISTS rh_incapacidades (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario_id INT NOT NULL,
      tipo ENUM('enfermedad_general','riesgo_trabajo','maternidad') NOT NULL,
      fecha_inicio DATE NOT NULL,
      fecha_fin DATE NOT NULL,
      folio VARCHAR(30) NULL,
      observaciones VARCHAR(500) NULL,
      registrado_por INT NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_rh_incapacidades_usuario_inicio (usuario_id, fecha_inicio),
      KEY idx_rh_incapacidades_inicio (fecha_inicio),
      CONSTRAINT fk_rh_incapacidades_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
      CONSTRAINT fk_rh_incapacidades_registrado_por FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Rebanada 163: áreas con su encargado. `usuarios.area` sigue siendo el nombre. `clave` marca el área que toca por rol
  // a quien no tiene una escrita (ver RhModel).
  await query(`
    CREATE TABLE IF NOT EXISTS rh_areas (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nombre VARCHAR(80) NOT NULL UNIQUE,
      encargado_id INT NULL,
      clave VARCHAR(20) NULL UNIQUE,
      CONSTRAINT fk_rh_areas_encargado FOREIGN KEY (encargado_id) REFERENCES usuarios(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Las iniciales se siembran una sola vez (con la tabla vacía): así no reviven las que RH borre o renombre.
  const [{ total }] = await query('SELECT COUNT(*) AS total FROM rh_areas');
  if (Number(total) === 0) {
    await query(
      `INSERT IGNORE INTO rh_areas (nombre, clave) VALUES ('Contabilidad fiscal', 'contabilidad'), ('Sistemas', 'sistemas'),
         ('Seguro social', NULL), ('Limpieza', NULL), ('Mantenimiento', NULL)`
    );
  }
  // Las áreas que ya estaban escritas en las cuentas quedan en la lista.
  await query(
    "INSERT IGNORE INTO rh_areas (nombre) SELECT DISTINCT TRIM(area) FROM usuarios WHERE area IS NOT NULL AND TRIM(area) <> ''"
  );
}

/**
 * Rebanada 104a: tablero de cumplimientos fiscal. Idempotente y sin borrar datos.
 * - `cumplimiento_obligaciones`: catálogo de obligaciones (nombre único); se siembra la lista inicial sin repetir;
 * - `cliente_obligaciones`: qué obligaciones le aplican a cada cliente (una vez por pareja);
 * - `cumplimientos`: una fila por cliente, obligación y mes (`periodo` = AAAA-MM). La llenará la 104b.
 * Las llaves hacia `clientes` y `cumplimiento_obligaciones` borran en cascada.
 */
async function migrarCumplimientos() {
  await query(`
    CREATE TABLE IF NOT EXISTS cumplimiento_obligaciones (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nombre VARCHAR(150) NOT NULL,
      activo TINYINT(1) NOT NULL DEFAULT 1,
      UNIQUE KEY uq_cumplimiento_obligaciones_nombre (nombre)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS cliente_obligaciones (
      cliente_id INT NOT NULL,
      obligacion_id INT NOT NULL,
      PRIMARY KEY (cliente_id, obligacion_id),
      KEY idx_cliente_obligaciones_obligacion (obligacion_id),
      CONSTRAINT fk_cliente_obligaciones_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
      CONSTRAINT fk_cliente_obligaciones_obligacion FOREIGN KEY (obligacion_id) REFERENCES cumplimiento_obligaciones(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS cumplimientos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      cliente_id INT NOT NULL,
      obligacion_id INT NOT NULL,
      periodo CHAR(7) NOT NULL,
      fecha_limite DATE NULL,
      estado ENUM('pendiente','en_proceso','presentado','pagado','no_aplica') NOT NULL DEFAULT 'pendiente',
      fecha_cumplimiento DATE NULL,
      observaciones TEXT NULL,
      actualizado_por INT NULL,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_cumplimientos_cliente_obligacion_periodo (cliente_id, obligacion_id, periodo),
      KEY idx_cumplimientos_periodo (periodo),
      CONSTRAINT fk_cumplimientos_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
      CONSTRAINT fk_cumplimientos_obligacion FOREIGN KEY (obligacion_id) REFERENCES cumplimiento_obligaciones(id) ON DELETE CASCADE,
      CONSTRAINT fk_cumplimientos_actualizado_por FOREIGN KEY (actualizado_por) REFERENCES usuarios(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Rebanada 124: bitácora de cambios de cada celda. Una fila por guardado que cambió algo, con el valor anterior y el
  // nuevo; de las observaciones solo se marca que cambiaron (`cambio_observaciones`) para no duplicar texto largo.
  // Se borra en cascada con el cliente o la obligación; si la cuenta se borra, `usuario_id` queda en NULL.
  await query(`
    CREATE TABLE IF NOT EXISTS cumplimientos_historial (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      cliente_id INT NOT NULL,
      obligacion_id INT NOT NULL,
      periodo CHAR(7) NOT NULL,
      usuario_id INT NULL,
      origen ENUM('celda','masivo') NOT NULL,
      estado_anterior ENUM('pendiente','en_proceso','presentado','pagado','no_aplica') NULL,
      estado_nuevo ENUM('pendiente','en_proceso','presentado','pagado','no_aplica') NOT NULL,
      fecha_limite_anterior DATE NULL,
      fecha_limite_nueva DATE NULL,
      fecha_cumplimiento_anterior DATE NULL,
      fecha_cumplimiento_nueva DATE NULL,
      cambio_observaciones TINYINT(1) NOT NULL DEFAULT 0,
      creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_cumplimientos_historial_celda (cliente_id, obligacion_id, periodo, id),
      KEY idx_cumplimientos_historial_usuario (usuario_id),
      CONSTRAINT fk_cumplimientos_historial_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
      CONSTRAINT fk_cumplimientos_historial_obligacion FOREIGN KEY (obligacion_id) REFERENCES cumplimiento_obligaciones(id) ON DELETE CASCADE,
      CONSTRAINT fk_cumplimientos_historial_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // Rebanada 187: ISR e IVA se renombran en su misma fila (conservan clientes, celdas, historial y día límite), antes de
  // insertar el catálogo. Si ya existen los dos nombres (se volvió a la versión anterior), el viejo queda inactivo.
  for (const [anterior, nuevo] of OBLIGACIONES_RENOMBRADAS) {
    const [yaRenombrada] = await query('SELECT id FROM cumplimiento_obligaciones WHERE nombre = ?', [nuevo]);
    await query(
      yaRenombrada
        ? 'UPDATE cumplimiento_obligaciones SET activo = 0 WHERE nombre = ? AND activo = 1'
        : 'UPDATE cumplimiento_obligaciones SET nombre = ? WHERE nombre = ?',
      yaRenombrada ? [anterior] : [nuevo, anterior]
    );
  }
  for (const nombre of OBLIGACIONES_INICIALES) {
    await query('INSERT IGNORE INTO cumplimiento_obligaciones (nombre) VALUES (?)', [nombre]);
  }
  // Rebanada 146: una empresa dictaminada no recibe los días adicionales por RFC. Al crear la columna, una sola vez, se
  // suman esos días a las celdas que ya estaban creadas sin ellos y que nadie ha tocado.
  if (!(await columnaExiste('clientes', 'dictaminada'))) {
    await query('ALTER TABLE clientes ADD COLUMN dictaminada TINYINT(1) NOT NULL DEFAULT 0');
    for (const { id, rfc } of await query('SELECT id, rfc FROM clientes WHERE rfc IS NOT NULL')) {
      await recalcularFechasDeCliente(query, id, { rfc: null, dictaminada: false }, { rfc, dictaminada: false });
    }
  }
  // Rebanada 146: ya no se usan. Se desactivan en vez de borrarse para conservar lo capturado.
  for (const nombre of OBLIGACIONES_RETIRADAS) {
    await query('UPDATE cumplimiento_obligaciones SET activo = 0 WHERE nombre = ? AND activo = 1', [nombre]);
  }
  // Rebanada 120: día del mes siguiente en que vence cada obligación. Los días iniciales se escriben solo al crear la
  // columna: después el despacho los ajusta en la base y el seed no los pisa.
  if (!(await columnaExiste('cumplimiento_obligaciones', 'dia_limite'))) {
    await query('ALTER TABLE cumplimiento_obligaciones ADD COLUMN dia_limite TINYINT NULL');
    for (const [nombre, dia] of Object.entries(DIAS_LIMITE_INICIALES)) {
      await query('UPDATE cumplimiento_obligaciones SET dia_limite = ? WHERE nombre = ?', [dia, nombre]);
    }
  }
  // Rebanada 148: empresas de transporte. `mes_entrega` NULL = cada mes; 1-12 = una vez al año, en ese mes de entrega.
  if (!(await columnaExiste('clientes', 'transporte'))) {
    await query('ALTER TABLE clientes ADD COLUMN transporte TINYINT(1) NOT NULL DEFAULT 0 AFTER dictaminada');
  }
  if (!(await columnaExiste('cumplimiento_obligaciones', 'mes_entrega'))) {
    await query('ALTER TABLE cumplimiento_obligaciones ADD COLUMN mes_entrega TINYINT NULL');
  }
  // Rebanada 170: persona física o moral (NULL = sin definir). Al crear la columna se llena con lo que dice cada RFC.
  if (!(await columnaExiste('clientes', 'tipo_persona'))) {
    await query("ALTER TABLE clientes ADD COLUMN tipo_persona ENUM('fisica','moral') NULL AFTER rfc");
    for (const { id, rfc } of await query('SELECT id, rfc FROM clientes WHERE rfc IS NOT NULL')) {
      const tipo = tipoDeRfc(rfc);
      if (tipo) await query('UPDATE clientes SET tipo_persona = ? WHERE id = ?', [tipo, id]);
    }
  }
  // Rebanada 171: mes y día de entrega de un cliente anual; los dos en NULL = mensual.
  await query('ALTER TABLE clientes ADD COLUMN IF NOT EXISTS anual_mes TINYINT NULL, ADD COLUMN IF NOT EXISTS anual_dia TINYINT NULL');
  // Rebanada 182: persona que atiende el correo y el teléfono principales de una empresa (persona moral).
  await query('ALTER TABLE clientes ADD COLUMN IF NOT EXISTS responsable VARCHAR(80) NULL AFTER telefono');
  // Rebanada 172: correos y números de WhatsApp adicionales; los principales siguen en `clientes`.
  await query(`
    CREATE TABLE IF NOT EXISTS cliente_contactos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      cliente_id INT NOT NULL,
      tipo ENUM('correo','whatsapp') NOT NULL,
      valor VARCHAR(150) NOT NULL,
      nombre VARCHAR(80) NULL,
      recibe_avisos TINYINT(1) NOT NULL DEFAULT 1,
      orden TINYINT NOT NULL DEFAULT 0,
      UNIQUE KEY uq_cliente_contactos_valor (cliente_id, tipo, valor),
      CONSTRAINT fk_cliente_contactos_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  // El día y el mes solo se escriben al insertarlas: el seed no pisa lo que el despacho cambie en Ajustes.
  for (const [nombre, mesEntrega] of [['Estímulos de transporte', null], ['Avisos de transporte', 3]]) {
    await query('INSERT IGNORE INTO cumplimiento_obligaciones (nombre, dia_limite, mes_entrega) VALUES (?, 17, ?)', [nombre, mesEntrega]);
  }
  // Rebanada 187: las retenciones separadas nacen con el día límite que tenga la junta en ese momento; a nadie se le asignan.
  for (const nombre of RETENCIONES_SEPARADAS) {
    await query(
      `INSERT IGNORE INTO cumplimiento_obligaciones (nombre, dia_limite)
       SELECT ?, dia_limite FROM cumplimiento_obligaciones WHERE nombre = 'Retenciones de ISR/IVA enteradas'`,
      [nombre]
    );
  }
}

// Día 17 del mes siguiente (pagos provisionales, DIOT, retenciones y cuotas del IMSS). Las demás obligaciones quedan
// sin día porque su fecha depende del caso (estado, régimen, RFC) y el despacho las captura a mano.
const DIAS_LIMITE_INICIALES = {
  'Pagos Provisionales de ISR': 17,
  'Pagos Definitivos de IVA': 17,
  DIOT: 17,
  'Retenciones de ISR/IVA enteradas': 17,
  'Cuotas IMSS (SUA)': 17,
};

// Rebanada 187: nombre anterior y nuevo.
const OBLIGACIONES_RENOMBRADAS = [
  ['Pago provisional de ISR', 'Pagos Provisionales de ISR'],
  ['IVA mensual', 'Pagos Definitivos de IVA'],
];
const RETENCIONES_SEPARADAS = [
  'Pagos Definitivos de IVA Retenciones',
  'Pagos Definitivos de ISR Retenciones por Sueldos y Salarios',
  'Pagos Definitivos de ISR Retenciones por Asimilables a Salarios',
  'Pagos Definitivos de ISR Retenciones por Servicios Profesionales/RESICO',
  'Pagos Definitivos de ISR Retenciones por Arrendamientos',
];
// Catálogo inicial de obligaciones mensuales (el despacho valida fechas y reglas fiscales antes de usarlo en serio).
const OBLIGACIONES_INICIALES = [
  'Pagos Provisionales de ISR',
  'Pagos Definitivos de IVA',
  'DIOT',
  'Retenciones de ISR/IVA enteradas',
  'Cuotas IMSS (SUA)',
  'ISN (impuesto sobre nómina)',
  'Balanza de comprobación (contabilidad electrónica)',
];
const OBLIGACIONES_RETIRADAS = ['Timbrado de nómina y conciliación', 'Buzón tributario y opinión de cumplimiento'];

/**
 * Rebanada 54 (catálogo de clientes, fase expand). Idempotente y sin borrar datos:
 * - `cliente_contador`: varios contadores por cliente. Se borra en cascada con la cuenta o el cliente;
 * - copia de `clientes.usuario_id`: solo AGREGA filas (INSERT IGNORE). Nadie la lee todavía y
 *   `clientes.usuario_id` sigue siendo la fuente de verdad; la rebanada 55 hace el corte
 *   (con una resincronización completa).
 * La llave `clientes.usuario_id` -> `usuarios` no se toca: sigue en ON DELETE CASCADE.
 */
async function migrarClienteContador() {
  await query(`
    CREATE TABLE IF NOT EXISTS cliente_contador (
      cliente_id INT NOT NULL,
      usuario_id INT NOT NULL,
      asignado_en DATETIME(3) NOT NULL,
      PRIMARY KEY (cliente_id, usuario_id),
      KEY idx_cliente_contador_usuario (usuario_id),
      CONSTRAINT fk_cliente_contador_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
      CONSTRAINT fk_cliente_contador_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);

  // Rebanada 56a: milisegundos en `asignado_en` para que no haya empates de segundo entre contadores.
  // MODIFY conserva los valores que ya hay; solo se corre si la columna aún no tiene fracciones.
  const [columna] = await query(
    `SELECT DATETIME_PRECISION AS precision_ FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cliente_contador' AND COLUMN_NAME = 'asignado_en'`
  );
  if (columna && Number(columna.precision_) !== 3) {
    await query('ALTER TABLE cliente_contador MODIFY asignado_en DATETIME(3) NOT NULL');
  }

  await query(`
    INSERT IGNORE INTO cliente_contador (cliente_id, usuario_id, asignado_en)
    SELECT id, usuario_id, NOW(3) FROM clientes WHERE usuario_id IS NOT NULL
  `);

  await asegurarIndiceUnicoNombre();
}

/**
 * Rebanada 63a (fase expand): `cliente_id` en `casos`, `auditorias` y `juntas`, con índice y SIN llave
 * foránea (se agrega en la 63d, cuando no queden filas por ligar). Idempotente: no borra ni cambia
 * datos, y el texto del cliente se conserva. Después liga lo que coincide de forma exacta e inequívoca.
 */
async function migrarClienteId() {
  await query('ALTER TABLE casos ADD COLUMN IF NOT EXISTS cliente_id INT NULL, ADD KEY IF NOT EXISTS idx_casos_cliente_id (cliente_id)');
  await query('ALTER TABLE auditorias ADD COLUMN IF NOT EXISTS cliente_id INT NULL, ADD KEY IF NOT EXISTS idx_auditorias_cliente_id (cliente_id)');
  await query('ALTER TABLE juntas ADD COLUMN IF NOT EXISTS cliente_id INT NULL, ADD KEY IF NOT EXISTS idx_juntas_cliente_id (cliente_id)');
  const resumen = await rellenarClienteId();
  const ligados = Object.values(resumen).reduce((suma, tabla) => suma + tabla.ligados, 0);
  if (ligados > 0) {
    registrar('cliente_id_rellenado', null, {
      casos: resumen.casos.ligados,
      auditorias: resumen.auditorias.ligados,
      juntas: resumen.juntas.ligados,
      pendientes: resumen.casos.pendientes + resumen.auditorias.pendientes + resumen.juntas.pendientes,
    });
  }
}

/** Tablas con el cliente como texto: la fila lleva el nombre de la tabla, el de la columna de texto y el de la llave primaria. */
const TABLAS_CON_CLIENTE = [
  { tabla: 'casos', texto: 'cliente' },
  { tabla: 'auditorias', texto: 'Cliente' },
  { tabla: 'juntas', texto: 'cliente' },
];

/**
 * Rebanada 63a: liga `cliente_id` solo cuando el texto coincide con EXACTAMENTE un cliente del catálogo,
 * sin distinguir mayúsculas, acentos ni espacios finales (la colación de `clientes.nombre`). Con ninguno
 * o con más de uno queda en NULL: nunca se adivina. No toca el texto ni pisa un `cliente_id` ya puesto.
 * @param {Function} [ejecutar] - `ejecutar(sql, params)` que devuelve las filas (por omisión, el pool).
 * @returns {Promise<Object>} Por tabla: cuántas filas se ligaron y cuántas siguen sin ligar.
 */
async function rellenarClienteId(ejecutar = query) {
  const resumen = {};
  for (const { tabla, texto } of TABLAS_CON_CLIENTE) {
    const coincidencias = `(SELECT COUNT(*) FROM clientes cl WHERE cl.nombre COLLATE utf8mb4_general_ci = t.${texto})`;
    const resultado = await ejecutar(
      `UPDATE ${tabla} t SET t.cliente_id = (
         SELECT cl.id FROM clientes cl WHERE cl.nombre COLLATE utf8mb4_general_ci = t.${texto} LIMIT 1
       )
       WHERE t.cliente_id IS NULL AND t.${texto} IS NOT NULL AND ${coincidencias} = 1`
    );
    const [{ pendientes }] = await ejecutar(
      `SELECT COUNT(*) AS pendientes FROM ${tabla} WHERE cliente_id IS NULL AND ${texto} IS NOT NULL AND ${texto} <> ''`
    );
    resumen[tabla] = { ligados: Number(resultado.affectedRows || 0), pendientes: Number(pendientes) };
  }
  return resumen;
}

/**
 * Rebanada 56a: el nombre del cliente es único en todo el catálogo (la colación de la tabla ignora
 * mayúsculas y acentos). Crea `uq_clientes_nombre` solo si no hay nombres repetidos; si los hay, no lo
 * crea, no borra nada y deja un aviso en la bitácora (la rebanada 56c los consolida).
 * @param {Function} [ejecutar] - `ejecutar(sql, params)` que devuelve las filas (por omisión, el pool).
 * @param {string} [tabla] - Tabla del catálogo; solo cambia en las pruebas.
 * @returns {Promise<boolean>} true si el índice existe al terminar; false si se omitió por repetidos.
 */
async function asegurarIndiceUnicoNombre(ejecutar = query, tabla = 'clientes') {
  const existente = await ejecutar(`SHOW INDEX FROM ${tabla} WHERE Key_name = 'uq_clientes_nombre'`);
  if (existente.length > 0) return true;
  const [{ repetidos }] = await ejecutar(
    `SELECT COUNT(*) AS repetidos FROM (SELECT 1 FROM ${tabla} GROUP BY nombre HAVING COUNT(*) > 1) r`
  );
  if (Number(repetidos) > 0) {
    registrar('indice_nombre_clientes_omitido', null, { repetidos: Number(repetidos), tabla }, 'warn');
    return false;
  }
  await ejecutar(`CREATE UNIQUE INDEX uq_clientes_nombre ON ${tabla} (nombre)`);
  return true;
}

/**
 * Tablas del módulo de documentos (esquema de Proyecto-documentos/Backend/schema.sql) y sus catálogos,
 * que se siembran solo si están vacíos.
 */
async function migrarTablasDocumentos() {
  const opciones = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
  await query(`
    CREATE TABLE IF NOT EXISTS empresas (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nombre VARCHAR(150) NOT NULL,
      rfc VARCHAR(15),
      activo TINYINT(1) DEFAULT 1
    ) ${opciones}
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS departamentos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nombre VARCHAR(100) NOT NULL,
      descripcion VARCHAR(255)
    ) ${opciones}
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS tipos_documento (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nombre VARCHAR(100) NOT NULL,
      descripcion VARCHAR(255)
    ) ${opciones}
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS documentos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      folio VARCHAR(50) NOT NULL UNIQUE,
      cliente_id INT NOT NULL,
      empresa_id INT NOT NULL,
      tipo_doc_id INT NOT NULL,
      departamento_id INT NOT NULL,
      usuario_recep_id INT NOT NULL,
      contador_id INT NULL,
      via_entrega ENUM('PRESENCIAL', 'CORREO', 'DIGITAL', 'OTRO') NOT NULL,
      periodo CHAR(7) NOT NULL,
      observaciones TEXT NULL,
      asunto VARCHAR(255) NOT NULL,
      prioridad ENUM('BAJA', 'MEDIA', 'ALTA', 'URGENTE') DEFAULT 'MEDIA',
      estado ENUM('RECEPCIONADO', 'EN_PROCESO', 'PENDIENTE_CLIENTE', 'COMPLETADO', 'CANCELADO', 'ENTREGADO_CLIENTE') DEFAULT 'RECEPCIONADO',
      firma_cliente LONGTEXT NULL,
      firma_recep LONGTEXT NULL,
      firma_contador_recep LONGTEXT NULL,
      firma_contador LONGTEXT NULL,
      notificar_correo TINYINT(1) DEFAULT 0,
      fecha_recepcion DATETIME DEFAULT CURRENT_TIMESTAMP,
      fecha_limite_sla DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_documentos_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id),
      CONSTRAINT fk_documentos_empresa FOREIGN KEY (empresa_id) REFERENCES empresas(id),
      CONSTRAINT fk_documentos_tipo FOREIGN KEY (tipo_doc_id) REFERENCES tipos_documento(id),
      CONSTRAINT fk_documentos_departamento FOREIGN KEY (departamento_id) REFERENCES departamentos(id),
      CONSTRAINT fk_documentos_recepcion FOREIGN KEY (usuario_recep_id) REFERENCES usuarios(id),
      CONSTRAINT fk_documentos_contador FOREIGN KEY (contador_id) REFERENCES usuarios(id),
      CONSTRAINT chk_documentos_periodo CHECK (periodo REGEXP '^[0-9]{4}-[0-9]{2}$')
    ) ${opciones}
  `);
  // Rebanada 64: las firmas se guardan como PNG en la carpeta del documento y aquí solo va
  // la ruta relativa a CARPETA_ADJUNTOS. Las columnas LONGTEXT de arriba se conservan.
  await query(`
    ALTER TABLE documentos
      ADD COLUMN IF NOT EXISTS firma_cliente_ruta VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS firma_recep_ruta VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS firma_contador_recep_ruta VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS firma_contador_ruta VARCHAR(255) NULL
  `);
  // Rebanada 67a: entrega del trabajo terminado al cliente. Repetible y sin borrar datos:
  // MODIFY del ENUM conserva los valores que ya hay y solo agrega el nuevo al final.
  await query(`
    ALTER TABLE documentos
      MODIFY estado ENUM('RECEPCIONADO', 'EN_PROCESO', 'PENDIENTE_CLIENTE', 'COMPLETADO', 'CANCELADO', 'ENTREGADO_CLIENTE') DEFAULT 'RECEPCIONADO'
  `);
  await query(`
    ALTER TABLE documentos
      ADD COLUMN IF NOT EXISTS entrega_cliente_fecha DATETIME NULL,
      ADD COLUMN IF NOT EXISTS entrega_cliente_usuario_id INT NULL,
      ADD COLUMN IF NOT EXISTS entrega_cliente_recibe VARCHAR(150) NULL,
      ADD COLUMN IF NOT EXISTS firma_cliente_entrega_ruta VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS firma_recep_entrega_ruta VARCHAR(255) NULL
  `);
  await query(`
    ALTER TABLE documentos
      ADD CONSTRAINT fk_documentos_entrega_cliente_usuario
      FOREIGN KEY IF NOT EXISTS (entrega_cliente_usuario_id) REFERENCES usuarios(id)
  `);
  // Recepción con varios tipos de documento y número de carpetas (entrega física). Repetible y
  // sin borrar datos. `documentos.tipo_doc_id` sigue siendo el tipo principal (el primero).
  await query('ALTER TABLE documentos ADD COLUMN IF NOT EXISTS num_carpetas SMALLINT NULL');
  // Recepción de un grupo de clientes con un solo folio: el documento queda a nombre de la
  // empresa principal (`cliente_id`) y `grupo_id` dice a qué grupo se recibió.
  await query('ALTER TABLE documentos ADD COLUMN IF NOT EXISTS grupo_id INT NULL');
  await query(`
    ALTER TABLE documentos
      ADD CONSTRAINT fk_documentos_grupo
      FOREIGN KEY IF NOT EXISTS (grupo_id) REFERENCES grupos_clientes(id) ON DELETE SET NULL
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS documento_tipos (
      documento_id INT NOT NULL,
      tipo_doc_id INT NOT NULL,
      PRIMARY KEY (documento_id, tipo_doc_id),
      CONSTRAINT fk_documento_tipos_documento FOREIGN KEY (documento_id) REFERENCES documentos(id) ON DELETE CASCADE,
      CONSTRAINT fk_documento_tipos_tipo FOREIGN KEY (tipo_doc_id) REFERENCES tipos_documento(id)
    ) ${opciones}
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS documento_archivos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      documento_id INT NOT NULL,
      ruta_storage VARCHAR(255) NULL,
      nombre_original VARCHAR(255) NOT NULL,
      mime_type VARCHAR(100),
      tamano_bytes BIGINT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_documento_archivos_documento FOREIGN KEY (documento_id) REFERENCES documentos(id) ON DELETE CASCADE
    ) ${opciones}
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS documento_historial (
      id INT AUTO_INCREMENT PRIMARY KEY,
      documento_id INT NOT NULL,
      usuario_id INT NOT NULL,
      estado_anterior VARCHAR(50),
      estado_nuevo VARCHAR(50) NOT NULL,
      comentarios TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_documento_historial_documento FOREIGN KEY (documento_id) REFERENCES documentos(id) ON DELETE CASCADE,
      CONSTRAINT fk_documento_historial_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
    ) ${opciones}
  `);
  // Borradores de la recepción: lo capturado en el formulario (sin firmas ni archivos), compartido por cliente o
  // grupo (uno por `clave`); `usuario_id` es quien lo guardó por última vez. Se borra al registrar la recepción.
  await query(`
    CREATE TABLE IF NOT EXISTS documento_borradores (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario_id INT NOT NULL,
      clave VARCHAR(20) NOT NULL,
      cliente_id INT NULL,
      grupo_id INT NULL,
      datos MEDIUMTEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_borrador_clave (clave),
      KEY idx_borrador_usuario (usuario_id),
      CONSTRAINT fk_borrador_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
      CONSTRAINT fk_borrador_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
      CONSTRAINT fk_borrador_grupo FOREIGN KEY (grupo_id) REFERENCES grupos_clientes(id) ON DELETE CASCADE
    ) ${opciones}
  `);
  // Bases que ya tenían el borrador personal (índice por cuenta y clave): pasa a uno por clave, conservando el más reciente.
  await query('ALTER TABLE documento_borradores ADD INDEX IF NOT EXISTS idx_borrador_usuario (usuario_id)');
  await query(`
    DELETE b FROM documento_borradores b
      JOIN documento_borradores m ON m.clave = b.clave AND (m.updated_at > b.updated_at OR (m.updated_at = b.updated_at AND m.id > b.id))
  `);
  await query('ALTER TABLE documento_borradores DROP INDEX IF EXISTS uq_borrador_usuario_clave');
  await query('ALTER TABLE documento_borradores ADD UNIQUE INDEX IF NOT EXISTS uq_borrador_clave (clave)');
  await query(`
    CREATE TABLE IF NOT EXISTS cliente_doc_requeridos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      cliente_id INT NOT NULL,
      tipo_doc_id INT NOT NULL,
      documento_id INT NULL,
      periodo VARCHAR(20) NOT NULL,
      entregado TINYINT(1) DEFAULT 0,
      fecha_limite_entrega DATE NULL,
      fecha_entrega DATETIME NULL,
      CONSTRAINT fk_requeridos_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
      CONSTRAINT fk_requeridos_tipo FOREIGN KEY (tipo_doc_id) REFERENCES tipos_documento(id),
      CONSTRAINT fk_requeridos_documento FOREIGN KEY (documento_id) REFERENCES documentos(id) ON DELETE SET NULL
    ) ${opciones}
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS contador_folio (
      anio INT NOT NULL PRIMARY KEY,
      consecutivo INT NOT NULL DEFAULT 0,
      actualizado TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ${opciones}
  `);

  await sembrarSiVacia(
    'empresas',
    'INSERT INTO empresas (nombre, rfc) VALUES (?, ?), (?, ?)',
    ['DCA Contadores S.C.', 'DCA101010AB1', 'DCA Asesores y Consultores', 'DAC202020CD2']
  );
  await sembrarSiVacia(
    'departamentos',
    'INSERT INTO departamentos (nombre, descripcion) VALUES (?, ?), (?, ?), (?, ?), (?, ?)',
    [
      'Contabilidad', 'Gestión contable e impuestos',
      'Fiscal', 'Declaraciones y auditoría fiscal',
      'Nóminas', 'Gestión de nóminas y seguridad social',
      'Legal', 'Trámites legales y corporativos',
    ]
  );
  await sembrarTiposDocumento();
}

/**
 * Rebanada 96: deja el catálogo de tipos de documento de los formatos reales. Repetible y sin borrar datos:
 * agrega los que faltan y quita los de la maqueta, pasando antes sus documentos y requeridos al tipo
 * equivalente del catálogo nuevo (rebanada 98).
 */
async function sembrarTiposDocumento() {
  for (const { nombre, descripcion } of TIPOS_DOCUMENTO) {
    const [existe] = await query('SELECT id FROM tipos_documento WHERE nombre = ? LIMIT 1', [nombre]);
    if (!existe) {
      await query('INSERT INTO tipos_documento (nombre, descripcion) VALUES (?, ?)', [nombre, descripcion]);
    }
  }
  for (const [viejo, nuevo] of Object.entries(TIPOS_DOCUMENTO_ANTERIORES)) {
    const [tipoViejo] = await query('SELECT id FROM tipos_documento WHERE nombre = ? LIMIT 1', [viejo]);
    const [tipoNuevo] = await query('SELECT id FROM tipos_documento WHERE nombre = ? LIMIT 1', [nuevo]);
    if (!tipoViejo || !tipoNuevo) continue;
    await query('UPDATE documentos SET tipo_doc_id = ? WHERE tipo_doc_id = ?', [tipoNuevo.id, tipoViejo.id]);
    await query('UPDATE cliente_doc_requeridos SET tipo_doc_id = ? WHERE tipo_doc_id = ?', [tipoNuevo.id, tipoViejo.id]);
    await query('DELETE FROM tipos_documento WHERE id = ?', [tipoViejo.id]);
  }
}

async function sembrarSiVacia(tabla, sql, params) {
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM \`${tabla}\``);
  if (Number(total) === 0) {
    await query(sql, params);
  }
}

module.exports = {
  seedDatabase,
  debeSembrarCuentasDemo,
  verificarSeedDemoEnProduccion,
  asegurarIndiceUnicoNombre,
  rellenarClienteId,
  migrarHonorarios,
  migrarProyectos,
  convertirParticipacionesAPorcentaje,
  copiarFechaCobroAlCobro1,
  migrarCobrosDeFechas,
  asignarCantidadDeCobros,
};