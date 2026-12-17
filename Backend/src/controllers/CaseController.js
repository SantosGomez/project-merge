const CaseModel = require('../models/CaseModel');
const NotificacionModel = require('../models/NotificacionModel');
const UserModel = require('../models/UserModel');
const AuxiliarModel = require('../models/AuxiliarModel');
const { validarClienteElegible, nombreDe, agregarSugerencias } = require('../models/ClienteModel');
const { conTransaccion } = require('../config/db');
const { nivelDeDespacho } = require('../middlewares/permisos');
const {
  validarCampoTexto,
  validarTextoOpcional,
  validateNewCaseInput,
  validateStatus,
  validatePriority,
  parseCounterId,
} = require('../utils/validationUtils');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const { eventos } = require('../utils/eventos');
const { avisarPorCorreo } = require('../utils/correo');
const {
  nowLocal,
  formatLocalDate,
  formatearFechaISO,
  parseFechaInicio,
  casoConFechasLocales,
} = require('../utils/dateUtils');

// Devuelve el caso con sus fechas como texto en hora local YYYY-MM-DD HH:mm:ss (RF-48, RNF-2).
// Serializador compartido de dateUtils (mismo que usa CounterController).
const conFechasLocales = casoConFechasLocales;

// Mensajes de error (qué ocurrió, sobre qué, qué hacer) de cliente y prioridad (RF-19 a RF-21).
const MENSAJES_ENTRADA_CASO = {
  cliente_requerido: ['Falta el campo cliente', 'cliente', 'Elige un cliente del catálogo'],
  cliente_tipo_invalido: ['Dato inválido', 'cliente', 'El cliente debe enviarse como texto'],
  cliente_demasiado_largo: [
    'El cliente supera el máximo de caracteres permitidos',
    'cliente',
    'El cliente debe tener máximo 80 caracteres',
  ],
  prioridad_requerida: ['Falta la prioridad', 'prioridad', 'Elige una prioridad: Alta, Media o Baja'],
  prioridad_tipo_invalida: ['Dato inválido', 'prioridad', 'La prioridad debe enviarse como texto: Alta, Media o Baja'],
  prioridad_invalida: ['Prioridad no válida', 'prioridad', 'Elige una prioridad válida: Alta, Media o Baja'],
};

// Descripción y observaciones son opcionales: tipo texto y longitud máxima (RF-21).
const TEXTOS_OPCIONALES = {
  descripcion: {
    nombre: 'descripción',
    maximo: 1000,
    tipo: 'La descripción debe enviarse como texto',
    largo: ['La descripción supera el máximo de caracteres permitidos', 'La descripción debe tener máximo 1000 caracteres'],
  },
  observaciones: {
    nombre: 'observaciones',
    maximo: 2000,
    tipo: 'Las observaciones deben enviarse como texto',
    largo: ['Las observaciones superan el máximo de caracteres permitidos', 'Las observaciones deben tener máximo 2000 caracteres'],
  },
};

// Desde la rebanada 63b-2 el cliente de un caso es siempre uno del catálogo: sin `cliente_id` no se guarda.
const ERROR_CLIENTE_OBLIGATORIO = buildError('Falta el cliente', 'cliente', 'Elige un cliente del catálogo');

// Importante es opcional, pero si viene debe ser un booleano real (no "true", 1 ni null)
const ERROR_IMPORTANTE = buildError('Dato inválido', 'importante', 'Envía importante como true o false');

// Solo el contador escala un caso: el auxiliar no marca ni desmarca «Importante».
const ERROR_IMPORTANTE_DE_AUXILIAR = buildError(
  'Acceso denegado',
  'importante',
  'Solo tu contador puede marcar un caso como importante'
);
const cuentaEsAuxiliar = (req) => req.user.rol === 'auxiliar';
const ERROR_CASO_YA_LIGADO = buildError(
  'El caso ya tiene un cliente del catálogo',
  'caso',
  'Actualiza la lista; para cambiar el cliente usa Editar'
);

/**
 * Valida el `cliente_id` del cuerpo con la regla única de ClienteModel (rebanadas 63b-1 y 63b-2).
 * @param {Object} req - Petición Express (usa `req.body.cliente_id` y `req.user`).
 * @param {number|null} [clienteIdActual] - Al editar, el `cliente_id` que ya tiene el registro: si llega el mismo no
 *   se revalida, para que un cliente desactivado o fuera de la cartera no impida editar otros datos.
 * @returns {Promise<{ error?: Object, cliente?: { valor: number, nombre: string } }>} Vacío si no se envió.
 */
async function leerClienteDelCatalogo(req, clienteIdActual = null) {
  const enviado = req.body.cliente_id;
  if (enviado === undefined) return {};
  if (clienteIdActual !== null && enviado === Number(clienteIdActual)) {
    return { cliente: { valor: enviado, nombre: await nombreDe(enviado) } };
  }
  const resultado = await validarClienteElegible(enviado, req.user);
  return resultado.error ? { error: resultado.error } : { cliente: resultado };
}

function importanteInvalido(valor) {
  return valor !== undefined && typeof valor !== 'boolean';
}

const ERROR_FECHA_INICIO = buildError(
  'Fecha de inicio no válida',
  'fecha_inicio',
  'Usa una fecha real con formato DD-MM-AAAA o AAAA-MM-DD'
);

