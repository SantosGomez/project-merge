const CumplimientoModel = require('../models/CumplimientoModel');
const CumplimientoEquipoModel = require('../models/CumplimientoEquipoModel');
const CumplimientoCalendarioModel = require('../models/CumplimientoCalendarioModel');
const { nivelDeDespacho } = require('../middlewares/permisos');
const { buildError } = require('../utils/errorUtils');
const { parseCounterId, esMesValido, validarTextoOpcional } = require('../utils/validationUtils');
const { formatearFechaISO } = require('../utils/dateUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const { armarCsv, filasDeExportacion } = require('../utils/cumplimientosCsv');
const { validarRango } = require('../utils/validacionJuntas');

/**
 * Controladores de /cumplimientos (rebanada 104a). El permiso de la sección lo exige la ruta; aquí se aplica el
 * alcance por cartera: un cliente fuera de alcance responde 404 igual que uno inexistente.
 */

const MAX_OBLIGACIONES = 50;

const ERROR_CLIENTE_ID = buildError('El identificador del cliente no es válido', 'el cliente', 'Actualiza la lista y elige un cliente');
const ERROR_CLIENTE_NO_ENCONTRADO = buildError(
  'No se encontró el cliente',
  'el cliente',
  'Actualiza la lista y elige un cliente de tu cartera'
);
const ERROR_LISTA = buildError(
  'La lista de obligaciones no es válida',
  'el campo obligaciones',
  'Envía los identificadores de las obligaciones del catálogo, sin repetir'
);
const ERROR_OBLIGACION = buildError(
  'Alguna obligación no está disponible',
  'el campo obligaciones',
  'Actualiza el catálogo y elige solo obligaciones que aparezcan en la lista'
);

const ESTADOS = ['pendiente', 'en_proceso', 'presentado', 'pagado', 'no_aplica'];
const ESTADOS_CUMPLIDOS = ['presentado', 'pagado'];
const MAX_OBSERVACIONES = 1000;
const LIMITE_POR_OMISION = 25;
const LIMITE_MAXIMO = 100;
const MAX_BUSQUEDA = 100;

const ERROR_PERIODO = buildError('El mes no es válido', 'el periodo', 'Elige un mes con el formato AAAA-MM, por ejemplo 2026-05');
const ERROR_OBLIGACION_ID = buildError('El identificador de la obligación no es válido', 'la obligación', 'Actualiza la lista y elige una obligación');
const ERROR_NO_ASIGNADA = buildError(
  'La obligación no aplica a este cliente',
  'la obligación',
  'Agrégala en «Obligaciones» del cliente antes de capturar su estado'
);
const SEMAFOROS_FILTRABLES = ['vencido', 'vence-pronto'];
const ERROR_CONTADOR_ID = buildError('El contador no es válido', 'el contador', 'Elige un contador de la lista o quita el filtro');
const ERROR_SOLO_TODOS = buildError(
  'No puedes filtrar por contador',
  'el contador',
  'Quita el filtro: solo ves los clientes de tu cartera'
);
const ERROR_SEMAFORO = buildError('El estado del semáforo no es válido', 'el semáforo', 'Elige «vencido» o «vence-pronto», o quita el filtro');
const ORDENES = ['nombre', 'fecha_limite'];
const ERROR_ORDEN = buildError('El orden no es válido', 'el orden', 'Elige «nombre» o «fecha_limite», o quita el parámetro');
const errorDeCampo = (queOcurrio, campo, queHacer) => ({ ...buildError(queOcurrio, campo, queHacer), campo });

/** Interpreta `AAAA-MM-DD` sin pasar por `new Date('AAAA-MM-DD')` (se leería como UTC). */
function esFechaReal(texto) {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!partes) return false;
  const [anio, mes, dia] = partes.slice(1).map(Number);
  const fecha = new Date(anio, mes - 1, dia);
  return fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia;
}

/** Valida una fecha opcional del cuerpo. @returns {{ valor: string|null }|{ error: Object }} */
function leerFecha(valor, campo, nombre) {
  if (valor === undefined || valor === null || valor === '') return { valor: null };
  if (typeof valor !== 'string' || !esFechaReal(valor)) {
    return { error: errorDeCampo(`La ${nombre} no es válida`, campo, 'Escribe una fecha real con el formato AAAA-MM-DD') };
  }
  return { valor };
}

