/**
 * Rebanada 56e: deja el catálogo de clientes con los nombres que hay en la carpeta de papelería de
 * recepción. El usuario confirmó que esos son los únicos clientes vigentes: las variantes de cada
 * nombre se fusionan en una sola fila y el resto del catálogo se desactiva (no se borra).
 *
 * Uso:  node src/utils/consolidarClientesRepetidos.js            (vista previa, no escribe)
 *       node src/utils/consolidarClientesRepetidos.js --aplicar  (pide confirmación por grupo y,
 *                                                                aparte, para desactivar a los ajenos)
 *
 * Nunca borra un cliente que no esté en el plan: los ajenos solo pasan a `activo = 0`, para no
 * perder las referencias históricas.
 */

const { query, pool, conTransaccion } = require('../config/db');
const { normalizarRazonSocial } = require('./importarDocumentos');

/** Nombres de las carpetas de `##RECEPCION DE PAPELERIA_CLIENTES`, sin el prefijo numérico. */
const NOMBRES_CANONICOS = [
  'ACME TRANSLOGISTICS SA DE CV',
  'BURGOS PLUS GASOLINERAS SA DE CV',
  'STAY FIT SA DE CV',
];

/**
 * Arma el plan sin tocar la base. Un grupo entra en el plan solo si tiene variantes que fusionar o
 * si el cliente elegido aún necesita cambiar de nombre o reactivarse; así correrlo dos veces no propone nada.
 * @param {Array<Object>} clientes - Filas con id, nombre, activo, creado_en, clave y con_documentos.
 * @param {string[]} [canonicos] - Nombres válidos (por omisión, los de la carpeta).
 * @returns {{grupos: Array<Object>, desactivar: Array<Object>}}
 */
function planificarConsolidacion(clientes, canonicos = NOMBRES_CANONICOS) {
  const porNormalizado = new Map();
  for (const nombre of canonicos) {
    const normalizado = normalizarRazonSocial(nombre);
    if (normalizado && !porNormalizado.has(normalizado)) porNormalizado.set(normalizado, nombre);
  }

  const agrupados = new Map();
  const desactivar = [];
  for (const cliente of clientes) {
    const normalizado = normalizarRazonSocial(cliente.nombre);
    if (!porNormalizado.has(normalizado)) {
      if (Number(cliente.activo) === 1) desactivar.push(cliente);
      continue;
    }
    if (!agrupados.has(normalizado)) agrupados.set(normalizado, []);
    agrupados.get(normalizado).push(cliente);
  }

  const grupos = [];
  for (const [normalizado, miembros] of agrupados) {
    const canonico = porNormalizado.get(normalizado);
    const exactos = miembros.filter((m) => m.nombre === canonico);
    const conservar = exactos.length
      ? exactos[0]
      : [...miembros].sort(
          (a, b) =>
            Number(b.con_documentos || 0) - Number(a.con_documentos || 0) ||
            (b.clave ? 1 : 0) - (a.clave ? 1 : 0) ||
            new Date(a.creado_en) - new Date(b.creado_en) ||
            a.id - b.id
        )[0];
    const fusionar = miembros.filter((m) => m.id !== conservar.id).sort((a, b) => a.id - b.id);
    const necesitaCambio = conservar.nombre !== canonico || Number(conservar.activo) !== 1;
    if (fusionar.length === 0 && !necesitaCambio) continue;
    grupos.push({ canonico, conservar, fusionar });
  }
  return { grupos, desactivar };
}

/** Pregunta por grupo en la consola; devuelve true solo si el usuario escribe «si». */
async function confirmarPorConsola(grupo) {
  const { createInterface } = require('node:readline/promises');
  const interfaz = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const respuesta = await interfaz.question(
      `Consolidar "${grupo.canonico}" (se conserva el id ${grupo.conservar.id}, se fusionan ${
        grupo.fusionar.length
      }) - escribe "si" para continuar: `
    );
    return respuesta.trim().toLowerCase() === 'si';
  } finally {
    interfaz.close();
  }
}

/** Pregunta una sola vez por la desactivación de los clientes ajenos; true solo si escribe «si». */
async function confirmarDesactivarPorConsola(clientes) {
  const { createInterface } = require('node:readline/promises');
  const interfaz = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const lista = clientes.map((cliente) => `  - ${cliente.id}: ${cliente.nombre}`).join('\n');
    const respuesta = await interfaz.question(
      `Se desactivarán ${clientes.length} clientes que no están en la lista de carpetas:\n${lista}\n` +
        'Escribe "si" para desactivarlos: '
    );
    return respuesta.trim().toLowerCase() === 'si';
  } finally {
    interfaz.close();
  }
}