const ERROR_VENCIMIENTO_FALTANTE = buildError(
  'Falta la fecha de vencimiento',
  'fecha de vencimiento',
  'Indica cuándo vence el caso con formato DD-MM-AAAA'
);

const ERROR_VENCIMIENTO_INVALIDO = buildError(
  'Fecha de vencimiento no válida',
  'fecha de vencimiento',
  'Usa una fecha real con formato DD-MM-AAAA o AAAA-MM-DD'
);

const ERROR_VENCIMIENTO_ANTES_DEL_INICIO = buildError(
  'La fecha de vencimiento es anterior a la fecha de inicio',
  'fecha de vencimiento',
  'Elige una fecha de vencimiento igual o posterior a la fecha de inicio'
);

/**
 * Valida la fecha de vencimiento que captura el contador (ya no depende de la prioridad).
 * @param {*} valor - Fecha recibida (DD-MM-AAAA o AAAA-MM-DD).
 * @returns {{ error?: Object, fecha?: string }} El error listo para responder, o la fecha AAAA-MM-DD.
 */
function validarVencimiento(valor) {
  if (valor === undefined || valor === '') {
    return { error: ERROR_VENCIMIENTO_FALTANTE };
  }
  const fecha = formatearFechaISO(parseFechaInicio(valor));
  return fecha ? { fecha } : { error: ERROR_VENCIMIENTO_INVALIDO };
}

/**
 * Valida descripción u observaciones.
 * @param {'descripcion'|'observaciones'} campo - Campo del caso.
 * @param {*} valor - Valor recibido.
 * @returns {{ error?: Object, valor?: string|null }} El error listo para responder, o el valor (null si viene vacío).
 */
function validarTextoDelCaso(campo, valor) {
  const regla = TEXTOS_OPCIONALES[campo];
  const validacion = validarTextoOpcional(valor, regla.nombre, regla.maximo);
  if (validacion.estado === 'tipo_invalido') {
    return { error: buildError('Dato inválido', regla.nombre, regla.tipo) };
  }
  if (validacion.estado === 'demasiado_largo') {
    return { error: buildError(regla.largo[0], regla.nombre, regla.largo[1]) };
  }
  return { valor: validacion.estado === 'valido' ? validacion.valor : null };
}

/**
 * Valida el cuerpo de un caso nuevo (registro del contador o asignación del administrador).
 * RF-19, RF-20, RF-21.
 * @param {Object} cuerpo - req.body con cliente, prioridad, importante, descripción, observaciones y fechas.
 * @param {{ valor: number, nombre: string }|null} [clienteDelCatalogo] - Cliente ya validado por `cliente_id`: el texto
 *   enviado se ignora y el caso guarda el nombre del catálogo.
 * @returns {{ error?: Object, datos?: Object }} El error listo para responder, o los datos para CaseModel.create sin contador_id.
 */
function validarNuevoCaso(cuerpo, clienteDelCatalogo = null) {
  const { prioridad } = cuerpo;
  const cliente = clienteDelCatalogo ? clienteDelCatalogo.nombre : cuerpo.cliente;

  const validacion = validateNewCaseInput(clienteDelCatalogo ? 'cliente del catálogo' : cliente, prioridad);
  if (!validacion.valido) {
    return { error: buildError(...MENSAJES_ENTRADA_CASO[validacion.error]) };
  }

  if (importanteInvalido(cuerpo.importante)) {
    return { error: ERROR_IMPORTANTE };
  }

  // Descripción y observaciones son opcionales: ausente o vacío se guarda como null.
  const textos = {};
  for (const campo of Object.keys(TEXTOS_OPCIONALES)) {
    const resultado = validarTextoDelCaso(campo, cuerpo[campo]);
    if (resultado.error) {
      return { error: resultado.error };
    }
    textos[campo] = resultado.valor;
  }

  // Fecha de inicio: si el frontend la envía, se interpreta sin desplazar el día;
  // si no viene (o viene vacía), hoy. Una fecha inválida se rechaza antes de tocar la BD:
  // el cálculo de días hábiles no puede recibir un Invalid Date (antes colgaba el servidor).
  const fechaRecibida = cuerpo.fecha_inicio;
  const sinFecha = fechaRecibida === undefined || fechaRecibida === null || fechaRecibida === '';
  const fechaInicioFecha = sinFecha ? nowLocal() : parseFechaInicio(fechaRecibida);
  if (!fechaInicioFecha) {
    return { error: ERROR_FECHA_INICIO };
  }

  const fechaInicio = formatearFechaISO(fechaInicioFecha);
  // El vencimiento lo decide el contador según cómo avance el caso
  const vencimiento = validarVencimiento(cuerpo.fecha_vencimiento);
  if (vencimiento.error) {
    return { error: vencimiento.error };
  }
  if (vencimiento.fecha < fechaInicio) {
    return { error: ERROR_VENCIMIENTO_ANTES_DEL_INICIO };
  }

  // Último: así los demás errores de validación se siguen mostrando como antes
  if (!clienteDelCatalogo) {
    return { error: ERROR_CLIENTE_OBLIGATORIO };
  }

  const ahora = formatLocalDate(nowLocal());
  return {
    datos: {
      cliente: cliente.trim(),
      cliente_id: clienteDelCatalogo.valor,
      estado: 'Pendiente', // Siempre Pendiente, no se elige (RF-18)
      prioridad,
      importante: cuerpo.importante === true,
      descripcion: textos.descripcion,
      observaciones: textos.observaciones,
      fecha_inicio: fechaInicio,
      fecha_vencimiento: vencimiento.fecha,
      creado_en: ahora,
      actualizado_en: ahora,
    },
  };
}

