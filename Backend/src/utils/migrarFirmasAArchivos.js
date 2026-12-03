// Migración única (rebanada 64): pasa las firmas de `documentos` guardadas como Base64 a
// archivos PNG dentro de la carpeta del documento (la del acuse y los adjuntos) y anota la
// ruta relativa en las columnas `firma_*_ruta`.
//
// Uso (desde Backend/):
//   node src/utils/migrarFirmasAArchivos.js              vista previa: no escribe nada
//   node src/utils/migrarFirmasAArchivos.js --aplicar    escribe los PNG, los verifica y pone la ruta
//   node src/utils/migrarFirmasAArchivos.js --deshacer   quita las rutas y los PNG que creó
//
// NUNCA vacía el Base64: eso es un paso aparte, con respaldo y permiso explícito.
// La carpeta es `CARPETA_ADJUNTOS` (o `./storage` si no está definida), igual que la API.

const fs = require('node:fs/promises');
const path = require('node:path');
const { query, pool } = require('../config/db');
const { registrar } = require('./bitacoraSeguridad');

/** Cada firma: columna Base64 de origen, columna de ruta de destino y nombre fijo del archivo. */
const FIRMAS = [
  { base64: 'firma_cliente', ruta: 'firma_cliente_ruta', archivo: 'firma-cliente.png' },
  { base64: 'firma_recep', ruta: 'firma_recep_ruta', archivo: 'firma-recepcion.png' },
  { base64: 'firma_contador_recep', ruta: 'firma_contador_recep_ruta', archivo: 'firma-entrega.png' },
  { base64: 'firma_contador', ruta: 'firma_contador_ruta', archivo: 'firma-contador.png' },
];

/** El módulo de almacenamiento es ESM (.mjs): se carga con import dinámico. */
const cargarAlmacenamiento = () => import('../modulos/documentos/logica/almacenamiento.mjs');

const carpetaPorOmision = () => process.env.CARPETA_ADJUNTOS || './storage';

const tieneTexto = (alias, columna) => `(${alias}.${columna} IS NOT NULL AND ${alias}.${columna} <> '')`;

/** Cláusula `AND d.id IN (?, ?…)` para limitar la migración a ciertos documentos (pruebas). */
const filtroIds = (ids) =>
  Array.isArray(ids) ? { sql: ` AND d.id IN (${ids.map(() => '?').join(', ') || 'NULL'})`, params: ids } : { sql: '', params: [] };

/**
 * Documentos con alguna firma que cumpla la condición dada.
 * @param {(f: object) => string} condicion - SQL de una firma (con alias `d`).
 * @param {Array<number>} [ids] - Limita a estos documentos.
 */
async function documentosCon(condicion, ids) {
  const filtro = filtroIds(ids);
  const columnas = FIRMAS.flatMap((f) => [`d.${f.base64}`, `d.${f.ruta}`]).join(', ');
  return query(
    `SELECT d.id, d.folio, d.periodo, c.clave, c.nombre AS razonSocial, ${columnas}
     FROM documentos d
     JOIN clientes c ON c.id = d.cliente_id
     WHERE (${FIRMAS.map(condicion).join(' OR ')})${filtro.sql}
     ORDER BY d.id`,
    filtro.params
  );
}

/** Ruta absoluta dentro de la carpeta base, o `null` si la ruta guardada se saldría de ella. */
function rutaSegura(carpetaBase, rutaRelativa) {
  const raiz = path.resolve(carpetaBase);
  const absoluta = path.resolve(raiz, rutaRelativa);
  return absoluta.startsWith(raiz + path.sep) ? absoluta : null;
}

/**
 * Pasa las firmas Base64 sin ruta a archivos PNG. Sin `aplicar` solo hace la vista previa.
 * @param {{ aplicar?: boolean, carpetaBase?: string, ids?: Array<number>, consola?: { log: Function } }} [opciones]
 * @returns {Promise<{ modo: string, documentos: Array<object>, migradas: number, omitidas: Array<object>, errores: Array<object> }>}
 */
