const { buildError } = require('./errorUtils');

/**
 * Reglas de los datos del cliente que se agregaron después del alta de Documentos: si está dictaminado, si es de
 * transporte, física o moral (rebanada 170), entrega anual (171), contactos adicionales (172) y
 * responsable del contacto (182). Las usan el alta y la edición de Ajustes y de la cartera propia. Funciones puras, sin base de datos.
 */

const TIPOS_DE_PERSONA = ['fisica', 'moral'];
const TIPOS_DE_CONTACTO = ['correo', 'whatsapp'];
const MAX_CONTACTOS_POR_TIPO = 5;
const MAX_NOMBRE_DE_CONTACTO = 80;
const CORREO_VALIDO = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
// Días de cada mes; febrero admite el 29 (en un año no bisiesto se usa el 28).
const DIAS_DEL_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const ERROR_DICTAMINADA = buildError('El valor no es válido', 'dictaminada', 'Envía verdadero o falso');
const ERROR_TRANSPORTE = buildError('El valor no es válido', 'transporte', 'Envía verdadero o falso');
const ERROR_TIPO_PERSONA = buildError('El tipo de persona no es válido', 'tipo de persona', 'Elige persona física o persona moral');
const ERROR_TIPO_NO_COINCIDE = buildError(
  'El tipo de persona no coincide con el RFC',
  'tipo de persona',
  'Un RFC de 12 caracteres es de persona moral y uno de 13, de persona física; corrige uno de los dos'
);
const ERROR_ENTREGA_ANUAL = buildError(
  'La fecha de entrega anual no es válida',
  'entrega anual',
  'Elige un día que exista en el mes, o deja al cliente como mensual'
);
const ERROR_RESPONSABLE = buildError(
  'El responsable del contacto no es válido',
  'responsable del contacto',
  `Escribe su nombre, hasta ${MAX_NOMBRE_DE_CONTACTO} caracteres`
);
const ERROR_FALTA_RESPONSABLE = buildError(
  'Falta el nombre de quien atiende el correo o el teléfono de la empresa',
  'responsable del contacto',
  'Escribe el nombre de esa persona'
);
const errorDeContactos = (queOcurrio, queHacer) => buildError(queOcurrio, 'contactos', queHacer);

/**
 * Tipo de persona que dice un RFC. Los genéricos (público en general y extranjeros) no dicen nada.
 * @param {string|null} rfc
 * @returns {'fisica'|'moral'|null}
 */
function tipoDeRfc(rfc) {
  if (!rfc || /^X[AE]XX010101000$/i.test(rfc)) return null;
  if (/^[A-ZÑ&]{3}\d{6}[A-Z0-9]{3}$/i.test(rfc)) return 'moral';
  if (/^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/i.test(rfc)) return 'fisica';
  return null;
}

/** @param {{ anual_mes: number|null, anual_dia: number|null }} fila @returns {string|null} «MM-DD», o null si es mensual. */
function entregaAnualDe({ anual_mes: mes, anual_dia: dia }) {
  return mes && dia ? `${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}` : null;
}

/** Deja un número de WhatsApp como «+52…»: diez dígitos se toman como México. @returns {string|null} null si no es válido. */
function normalizarWhatsapp(valor) {
  if (!/^\+?[\d\s().-]+$/.test(valor)) return null;
  const digitos = valor.replace(/\D/g, '');
  if (digitos.length === 10 && !valor.startsWith('+')) return `+52${digitos}`;
  return digitos.length >= 11 && digitos.length <= 15 ? `+${digitos}` : null;
}