/**
 * Registra un nuevo caso (solo contador autenticado).
 * RF-17, RF-18, RF-19, RF-20, RF-21.
 * @param {Object} req - Petición Express con cuerpo { cliente, prioridad } y req.user.id.
 * @param {Object} res - Respuesta Express.
 */
async function createCase(req, res) {
  if (cuentaEsAuxiliar(req) && req.body.importante === true) {
    return res.status(403).json(ERROR_IMPORTANTE_DE_AUXILIAR);
  }

  const { error: errorCliente, cliente } = await leerClienteDelCatalogo(req);
  if (errorCliente) {
    return res.status(400).json(errorCliente);
  }

  const { error, datos } = validarNuevoCaso(req.body, cliente);
  if (error) {
    return res.status(400).json(error);
  }

  // Asigna al contador autenticado (RF-17)
  const casoId = await CaseModel.create({ ...datos, contador_id: req.user.id });

  const caso = await CaseModel.findById(casoId);
  // Tiempo real: los administradores ven el caso nuevo sin recargar
  eventos.enviarARol('administrador', 'caso-actualizado', { casoId, contadorId: req.user.id });

  return res.status(201).json({
    mensaje: 'Caso registrado correctamente',
    caso: conFechasLocales(caso),
  });
}

/**
 * Edita un caso propio (solo contador autenticado, checkCaseOwnership ya verificado).
 * Campos editables: cliente, estado, prioridad, fecha de inicio, fecha de vencimiento, descripción y observaciones.
 * Todo se valida antes de guardar: con un solo dato inválido no se guarda nada.
 * El vencimiento solo cambia cuando el contador lo envía; nunca puede quedar antes del inicio.
 * @param {Object} req - Petición Express con req.caso (puesto por checkCaseOwnership) y cuerpo con los campos a cambiar.
 * @param {Object} res - Respuesta Express.
 */