/** Mueve a la fila conservada lo que apuntaba a la fila que se fusiona. */
async function moverReferencias(ejec, destinoId, fuenteId, nombreFuente, nombreCanonico) {
  await ejec(
    `INSERT IGNORE INTO cliente_contador (cliente_id, usuario_id, asignado_en)
     SELECT ?, usuario_id, asignado_en FROM cliente_contador WHERE cliente_id = ?`,
    [destinoId, fuenteId]
  );
  await ejec('DELETE FROM cliente_contador WHERE cliente_id = ?', [fuenteId]);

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

  for (const tabla of ['registros_tiempo', 'documentos', 'cliente_doc_requeridos']) {
    await ejec(`UPDATE ${tabla} SET cliente_id = ? WHERE cliente_id = ?`, [destinoId, fuenteId]);
  }
  await ejec('UPDATE casos SET cliente = ? WHERE LOWER(cliente) = LOWER(?)', [nombreCanonico, nombreFuente]);
  await ejec('UPDATE auditorias SET Cliente = ? WHERE LOWER(Cliente) = LOWER(?)', [nombreCanonico, nombreFuente]);

  const [datosFuente] = await ejec(
    'SELECT clave, rfc, email, telefono FROM clientes WHERE id = ?',
    [fuenteId]
  );
  await ejec('DELETE FROM clientes WHERE id = ?', [fuenteId]);
  // Los datos de contacto de la variante no se pierden: se copian solo donde el conservado los tiene
  // vacíos. Va después del borrado para no chocar con los índices únicos (clave).
  if (datosFuente) {
    await ejec(
      `UPDATE clientes SET
         clave = COALESCE(NULLIF(clave, ''), NULLIF(?, '')),
         rfc = COALESCE(NULLIF(rfc, ''), NULLIF(?, '')),
         email = COALESCE(NULLIF(email, ''), NULLIF(?, '')),
         telefono = COALESCE(NULLIF(telefono, ''), NULLIF(?, ''))
       WHERE id = ?`,
      [
        datosFuente.clave ?? '',
        datosFuente.rfc ?? '',
        datosFuente.email ?? '',
        datosFuente.telefono ?? '',
        destinoId,
      ]
    );
  }
}

/**
 * Calcula el plan y, si `aplicar` es true, pide aprobación por grupo y ejecuta la consolidación en una
 * sola transacción. `aprobar` se inyecta en las pruebas; en la consola se pregunta grupo por grupo.
 * @param {number[]} [limitarA] - Si se da, solo se consideran estos ids de cliente (las pruebas lo usan
 *   para no tocar el catálogo; en producción permite aprobar un grupo a la vez).
 * @returns {Promise<Object>} El plan ejecutado (los grupos que el usuario aprobó).
 */
async function consolidarClientes({
  canonicos = NOMBRES_CANONICOS,
  aplicar = false,
  aprobar,
  aprobarDesactivar,
  ejecutar,
  limitarA,
} = {}) {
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

  const aprobados = [];
  for (const grupo of plan.grupos) {
    const respuesta = aprobar ? await aprobar(grupo) : await confirmarPorConsola(grupo);
    if (respuesta) aprobados.push(grupo);
  }

  // La desactivación de los clientes ajenos se aprueba aparte: aprobar los grupos no la autoriza.
  let desactivarAprobados = [];
  if (plan.desactivar.length > 0) {
    const decidir = aprobarDesactivar || confirmarDesactivarPorConsola;
    if (await decidir(plan.desactivar)) desactivarAprobados = plan.desactivar;
  }

  await conTransaccion(async (ejec) => {
    for (const grupo of aprobados) {
      const destinoId = grupo.conservar.id;
      // Primero se fusionan y borran las variantes: así el renombrado no choca con `uq_clientes_nombre`
      // (su colación no distingue mayúsculas, y una variante en minúsculas aún existiría).
      for (const fuente of grupo.fusionar) {
        await moverReferencias(ejec, destinoId, fuente.id, fuente.nombre, grupo.canonico);
      }
      await ejec('UPDATE clientes SET nombre = ?, activo = 1 WHERE id = ?', [grupo.canonico, destinoId]);
      // Los casos y auditorías se ligan al cliente por texto: al renombrar al conservado también
      // se reescribe el nombre que tenía antes.
      if (grupo.conservar.nombre !== grupo.canonico) {
        await ejec('UPDATE casos SET cliente = ? WHERE LOWER(cliente) = LOWER(?)', [
          grupo.canonico,
          grupo.conservar.nombre,
        ]);
        await ejec('UPDATE auditorias SET Cliente = ? WHERE LOWER(Cliente) = LOWER(?)', [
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
      await ejec('UPDATE clientes SET activo = 0 WHERE id = ?', [cliente.id]);
    }
  });

  return { ...plan, grupos: aprobados, desactivar: desactivarAprobados };
}

async function main() {
  require('dotenv').config();
  const aplicar = process.argv.includes('--aplicar');
  const plan = await consolidarClientes({ aplicar });
  console.log(JSON.stringify(plan, null, 2));
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}

module.exports = { NOMBRES_CANONICOS, planificarConsolidacion, consolidarClientes };
