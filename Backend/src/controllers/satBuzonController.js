const crypto = require('node:crypto');
const SatBuzonModel = require('../models/SatBuzonModel');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');
const ClienteModel = require('../models/ClienteModel');
const { leerCertificado } = require('../utils/certificadoSat');
const { pedirPorEfirma } = require('./satOrdenController');

/** Buzón cifrado de e.firma (rebanada 133a): llave pública de la PC del motor. */

const BITS_MINIMOS = 3072;

const llaveInvalida = (detalle) => buildError('La llave pública no es válida', 'el buzón de e.firma', detalle);

// Un único bloque PEM «PUBLIC KEY» (SPKI); espacios y saltos al inicio y al final se toleran, nada más.
const UN_SOLO_BLOQUE = /^-----BEGIN PUBLIC KEY-----[A-Za-z0-9+/=\s]+-----END PUBLIC KEY-----$/;

/** Huella SHA-256 (hex) del DER SPKI de una llave pública, para la bitácora (nunca el PEM). */
const huellaDe = (pem) =>
  crypto.createHash('sha256').update(crypto.createPublicKey(pem).export({ type: 'spki', format: 'der' })).digest('hex');

/** Huella de la llave guardada antes; null si no había o ya no se puede leer. */
function huellaAnterior(pem) {
  try {
    return pem ? huellaDe(pem) : null;
  } catch {
    return null;
  }
}

/**
 * Lee un PEM como llave pública RSA SPKI.
 * @returns {{ error: string }|{ pem: string }} El error, o la llave en su forma normalizada.
 */
function validarLlavePublica(texto) {
  if (typeof texto !== 'string' || !texto.trim()) return { error: 'Envía la llave pública en llave_publica' };
  const pem = texto.trim();
  // Una llave privada nunca debe llegar a guardarse (el GET la daría a quien tenga la sección).
  try {
    crypto.createPrivateKey(pem);
    return { error: 'Es una llave privada: envía solo la llave pública' };
  } catch {
    // No es privada: es lo esperado.
  }
  if (!UN_SOLO_BLOQUE.test(pem)) {
    return { error: 'Envía solo un bloque «BEGIN PUBLIC KEY … END PUBLIC KEY», sin texto alrededor' };
  }
  let llave;
  try {
    llave = crypto.createPublicKey(pem);
  } catch {
    return { error: 'El texto no es una llave pública en formato PEM' };
  }
  if (llave.asymmetricKeyType !== 'rsa') return { error: 'La llave debe ser RSA' };
  if (llave.asymmetricKeyDetails.modulusLength < BITS_MINIMOS) return { error: `La llave debe ser de ${BITS_MINIMOS} bits o más` };
  return { pem: llave.export({ type: 'spki', format: 'pem' }) };
}

/** PUT /sat/buzon/llave-publica — la PC del motor sube su llave pública (clave del programa, sin sesión). */
async function subirLlavePublica(req, res) {
  const validada = validarLlavePublica(req.body && req.body.llave_publica);
  if (validada.error) return res.status(400).json(llaveInvalida(validada.error));
  const anterior = await SatBuzonModel.obtenerLlavePublica();
  await SatBuzonModel.guardarLlavePublica(validada.pem);
  bitacora.registrar('sat_llave_buzon_actualizada', req, {
    huella_nueva: huellaDe(validada.pem),
    huella_anterior: huellaAnterior(anterior),
  });
  return res.json({ mensaje: 'Llave pública guardada' });
}

/** GET /sat/efirma/llave-publica — la llave con la que el navegador cifra (sesión + sección «efirma»). */
async function obtenerLlavePublica(req, res) {
  const llave = await SatBuzonModel.obtenerLlavePublica();
  if (!llave) {
    return res
      .status(503)
      .json(buildError('El equipo del motor aún no está conectado', 'el buzón de e.firma', 'Avisa a sistemas para que lo conecte'));
  }
  return res.json({ llave_publica: llave });
}

// Tamaños de lo cifrado en el navegador: AES-GCM usa IV de 12 bytes y RSA-OAEP de 3072 bits da 384 bytes.
const BYTES_IV = 12;
const BYTES_LLAVE_CIFRADA = 384;
const BYTES_MAX_PAQUETE = 64 * 1024;
const BYTES_MAX_CER = 16 * 1024;
const SOBRE_SOLICITUD = 'la solicitud de e.firma';

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** @returns {Buffer|null} Los bytes de un base64 no vacío y bien formado; null si no lo es. */
function desdeBase64(texto) {
  if (typeof texto !== 'string' || texto.length % 4 !== 0 || !BASE64.test(texto)) return null;
  return Buffer.from(texto, 'base64');
}

/** Nombre del titular (CN) del certificado, para decir de quién es cuando el RFC no está en el catálogo; vacío si no se lee. */
function titularDe(cer) {
  try {
    return new crypto.X509Certificate(cer).subject.match(/^CN=(.+)$/m)?.[1].trim() ?? '';
  } catch {
    return '';
  }
}