/** @returns {{ error: Object }|{ contactos: Array<{ tipo: string, valor: string, nombre: string|null, recibe_avisos: boolean }> }} */
function leerContactos(lista) {
  if (!Array.isArray(lista)) return { error: errorDeContactos('La lista de contactos no es válida', 'Actualiza la página y vuelve a intentarlo') };
  const contactos = [];
  const vistos = new Set();
  for (const enviado of lista) {
    const { tipo, valor, nombre, recibe_avisos: recibe = true } = enviado ?? {};
    const texto = typeof valor === 'string' ? valor.trim() : '';
    const etiqueta = nombre === null || nombre === undefined ? '' : nombre;
    if (!TIPOS_DE_CONTACTO.includes(tipo) || typeof etiqueta !== 'string' || etiqueta.trim().length > MAX_NOMBRE_DE_CONTACTO || typeof recibe !== 'boolean') {
      return { error: errorDeContactos('Un contacto tiene datos no válidos', `Revisa el tipo y el nombre (hasta ${MAX_NOMBRE_DE_CONTACTO} caracteres)`) };
    }
    if (tipo === 'correo' && (texto.length > 150 || !CORREO_VALIDO.test(texto))) {
      return { error: errorDeContactos('Un correo adicional no tiene un formato válido', 'Escríbelo como contacto@empresa.com o quítalo') };
    }
    const limpio = tipo === 'correo' ? texto : normalizarWhatsapp(texto);
    if (limpio === null) {
      return { error: errorDeContactos('Un número de WhatsApp no es válido', 'Escribe 10 dígitos, o el número con la lada del país') };
    }
    const llave = `${tipo}:${limpio.toLowerCase()}`;
    if (vistos.has(llave)) return { error: errorDeContactos('Hay un contacto repetido', 'Quita el que sobra') };
    vistos.add(llave);
    contactos.push({ tipo, valor: limpio, nombre: etiqueta.trim() || null, recibe_avisos: recibe });
  }
  if (TIPOS_DE_CONTACTO.some((tipo) => contactos.filter((c) => c.tipo === tipo).length > MAX_CONTACTOS_POR_TIPO)) {
    return { error: errorDeContactos('Hay demasiados contactos', `Deja hasta ${MAX_CONTACTOS_POR_TIPO} correos y ${MAX_CONTACTOS_POR_TIPO} números de WhatsApp adicionales`) };
  }
  return { contactos };
}

/**
 * Lee del cuerpo de la petición los datos adicionales; los que no se envían no aparecen en el resultado.
 * @param {Object} cuerpo
 * @returns {{ error: Object }|{ datos: { dictaminada?: boolean, transporte?: boolean, tipo_persona?: string|null,
 *   anual_mes?: number|null, anual_dia?: number|null, contactos?: Array<Object>, responsable?: string|null } }}
 */
function leerDatosAdicionales(cuerpo) {
  const datos = {};
  if (cuerpo.dictaminada !== undefined) {
    if (typeof cuerpo.dictaminada !== 'boolean') return { error: ERROR_DICTAMINADA };
    datos.dictaminada = cuerpo.dictaminada;
  }
  if (cuerpo.transporte !== undefined) {
    if (typeof cuerpo.transporte !== 'boolean') return { error: ERROR_TRANSPORTE };
    datos.transporte = cuerpo.transporte;
  }
  if (cuerpo.tipo_persona !== undefined) {
    if (cuerpo.tipo_persona !== null && !TIPOS_DE_PERSONA.includes(cuerpo.tipo_persona)) return { error: ERROR_TIPO_PERSONA };
    datos.tipo_persona = cuerpo.tipo_persona;
  }
  if (cuerpo.entrega_anual !== undefined) {
    datos.anual_mes = null;
    datos.anual_dia = null;
    if (cuerpo.entrega_anual !== null) {
      const partes = /^(\d{2})-(\d{2})$/.exec(cuerpo.entrega_anual);
      const [mes, dia] = partes ? [Number(partes[1]), Number(partes[2])] : [0, 0];
      if (dia < 1 || !(dia <= DIAS_DEL_MES[mes - 1])) return { error: ERROR_ENTREGA_ANUAL };
      datos.anual_mes = mes;
      datos.anual_dia = dia;
    }
  }
  if (cuerpo.contactos !== undefined) {
    const { error, contactos } = leerContactos(cuerpo.contactos);
    if (error) return { error };
    datos.contactos = contactos;
  }
  if (cuerpo.responsable !== undefined) {
    const responsable = cuerpo.responsable ?? '';
    if (typeof responsable !== 'string' || responsable.trim().length > MAX_NOMBRE_DE_CONTACTO) return { error: ERROR_RESPONSABLE };
    datos.responsable = responsable.trim() || null;
  }
  return { datos };
}

module.exports = { CORREO_VALIDO, ERROR_TIPO_NO_COINCIDE, ERROR_FALTA_RESPONSABLE, tipoDeRfc, entregaAnualDe, normalizarWhatsapp, leerDatosAdicionales };
