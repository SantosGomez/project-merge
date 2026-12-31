const PortalesModel = require('../models/PortalesModel');
const ClienteModel = require('../models/ClienteModel');
const RepseModel = require('../models/RepseModel');
const { CORREO_VALIDO } = require('../utils/datosCliente');
const { leerCertificado } = require('../utils/certificadoSat');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/**
 * Portales del cliente (rebanada 201). El permiso de la sección lo exige la ruta; aquí se exige además que el cliente
 * sea elegible para quien consulta. La bitácora lleva id, portal y cliente: nunca correo, contraseña ni contenido.
 */

const PORTALES = ['repse', 'infonavit', 'idse'];
const REGISTRO_PATRONAL = /^[A-Z0-9]\d{10}$/;
const RFC_DE_PERSONA_FISICA = /^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const BYTES_IV = 12;
const BYTES_LLAVE_CIFRADA = 384;
const BYTES_MAX_PAQUETE = 64 * 1024;
const BYTES_MAX_CER = 16 * 1024;
const MENSAJE_MAXIMO = 500;
const SOBRE_ACCESO = 'el acceso al portal';

/** @returns {Buffer|null} Los bytes de un base64 no vacío y bien formado. */
function desdeBase64(texto) {
  if (typeof texto !== 'string' || texto.length % 4 !== 0 || !BASE64.test(texto)) return null;
  return Buffer.from(texto, 'base64');
}

/** @returns {Promise<number|null>} El id del cliente si se puede usar; si no, ya respondió 404 o 403. */
async function clientePermitido(req, res) {
  const clienteId = Number(req.params.clienteId);
  if (!(await PortalesModel.existeCliente(clienteId))) {
    res.status(404).json(buildError('No se encontró el cliente', 'el catálogo', 'Actualiza la pantalla y elige otro cliente'));
    return null;
  }
  const elegible = await ClienteModel.validarClienteElegible(clienteId, req.user);
  if (elegible.error) {
    res.status(403).json(elegible.error);
    return null;
  }
  return clienteId;
}

/**
 * GET /sat/repse/:clienteId — «¿Requiere REPSE?» y la e.firma de la empresa que ya se registró en Monitoreo SAT, que
 * también sirve para entrar al REPSE. Se cambia con el PATCH de la misma ruta (`repseController`).
 */
async function obtenerRepse(req, res) {
  const cliente = await RepseModel.obtener(Number(req.params.clienteId), req.user);
  if (!cliente) {
    return res.status(404).json(buildError('No se encontró el cliente', 'tu cartera', 'Actualiza la pantalla y elige otro cliente'));
  }
  const efirmaSat = await PortalesModel.efirmaDelSat(RepseModel.normalizarRfc(cliente.rfc), cliente.efirmaDias);
  return res.json({ requiere: cliente.requiere, efirma_sat: efirmaSat });
}

/** GET /sat/efirma/clientes/:clienteId — «¿Descargar constancia y opinión 32-D?» (rebanada 208). */
async function obtenerDescargaSat(req, res) {
  const clienteId = await clientePermitido(req, res);
  if (clienteId === null) return undefined;
  return res.json({ descargar: await PortalesModel.descargaSat(clienteId) });
}

/** PATCH /sat/efirma/clientes/:clienteId — `{ descargar: true|false }` */
async function cambiarDescargaSat(req, res) {
  const descargar = req.body?.descargar;
  if (typeof descargar !== 'boolean') {
    return res.status(400).json(buildError('Dato inválido', '«¿Descargar constancia y opinión 32-D?»', 'Elige «Sí» o «No»'));
  }
  const clienteId = await clientePermitido(req, res);
  if (clienteId === null) return undefined;
  await PortalesModel.guardarDescargaSat(clienteId, descargar);
  bitacora.registrar('sat_descarga_marcada', req, { clienteId, descargar });
  return res.json({ descargar });
}

/** GET /sat/buzon/sin-descarga — A quién no le descarga el motor la constancia ni la 32-D. */
async function sinDescargaParaMotor(req, res) {
  return res.json({ rfcs: await PortalesModel.rfcsSinDescargaSat() });
}