async function updateCase(req, res) {
  const { cliente, estado, prioridad, fecha_inicio: fechaRecibida, fecha_vencimiento: vencimientoRecibido } = req.body;
  const casoActual = req.caso;

  // RF-AX-12: el auxiliar solo cambia el estado; el resto de los datos es del contador dueño.
  // checkCaseOwnership decide el permiso (el dueño de un auxiliar edita completo sus casos).
  const soloEstado =
    req.soloEstado !== undefined ? req.soloEstado : Number(req.user.id) !== Number(casoActual.contador_id);
  if (soloEstado) {
    const camposDelDuenio = [
      'cliente',
      'cliente_id',
      'prioridad',
      'fecha_inicio',
      'fecha_vencimiento',
      'descripcion',
      'observaciones',
      'importante',
    ];
    if (camposDelDuenio.some((campo) => req.body[campo] !== undefined)) {
      return res.status(403).json(
        buildError(
          'Acceso denegado',
          'datos del caso',
          'Como auxiliar solo puedes cambiar el estado del caso'
        )
      );
    }
  }

  const { importante } = req.body;
  if (cuentaEsAuxiliar(req) && importante !== undefined) {
    return res.status(403).json(ERROR_IMPORTANTE_DE_AUXILIAR);
  }

  const editables = [
    cliente,
    req.body.cliente_id,
    estado,
    prioridad,
    fechaRecibida,
    vencimientoRecibido,
    req.body.descripcion,
    req.body.observaciones,
    importante,
  ];
  if (editables.every((valor) => valor === undefined)) {
    return res.status(400).json(
      buildError(
        'Nada que actualizar',
        'caso',
        'Envía al menos uno de: cliente, cliente_id, estado, prioridad, fecha de inicio, fecha de vencimiento, descripción, observaciones o importante'
      )
    );
  }

  if (importanteInvalido(importante)) {
    return res.status(400).json(ERROR_IMPORTANTE);
  }

  // RF-37: un dato no textual se rechaza antes de guardar nada, para no dejar cambios a medias
  for (const [campo, valor, queHacer] of [
    ['estado', estado, 'El estado debe enviarse como texto: Pendiente, En proceso o Finalizado'],
    ['prioridad', prioridad, 'La prioridad debe enviarse como texto: Alta, Media o Baja'],
  ]) {
    if (valor !== undefined && validarCampoTexto(valor, campo).estado === 'tipo_invalido') {
      return res.status(400).json(buildError('Dato inválido', campo, queHacer));
    }
  }

  if (estado !== undefined && !validateStatus(estado)) {
    return res.status(400).json(
      buildError('Estado no válido', 'estado', 'Usa uno de estos: Pendiente, En proceso, Finalizado')
    );
  }

  if (prioridad !== undefined && !validatePriority(prioridad)) {
    return res.status(400).json(
      buildError('Prioridad no válida', 'prioridad', 'Usa una de estas: Alta, Media, Baja')
    );
  }

  // Con `cliente_id` se guarda el cliente del catálogo y el texto enviado se ignora
  const { error: errorCliente, cliente: clienteDelCatalogo } = await leerClienteDelCatalogo(req, casoActual.cliente_id);
  if (errorCliente) {
    return res.status(400).json(errorCliente);
  }

  // El cliente editado cumple las mismas reglas que al registrar (obligatorio, máximo 80)
  if (cliente !== undefined && !clienteDelCatalogo) {
    const validacion = validateNewCaseInput(cliente, prioridad ?? casoActual.prioridad);
    if (!validacion.valido) {
      return res.status(400).json(buildError(...MENSAJES_ENTRADA_CASO[validacion.error]));
    }
  }

  // Descripción y observaciones: vacías se borran (null); no enviadas, no cambian
  const textos = {};
  for (const campo of Object.keys(TEXTOS_OPCIONALES)) {
    if (req.body[campo] !== undefined) {
      const resultado = validarTextoDelCaso(campo, req.body[campo]);
      if (resultado.error) {
        return res.status(400).json(resultado.error);
      }
      textos[campo] = resultado.valor;
    }
  }

  // Al editar, la fecha de inicio no puede quedar vacía: el caso siempre tiene una
  const fechaInicioNueva = fechaRecibida === undefined ? null : parseFechaInicio(fechaRecibida);
  if (fechaRecibida !== undefined && !fechaInicioNueva) {
    return res.status(400).json(ERROR_FECHA_INICIO);
  }

  // Al editar, el vencimiento tampoco puede quedar vacío
  let fechaVencimiento;
  if (vencimientoRecibido !== undefined) {
    const vencimiento = validarVencimiento(vencimientoRecibido ?? '');
    if (vencimiento.error) {
      return res.status(400).json(vencimiento.error);
    }
    fechaVencimiento = vencimiento.fecha;
  }

  const cambiaFecha =
    fechaInicioNueva !== null && formatearFechaISO(fechaInicioNueva) !== formatearFechaISO(casoActual.fecha_inicio);

  // Inicio y vencimiento como quedarían guardados: el vencimiento nunca antes del inicio
  const inicioFinal = formatearFechaISO(fechaInicioNueva ?? casoActual.fecha_inicio);
  const vencimientoFinal = fechaVencimiento ?? formatearFechaISO(casoActual.fecha_vencimiento);
  if (inicioFinal && vencimientoFinal && vencimientoFinal < inicioFinal) {
    return res.status(400).json(ERROR_VENCIMIENTO_ANTES_DEL_INICIO);
  }

  // Cambiar el cliente solo con texto ya no vale (63b-2): se elige uno del catálogo con `cliente_id`.
  // Va al final para que los demás errores de validación se sigan mostrando como antes.
  if (cliente !== undefined && !clienteDelCatalogo) {
    return res.status(400).json(ERROR_CLIENTE_OBLIGATORIO);
  }

  // Un solo UPDATE: todos los cambios se guardan juntos o no se guarda nada
  await CaseModel.updatePatch(casoActual.id, {
    cliente: cliente === undefined || clienteDelCatalogo ? undefined : cliente.trim(),
    cliente_id: clienteDelCatalogo ? clienteDelCatalogo.valor : undefined,
    estado,
    prioridad,
    fecha_inicio: cambiaFecha ? formatearFechaISO(fechaInicioNueva) : undefined,
    fecha_vencimiento: fechaVencimiento,
    descripcion: textos.descripcion,
    observaciones: textos.observaciones,
    importante,
  });

  const caso = await CaseModel.findById(casoActual.id);

  // Si quien edita no es el dueño del caso (su auxiliar o el contador de su auxiliar),
  // avisar al dueño solo cuando de verdad cambió el estado.
  if (
    Number(req.user.id) !== Number(casoActual.contador_id) &&
    estado !== undefined &&
    estado !== casoActual.estado
  ) {
    const quienEdito = await UserModel.findById(req.user.id);
    const mensaje = `${quienEdito.nombre} cambió el estado del caso «${casoActual.cliente}».`;
    await NotificacionModel.crear({
      usuarioId: casoActual.contador_id,
      casoId: casoActual.id,
      mensaje,
    });
    eventos.enviarAUsuario(casoActual.contador_id, 'aviso-nuevo', { casoId: casoActual.id });
    void avisarPorCorreo({
      usuarioIds: [casoActual.contador_id],
      asunto: `Actualización de caso: ${casoActual.cliente}`,
      categoria: 'Casos',
      texto: mensaje,
      detalles: [
        { etiqueta: 'Cliente', valor: casoActual.cliente },
        { etiqueta: 'Estado', valor: estado },
      ],
      ruta: `/contador/casos?casoId=${casoActual.id}`,
      textoBoton: 'Ver caso',
    });
  }

  eventos.enviarARol('administrador', 'caso-actualizado', { casoId: casoActual.id, contadorId: casoActual.contador_id });

  return res.status(200).json({
    mensaje: 'Caso actualizado correctamente',
    caso: conFechasLocales(caso),
  });
}

