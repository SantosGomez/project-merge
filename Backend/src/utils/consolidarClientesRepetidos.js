/**
 * Rebanada 56e: deja el catálogo de clientes con los nombres que hay en la carpeta de papelería de
 * recepción. El usuario confirmó que esos son los únicos clientes vigentes: las variantes de cada
 * nombre se fusionan en una sola fila y el resto del catálogo se desactiva (no se borra).
 *
 * Uso:  node src/utils/consolidarClientesRepetidos.js            (vista previa, no escribe)
 *       node src/utils/consolidarClientesRepetidos.js --aplicar  (pide confirmación por grupo y,
 *                                                                aparte, para desactivar a los ajenos;
 *                                                                exige --todo-el-catalogo)
 *       --permitir-faltantes: aplica aunque un nombre de la lista no exista en el catálogo.
 *
 * Nunca borra un cliente que no esté en el plan: los ajenos solo pasan a `activo = 0`, para no
 * perder las referencias históricas.
 */

const { query, pool, conTransaccion } = require('../config/db');
const { normalizarRazonSocial } = require('./importarDocumentos');
const { registrar } = require('./bitacoraSeguridad');
const { tipoDeRfc } = require('./datosCliente');
const { agregarObligacionesDeTransporte } = require('../models/ClienteModel');
const { recalcularFechasDeCliente } = require('../models/CumplimientoFechaModel');
const { normalizarRfc } = require('../models/RepseModel');

/** Nombres de las carpetas de `##RECEPCION DE PAPELERIA_CLIENTES`, sin el prefijo numérico. */
const NOMBRES_CANONICOS = [
  'ACME TRANSLOGISTICS SA DE CV',
  'BURGOS PLUS GASOLINERAS SA DE CV',
  'STAY FIT SA DE CV',
];

/**
 * Clave con la que el índice único de nombre ve dos nombres como iguales (colación sin mayúsculas ni
 * acentos y sin espacios finales). Solo sirve para detectar repetidos entre clientes ajenos.
 */
