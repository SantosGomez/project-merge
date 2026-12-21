const RhModel = require('../models/RhModel');
const NotificacionModel = require('../models/NotificacionModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const { eventos } = require('../utils/eventos');
const { formatLocalDate, nowLocal } = require('../utils/dateUtils');
const { validarSolicitudDePermiso, textoDelPeriodo, MOTIVO_MAXIMO } = require('../utils/rhSolicitudes');
const { validarSolicitudDeVacaciones, minimoDeLey, DIAS_MAXIMOS_POR_ANIO } = require('../utils/rhVacaciones');
const { parseFechaInicio } = require('../utils/dateUtils');

/** Solicitudes de permiso de Recursos Humanos (rebanada 140). */

const RUTA_DEL_AVISO = '/rh/mis-solicitudes';
const LARGO_MAXIMO_AVISO = 500;

const noEncontrada = () =>
  buildError('No se encontró la solicitud', 'tu lista de solicitudes', 'Revisa que siga en la lista y vuelve a intentarlo');

/** Id de la ruta como entero positivo, o null (se responde 404 sin distinguir de una solicitud ajena). */
const idDeLaRuta = (req) => (/^\d{1,10}$/.test(req.params.id) ? Number(req.params.id) : null);

/** GET /rh/solicitudes/mias — Las solicitudes de quien consulta (lectura de «Mis solicitudes»). */
async function listarMias(req, res) {
  const solicitudes = await RhModel.listarDeUsuario(req.user.id);
  return res.json({ solicitudes });
}

/** Respuesta 400 de vacaciones que no caben en el saldo. */
const sinSaldo = (diasPedidos, disponibles) =>
  buildError(
    `Pides ${diasPedidos} días hábiles y solo tienes ${Math.max(disponibles, 0)} disponibles`,
    'las vacaciones',
    'Elige menos días, otras fechas o espera a tu próximo aniversario'
  );

/** Crea una solicitud de vacaciones: revisa saldo y traslape bajo el mismo bloqueo de la cuenta. */
async function crearVacaciones(req, res) {
  const { error, datos } = validarSolicitudDeVacaciones(req.body);
  if (error) return res.status(400).json(error);
  const resultado = await RhModel.crearVacacionesSinTraslape(req.user.id, datos, nowLocal());
  if (resultado.motivo === 'sin_ingreso') {
    return res
      .status(400)
      .json(buildError('RH aún no captura tu fecha de ingreso', 'las vacaciones', 'Pide a Recursos Humanos que la registre y vuelve a intentarlo'));
  }
  if (resultado.motivo === 'traslape') {
    return res
      .status(409)
      .json(
        buildError(
          'Ya tienes una solicitud pendiente o aprobada en esas fechas',
          'las vacaciones',
          'Revisa tu lista de solicitudes o elige otras fechas'
        )
      );
  }
  if (resultado.motivo === 'saldo') {
    return res.status(400).json(sinSaldo(datos.dias_habiles, resultado.disponibles));
  }
  bitacora.registrar('rh_solicitud_creada', req, { solicitud_id: resultado.id, tipo: 'vacaciones', dias_habiles: datos.dias_habiles });
  return res.status(201).json({ solicitud: await RhModel.buscarPorId(resultado.id) });
}

/** POST /rh/solicitudes — Crea una solicitud de permiso o de vacaciones a nombre de quien la pide (edición de «Mis solicitudes»). */
async function crear(req, res) {
  const tipo = req.body && typeof req.body === 'object' ? req.body.tipo : undefined;
  if (tipo === 'vacaciones') return crearVacaciones(req, res);
  if (tipo !== undefined && tipo !== 'permiso') {
    return res
      .status(400)
      .json(buildError('El tipo de solicitud no es válido', 'la solicitud', 'Elige permiso o vacaciones'));
  }
  const { error, datos } = validarSolicitudDePermiso(req.body);
  if (error) return res.status(400).json(error);
  const id = await RhModel.crearSinTraslape(req.user.id, datos);
  if (id === null) {
    return res
      .status(409)
      .json(
        buildError(
          'Ya tienes una solicitud pendiente o aprobada en esas fechas',
          'el permiso',
          'Revisa tu lista de solicitudes o elige otro día u otro horario'
        )
      );
  }
  bitacora.registrar('rh_solicitud_creada', req, { solicitud_id: id, por_horas: datos.hora_inicio !== null });
  return res.status(201).json({ solicitud: await RhModel.buscarPorId(id) });
}

/** PATCH /rh/solicitudes/:id/cancelar — El dueño cancela una solicitud que sigue pendiente (edición de «Mis solicitudes»). */
async function cancelar(req, res) {
  const id = idDeLaRuta(req);
  const solicitud = id === null ? null : await RhModel.buscarPorId(id);
  // Una solicitud ajena responde igual que una inexistente: no se revela que existe.
  if (!solicitud || Number(solicitud.usuario_id) !== Number(req.user.id)) {
    return res.status(404).json(noEncontrada());
  }
  const cambio = await RhModel.cancelarPendiente(id, req.user.id);
  if (!cambio) {
    return res
      .status(409)
      .json(buildError('La solicitud ya no está pendiente', 'la cancelación', 'Actualiza tu lista para ver su estado actual'));
  }
  bitacora.registrar('rh_solicitud_cancelada', req, { solicitud_id: id });
  return res.json({ solicitud: await RhModel.buscarPorId(id) });
}

/** GET /rh/solicitudes?estado=pendiente|historial — Solicitudes de todos (lectura de «Aprobaciones»). */
async function listarParaAprobar(req, res) {
  const { estado } = req.query;
  if (estado !== 'pendiente' && estado !== 'historial') {
    return res
      .status(400)
      .json(buildError('Falta indicar qué solicitudes ver', 'la lista de aprobaciones', 'Pide «pendiente» o «historial»'));
  }
  return res.json({ solicitudes: await RhModel.listarParaAprobar(estado) });
}

/** Avisa al solicitante del resultado; un fallo se registra y no deshace la resolución. */
async function avisarResolucion(req, solicitud) {
  try {
    const periodo = textoDelPeriodo(solicitud);
    const vacaciones = solicitud.tipo === 'vacaciones';
    const sujeto = vacaciones ? `Tus vacaciones del ${periodo} fueron` : `Tu permiso del ${periodo} fue`;
    const mensaje =
      solicitud.estado === 'aprobada'
        ? `${sujeto} ${vacaciones ? 'aprobadas' : 'aprobado'}.`
        : `${sujeto} ${vacaciones ? 'rechazadas' : 'rechazado'}. Motivo: ${solicitud.motivo_rechazo}`;
    await NotificacionModel.crear({
      usuarioId: solicitud.usuario_id,
      casoId: null,
      mensaje: mensaje.slice(0, LARGO_MAXIMO_AVISO),
      ruta: RUTA_DEL_AVISO,
    });
    eventos.enviarAUsuario(solicitud.usuario_id, 'aviso-nuevo', { casoId: null });
  } catch (error) {
    bitacora.registrarError(error, req);
  }
}

/** PATCH /rh/solicitudes/:id/resolver — RH aprueba o rechaza una solicitud pendiente (edición de «Aprobaciones»). */
async function resolver(req, res) {
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const { decision } = cuerpo;
  if (decision !== 'aprobar' && decision !== 'rechazar') {
    return res
      .status(400)
      .json(buildError('La decisión no es válida', 'la solicitud', 'Elige aprobar o rechazar'));
  }
  const motivoRechazo = typeof cuerpo.motivo_rechazo === 'string' ? cuerpo.motivo_rechazo.trim() : '';
  if (decision === 'rechazar') {
    if (!motivoRechazo) {
      return res
        .status(400)
        .json(buildError('Falta el motivo del rechazo', 'la solicitud', 'Explica por qué se rechaza para que la persona lo vea'));
    }
    if (motivoRechazo.length > MOTIVO_MAXIMO) {
      return res
        .status(400)
        .json(buildError('El motivo del rechazo es muy largo', 'la solicitud', `Resúmelo en ${MOTIVO_MAXIMO} letras o menos`));
    }
  }

  const id = idDeLaRuta(req);
  const existente = id === null ? null : await RhModel.buscarPorId(id);
  if (!existente) return res.status(404).json(noEncontrada());
  if (Number(existente.usuario_id) === Number(req.user.id)) {
    return res
      .status(403)
      .json(
        buildError(
          'No puedes resolver tu propia solicitud',
          'las aprobaciones',
          'Pide a otra persona de Recursos Humanos que la apruebe o la rechace'
        )
      );
  }

  // Al aprobar vacaciones se vuelve a revisar el saldo (la política o la fecha de ingreso pudieron cambiar). Las
  // pendientes de la persona ya lo reservaban, así que normalmente alcanza.
  if (decision === 'aprobar' && existente.tipo === 'vacaciones' && existente.estado === 'pendiente') {
    const saldo = await RhModel.saldoDeVacaciones(existente.usuario_id, nowLocal());
    if (saldo.sin_cubrir > 0) {
      return res
        .status(409)
        .json(
          buildError(
            'Ya no alcanza el saldo de vacaciones de la persona',
            'la aprobación',
            'Rechaza la solicitud o revisa su fecha de ingreso en Ajustes de vacaciones'
          )
        );
    }
  }

  const estado = decision === 'aprobar' ? 'aprobada' : 'rechazada';
  const cambio = await RhModel.resolverPendiente(
    id,
    req.user.id,
    estado,
    decision === 'rechazar' ? motivoRechazo : null,
    formatLocalDate(nowLocal())
  );
  if (!cambio) {
    return res
      .status(409)
      .json(buildError('La solicitud ya se resolvió o se canceló', 'la aprobación', 'Actualiza la lista para ver su estado actual'));
  }
  const solicitud = await RhModel.buscarPorId(id);
  bitacora.registrar('rh_solicitud_resuelta', req, { solicitud_id: id, resultado: estado });
  await avisarResolucion(req, solicitud);
  return res.json({ solicitud });
}

/** GET /rh/vacaciones/saldo — Saldo de vacaciones de quien consulta (lectura de «Mis solicitudes»). */
async function saldoPropio(req, res) {
  return res.json({ saldo: await RhModel.saldoDeVacaciones(req.user.id, nowLocal()) });
}

/** GET /rh/vacaciones/empleados — Personas del módulo con fecha de ingreso y saldo (lectura de «Ajustes de vacaciones»). */
async function listarEmpleados(req, res) {
  return res.json({ empleados: await RhModel.listarEmpleadosConSaldo(nowLocal()) });
}

/** PATCH /rh/vacaciones/empleados/:id/ingreso — RH captura o limpia la fecha de ingreso (edición de «Ajustes de vacaciones»). */
async function fijarIngreso(req, res) {
  const id = idDeLaRuta(req);
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const valor = cuerpo.fecha_ingreso;
  let fecha = null;
  if (valor !== null) {
    const real = typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor) ? parseFechaInicio(valor) : null;
    const hoy = nowLocal();
    const limiteInferior = new Date(1950, 0, 1);
    const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
    if (!real || real < limiteInferior || real >= manana) {
      return res
        .status(400)
        .json(
          buildError(
            'La fecha de ingreso no es válida',
            'la fecha de ingreso',
            'Envía una fecha real AAAA-MM-DD, de 1950 a hoy, o null para borrarla'
          )
        );
    }
    fecha = valor;
  }
  const resultado = id === null ? 'no_existe' : await RhModel.fijarFechaDeIngreso(id, fecha, nowLocal());
  if (resultado === 'no_existe') {
    return res
      .status(404)
      .json(buildError('No se encontró a la persona', 'la fecha de ingreso', 'Actualiza la lista y vuelve a intentarlo'));
  }
  if (resultado === 'saldo_negativo') {
    return res
      .status(409)
      .json(
        buildError(
          'Con esa fecha la persona tendría más vacaciones tomadas o pedidas que días ganados',
          'la fecha de ingreso',
          'Cancela o rechaza primero sus solicitudes de vacaciones, o elige una fecha anterior'
        )
      );
  }
  bitacora.registrar('rh_ingreso_actualizado', req, { usuario_id: id, borrada: fecha === null });
  return res.json({ ok: true, fecha_ingreso: fecha });
}

