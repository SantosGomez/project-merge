const HonorarioModel = require('../models/HonorarioModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/**
 * Controladores de /honorarios (rebanada 66b). Desde la 107 las rutas exigen nivel `edicion`: el alcance es siempre total.
 */

const MAX_ENTERO = 2147483647;
const MAX_CONCEPTO = 255;
const MAX_COMENTARIOS = 1000;
const FORMATO_PERIODO = /^(\d{4})-(0[1-9]|1[0-2])$/;
const FORMATO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const FORMATO_MONTO = /^\d{1,10}(\.\d{1,2})?$/;
const FORMATO_PORCENTAJE = /^\d{1,3}(\.\d{1,2})?$/;
const CENTESIMAS_DE_100 = 10000;
/** Campos en pesos que dejaron de aceptarse en la 109 (ahora son los `pct_*`). */
const CAMPOS_EN_PESOS_RETIRADOS = ['participacion_encargado', 'participacion_equipo', 'participacion_alex', 'participacion_otros'];
const CAMPOS_PORCENTAJE_EN_TEXTO = 'pct_encargado, pct_equipo, pct_alex y pct_otros';
const CAMPOS_OBLIGATORIOS_EN_ALTA = ['periodo', 'encargado_id', 'cliente_id', 'concepto', 'honorarios_total'];

const ERROR_NO_ENCONTRADA = buildError(
  'No se encontró la fila',
  'honorarios',
  'Actualiza la lista y elige una fila que exista',
);
const ERROR_ID = buildError('El identificador no es válido', 'la fila de honorarios', 'Actualiza la lista y elige una fila');

/** Error de validación de un campo (400): la parte «sobre» nombra el campo. */
const errorDeCampo = (campo, queOcurrio, queHacer) => ({ error: buildError(queOcurrio, `el campo ${campo}`, queHacer) });

function leerId(valor) {
  return /^[1-9]\d{0,9}$/.test(String(valor)) ? Number(valor) : null;
}

function leerEntero(valor, minimo) {
  const numero = typeof valor === 'string' && /^\d+$/.test(valor.trim()) ? Number(valor) : valor;
  return Number.isInteger(numero) && numero >= minimo && numero <= MAX_ENTERO ? numero : null;
}

function mesActual() {
  const hoy = new Date();
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
}

/** Fecha local de hoy como `AAAA-MM-DD` (nunca `toISOString()`, que da la fecha UTC). */
function fechaDeHoy() {
  const hoy = new Date();
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
}

/** Interpreta `AAAA-MM-DD` sin pasar por `new Date('AAAA-MM-DD')` (se leería como UTC). */
function esFechaReal(texto) {
  const partes = FORMATO_FECHA.exec(texto);
  if (!partes) return false;
  const [anio, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const fecha = new Date(anio, mes - 1, dia);
  return fecha.getFullYear() === anio && fecha.getMonth() === mes - 1 && fecha.getDate() === dia;
}

/** Lee un monto con a lo más dos decimales, sin signo. @returns {string|null} Texto con dos decimales. */
function leerMonto(valor) {
  let texto = '';
  if (typeof valor === 'number' && Number.isFinite(valor)) texto = String(valor);
  else if (typeof valor === 'string') texto = valor.trim();
  return FORMATO_MONTO.test(texto) ? HonorarioModel.centavosATexto(HonorarioModel.aCentavos(texto)) : null;
}

/** Lee un porcentaje de 0 a 100 con a lo más dos decimales. @returns {string|null} Texto con dos decimales. */
function leerPorcentaje(valor) {
  let texto = '';
  if (typeof valor === 'number' && Number.isFinite(valor)) texto = String(valor);
  else if (typeof valor === 'string') texto = valor.trim();
  if (!FORMATO_PORCENTAJE.test(texto)) return null;
  const centesimas = HonorarioModel.aCentavos(texto);
  return centesimas <= CENTESIMAS_DE_100 ? HonorarioModel.centavosATexto(centesimas) : null;
}

/** Valida y normaliza un campo. @returns {{valor: *}|{error: Object}} */
function normalizarCampo(campo, valor) {
  const aMonto = () => {
    const monto = leerMonto(valor);
    return monto === null
      ? errorDeCampo(campo, 'El monto no es válido', 'Escribe un monto de cero o más, con máximo 2 decimales')
      : { valor: monto };
  };
  switch (campo) {
    case 'periodo': {
      const periodo = typeof valor === 'string' ? valor.trim() : '';
      return FORMATO_PERIODO.test(periodo) && Number(periodo.slice(0, 4)) >= 2000
        ? { valor: `${periodo}-01` }
        : errorDeCampo(campo, 'El mes no es válido', 'Elige un mes con el formato AAAA-MM, por ejemplo 2026-06');
    }
    case 'encargado_id':
    case 'cliente_id': {
      const id = leerEntero(valor, 1);
      return id === null
        ? errorDeCampo(campo, 'La selección no es válida', 'Elige una opción de la lista')
        : { valor: id };
    }
    case 'caso_id': {
      if (valor === null) return { valor: null };
      const id = leerEntero(valor, 1);
      return id === null
        ? errorDeCampo(campo, 'El caso no es válido', 'Elige un caso de la lista o déjalo vacío')
        : { valor: id };
    }
    case 'concepto': {
      const concepto = typeof valor === 'string' ? valor.trim() : '';
      return concepto.length >= 1 && concepto.length <= MAX_CONCEPTO
        ? { valor: concepto }
        : errorDeCampo(campo, 'El concepto no es válido', `Escribe el concepto del trabajo, de 1 a ${MAX_CONCEPTO} caracteres`);
    }
    case 'honorarios_total':
      return aMonto();
    case 'pct_encargado':
    case 'pct_equipo':
    case 'pct_alex':
    case 'pct_otros': {
      if (valor === null) return { valor: '0.00' };
      const porcentaje = leerPorcentaje(valor);
      return porcentaje === null
        ? errorDeCampo(campo, 'El porcentaje no es válido', 'Escribe un porcentaje de 0 a 100, con máximo 2 decimales')
        : { valor: porcentaje };
    }
    case 'minutos_trabajo': {
      if (valor === null) return { valor: null };
      const minutos = typeof valor === 'number' ? leerEntero(valor, 0) : null;
      return minutos === null
        ? errorDeCampo(campo, 'El tiempo de trabajo no es válido', 'Escribe los minutos como un número entero de cero o más')
        : { valor: minutos };
    }
    case 'fecha_cobro_1':
    case 'fecha_cobro_2': {
      const numero = campo === 'fecha_cobro_1' ? '1' : '2';
      if (valor === null) return { valor: null };
      if (typeof valor !== 'string' || !esFechaReal(valor)) {
        return errorDeCampo(campo, `La fecha del cobro ${numero} no es válida`, 'Escribe una fecha real con el formato AAAA-MM-DD');
      }
      // AAAA-MM-DD se compara como texto contra la fecha local de hoy.
      return valor > fechaDeHoy()
        ? errorDeCampo(campo, `La fecha del cobro ${numero} es posterior a hoy`, 'Escribe la fecha en que se cobró, hoy o antes')
        : { valor };
    }
    case 'fecha_inicio':
    case 'fecha_fin':
      // Pueden ser futuras: no tienen el tope de «hasta hoy» de la fecha de cobro.
      if (valor === null) return { valor: null };
      return typeof valor === 'string' && esFechaReal(valor)
        ? { valor }
        : errorDeCampo(campo, 'La fecha no es válida', 'Escribe una fecha real con el formato AAAA-MM-DD o déjala vacía');
    case 'factura':
      return typeof valor === 'boolean'
        ? { valor }
        : errorDeCampo(campo, 'El valor de factura no es válido', 'Envía true si se factura o false si no se factura');
    case 'comentarios': {
      if (valor === null) return { valor: null };
      if (typeof valor !== 'string') {
        return errorDeCampo(campo, 'Los comentarios no son válidos', 'Escribe los comentarios como texto o déjalos vacíos');
      }
      const comentarios = valor.trim();
      return comentarios.length > MAX_COMENTARIOS
        ? errorDeCampo(campo, 'Los comentarios son demasiado largos', `Escribe como máximo ${MAX_COMENTARIOS} caracteres`)
        : { valor: comentarios === '' ? null : comentarios };
    }
    default:
      return errorDeCampo(campo, 'El campo no se puede editar', 'Quita ese campo de la petición');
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
 * Reglas que dependen de la base y de los demás campos. `final` es la fila como quedaría;
 * `cambiados` son las claves que la petición toca (lo que no cambia no se vuelve a exigir).
 * @returns {Promise<{error: Object}|null>}
 */
async function validarFila(final, cambiados) {
  if (cambiados.includes('encargado_id') && !(await HonorarioModel.puedeSerEncargado(final.encargado_id))) {
    return errorDeCampo(
      'encargado_id',
      'La persona encargada no es válida',
      'Elige una cuenta con rol contador o administrador'
    );
  }
  if (cambiados.includes('cliente_id') && !(await HonorarioModel.clienteActivoExiste(final.cliente_id))) {
    return errorDeCampo('cliente_id', 'El cliente no existe o está inactivo', 'Elige un cliente activo del catálogo');
  }
  if (
    final.caso_id !== null &&
    (cambiados.includes('caso_id') || cambiados.includes('cliente_id')) &&
    !(await HonorarioModel.casoEsDelCliente(final.caso_id, final.cliente_id))
  ) {
    return errorDeCampo('caso_id', 'El caso no existe o es de otro cliente', 'Elige un caso del mismo cliente o déjalo vacío');
  }
  // El cobro 2 necesita el 1 (quitar el 1 con el 2 puesto se rechaza: hay que quitar el 2 primero o ambos a la vez).
  if (final.fecha_cobro_2 && !final.fecha_cobro_1) {
    return errorDeCampo('fecha_cobro_2', 'El cobro 2 no puede existir sin el cobro 1', 'Escribe primero la fecha del cobro 1 o quita también la del cobro 2');
  }
  if (final.fecha_cobro_1 && final.fecha_cobro_2 && final.fecha_cobro_2 < final.fecha_cobro_1) {
    return errorDeCampo('fecha_cobro_2', 'La fecha del cobro 2 es anterior a la del cobro 1', 'Escribe una fecha del cobro 2 igual o posterior a la del cobro 1');
  }
  if (final.fecha_inicio && final.fecha_fin && final.fecha_fin < final.fecha_inicio) {
    // AAAA-MM-DD se compara como texto.
    return errorDeCampo('fecha_fin', 'La fecha final es anterior a la de inicio', 'Escribe una fecha final igual o posterior a la de inicio');
  }
  // Se suma en centésimas de punto (enteros) para no arrastrar errores de punto flotante.
  const repartido = HonorarioModel.CAMPOS_DE_PORCENTAJE.reduce((suma, campo) => suma + HonorarioModel.aCentavos(final[campo]), 0);
  if (repartido > CENTESIMAS_DE_100) {
    return errorDeCampo(
      CAMPOS_PORCENTAJE_EN_TEXTO,
      'Los porcentajes suman más de 100 %',
      'Baja alguno para que la suma no pase de 100 %',
    );
  }
  return null;
}

/** Lee `anio` (4 cifras, de 2000 a 2100). @returns {{valor: number}|{error: Object}} */
function leerAnio(texto) {
  const anio = typeof texto === 'string' && /^\d{4}$/.test(texto) ? Number(texto) : null;
  return anio !== null && anio >= 2000 && anio <= 2100
    ? { valor: anio }
    : errorDeCampo('anio', 'El año no es válido', 'Escribe un año de 4 cifras entre 2000 y 2100, por ejemplo 2026');
}

/**
 * GET /honorarios?periodo=AAAA-MM — Filas del mes con sus totales.
 * GET /honorarios?anio=AAAA — Los 12 meses del año, cada uno con sus filas y totales, y la suma del año.
 */
async function listar(req, res) {
  const { anio: textoAnio, periodo: textoPeriodo } = req.query;
  if (textoAnio !== undefined && textoPeriodo !== undefined) {
    return res.status(400).json(
      errorDeCampo('anio', 'No se puede pedir un año y un mes a la vez', 'Envía solo anio o solo periodo').error,
    );
  }
  let anio = null;
  let periodo = null;
  if (textoAnio !== undefined) {
    anio = leerAnio(textoAnio);
    if (anio.error) return res.status(400).json(anio.error);
  } else {
    periodo = normalizarCampo('periodo', textoPeriodo === undefined ? mesActual() : textoPeriodo);
    if (periodo.error) return res.status(400).json(periodo.error);
  }

  if (anio) {
    const { meses, totales } = await HonorarioModel.listarDelAnio(anio.valor);
    return res.status(200).json({ anio: String(anio.valor), meses, totales });
  }
  const { honorarios, totales } = await HonorarioModel.listarDelMes(periodo.valor);
  return res.status(200).json({ periodo: periodo.valor.slice(0, 7), honorarios, totales });
}

/** POST /honorarios — Alta. */
async function crear(req, res) {
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  for (const campo of CAMPOS_OBLIGATORIOS_EN_ALTA) {
    if (cuerpo[campo] === undefined || cuerpo[campo] === null) {
      return res.status(400).json(errorDeCampo(campo, 'Falta un dato obligatorio', 'Completa el campo antes de guardar').error);
    }
  }
  const retirado = CAMPOS_EN_PESOS_RETIRADOS.find((campo) => cuerpo[campo] !== undefined);
  if (retirado) return res.status(400).json(normalizarCampo(retirado, cuerpo[retirado]).error);
  const campos = HonorarioModel.COLUMNAS_EDITABLES.filter((c) => cuerpo[c] !== undefined);
  const normalizado = normalizarCampos(cuerpo, campos);
  if (normalizado.error) return res.status(400).json(normalizado.error);

  const final = {
    caso_id: null,
    pct_encargado: '0.00',
    pct_equipo: '0.00',
    pct_alex: '0.00',
    pct_otros: '0.00',
    minutos_trabajo: null,
    fecha_cobro_1: null,
    fecha_cobro_2: null,
    fecha_inicio: null,
    fecha_fin: null,
    factura: false,
    comentarios: null,
    ...normalizado.valores,
  };
  const invalida = await validarFila(final, campos);
  if (invalida) return res.status(400).json(invalida.error);

  const id = await HonorarioModel.crear(final, Number(req.user.id));
  bitacora.registrar('honorario_creado', req, {
    honorarioId: id,
    clienteId: final.cliente_id,
    encargadoId: final.encargado_id,
  });
  return res.status(201).json({ honorario: await HonorarioModel.obtener(id) });
}

/** PATCH /honorarios/:id — Cualquier campo editable. */
async function editar(req, res) {
  const id = leerId(req.params.id);
  if (id === null) return res.status(400).json(ERROR_ID);
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const claves = Object.keys(cuerpo);

  if (claves.length === 0) {
    return res.status(400).json(errorDeCampo('minutos_trabajo', 'No hay nada que guardar', 'Envía al menos un campo para cambiar').error);
  }
  const desconocido = claves.find((clave) => !HonorarioModel.COLUMNAS_EDITABLES.includes(clave));
  if (desconocido) return res.status(400).json(normalizarCampo(desconocido, cuerpo[desconocido]).error);

  const actual = await HonorarioModel.obtener(id);
  if (!actual) {
    return res.status(404).json(ERROR_NO_ENCONTRADA);
  }

  const normalizado = normalizarCampos(cuerpo, claves);
  if (normalizado.error) return res.status(400).json(normalizado.error);
  const final = { ...actual, ...normalizado.valores };
  const invalida = await validarFila(final, claves);
  if (invalida) return res.status(400).json(invalida.error);

  await HonorarioModel.actualizar(id, normalizado.valores);
  bitacora.registrar('honorario_editado', req, { honorarioId: id, campos: claves.join(',') });
  return res.status(200).json({ honorario: await HonorarioModel.obtener(id) });
}

/** DELETE /honorarios/:id — Borrado. */
async function borrar(req, res) {
  const id = leerId(req.params.id);
  if (id === null) return res.status(400).json(ERROR_ID);
  const actual = await HonorarioModel.obtener(id);
  if (!actual) return res.status(404).json(ERROR_NO_ENCONTRADA);
  await HonorarioModel.borrar(id);
  bitacora.registrar('honorario_borrado', req, { honorarioId: id, clienteId: actual.cliente_id });
  return res.status(200).json({ mensaje: 'Fila de honorarios borrada' });
}

const MAX_BUSQUEDA = 100;

/** GET /honorarios/opciones/encargados — Cuentas que pueden ser la persona encargada (contador o administrador). */
async function opcionesEncargados(req, res) {
  return res.status(200).json({ encargados: await HonorarioModel.listarEncargados() });
}

/** GET /honorarios/opciones/clientes?q= — Clientes activos del catálogo, con filtro opcional por clave o razón social. */
async function opcionesClientes(req, res) {
  const texto = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (texto.length > MAX_BUSQUEDA) {
    return res.status(400).json(
      errorDeCampo('q', 'El texto de búsqueda es demasiado largo', `Escribe como máximo ${MAX_BUSQUEDA} caracteres`).error,
    );
  }
  return res.status(200).json({ clientes: await HonorarioModel.listarClientesActivos(texto) });
}

/** GET /honorarios/opciones/casos?cliente_id= — Casos de un cliente, para ligar uno a la fila. */
async function opcionesCasos(req, res) {
  const clienteId = typeof req.query.cliente_id === 'string' ? leerId(req.query.cliente_id) : null;
  if (clienteId === null) {
    return res.status(400).json(
      errorDeCampo('cliente_id', 'El cliente no es válido', 'Elige un cliente de la lista').error,
    );
  }
  return res.status(200).json({ casos: await HonorarioModel.listarCasosDelCliente(clienteId) });
}

module.exports = { listar, crear, editar, borrar, opcionesEncargados, opcionesClientes, opcionesCasos };
