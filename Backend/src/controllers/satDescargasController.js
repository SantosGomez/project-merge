const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const SatOrdenModel = require('../models/SatOrdenModel');
const RepseModel = require('../models/RepseModel');
const { marcadosParaMotor } = require('./imssController');
const { rutasMotor, correrScript } = require('./satMotorController');
const { claveDelEnviador } = require('../config/sat');
const { buildError } = require('../utils/errorUtils');
const bitacora = require('../utils/bitacoraSeguridad');

/**
 * Descargas del REPSE y del IMSS pedidas desde «Seguridad social» (rebanada 206), de todos los clientes marcados «Sí». Con el
 * motor en este equipo se lanzan aquí; si no, queda una orden que recoge la PC del despacho. En los dos casos el programa
 * avisa cómo terminó. Estados: pendiente → en_curso → terminada, o error.
 */

const PORTALES = new Map([
  ['repse', { clave: 'descarga_repse', programa: 'repse_diario.py', marcados: RepseModel.listarParaMotor }],
  ['imss', { clave: 'descarga_imss', programa: 'imss_diario.py', marcados: marcadosParaMotor }],
]);
const SOBRE = 'la descarga del portal';
// La tarea de Windows corta a las 2 horas.
const MINUTOS_SIN_RESPUESTA = 150;
const MAX_MENSAJE = 500;
const SIN_AVISO = 'La descarga se cerró sin avisar cómo terminó. Avisa a sistemas.';
// En la misma PC viven la llave del buzón y las copias de los accesos de producción, y los números se repiten: las locales van
// aparte. Sin una llave local, el programa no recoge accesos y sigue con las e.firmas del Monitoreo SAT.
const COPIAS_LOCALES = 'DelGrowFlow-accesos-local';
const LLAVE_LOCAL = 'DelGrowFlow-buzon-local';

const ahora = () => new Date().toISOString();
const NO_EXISTE = buildError('Portal no disponible', SOBRE, 'Elige REPSE o IMSS');

function estadoDe(orden) {
  // `servidor`: el proceso que la lanzó aquí; si se reinició, el programa murió con él y nadie la cerraría.
  const cortada = orden.servidor && orden.servidor !== process.pid;
  const caducada = orden.estado === 'en_curso' && (cortada || Date.now() - Date.parse(orden.iniciada_en) > MINUTOS_SIN_RESPUESTA * 60000);
  return caducada ? 'sin_respuesta' : orden.estado;
}

/** Sin `id` ni `usuario_id`. */
const publica = (orden) =>
  orden && {
    estado: estadoDe(orden),
    pedida_en: orden.pedida_en,
    iniciada_en: orden.iniciada_en,
    terminada_en: orden.terminada_en,
    mensaje: orden.mensaje,
  };

/** Python, el programa del portal y su carpeta, o null si este equipo no tiene motor (en Docker no lo hay). */
function motorDeAqui({ programa }) {
  const { raiz, python } = rutasMotor();
  const ruta = path.join(raiz, programa);
  return python && claveDelEnviador() && fs.existsSync(ruta) ? { raiz, python, ruta } : null;
}

/** GET /sat/descargas — Cuántos clientes entran en cada descarga y en qué va la última. */
async function listarDescargas(req, res) {
  const cuerpo = { motorAqui: [...PORTALES.values()].every((p) => motorDeAqui(p)) };
  for (const [tipo, portal] of PORTALES) {
    cuerpo[tipo] = { clientes: (await portal.marcados()).length, orden: publica(await SatOrdenModel.leer(portal.clave)) };
  }
  return res.status(200).json(cuerpo);
}

/** Cambia la orden solo si es la indicada y está en uno de los estados admitidos. */
const avanzar = (clave, id, admitidos, cambios) =>
  SatOrdenModel.cambiar((actual) => (actual?.id === id && admitidos.includes(actual.estado) ? { ...actual, ...cambios } : null), clave);