/** POST /sat/efirma/solicitudes — el contador deja la e.firma de un cliente (cifrada en su navegador). */
async function crearSolicitud(req, res) {
  const cuerpo = req.body || {};
  const cer = desdeBase64(cuerpo.cer_b64);
  const llaveCifrada = desdeBase64(cuerpo.llave_cifrada);
  const iv = desdeBase64(cuerpo.iv);
  const paquete = desdeBase64(cuerpo.paquete_cifrado);
  const mal = (queOcurrio, queHacer) => res.status(400).json(buildError(queOcurrio, SOBRE_SOLICITUD, queHacer));
  if (!cer || cer.length > BYTES_MAX_CER) return mal('Falta el certificado (.cer)', 'Elige el archivo .cer de la e.firma');
  if (!llaveCifrada || llaveCifrada.length !== BYTES_LLAVE_CIFRADA || !iv || iv.length !== BYTES_IV || !paquete) {
    return mal('Los datos cifrados no son válidos', 'Vuelve a elegir los archivos e inténtalo de nuevo');
  }
  if (paquete.length > BYTES_MAX_PAQUETE) {
    return res.status(413).json(buildError('El paquete cifrado es demasiado grande', SOBRE_SOLICITUD, 'Revisa que el archivo .key sea el de la e.firma'));
  }

  let certificado;
  try {
    certificado = leerCertificado(cer);
  } catch (error) {
    if (error.code !== 'CERTIFICADO_INVALIDO') throw error;
    return mal(error.message, 'Elige el archivo .cer de la e.firma');
  }
  if (certificado.vencido) {
    return mal(`La e.firma está vencida desde el ${certificado.venceEn}`, 'Renueva la e.firma en el SAT y vuelve a intentarlo');
  }

  const clienteElegido = cuerpo.cliente_id;
  const eligioCliente = clienteElegido !== undefined && clienteElegido !== null;
  let cliente;
  if (eligioCliente) {
    // La persona eligió el cliente (rebanada 135): debe ser de su cartera. Si no tiene RFC, se le guarda el del .cer.
    const elegible = await ClienteModel.validarClienteElegible(clienteElegido, req.user);
    if (elegible.error) {
      const datoInvalido = !Number.isSafeInteger(clienteElegido) || clienteElegido <= 0;
      return res.status(datoInvalido ? 400 : 403).json(elegible.error);
    }
    cliente = { id: elegible.valor, nombre: elegible.nombre };
  } else {
    cliente = await SatBuzonModel.clientePorRfc(certificado.rfc);
    if (!cliente || !cliente.activo) {
      return res.status(422).json({
        ...buildError(
          `El RFC ${certificado.rfc} no está en ningún cliente activo del catálogo`,
          SOBRE_SOLICITUD,
          'Elige a qué cliente de tu cartera pertenece'
        ),
        codigo: 'RFC_SIN_CLIENTE',
        rfc: certificado.rfc,
        titular: titularDe(cer),
      });
    }
    const elegible = await ClienteModel.validarClienteElegible(cliente.id, req.user);
    if (elegible.error) {
      return res.status(403).json(buildError('Ese cliente no está en tu cartera', SOBRE_SOLICITUD, 'Pide a un administrador que te lo asigne'));
    }
  }

  await SatBuzonModel.vencerAntiguas();
  const creada = await SatBuzonModel.crearSolicitudSiNoHayPendiente({
    rfc: certificado.rfc,
    clienteId: cliente.id,
    usuarioId: Number(req.user.id),
    nombreCliente: cliente.nombre,
    venceEfirma: certificado.venceEn,
    cer,
    llaveCifrada,
    iv,
    paqueteCifrado: paquete,
    completarRfcDelCliente: eligioCliente,
  });
  if (creada.resultado === 'pendiente') {
    return res
      .status(409)
      .json(buildError('Ya hay una solicitud pendiente de ese RFC', SOBRE_SOLICITUD, 'Espera a que se registre o cancélala para subir otra'));
  }
  if (creada.resultado === 'otro_rfc') {
    return res.status(409).json({
      ...buildError(
        `Ese cliente ya tiene otro RFC (${creada.rfcDelCliente})`,
        SOBRE_SOLICITUD,
        'Elige otro cliente, o pide a un administrador que revise el catálogo'
      ),
      codigo: 'CLIENTE_CON_OTRO_RFC',
    });
  }
  if (creada.resultado === 'rfc_de_otro_cliente') {
    return res.status(409).json({
      ...buildError(
        `Otro cliente del catálogo ya tiene el RFC ${certificado.rfc}`,
        SOBRE_SOLICITUD,
        'Pide a un administrador que revise el catálogo de clientes'
      ),
      codigo: 'RFC_DE_OTRO_CLIENTE',
    });
  }
  const id = creada.id;
  if (creada.rfcCompletado) {
    bitacora.registrar('sat_cliente_rfc_completado', req, { cliente_id: cliente.id, rfc: certificado.rfc });
  }
  bitacora.registrar('sat_efirma_solicitada', req, { solicitud_id: id, rfc: certificado.rfc, cliente_id: cliente.id });
  return res.status(201).json({
    id,
    rfc: certificado.rfc,
    nombre_cliente: cliente.nombre,
    vence_efirma: certificado.venceEn,
    estado: 'pendiente',
    rfc_completado: creada.rfcCompletado,
  });
}