/** Valida el cuerpo de la celda. @returns {{ datos: Object }|{ error: Object }} */
function leerCelda(cuerpo) {
  const { estado } = cuerpo;
  if (typeof estado !== 'string' || !ESTADOS.includes(estado)) {
    return { error: errorDeCampo('El estado no es válido', 'estado', `Elige uno de estos: ${ESTADOS.join(', ')}`) };
  }
  const limite = leerFecha(cuerpo.fecha_limite, 'fecha_limite', 'fecha límite');
  if (limite.error) return limite;
  const cumplimiento = leerFecha(cuerpo.fecha_cumplimiento, 'fecha_cumplimiento', 'fecha de cumplimiento');
  if (cumplimiento.error) return cumplimiento;
  if (cumplimiento.valor !== null) {
    if (!ESTADOS_CUMPLIDOS.includes(estado)) {
      return {
        error: errorDeCampo('La fecha de cumplimiento solo va con un estado cumplido', 'fecha_cumplimiento', 'Quítala o cambia el estado a presentado o pagado'),
      };
    }
    // AAAA-MM-DD se compara como texto contra la fecha local de hoy.
    if (cumplimiento.valor > formatearFechaISO(new Date())) {
      return { error: errorDeCampo('La fecha de cumplimiento es posterior a hoy', 'fecha_cumplimiento', 'Escribe la fecha en que se cumplió, hoy o antes') };
    }
  }
  const observaciones = validarTextoOpcional(cuerpo.observaciones, 'observaciones', MAX_OBSERVACIONES);
  if (observaciones.estado === 'tipo_invalido' || observaciones.estado === 'demasiado_largo') {
    return {
      error: errorDeCampo('Las observaciones no son válidas', 'observaciones', `Escribe un texto de hasta ${MAX_OBSERVACIONES} caracteres`),
    };
  }
  return {
    datos: { estado, fecha_limite: limite.valor, fecha_cumplimiento: cumplimiento.valor, observaciones: observaciones.valor || null },
  };
}

/** Entero de la consulta acotado a un rango; si no es un entero, usa el valor por omisión. */
function acotar(valor, minimo, maximo, porOmision) {
  const numero = typeof valor === 'string' && /^-?\d+$/.test(valor) ? Number(valor) : porOmision;
  return Math.min(Math.max(numero, minimo), maximo);
}

/**
 * Lee la lista de ids de obligaciones: enteros positivos sin repetir (puede ir vacía).
 * @param {*} valor - `obligaciones` del cuerpo.
 * @returns {number[]|null} Los ids, o null si la lista no es válida.
 */
function leerObligaciones(valor) {
  if (!Array.isArray(valor) || valor.length > MAX_OBLIGACIONES) return null;
  const ids = valor.map((id) => (typeof id === 'number' || typeof id === 'string' ? parseCounterId(id) : null));
  if (ids.includes(null) || new Set(ids).size !== ids.length) return null;
  return ids;
}

/** GET /cumplimientos/obligaciones — Catálogo de obligaciones activas. */
async function listarObligaciones(req, res) {
  return res.status(200).json({ obligaciones: await CumplimientoModel.listarObligaciones() });
}

/** GET /cumplimientos/clientes/:clienteId/obligaciones — Ids de las obligaciones del cliente. */
async function obligacionesDelCliente(req, res) {
  const clienteId = parseCounterId(req.params.clienteId);
  if (clienteId === null) return res.status(400).json(ERROR_CLIENTE_ID);
  if (!(await CumplimientoModel.clienteEnAlcance(clienteId, req.user))) return res.status(404).json(ERROR_CLIENTE_NO_ENCONTRADO);
  return res.status(200).json({ obligaciones: await CumplimientoModel.obligacionesDeCliente(clienteId) });
}