const claveDeColacion = (nombre) =>
  String(nombre ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trimEnd();

/** Elige al cliente que se queda: con documentos, activo, con clave, el más antiguo. */
function elegirConservar(miembros) {
  return [...miembros].sort(
    (a, b) =>
      Number(b.con_documentos || 0) - Number(a.con_documentos || 0) ||
      Number(b.activo) - Number(a.activo) ||
      (b.clave ? 1 : 0) - (a.clave ? 1 : 0) ||
      new Date(a.creado_en) - new Date(b.creado_en) ||
      a.id - b.id
  )[0];
}

/**
 * Arma el plan sin tocar la base. Un grupo entra en el plan solo si tiene variantes que fusionar o
 * si el cliente elegido aún necesita cambiar de nombre o reactivarse; así correrlo dos veces no propone nada.
 * Los clientes que no están en la lista también se fusionan cuando su nombre se repite (el índice único
 * `uq_clientes_nombre` no se puede crear mientras haya repetidos, estén activos o no).
 * @param {Array<Object>} clientes - Filas con id, nombre, activo, creado_en, clave y con_documentos.
 * @param {string[]} [canonicos] - Nombres válidos (por omisión, los de la carpeta).
 * @returns {{grupos: Array<Object>, desactivar: Array<Object>, faltantes: string[]}} `faltantes` son los
 *   nombres de la lista que no tienen ningún cliente en el catálogo.
 */
function planificarConsolidacion(clientes, canonicos = NOMBRES_CANONICOS) {
  const porNormalizado = new Map();
  for (const nombre of canonicos) {
    const normalizado = normalizarRazonSocial(nombre);
    if (normalizado && !porNormalizado.has(normalizado)) porNormalizado.set(normalizado, nombre);
  }

  const agrupados = new Map();
  const ajenos = [];
  for (const cliente of clientes) {
    const normalizado = normalizarRazonSocial(cliente.nombre);
    if (!porNormalizado.has(normalizado)) {
      ajenos.push(cliente);
      continue;
    }
    if (!agrupados.has(normalizado)) agrupados.set(normalizado, []);
    agrupados.get(normalizado).push(cliente);
  }

  const grupos = [];
  for (const [normalizado, miembros] of agrupados) {
    const canonico = porNormalizado.get(normalizado);
    const exactos = miembros.filter((m) => m.nombre === canonico);
    const conservar = exactos.length ? exactos[0] : elegirConservar(miembros);
    const fusionar = miembros.filter((m) => m.id !== conservar.id).sort((a, b) => a.id - b.id);
    const necesitaCambio = conservar.nombre !== canonico || Number(conservar.activo) !== 1;
    if (fusionar.length === 0 && !necesitaCambio) continue;
    grupos.push({ canonico, conservar, fusionar });
  }

  // Repetidos entre los clientes ajenos: se fusionan para que el índice único pueda crearse. Se
  // conserva su nombre y su estado; si el cliente que queda está activo, luego se desactiva.
  const ajenosPorColacion = new Map();
  for (const cliente of ajenos) {
    const clave = claveDeColacion(cliente.nombre);
    if (!ajenosPorColacion.has(clave)) ajenosPorColacion.set(clave, []);
    ajenosPorColacion.get(clave).push(cliente);
  }
  const fusionados = new Set();
  for (const miembros of ajenosPorColacion.values()) {
    if (miembros.length < 2) continue;
    const conservar = elegirConservar(miembros);
    const fusionar = miembros.filter((m) => m.id !== conservar.id).sort((a, b) => a.id - b.id);
    fusionar.forEach((cliente) => fusionados.add(cliente.id));
    grupos.push({ canonico: conservar.nombre, conservar, fusionar, ajeno: true });
  }

  const desactivar = ajenos.filter(
    (cliente) => Number(cliente.activo) === 1 && !fusionados.has(cliente.id)
  );
  const faltantes = [...porNormalizado]
    .filter(([normalizado]) => !agrupados.has(normalizado))
    .map(([, nombre]) => nombre);
  return { grupos, desactivar, faltantes };
}

/**
 * Una sola interfaz de lectura para todas las preguntas de la corrida: con una por pregunta, lo que ya
 * se escribió en el búfer se perdería si la entrada no es una terminal.
 */
function crearConsola() {
  let interfaz = null;
  return {
    preguntar: (texto) => {
      if (!interfaz) {
        const { createInterface } = require('node:readline/promises');
        interfaz = createInterface({ input: process.stdin, output: process.stdout });
      }
      return interfaz.question(texto);
    },
    cerrar: () => interfaz && interfaz.close(),
  };
}

/** Pregunta por grupo en la consola; devuelve true solo si el usuario escribe «si». */
async function confirmarPorConsola(grupo, consola) {
  const respuesta = await consola.preguntar(
    `${grupo.ajeno ? 'Fusionar repetidos de un cliente fuera de la lista' : 'Consolidar'} "${
      grupo.canonico
    }" (se conserva el id ${grupo.conservar.id}, se fusionan ${
      grupo.fusionar.length
    }) - escribe "si" para continuar: `
  );
  return respuesta.trim().toLowerCase() === 'si';
}

/**
 * Pregunta una sola vez por la desactivación de los clientes ajenos. Es la acción más amplia del
 * script, así que no basta con «si»: hay que escribir cuántos clientes se van a desactivar.
 */
async function confirmarDesactivarPorConsola(clientes, consola) {
  const lista = clientes.map((cliente) => `  - ${cliente.id}: ${cliente.nombre}`).join('\n');
  const respuesta = await consola.preguntar(
    `Se desactivarán ${clientes.length} clientes que no están en la lista de carpetas:\n${lista}\n` +
      `Para confirmar, escribe el número de clientes que se desactivan (${clientes.length}): `
  );
  return respuesta.trim() === String(clientes.length);
}

/**
 * Entre la vista previa y la escritura puede pasar mucho tiempo (preguntas por consola, otros usuarios).
 * Dentro de la transacción se bloquean los clientes del plan y se comprueba que siguen igual.
 */
async function verificarPlanVigente(ejec, grupos, desactivar) {
  const esperados = new Map();
  for (const grupo of grupos) {
    for (const cliente of [grupo.conservar, ...grupo.fusionar]) esperados.set(cliente.id, cliente);
  }
  for (const cliente of desactivar) esperados.set(cliente.id, cliente);
  const ids = [...esperados.keys()];
  if (ids.length === 0) return;
  const filas = await ejec(
    `SELECT id, nombre, activo FROM clientes WHERE id IN (${ids.map(() => '?').join(', ')}) FOR UPDATE`,
    ids
  );
  const actuales = new Map(filas.map((fila) => [Number(fila.id), fila]));
  const cambiados = ids.filter((id) => {
    const actual = actuales.get(Number(id));
    const previsto = esperados.get(id);
    return !actual || actual.nombre !== previsto.nombre || Number(actual.activo) !== Number(previsto.activo);
  });
  if (cambiados.length > 0) {
    throw new Error(
      `No se aplicó nada: el catálogo cambió desde la vista previa (clientes ${cambiados.join(', ')}). ` +
        'Se canceló para no consolidar con datos viejos. Vuelve a correr la vista previa y aprueba de nuevo.'
    );
  }
}

// Columnas de una celda de `cumplimientos` con sus fechas en texto y `capturada`: si alguien la trabajó. No basta con
// `actualizado_por`, porque queda en NULL al borrar la cuenta de quien la capturó.
const COLUMNAS_DE_CELDA = `cu.id, cu.obligacion_id, cu.periodo, cu.estado, NULLIF(cu.observaciones, '') AS observaciones,
  DATE_FORMAT(cu.fecha_limite, '%Y-%m-%d') AS fecha_limite,
  DATE_FORMAT(cu.fecha_cumplimiento, '%Y-%m-%d') AS fecha_cumplimiento,
  (cu.actualizado_por IS NOT NULL OR cu.estado <> 'pendiente' OR cu.fecha_cumplimiento IS NOT NULL
    OR COALESCE(cu.observaciones, '') <> '' OR EXISTS (
      SELECT 1 FROM cumplimientos_historial h
      WHERE h.cliente_id = cu.cliente_id AND h.obligacion_id = cu.obligacion_id AND h.periodo = cu.periodo
    )) AS capturada`;
const CAMPOS_DE_CELDA = ['estado', 'fecha_limite', 'fecha_cumplimiento', 'observaciones'];

/**
 * Rebanada 150: pasa al conservado las obligaciones, las celdas y el historial de la variante, que si no se borrarían en
 * cascada con ella. Si los dos tienen la misma obligación y mes, gana la celda capturada sobre la automática; si las dos
 * están capturadas (o ninguna), queda la del conservado. El historial de ambos se conserva siempre.
 * @returns {Promise<Object[]>} Conflictos: celdas capturadas en los dos y distintas, con la que quedó y la descartada.
 */
async function moverCumplimientos(ejec, destinoId, fuenteId) {
  await ejec(
    `INSERT IGNORE INTO cliente_obligaciones (cliente_id, obligacion_id)
     SELECT ?, obligacion_id FROM cliente_obligaciones WHERE cliente_id = ?`,
    [destinoId, fuenteId]
  );

  // Antes de mover el historial: `capturada` depende de a qué cliente pertenece.
  const leerCeldas = (clienteId) =>
    ejec(`SELECT ${COLUMNAS_DE_CELDA} FROM cumplimientos cu WHERE cu.cliente_id = ? FOR UPDATE`, [clienteId]);
  const claveDe = (celda) => `${celda.obligacion_id}|${celda.periodo}`;
  const delDestino = new Map((await leerCeldas(destinoId)).map((celda) => [claveDe(celda), celda]));
  const conflictos = [];
  for (const fuente of await leerCeldas(fuenteId)) {
    const destino = delDestino.get(claveDe(fuente));
    if (!destino) continue;
    const ganaFuente = Number(fuente.capturada) === 1 && Number(destino.capturada) !== 1;
    await ejec('DELETE FROM cumplimientos WHERE id = ?', [ganaFuente ? destino.id : fuente.id]);
    const ambasCapturadas = Number(fuente.capturada) === 1 && Number(destino.capturada) === 1;
    if (ambasCapturadas && CAMPOS_DE_CELDA.some((campo) => fuente[campo] !== destino[campo])) {
      const datosDe = (celda) => Object.fromEntries(CAMPOS_DE_CELDA.map((campo) => [campo, celda[campo]]));
      conflictos.push({
        conservar: destinoId,
        fuente: fuenteId,
        obligacion_id: fuente.obligacion_id,
        periodo: fuente.periodo,
        conservada: datosDe(destino),
        descartada: datosDe(fuente),
      });
    }
  }
  // Fusionar no es una captura: se conserva la fecha del último cambio real.
  await ejec('UPDATE cumplimientos SET cliente_id = ?, actualizado_en = actualizado_en WHERE cliente_id = ?', [destinoId, fuenteId]);
  await ejec('UPDATE cumplimientos_historial SET cliente_id = ? WHERE cliente_id = ?', [destinoId, fuenteId]);
  return conflictos;
}

/**
 * Rebanada 151: pasa al conservado el borrador de recepción de la variante. Hay uno por cliente (`clave` = `c<id>`): si los
 * dos tienen, queda el más reciente. También cambia el id de la variante dentro del contenido de los demás borradores (los de
 * grupo guardan sus empresas ahí).
 * @returns {Promise<Object[]>} Borradores descartados, con su contenido.
 */
async function moverBorradores(ejec, destinoId, fuenteId) {
  const [queda, ...sobran] = await ejec(
    `SELECT id, datos FROM documento_borradores WHERE cliente_id IN (?, ?)
     ORDER BY updated_at DESC, cliente_id = ? DESC FOR UPDATE`,
    [destinoId, fuenteId, destinoId]
  );
  for (const borrador of sobran) await ejec('DELETE FROM documento_borradores WHERE id = ?', [borrador.id]);
  // `updated_at` se conserva: la pantalla lo muestra como la fecha en que alguien guardó el borrador.
  if (queda) {
    await ejec('UPDATE documento_borradores SET cliente_id = ?, clave = ?, updated_at = updated_at WHERE id = ?', [
      destinoId,
      `c${destinoId}`,
      queda.id,
    ]);
  }
  const cambiarId = (id) => (id === fuenteId ? destinoId : id);
  for (const { id, datos: texto } of await ejec('SELECT id, datos FROM documento_borradores FOR UPDATE')) {
    const datos = leerJson(texto);
    if (!datos) continue;
    const { cliente, clientesGrupo } = datos;
    const enGrupo = Array.isArray(clientesGrupo) && clientesGrupo.includes(fuenteId);
    if (cliente !== fuenteId && !enGrupo) continue;
    if (cliente === fuenteId) datos.cliente = destinoId;
    if (enGrupo) datos.clientesGrupo = [...new Set(clientesGrupo.map(cambiarId))];
    await ejec('UPDATE documento_borradores SET datos = ?, updated_at = updated_at WHERE id = ?', [JSON.stringify(datos), id]);
  }
  return sobran.map(({ datos }) => ({ conservar: destinoId, fuente: fuenteId, datos: leerJson(datos) ?? datos }));
}

/**
 * Rebanada 189: deja en el conservado una sola fila de REPSE. El resultado del padrón es el más reciente de los consultados
 * con el RFC con que queda el cliente; «¿Requiere REPSE?» es el del conservado o, si está por definir, el de la variante.
 * @returns {Promise<boolean>} Si se descartó una marca de la variante distinta a la del conservado.
 */
async function moverRepse(ejec, destinoId, fuenteId, rfcFinal) {
  const filas = await ejec(
    `SELECT cliente_id, requiere FROM repse_registros WHERE cliente_id IN (?, ?)
     ORDER BY (resultado IS NOT NULL AND BINARY rfc_consultado = ?) DESC, consultado_en DESC, cliente_id = ? DESC FOR UPDATE`,
    [destinoId, fuenteId, normalizarRfc(rfcFinal), destinoId]
  );
  if (filas.length === 0) return false;
  const marcaDe = (id) => filas.find((fila) => fila.cliente_id === id)?.requiere ?? null;
  const propia = marcaDe(destinoId);
  const ajena = marcaDe(fuenteId);
  const [queda, sobra] = filas;
  if (sobra) await ejec('DELETE FROM repse_registros WHERE cliente_id = ?', [sobra.cliente_id]);
  await ejec('UPDATE repse_registros SET cliente_id = ?, requiere = ? WHERE cliente_id = ?', [
    destinoId,
    propia ?? ajena,
    queda.cliente_id,
  ]);
  return propia !== null && ajena !== null && propia !== ajena;
}

/**
 * Rebanada 204c: «¿Descargar opinión del IMSS?» queda en el conservado; si lo tiene por definir, toma la de la variante.
 * @returns {Promise<boolean>} Si se descartó una marca de la variante distinta a la del conservado.
 */
async function moverMarcaImss(ejec, destinoId, fuenteId) {
  return moverMarca(ejec, 'imss_clientes', 'requiere', destinoId, fuenteId);
}

/** Rebanada 208: lo mismo con «¿Descargar constancia y opinión 32-D?», donde no tener fila es «Sí»: heredar un «No» se avisa. */
async function moverMarcaSat(ejec, destinoId, fuenteId) {
  return moverMarca(ejec, 'sat_clientes', 'descargar', destinoId, fuenteId, 1);
}

/** `tabla` y `columna` son nombres fijos de este archivo. */
async function moverMarca(ejec, tabla, columna, destinoId, fuenteId, porOmision = null) {
  const filas = await ejec(`SELECT cliente_id, ${columna} AS marca FROM ${tabla} WHERE cliente_id IN (?, ?) FOR UPDATE`, [destinoId, fuenteId]);
  const marcaDe = (id) => filas.find((fila) => fila.cliente_id === id)?.marca ?? null;
  const propia = marcaDe(destinoId);
  const ajena = marcaDe(fuenteId);
  await ejec(`DELETE FROM ${tabla} WHERE cliente_id = ?`, [fuenteId]);
  if (propia === null && ajena !== null) {
    await ejec(`INSERT INTO ${tabla} (cliente_id, ${columna}) VALUES (?, ?) ON DUPLICATE KEY UPDATE ${columna} = VALUES(${columna})`, [
      destinoId,
      ajena,
    ]);
  }
  const antes = propia ?? porOmision;
  return antes !== null && ajena !== null && antes !== ajena;
}

/** @returns {Object|null} El objeto del texto JSON, o null si no se puede leer. */
function leerJson(texto) {
  try {
    const datos = JSON.parse(texto);
    return datos && typeof datos === 'object' ? datos : null;
  } catch {
    return null;
  }
}

/**
 * Mueve a la fila conservada lo que apuntaba a la fila que se fusiona.
 * @returns {Promise<{ campos: string[], conflictos: Object[], borradores: Object[] }>} `campos`: los de contacto, el grupo y la marca de REPSE
 *   de la variante que se descartaron porque el conservado ya tenía otro valor; `conflictos`: ver `moverCumplimientos`;
 *   `borradores`: ver `moverBorradores`. Se avisan al terminar.
 */
async function moverReferencias(ejec, destinoId, fuenteId, nombreFuente, nombreCanonico) {
  await ejec(
    `INSERT INTO cliente_contador (cliente_id, usuario_id, asignado_en)
     SELECT ?, o.usuario_id, o.asignado_en
     FROM (SELECT usuario_id, asignado_en FROM cliente_contador WHERE cliente_id = ?) o
     ON DUPLICATE KEY UPDATE asignado_en = LEAST(cliente_contador.asignado_en, o.asignado_en)`,
    [destinoId, fuenteId]
  );
  await ejec('DELETE FROM cliente_contador WHERE cliente_id = ?', [fuenteId]);

  // La clave de `cartera_actividad` es (cliente_id, tipo_id): si el cliente conservado ya tiene ese tipo
  // con otro contador, el IGNORE descartaría en silencio al contador de la variante. Se aborta mejor.
  const choques = await ejec(
    `SELECT o.tipo_id, o.usuario_id AS usuario_fuente, d.usuario_id AS usuario_destino
     FROM cartera_actividad o
     JOIN cartera_actividad d ON d.cliente_id = ? AND d.tipo_id = o.tipo_id
     WHERE o.cliente_id = ? AND o.usuario_id <> d.usuario_id`,
    [destinoId, fuenteId]
  );
  if (choques.length > 0) {
    const detalle = choques
      .map((c) => `tipo ${c.tipo_id}: contadores ${c.usuario_destino} y ${c.usuario_fuente}`)
      .join('; ');
    throw new Error(
      `No se consolidó "${nombreFuente}" en el cliente ${destinoId}: lleva la misma actividad con otro contador (${detalle}). ` +
        'No se cambió nada. Deja un solo contador por actividad en uno de los dos clientes y vuelve a correr el script.'
    );
  }
  await ejec(
    `INSERT IGNORE INTO cartera_actividad (usuario_id, cliente_id, tipo_id, creado_en)
     SELECT usuario_id, ?, tipo_id, creado_en FROM cartera_actividad WHERE cliente_id = ?`,
    [destinoId, fuenteId]
  );
  await ejec('DELETE FROM cartera_actividad WHERE cliente_id = ?', [fuenteId]);

  // `actividades_mes` tiene única (cliente_id, tipo_id, mes). Si el cliente conservado ya tiene la
  // misma actividad, se descarta el duplicado; antes se le pasa el estado más avanzado para no perder
  // que la actividad de la variante ya estaba hecha.
  const actividades = await ejec(
    'SELECT id, tipo_id, mes, estado, hecha_en FROM actividades_mes WHERE cliente_id = ?',
    [fuenteId]
  );
  for (const actividad of actividades) {
    await ejec(
      `UPDATE actividades_mes SET estado = ?, hecha_en = ?
       WHERE cliente_id = ? AND tipo_id = ? AND mes = ? AND estado = 'pendiente' AND ? = 'hecha'`,
      [actividad.estado, actividad.hecha_en, destinoId, actividad.tipo_id, actividad.mes, actividad.estado]
    );
    await ejec('UPDATE IGNORE actividades_mes SET cliente_id = ? WHERE id = ?', [destinoId, actividad.id]);
  }
  await ejec('DELETE FROM actividades_mes WHERE cliente_id = ?', [fuenteId]);

  for (const tabla of ['registros_tiempo', 'documentos', 'cliente_doc_requeridos', 'honorarios']) {
    await ejec(`UPDATE ${tabla} SET cliente_id = ? WHERE cliente_id = ?`, [destinoId, fuenteId]);
  }
  for (const tabla of ['proyectos', 'sat_revisiones']) {
    await ejec(`UPDATE ${tabla} SET cliente_id = ?, actualizado_en = actualizado_en WHERE cliente_id = ?`, [destinoId, fuenteId]);
  }
  await ejec('UPDATE sat_solicitudes_efirma SET cliente_id = ? WHERE cliente_id = ?', [destinoId, fuenteId]);
  await ejec('UPDATE imss_opiniones SET cliente_id = ? WHERE cliente_id = ?', [destinoId, fuenteId]);
  // Rebanada 201: accesos a portales. El repetido no se mueve: queda sin cliente y el motor borra su copia.
  await ejec('UPDATE IGNORE cliente_accesos SET cliente_id = ? WHERE cliente_id = ?', [destinoId, fuenteId]);
  const borradores = await moverBorradores(ejec, destinoId, fuenteId);

  const leerDatos = async (id) =>
    (await ejec('SELECT clave, rfc, email, telefono, responsable, dictaminada, transporte, grupo_id, tipo_persona, anual_mes, anual_dia FROM clientes WHERE id = ?', [id]))[0];
  const datosDestino = await leerDatos(destinoId);
  const datosFuente = await leerDatos(fuenteId);
  // Rebanada 151: el RFC y «dictaminada» con los que queda el conservado deciden la fecha límite de sus celdas automáticas.
  // Se corrigen antes de moverlas, mientras se sabe con qué datos se calculó cada una.
  if (datosDestino && datosFuente) {
    // Rebanada 171: gana la entrega anual del conservado; si es mensual, hereda la de la variante.
    const anual = datosDestino.anual_mes ? datosDestino : datosFuente;
    const final = {
      rfc: datosDestino.rfc || datosFuente.rfc,
      dictaminada: Math.max(datosDestino.dictaminada, datosFuente.dictaminada),
      anual_mes: anual.anual_mes,
      anual_dia: anual.anual_dia,
    };
    await recalcularFechasDeCliente(ejec, destinoId, datosDestino, final);
    await recalcularFechasDeCliente(ejec, fuenteId, datosFuente, final);
  }
  // Rebanada 172: el conservado recibe los contactos adicionales que no tenga ya.
  await ejec(
    `INSERT IGNORE INTO cliente_contactos (cliente_id, tipo, valor, nombre, recibe_avisos, orden)
     SELECT ?, tipo, valor, nombre, recibe_avisos, orden + 10 FROM cliente_contactos WHERE cliente_id = ?`,
    [destinoId, fuenteId]
  );
  const conflictos = await moverCumplimientos(ejec, destinoId, fuenteId);
  const marcaImssDescartada = await moverMarcaImss(ejec, destinoId, fuenteId);
  const marcaSatDescartada = await moverMarcaSat(ejec, destinoId, fuenteId);
  const marcaRepseDescartada = await moverRepse(ejec, destinoId, fuenteId, datosDestino?.rfc || datosFuente?.rfc);
  // Rebanada 63d: lo ligado por `cliente_id` se mueve por id (con la copia del nombre al día); el texto solo
  // se reescribe en las filas sin ligar, que aún se relacionan con el cliente por nombre.
  await ejec('UPDATE casos SET cliente_id = ?, cliente = ? WHERE cliente_id = ?', [destinoId, nombreCanonico, fuenteId]);
  await ejec('UPDATE auditorias SET cliente_id = ?, Cliente = ? WHERE cliente_id = ?', [destinoId, nombreCanonico, fuenteId]);
  await ejec('UPDATE juntas SET cliente_id = ?, cliente = ? WHERE cliente_id = ?', [destinoId, nombreCanonico, fuenteId]);
  await ejec('UPDATE casos SET cliente = ? WHERE cliente_id IS NULL AND LOWER(cliente) = LOWER(?)', [nombreCanonico, nombreFuente]);
  await ejec('UPDATE auditorias SET Cliente = ? WHERE cliente_id IS NULL AND LOWER(Cliente) = LOWER(?)', [nombreCanonico, nombreFuente]);
  await ejec('UPDATE juntas SET cliente = ? WHERE cliente_id IS NULL AND LOWER(cliente) = LOWER(?)', [nombreCanonico, nombreFuente]);

  await ejec('DELETE FROM clientes WHERE id = ?', [fuenteId]);
  // El mapa del importador debe apuntar al cliente que quedó. Pasa a «ligado»: así `--deshacer` solo
  // limpia sus datos de contacto y nunca borra a un cliente que ya existía antes de importar.
  await ejec(
    "UPDATE unificacion_mapa SET id_destino = ?, accion = 'ligado' WHERE tabla = 'clientes' AND id_destino = ?",
    [destinoId, fuenteId]
  );
  // Los datos de contacto de la variante no se pierden: se copian solo donde el conservado los tiene
  // vacíos. Va después del borrado para no chocar con los índices únicos (clave).
  if (datosFuente) {
    await ejec(
      `UPDATE clientes SET
         clave = COALESCE(NULLIF(clave, ''), NULLIF(?, '')),
         tipo_persona = COALESCE(?, tipo_persona, ?),
         anual_dia = IF(anual_mes IS NULL, ?, anual_dia),
         anual_mes = COALESCE(anual_mes, ?),
         rfc = COALESCE(NULLIF(rfc, ''), NULLIF(?, '')),
         email = COALESCE(NULLIF(email, ''), NULLIF(?, '')),
         telefono = COALESCE(NULLIF(telefono, ''), NULLIF(?, '')),
         responsable = IF(tipo_persona = 'moral', COALESCE(responsable, ?), NULL),
         dictaminada = GREATEST(dictaminada, ?),
         transporte = GREATEST(transporte, ?),
         grupo_id = COALESCE(grupo_id, ?)
       WHERE id = ?`,
      [
        datosFuente.clave ?? '',
        tipoDeRfc(datosDestino?.rfc || datosFuente.rfc),
        datosFuente.tipo_persona,
        datosFuente.anual_dia,
        datosFuente.anual_mes,
        datosFuente.rfc ?? '',
        datosFuente.email ?? '',
        datosFuente.telefono ?? '',
        datosFuente.responsable ?? null,
        datosFuente.dictaminada,
        datosFuente.transporte,
        datosFuente.grupo_id,
        destinoId,
      ]
    );
    // Con clave, un cliente provisional ya está completo en el catálogo (misma regla que `actualizarEnCatalogo`).
    if (datosFuente.clave) await ejec('UPDATE clientes SET provisional = 0 WHERE id = ?', [destinoId]);
    // Rebanada 148: si el conservado pasa a ser de transporte, recibe sus dos obligaciones.
    if (datosFuente.transporte && datosDestino && !datosDestino.transporte) await agregarObligacionesDeTransporte(ejec, destinoId);
  }
  const descartados = [];
  if (datosFuente && datosDestino) {
    for (const campo of ['clave', 'rfc', 'email', 'telefono', 'responsable', 'grupo_id', 'anual_mes']) {
      const propio = datosDestino[campo];
      const ajeno = datosFuente[campo];
      if (propio && ajeno && String(propio).toLowerCase() !== String(ajeno).toLowerCase()) {
        descartados.push(campo);
      }
    }
  }
  if (marcaRepseDescartada) descartados.push('requiere_repse');
  if (marcaImssDescartada) descartados.push('descarga_imss');
  if (marcaSatDescartada) descartados.push('descarga_sat');
  return { campos: descartados, conflictos, borradores };
}

/**
 * Calcula el plan y, si `aplicar` es true, pide aprobación por grupo y ejecuta la consolidación en una
 * sola transacción. `aprobar` se inyecta en las pruebas; en la consola se pregunta grupo por grupo.
 * @param {number[]} [limitarA] - Si se da, solo se consideran estos ids de cliente (las pruebas lo usan
 *   para no tocar el catálogo; en producción permite aprobar un grupo a la vez).
 * @param {boolean} [todoElCatalogo] - Para aplicar sin `limitarA` hay que pedirlo de forma explícita.
 * @param {boolean} [permitirFaltantes] - Para aplicar aunque algún nombre de la lista no exista en el
 *   catálogo (por omisión se aborta: sería señal de base equivocada o de un nombre mal escrito).
 * @returns {Promise<Object>} El plan ejecutado (los grupos que el usuario aprobó), `conflictos` (cumplimientos capturados
 *   que se descartaron) y `borradoresDescartados`.
 */
async function consolidarClientes({
  canonicos = NOMBRES_CANONICOS,
  aplicar = false,
  aprobar,
  aprobarDesactivar,
  ejecutar,
  limitarA,
  todoElCatalogo = false,
  permitirFaltantes = false,
} = {}) {
  if (aplicar && !Array.isArray(limitarA) && !todoElCatalogo) {
    throw new Error(
      'No se aplicó nada: falta indicar a qué clientes afecta. ' +
        'Sin una lista de ids, el script puede desactivar todo el catálogo. ' +
        'Corre la vista previa y, si el plan es correcto, vuelve a correr con --aplicar --todo-el-catalogo.'
    );
  }
  const consultar = ejecutar || query;
  let clientes = await consultar(`
    SELECT c.id, c.nombre, c.activo, c.creado_en, c.clave,
           (SELECT COUNT(*) FROM documentos d WHERE d.cliente_id = c.id) AS con_documentos
    FROM clientes c ORDER BY c.id
  `);
  if (Array.isArray(limitarA)) {
    const permitidos = new Set(limitarA.map(Number));
    clientes = clientes.filter((cliente) => permitidos.has(Number(cliente.id)));
  }
  const plan = planificarConsolidacion(clientes, canonicos);
  if (!aplicar) return plan;

  // Si ningún cliente coincide con un nombre de la lista, todo el catálogo caería en «desactivar».
  if (plan.faltantes.length > 0 && !permitirFaltantes) {
    throw new Error(
      `No se aplicó nada: no hay ningún cliente para ${plan.faltantes
        .map((nombre) => `"${nombre}"`)
        .join(', ')}. ` +
        'Puede ser una base equivocada o un nombre mal escrito. ' +
        'Revisa la vista previa; si es correcto, vuelve a correr con --permitir-faltantes.'
    );
  }

  const aprobados = [];
  let desactivarAprobados = [];
  const consola = crearConsola();
  try {
    for (const grupo of plan.grupos) {
      const respuesta = aprobar ? await aprobar(grupo) : await confirmarPorConsola(grupo, consola);
      if (respuesta) aprobados.push(grupo);
    }

    // La desactivación de los clientes ajenos se aprueba aparte: aprobar los grupos no la autoriza.
    if (plan.desactivar.length > 0) {
      const aprobada = aprobarDesactivar
        ? await aprobarDesactivar(plan.desactivar)
        : await confirmarDesactivarPorConsola(plan.desactivar, consola);
      if (aprobada) desactivarAprobados = plan.desactivar;
    }
  } finally {
    consola.cerrar();
  }

  const descartes = [];
  const conflictos = [];
  const borradoresDescartados = [];
  await conTransaccion(async (ejec) => {
    await verificarPlanVigente(ejec, aprobados, desactivarAprobados);
    for (const grupo of aprobados) {
      const destinoId = grupo.conservar.id;
      // Primero se fusionan y borran las variantes: así el renombrado no choca con `uq_clientes_nombre`
      // (su colación no distingue mayúsculas, y una variante en minúsculas aún existiría).
      for (const fuente of grupo.fusionar) {
        const movido = await moverReferencias(ejec, destinoId, fuente.id, fuente.nombre, grupo.canonico);
        const { campos } = movido;
        conflictos.push(...movido.conflictos);
        borradoresDescartados.push(...movido.borradores);
        if (campos.length > 0) descartes.push({ conservar: destinoId, fuente: fuente.id, campos });
      }
      // En los repetidos de clientes fuera de la lista el que queda conserva su nombre y su estado.
      if (!grupo.ajeno) {
        await ejec('UPDATE clientes SET nombre = ?, activo = 1 WHERE id = ?', [grupo.canonico, destinoId]);
      }
      // Al renombrar al conservado, sus filas ligadas por `cliente_id` ya le pertenecen (solo se actualiza la
      // copia del nombre) y las que siguen sin ligar se buscan por el nombre que tenía antes.
      if (!grupo.ajeno && grupo.conservar.nombre !== grupo.canonico) {
        await ejec('UPDATE casos SET cliente = ? WHERE cliente_id = ?', [grupo.canonico, destinoId]);
        await ejec('UPDATE auditorias SET Cliente = ? WHERE cliente_id = ?', [grupo.canonico, destinoId]);
        await ejec('UPDATE juntas SET cliente = ? WHERE cliente_id = ?', [grupo.canonico, destinoId]);
        await ejec('UPDATE casos SET cliente = ? WHERE cliente_id IS NULL AND LOWER(cliente) = LOWER(?)', [
          grupo.canonico,
          grupo.conservar.nombre,
        ]);
        await ejec('UPDATE auditorias SET Cliente = ? WHERE cliente_id IS NULL AND LOWER(Cliente) = LOWER(?)', [
          grupo.canonico,
          grupo.conservar.nombre,
        ]);
        await ejec('UPDATE juntas SET cliente = ? WHERE cliente_id IS NULL AND LOWER(cliente) = LOWER(?)', [
          grupo.canonico,
          grupo.conservar.nombre,
        ]);
      }
      await ejec(
        `UPDATE clientes SET usuario_id = COALESCE((
           SELECT usuario_id FROM cliente_contador WHERE cliente_id = ?
           ORDER BY asignado_en ASC, usuario_id ASC LIMIT 1
         ), usuario_id) WHERE id = ?`,
        [destinoId, destinoId]
      );
    }
    for (const cliente of desactivarAprobados) {
      await ejec('UPDATE clientes SET activo = 0 WHERE id = ? AND activo = 1', [cliente.id]);
    }
  });

  // Operación sin vuelta atrás: queda en la bitácora qué se fusionó, qué se desactivó y qué se descartó.
  for (const grupo of aprobados) {
    registrar('consolidar_clientes_grupo', null, {
      canonico: grupo.canonico,
      conservar: grupo.conservar.id,
      fusionados: grupo.fusionar.map((c) => c.id).join(','),
      ajeno: Boolean(grupo.ajeno),
    });
  }
  if (desactivarAprobados.length > 0) {
    registrar('consolidar_clientes_desactivados', null, {
      total: desactivarAprobados.length,
      ids: desactivarAprobados.map((c) => c.id).join(','),
    });
  }
  for (const descarte of descartes) {
    registrar(
      'consolidar_clientes_dato_descartado',
      null,
      { conservar: descarte.conservar, fuente: descarte.fuente, campos: descarte.campos.join(',') },
      'warn'
    );
  }
  // Sin las observaciones: son texto libre y solo salen en la consola de quien corre el script.
  for (const { conservar, fuente, obligacion_id, periodo, conservada, descartada } of conflictos) {
    registrar(
      'consolidar_clientes_cumplimiento_descartado',
      null,
      { conservar, fuente, obligacion_id, periodo, estado_conservado: conservada.estado, estado_descartado: descartada.estado },
      'warn'
    );
  }
  for (const { conservar, fuente } of borradoresDescartados) {
    registrar('consolidar_clientes_borrador_descartado', null, { conservar, fuente }, 'warn');
  }

  return { ...plan, grupos: aprobados, desactivar: desactivarAprobados, conflictos, borradoresDescartados };
}

async function main() {
  require('dotenv').config();
  const aplicar = process.argv.includes('--aplicar');
  const plan = await consolidarClientes({
    aplicar,
    todoElCatalogo: process.argv.includes('--todo-el-catalogo'),
    permitirFaltantes: process.argv.includes('--permitir-faltantes'),
  });
  console.log(JSON.stringify(plan, null, 2));
}

if (require.main === module) {
  main()
    .catch((error) => {
      registrar('consolidar_clientes_error', null, { mensaje: error.message }, 'error');
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}

module.exports = { NOMBRES_CANONICOS, planificarConsolidacion, consolidarClientes };
