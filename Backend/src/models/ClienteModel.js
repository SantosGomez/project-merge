const { recalcularFechasDeCliente } = require('./CumplimientoFechaModel');
const { OBLIGACIONES_DE_TRANSPORTE } = require('../config/obligaciones');
const { query, conTransaccion } = require('../config/db');
const { agregarContador, quitarContador, reemplazarContadores, contadoresDe, SQL_PRINCIPAL_DE_C } = require('./ClienteContadorModel');
const { formatLocalDate, nowLocal } = require('../utils/dateUtils');
const { buildError } = require('../utils/errorUtils');
const { contactosDe, reemplazarContactos } = require('./ClienteContactoModel');
const { tipoDeRfc, entregaAnualDe } = require('../utils/datosCliente');
const { siguienteClave, clavesDeCarpetas } = require('../utils/claveCliente');

/**
 * Clientes propios de cada contador o auxiliar («Mi trabajo > Mis actividades»).
 * El nombre es único por usuario sin distinguir mayúsculas ni acentos (colación de la tabla).
 */

const COLUMNAS = 'id, nombre, rfc, activo, creado_en';

// El cliente es del usuario si figura entre sus contadores en cliente_contador (puede tener varios).
const ES_CONTADOR_DEL_CLIENTE =
  'EXISTS (SELECT 1 FROM cliente_contador cc WHERE cc.cliente_id = clientes.id AND cc.usuario_id = ?)';

/**
 * Convierte una fila de la tabla en el cliente que entrega la API.
 * @param {Object} fila - Fila de `clientes`.
 * @returns {{ id: number, nombre: string, rfc: string|null, activo: boolean, creado_en: string }}
 */
function aCliente(fila) {
  return {
    id: fila.id,
    nombre: fila.nombre,
    rfc: fila.rfc,
    activo: Boolean(fila.activo),
    creado_en: formatLocalDate(fila.creado_en),
  };
}

/**
 * Convierte el rechazo de la clave única en un error con código NOMBRE_REPETIDO.
 * @param {Error} error - Error de la base de datos.
 * @throws {Error} NOMBRE_REPETIDO si el nombre ya existe; si no, el error original.
 */
function traducirDuplicado(error) {
  if (error.code === 'ER_DUP_ENTRY') {
    const repetido = new Error('ya existe un cliente con ese nombre');
    repetido.codigo = 'NOMBRE_REPETIDO';
    throw repetido;
  }
  throw error;
}

/**
 * Clientes de un usuario: primero los activos y luego los desactivados, cada grupo por nombre.
 * @param {number} usuarioId - Dueño de los clientes.
 * @returns {Promise<Array<Object>>}
 */
async function listarDeUsuario(usuarioId) {
  const filas = await query(
    `SELECT ${COLUMNAS} FROM clientes WHERE ${ES_CONTADOR_DEL_CLIENTE} ORDER BY activo DESC, nombre ASC, id ASC`,
    [usuarioId]
  );
  return filas.map(aCliente);
}

/**
 * Todos los clientes del catálogo, con sus contadores (si tiene): activos primero, cada grupo por nombre.
 * `contador_id` y `contador_nombre` son los del principal; `contadores` lista a todos, el principal primero.
 * Solo lectura, para Ajustes; no filtra por dueño.
 * @returns {Promise<Array<Object>>}
 */
async function listarTodos() {
  const filas = await query(
    `SELECT c.id, c.clave, c.nombre, c.rfc, c.email, c.telefono, c.responsable, c.dictaminada, c.transporte, c.tipo_persona, c.anual_mes, c.anual_dia, c.activo, c.provisional, c.grupo_id, g.nombre AS grupo_nombre, ${SQL_PRINCIPAL_DE_C} AS contador_id, u.nombre AS contador_nombre
     FROM clientes c LEFT JOIN usuarios u ON u.id = ${SQL_PRINCIPAL_DE_C}
     LEFT JOIN grupos_clientes g ON g.id = c.grupo_id
     ORDER BY c.activo DESC, c.nombre ASC, c.id ASC`
  );
  const asignaciones = await query(
    `SELECT cc.cliente_id, u.id, u.nombre FROM cliente_contador cc JOIN usuarios u ON u.id = cc.usuario_id
     ORDER BY cc.cliente_id ASC, cc.asignado_en ASC, cc.usuario_id ASC`
  );
  const contadoresPorCliente = new Map();
  for (const asignacion of asignaciones) {
    if (!contadoresPorCliente.has(asignacion.cliente_id)) contadoresPorCliente.set(asignacion.cliente_id, []);
    contadoresPorCliente.get(asignacion.cliente_id).push({ id: asignacion.id, nombre: asignacion.nombre });
  }
  const contactos = await contactosDe(filas.map((fila) => fila.id));
  return filas.map((fila) => ({
    id: fila.id,
    clave: fila.clave,
    nombre: fila.nombre,
    rfc: fila.rfc,
    email: fila.email,
    telefono: fila.telefono,
    responsable: fila.responsable,
    dictaminada: Boolean(fila.dictaminada),
    transporte: Boolean(fila.transporte),
    tipo_persona: fila.tipo_persona,
    entrega_anual: entregaAnualDe(fila),
    contactos: contactos.get(fila.id),
    activo: Boolean(fila.activo),
    provisional: Boolean(fila.provisional),
    grupo_id: fila.grupo_id,
    grupo_nombre: fila.grupo_nombre,
    contador_id: fila.contador_id,
    contador_nombre: fila.contador_nombre,
    contadores: contadoresPorCliente.get(fila.id) || [],
  }));
}