/**
 * Límite de «Resumen del equipo» en edición (65e): el administrador no tiene límite; el contador solo toca a su
 * equipo; el auxiliar nunca asigna ni cambia prioridades.
 * @param {Object} req - Petición Express.
 * @param {number|null} duenoId - Cuenta dueña del caso o destino de la asignación.
 * @param {string} sobreQue - Texto «sobre X» del error.
 * @returns {Promise<{ mensaje: string }|null>} Error 403 en tres partes, o null si puede continuar.
 */
async function errorFueraDelEquipo(req, duenoId, sobreQue) {
  if (req.user.rol === 'administrador') return null;
  if (req.user.rol === 'auxiliar') {
    return buildError('Acceso denegado', sobreQue, 'El auxiliar no asigna casos ni cambia prioridades desde el resumen del equipo');
  }
  const equipo = await AuxiliarModel.equipoDe(req.user);
  if (duenoId !== null && equipo.miembros.includes(Number(duenoId))) return null;
  return buildError('Acceso denegado', sobreQue, 'Solo puedes hacerlo con tu equipo: tú y tus auxiliares');
}

/**
 * El administrador cambia la prioridad del caso de cualquier contador y avisa al dueño;
 * el cambio y el aviso se guardan juntos. El vencimiento no se toca (lo decide el contador).
 * Con la misma prioridad no hace nada.
 * @param {Object} req - Petición Express con params.id y cuerpo { prioridad }.
 * @param {Object} res - Respuesta Express.
 */
async function cambiarPrioridadComoAdmin(req, res) {
  const { prioridad } = req.body;

  if (prioridad === undefined) {
    return res.status(400).json(buildError(...MENSAJES_ENTRADA_CASO.prioridad_requerida));
  }
  if (validarCampoTexto(prioridad, 'prioridad').estado === 'tipo_invalido') {
    return res.status(400).json(buildError(...MENSAJES_ENTRADA_CASO.prioridad_tipo_invalida));
  }
  if (!validatePriority(prioridad)) {
    return res.status(400).json(buildError(...MENSAJES_ENTRADA_CASO.prioridad_invalida));
  }

  // Solo ids de dígitos: MariaDB convertiría '12abc' en 12 y cambiaría otro caso (RF-35)
  const casoId = parseCounterId(req.params.id);
  const casoActual = casoId ? await CaseModel.findById(casoId) : null;
  if (!casoActual) {
    return res.status(404).json(
      buildError('No se encontró el caso', 'ID del caso', 'Revisa que el caso exista y actualiza la lista')
    );
  }

  // El contador con «Resumen del despacho» en edición (105) cambia la prioridad de cualquier caso.
  if ((await nivelDeDespacho(req)) !== 'edicion') {
    const fueraDelEquipo = await errorFueraDelEquipo(req, casoActual.contador_id, 'prioridad del caso');
    if (fueraDelEquipo) return res.status(403).json(fueraDelEquipo);
  }

  if (prioridad !== casoActual.prioridad) {
    const administrador = await UserModel.findById(req.user.id);
    const mensaje = `${administrador.nombre} cambió la prioridad de «${casoActual.cliente}» de ${casoActual.prioridad} a ${prioridad}.`;

    // Quien cambia la prioridad de su propio caso (contador con la sección) no se avisa a sí mismo.
    const avisaAlDueno = Number(casoActual.contador_id) !== Number(req.user.id);
    await conTransaccion(async (ejecutar) => {
      await CaseModel.updatePatch(casoActual.id, { prioridad }, ejecutar);
      if (avisaAlDueno) {
        await NotificacionModel.crear({ usuarioId: casoActual.contador_id, casoId: casoActual.id, mensaje }, ejecutar);
      }
    });
    // Tiempo real: la campanita del dueño y los demás administradores se enteran al instante
    if (avisaAlDueno) eventos.enviarAUsuario(casoActual.contador_id, 'aviso-nuevo', { casoId: casoActual.id });
    eventos.enviarARol('administrador', 'caso-actualizado', { casoId: casoActual.id, contadorId: casoActual.contador_id });
    void avisarPorCorreo({
      usuarioIds: [casoActual.contador_id],
      asunto: `Cambio de prioridad en caso: ${casoActual.cliente}`,
      categoria: 'Casos',
      texto: mensaje,
      detalles: [
        { etiqueta: 'Cliente', valor: casoActual.cliente },
        { etiqueta: 'Prioridad', valor: prioridad },
      ],
      ruta: `/contador/casos?casoId=${casoActual.id}`,
      textoBoton: 'Ver caso',
    });
  }

  const caso = await CaseModel.findById(casoActual.id);
  return res.status(200).json({
    mensaje: 'Prioridad actualizada correctamente',
    caso: conFechasLocales(caso),
  });
}

/**
 * El administrador registra un caso a nombre de un contador y le avisa;
 * el caso y el aviso se guardan juntos. Mismas reglas que el registro del contador.
 * @param {Object} req - Petición Express con params.id (contador) y el cuerpo del caso.
 * @param {Object} res - Respuesta Express.
 */