/** GET /rh/vacaciones/politica — Días por antigüedad con el mínimo de ley (lectura de «Ajustes de vacaciones»). */
async function listarPolitica(req, res) {
  return res.json({ politica: await RhModel.listarPolitica() });
}

/** PATCH /rh/vacaciones/politica/:anios_desde — Cambia los días de un tramo, nunca por debajo de la ley. */
async function fijarTramo(req, res) {
  const aniosDesde = /^\d{1,3}$/.test(req.params.anios_desde) ? Number(req.params.anios_desde) : null;
  const minimo = aniosDesde === null ? null : minimoDeLey(aniosDesde);
  if (minimo === null) {
    return res
      .status(404)
      .json(buildError('No existe ese tramo de antigüedad', 'los días por antigüedad', 'Actualiza la lista y vuelve a intentarlo'));
  }
  const dias = req.body && typeof req.body === 'object' ? req.body.dias : undefined;
  if (!Number.isInteger(dias) || dias > DIAS_MAXIMOS_POR_ANIO) {
    return res
      .status(400)
      .json(buildError('Los días no son válidos', 'los días por antigüedad', `Escribe un número entero de ${minimo} a ${DIAS_MAXIMOS_POR_ANIO}`));
  }
  if (dias < minimo) {
    return res
      .status(400)
      .json(buildError(`La ley da como mínimo ${minimo} días a este tramo`, 'los días por antigüedad', `Escribe ${minimo} o más`));
  }
  await RhModel.fijarDiasDeTramo(aniosDesde, dias);
  bitacora.registrar('rh_politica_vacaciones_actualizada', req, { anios_desde: aniosDesde, dias });
  return res.json({ ok: true, anios_desde: aniosDesde, dias });
}

module.exports = {
  listarMias,
  crear,
  cancelar,
  listarParaAprobar,
  resolver,
  saldoPropio,
  listarEmpleados,
  fijarIngreso,
  listarPolitica,
  fijarTramo,
};