/**
 * Busca un cliente que pertenezca al usuario; los de otros usuarios no existen para él.
 * @param {number} id - Id del cliente.
 * @param {number} usuarioId - Dueño esperado.
 * @returns {Promise<Object|null>}
 */
async function buscarDeUsuario(id, usuarioId) {
  const filas = await query(`SELECT ${COLUMNAS} FROM clientes WHERE id = ? AND ${ES_CONTADOR_DEL_CLIENTE}`, [id, usuarioId]);
  return filas.length > 0 ? aCliente(filas[0]) : null;
}

/**
 * Convierte el rechazo de una clave única del catálogo en un error con código CLAVE_REPETIDA o
 * NOMBRE_REPETIDO (también cuando lo rechaza `uq_clientes_usuario_nombre`).
 * @param {Error} error - Error de la base de datos.
 * @throws {Error} CLAVE_REPETIDA, NOMBRE_REPETIDO o el error original.
 */
function traducirDuplicadoDelCatalogo(error) {
  if (error.code === 'ER_DUP_ENTRY') {
    const esClave = String(error.message || '').includes('uq_clientes_clave');
    const repetido = new Error(esClave ? 'ya existe un cliente con esa clave' : 'ya existe un cliente con ese nombre');
    repetido.codigo = esClave ? 'CLAVE_REPETIDA' : 'NOMBRE_REPETIDO';
    throw repetido;
  }
  throw error;
}

/**
 * Comprueba que ningún OTRO cliente tenga ese nombre (la colación ignora mayúsculas y acentos). Vale
 * aunque `uq_clientes_nombre` aún no exista porque haya nombres repetidos por consolidar.
 */
async function exigirNombreLibre(ejecutar, nombre, idPropio) {
  const filas = await ejecutar('SELECT id FROM clientes WHERE nombre = ? AND id <> ? LIMIT 1', [nombre, idPropio]);
  if (filas.length > 0) {
    const repetido = new Error('ya existe un cliente con ese nombre');
    repetido.codigo = 'NOMBRE_REPETIDO';
    throw repetido;
  }
}

/**
 * Un cliente del catálogo con todos sus datos y sus contadores (el principal primero), para Ajustes.
 * @param {number} id - Id del cliente.
 * @param {Function} [ejecutar] - Consulta dentro de una transacción ajena (opcional).
 * @returns {Promise<Object|null>} null si no existe.
 */
async function buscarDelCatalogo(id, ejecutar = query) {
  const filas = await ejecutar(
    `SELECT c.id, c.clave, c.nombre, c.rfc, c.email, c.telefono, c.responsable, c.dictaminada, c.transporte, c.tipo_persona, c.anual_mes, c.anual_dia, c.activo, c.provisional,
            ${SQL_PRINCIPAL_DE_C} AS contador_id, u.nombre AS contador_nombre
     FROM clientes c LEFT JOIN usuarios u ON u.id = ${SQL_PRINCIPAL_DE_C}
     WHERE c.id = ?`,
    [id]
  );
  if (filas.length === 0) return null;
  const fila = filas[0];
  return {
    id: fila.id,
    clave: fila.clave,
    nombre: fila.nombre,
    rfc: fila.rfc,
    email: fila.email,
    telefono: fila.telefono,
    responsable: fila.responsable,
    dictaminada: Boolean(fila.dictaminada),
    transporte: Boolean(fila.transporte),
    tipo_persona: fila.tipo_persona,
    entrega_anual: entregaAnualDe(fila),
    contactos: (await contactosDe([id], ejecutar)).get(Number(id)),
    activo: Boolean(fila.activo),
    provisional: Boolean(fila.provisional),
    contador_id: fila.contador_id,
    contador_nombre: fila.contador_nombre,
    contadores: await contadoresDe(id, ejecutar),
  };
}

const MARCAS_TRANSPORTE = OBLIGACIONES_DE_TRANSPORTE.map(() => '?').join(', ');

/** Rebanada 148: asigna «Estímulos» y «Avisos» de transporte (las que ya tenga se quedan igual). */
async function agregarObligacionesDeTransporte(ejecutar, clienteId) {
  await ejecutar(
    `INSERT IGNORE INTO cliente_obligaciones (cliente_id, obligacion_id)
     SELECT ?, id FROM cumplimiento_obligaciones WHERE nombre IN (${MARCAS_TRANSPORTE})`,
    [clienteId, ...OBLIGACIONES_DE_TRANSPORTE]
  );
}

