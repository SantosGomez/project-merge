const AuditoriaModel = require('../models/AuditoriaModel');
const AuditoriaEventoModel = require('../models/AuditoriaEventoModel');
const { validarClienteElegible, agregarSugerencias } = require('../models/ClienteModel');
const { parseCounterId } = require('../utils/validationUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const { formatLocalDate, formatearFechaISO, nowLocal, parseFechaInicio } = require('../utils/dateUtils');
const { calcularSeguimiento } = require('../utils/seguimientoAuditoria');
const { buildError } = require('../utils/errorUtils');
const { avisarCambioAuditoria } = require('../utils/avisosAuditoria');
const { nivelDeDespacho } = require('../middlewares/permisos');

const ERROR_CONTADORES_FALTANTES = buildError(
  'Faltan los contadores asignados',
  'contadores',
  'Elige al menos un contador para la auditoría'
);
const ERROR_CONTADOR_INVALIDO = buildError(
  'Contador no válido',
  'contadores',
  'Elige solo cuentas con rol de contador'
);

// Desde la rebanada 63b-2 el cliente de una auditoría es siempre uno del catálogo: sin `cliente_id` no se guarda.
const ERROR_AUDITORIA_YA_LIGADA = buildError(
  'La auditoría ya tiene un cliente del catálogo',
  'auditoría',
  'Actualiza la lista; para cambiar el cliente usa Editar'
);
const ERROR_CLIENTE_OBLIGATORIO = buildError('Falta el cliente', 'cliente', 'Elige un cliente del catálogo');

const ESTADOS = ['Pendiente', 'En Proceso', 'Completado', 'Aplazado por acta'];
const ERROR_ESTADO = buildError(
  'Estado no válido',
  'estado',
  'Elige Pendiente, En proceso, Completado o Aplazado por acta'
);
const ERROR_NO_ASIGNADO = buildError(
  'Acceso denegado',
  'auditoría',
  'Solo los contadores asignados pueden editarla'
);
const ERROR_NO_ASIGNADO_VER = buildError(
  'Acceso denegado',
  'auditoría',
  'Solo los contadores asignados pueden consultarla'
);
const ERROR_SOLO_ADMIN_ASIGNA = buildError(
  'Acceso denegado',
  'contadores',
  'Solo el administrador puede cambiar los contadores asignados'
);

/**
 * Lista de IDs enteros positivos sin repetir, o null si no es una lista de IDs.
 * @param {unknown} valor - Lo que llegó en el cuerpo.
 * @returns {number[]|null}
 */
function idsUnicos(valor) {
  if (!Array.isArray(valor)) return valor === undefined ? [] : null;
  if (!valor.every((id) => Number.isInteger(id) && id > 0)) return null;
  return [...new Set(valor)];
}

// Textos obligatorios: [campo de la API, nombre para el usuario, máximo de la columna].
const TEXTOS_OBLIGATORIOS = [
  ['cliente', 'cliente', 100],
  ['no_expediente', 'no. de expediente', 100],
  ['dependencia', 'dependencia', 200],
  ['tipo_auditoria', 'tipo de auditoría', 200],
];
const TEXTOS_OPCIONALES = [
  ['descripcion', 'descripción', 2000],
  ['observacion', 'observación', 2000],
];
const FECHAS_OBLIGATORIAS = [
  ['periodo_inicio', 'inicio del periodo'],
  ['periodo_final', 'fin del periodo'],
  ['fecha_inicio', 'fecha de inicio'],
  ['fecha_vencimiento', 'fecha de vencimiento'],
];

/**
 * Valida el cuerpo de una auditoría. Con `actual` (edición) solo se validan los campos
 * enviados y el resto se toma de la auditoría guardada.
 * @param {Object} cuerpo - Cuerpo de la petición.
 * @param {Object|null} [actual] - Auditoría guardada, en formato de la API.
 * @returns {{ error?: Object, datos?: Object }} Error en formato de la API o datos limpios (fechas AAAA-MM-DD).
 */
function validarAuditoria(cuerpo, actual = null) {
  const datos = {};
  const enviado = (campo) => !actual || Object.hasOwn(cuerpo, campo);

  // Con `cliente_id` el cliente es el del catálogo (lo valida el controlador) y el texto enviado se ignora.
  const conClienteId = cuerpo.cliente_id !== undefined;

  for (const [campo, nombre, maximo] of TEXTOS_OBLIGATORIOS) {
    if (!enviado(campo)) {
      datos[campo] = actual[campo];
      continue;
    }
    if (campo === 'cliente' && conClienteId) {
      datos[campo] = actual ? actual[campo] : '';
      continue;
    }
    const texto = typeof cuerpo[campo] === 'string' ? cuerpo[campo].trim() : '';
    if (texto === '' && campo === 'cliente') return { error: ERROR_CLIENTE_OBLIGATORIO };
    if (texto === '') return { error: buildError('Falta un dato obligatorio', nombre, `Escribe ${nombre}`) };
    if (texto.length > maximo) {
      return { error: buildError('Texto demasiado largo', nombre, `Usa máximo ${maximo} caracteres`) };
    }
    datos[campo] = texto;
  }

  for (const [campo, nombre, maximo] of TEXTOS_OPCIONALES) {
    if (!enviado(campo)) {
      datos[campo] = actual ? actual[campo] : null;
      continue;
    }
    const valor = cuerpo[campo];
    if (valor !== null && valor !== undefined && typeof valor !== 'string') {
      return { error: buildError('Dato inválido', nombre, `Envía ${nombre} como texto`) };
    }
    const texto = (valor ?? '').trim();
    if (texto.length > maximo) {
      return { error: buildError('Texto demasiado largo', nombre, `Usa máximo ${maximo} caracteres`) };
    }
    datos[campo] = texto === '' ? null : texto;
  }

  for (const [campo, nombre] of FECHAS_OBLIGATORIAS) {
    if (!enviado(campo)) {
      datos[campo] = actual[campo];
      continue;
    }
    const fecha = parseFechaInicio(cuerpo[campo]);
    if (!fecha) {
      return { error: buildError('Fecha no válida', nombre, 'Usa una fecha real con formato DD-MM-AAAA') };
    }
    datos[campo] = formatearFechaISO(fecha);
  }

  if (enviado('estatal') && cuerpo.estatal !== undefined && typeof cuerpo.estatal !== 'boolean') {
    return { error: buildError('Dato inválido', 'estatal', 'Envía estatal como true o false') };
  }
  datos.estatal = enviado('estatal') ? cuerpo.estatal === true : actual.estatal;

  // Las fechas AAAA-MM-DD se comparan bien como texto.
  if (datos.periodo_final < datos.periodo_inicio) {
    return { error: buildError('Periodo no válido', 'fin del periodo', 'Debe ser igual o posterior al inicio del periodo') };
  }
  if (datos.fecha_vencimiento < datos.fecha_inicio) {
    return {
      error: buildError('Fecha no válida', 'fecha de vencimiento', 'Debe ser igual o posterior a la fecha de inicio'),
    };
  }

  return { datos };
}

/**
 * Convierte la fila de la base (nombres de columna del módulo) al formato de la API:
 * snake_case, fechas DATE como AAAA-MM-DD y DATETIME en hora local YYYY-MM-DD HH:mm:ss.
 * @param {Object} fila - Fila de auditorias con `contadores`.
 * @returns {Object} Auditoría para la respuesta.
 */
function auditoriaParaApi(fila) {
  return {
    id: fila.IdAuditoria,
    cliente: fila.Cliente,
    cliente_id: fila.cliente_id ?? null,
    no_expediente: fila.No_Expediente,
    dependencia: fila.Dependencia,
    tipo_auditoria: fila.TipoAud,
    estatal: Boolean(fila.Estatal),
    periodo_inicio: formatearFechaISO(fila.FechaPeriodo_inicio),
    periodo_final: formatearFechaISO(fila.FechaPeriodo_final),
    estado: fila.Estado,
    fecha_inicio: formatearFechaISO(fila.FechaInicio),
    fecha_vencimiento: formatearFechaISO(fila.FechaVencimiento),
    descripcion: fila.Descripcion,
    observacion: fila.Observacion,
    contadores: fila.contadores,
    ...calcularSeguimiento(fila, fila.eventos, fila.faseInicial, nowLocal()),
    creado_por: fila.CreadoPor,
    creado_en: formatLocalDate(fila.CreadoEn),
    actualizado_en: formatLocalDate(fila.ActualizadoEn),
  };
}

/**
 * Resuelve el `cliente_id` del cuerpo con la regla única de ClienteModel y lo deja en `datos`.
 * @param {Object} req - Petición Express.
 * @param {Object} datos - Datos ya validados de la auditoría (se completan con `cliente_id` y `cliente`).
 * @param {Object|null} [actual] - Al editar, la auditoría guardada: un `cliente_id` igual al suyo no se revalida
 *   (un cliente desactivado o fuera de la cartera no impide editar otros datos) y sin `cliente_id`, enviar solo el
 *   texto del cliente se rechaza. Al crear (null) el `cliente_id` es obligatorio.
 * @returns {Promise<Object|null>} El error listo para responder 400, o null si todo está bien.
 */
async function aplicarClienteDelCatalogo(req, datos, actual = null) {
  const enviado = req.body.cliente_id;
  if (enviado === undefined) {
    return actual === null || req.body.cliente !== undefined ? ERROR_CLIENTE_OBLIGATORIO : null;
  }
  if (actual !== null && actual.cliente_id !== null && enviado === actual.cliente_id) {
    datos.cliente_id = enviado;
    datos.cliente = actual.cliente;
    return null;
  }
  const resultado = await validarClienteElegible(enviado, req.user);
  if (resultado.error) return resultado.error;
  datos.cliente_id = resultado.valor;
  datos.cliente = resultado.nombre;
  return null;
}

/**
 * POST /auditorias — Registra una auditoría. El contador que la registra queda asignado.
 */
async function createAuditoria(req, res) {
  const cuerpo = req.body ?? {};
  const { error, datos } = validarAuditoria(cuerpo);
  if (error) return res.status(400).json(error);
  const errorCliente = await aplicarClienteDelCatalogo(req, datos);
  if (errorCliente) return res.status(400).json(errorCliente);

  let contadores = [req.user.id];
  if (req.user.rol === 'administrador') {
    const elegidos = idsUnicos(cuerpo.contadores);
    if (elegidos === null || elegidos.length === 0) {
      return res.status(400).json(ERROR_CONTADORES_FALTANTES);
    }
    const validos = await AuditoriaModel.filtrarContadores(elegidos);
    if (validos.length !== elegidos.length) {
      return res.status(400).json(ERROR_CONTADOR_INVALIDO);
    }
    contadores = elegidos;
  }

  const id = await AuditoriaModel.create(datos, contadores, req.user.id);
  const auditoria = await AuditoriaModel.findById(id);
  // El tablero de auditorías del administrador y el de sus contadores se actualizan solos
  avisarCambioAuditoria(id, auditoria.contadores);
  return res.status(201).json({ mensaje: 'Auditoría registrada correctamente', auditoria: auditoriaParaApi(auditoria) });
}

/** El administrador y el contador con «Resumen del despacho» (105) consultan todas las auditorías. */
async function veTodasLasAuditorias(req) {
  return req.user.rol === 'administrador' || (await nivelDeDespacho(req)) !== 'sin_acceso';
}

/**
 * GET /auditorias — El administrador y el contador con «Resumen del despacho» ven todas; cualquier otra cuenta (el
 * contador o quien recibió la sección por una excepción de permisos), solo donde está asignada.
 * Con `?propias=true` (rebanada 106) cualquiera recibe solo las suyas: el parámetro nunca amplía el alcance.
 */
async function listAuditorias(req, res) {
  const soloPropias = req.query.propias === 'true';
  const filtro = !soloPropias && (await veTodasLasAuditorias(req)) ? {} : { contadorId: req.user.id };
  const filas = await AuditoriaModel.findAll(filtro);
  return res.status(200).json({ auditorias: filas.map(auditoriaParaApi) });
}

/**
 * PATCH /auditorias/:id — Edita una auditoría. Solo se cambian los campos enviados.
 * El contador solo edita aquellas donde está asignado; solo el administrador cambia los contadores.
 */
async function updateAuditoria(req, res) {
  const id = Number(req.params.id);
  const fila = Number.isInteger(id) && id > 0 ? await AuditoriaModel.findById(id) : null;
  if (!fila) {
    return res.status(404).json(buildError('Auditoría no encontrada', 'auditoría', 'Actualiza la lista y vuelve a intentarlo'));
  }

  const esAdmin = req.user.rol === 'administrador';
  if (!esAdmin && !(await AuditoriaModel.estaAsignado(id, req.user.id))) {
    return res.status(403).json(ERROR_NO_ASIGNADO);
  }

  const cuerpo = req.body ?? {};
  const actual = auditoriaParaApi(fila);
  const { error, datos } = validarAuditoria(cuerpo, actual);
  if (error) return res.status(400).json(error);
  const errorCliente = await aplicarClienteDelCatalogo(req, datos, actual);
  if (errorCliente) return res.status(400).json(errorCliente);

  if (Object.hasOwn(cuerpo, 'estado') && !ESTADOS.includes(cuerpo.estado)) {
    return res.status(400).json(ERROR_ESTADO);
  }
  datos.estado = Object.hasOwn(cuerpo, 'estado') ? cuerpo.estado : actual.estado;

  let contadores = null;
  if (Object.hasOwn(cuerpo, 'contadores')) {
    if (!esAdmin) return res.status(403).json(ERROR_SOLO_ADMIN_ASIGNA);
    contadores = idsUnicos(cuerpo.contadores);
    if (contadores === null || contadores.length === 0) return res.status(400).json(ERROR_CONTADORES_FALTANTES);
    if ((await AuditoriaModel.filtrarContadores(contadores)).length !== contadores.length) {
      return res.status(400).json(ERROR_CONTADOR_INVALIDO);
    }
  }

  await AuditoriaModel.update(id, datos, contadores);
  const guardada = await AuditoriaModel.findById(id);
  // Al reasignar se avisa también a quien la deja, para que desaparezca de su tablero
  avisarCambioAuditoria(id, [...fila.contadores, ...guardada.contadores]);
  return res.status(200).json({ mensaje: 'Auditoría actualizada correctamente', auditoria: auditoriaParaApi(guardada) });
}

/**
 * GET /auditorias/:id — Una auditoría con su seguimiento (para la ficha).
 * El contador solo ve aquellas donde está asignado.
 */
async function getAuditoria(req, res) {
  const id = Number(req.params.id);
  const fila = Number.isInteger(id) && id > 0 ? await AuditoriaModel.findById(id) : null;
  if (!fila) {
    return res.status(404).json(buildError('Auditoría no encontrada', 'auditoría', 'Actualiza la lista y vuelve a intentarlo'));
  }
  if (!(await veTodasLasAuditorias(req)) && !(await AuditoriaModel.estaAsignado(id, req.user.id))) {
    return res.status(403).json(ERROR_NO_ASIGNADO_VER);
  }
  return res.status(200).json({ auditoria: auditoriaParaApi(fila) });
}

/**
 * GET /auditorias/calendario — Eventos pendientes de todas las auditorías (solo administrador).
 */
async function entregasParaCalendario(req, res) {
  const todos = await AuditoriaEventoModel.findPendientesParaCalendario();
  // 65e: el administrador (y el contador con «Resumen del despacho», 105) ven todo el despacho; el contador, solo
  // sus auditorías; el auxiliar, ninguna.
  let eventos = todos;
  if (req.user.rol === 'auxiliar') eventos = [];
  else if (!(await veTodasLasAuditorias(req))) {
    eventos = todos.filter((evento) => evento.contadores.some((c) => Number(c.id) === Number(req.user.id)));
  }
  return res.status(200).json({ eventos });
}

/**
 * GET /auditorias/sin-cliente — Auditorías que creó la cuenta (`CreadoPor`) y que aún no tienen cliente del
 * catálogo, con su texto actual y hasta tres sugerencias entre los clientes que puede elegir (rebanada 63c).
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function auditoriasSinCliente(req, res) {
  const filas = await AuditoriaModel.findSinClienteDe(Number(req.user.id));
  return res.status(200).json({ auditorias: await agregarSugerencias(req.user, filas) });
}

/**
 * PUT /auditorias/:id/cliente — Quien creó la auditoría la liga con un cliente del catálogo (rebanada 63c).
 * Solo pone `cliente_id`: el texto no cambia. La de otra persona da 403 (aunque esté asignado o sea
 * administrador) y la que ya tiene cliente, 409. Queda en la bitácora.
 * @param {Object} req - Petición Express (`req.body.cliente_id`).
 * @param {Object} res - Respuesta Express.
 */
async function ligarAuditoriaACliente(req, res) {
  const id = parseCounterId(req.params.id);
  const fila = id === null ? null : await AuditoriaModel.findById(id);
  if (!fila) {
    return res
      .status(id === null ? 400 : 404)
      .json(buildError('Auditoría no encontrada', 'auditoría', 'Actualiza la lista y vuelve a intentarlo'));
  }
  if (Number(fila.CreadoPor) !== Number(req.user.id)) {
    return res.status(403).json(buildError('Acceso denegado', 'auditoría', 'Solo quien registró la auditoría puede ligarla con un cliente'));
  }
  if (fila.cliente_id !== null) return res.status(409).json(ERROR_AUDITORIA_YA_LIGADA);

  const elegido = await validarClienteElegible((req.body ?? {}).cliente_id, req.user);
  if (elegido.error) return res.status(400).json(elegido.error);
  if (!(await AuditoriaModel.ligarCliente(id, elegido.valor))) return res.status(409).json(ERROR_AUDITORIA_YA_LIGADA);

  bitacora.registrar('auditoria_ligada_a_cliente', req, { tabla: 'auditorias', registroId: id, clienteId: elegido.valor });
  return res
    .status(200)
    .json({ mensaje: 'Auditoría ligada al cliente correctamente', auditoria: { id, cliente_id: elegido.valor, cliente: fila.Cliente } });
}

module.exports = { auditoriasSinCliente, ligarAuditoriaACliente, createAuditoria, listAuditorias, getAuditoria, updateAuditoria, entregasParaCalendario };