/** GET /sat/accesos/:clienteId */
async function listarAccesos(req, res) {
  const clienteId = await clientePermitido(req, res);
  if (clienteId === null) return undefined;
  return res.json({ accesos: await PortalesModel.listarAccesos(clienteId) });
}

/**
 * Lee el cuerpo de una captura.
 * @param {string} rfcDelCliente - En el REPSE el certificado debe ser de la propia empresa.
 * @returns {{ error: [string, string], estado?: number }|{ datos: Object }}
 */
function leerAcceso(cuerpo, rfcDelCliente) {
  const mal = (queOcurrio, queHacer, estado) => ({ error: [queOcurrio, queHacer], estado });
  const { portal } = cuerpo;
  if (!PORTALES.includes(portal)) return mal('El portal no es válido', 'Elige REPSE, Infonavit empresas o IDSE');

  const llaveCifrada = desdeBase64(cuerpo.llave_cifrada);
  const iv = desdeBase64(cuerpo.iv);
  const paqueteCifrado = desdeBase64(cuerpo.paquete_cifrado);
  if (llaveCifrada?.length !== BYTES_LLAVE_CIFRADA || iv?.length !== BYTES_IV || !paqueteCifrado) {
    return mal('Los datos cifrados no son válidos', 'Vuelve a capturar la contraseña e inténtalo de nuevo');
  }
  if (paqueteCifrado.length > BYTES_MAX_PAQUETE) {
    return mal('El paquete cifrado es demasiado grande', 'Revisa que el archivo .key sea el de la e.firma', 413);
  }
  const cifrado = { portal, llaveCifrada, iv, paqueteCifrado };

  if (portal === 'infonavit') {
    const identificador = String(cuerpo.identificador ?? '').replace(/[\s-]+/g, '').toUpperCase();
    if (!REGISTRO_PATRONAL.test(identificador)) {
      return mal('El registro patronal no es válido', 'Escribe los 11 caracteres del registro patronal');
    }
    const correo = typeof cuerpo.correo === 'string' ? cuerpo.correo.trim() : '';
    if (correo.length > 150 || !CORREO_VALIDO.test(correo)) return mal('El correo no es válido', 'Revisa el correo de acceso al portal');
    return { datos: { ...cifrado, identificador, correo, venceEfirma: null, cer: null } };
  }

  const esRepse = portal === 'repse';
  const elige = `Elige el .cer ${esRepse ? 'de la empresa' : 'del representante legal'}`;
  if (esRepse && !rfcDelCliente) return mal('El cliente no tiene RFC', 'Captura primero su RFC en «Datos»');
  const cer = desdeBase64(cuerpo.cer_b64);
  if (!cer || cer.length > BYTES_MAX_CER) return mal('Falta el certificado (.cer)', elige);
  let certificado;
  try {
    certificado = leerCertificado(cer);
  } catch (error) {
    if (error.code !== 'CERTIFICADO_INVALIDO') throw error;
    return mal(error.message, elige);
  }
  if (esRepse && certificado.rfc !== rfcDelCliente) {
    return mal('El certificado no es de este cliente', 'Usa la e.firma de la empresa, con el mismo RFC que tiene en «Datos»');
  }
  if (!esRepse && !RFC_DE_PERSONA_FISICA.test(certificado.rfc)) {
    return mal('El certificado no es de una persona física', 'Usa la e.firma del representante legal, no la de la empresa');
  }
  if (certificado.vencido) {
    return mal(`La e.firma está vencida desde el ${certificado.venceEn}`, 'Renueva la e.firma en el SAT y vuelve a intentarlo');
  }
  return { datos: { ...cifrado, identificador: certificado.rfc, correo: null, venceEfirma: certificado.venceEn, cer } };
}

/** POST /sat/accesos/:clienteId */
async function capturarAcceso(req, res) {
  const clienteId = await clientePermitido(req, res);
  if (clienteId === null) return undefined;
  const leido = leerAcceso(req.body || {}, await PortalesModel.rfcDelCliente(clienteId));
  if (leido.error) {
    const [queOcurrio, queHacer] = leido.error;
    return res.status(leido.estado ?? 400).json(buildError(queOcurrio, SOBRE_ACCESO, queHacer));
  }
  const id = await PortalesModel.guardarAcceso({ ...leido.datos, clienteId, usuarioId: Number(req.user.id) });
  if (id === null) {
    return res
      .status(409)
      .json(
        buildError(
          leido.datos.portal === 'idse' ? 'Ya hay otro representante legal en el IDSE' : 'Ya hay una e.firma con otro RFC para el REPSE',
          SOBRE_ACCESO,
          'Quita la anterior antes de agregar esta'
        )
      );
  }
  bitacora.registrar('cliente_acceso_capturado', req, { acceso_id: id, portal: leido.datos.portal, cliente_id: clienteId });
  return res.status(201).json({ id });
}

