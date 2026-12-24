const RhModel = require('../models/RhModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const { formatLocalDate, nowLocal } = require('../utils/dateUtils');
const { validarRegistroAnterior, validarKardexImportado } = require('../utils/rhVacaciones');
const { nivelDeSeccion } = require('../middlewares/permisos');

/** Kardex de vacaciones, historial anterior al sistema (rebanada 165) e importación del kardex (rebanada 167). */

/** Id de la ruta como entero positivo, o null. */
const idDeLaRuta = (req) => (/^\d{1,10}$/.test(req.params.id) ? Number(req.params.id) : null);

const sinPersona = () => buildError('No se encontró a la persona', 'su kardex', 'Actualiza la lista y vuelve a intentarlo');

const sinRegistro = () =>
  buildError('No se encontró el registro', 'el historial de vacaciones', 'Actualiza el kardex y vuelve a intentarlo');

/** Id de la persona de la ruta si existe y tiene acceso al módulo; si no, null. */
async function personaDeLaRuta(req) {
  const id = idDeLaRuta(req);
  return id !== null && (await RhModel.tieneAccesoRh(id)) ? id : null;
}

/** `puede_editar`: con edición en «Ajustes de vacaciones» y solo el historial de otra persona. */
async function responderKardex(req, res, usuarioId) {
  const kardex = await RhModel.kardexDe(usuarioId, nowLocal());
  const puedeEditar = usuarioId !== Number(req.user.id) && (await nivelDeSeccion(req, 'vacaciones_ajustes', 'rh')) === 'edicion';
  return res.json({ kardex: { ...kardex, puede_editar: puedeEditar } });
}

/** GET /rh/vacaciones/kardex — El propio (lectura de «Mis solicitudes»). */
async function verPropio(req, res) {
  return responderKardex(req, res, Number(req.user.id));
}

/** GET /rh/vacaciones/empleados/:id/kardex — El de una persona (lectura de «Ajustes de vacaciones»). */
async function verDePersona(req, res) {
  const id = await personaDeLaRuta(req);
  if (id === null) return res.status(404).json(sinPersona());
  return responderKardex(req, res, id);
}

/** Respuesta de cada motivo por el que no se guarda un registro. */
const RECHAZOS = {
  sin_ingreso: [409, 'La persona no tiene fecha de ingreso', 'Captúrala primero en Ajustes de vacaciones'],
  antes_del_ingreso: [400, 'Las vacaciones empiezan antes de su fecha de ingreso', 'Revisa las fechas o la fecha de ingreso'],
  traslape: [
    409,
    'Ya hay una solicitud pendiente o aprobada en esas fechas',
    'Revisa su kardex y sus solicitudes, o elige otras fechas',
  ],
  saldo: [409, 'Esos días no caben en sus periodos de vacaciones', 'Baja los días o revisa las fechas y la fecha de ingreso'],
};

/** POST /rh/vacaciones/empleados/:id/historial — Registrar vacaciones ya tomadas (edición de «Ajustes de vacaciones»). */
async function registrar(req, res) {
  if (idDeLaRuta(req) === Number(req.user.id)) {
    return res
      .status(403)
      .json(
        buildError(
          'No puedes registrar tu propio historial',
          'las vacaciones',
          'Pide a otra persona de Recursos Humanos que lo haga',
        ),
      );
  }
  const id = await personaDeLaRuta(req);
  if (id === null) return res.status(404).json(sinPersona());
  const ahora = nowLocal();
  const { error, datos } = validarRegistroAnterior(req.body, ahora);
  if (error) return res.status(400).json(error);
  const resultado = await RhModel.crearRegistroAnterior(id, datos, req.user.id, formatLocalDate(ahora), ahora);
  if (resultado.motivo) {
    const [estado, queOcurrio, queHacer] = RECHAZOS[resultado.motivo];
    return res.status(estado).json(buildError(queOcurrio, 'el historial de vacaciones', queHacer));
  }
  bitacora.registrar('rh_historial_registrado', req, { solicitud_id: resultado.id, usuario_id: id });
  return res.status(201).json({ id: resultado.id });
}

/** Por qué no se puede poner la fecha de ingreso del kardex. */
const INGRESO_RECHAZADO = {
  vacaciones_antes: [
    'La persona tiene vacaciones registradas antes de la fecha de ingreso del kardex',
    'Revisa que sea la persona correcta y corrige primero esas vacaciones',
  ],
  saldo_negativo: [
    'Con la fecha de ingreso del kardex, sus vacaciones ya registradas no caben',
    'Revisa que sea la persona correcta y su kardex en el sistema',
  ],
};

/**
 * POST /rh/vacaciones/empleados/:id/kardex — Importar la fecha de ingreso y las vacaciones de un kardex que ya leyó el
 * navegador (edición de «Ajustes de vacaciones»). Con `ensayo: true` responde lo mismo sin guardar.
 */
async function importar(req, res) {
  if (idDeLaRuta(req) === Number(req.user.id)) {
    return res
      .status(403)
      .json(buildError('No puedes importar tu propio kardex', 'las vacaciones', 'Pide a otra persona de Recursos Humanos que lo haga'));
  }
  const id = await personaDeLaRuta(req);
  if (id === null) return res.status(404).json(sinPersona());
  const ahora = nowLocal();
  const { error, datos } = validarKardexImportado(req.body, ahora);
  if (error) return res.status(400).json(error);
  const registros = datos.registros.map((registro) => {
    const revisado = validarRegistroAnterior(registro, ahora);
    return revisado.error ? { mensaje: revisado.error.mensaje } : { datos: revisado.datos };
  });
  const resultado = await RhModel.importarKardex(id, { ...datos, registros }, req.user.id, formatLocalDate(ahora), ahora);
  if (resultado.motivo) {
    const [queOcurrio, queHacer] = INGRESO_RECHAZADO[resultado.motivo];
    return res.status(409).json(buildError(queOcurrio, 'el kardex importado', queHacer));
  }
  if (!datos.ensayo) {
    bitacora.registrar('rh_kardex_importado', req, {
      usuario_id: id,
      nuevos: resultado.registros.filter((r) => r.resultado === 'nuevo').length,
      cambio_ingreso: resultado.ingreso.anterior !== resultado.ingreso.final,
    });
  }
  return res.json({
    ensayo: datos.ensayo,
    ingreso: resultado.ingreso,
    registros: resultado.registros.map(({ resultado: que, motivo, mensaje }) =>
      que === 'rechazado'
        ? { resultado: que, mensaje: mensaje ?? buildError(RECHAZOS[motivo][1], 'el historial de vacaciones', RECHAZOS[motivo][2]).mensaje }
        : { resultado: que }
    ),
    totales: resultado.totales,
  });
}

/** PATCH /rh/vacaciones/historial/:id/anular — Anula un registro anterior (edición de «Ajustes de vacaciones»). */
async function anular(req, res) {
  const id = idDeLaRuta(req);
  const registro = id === null ? null : await RhModel.buscarRegistroAnterior(id);
  if (!registro) return res.status(404).json(sinRegistro());
  if (registro.usuario_id === Number(req.user.id)) {
    return res
      .status(403)
      .json(
        buildError(
          'No puedes anular tu propio historial',
          'las vacaciones',
          'Pide a otra persona de Recursos Humanos que lo haga',
        ),
      );
  }
  if (!(await RhModel.anularRegistroAnterior(id))) {
    return res
      .status(409)
      .json(
        buildError('El registro ya está anulado', 'el historial de vacaciones', 'Actualiza el kardex para ver su estado actual'),
      );
  }
  bitacora.registrar('rh_historial_anulado', req, { solicitud_id: id, usuario_id: registro.usuario_id });
  return res.json({ ok: true });
}

module.exports = { verPropio, verDePersona, registrar, importar, anular };