/** PUT /cumplimientos/clientes/:clienteId/obligaciones — Reemplaza las obligaciones del cliente. */
async function guardarObligacionesDelCliente(req, res) {
  const clienteId = parseCounterId(req.params.clienteId);
  if (clienteId === null) return res.status(400).json(ERROR_CLIENTE_ID);
  const ids = leerObligaciones((req.body || {}).obligaciones);
  if (ids === null) return res.status(400).json(ERROR_LISTA);

  const resultado = await CumplimientoModel.reemplazarObligaciones(clienteId, ids, req.user);
  if (resultado.fueraDeAlcance) return res.status(404).json(ERROR_CLIENTE_NO_ENCONTRADO);
  if (resultado.invalidas) return res.status(400).json(ERROR_OBLIGACION);
  bitacora.registrar('cliente_obligaciones_actualizadas', req, { clienteId, total: resultado.obligaciones.length });
  return res.status(200).json({ obligaciones: resultado.obligaciones });
}

/** Solo el administrador ve todos los clientes: a él van el filtro por contador y los totales del equipo (104c). */
const veTodosLosClientes = (usuario) => usuario.rol === 'administrador';

/**
 * GET /cumplimientos?periodo=AAAA-MM — Tablero del mes (clientes del alcance con sus obligaciones).
 * Opcionales: `contadorId` (solo alcance total), `semaforo` (`vencido` o `vence-pronto`), `orden` (`nombre` por omisión o
 * `fecha_limite`, rebanada 122). La respuesta trae
 * `totales` del mes de todos los clientes del alcance de quien consulta (y del filtro por contador), sin página ni búsqueda.
 */
async function tableroDelMes(req, res) {
  const filtros = leerFiltrosTablero(req);
  if (filtros.error) return res.status(filtros.estado).json(filtros.error);
  const { periodo, contadorId, semaforo, orden, q } = filtros;
  const pagina = acotar(req.query.pagina, 1, Number.MAX_SAFE_INTEGER, 1);
  const limite = acotar(req.query.limite, 1, LIMITE_MAXIMO, LIMITE_POR_OMISION);
  const { total, clientes, totales } = await CumplimientoModel.listarTablero(periodo, req.user, {
    q,
    pagina,
    limite,
    contadorId,
    semaforo,
    orden,
    // Todos reciben los totales de su propio alcance (rebanada 117); el filtro por contador sigue siendo del administrador.
    conTotales: true,
  });
  return res.status(200).json({ periodo, total, pagina, limite, clientes, ...(totales ? { totales } : {}) });
}

/**
 * Lee y valida el periodo y los filtros del tablero (`contadorId`, `semaforo`, `orden`, `q`); los comparten el listado y la
 * exportación (rebanada 124).
 * @returns {{ error: Object, estado: number }|{ periodo: string, contadorId: number|null, semaforo: string|null, orden: string, q: string }}
 */
function leerFiltrosTablero(req) {
  const { periodo } = req.query;
  if (!esMesValido(periodo)) return { error: ERROR_PERIODO, estado: 400 };
  let contadorId = null;
  if (req.query.contadorId !== undefined) {
    if (!veTodosLosClientes(req.user)) return { error: ERROR_SOLO_TODOS, estado: 403 };
    contadorId = typeof req.query.contadorId === 'string' ? parseCounterId(req.query.contadorId) : null;
    if (contadorId === null) return { error: ERROR_CONTADOR_ID, estado: 400 };
  }
  let semaforo = null;
  if (req.query.semaforo !== undefined) {
    if (!SEMAFOROS_FILTRABLES.includes(req.query.semaforo)) return { error: ERROR_SEMAFORO, estado: 400 };
    semaforo = req.query.semaforo;
  }
  let orden = 'nombre';
  if (req.query.orden !== undefined) {
    if (!ORDENES.includes(req.query.orden)) return { error: ERROR_ORDEN, estado: 400 };
    orden = req.query.orden;
  }
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, MAX_BUSQUEDA) : '';
  return { periodo, contadorId, semaforo, orden, q };
}

/** GET /cumplimientos/contadores — Contadores con clientes activos, para el filtro del administrador. */
async function listarContadores(req, res) {
  if (!veTodosLosClientes(req.user)) return res.status(403).json(ERROR_SOLO_TODOS);
  return res.status(200).json({ contadores: await CumplimientoModel.listarContadoresConClientes() });
}

const ERROR_SOLO_DESPACHO = buildError(
  'No puedes ver los cumplimientos de otras personas',
  '«Resumen del despacho»',
  'Pide a un administrador que te dé acceso a esa sección'
);
const ERROR_PERSONA = buildError('No se encontró a la persona', 'la persona', 'Actualiza la lista y elige un contador o auxiliar');

