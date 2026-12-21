const RhCalendarioModel = require('../models/RhCalendarioModel');
const { detalleDeCuenta } = require('../models/PermisoModel');
const { limitesDelMes, limitesDeRango, personaDelFiltro } = require('../utils/rhCalendario');

/**
 * Calendario de ausencias de Recursos Humanos (rebanada 143). Las incapacidades son datos de salud: solo se consultan
 * (y por tanto solo viajan en la respuesta) si quien pregunta tiene al menos lectura en la sección «incapacidades».
 */

/** ¿Puede esta cuenta leer la sección de RH? Usa el mismo cálculo (con excepciones) que `requierePermiso`. */
async function puedeVerSeccionDeRh(req, nombreSeccion) {
  if (!req.detallePermisos) {
    req.detallePermisos = await detalleDeCuenta({ id: req.user.id, rol: req.user.rol });
  }
  const delModulo = req.detallePermisos.modulos.find((m) => m.modulo === 'rh');
  const seccion = delModulo && delModulo.secciones.find((s) => s.seccion === nombreSeccion);
  return Boolean(seccion) && seccion.nivel !== 'sin_acceso';
}

/** ¿Puede esta cuenta ver la sección «incapacidades»? */
const puedeVerIncapacidades = (req) => puedeVerSeccionDeRh(req, 'incapacidades');

/** GET /rh/calendario?mes=AAAA-MM — Ausencias aprobadas que tocan ese mes (lectura de «Calendario de ausencias»). */
async function listar(req, res) {
  const { error, desde, hasta } = limitesDelMes(req.query.mes);
  if (error) return res.status(400).json(error);
  const ausencias = await RhCalendarioModel.ausenciasEntre(desde, hasta, await puedeVerIncapacidades(req));
  return res.json({ ausencias });
}

/**
 * GET /juntas/ausencias?desde=&hasta= — Ausencias aprobadas para «Mi Calendario» (rebanada 144). Lo decide el servidor:
 * las propias van con detalle; las ajenas, con detalle solo si se lee «calendario_ausencias» de RH y, si no, solo como
 * «ausente» (sin tipo ni horario). Las incapacidades solo las recibe quien lee la sección «incapacidades» (nunca como «ausente»).
 */
async function listarParaMiCalendario(req, res) {
  const { error, desde, hasta } = limitesDeRango(req.query.desde, req.query.hasta);
  if (error) return res.status(400).json(error);
  // Con `usuario_id` solo salen las ausencias de esa persona (su agenda); las reglas de privacidad son las mismas.
  const { errorPersona, usuarioId } = personaDelFiltro(req.query.usuario_id);
  if (errorPersona) return res.status(400).json(errorPersona);
  const [conIncapacidades, conDetalle] = await Promise.all([
    puedeVerIncapacidades(req),
    puedeVerSeccionDeRh(req, 'calendario_ausencias'),
  ]);
  const todas = await RhCalendarioModel.ausenciasEntre(desde, hasta, conIncapacidades);
  const filas = usuarioId === null ? todas : todas.filter((fila) => Number(fila.persona.id) === usuarioId);
  const ausencias = filas.map((fila) => {
    const propia = Number(fila.persona.id) === Number(req.user.id);
    if (propia || conDetalle || fila.tipo === 'incapacidad') return { ...fila, propia };
    return { persona: fila.persona, propia, tipo: 'ausente', fecha_inicio: fila.fecha_inicio, fecha_fin: fila.fecha_fin, hora_inicio: null, hora_fin: null };
  });
  return res.json({ ausencias });
}

module.exports = { listar, listarParaMiCalendario };