/** Rebanada 148: quita solo esas dos asignaciones; lo capturado en `cumplimientos` se conserva. */
async function quitarObligacionesDeTransporte(ejecutar, clienteId) {
  await ejecutar(
    `DELETE FROM cliente_obligaciones WHERE cliente_id = ?
       AND obligacion_id IN (SELECT id FROM cumplimiento_obligaciones WHERE nombre IN (${MARCAS_TRANSPORTE}))`,
    [clienteId, ...OBLIGACIONES_DE_TRANSPORTE]
  );
}

/**
 * Rebanada 170: tipo de persona con el que queda el cliente. Si el RFC lo dice, manda el RFC.
 * @throws {Error} TIPO_NO_COINCIDE si se pidió otro distinto al del RFC.
 */
function resolverTipoDePersona(rfc, pedido) {
  const segunRfc = tipoDeRfc(rfc);
  if (segunRfc && pedido && pedido !== segunRfc) {
    const error = new Error('el tipo de persona no coincide con el RFC');
    error.codigo = 'TIPO_NO_COINCIDE';
    throw error;
  }
  return segunRfc || pedido || null;
}

// Datos que deciden si hace falta el responsable: al cambiar otros, una empresa anterior sin él no se detiene.
const CAMPOS_DEL_RESPONSABLE = ['rfc', 'tipo_persona', 'email', 'telefono', 'responsable'];

/**
 * Rebanada 182: responsable del contacto con el que queda el cliente. Solo lo llevan las empresas (persona moral).
 * @throws {Error} FALTA_RESPONSABLE si la empresa tiene correo o teléfono principal y no lo trae.
 */
function resolverResponsable({ tipo_persona: tipoPersona, email, telefono, responsable }) {
  if (tipoPersona !== 'moral') return null;
  if ((email || telefono) && !responsable) {
    const error = new Error('falta el responsable del contacto');
    error.codigo = 'FALTA_RESPONSABLE';
    throw error;
  }
  return responsable || null;
}

/**
 * Da de alta un cliente en el catálogo con sus contadores, en una sola transacción: el primero de la
 * lista queda como principal. Si algo falla, no se guarda nada.
 * @param {{ clave: string, nombre: string, rfc: string|null, email: string|null, telefono: string|null, dictaminada?: boolean, transporte?: boolean,
 *   tipo_persona?: string|null, anual_mes?: number|null, anual_dia?: number|null, contactos?: Array<Object>, responsable?: string|null }} datos - Ya validados.
 * @param {number[]} [contadores] - Ids de las cuentas contador, sin repetir.
 * @returns {Promise<Object>} El cliente creado (forma de `buscarDelCatalogo`).
 * @throws {Error} NOMBRE_REPETIDO, CLAVE_REPETIDA, TIPO_NO_COINCIDE o FALTA_RESPONSABLE.
 */