/** Los cumplimientos por persona son del administrador y del contador con «Resumen del despacho» (rebanada 147). */
const veDespacho = async (req) => veTodosLosClientes(req.user) || (await nivelDeDespacho(req)) !== 'sin_acceso';

/**
 * GET /cumplimientos/equipo?periodo=AAAA-MM — Cifras del mes de cada contador y auxiliar (rebanada 147) y, en
 * `sin_asignar`, las de los clientes que no lleva ninguno (rebanada 154).
 */
async function resumenDelEquipo(req, res) {
  if (!(await veDespacho(req))) return res.status(403).json(ERROR_SOLO_DESPACHO);
  const { periodo } = req.query;
  if (!esMesValido(periodo)) return res.status(400).json(ERROR_PERIODO);
  const personas = await CumplimientoEquipoModel.resumenPorPersona(periodo);
  return res.status(200).json({ periodo, personas, sin_asignar: await CumplimientoEquipoModel.resumenSinAsignar(periodo) });
}

/**
 * GET /cumplimientos/equipo/:usuarioId?periodo=AAAA-MM — Tablero, solo de consulta, con los clientes de la cartera de una
 * persona (rebanada 147) o, con `sin-asignar` en lugar del id, los que no lleva nadie (rebanada 154). Acepta `q`, `semaforo`, `orden`, `pagina` y `limite` como el tablero del mes.
 */
async function tableroDelEquipo(req, res) {
  if (!(await veDespacho(req))) return res.status(403).json(ERROR_SOLO_DESPACHO);
  const sinAsignar = req.params.usuarioId === CumplimientoModel.SIN_ASIGNAR;
  const personaId = sinAsignar ? null : parseCounterId(req.params.usuarioId);
  if (!sinAsignar && personaId === null) return res.status(400).json(ERROR_PERSONA);
  const filtros = leerFiltrosTablero(req);
  if (filtros.error) return res.status(filtros.estado).json(filtros.error);
  const { periodo, q, semaforo, orden } = filtros;
  const pagina = acotar(req.query.pagina, 1, Number.MAX_SAFE_INTEGER, 1);
  const limite = acotar(req.query.limite, 1, LIMITE_MAXIMO, LIMITE_POR_OMISION);
  const opciones = { q, semaforo, orden, pagina, limite };
  const tablero = sinAsignar
    ? await CumplimientoEquipoModel.tableroSinAsignar(periodo, opciones)
    : await CumplimientoEquipoModel.tableroDePersona(personaId, periodo, opciones);
  if (!tablero) return res.status(404).json(ERROR_PERSONA);
  return res.status(200).json({ periodo, pagina, limite, ...tablero });
}

/** PUT /cumplimientos/clientes/:clienteId/obligaciones/:obligacionId/:periodo — Guarda la celda del mes. */
async function guardarCelda(req, res) {
  const clienteId = parseCounterId(req.params.clienteId);
  if (clienteId === null) return res.status(400).json(ERROR_CLIENTE_ID);
  const obligacionId = parseCounterId(req.params.obligacionId);
  if (obligacionId === null) return res.status(400).json(ERROR_OBLIGACION_ID);
  const { periodo } = req.params;
  if (!esMesValido(periodo)) return res.status(400).json(ERROR_PERIODO);
  const lectura = leerCelda(req.body || {});
  if (lectura.error) return res.status(400).json(lectura.error);

  const resultado = await CumplimientoModel.guardarCelda(clienteId, obligacionId, periodo, lectura.datos, req.user);
  if (resultado.fueraDeAlcance) return res.status(404).json(ERROR_CLIENTE_NO_ENCONTRADO);
  if (resultado.noAsignada) return res.status(400).json(ERROR_NO_ASIGNADA);
  bitacora.registrar('cumplimiento_guardado', req, { clienteId, obligacionId, periodo, estado: lectura.datos.estado });
  return res.status(200).json({ cumplimiento: resultado.celda });
}

const ERROR_DEMASIADOS_PARA_EXPORTAR = buildError(
  'Hay demasiados clientes para exportar de una vez',
  'la exportación',
  'Filtra por contador, semáforo o búsqueda para exportar menos clientes'
);