function lanzarAqui({ raiz, python, ruta }, clave, id, req) {
  const entorno = {
    DELGROWFLOW_URL: `http://127.0.0.1:${process.env.PORT || '3000'}`,
    SAT_API_KEY: claveDelEnviador(),
    BUZON_SERVICIO_ACCESOS: process.env.BUZON_SERVICIO_ACCESOS || COPIAS_LOCALES,
    BUZON_SERVICIO_LLAVES: process.env.BUZON_SERVICIO_LLAVES || LLAVE_LOCAL,
    IMSS_COPIAS: process.env.IMSS_COPIAS || 'imss_diario_local',
  };
  // Tarda minutos: se contesta ya. Si el programa ya avisó cómo terminó, aquí no cambia nada.
  correrScript(python, [ruta, '--pedida'], entorno, raiz)
    .then(() => avanzar(clave, id, ['en_curso'], { estado: 'error', terminada_en: ahora(), mensaje: SIN_AVISO }))
    .catch((error) => bitacora.registrarError(error, req));
}

/** POST /sat/descargas/:tipo — Pide la descarga de todos los marcados «Sí». */
async function pedirDescarga(req, res) {
  const portal = PORTALES.get(req.params.tipo);
  if (!portal) return res.status(404).json(NO_EXISTE);
  if (!(await portal.marcados()).length) {
    return res.status(400).json(buildError('No hay clientes por descargar', SOBRE, 'Marca «Sí» en la pestaña «Portales» de cada cliente'));
  }
  const motor = motorDeAqui(portal);
  const creada = await SatOrdenModel.cambiar(
    (actual) =>
      actual && ['pendiente', 'en_curso'].includes(estadoDe(actual))
        ? null
        : {
            id: crypto.randomUUID(),
            estado: motor ? 'en_curso' : 'pendiente',
            usuario_id: Number(req.user.id),
            pedida_en: ahora(),
            iniciada_en: motor ? ahora() : null,
            terminada_en: null,
            mensaje: '',
            servidor: motor ? process.pid : null,
          },
    portal.clave
  );
  if (!creada) {
    return res.status(409).json(buildError('Ya hay una descarga en espera o en curso', SOBRE, 'Espera a que termine'));
  }
  bitacora.registrar('sat_portal_pedido', req, { portal: req.params.tipo });
  if (motor) lanzarAqui(motor, portal.clave, creada.id, req);
  return res.status(201).json({ orden: publica(creada) });
}

/** GET /sat/buzon/descargas — Órdenes por recoger o en curso, para la PC del motor (clave del programa). */
async function descargasParaMotor(req, res) {
  const cuerpo = {};
  for (const [tipo, { clave }] of PORTALES) {
    const orden = await SatOrdenModel.leer(clave);
    cuerpo[tipo] = ['pendiente', 'en_curso'].includes(orden?.estado) ? { id: orden.id, estado: orden.estado } : null;
  }
  return res.status(200).json(cuerpo);
}

const DESDE = { en_curso: ['pendiente'], terminada: ['en_curso'], error: ['pendiente', 'en_curso'] };

/** POST /sat/buzon/descargas/:tipo/resultado — La PC avisa que la inicia, que terminó o que no pudo (clave del programa). */
async function resultadoDescarga(req, res) {
  const portal = PORTALES.get(req.params.tipo);
  if (!portal) return res.status(404).json(NO_EXISTE);
  const { id, estado, mensaje } = req.body ?? {};
  if (typeof id !== 'string' || !id || !Object.hasOwn(DESDE, String(estado)) || typeof mensaje !== 'string' || mensaje.length > MAX_MENSAJE) {
    return res.status(400).json(buildError('El resultado no es válido', SOBRE, 'Revisa el programa del motor'));
  }
  const fecha = estado === 'en_curso' ? { iniciada_en: ahora() } : { terminada_en: ahora() };
  if (!(await avanzar(portal.clave, id, DESDE[estado], { estado, mensaje, ...fecha }))) {
    return res.status(409).json(buildError('Esa orden ya cambió', SOBRE, 'No hace falta reportarla de nuevo'));
  }
  bitacora.registrar('sat_portal_reportado', req, { portal: req.params.tipo, estado });
  return res.status(200).json({ ok: true });
}

module.exports = { listarDescargas, pedirDescarga, descargasParaMotor, resultadoDescarga };