async function asignarCaso(req, res) {
  // Solo ids de dígitos y solo cuentas con rol contador (RF-16, RF-35)
  const contadorId = parseCounterId(req.params.id);
  const fueraDelEquipo = await errorFueraDelEquipo(req, contadorId, 'contador solicitado');
  if (fueraDelEquipo) return res.status(403).json(fueraDelEquipo);
  const contador = contadorId ? await UserModel.findCounterById(contadorId) : null;
  if (!contador) {
    return res.status(404).json(
      buildError('No se encontró el contador', 'contador solicitado', 'Revisa que el contador exista y actualiza la lista')
    );
  }

  const { error: errorCliente, cliente } = await leerClienteDelCatalogo(req);
  if (errorCliente) {
    return res.status(400).json(errorCliente);
  }

  const { error, datos } = validarNuevoCaso(req.body, cliente);
  if (error) {
    return res.status(400).json(error);
  }

  const administrador = await UserModel.findById(req.user.id);
  const mensaje = `${administrador.nombre} te asignó el caso «${datos.cliente}».`;

  // Un contador que se asigna el caso a sí mismo no se avisa a sí mismo.
  const avisaAlContador = Number(contador.id) !== Number(req.user.id);
  const casoId = await conTransaccion(async (ejecutar) => {
    const id = await CaseModel.create({ ...datos, contador_id: contador.id }, ejecutar);
    if (avisaAlContador) await NotificacionModel.crear({ usuarioId: contador.id, casoId: id, mensaje }, ejecutar);
    return id;
  });
  // Tiempo real: la campanita del contador y los administradores se enteran al instante
  if (avisaAlContador) eventos.enviarAUsuario(contador.id, 'aviso-nuevo', { casoId });
  eventos.enviarARol('administrador', 'caso-actualizado', { casoId, contadorId: contador.id });
  void avisarPorCorreo({
    usuarioIds: [contador.id],
    asunto: `Nuevo caso asignado: ${datos.cliente}`,
    categoria: 'Casos',
    texto: mensaje,
    detalles: [
      { etiqueta: 'Cliente', valor: datos.cliente },
      { etiqueta: 'Prioridad', valor: datos.prioridad },
    ],
    ruta: `/contador/casos?casoId=${casoId}`,
    textoBoton: 'Ver caso',
  });

  const caso = await CaseModel.findById(casoId);
  return res.status(201).json({
    mensaje: 'Caso asignado correctamente',
    caso: conFechasLocales(caso),
  });
}

/**
 * El auxiliar registra un caso a nombre de su contador y le avisa;
 * el caso y el aviso se guardan juntos. El auxiliar debe estar asignado
 * al contador destino (RF-AX-13).
 * @param {Object} req - Petición Express con cuerpo { contador_id, cliente, prioridad, ... }.
 * @param {Object} res - Respuesta Express.
 */
async function crearCasoComoAuxiliar(req, res) {
  const contadorId = parseCounterId(req.body.contador_id);
  const contador = contadorId ? await UserModel.findCounterById(contadorId) : null;
  if (!contador) {
    return res.status(404).json(
      buildError('No se encontró el contador', 'contador solicitado', 'Revisa que el contador exista y actualiza la lista')
    );
  }

  // Solo el auxiliar de este contador puede crear casos en su nombre
  const auxiliares = await AuxiliarModel.listarAuxiliares(contadorId);
  const esAuxiliar = auxiliares.some((a) => a.id === req.user.id);
  if (!esAuxiliar) {
    return res.status(403).json(
      buildError('Acceso denegado', 'caso', 'No eres auxiliar de este contador')
    );
  }
  if (req.body.importante === true) {
    return res.status(403).json(ERROR_IMPORTANTE_DE_AUXILIAR);
  }

  const { error: errorCliente, cliente } = await leerClienteDelCatalogo(req);
  if (errorCliente) {
    return res.status(400).json(errorCliente);
  }

  const { error, datos } = validarNuevoCaso(req.body, cliente);
  if (error) {
    return res.status(400).json(error);
  }

  const auxiliar = await UserModel.findById(req.user.id);
  const mensaje = `${auxiliar.nombre} creó el caso «${datos.cliente}» para ti.`;

  const casoId = await conTransaccion(async (ejecutar) => {
    const id = await CaseModel.create({ ...datos, contador_id: contador.id }, ejecutar);
    await NotificacionModel.crear({ usuarioId: contador.id, casoId: id, mensaje }, ejecutar);
    return id;
  });
  // Tiempo real: la campanita del contador y los administradores se enteran al instante
  eventos.enviarAUsuario(contador.id, 'aviso-nuevo', { casoId });
  eventos.enviarARol('administrador', 'caso-actualizado', { casoId, contadorId: contador.id });
  void avisarPorCorreo({
    usuarioIds: [contador.id],
    asunto: `Nuevo caso asignado: ${datos.cliente}`,
    categoria: 'Casos',
    texto: mensaje,
    detalles: [
      { etiqueta: 'Cliente', valor: datos.cliente },
      { etiqueta: 'Prioridad', valor: datos.prioridad },
    ],
    ruta: `/contador/casos?casoId=${casoId}`,
    textoBoton: 'Ver caso',
  });

  const caso = await CaseModel.findById(casoId);
  return res.status(201).json({
    mensaje: 'Caso creado correctamente',
    caso: conFechasLocales(caso),
  });
}