/**
 * GET /cumplimientos/exportar — Descarga el tablero del mes como CSV (rebanada 124): todas las filas del alcance y de los
 * filtros (`periodo`, `q`, `contadorId`, `semaforo`, `orden`), sin página. El nombre del archivo es fijo.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function exportarTablero(req, res) {
  const filtros = leerFiltrosTablero(req);
  if (filtros.error) return res.status(filtros.estado).json(filtros.error);
  const { periodo, ...opciones } = filtros;
  const resultado = await CumplimientoModel.exportarTablero(periodo, req.user, opciones);
  if (resultado.demasiados) return res.status(400).json(ERROR_DEMASIADOS_PARA_EXPORTAR);
  bitacora.registrar('cumplimientos_exportado', req, { periodo, clientes: resultado.clientes.length });
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="cumplimientos-${periodo}.csv"`,
    'Cache-Control': 'no-store',
  });
  return res.status(200).send(armarCsv(filasDeExportacion(resultado.obligaciones, resultado.clientes)));
}

const ERROR_HISTORIAL_PARAMETROS = buildError(
  'Faltan datos para ver el historial',
  'la celda',
  'Envía cliente_id, obligacion_id y periodo (AAAA-MM) de una celda del tablero'
);

/**
 * GET /cumplimientos/historial?cliente_id=&obligacion_id=&periodo= — Últimos 50 cambios de una celda (rebanada 124).
 * Un cliente fuera del alcance responde 404 igual que uno inexistente.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function historialDeCelda(req, res) {
  const { cliente_id: clienteTexto, obligacion_id: obligacionTexto, periodo } = req.query;
  const clienteId = typeof clienteTexto === 'string' ? parseCounterId(clienteTexto) : null;
  const obligacionId = typeof obligacionTexto === 'string' ? parseCounterId(obligacionTexto) : null;
  if (clienteId === null || obligacionId === null || typeof periodo !== 'string' || !esMesValido(periodo)) {
    return res.status(400).json(ERROR_HISTORIAL_PARAMETROS);
  }
  if (!(await CumplimientoModel.clienteEnAlcance(clienteId, req.user))) return res.status(404).json(ERROR_CLIENTE_NO_ENCONTRADO);
  return res.status(200).json({ historial: await CumplimientoModel.listarHistorial(clienteId, obligacionId, periodo) });
}

const MAX_CLIENTES_MASIVO = 500;
const ESTADOS_MASIVO = ['presentado', 'pagado'];
const ERROR_MASIVO_ESTADO = buildError('El estado no es válido', 'el estado', 'Elige «presentado» o «pagado»');
const ERROR_MASIVO_CLIENTES = buildError(
  'La lista de clientes no es válida',
  'el campo cliente_ids',
  `Envía de 1 a ${MAX_CLIENTES_MASIVO} identificadores de clientes, sin repetir`
);
const ERROR_MASIVO_OBLIGACION = buildError(
  'La obligación no está disponible',
  'la obligación',
  'Actualiza la lista y elige una obligación activa del catálogo'
);

/**
 * POST /cumplimientos/masivo — Marca una obligación como presentada o pagada en varios clientes del mes (rebanada 123).
 * Cuerpo: `{ periodo, obligacion_id, estado, fecha_cumplimiento?, cliente_ids }`. Sin fecha de cumplimiento usa hoy; no puede
 * ser futura. Responde `{ actualizados, omitidos: [{ cliente_id, motivo }] }`. El permiso de edición lo exige la ruta.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function guardarMasivo(req, res) {
  const cuerpo = req.body || {};
  if (typeof cuerpo.periodo !== 'string' || !esMesValido(cuerpo.periodo)) return res.status(400).json(ERROR_PERIODO);
  const obligacionId =
    typeof cuerpo.obligacion_id === 'number' || typeof cuerpo.obligacion_id === 'string' ? parseCounterId(cuerpo.obligacion_id) : null;
  if (obligacionId === null) return res.status(400).json(ERROR_OBLIGACION_ID);
  if (typeof cuerpo.estado !== 'string' || !ESTADOS_MASIVO.includes(cuerpo.estado)) return res.status(400).json(ERROR_MASIVO_ESTADO);
  const hoy = formatearFechaISO(new Date());
  const fecha = leerFecha(cuerpo.fecha_cumplimiento, 'fecha_cumplimiento', 'fecha de cumplimiento');
  if (fecha.error) return res.status(400).json(fecha.error);
  if (fecha.valor !== null && fecha.valor > hoy) {
    return res
      .status(400)
      .json(errorDeCampo('La fecha de cumplimiento es posterior a hoy', 'fecha_cumplimiento', 'Escribe la fecha en que se cumplió, hoy o antes'));
  }
  const lista = cuerpo.cliente_ids;
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAX_CLIENTES_MASIVO) return res.status(400).json(ERROR_MASIVO_CLIENTES);
  const clienteIds = lista.map((id) => (typeof id === 'number' || typeof id === 'string' ? parseCounterId(id) : null));
  if (clienteIds.includes(null) || new Set(clienteIds).size !== clienteIds.length) return res.status(400).json(ERROR_MASIVO_CLIENTES);

  const resultado = await CumplimientoModel.guardarMasivo(
    { periodo: cuerpo.periodo, obligacionId, estado: cuerpo.estado, fechaCumplimiento: fecha.valor || hoy, clienteIds },
    req.user
  );
  if (resultado.obligacionInvalida) return res.status(400).json(ERROR_MASIVO_OBLIGACION);
  bitacora.registrar('cumplimientos_masivo', req, {
    obligacionId,
    periodo: cuerpo.periodo,
    estado: cuerpo.estado,
    actualizados: resultado.actualizados,
    omitidos: resultado.omitidos.length,
  });
  return res.status(200).json({ actualizados: resultado.actualizados, omitidos: resultado.omitidos });
}

const ERROR_DIA_LIMITE = buildError(
  'El día límite no es válido',
  'el campo dia_limite',
  'Escribe un número entero del 1 al 31, o déjalo vacío para capturar la fecha a mano'
);
const ERROR_OBLIGACION_NO_ENCONTRADA = buildError(
  'No se encontró la obligación',
  'la obligación',
  'Actualiza la lista y elige una obligación que aparezca en ella'
);

/**
 * GET /ajustes/obligaciones — Obligaciones activas con su día límite (rebanada 121). El permiso lo exige la ruta.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function listarObligacionesConDia(req, res) {
  return res.status(200).json({ obligaciones: await CumplimientoModel.listarObligacionesConDia() });
}

/**
 * PATCH /ajustes/obligaciones/:id — Cambia solo el día límite de una obligación (entero 1–31 o null). Rebanada 121.
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function cambiarDiaLimite(req, res) {
  const id = parseCounterId(req.params.id);
  if (id === null) return res.status(400).json(ERROR_OBLIGACION_ID);
  const cuerpo = req.body || {};
  const dia = cuerpo.dia_limite;
  const valido = dia === null || (typeof dia === 'number' && Number.isInteger(dia) && dia >= 1 && dia <= 31);
  if (!valido) return res.status(400).json(ERROR_DIA_LIMITE);

  const obligacion = await CumplimientoModel.actualizarDiaLimite(id, dia);
  if (!obligacion) return res.status(404).json(ERROR_OBLIGACION_NO_ENCONTRADA);
  bitacora.registrar('obligacion_dia_limite_cambiado', req, { obligacionId: id, diaLimite: dia === null ? 'vacio' : dia });
  return res.status(200).json({ obligacion });
}

/**
 * GET /cumplimientos/calendario?desde=&hasta= — Cumplimientos sin terminar que vencen en el rango, agrupados por obligación y
 * día, para «Mi Calendario» (rebanada 178). Solo clientes del alcance de quien consulta.
 */
async function vencimientosDelCalendario(req, res) {
  const rango = validarRango(req.query.desde, req.query.hasta);
  if (rango.error) return res.status(400).json(rango.error);
  const [desde, hastaExclusivo] = [rango.valor.desde.slice(0, 10), rango.valor.hastaExclusivo.slice(0, 10)];
  return res.status(200).json({ vencimientos: await CumplimientoCalendarioModel.vencimientosEntre(req.user, desde, hastaExclusivo) });
}

module.exports = { vencimientosDelCalendario, resumenDelEquipo, tableroDelEquipo, listarContadores, listarObligaciones, obligacionesDelCliente, guardarObligacionesDelCliente, tableroDelMes, guardarCelda, guardarMasivo, exportarTablero, historialDeCelda, listarObligacionesConDia, cambiarDiaLimite };
