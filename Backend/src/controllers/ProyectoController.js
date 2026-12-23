const ProyectoModel = require('../models/ProyectoModel');
const NotificacionModel = require('../models/NotificacionModel');
const { buildError } = require('../utils/errorUtils');
const { formatearFechaISO, nowLocal } = require('../utils/dateUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/**
 * Controladores de /proyectos (rebanada 128). Las rutas ya exigen la sección `proyectos`: `lectura` consulta y
 * `edicion` crea y edita. No hay borrado: un proyecto se cierra con el estado `terminado`.
 */

const MAX_NOMBRE = 150;
const MAX_DESCRIPCION = 2000;
const MAX_MOTIVO = 500;
const MAX_BUSQUEDA = 100;
const MAX_ENTERO = 2147483647;
const FORMATO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const CAMPOS_OBLIGATORIOS_EN_ALTA = ['nombre', 'responsable_id', 'fecha_inicio'];
// Lo único que envía quien propone: el responsable es él mismo y el estado lo fija el servidor.
const CAMPOS_DE_UNA_PROPUESTA = ['nombre', 'descripcion', 'cliente_id', 'fecha_inicio'];
const RUTA_DEL_AVISO_A_GERENCIA = '/proyectos';
// «Mis propuestas» está en la pestaña «Mis actividades» de «Mis casos».
const RUTA_DEL_AVISO_A_QUIEN_PROPONE = '/contador/casos?tab=actividades';

const ERROR_NO_ENCONTRADO = buildError('No se encontró el proyecto', 'proyectos', 'Actualiza la lista y elige un proyecto que exista');
const ERROR_ID = buildError('El identificador no es válido', 'el proyecto', 'Actualiza la lista y elige un proyecto');

/** Error de validación de un campo (400): la parte «sobre» nombra el campo. */
const errorDeCampo = (campo, queOcurrio, queHacer) => ({ error: buildError(queOcurrio, `el campo ${campo}`, queHacer) });

const ERROR_YA_RESUELTA = buildError(
  'Esta propuesta ya no está en revisión',
  'el proyecto',
  'Actualiza la lista para ver cómo quedó y, si hace falta, edítalo desde ahí',
);

const ERROR_NOMBRE_REPETIDO = buildError(
  'Ya existe un proyecto con ese nombre',
  'el campo nombre',
  'Escribe otro nombre o edita el proyecto que ya existe',
);

function leerId(valor) {
  return /^[1-9]\d{0,9}$/.test(String(valor)) ? Number(valor) : null;
}

function leerEntero(valor) {
  const numero = typeof valor === 'string' && /^\d+$/.test(valor.trim()) ? Number(valor) : valor;
  return Number.isInteger(numero) && numero >= 1 && numero <= MAX_ENTERO ? numero : null;
}

/** Interpreta `AAAA-MM-DD` sin pasar por `new Date('AAAA-MM-DD')` (se leería como UTC). */
function esFechaReal(texto) {
  const partes = FORMATO_FECHA.exec(texto);
  if (!partes) return false;
  const [anio, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const fecha = new Date(anio, mes - 1, dia);
  return fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia;
}

/** Valida y normaliza un campo. @returns {{valor: *}|{error: Object}} */
function normalizarCampo(campo, valor) {
  switch (campo) {
    case 'nombre': {
      const nombre = typeof valor === 'string' ? valor.trim() : '';
      return nombre.length >= 1 && nombre.length <= MAX_NOMBRE
        ? { valor: nombre }
        : errorDeCampo(campo, 'El nombre no es válido', `Escribe el nombre del proyecto, de 1 a ${MAX_NOMBRE} caracteres`);
    }
    case 'descripcion': {
      if (valor === null) return { valor: null };
      if (typeof valor !== 'string') {
        return errorDeCampo(campo, 'La descripción no es válida', 'Escribe la descripción como texto o déjala vacía');
      }
      const descripcion = valor.trim();
      return descripcion.length > MAX_DESCRIPCION
        ? errorDeCampo(campo, 'La descripción es demasiado larga', `Escribe como máximo ${MAX_DESCRIPCION} caracteres`)
        : { valor: descripcion === '' ? null : descripcion };
    }
    case 'cliente_id': {
      if (valor === null) return { valor: null };
      const id = leerEntero(valor);
      return id === null
        ? errorDeCampo(campo, 'El cliente no es válido', 'Elige un cliente de la lista o déjalo vacío')
        : { valor: id };
    }
    case 'responsable_id': {
      const id = leerEntero(valor);
      return id === null
        ? errorDeCampo(campo, 'La persona responsable no es válida', 'Elige una persona de la lista')
        : { valor: id };
    }
    case 'estado':
      // `propuesto` y `rechazado` no se eligen: solo los fijan proponer y rechazar.
      return typeof valor === 'string' && ProyectoModel.ESTADOS_ASIGNABLES.includes(valor)
        ? { valor }
        : errorDeCampo(campo, 'El estado no es válido', 'Elige activo, en pausa o terminado');
    case 'fecha_inicio':
      return typeof valor === 'string' && esFechaReal(valor)
        ? { valor }
        : errorDeCampo(campo, 'La fecha de inicio no es válida', 'Escribe una fecha real con el formato AAAA-MM-DD');
    case 'fecha_fin':
      if (valor === null) return { valor: null };
      return typeof valor === 'string' && esFechaReal(valor)
        ? { valor }
        : errorDeCampo(campo, 'La fecha final no es válida', 'Escribe una fecha real con el formato AAAA-MM-DD o déjala vacía');
    default:
      return errorDeCampo(campo, 'El campo no se puede enviar', 'Quita ese campo de la petición');
  }
}

/** Normaliza todos los campos indicados. @returns {{valores: Object}|{error: Object}} */
function normalizarCampos(cuerpo, campos) {
  const valores = {};
  for (const campo of campos) {
    const resultado = normalizarCampo(campo, cuerpo[campo]);
    if (resultado.error) return resultado;
    valores[campo] = resultado.valor;
  }
  return { valores };
}

/**
 * Reglas que dependen de la base y de los demás campos. `final` es la fila como quedaría; `cambiados` son las claves
 * que la petición toca (lo que no cambia no se vuelve a exigir: un cliente que luego se desactivó no bloquea la edición).
 * @returns {Promise<{error: Object}|null>}
 */
async function validarFila(final, cambiados, idActual = null) {
  if (final.fecha_fin && final.fecha_fin < final.fecha_inicio) {
    // AAAA-MM-DD se compara como texto.
    return errorDeCampo('fecha_fin', 'La fecha final es anterior a la de inicio', 'Escribe una fecha final igual o posterior a la de inicio');
  }
  if (cambiados.includes('responsable_id') && !(await ProyectoModel.puedeSerResponsable(final.responsable_id))) {
    return errorDeCampo(
      'responsable_id',
      'La persona responsable no es válida',
      'Elige una cuenta con rol contador, auxiliar o administrador',
    );
  }
  if (
    cambiados.includes('cliente_id') &&
    final.cliente_id !== null &&
    !(await ProyectoModel.clienteActivoExiste(final.cliente_id))
  ) {
    return errorDeCampo('cliente_id', 'El cliente no existe o está inactivo', 'Elige un cliente activo del catálogo o déjalo vacío');
  }
  if (cambiados.includes('nombre') && (await ProyectoModel.nombreEnUso(final.nombre, idActual))) {
    return { error: ERROR_NOMBRE_REPETIDO, estado: 409 };
  }
  return null;
}

const esNombreRepetido = (err) => err && err.code === 'ER_DUP_ENTRY';

/** Un aviso que falla nunca rompe la operación: se registra en la bitácora y se sigue. */
async function avisar(aviso, req) {
  try {
    await NotificacionModel.crear(aviso);
  } catch (err) {
    bitacora.registrarError(err, req);
  }
}

/** Largo del motivo dentro del aviso: `notificaciones.mensaje` mide 500 y el nombre del proyecto hasta 150. El motivo completo se ve en «Mis propuestas». */
const MAX_MOTIVO_EN_AVISO = 200;
const recortarMotivo = (motivo) =>
  motivo.length > MAX_MOTIVO_EN_AVISO ? `${motivo.slice(0, MAX_MOTIVO_EN_AVISO - 1).trimEnd()}…` : motivo;

/** Avisa a cada persona con nivel `edicion` en proyectos (menos a quien propone) que hay una propuesta nueva. */
async function avisarAGerencia(propuesta, quienPropone, req) {
  let gerentes = [];
  try {
    gerentes = await ProyectoModel.listarGerentes();
  } catch (err) {
    bitacora.registrarError(err, req);
  }
  for (const gerente of gerentes.filter((g) => g.id !== quienPropone.id)) {
    await avisar({
      usuarioId: gerente.id,
      casoId: null,
      mensaje: `${quienPropone.nombre} propuso el proyecto «${propuesta.nombre}».`,
      ruta: RUTA_DEL_AVISO_A_GERENCIA,
    });
  }
}

/** GET /proyectos?estado=&q= — Lista con cliente y responsable. */
async function listar(req, res) {
  const { estado, q } = req.query;
  if (estado !== undefined && !(typeof estado === 'string' && ProyectoModel.ESTADOS.includes(estado))) {
    return res.status(400).json(
      errorDeCampo('estado', 'El estado no es válido', 'Elige en revisión, activo, en pausa, terminado o rechazado').error,
    );
  }
  const texto = typeof q === 'string' ? q.trim() : '';
  if (texto.length > MAX_BUSQUEDA) {
    return res.status(400).json(
      errorDeCampo('q', 'El texto de búsqueda es demasiado largo', `Escribe como máximo ${MAX_BUSQUEDA} caracteres`).error,
    );
  }
  return res.status(200).json({ proyectos: await ProyectoModel.listar({ estado, texto }) });
}

/** GET /proyectos/:id — Un proyecto. */
async function obtener(req, res) {
  const id = leerId(req.params.id);
  if (id === null) return res.status(400).json(ERROR_ID);
  const proyecto = await ProyectoModel.obtener(id);
  return proyecto ? res.status(200).json({ proyecto }) : res.status(404).json(ERROR_NO_ENCONTRADO);
}

/** POST /proyectos — Alta. */
async function crear(req, res) {
  const cuerpo = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  for (const campo of CAMPOS_OBLIGATORIOS_EN_ALTA) {
    if (cuerpo[campo] === undefined || cuerpo[campo] === null) {
      return res.status(400).json(errorDeCampo(campo, 'Falta un dato obligatorio', 'Completa el campo antes de guardar').error);
    }
  }
  const desconocido = Object.keys(cuerpo).find((clave) => !ProyectoModel.COLUMNAS_EDITABLES.includes(clave));
  if (desconocido) return res.status(400).json(normalizarCampo(desconocido, cuerpo[desconocido]).error);
  const campos = ProyectoModel.COLUMNAS_EDITABLES.filter((c) => cuerpo[c] !== undefined);
  const normalizado = normalizarCampos(cuerpo, campos);
  if (normalizado.error) return res.status(400).json(normalizado.error);

  const final = { descripcion: null, cliente_id: null, estado: 'activo', fecha_fin: null, ...normalizado.valores };
  const invalida = await validarFila(final, campos);
  if (invalida) return res.status(invalida.estado ?? 400).json(invalida.error);

  let id;
  try {
    id = await ProyectoModel.crear(final, Number(req.user.id));
  } catch (err) {
    if (esNombreRepetido(err)) return res.status(409).json(ERROR_NOMBRE_REPETIDO);
    throw err;
  }
  bitacora.registrar('proyecto_creado', req, { proyectoId: id, clienteId: final.cliente_id, responsableId: final.responsable_id });
  return res.status(201).json({ proyecto: await ProyectoModel.obtener(id) });
}

/** PATCH /proyectos/:id — Cualquier campo editable. */
async function editar(req, res) {
  const id = leerId(req.params.id);
  if (id === null) return res.status(400).json(ERROR_ID);
  const cuerpo = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const claves = Object.keys(cuerpo);
  if (claves.length === 0) {
    return res.status(400).json(errorDeCampo('nombre', 'No hay nada que guardar', 'Envía al menos un campo para cambiar').error);
  }
  const desconocido = claves.find((clave) => !ProyectoModel.COLUMNAS_EDITABLES.includes(clave));
  if (desconocido) return res.status(400).json(normalizarCampo(desconocido, cuerpo[desconocido]).error);

  const actual = await ProyectoModel.obtener(id);
  if (!actual) return res.status(404).json(ERROR_NO_ENCONTRADO);

  // Una propuesta se aprueba o rechaza con sus acciones (con aviso y registro de quién resolvió), y un proyecto
  // rechazado no se reabre: su estado no se cambia con PATCH.
  if (claves.includes('estado') && ['propuesto', 'rechazado'].includes(actual.estado)) {
    return res.status(400).json(
      errorDeCampo(
        'estado',
        actual.estado === 'propuesto' ? 'El proyecto está en revisión' : 'El proyecto fue rechazado',
        actual.estado === 'propuesto' ? 'Usa «Aprobar» o «Rechazar» para resolver la propuesta' : 'Crea un proyecto nuevo si hace falta',
      ).error,
    );
  }

  // Los obligatorios no se pueden vaciar: `null` en ellos cae en la validación del campo.
  const normalizado = normalizarCampos(cuerpo, claves);
  if (normalizado.error) return res.status(400).json(normalizado.error);
  const final = { ...actual, ...normalizado.valores };
  const invalida = await validarFila(final, claves, id);
  if (invalida) return res.status(invalida.estado ?? 400).json(invalida.error);

  try {
    await ProyectoModel.actualizar(id, normalizado.valores);
  } catch (err) {
    if (esNombreRepetido(err)) return res.status(409).json(ERROR_NOMBRE_REPETIDO);
    throw err;
  }
  bitacora.registrar('proyecto_editado', req, { proyectoId: id, campos: claves.join(',') });
  return res.status(200).json({ proyecto: await ProyectoModel.obtener(id) });
}

/** POST /proyectos/propuestas — Un contador o auxiliar propone un proyecto; queda «propuesto» hasta que gerencia lo resuelva. */
async function proponer(req, res) {
  const cuerpo = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  if (cuerpo.nombre === undefined || cuerpo.nombre === null) {
    return res.status(400).json(errorDeCampo('nombre', 'Falta un dato obligatorio', 'Completa el campo antes de guardar').error);
  }
  const desconocido = Object.keys(cuerpo).find((clave) => !CAMPOS_DE_UNA_PROPUESTA.includes(clave));
  if (desconocido) {
    return res.status(400).json(errorDeCampo(desconocido, 'El campo no se puede enviar', 'Quita ese campo de la petición').error);
  }
  const campos = CAMPOS_DE_UNA_PROPUESTA.filter((c) => cuerpo[c] !== undefined);
  const normalizado = normalizarCampos(cuerpo, campos);
  if (normalizado.error) return res.status(400).json(normalizado.error);

  const valores = {
    descripcion: null,
    cliente_id: null,
    fecha_inicio: formatearFechaISO(nowLocal()),
    ...normalizado.valores,
  };
  const invalida = await validarFila({ ...valores, fecha_fin: null }, campos);
  if (invalida) return res.status(invalida.estado ?? 400).json(invalida.error);

  const usuarioId = Number(req.user.id);
  let id;
  try {
    id = await ProyectoModel.crearPropuesta(valores, usuarioId);
  } catch (err) {
    if (esNombreRepetido(err)) return res.status(409).json(ERROR_NOMBRE_REPETIDO);
    throw err;
  }
  if (id === null) {
    return res.status(400).json(
      buildError(
        `Ya tienes ${ProyectoModel.MAX_PROPUESTAS_EN_REVISION} propuestas en revisión`,
        'tus propuestas de proyecto',
        'Espera a que gerencia resuelva alguna para proponer otra',
      ),
    );
  }
  bitacora.registrar('proyecto_propuesto', req, { proyectoId: id, clienteId: valores.cliente_id });
  const proyecto = await ProyectoModel.obtener(id);
  await avisarAGerencia(proyecto, { id: usuarioId, nombre: proyecto.propuesto_por_nombre }, req);
  return res.status(201).json({ proyecto });
}

/** GET /proyectos/mis-propuestas — Las propuestas de quien consulta, con su estado y el motivo si se rechazó. */
async function misPropuestas(req, res) {
  return res.status(200).json({ propuestas: await ProyectoModel.listarPropuestasDe(Number(req.user.id)) });
}

/**
 * Aprueba o rechaza una propuesta con el UPDATE condicional del modelo (el segundo de dos gerentes recibe 409) y avisa
 * a quien propuso.
 * @param {'activo'|'rechazado'} estado - Resultado de la resolución.
 */
async function resolver(req, res, estado) {
  const id = leerId(req.params.id);
  if (id === null) return res.status(400).json(ERROR_ID);
  let motivo = null;
  if (estado === 'rechazado' && req.body && req.body.motivo !== undefined && req.body.motivo !== null) {
    if (typeof req.body.motivo !== 'string') {
      return res.status(400).json(errorDeCampo('motivo', 'El motivo no es válido', 'Escribe el motivo como texto o déjalo vacío').error);
    }
    const texto = req.body.motivo.trim();
    if (texto.length > MAX_MOTIVO) {
      return res.status(400).json(
        errorDeCampo('motivo', 'El motivo es demasiado largo', `Escribe como máximo ${MAX_MOTIVO} caracteres`).error,
      );
    }
    motivo = texto === '' ? null : texto;
  }
  const resuelta = await ProyectoModel.resolverPropuesta(id, estado, Number(req.user.id), motivo);
  if (!resuelta) {
    const existe = await ProyectoModel.obtener(id);
    return existe ? res.status(409).json(ERROR_YA_RESUELTA) : res.status(404).json(ERROR_NO_ENCONTRADO);
  }
  const proyecto = await ProyectoModel.obtener(id);
  bitacora.registrar(estado === 'activo' ? 'proyecto_aprobado' : 'proyecto_rechazado', req, { proyectoId: id });
  const mensaje =
    estado === 'activo'
      ? `Gerencia aprobó tu propuesta «${proyecto.nombre}». Ya puedes registrar horas en ese proyecto.`
      : `Gerencia rechazó tu propuesta «${proyecto.nombre}».${motivo ? ` Motivo: ${recortarMotivo(motivo)}` : ''}`;
  await avisar({ usuarioId: proyecto.propuesto_por, casoId: null, mensaje, ruta: RUTA_DEL_AVISO_A_QUIEN_PROPONE }, req);
  return res.status(200).json({ proyecto });
}

/** POST /proyectos/:id/aprobar — Pasa la propuesta a «activo». */
const aprobar = (req, res) => resolver(req, res, 'activo');

/** POST /proyectos/:id/rechazar — Pasa la propuesta a «rechazado», con motivo opcional. */
const rechazar = (req, res) => resolver(req, res, 'rechazado');

/** GET /proyectos/opciones/responsables — Cuentas que pueden ser responsables (contador, auxiliar o administrador). */
async function opcionesResponsables(req, res) {
  return res.status(200).json({ responsables: await ProyectoModel.listarResponsables() });
}

/** GET /proyectos/opciones/clientes?q= — Clientes activos del catálogo, con filtro opcional por clave o razón social. */
async function opcionesClientes(req, res) {
  const texto = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (texto.length > MAX_BUSQUEDA) {
    return res.status(400).json(
      errorDeCampo('q', 'El texto de búsqueda es demasiado largo', `Escribe como máximo ${MAX_BUSQUEDA} caracteres`).error,
    );
  }
  return res.status(200).json({ clientes: await ProyectoModel.listarClientesActivos(texto) });
}

module.exports = {
  listar,
  obtener,
  crear,
  editar,
  proponer,
  misPropuestas,
  aprobar,
  rechazar,
  opcionesResponsables,
  opcionesClientes,
};
