const RhModel = require('../models/RhModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/** Áreas de «Solicitud de Permisos» y su encargado (rebanada 163). La bitácora lleva solo ids. */

const NOMBRE_MAXIMO = 80;
const SOBRE = 'el área';

const noExiste = () => buildError('No se encontró el área', SOBRE, 'Actualiza la lista y vuelve a intentarlo');
const repetida = () => buildError('Ya existe un área con ese nombre', SOBRE, 'Escribe otro nombre');

const idDeLaRuta = (req) => (/^\d{1,10}$/.test(req.params.id) ? Number(req.params.id) : null);

/**
 * Lee `nombre` y `encargado_id` (obligatorios los dos; null deja el área sin encargado).
 * @returns {Promise<{ error: Object }|{ nombre: string, encargadoId: number|null }>}
 */
async function leerArea(req) {
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const nombre = typeof cuerpo.nombre === 'string' ? cuerpo.nombre.trim() : '';
  if (!nombre || [...nombre].length > NOMBRE_MAXIMO) {
    return { error: buildError('El nombre no es válido', SOBRE, `Escribe un nombre de 1 a ${NOMBRE_MAXIMO} letras`) };
  }
  const encargadoId = cuerpo.encargado_id;
  const valido =
    encargadoId === null || (Number.isInteger(encargadoId) && encargadoId > 0 && (await RhModel.tieneAccesoRh(encargadoId)));
  if (!valido) {
    return {
      error: buildError('Esa persona no puede ser el encargado', SOBRE, 'Elige a una persona con acceso a Solicitud de Permisos o ninguna'),
    };
  }
  return { nombre, encargadoId };
}

/** GET /rh/areas */
async function listar(req, res) {
  return res.json({ areas: await RhModel.listarAreas() });
}

/** POST /rh/areas */
async function crear(req, res) {
  const { error, nombre, encargadoId } = await leerArea(req);
  if (error) return res.status(400).json(error);
  const id = await RhModel.crearArea(nombre, encargadoId);
  if (id === null) return res.status(409).json(repetida());
  bitacora.registrar('rh_area_creada', req, { area_id: id, encargado_id: encargadoId });
  return res.status(201).json({ mensaje: 'Área agregada' });
}

/** PATCH /rh/areas/:id */
async function editar(req, res) {
  const { error, nombre, encargadoId } = await leerArea(req);
  if (error) return res.status(400).json(error);
  const id = idDeLaRuta(req);
  const resultado = id === null ? 'no_existe' : await RhModel.editarArea(id, nombre, encargadoId);
  if (resultado === 'no_existe') return res.status(404).json(noExiste());
  if (resultado === 'repetida') return res.status(409).json(repetida());
  bitacora.registrar('rh_area_cambiada', req, { area_id: id, encargado_id: encargadoId });
  return res.json({ mensaje: 'Área guardada' });
}

/** DELETE /rh/areas/:id */
async function borrar(req, res) {
  const id = idDeLaRuta(req);
  const resultado = id === null ? 'no_existe' : await RhModel.borrarArea(id);
  if (resultado === 'no_existe') return res.status(404).json(noExiste());
  if (resultado === 'con_clave') {
    return res
      .status(409)
      .json(buildError('Esta área se asigna sola según el rol', SOBRE, 'Puedes cambiar su nombre o su encargado, pero no borrarla'));
  }
  if (resultado === 'en_uso') {
    return res.status(409).json(buildError('Hay personas en esta área', SOBRE, 'Cámbialas de área y vuelve a intentarlo'));
  }
  bitacora.registrar('rh_area_borrada', req, { area_id: id });
  return res.json({ mensaje: 'Área borrada' });
}

module.exports = { listar, crear, editar, borrar };