async function migrarFirmas({ aplicar = false, carpetaBase = carpetaPorOmision(), ids, consola = console } = {}) {
  const { decodificarFirmaPng, buscarCarpetaCliente, segmentosCarpeta, nombreConFolio, escribirFirmas, borrarFirmas, leerArchivo } =
    await cargarAlmacenamiento();

  const filas = await documentosCon((f) => `(${tieneTexto('d', f.base64)} AND d.${f.ruta} IS NULL)`, ids);
  const resultado = { modo: aplicar ? 'aplicar' : 'vista previa', documentos: [], migradas: 0, omitidas: [], errores: [] };

  for (const fila of filas) {
    const porEscribir = [];
    for (const firma of FIRMAS) {
      if (fila[firma.ruta] !== null || !fila[firma.base64]) continue;
      const bytes = decodificarFirmaPng(fila[firma.base64]);
      if (bytes) porEscribir.push({ ...firma, bytes });
      else resultado.omitidas.push({ documentoId: fila.id, columna: firma.base64, motivo: 'No es un PNG válido o pesa demasiado' });
    }
    if (porEscribir.length === 0) continue;

    const carpetaCliente = await buscarCarpetaCliente(carpetaBase, fila.clave, fila.razonSocial);
    const datos = { carpetaCliente, periodo: fila.periodo, folio: fila.folio };
    resultado.documentos.push({
      id: fila.id,
      folio: fila.folio,
      firmas: porEscribir.map((f) => ({ columna: f.base64, destino: path.join(...segmentosCarpeta(datos), nombreConFolio(fila.folio, f.archivo)) })),
    });
    if (!aplicar) continue;

    let escritas = null;
    try {
      escritas = await escribirFirmas(carpetaBase, datos, Object.fromEntries(porEscribir.map((f) => [f.archivo, f.bytes])));
      // Solo se anota la ruta si el archivo se lee de vuelta y es idéntico al Base64.
      for (const firma of porEscribir) {
        const leido = await leerArchivo(carpetaBase, escritas.rutas[firma.archivo]);
        if (!leido.equals(firma.bytes)) throw new Error('El archivo escrito no coincide con la firma guardada');
      }
      const asignaciones = porEscribir.map((f) => `${f.ruta} = ?`).join(', ');
      const condiciones = porEscribir.map((f) => `${f.ruta} IS NULL`).join(' AND ');
      const actualizado = await query(`UPDATE documentos SET ${asignaciones} WHERE id = ? AND ${condiciones}`, [
        ...porEscribir.map((f) => escritas.rutas[f.archivo]),
        fila.id,
      ]);
      if (actualizado.affectedRows !== 1) throw new Error('El documento cambió mientras se migraba');
      resultado.migradas += porEscribir.length;
      registrar('migrar_firmas_documento', null, { documentoId: fila.id, firmas: porEscribir.length });
    } catch (error) {
      if (escritas) await borrarFirmas(carpetaBase, escritas);
      resultado.errores.push({ documentoId: fila.id, mensaje: error.message });
      registrar('migrar_firmas_error', null, { documentoId: fila.id, codigo: error.code ? String(error.code) : 'ERROR' }, 'error');
    }
  }

  if (aplicar) {
    registrar('migrar_firmas_resumen', null, {
      migradas: resultado.migradas,
      omitidas: resultado.omitidas.length,
      errores: resultado.errores.length,
    });
  }
  imprimir(consola, resultado, carpetaBase);
  return resultado;
}

/**
 * Revierte la migración: borra los PNG que coinciden con su Base64 y quita las rutas.
 * Solo toca documentos que todavía conservan el Base64 (los nuevos nunca lo tienen).
 * Un archivo distinto del Base64 no se borra: se reporta en `conservados`.
 * @param {{ carpetaBase?: string, ids?: Array<number>, consola?: { log: Function } }} [opciones]
 * @returns {Promise<{ modo: string, revertidas: number, conservados: Array<object> }>}
 */