/** DELETE /sat/accesos/:clienteId/:id */
async function retirarAcceso(req, res) {
  const clienteId = await clientePermitido(req, res);
  if (clienteId === null) return undefined;
  const id = Number(req.params.id);
  const retirado = Number.isSafeInteger(id) && id > 0 ? await PortalesModel.retirarAcceso(clienteId, id) : null;
  if (!retirado) {
    return res.status(404).json(buildError('El acceso no existe', SOBRE_ACCESO, 'Actualiza la pantalla'));
  }
  bitacora.registrar('cliente_acceso_retirado', req, { acceso_id: id, portal: retirado.portal, cliente_id: clienteId });
  return res.json({ mensaje: 'Acceso quitado' });
}

/** GET /sat/buzon/accesos — lo que la PC del motor tiene por guardar o borrar (clave del programa). */
async function accesosParaMotor(req, res) {
  const filas = await PortalesModel.listarParaMotor();
  const b64 = (valor) => (valor ? valor.toString('base64') : null);
  return res.json(
    filas.map((f) => {
      bitacora.registrar('cliente_acceso_recogida', req, { acceso_id: f.id, portal: f.portal, cliente_id: f.cliente_id });
      const base = { id: f.id, version: f.version, estado: f.estado, portal: f.portal, identificador: f.identificador };
      if (f.estado === 'borrar') return base;
      return {
        ...base,
        correo: f.correo,
        cer: b64(f.cer),
        llave_cifrada: b64(f.llave_cifrada),
        iv: b64(f.iv),
        paquete_cifrado: b64(f.paquete_cifrado),
      };
    })
  );
}

/** POST /sat/buzon/accesos/:id/resultado — la PC del motor reporta (clave del programa). */
async function resultadoDeAcceso(req, res) {
  const id = Number(req.params.id);
  const { version, ok, mensaje, reintentar = false } = req.body || {};
  const valido =
    Number.isSafeInteger(version) &&
    typeof ok === 'boolean' &&
    typeof reintentar === 'boolean' &&
    typeof mensaje === 'string' &&
    mensaje.length <= MENSAJE_MAXIMO;
  if (!valido) {
    return res
      .status(400)
      .json(buildError('El resultado no es válido', SOBRE_ACCESO, `Envía version, ok y un mensaje de hasta ${MENSAJE_MAXIMO} caracteres`));
  }
  // Si el cliente se borró mientras el motor guardaba, la versión sube y este resultado ya no se acepta.
  await PortalesModel.retirarSinCliente();
  const acceso = Number.isSafeInteger(id) && id > 0 ? await PortalesModel.accesoPorId(id) : undefined;
  if (!acceso) {
    return res.status(404).json(buildError('El acceso no existe', SOBRE_ACCESO, 'No hace falta reportarlo de nuevo'));
  }
  const aplicado = await PortalesModel.registrarResultado(id, { version, estadoLeido: acceso.estado, ok, mensaje, reintentar });
  if (!aplicado) {
    return res.status(409).json(buildError('El acceso cambió mientras se procesaba', SOBRE_ACCESO, 'Se recogerá de nuevo'));
  }
  bitacora.registrar('cliente_acceso_resultado', req, {
    acceso_id: id,
    portal: acceso.portal,
    cliente_id: acceso.cliente_id,
    ok,
    reintentar: !ok && reintentar,
  });
  return res.json({ mensaje: 'Resultado guardado' });
}

module.exports = {
  obtenerDescargaSat,
  cambiarDescargaSat,
  sinDescargaParaMotor,
  obtenerRepse,
  listarAccesos,
  capturarAcceso,
  retirarAcceso,
  accesosParaMotor,
  resultadoDeAcceso,
};
