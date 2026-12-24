const RhModel = require('../models/RhModel');
const NotificacionModel = require('../models/NotificacionModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const { eventos } = require('../utils/eventos');
const { formatLocalDate, formatearFechaISO, nowLocal } = require('../utils/dateUtils');
const { validarSolicitudDePermiso, textoDelPeriodo, MOTIVO_MAXIMO } = require('../utils/rhSolicitudes');
const { validarSolicitudDeVacaciones, minimoDeLey, DIAS_MAXIMOS_POR_ANIO } = require('../utils/rhVacaciones');
const { parseFechaInicio } = require('../utils/dateUtils');
const { nivelDeSeccion } = require('../middlewares/permisos');

/** Solicitudes de permiso de Recursos Humanos (rebanada 140). */

const RUTA_DEL_AVISO = '/rh/mis-solicitudes';
const RUTA_POR_AUTORIZAR = '/rh/mis-solicitudes?tab=autorizar';
const RUTA_APROBACIONES = '/rh/aprobaciones';
const AREA_MAXIMA = 80;
const LARGO_MAXIMO_AVISO = 500;

const noEncontrada = () =>
  buildError('No se encontró la solicitud', 'tu lista de solicitudes', 'Revisa que siga en la lista y vuelve a intentarlo');

/** Id de la ruta como entero positivo, o null (se responde 404 sin distinguir de una solicitud ajena). */
const idDeLaRuta = (req) => (/^\d{1,10}$/.test(req.params.id) ? Number(req.params.id) : null);

/** Valor de `estado` en las listas, o respuesta 400. */
const vistaPedida = (req) => (['pendiente', 'historial'].includes(req.query.estado) ? req.query.estado : null);

const sinVista = (sobre) => buildError('Falta indicar qué solicitudes ver', sobre, 'Pide «pendiente» o «historial»');

const esIdOpcional = (valor) => valor === null || (Number.isInteger(valor) && valor > 0);

const periodoDe = (s) => `${s.tipo === 'vacaciones' ? 'vacaciones' : 'permiso'} del ${textoDelPeriodo(s)}`;

/** Deja un aviso; un fallo se registra y no deshace nada. Nunca lleva el tipo de motivo ni la descripción. */
async function avisar(req, usuarioId, mensaje, ruta) {
  try {
    await NotificacionModel.crear({ usuarioId, casoId: null, mensaje: mensaje.slice(0, LARGO_MAXIMO_AVISO), ruta });
    eventos.enviarAUsuario(usuarioId, 'aviso-nuevo', { casoId: null });
  } catch (error) {
    bitacora.registrarError(error, req);
  }
}

const avisarAlEncargado = (req, solicitud) =>
  avisar(req, solicitud.encargado_id, `${solicitud.nombre_solicitante} pide tu visto bueno: ${periodoDe(solicitud)}.`, RUTA_POR_AUTORIZAR);

/** A quién le falta aprobarla: la de una encargada de área, a un administrador. */
const quienFalta = (solicitud) => (solicitud.requiere_administrador ? 'un administrador' : 'Recursos Humanos');

/** Administradores con acceso a «Aprobaciones». */
async function idsDeAdministradoresQueAprueban() {
  const ids = [];
  for (const id of await RhModel.idsDeAdministradores()) {
    const nivel = await nivelDeSeccion({ user: { id, rol: 'administrador' } }, 'aprobaciones', 'rh');
    if (nivel !== 'sin_acceso') ids.push(id);
  }
  return ids;
}

/**
 * Avisa a Recursos Humanos (o solo a los administradores si es de una encargada de área), menos a quien la pidió y a
 * quien la acaba de autorizar.
 */
async function avisarARecursosHumanos(req, solicitud, autorizo = null) {
  try {
    const mensaje = `${solicitud.nombre_solicitante}: ${periodoDe(solicitud)}. Falta la aprobación de ${quienFalta(solicitud)}.`;
    const destinatarios = solicitud.requiere_administrador
      ? await idsDeAdministradoresQueAprueban()
      : await RhModel.idsDeRecursosHumanos();
    for (const id of destinatarios) {
      if (id !== solicitud.usuario_id && id !== autorizo) await avisar(req, id, mensaje, RUTA_APROBACIONES);
    }
  } catch (error) {
    bitacora.registrarError(error, req);
  }
}

/** Responde 201 con la solicitud recién creada y avisa a quien le toca autorizarla. */
async function responderCreada(req, res, id) {
  const solicitud = await RhModel.buscarPorId(id);
  if (solicitud.encargado_id) await avisarAlEncargado(req, solicitud);
  else await avisarARecursosHumanos(req, solicitud);
  return res.status(201).json({ solicitud });
}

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
  return responderCreada(req, res, resultado.id);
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
  return responderCreada(req, res, id);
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

/**
 * GET /rh/solicitudes/:id/pase — El pase de un permiso aprobado (rebanada 161). Lo ven quien lo pidió, su encargado
 * guardado y quien consulta «Aprobaciones».
 */
async function verPase(req, res) {
  // Lleva datos personales: el navegador no lo guarda.
  res.set('Cache-Control', 'no-store');
  const yo = Number(req.user.id);
  const id = idDeLaRuta(req);
  const pase = id === null ? null : await RhModel.buscarPase(id);
  const puedeVerlo =
    pase &&
    (pase.usuario_id === yo || pase.encargado_id === yo || (await nivelDeSeccion(req, 'aprobaciones', 'rh')) !== 'sin_acceso');
  // Quien no puede verlo recibe lo mismo que con uno inexistente: no se revela que existe.
  if (!puedeVerlo) return res.status(404).json(noEncontrada());
  if (pase.tipo !== 'permiso' || pase.estado !== 'aprobada') {
    return res
      .status(409)
      .json(buildError('Solo los permisos aprobados tienen pase', 'la solicitud', 'Actualiza la lista para ver su estado actual'));
  }
  return res.json({ pase });
}

/** GET /rh/solicitudes?estado=pendiente|historial — Solicitudes de todos (lectura de «Aprobaciones»). */
async function listarParaAprobar(req, res) {
  const vista = vistaPedida(req);
  if (!vista) return res.status(400).json(sinVista('la lista de aprobaciones'));
  return res.json({ solicitudes: await RhModel.listarParaAprobar(vista) });
}

/** GET /rh/solicitudes/mi-equipo?estado=pendiente|historial — Las de quienes consulta como encargado (rebanada 157). */
async function listarDeMiEquipo(req, res) {
  const vista = vistaPedida(req);
  if (!vista) return res.status(400).json(sinVista('las solicitudes por autorizar'));
  const [solicitudes, esEncargado] = await Promise.all([
    RhModel.listarDeEquipo(req.user.id, vista),
    RhModel.esEncargado(req.user.id),
  ]);
  return res.json({ solicitudes, es_encargado: esEncargado });
}

/** Avisa al solicitante del resultado; un fallo se registra y no deshace la resolución. */
async function avisarResolucion(req, solicitud) {
  const periodo = textoDelPeriodo(solicitud);
  const vacaciones = solicitud.tipo === 'vacaciones';
  const sujeto = vacaciones ? `Tus vacaciones del ${periodo} fueron` : `Tu permiso del ${periodo} fue`;
  const mensaje =
    solicitud.estado === 'aprobada'
      ? `${sujeto} ${vacaciones ? 'aprobadas' : 'aprobado'}.`
      : `${sujeto} ${vacaciones ? 'rechazadas' : 'rechazado'}. Motivo: ${solicitud.motivo_rechazo}`;
  await avisar(req, solicitud.usuario_id, mensaje, RUTA_DEL_AVISO);
}

/**
 * Lee `decision` y `motivo_rechazo` del cuerpo (lo comparten RH y el encargado).
 * @returns {{ error: { mensaje: string } }|{ decision: 'aprobar'|'rechazar', motivoRechazo: string|null }}
 */
function leerDecision(req) {
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const { decision } = cuerpo;
  if (decision !== 'aprobar' && decision !== 'rechazar') {
    return { error: buildError('La decisión no es válida', 'la solicitud', 'Elige aprobar o rechazar') };
  }
  if (decision === 'aprobar') return { decision, motivoRechazo: null };
  const motivoRechazo = typeof cuerpo.motivo_rechazo === 'string' ? cuerpo.motivo_rechazo.trim() : '';
  if (!motivoRechazo) {
    return { error: buildError('Falta el motivo del rechazo', 'la solicitud', 'Explica por qué se rechaza para que la persona lo vea') };
  }
  if (motivoRechazo.length > MOTIVO_MAXIMO) {
    return { error: buildError('El motivo del rechazo es muy largo', 'la solicitud', `Resúmelo en ${MOTIVO_MAXIMO} letras o menos`) };
  }
  return { decision, motivoRechazo };
}

/**
 * Al aprobar vacaciones se vuelve a revisar el saldo (la política o la fecha de ingreso pudieron cambiar). Las
 * pendientes de la persona ya lo reservaban, así que normalmente alcanza.
 */
async function faltaSaldo(solicitud) {
  if (solicitud.tipo !== 'vacaciones' || solicitud.estado !== 'pendiente') return false;
  return (await RhModel.saldoDeVacaciones(solicitud.usuario_id, nowLocal())).sin_cubrir > 0;
}

const sinSaldoAlAprobar = () =>
  buildError(
    'Ya no alcanza el saldo de vacaciones de la persona',
    'la aprobación',
    'Rechaza la solicitud o revisa su fecha de ingreso en Ajustes de vacaciones'
  );

const yaResuelta = () =>
  buildError('La solicitud ya se resolvió o se canceló', 'la aprobación', 'Actualiza la lista para ver su estado actual');

const yaNoEsperaAlEncargado = () =>
  buildError('La solicitud ya no espera el visto bueno del encargado', 'la solicitud', 'Actualiza la lista para ver su estado actual');

/** PATCH /rh/solicitudes/:id/resolver — RH aprueba o rechaza una solicitud pendiente (edición de «Aprobaciones»). */
async function resolver(req, res) {
  const { error, decision, motivoRechazo } = leerDecision(req);
  if (error) return res.status(400).json(error);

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

  if (existente.requiere_administrador && req.user.rol !== 'administrador') {
    return res
      .status(403)
      .json(
        buildError(
          'La pidió una persona encargada de área',
          'la aprobación',
          'Pide a un administrador que la apruebe o la rechace'
        )
      );
  }

  if (existente.paso === 'encargado' && existente.encargado_id !== Number(req.user.id)) {
    return res
      .status(409)
      .json(
        buildError(
          `La solicitud todavía espera el visto bueno de ${existente.nombre_encargado}`,
          'la aprobación',
          'Espera su respuesta o usa «Cambiar encargado»'
        )
      );
  }
  if (decision === 'aprobar' && (await faltaSaldo(existente))) return res.status(409).json(sinSaldoAlAprobar());

  const estado = decision === 'aprobar' ? 'aprobada' : 'rechazada';
  const cambio = await RhModel.resolverPendiente(id, req.user.id, estado, motivoRechazo, formatLocalDate(nowLocal()));
  if (!cambio) return res.status(409).json(yaResuelta());
  const solicitud = await RhModel.buscarPorId(id);
  bitacora.registrar('rh_solicitud_resuelta', req, { solicitud_id: id, resultado: estado });
  await avisarResolucion(req, solicitud);
  return res.json({ solicitud });
}

/**
 * PATCH /rh/solicitudes/:id/visto-bueno — El encargado guardado autoriza o rechaza (edición de «Mis solicitudes»).
 * Si además tiene edición en «Aprobaciones», al autorizar queda aprobada de una vez.
 */
async function darVistoBueno(req, res) {
  const { error, decision, motivoRechazo } = leerDecision(req);
  if (error) return res.status(400).json(error);

  const yo = Number(req.user.id);
  const id = idDeLaRuta(req);
  const existente = id === null ? null : await RhModel.buscarPorId(id);
  // Quien no es su encargado recibe lo mismo que con una inexistente: no se revela que existe.
  if (!existente || existente.encargado_id !== yo || existente.usuario_id === yo) {
    return res.status(404).json(noEncontrada());
  }
  if (existente.paso !== 'encargado') return res.status(409).json(yaNoEsperaAlEncargado());

  const ahora = formatLocalDate(nowLocal());
  // La de una encargada de área solo la aprueba de una vez un administrador; los demás dan el visto bueno.
  const esRh =
    (!existente.requiere_administrador || req.user.rol === 'administrador') &&
    (await nivelDeSeccion(req, 'aprobaciones', 'rh')) === 'edicion';
  let cambio;
  if (decision === 'rechazar') {
    cambio = await RhModel.rechazarComoEncargado(id, yo, motivoRechazo, ahora);
  } else if (esRh) {
    if (await faltaSaldo(existente)) return res.status(409).json(sinSaldoAlAprobar());
    cambio = await RhModel.resolverPendiente(id, yo, 'aprobada', null, ahora);
  } else {
    cambio = await RhModel.darVistoBueno(id, yo, ahora);
  }
  if (!cambio) return res.status(409).json(yaNoEsperaAlEncargado());

  bitacora.registrar('rh_visto_bueno', req, { solicitud_id: id, decision });
  const solicitud = await RhModel.buscarPorId(id);
  if (solicitud.paso === 'rh') {
    await avisar(
      req,
      solicitud.usuario_id,
      `${solicitud.nombre_encargado} autorizó tu solicitud (${periodoDe(solicitud)}). Falta la aprobación de ${quienFalta(solicitud)}.`,
      RUTA_DEL_AVISO
    );
    await avisarARecursosHumanos(req, solicitud, yo);
  } else {
    await avisarResolucion(req, solicitud);
  }
  return res.json({ solicitud });
}

/** PATCH /rh/solicitudes/:id/encargado — RH cambia o quita a quien debe dar el visto bueno (edición de «Aprobaciones»). */
async function cambiarEncargado(req, res) {
  const nuevo = req.body && typeof req.body === 'object' ? req.body.encargado_id : undefined;
  const encargadoInvalido = () =>
    buildError('Esa persona no puede ser el encargado', 'la solicitud', 'Elige otra persona con acceso a Solicitud de Permisos');
  if (!esIdOpcional(nuevo)) return res.status(400).json(encargadoInvalido());

  const id = idDeLaRuta(req);
  const existente = id === null ? null : await RhModel.buscarPorId(id);
  if (!existente) return res.status(404).json(noEncontrada());
  if (existente.usuario_id === Number(req.user.id)) {
    return res
      .status(403)
      .json(
        buildError(
          'No puedes cambiar el encargado de tu propia solicitud',
          'las aprobaciones',
          'Pide a otra persona de Recursos Humanos que lo haga'
        )
      );
  }
  if (existente.paso !== 'encargado') return res.status(409).json(yaNoEsperaAlEncargado());
  if (nuevo !== null && (nuevo === existente.usuario_id || !(await RhModel.tieneAccesoRh(nuevo)))) {
    return res.status(400).json(encargadoInvalido());
  }
  if (!(await RhModel.cambiarEncargado(id, nuevo))) return res.status(409).json(yaNoEsperaAlEncargado());

  bitacora.registrar('rh_encargado_cambiado', req, { solicitud_id: id, encargado_id: nuevo });
  const solicitud = await RhModel.buscarPorId(id);
  if (nuevo === null) await avisarARecursosHumanos(req, solicitud);
  else await avisarAlEncargado(req, solicitud);
  return res.json({ solicitud });
}

/** Lo que ve quien solo confirma horas (rebanada 166): sin el motivo ni la descripción, que pueden ser de salud. */
const CAMPOS_DE_REPOSICION = [
  'id',
  'usuario_id',
  'nombre_solicitante',
  'tipo',
  'estado',
  'fecha_inicio',
  'fecha_fin',
  'hora_inicio',
  'hora_fin',
  'reposicion_fecha',
  'reposicion_hora_inicio',
  'reposicion_hora_fin',
  'reposicion_confirmada_en',
  'nombre_reposicion_confirmada_por',
];
const soloReposicion = (solicitud) => Object.fromEntries(CAMPOS_DE_REPOSICION.map((campo) => [campo, solicitud[campo]]));

/** GET /rh/reposiciones?estado=pendiente|historial — Horas por confirmar o ya confirmadas (edición de «Confirmar horas repuestas»). */
async function listarReposiciones(req, res) {
  const vista = vistaPedida(req);
  if (!vista) return res.status(400).json(sinVista('las horas por reponer'));
  const solicitudes = await RhModel.listarReposiciones(Number(req.user.id), vista);
  return res.json({ solicitudes: solicitudes.map(soloReposicion) });
}

/**
 * PATCH /rh/solicitudes/:id/reposicion — Confirma (o quita) que la persona repuso las horas (rebanada 164). Puede su
 * encargado guardado con edición en «Mis solicitudes», quien tiene edición en «Aprobaciones» o quien tiene «Confirmar
 * horas repuestas» (rebanada 166: solo las que salen en su lista); nadie la suya.
 */
async function confirmarReposicion(req, res) {
  const cumplida = req.body && typeof req.body === 'object' ? req.body.cumplida : undefined;
  if (typeof cumplida !== 'boolean') {
    return res.status(400).json(buildError('Falta indicar si se repusieron las horas', 'la reposición', 'Marca o desmarca la casilla'));
  }
  const yo = Number(req.user.id);
  const id = idDeLaRuta(req);
  const existente = id === null ? null : await RhModel.buscarPorId(id);
  const esRh = (await nivelDeSeccion(req, 'aprobaciones', 'rh')) === 'edicion';
  const esSuEncargado =
    existente?.encargado_id === yo && (await nivelDeSeccion(req, 'mis_solicitudes', 'rh')) === 'edicion';
  const soloConfirma =
    existente?.estado === 'aprobada' &&
    Boolean(existente.reposicion_fecha) &&
    (await nivelDeSeccion(req, 'reposiciones', 'rh')) === 'edicion';
  if (!existente || (!esRh && !soloConfirma && (!esSuEncargado || existente.usuario_id === yo))) {
    return res.status(404).json(noEncontrada());
  }
  if (existente.usuario_id === yo) {
    return res
      .status(403)
      .json(
        buildError('No puedes confirmar tu propia reposición', 'las aprobaciones', 'Pide a tu encargado o a otra persona de Recursos Humanos que lo haga')
      );
  }
  if (existente.estado !== 'aprobada' || !existente.reposicion_fecha) {
    return res
      .status(409)
      .json(buildError('Solo se confirma en permisos aprobados con horas por reponer', 'la reposición', 'Actualiza la lista para ver su estado actual'));
  }
  const ahora = nowLocal();
  if (cumplida && existente.reposicion_fecha > formatearFechaISO(ahora)) {
    return res
      .status(409)
      .json(buildError('Todavía no llega el día en que repone las horas', 'la reposición', 'Márcala ese día o después'));
  }
  if (!(await RhModel.confirmarReposicion(id, cumplida, yo, formatLocalDate(ahora)))) {
    return res
      .status(409)
      .json(buildError('Otra persona ya cambió esta casilla', 'la reposición', 'Actualiza la lista para ver su estado actual'));
  }
  bitacora.registrar('rh_reposicion', req, { solicitud_id: id, cumplida });
  const solicitud = await RhModel.buscarPorId(id);
  return res.json({ solicitud: esRh || esSuEncargado ? solicitud : soloReposicion(solicitud) });
}

/** PATCH /rh/vacaciones/empleados/:id/datos — RH captura el área y el encargado (edición de «Ajustes de vacaciones»). */
async function fijarDatosDePersona(req, res) {
  const id = idDeLaRuta(req);
  if (id === null || !(await RhModel.tieneAccesoRh(id))) {
    return res
      .status(404)
      .json(buildError('No se encontró a la persona', 'sus datos', 'Actualiza la lista y vuelve a intentarlo'));
  }
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  // Los dos campos son obligatorios (null para borrar): así uno que falte no borra nada sin querer.
  if (cuerpo.area !== null && typeof cuerpo.area !== 'string') {
    return res.status(400).json(buildError('El área no es válida', 'sus datos', 'Elige un área de la lista o ninguna'));
  }
  const area = cuerpo.area?.trim() || null;
  if (area && [...area].length > AREA_MAXIMA) {
    return res.status(400).json(buildError('El área es muy larga', 'sus datos', `Resúmela en ${AREA_MAXIMA} letras o menos`));
  }
  const encargadoId = cuerpo.encargado_id;
  if (!esIdOpcional(encargadoId) || encargadoId === id || (encargadoId !== null && !(await RhModel.tieneAccesoRh(encargadoId)))) {
    return res
      .status(400)
      .json(
        buildError(
          'Esa persona no puede ser el encargado',
          'sus datos',
          'Elige a otra persona con acceso a Solicitud de Permisos o ninguna'
        )
      );
  }
  if (!(await RhModel.fijarDatosDePersona(id, area, encargadoId))) {
    return res.status(400).json(buildError('Esa área no existe', 'sus datos', 'Elige un área de la lista o ninguna'));
  }
  bitacora.registrar('rh_datos_persona', req, { usuario_id: id, encargado_id: encargadoId });
  return res.json({ mensaje: 'Datos guardados' });
}

/** GET /rh/equipo — Mi encargado y la gente a mi cargo (lectura de «Mis solicitudes», rebanada 163). */
async function verEquipo(req, res) {
  return res.json(await RhModel.equipoDe(req.user.id));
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
  if (resultado === 'vacaciones_antes') {
    return res
      .status(409)
      .json(
        buildError(
          'La persona tiene vacaciones registradas antes de esa fecha',
          'la fecha de ingreso',
          'Revisa su kardex y corrige primero esas vacaciones, o elige una fecha anterior'
        )
      );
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
  verPase,
  listarMias,
  crear,
  cancelar,
  listarParaAprobar,
  listarDeMiEquipo,
  verEquipo,
  resolver,
  darVistoBueno,
  cambiarEncargado,
  confirmarReposicion,
  listarReposiciones,
  fijarDatosDePersona,
  saldoPropio,
  listarEmpleados,
  fijarIngreso,
  listarPolitica,
  fijarTramo,
};
