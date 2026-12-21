const RhCalendarioModel = require('../models/RhCalendarioModel');
const { detalleDeCuenta } = require('../models/PermisoModel');
const { limitesDelMes } = require('../utils/rhCalendario');

/**
 * Calendario de ausencias de Recursos Humanos (rebanada 143). Las incapacidades son datos de salud: solo se consultan
 * (y por tanto solo viajan en la respuesta) si quien pregunta tiene al menos lectura en la sección «incapacidades».
 */

/** ¿Puede esta cuenta ver la sección «incapacidades»? Usa el mismo cálculo (con excepciones) que `requierePermiso`. */
async function puedeVerIncapacidades(req) {
  if (!req.detallePermisos) {
    req.detallePermisos = await detalleDeCuenta({ id: req.user.id, rol: req.user.rol });
  }
  const delModulo = req.detallePermisos.modulos.find((m) => m.modulo === 'rh');
  const seccion = delModulo && delModulo.secciones.find((s) => s.seccion === 'incapacidades');
  return Boolean(seccion) && seccion.nivel !== 'sin_acceso';
}

/** GET /rh/calendario?mes=AAAA-MM — Ausencias aprobadas que tocan ese mes (lectura de «Calendario de ausencias»). */
async function listar(req, res) {
  const { error, desde, hasta } = limitesDelMes(req.query.mes);
  if (error) return res.status(400).json(error);
  const ausencias = await RhCalendarioModel.ausenciasEntre(desde, hasta, await puedeVerIncapacidades(req));
  return res.json({ ausencias });
}

module.exports = { listar };