/**
 * El contador registra un caso nuevo a nombre de uno de sus auxiliares y le avisa;
 * el caso y el aviso se guardan juntos. Puede marcarlo como importante.
 * @param {Object} req - Petición Express con cuerpo { auxiliar_id, cliente, prioridad, ... }.
 * @param {Object} res - Respuesta Express.
 */
async function crearCasoParaMiAuxiliar(req, res) {
  const auxiliarId = parseCounterId(req.body.auxiliar_id);
  const auxiliar = auxiliarId ? await UserModel.findById(auxiliarId) : null;
  if (!auxiliar || auxiliar.rol !== 'auxiliar') {
    return res.status(404).json(
      buildError('No se encontró el auxiliar', 'auxiliar solicitado', 'Revisa que el auxiliar exista y actualiza la lista')
    );
  }

  const misAuxiliares = await AuxiliarModel.listarAuxiliares(req.user.id);
  if (!misAuxiliares.some((a) => a.id === auxiliar.id)) {
    return res.status(403).json(
      buildError('Acceso denegado', 'auxiliar', 'No es tu auxiliar. Elige uno de los auxiliares de tu equipo')
    );
  }

  const { error: errorCliente, cliente } = await leerClienteDelCatalogo(req);
  if (errorCliente) {
    return res.status(400).json(errorCliente);
  }

  const { error, datos } = validarNuevoCaso(req.body, cliente);
  if (error) {
    return res.status(400).json(error);
  }

  const contador = await UserModel.findById(req.user.id);
  const mensaje = `${contador.nombre} te asignó el caso «${datos.cliente}».`;

  const casoId = await conTransaccion(async (ejecutar) => {
    const id = await CaseModel.create({ ...datos, contador_id: auxiliar.id }, ejecutar);
    await NotificacionModel.crear({ usuarioId: auxiliar.id, casoId: id, mensaje }, ejecutar);
    return id;
  });
  // Tiempo real: la campanita del auxiliar y los administradores se enteran al instante
  eventos.enviarAUsuario(auxiliar.id, 'aviso-nuevo', { casoId });
  eventos.enviarARol('administrador', 'caso-actualizado', { casoId, contadorId: auxiliar.id });
  void avisarPorCorreo({
    usuarioIds: [auxiliar.id],
    asunto: `Nuevo caso asignado: ${datos.cliente}`,
    categoria: 'Casos',
    texto: mensaje,
    detalles: [
      { etiqueta: 'Cliente', valor: datos.cliente },
      { etiqueta: 'Prioridad', valor: datos.prioridad },
    ],
    ruta: `/contador/casos?casoId=${casoId}`,
    textoBoton: 'Ver caso',
  });

  const caso = await CaseModel.findById(casoId);
  return res.status(201).json({
    mensaje: 'Caso asignado correctamente',
    caso: conFechasLocales(caso),
  });
}

/**
 * El contador pasa un caso suyo o de uno de sus auxiliares a otra persona de su equipo
 * (él mismo o un auxiliar). Solo cambia el dueño; los avisos se guardan en la misma transacción.
 * Con «Resumen del despacho» en edición (105) pasa el caso de cualquier persona a cualquier contador o auxiliar.
 * @param {Object} req - Petición Express con params.id y cuerpo { responsable_id }.
 * @param {Object} res - Respuesta Express.
 */
