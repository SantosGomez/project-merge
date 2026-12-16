const ProyectoModel = require('../models/ProyectoModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/**
 * Controladores de /proyectos (rebanada 128). Las rutas ya exigen la sección `proyectos`: `lectura` consulta y
 * `edicion` crea y edita. No hay borrado: un proyecto se cierra con el estado `terminado`.
 */

const MAX_NOMBRE = 150;
const MAX_DESCRIPCION = 2000;
const MAX_BUSQUEDA = 100;
const MAX_ENTERO = 2147483647;
const FORMATO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const CAMPOS_OBLIGATORIOS_EN_ALTA = ['nombre', 'responsable_id', 'fecha_inicio'];

const ERROR_NO_ENCONTRADO = buildError('No se encontró el proyecto', 'proyectos', 'Actualiza la lista y elige un proyecto que exista');
const ERROR_ID = buildError('El identificador no es válido', 'el proyecto', 'Actualiza la lista y elige un proyecto');

/** Error de validación de un campo (400): la parte «sobre» nombra el campo. */
const errorDeCampo = (campo, queOcurrio, queHacer) => ({ error: buildError(queOcurrio, `el campo ${campo}`, queHacer) });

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
      return typeof valor === 'string' && ProyectoModel.ESTADOS.includes(valor)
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

/** GET /proyectos?estado=&q= — Lista con cliente y responsable. */
async function listar(req, res) {
  const { estado, q } = req.query;
  if (estado !== undefined && !(typeof estado === 'string' && ProyectoModel.ESTADOS.includes(estado))) {
    return res.status(400).json(errorDeCampo('estado', 'El estado no es válido', 'Elige activo, en pausa o terminado').error);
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

module.exports = { listar, obtener, crear, editar, opcionesResponsables, opcionesClientes };