/** GET /sat/efirma/solicitudes — las propias; el administrador ve todas. Nunca el .cer ni lo cifrado. */
async function listarSolicitudes(req, res) {
  await SatBuzonModel.vencerAntiguas();
  const filas = await SatBuzonModel.listarSolicitudes(req.user.rol === 'administrador' ? null : Number(req.user.id));
  return res.json(filas);
}

/** DELETE /sat/efirma/solicitudes/:id — cancela una pendiente (quien la subió o el administrador). */
async function cancelarSolicitud(req, res) {
  const id = Number(req.params.id);
  await SatBuzonModel.vencerAntiguas();
  const solicitud = Number.isSafeInteger(id) && id > 0 ? await SatBuzonModel.solicitudPorId(id) : undefined;
  if (!solicitud) {
    return res.status(404).json(buildError('La solicitud no existe', SOBRE_SOLICITUD, 'Actualiza la lista'));
  }
  if (req.user.rol !== 'administrador' && solicitud.usuario_id !== Number(req.user.id)) {
    return res.status(403).json(buildError('Esa solicitud la subió otra persona', SOBRE_SOLICITUD, 'Solo quien la subió o un administrador puede cancelarla'));
  }
  if (!(await SatBuzonModel.borrarPendiente(id))) {
    return res.status(409).json(buildError('La solicitud ya no está pendiente', SOBRE_SOLICITUD, 'Solo se cancelan las pendientes; actualiza la lista'));
  }
  bitacora.registrar('sat_efirma_cancelada', req, { solicitud_id: id, rfc: solicitud.rfc });
  return res.json({ mensaje: 'Solicitud cancelada' });
}

const BYTES_MAX_MENSAJE = 500;

/** GET /sat/buzon/pendientes — la PC del motor recoge las solicitudes por registrar (clave del programa, sin sesión). */
async function listarPendientes(req, res) {
  await SatBuzonModel.vencerAntiguas();
  const filas = await SatBuzonModel.listarPendientesParaMotor();
  bitacora.registrar('sat_efirma_recogida', req, { cantidad: filas.length });
  return res.json(
    filas.map((f) => ({
      id: f.id,
      rfc: f.rfc,
      nombre_cliente: f.nombre_cliente,
      cer: f.cer.toString('base64'),
      llave_cifrada: f.llave_cifrada.toString('base64'),
      iv: f.iv.toString('base64'),
      paquete_cifrado: f.paquete_cifrado.toString('base64'),
    }))
  );
}

/** POST /sat/buzon/solicitudes/:id/resultado — la PC del motor reporta si registró la e.firma (clave del programa). */
async function recibirResultado(req, res) {
  const id = Number(req.params.id);
  const { ok, mensaje, reintentar = false } = req.body || {};
  if (typeof ok !== 'boolean' || typeof reintentar !== 'boolean' || typeof mensaje !== 'string' || mensaje.length > BYTES_MAX_MENSAJE) {
    return res
      .status(400)
      .json(buildError('El resultado no es válido', SOBRE_SOLICITUD, `Envía ok (verdadero o falso) y un mensaje de hasta ${BYTES_MAX_MENSAJE} caracteres`));
  }
  const solicitud = Number.isSafeInteger(id) && id > 0 ? await SatBuzonModel.solicitudPorId(id) : undefined;
  if (!solicitud) {
    return res.status(404).json(buildError('La solicitud no existe', SOBRE_SOLICITUD, 'Puede que se haya cancelado'));
  }
  // Una falla del equipo del motor no es culpa de los archivos: se conservan cifrados y se vuelve a intentar.
  const seReintenta = !ok && reintentar;
  const guardado = seReintenta ? await SatBuzonModel.posponerPorFalla(id, mensaje) : await SatBuzonModel.registrarResultado(id, ok, mensaje);
  if (!guardado) {
    return res.status(409).json(buildError('La solicitud ya no está pendiente', SOBRE_SOLICITUD, 'No hace falta reportarla de nuevo'));
  }
  bitacora.registrar('sat_efirma_procesada', req, { solicitud_id: id, rfc: solicitud.rfc, ok, reintentar: seReintenta });
  // Rebanada 174: la e.firma recién registrada se descarga sola.
  if (ok) await pedirPorEfirma(solicitud.usuario_id, req);
  return res.json({ mensaje: 'Resultado guardado' });
}

module.exports = {
  subirLlavePublica,
  obtenerLlavePublica,
  crearSolicitud,
  listarSolicitudes,
  cancelarSolicitud,
  listarPendientes,
  recibirResultado,
};
