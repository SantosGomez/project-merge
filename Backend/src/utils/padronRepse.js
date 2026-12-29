/**
 * Consulta al padrón público del REPSE (rebanada 189). No hay servicio oficial para sistemas: se hace lo mismo que la
 * página (sesión, búsqueda por RFC y detalle). La dirección es fija y va una consulta a la vez.
 */

const BASE = 'https://repse.stps.gob.mx';
const TIEMPO_MAXIMO_MS = 15000;
const MAXIMO_CANDIDATOS = 5;

/** Fallo del portal; `estado` es el HTTP que responde la app (502 o 504). Nunca significa «no aparece». */
class ErrorDePadron extends Error {
  constructor(motivo, estado = 502, sinConfirmar = false) {
    super(motivo);
    this.estado = estado;
    this.sinConfirmar = sinConfirmar; // hay un registro no vigente, pero el portal no dice de qué RFC es
  }
}

const texto = (valor, max) =>
  (typeof valor === 'string' || typeof valor === 'number') && String(valor).trim() ? String(valor).trim().slice(0, max) : null;

/** `AAAA-MM-DD` tomado del texto del portal (sin pasar por la zona horaria), o null si no es una fecha real. */
function fechaDe(valor) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valor ?? ''));
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === m[0] ? m[0] : null;
}

/** Datos del detalle, validados y recortados a lo que cabe en la tabla. */
function registroDe(cuerpo, resultado) {
  const data = cuerpo.data ?? {};
  const fechaRegistro = fechaDe(data.fecha_registro);
  const abreviatura = texto(data.abreviatura, 10);
  const numero = texto(data.num_emi, 10);
  const actividades = Array.isArray(cuerpo.actividades) ? cuerpo.actividades : [];
  return {
    resultado,
    folio: texto(data.folio, 20),
    aviso: abreviatura && numero && fechaRegistro ? `${abreviatura}-${numero}/${fechaRegistro.slice(0, 4)}` : null,
    razonSocial: texto(data.razon_social, 255),
    entidad: texto(data.entidad, 80),
    municipio: texto(data.municipio, 120),
    fechaRegistro,
    fechaVencimiento: fechaDe(data.fecha_vencimiento_registro),
    servicios: actividades.map((a) => texto(a?.descripcion, 300)).filter(Boolean).slice(0, 50),
  };
}

async function consultar(rfc, pedirAlPortal, signal) {
  const pedir = async (ruta, opciones = {}) => {
    // Sin seguir redirecciones: cualquier estado distinto de 200 es fallo del portal.
    const respuesta = await pedirAlPortal(`${BASE}${ruta}`, { ...opciones, redirect: 'manual', signal });
    if (respuesta.status !== 200) throw new ErrorDePadron(`estado ${respuesta.status}`);
    return respuesta;
  };
  const pedirJson = async (ruta, opciones) => {
    const cuerpo = await (await pedir(ruta, opciones)).json();
    if (cuerpo?.success !== true) throw new ErrorDePadron('respuesta sin éxito');
    return cuerpo;
  };

  const inicio = await pedir('/');
  const cookies = inicio.headers.getSetCookie().map((c) => c.split(';')[0]);
  await inicio.arrayBuffer();
  const xsrf = cookies.find((c) => c.startsWith('XSRF-TOKEN='));
  if (!xsrf) throw new ErrorDePadron('sin sesión del portal');
  const headers = { Cookie: cookies.join('; '), 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' };

  const { results } = await pedirJson(`/busca_razon_social?term=${encodeURIComponent(rfc)}`, { headers });
  if (!Array.isArray(results)) throw new ErrorDePadron('búsqueda sin lista de resultados');

  // La búsqueda del portal es por coincidencia parcial: solo cuenta el detalle cuyo RFC sea idéntico.
  let sinRfc = false;
  for (const candidato of results.slice(0, MAXIMO_CANDIDATOS)) {
    const formulario = new FormData();
    formulario.set('razon_social', String(candidato?.id));
    const cuerpo = await pedirJson('/buscar-padron', {
      method: 'POST',
      headers: { ...headers, 'X-XSRF-TOKEN': decodeURIComponent(xsrf.slice('XSRF-TOKEN='.length)) },
      body: formulario,
    });
    // Solo se conocen 1 (vigente) y 0 (sin registro vigente): otro valor es un cambio de formato, no una baja.
    if (!['0', '1'].includes(String(cuerpo.registro)) || typeof cuerpo.registro === 'object') {
      throw new ErrorDePadron('«registro» desconocido');
    }
    const vigente = String(cuerpo.registro) === '1';
    const suRfc = texto(cuerpo.data?.rfc, 20)?.toUpperCase();
    if (suRfc === rfc) {
      const registro = registroDe(cuerpo, vigente ? 'vigente' : 'sin_vigencia');
      // Hay registros vigentes con el vencimiento en null; ausente o con otro formato sí es un fallo.
      if (vigente && !registro.fechaVencimiento && cuerpo.data.fecha_vencimiento_registro !== null) {
        throw new ErrorDePadron('vencimiento con otro formato');
      }
      return registro;
    }
    if (!suRfc) {
      if (vigente) throw new ErrorDePadron('detalle sin RFC');
      sinRfc = true; // sin registro vigente el portal responde solo `registro: 0`
    }
  }
  if (sinRfc) throw new ErrorDePadron('sin registro vigente y sin RFC que lo confirme', 502, true);
  if (results.length > MAXIMO_CANDIDATOS) throw new ErrorDePadron('demasiados resultados sin RFC idéntico');
  return { resultado: 'no_aparece' };
}

let cola = Promise.resolve();

/**
 * Busca un RFC en el padrón. Espera su turno; el tope de tiempo cubre la consulta completa.
 * @param {string} rfc - RFC válido en mayúsculas.
 * @param {{ fetch?: Function, tiempoMaximo?: number }} [opciones]
 * @returns {Promise<Object>} `{ resultado: 'vigente'|'sin_vigencia'|'no_aparece', folio?, … }`.
 * @throws {ErrorDePadron} Si el portal falla, tarda demasiado o cambia de formato.
 */
function consultarPadron(rfc, { fetch: pedirAlPortal = (...a) => globalThis.fetch(...a), tiempoMaximo = TIEMPO_MAXIMO_MS } = {}) {
  const turno = cola.then(async () => {
    try {
      return await consultar(rfc, pedirAlPortal, AbortSignal.timeout(tiempoMaximo));
    } catch (error) {
      if (error instanceof ErrorDePadron) throw error;
      const tarde = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw new ErrorDePadron(error?.name ?? 'error', tarde ? 504 : 502);
    }
  });
  cola = turno.catch(() => {});
  return turno;
}

module.exports = { consultarPadron, ErrorDePadron };