async function pasarCaso(req, res) {
  const casoId = parseCounterId(req.params.id);
  const caso = casoId ? await CaseModel.findById(casoId) : null;
  const contadorId = Number(req.user.id);
  const delDespacho = (await nivelDeDespacho(req)) === 'edicion';
  const misAuxiliares = delDespacho ? [] : await AuxiliarModel.listarAuxiliares(contadorId);
  const equipo = [{ id: contadorId }, ...misAuxiliares];

  // Un caso ajeno se trata como inexistente para no revelar que existe
  if (!caso || (!delDespacho && !equipo.some((p) => Number(p.id) === Number(caso.contador_id)))) {
    return res.status(404).json(
      buildError('No se encontró el caso', 'ID del caso', 'Revisa que el caso exista y actualiza la lista')
    );
  }

  const nuevoId = parseCounterId(req.body.responsable_id);
  const nuevo = !nuevoId
    ? null
    : delDespacho
      ? await UserModel.findContadorOAuxiliarById(nuevoId)
      : equipo.find((p) => Number(p.id) === nuevoId);
  if (!nuevo) {
    return res.status(400).json(
      buildError(
        'Responsable no válido',
        'responsable',
        delDespacho ? 'Elige a un contador o a un auxiliar' : 'Elige a ti o a uno de tus auxiliares'
      )
    );
  }

  const anteriorId = Number(caso.contador_id);
  if (nuevoId === anteriorId) {
    return res.status(400).json(
      buildError(
        'El caso ya es de esa persona',
        'responsable',
        delDespacho ? 'Elige a otra persona' : 'Elige a otra persona de tu equipo'
      )
    );
  }

  const contador = await UserModel.findById(contadorId);
  const nombreNuevo = nuevoId === contadorId ? null : nuevo.nombre;
  const mensajeNuevo = `${contador.nombre} te pasó el caso «${caso.cliente}».`;
  const mensajePierde = nombreNuevo
    ? `${contador.nombre} te quitó el caso «${caso.cliente}» y se lo pasó a ${nombreNuevo}.`
    : `${contador.nombre} te quitó el caso «${caso.cliente}» y lo regresó a su lista.`;

  // El UPDATE es condicional: si el dueño o el equipo cambiaron desde la lectura, no cambia nada ni avisa
  const cambio = await conTransaccion(async (ejecutar) => {
    const cambiado = delDespacho
      ? await CaseModel.cambiarResponsableDespacho(caso.id, { anteriorId, nuevoId }, ejecutar)
      : await CaseModel.cambiarResponsable(caso.id, { anteriorId, nuevoId, contadorId }, ejecutar);
    if (!cambiado) return false;
    if (nuevoId !== contadorId) {
      await NotificacionModel.crear({ usuarioId: nuevoId, casoId: caso.id, mensaje: mensajeNuevo }, ejecutar);
    }
    if (anteriorId !== contadorId) {
      await NotificacionModel.crear({ usuarioId: anteriorId, casoId: caso.id, mensaje: mensajePierde }, ejecutar);
    }
    return true;
  });
  if (!cambio) {
    return res.status(409).json(
      buildError('El caso cambió mientras lo pasabas', 'caso', 'Actualiza la lista e inténtalo de nuevo')
    );
  }
  // Tiempo real: campanita de quien recibe y de quien pierde el caso; administradores al instante
  if (nuevoId !== contadorId) {
    eventos.enviarAUsuario(nuevoId, 'aviso-nuevo', { casoId: caso.id });
    void avisarPorCorreo({
      usuarioIds: [nuevoId],
      asunto: `Te pasaron un caso: ${caso.cliente}`,
      categoria: 'Casos',
      texto: mensajeNuevo,
      detalles: [
        { etiqueta: 'Cliente', valor: caso.cliente },
        { etiqueta: 'Prioridad', valor: caso.prioridad },
      ],
      ruta: `/contador/casos?casoId=${caso.id}`,
      textoBoton: 'Ver caso',
    });
  }
  if (anteriorId !== contadorId) {
    eventos.enviarAUsuario(anteriorId, 'aviso-nuevo', { casoId: caso.id });
    void avisarPorCorreo({
      usuarioIds: [anteriorId],
      asunto: `Cambio de responsable en caso: ${caso.cliente}`,
      categoria: 'Casos',
      texto: mensajePierde,
      detalles: [{ etiqueta: 'Cliente', valor: caso.cliente }],
      ruta: '/contador/casos',
      textoBoton: 'Ver mis casos',
    });
  }
  eventos.enviarARol('administrador', 'caso-actualizado', { casoId: caso.id, contadorId: nuevoId });

  const actualizado = await CaseModel.findById(caso.id);
  return res.status(200).json({
    mensaje: 'Caso pasado correctamente',
    caso: conFechasLocales(actualizado),
  });
}

/**
 * GET /casos/sin-cliente — Casos propios (`contador_id` = la cuenta) que aún no tienen cliente del catálogo,
 * con su texto actual y hasta tres sugerencias entre los clientes que la persona puede elegir (rebanada 63c).
 * @param {Object} req - Petición Express.
 * @param {Object} res - Respuesta Express.
 */
async function casosSinCliente(req, res) {
  const filas = await CaseModel.findSinClienteDe(Number(req.user.id));
  return res.status(200).json({ casos: await agregarSugerencias(req.user, filas) });
}

/**
 * PUT /casos/:id/cliente — El dueño liga uno de sus casos con un cliente del catálogo (rebanada 63c). Solo pone
 * `cliente_id`: el texto no cambia. Un caso ajeno da 403 y uno que ya tiene cliente, 409. Queda en la bitácora.
 * @param {Object} req - Petición Express (`req.body.cliente_id`).
 * @param {Object} res - Respuesta Express.
 */
async function ligarCasoACliente(req, res) {
  const id = parseCounterId(req.params.id);
  const caso = id === null ? null : await CaseModel.findById(id);
  if (!caso) {
    return res.status(id === null ? 400 : 404).json(buildError('Caso no encontrado', 'caso', 'Actualiza la lista y vuelve a intentarlo'));
  }
  if (Number(caso.contador_id) !== Number(req.user.id)) {
    return res.status(403).json(buildError('Acceso denegado', 'caso', 'Solo quien lleva el caso puede ligarlo con un cliente'));
  }
  if (caso.cliente_id !== null) return res.status(409).json(ERROR_CASO_YA_LIGADO);

  const elegido = await validarClienteElegible((req.body ?? {}).cliente_id, req.user);
  if (elegido.error) return res.status(400).json(elegido.error);
  if (!(await CaseModel.ligarCliente(id, elegido.valor))) return res.status(409).json(ERROR_CASO_YA_LIGADO);

  bitacora.registrar('caso_ligado_a_cliente', req, { tabla: 'casos', registroId: id, clienteId: elegido.valor });
  return res.status(200).json({ mensaje: 'Caso ligado al cliente correctamente', caso: { id, cliente_id: elegido.valor, cliente: caso.cliente } });
}

module.exports = { casosSinCliente, ligarCasoACliente, createCase, updateCase, cambiarPrioridadComoAdmin, asignarCaso, crearCasoComoAuxiliar, crearCasoParaMiAuxiliar, pasarCaso };