async function deshacerMigracion({ carpetaBase = carpetaPorOmision(), ids, consola = console } = {}) {
  const { decodificarFirmaPng } = await cargarAlmacenamiento();
  const filas = await documentosCon((f) => `(${tieneTexto('d', f.base64)} AND d.${f.ruta} IS NOT NULL)`, ids);
  const resultado = { modo: 'deshacer', revertidas: 0, conservados: [] };

  for (const fila of filas) {
    const aQuitar = FIRMAS.filter((f) => fila[f.ruta] !== null && fila[f.base64]);
    for (const firma of aQuitar) {
      const absoluta = rutaSegura(carpetaBase, fila[firma.ruta]);
      let leido = null;
      try {
        leido = absoluta ? await fs.readFile(absoluta) : null;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        leido = undefined; // el archivo ya no existe: solo falta quitar la ruta
      }
      if (leido === undefined) continue;
      const esperado = decodificarFirmaPng(fila[firma.base64]);
      if (leido && esperado && leido.equals(esperado)) {
        await fs.rm(absoluta, { force: true });
        await fs.rmdir(path.dirname(absoluta)).catch(() => {}); // solo si quedó vacía
      } else {
        resultado.conservados.push({ documentoId: fila.id, columna: firma.ruta, motivo: 'El archivo no coincide con el Base64' });
      }
    }
    await query(`UPDATE documentos SET ${aQuitar.map((f) => `${f.ruta} = NULL`).join(', ')} WHERE id = ?`, [fila.id]);
    resultado.revertidas += aQuitar.length;
    registrar('deshacer_firmas_documento', null, { documentoId: fila.id, firmas: aQuitar.length });
  }

  registrar('deshacer_firmas_resumen', null, { revertidas: resultado.revertidas, conservados: resultado.conservados.length });
  consola.log(`Se quitaron ${resultado.revertidas} rutas de firma; ${resultado.conservados.length} archivos se conservaron.`);
  return resultado;
}

/** Texto para la persona que corre el script. */
function imprimir(consola, resultado, carpetaBase) {
  const verbo = resultado.modo === 'aplicar' ? 'Se migraron' : 'Se migrarían';
  consola.log(`Carpeta de adjuntos: ${path.resolve(carpetaBase)}`);
  for (const documento of resultado.documentos) {
    consola.log(`Documento ${documento.folio} (id ${documento.id}):`);
    for (const firma of documento.firmas) consola.log(`  ${firma.columna} -> ${firma.destino}`);
  }
  for (const omitida of resultado.omitidas) consola.log(`Omitida: documento ${omitida.documentoId}, ${omitida.columna}: ${omitida.motivo}`);
  for (const error of resultado.errores) consola.log(`Error: documento ${error.documentoId}: ${error.mensaje}`);
  const total = resultado.documentos.reduce((suma, d) => suma + d.firmas.length, 0);
  consola.log(
    `${verbo} ${resultado.modo === 'aplicar' ? resultado.migradas : total} firmas de ${resultado.documentos.length} documentos.` +
      (resultado.modo === 'aplicar' ? '' : ' Es solo la vista previa: usa --aplicar para escribirlas.')
  );
}

async function main() {
  require('dotenv').config();
  if (process.argv.includes('--deshacer')) {
    await deshacerMigracion();
  } else {
    await migrarFirmas({ aplicar: process.argv.includes('--aplicar') });
  }
}

if (require.main === module) {
  main()
    .catch((error) => {
      registrar('migrar_firmas_error', null, { codigo: error.code ? String(error.code) : 'ERROR' }, 'error');
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}

module.exports = { migrarFirmas, deshacerMigracion, FIRMAS };