async function crearEnCatalogo(datos, contadores = []) {
  const { clave, nombre, rfc, email, telefono, dictaminada = false, transporte = false } = datos;
  const { anual_mes: anualMes = null, anual_dia: anualDia = null, contactos = [] } = datos;
  const tipoPersona = resolverTipoDePersona(rfc, datos.tipo_persona);
  const responsable = resolverResponsable({ ...datos, tipo_persona: tipoPersona });
  try {
    const id = await conTransaccion(async (ejecutar) => {
      await exigirNombreLibre(ejecutar, nombre, 0);
      const insertado = await ejecutar(
        `INSERT INTO clientes (clave, usuario_id, nombre, rfc, email, telefono, responsable, dictaminada, transporte, tipo_persona, anual_mes, anual_dia, activo, creado_en)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [clave, nombre, rfc, email, telefono, responsable, dictaminada ? 1 : 0, transporte ? 1 : 0, tipoPersona, anualMes, anualDia, formatLocalDate(nowLocal())]
      );
      await reemplazarContactos(insertado.insertId, contactos, ejecutar);
      if (transporte) await agregarObligacionesDeTransporte(ejecutar, insertado.insertId);
      await reemplazarContadores(insertado.insertId, contadores, ejecutar);
      return insertado.insertId;
    });
    return await buscarDelCatalogo(id);
  } catch (error) {
    return traducirDuplicadoDelCatalogo(error);
  }
}

// Dos altas simultáneas pueden calcular la misma clave: el índice único rechaza a una, que toma la siguiente.
const INTENTOS_DE_CLAVE = 10;
const CHOQUES_DE_CLAVE = ['CLAVE_REPETIDA', 'ER_LOCK_DEADLOCK'];

/**
 * Da de alta un cliente en el catálogo con la siguiente clave de carpeta libre (rebanada 168).
 * @param {Object} datos - Los de `crearEnCatalogo`, sin `clave`.
 * @param {number[]} [contadores] - Ids de las cuentas contador, sin repetir.
 * @returns {Promise<Object>} El cliente creado, con su clave.
 * @throws {Error} NOMBRE_REPETIDO.
 */
async function crearConClaveAutomatica(datos, contadores = []) {
  const deCarpetas = await clavesDeCarpetas();
  for (let intento = 1; ; intento += 1) {
    const filas = await query('SELECT clave FROM clientes WHERE clave IS NOT NULL');
    const clave = siguienteClave([...deCarpetas, ...filas.map((fila) => fila.clave)]);
    try {
      return await crearEnCatalogo({ ...datos, clave }, contadores);
    } catch (error) {
      if (intento === INTENTOS_DE_CLAVE || !CHOQUES_DE_CLAVE.includes(error.codigo || error.code)) throw error;
    }
  }
}

/**
 * Cambia solo los campos recibidos de un cliente del catálogo (no toca a los contadores).
 * @param {number} id - Id del cliente.
 * @param {{ nombre?: string, clave?: string, rfc?: string|null, email?: string|null, telefono?: string|null, dictaminada?: boolean, transporte?: boolean, activo?: boolean,
 *   tipo_persona?: string|null, anual_mes?: number|null, anual_dia?: number|null, contactos?: Array<Object>, responsable?: string|null }} cambios - Ya validados.
 * @returns {Promise<Object|null>} El cliente actualizado, o null si no existe.
 * @throws {Error} NOMBRE_REPETIDO, CLAVE_REPETIDA, TIPO_NO_COINCIDE o FALTA_RESPONSABLE.
 */
async function actualizarEnCatalogo(id, cambios) {
  const campos = [];
  const valores = [];
  for (const campo of ['clave', 'nombre', 'rfc', 'email', 'telefono', 'anual_mes', 'anual_dia']) {
    if (cambios[campo] !== undefined) {
      campos.push(`${campo} = ?`);
      valores.push(cambios[campo]);
    }
  }
  for (const campo of ['activo', 'dictaminada', 'transporte']) {
    if (cambios[campo] !== undefined) {
      campos.push(`${campo} = ?`);
      valores.push(cambios[campo] ? 1 : 0);
    }
  }
  // Al ponerle clave, un cliente provisional ya está completo en el catálogo.
  if (cambios.clave) campos.push('provisional = 0');

  try {
    if (campos.length > 0 || cambios.tipo_persona !== undefined || cambios.contactos !== undefined || cambios.responsable !== undefined) {
      await conTransaccion(async (ejecutar) => {
        if (cambios.nombre !== undefined) await exigirNombreLibre(ejecutar, cambios.nombre, id);
        const [antes] = await ejecutar(
          'SELECT rfc, email, telefono, responsable, dictaminada, transporte, tipo_persona, anual_mes, anual_dia FROM clientes WHERE id = ? FOR UPDATE',
          [id]
        );
        if (!antes) return;
        // Rebanada 170: al cambiar el RFC, el tipo guardado se pone al día; solo choca el que se pide expresamente.
        let tipoPersona = antes.tipo_persona;
        if (cambios.rfc !== undefined || cambios.tipo_persona !== undefined) {
          const { rfc = antes.rfc, tipo_persona: pedido } = cambios;
          tipoPersona = resolverTipoDePersona(rfc, pedido) ?? (pedido === undefined ? antes.tipo_persona : null);
          campos.push('tipo_persona = ?');
          valores.push(tipoPersona);
        }
        if (CAMPOS_DEL_RESPONSABLE.some((campo) => cambios[campo] !== undefined)) {
          campos.push('responsable = ?');
          valores.push(resolverResponsable({ ...antes, ...cambios, tipo_persona: tipoPersona }));
        }
        if (campos.length > 0) await ejecutar(`UPDATE clientes SET ${campos.join(', ')} WHERE id = ?`, [...valores, id]);
        if (cambios.contactos !== undefined) await reemplazarContactos(id, cambios.contactos, ejecutar);
        // Rebanadas 146 y 171: el RFC, «dictaminada» y la entrega anual deciden las fechas límite de Cumplimientos.
        if (['rfc', 'dictaminada', 'anual_mes'].some((campo) => cambios[campo] !== undefined)) {
          await recalcularFechasDeCliente(ejecutar, id, antes, { ...antes, ...cambios });
        }
        // Rebanada 148: sus obligaciones solo cambian cuando el valor cambia; el despacho pudo quitar una a mano.
        if (cambios.transporte !== undefined && cambios.transporte !== Boolean(antes.transporte)) {
          const cambiar = cambios.transporte ? agregarObligacionesDeTransporte : quitarObligacionesDeTransporte;
          await cambiar(ejecutar, id);
        }
      });
    }
  } catch (error) {
    return traducirDuplicadoDelCatalogo(error);
  }
  return buscarDelCatalogo(id);
}

/**
 * Da de alta un cliente provisional: activo, sin clave y marcado `provisional` hasta que administración lo
 * complete. Si quien lo crea es contador o auxiliar, queda en su cartera para poder elegirlo de inmediato.
 * @param {string} nombre - Nombre ya validado (sin espacios sobrantes, de 1 a 150 caracteres).
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @returns {Promise<Object>} El cliente creado (forma de `buscarDelCatalogo`).
 * @throws {Error} NOMBRE_REPETIDO.
 */
async function crearProvisional(nombre, usuario) {
  try {
    const id = await conTransaccion(async (ejecutar) => {
      await exigirNombreLibre(ejecutar, nombre, 0);
      const insertado = await ejecutar(
        'INSERT INTO clientes (clave, usuario_id, nombre, activo, provisional, creado_en) VALUES (NULL, NULL, ?, 1, 1, ?)',
        [nombre, formatLocalDate(nowLocal())]
      );
      if (usuario.rol === 'contador' || usuario.rol === 'auxiliar') {
        await agregarContador(insertado.insertId, Number(usuario.id), ejecutar);
      }
      return insertado.insertId;
    });
    return await buscarDelCatalogo(id);
  } catch (error) {
    return traducirDuplicadoDelCatalogo(error);
  }
}

/** Escapa los comodines de LIKE (barra invertida, % y _) para que el texto buscado se tome literal. */
function escaparComodines(texto) {
  return texto.replace(/[\\%_]/g, '\\$&');
}

/**
 * Comprueba que ningún OTRO cliente tenga ese RFC (rebanada 100). Se valida en código y no con un índice único
 * porque el catálogo aún tiene RFC repetidos por consolidar. Un RFC vacío no se compara.
 * @param {string|null} rfc - RFC ya normalizado.
 * @param {number} idPropio - Cliente que se edita (0 si es un alta).
 * @throws {Error} RFC_REPETIDO.
 */
async function exigirRfcLibre(rfc, idPropio) {
  if (!rfc) return;
  const filas = await query('SELECT id FROM clientes WHERE rfc = ? AND id <> ? LIMIT 1', [rfc, idPropio]);
  if (filas.length > 0) {
    const repetido = new Error('ya existe un cliente con ese RFC');
    repetido.codigo = 'RFC_REPETIDO';
    throw repetido;
  }
}

/**
 * Alta de un cliente desde la cartera propia (rebanada 100): nace completo, con clave automática, y queda en la
 * cartera de quien lo crea.
 * @param {{ nombre: string, rfc: string|null, email: string|null, telefono: string|null, dictaminada?: boolean, transporte?: boolean }} datos - Ya validados.
 * @param {number} usuarioId - Contador que lo da de alta.
 * @returns {Promise<Object>} El cliente creado (forma de `buscarDelCatalogo`).
 * @throws {Error} RFC_REPETIDO o NOMBRE_REPETIDO.
 */
async function crearEnCartera(datos, usuarioId) {
  await exigirRfcLibre(datos.rfc, 0);
  return crearConClaveAutomatica(datos, [usuarioId]);
}

/**
 * Edita nombre, RFC, correo y teléfono de un cliente de la cartera alcanzable por la persona (misma regla que
 * `condicionDeElegibles`, sin filtrar por «activo»). No toca clave, estado, contadores ni `provisional`.
 * @param {number} id - Id del cliente.
 * @param {{ nombre?: string, rfc?: string|null, email?: string|null, telefono?: string|null, dictaminada?: boolean, transporte?: boolean }} cambios - Ya validados.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @returns {Promise<Object|null>} El cliente actualizado, o null si no está en su cartera.
 * @throws {Error} RFC_REPETIDO o NOMBRE_REPETIDO.
 */
async function actualizarDeCartera(id, cambios, usuario) {
  const condicion = condicionDeElegibles(usuario);
  const alcanzable = await query(`SELECT 1 FROM clientes WHERE id = ? AND ${condicion.sql}`, [id, ...condicion.params]);
  if (alcanzable.length === 0) return null;
  if (cambios.rfc !== undefined) await exigirRfcLibre(cambios.rfc, id);
  return actualizarEnCatalogo(id, cambios);
}

/**
 * Cartera propia: todos los clientes donde la cuenta es contador (activos e inactivos), por nombre.
 * Con `detalle` agrega los datos que edita el diálogo de la cartera (rebanada 100): RFC, correo, teléfono,
 * si es provisional y si lo llevan otros contadores. Con `incluirDeMiContador` (auxiliar con permiso) suma los
 * clientes de los contadores a los que apoya, marcados `es_de_mi_contador` cuando el vínculo no es suyo.
 * @param {number} usuarioId - Cuenta que consulta.
 * @param {{ detalle?: boolean, incluirDeMiContador?: boolean }} [opciones]
 * @returns {Promise<Array<Object>>}
 */
async function listarCartera(usuarioId, { detalle = false, incluirDeMiContador = false } = {}) {
  if (!detalle) {
    const filas = await query(
      `SELECT id, clave, nombre, activo FROM clientes WHERE ${ES_CONTADOR_DEL_CLIENTE} ORDER BY nombre ASC, id ASC`,
      [usuarioId]
    );
    return filas.map((fila) => ({ id: fila.id, clave: fila.clave, nombre: fila.nombre, activo: Boolean(fila.activo) }));
  }
  const condicion = incluirDeMiContador ? condicionDeElegibles({ id: usuarioId, rol: 'auxiliar' }) : null;
  const filas = await query(
    `SELECT id, clave, nombre, activo, rfc, email, telefono, responsable, dictaminada, transporte, tipo_persona, anual_mes, anual_dia, provisional,
            EXISTS (SELECT 1 FROM cliente_contador otro WHERE otro.cliente_id = clientes.id AND otro.usuario_id <> ?) AS otros_contadores,
            NOT ${ES_CONTADOR_DEL_CLIENTE} AS es_de_mi_contador
     FROM clientes WHERE ${condicion ? condicion.sql : ES_CONTADOR_DEL_CLIENTE} ORDER BY nombre ASC, id ASC`,
    condicion ? [usuarioId, usuarioId, ...condicion.params] : [usuarioId, usuarioId, usuarioId]
  );
  const contactos = await contactosDe(filas.map((fila) => fila.id));
  return filas.map((fila) => ({
    id: fila.id,
    clave: fila.clave,
    nombre: fila.nombre,
    activo: Boolean(fila.activo),
    rfc: fila.rfc,
    email: fila.email,
    telefono: fila.telefono,
    responsable: fila.responsable,
    dictaminada: Boolean(fila.dictaminada),
    transporte: Boolean(fila.transporte),
    tipo_persona: fila.tipo_persona,
    entrega_anual: entregaAnualDe(fila),
    contactos: contactos.get(fila.id),
    provisional: Boolean(fila.provisional),
    otros_contadores: Boolean(fila.otros_contadores),
    ...(incluirDeMiContador ? { es_de_mi_contador: Boolean(fila.es_de_mi_contador) } : {}),
  }));
}

/**
 * Busca clientes activos del catálogo por nombre o clave (sin distinguir acentos ni mayúsculas, por la
 * colación de la tabla) y marca cuáles ya están en la cartera de la cuenta.
 * @param {number} usuarioId - Cuenta que consulta.
 * @param {string} texto - Texto buscado (puede ir vacío).
 * @param {number|null} limite - Máximo de resultados (ya validado, entero de 1 a 50); null = sin límite.
 * @returns {Promise<Array<{ id: number, clave: string|null, nombre: string, rfc: string|null, vinculado: boolean }>>}
 */
async function buscarParaCartera(usuarioId, texto, limite) {
  const patron = `%${escaparComodines(texto)}%`;
  // El límite es un entero que ya validó el controlador, por eso va en el texto y no como parámetro.
  const tope = limite === null ? '' : `LIMIT ${Number(limite)}`;
  const filas = await query(
    `SELECT clientes.id, clientes.clave, clientes.nombre, clientes.rfc, ${ES_CONTADOR_DEL_CLIENTE} AS vinculado
     FROM clientes
     WHERE clientes.activo = 1 AND (clientes.nombre LIKE ? OR clientes.clave LIKE ?)
     ORDER BY clientes.nombre ASC, clientes.id ASC
     ${tope}`,
    [usuarioId, patron, patron]
  );
  return filas.map((fila) => ({
    id: fila.id,
    clave: fila.clave,
    nombre: fila.nombre,
    rfc: fila.rfc ?? null,
    vinculado: Boolean(fila.vinculado),
  }));
}

/**
 * Vincula a la cuenta como contador de cada cliente, todo o nada en una transacción. Los clientes se
 * bloquean en orden de id; si alguno no existe o está inactivo no se vincula ninguno. Quien ya era
 * contador de uno no cambia (se cuenta en `yaEstaban`).
 * @param {number} usuarioId - Cuenta que se vincula.
 * @param {number[]} clienteIds - Ids sin repetir (ya validados).
 * @returns {Promise<{ vinculados: number, yaEstaban: number }>}
 * @throws {Error} Con `codigo` CLIENTES_NO_VALIDOS si alguno no existe o está inactivo.
 */
async function vincularACartera(usuarioId, clienteIds) {
  return conTransaccion(async (ejecutar) => {
    const marcas = clienteIds.map(() => '?').join(', ');
    const filas = await ejecutar(
      `SELECT id, activo FROM clientes WHERE id IN (${marcas}) ORDER BY id FOR UPDATE`,
      clienteIds
    );
    if (filas.length !== clienteIds.length || filas.some((fila) => !fila.activo)) {
      const error = new Error('hay clientes que no existen o están inactivos');
      error.codigo = 'CLIENTES_NO_VALIDOS';
      throw error;
    }
    const previos = await ejecutar(
      `SELECT cliente_id FROM cliente_contador WHERE usuario_id = ? AND cliente_id IN (${marcas})`,
      [usuarioId, ...clienteIds]
    );
    const yaVinculados = new Set(previos.map((fila) => Number(fila.cliente_id)));
    const nuevos = clienteIds.filter((id) => !yaVinculados.has(id));
    for (const id of nuevos) await agregarContador(id, usuarioId, ejecutar);
    return { vinculados: nuevos.length, yaEstaban: yaVinculados.size };
  });
}

/**
 * Quita solo el vínculo de la cuenta con el cliente; el cliente no se borra ni se desactiva.
 * @param {number} usuarioId - Cuenta que se desvincula.
 * @param {number} clienteId - Id del cliente.
 * @returns {Promise<boolean>} false si el cliente no estaba en su cartera.
 */
async function desvincularDeCartera(usuarioId, clienteId) {
  return conTransaccion(async (ejecutar) => {
    const filas = await ejecutar(
      'SELECT cliente_id FROM cliente_contador WHERE cliente_id = ? AND usuario_id = ? FOR UPDATE',
      [clienteId, usuarioId]
    );
    if (filas.length === 0) return false;
    await quitarContador(clienteId, usuarioId, ejecutar);
    return true;
  });
}

/**
 * Nombre de un cliente del catálogo. Rebanada 63a: los casos, auditorías y juntas que se ligan por
 * `cliente_id` guardan además ese nombre como texto (copia), para que lo anterior siga funcionando.
 * @param {number} clienteId - Id del cliente.
 * @param {Function} [ejecutar] - `query` o la función de una transacción.
 * @returns {Promise<string>} El nombre.
 * @throws {Error} Con `code: 'CLIENTE_INEXISTENTE'` si el cliente no existe.
 */
async function nombreDe(clienteId, ejecutar = query) {
  const filas = await ejecutar('SELECT nombre FROM clientes WHERE id = ?', [clienteId]);
  if (filas.length === 0) {
    const error = new Error('El cliente no existe en el catálogo.');
    error.code = 'CLIENTE_INEXISTENTE';
    throw error;
  }
  return filas[0].nombre;
}

/**
 * Condición SQL (sobre la tabla `clientes`, sin alias) que dice qué clientes puede elegir quien hace la petición
 * para ligarlos a un caso, auditoría o junta. Es la regla única de elegibilidad por rol (rebanadas 63b-1 y
 * 63b-2): la usan tanto `validarClienteElegible` como `listarElegibles`, para que la lista y la validación
 * nunca discrepen. Administrador y recepcionista: cualquiera; contador: su cartera (`cliente_contador`);
 * auxiliar: su cartera o la del contador al que apoya (`contador_auxiliar`); otro rol: ninguno.
 * No incluye el filtro de «activo»: eso lo pide cada consulta.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @returns {{ sql: string, params: Array<number> }} Fragmento listo para un `AND` y sus parámetros.
 */
function condicionDeElegibles(usuario) {
  const usuarioId = Number(usuario.id);
  if (usuario.rol === 'administrador' || usuario.rol === 'recepcionista') return { sql: '1 = 1', params: [] };
  if (usuario.rol === 'contador') {
    return { sql: ES_CONTADOR_DEL_CLIENTE, params: [usuarioId] };
  }
  if (usuario.rol === 'auxiliar') {
    return {
      sql: `EXISTS (SELECT 1 FROM cliente_contador cc WHERE cc.cliente_id = clientes.id
              AND (cc.usuario_id = ? OR cc.usuario_id IN (SELECT contador_id FROM contador_auxiliar WHERE auxiliar_id = ?)))`,
      params: [usuarioId, usuarioId],
    };
  }
  return { sql: '1 = 0', params: [] };
}

/**
 * Decide si quien hace la petición puede ligar un cliente del catálogo a un caso, auditoría o junta
 * (rebanada 63b-1). El cliente debe venir como entero positivo, existir y estar activo, y cumplir
 * `condicionDeElegibles` según el rol.
 * @param {*} valor - Lo que llegó como `cliente_id`.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @param {Function} [ejecutar] - `query` o la función de una transacción.
 * @returns {Promise<{ valor: number, nombre: string }|{ error: { mensaje: string } }>} El cliente elegible o el
 *   error en tres partes (sobre `cliente`) listo para responder 400.
 */
async function validarClienteElegible(valor, usuario, ejecutar = query) {
  if (!Number.isSafeInteger(valor) || valor <= 0) {
    return { error: buildError('Dato inválido', 'cliente', 'Elige un cliente del catálogo') };
  }
  const filas = await ejecutar('SELECT nombre, activo FROM clientes WHERE id = ?', [valor]);
  if (filas.length === 0 || !filas[0].activo) {
    return { error: buildError('El cliente no está disponible', 'cliente', 'Elige un cliente activo del catálogo') };
  }
  const condicion = condicionDeElegibles(usuario);
  const enSuCartera = await ejecutar(`SELECT 1 FROM clientes WHERE id = ? AND ${condicion.sql}`, [valor, ...condicion.params]);
  if (enSuCartera.length === 0) {
    return { error: buildError('Ese cliente no está en tu cartera', 'cliente', 'Vincúlalo en Mi perfil o elige otro') };
  }
  return { valor, nombre: filas[0].nombre };
}

/**
 * Clientes activos que quien hace la petición puede elegir para un caso, auditoría o junta (rebanada 63b-2),
 * con la misma regla que `validarClienteElegible`. La búsqueda por nombre o clave no distingue mayúsculas ni
 * acentos (colación de la tabla).
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @param {string} texto - Texto buscado (puede ir vacío).
 * @param {number} limite - Máximo de resultados (ya validado por el controlador).
 * @returns {Promise<Array<{ id: number, clave: string|null, nombre: string }>>}
 */
async function listarElegibles(usuario, texto, limite) {
  const condicion = condicionDeElegibles(usuario);
  const patron = `%${escaparComodines(texto)}%`;
  // El límite es un entero que ya validó el controlador, por eso va en el texto y no como parámetro.
  const filas = await query(
    `SELECT id, clave, nombre FROM clientes
     WHERE activo = 1 AND ${condicion.sql} AND (nombre LIKE ? OR clave LIKE ?)
     ORDER BY nombre ASC, id ASC
     LIMIT ${Number(limite)}`,
    [...condicion.params, patron, patron]
  );
  return filas.map((fila) => ({ id: fila.id, clave: fila.clave, nombre: fila.nombre }));
}

// Palabras que no ayudan a reconocer a un cliente (artículos y tipos de sociedad).
const PALABRAS_SIN_PESO = new Set(['del', 'las', 'los', 'cv', 'sapi', 'sas']);
const MAX_SUGERENCIAS = 3;
// El catálogo completo cabe de sobra (cientos de clientes); este tope solo evita una lectura sin fin.
const MAX_CLIENTES_PARA_SUGERIR = 5000;

/**
 * Palabras de un texto de cliente para compararlo: sin acentos, en minúsculas, de 3 letras o más y sin
 * artículos ni tipos de sociedad. Misma idea que `claveDeCliente` del frontend, pero por palabras.
 * @param {*} texto - Nombre escrito a mano o del catálogo.
 * @returns {Array<string>} Palabras sin repetir.
 */
function palabrasDeCliente(texto) {
  const palabras = String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((palabra) => palabra.length >= 3 && !PALABRAS_SIN_PESO.has(palabra));
  return [...new Set(palabras)];
}

/**
 * Hasta tres clientes que se parecen a un texto: igual, o con al menos la mitad de las palabras del más corto
 * en común. Primero el que más palabras comparte.
 * @param {string} texto - Texto escrito a mano en el caso o la auditoría.
 * @param {Array<{ id: number, clave: string|null, nombre: string }>} elegibles - Clientes que la persona puede elegir.
 * @returns {Array<{ id: number, clave: string|null, nombre: string }>}
 */
function sugerirClientes(texto, elegibles) {
  const buscadas = palabrasDeCliente(texto);
  if (buscadas.length === 0) return [];
  const clave = buscadas.join(' ');
  const puntuados = [];
  for (const cliente of elegibles) {
    const propias = palabrasDeCliente(cliente.nombre);
    const compartidas = propias.filter((palabra) => buscadas.includes(palabra)).length;
    if (compartidas === 0) continue;
    const mitad = Math.min(buscadas.length, propias.length) / 2;
    if (compartidas < mitad) continue;
    const exacto = propias.join(' ') === clave;
    puntuados.push({ cliente, puntos: (exacto ? 1000 : 0) + compartidas * 10 + compartidas / propias.length });
  }
  puntuados.sort((a, b) => b.puntos - a.puntos || a.cliente.nombre.localeCompare(b.cliente.nombre, 'es'));
  return puntuados.slice(0, MAX_SUGERENCIAS).map(({ cliente }) => cliente);
}

/**
 * Agrega a cada fila (con su texto en `cliente`) las sugerencias entre los clientes que quien consulta puede
 * elegir (rebanada 63c). Lee la lista de elegibles una sola vez.
 * @param {{ id: number|string, rol: string }} usuario - `req.user`.
 * @param {Array<{ cliente: string }>} filas - Casos o auditorías sin `cliente_id`.
 * @returns {Promise<Array<Object>>} Las mismas filas con `sugerencias`.
 */
async function agregarSugerencias(usuario, filas) {
  if (filas.length === 0) return [];
  const elegibles = await listarElegibles(usuario, '', MAX_CLIENTES_PARA_SUGERIR);
  return filas.map((fila) => ({ ...fila, sugerencias: sugerirClientes(fila.cliente, elegibles) }));
}

module.exports = {
  agregarObligacionesDeTransporte,
  crearProvisional,
  validarClienteElegible,
  listarElegibles,
  agregarSugerencias,
  sugerirClientes,
  nombreDe,
  listarCartera,
  buscarParaCartera,
  vincularACartera,
  desvincularDeCartera,
  listarDeUsuario,
  listarTodos,
  buscarDeUsuario,
  buscarDelCatalogo,
  crearEnCatalogo,
  crearConClaveAutomatica,
  actualizarEnCatalogo,
  crearEnCartera,
  actualizarDeCartera,
  condicionDeElegibles,
};
