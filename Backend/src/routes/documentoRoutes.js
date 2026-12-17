const express = require('express');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { asyncHandler } = require('../utils/asyncHandler');
const { pool } = require('../config/db');
const { modulosDeUsuario } = require('../models/UsuarioModuloModel');
const { requierePermiso } = require('../middlewares/permisos');
const { seccionesDe } = require('../config/permisos');

// El código del módulo viene de Proyecto-documentos y es ESM (.mjs); Node lo carga con require().
const { esDocumentoPropio, esClientePropio } = require('../modulos/documentos/logica/alcance.mjs');
const { rutaCatalogos } = require('../modulos/documentos/rutas/catalogos.mjs');
const { rutaClientes, rutaConsultarCliente } = require('../modulos/documentos/rutas/clientes.mjs');
const { rutaClientesFrecuentes } = require('../modulos/documentos/rutas/clientesFrecuentes.mjs');
const { rutaListarBorradores, rutaGuardarBorrador, rutaEliminarBorrador } = require('../modulos/documentos/rutas/borradores.mjs');
const { rutaConsultarRequeridos, rutaCrearRequerido } = require('../modulos/documentos/rutas/requeridos.mjs');
const { rutaSeguimiento } = require('../modulos/documentos/rutas/seguimiento.mjs');
const { rutaResumen } = require('../modulos/documentos/rutas/resumen.mjs');
const {
  rutaDocumentos,
  rutaListaDocumentos,
  rutaListaDireccionamiento,
  rutaListaEntregados,
  rutaCambiarEstado,
  rutaEntregarDocumento,
  rutaListaPorEntregarCliente,
  rutaEntregarAlCliente,
  rutaSubirArchivo,
  rutaDescargarArchivo,
} = require('../modulos/documentos/rutas/documentos.mjs');

/**
 * Módulo «Recepción de documentos» (unión con Proyecto-documentos, fase 3), montado en /doc.
 *
 * - La sesión es la de status-conta (token y cookie). Entra quien tiene el módulo de documentos
 *   (`usuario_modulos` o, si es administrador, por su rol); los demás reciben 403.
 * - Cada ruta pide un nivel (lectura o edición) en una sección del módulo con `requierePermiso`
 *   (rebanada 65c): el nivel sale de la excepción guardada o, si no hay, del rol de la cuenta en el módulo.
 *   Quien tiene una sección solo por una excepción (su rol no la da) ve únicamente sus registros:
 *   `req.alcance === 'propio'`.
 * - Las respuestas conservan el formato de documentos ({ error, mensaje }) para su frontend.
 * - Este router va antes del `express.json` de 100 kb de la app: las firmas en base64 piden hasta
 *   2 MiB y la subida de archivos llega en crudo.
 */

// Rol del módulo (minúsculas, como en usuario_modulos) → nombre que usan los permisos de documentos.
const ROL_DOCUMENTOS = {
  administrador: 'Administrador',
  contador: 'Contador',
  recepcionista: 'Recepcionista',
  practicante: 'Practicante',
  sistemas: 'Sistemas',
  cliente: 'Cliente',
};
const LIMITE_ARCHIVO = 25 * 1024 * 1024;
const carpetaAdjuntos = () => process.env.CARPETA_ADJUNTOS || './storage';

const router = express.Router();

function sinPermiso(res, mensaje) {
  return res.status(403).json({ error: 'SIN_PERMISO', mensaje });
}

/** Deja en req.documentos el rol de la cuenta dentro del módulo; sin módulo, 403. */
async function conModuloDocumentos(req, res, next) {
  const modulos = await modulosDeUsuario({ id: req.user.id, rol: req.user.rol });
  const documentos = modulos.find((m) => m.modulo === 'documentos');
  const rol = documentos && ROL_DOCUMENTOS[documentos.rol];
  if (!rol) {
    return sinPermiso(res, 'Tu cuenta no tiene acceso a Recepción de documentos.');
  }
  req.documentos = { id: req.user.id, rol };
  return next();
}

const TODAS_LAS_SECCIONES = seccionesDe('documentos');
const AVISO_PERMISOS = ' Pide a un administrador que revise tus permisos.';

/** Exige `nivel` en la sección (o en alguna de las secciones) del módulo de documentos. */
function permiso(secciones, nivel, mensaje) {
  return requierePermiso('documentos', secciones, nivel, mensaje + AVISO_PERMISOS);
}

/** Con alcance «propio», cuenta cuyos registros se muestran; con alcance completo, `null`. */
const propiosDe = (req) => (req.alcance === 'propio' ? req.documentos.id : null);

/**
 * Clientes que ofrece el catálogo (65e): el alcance se calcula sobre «Recepción», que es la sección que usa el
 * selector de cliente. Si Recepción le llegó por una excepción (su rol no la tiene), solo sus clientes; si la
 * tiene por rol o no la tiene, el catálogo no cambia.
 */
function clientesPropiosEnRecepcion(req) {
  const modulo = req.detallePermisos && req.detallePermisos.modulos.find((m) => m.modulo === 'documentos');
  const recepcion = modulo && modulo.secciones.find((s) => s.seccion === 'recepcion');
  return recepcion && recepcion.nivel !== 'sin_acceso' && recepcion.nivelDelRol === 'sin_acceso'
    ? req.documentos.id
    : null;
}

/** Con alcance «propio», el documento de la ruta (`:id`) debe ser de la persona. */
const exigirDocumentoPropio = asyncHandler(async (req, res, next) => {
  if (req.alcance === 'propio' && !(await esDocumentoPropio(pool, id(req.params.id), req.documentos.id))) {
    return sinPermiso(res, 'Este documento no es tuyo: no lo registraste ni eres su contador.' + AVISO_PERMISOS);
  }
  return next();
});

/** Con alcance «propio», el cliente de la ruta (`:id`) debe ser de la persona. */
const exigirClientePropio = asyncHandler(async (req, res, next) => {
  if (req.alcance === 'propio' && !(await esClientePropio(pool, id(req.params.id), req.documentos.id))) {
    return sinPermiso(res, 'Este cliente no es tuyo: no eres su contador ni registraste sus documentos.' + AVISO_PERMISOS);
  }
  return next();
});

/** Envía el `{ status, body, headers, archivo }` que devuelven las rutas de documentos. */
function responder(res, { status = 200, body = null, headers = {}, archivo } = {}) {
  res.set(headers);
  if (archivo) {
    res.status(status);
    res.set('Content-Type', archivo.mimeType);
    res.set('Content-Disposition', `attachment; filename="${encodeURIComponent(archivo.nombre)}"`);
    return res.end(archivo.buffer);
  }
  if (body === null) return res.status(status).end();
  return res.status(status).json(body);
}

const manejar = (fn) => asyncHandler(async (req, res) => responder(res, await fn(req)));
const id = (valor) => Number(valor);

router.use(authenticateToken, asyncHandler(conModuloDocumentos));

// Subida en crudo (antes del parser JSON): el nombre llega en la URL, nunca en una cabecera.
router.post(
  '/documentos/:id/archivos',
  permiso('recepcion', 'edicion', 'Tu cuenta no tiene permisos para subir archivos.'),
  exigirDocumentoPropio,
  express.raw({ type: () => true, limit: LIMITE_ARCHIVO }),
  manejar((req) => {
    const contenido = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const nombreOriginal = req.query.nombreOriginal || '';
    const tipo = req.headers['content-type'];
    const mimeType = req.query.mimeType || (tipo ? String(tipo).split(';')[0].trim() : null);
    return rutaSubirArchivo(pool, carpetaAdjuntos(), id(req.params.id), nombreOriginal, mimeType, contenido, req.documentos.id);
  })
);

router.use(express.json({ limit: '2mb' }));

// Los catálogos los usan todas las pantallas: basta con consultar cualquier sección.
router.get(
  '/catalogos',
  permiso(TODAS_LAS_SECCIONES, 'lectura', 'Tu cuenta no tiene permisos para consultar los catálogos.'),
  manejar((req) => rutaCatalogos(pool, clientesPropiosEnRecepcion(req)))
);

router.post(
  '/documentos',
  permiso('recepcion', 'edicion', 'Tu cuenta no tiene permisos para recepcionar documentos.'),
  manejar((req) =>
    rutaDocumentos(pool, req.body || {}, req.documentos.id, carpetaAdjuntos(), clientesPropiosEnRecepcion(req) !== null)
  )
);
router.get(
  '/documentos',
  permiso('dashboard', 'lectura', 'Tu cuenta no tiene permisos para ver los documentos recibidos.'),
  manejar((req) => rutaListaDocumentos(pool, req.query, req.documentos, req.alcance === 'propio'))
);
router.get(
  '/documentos/direccionamiento',
  permiso('direccionamiento', 'lectura', 'Tu cuenta no tiene permisos para ver los documentos por entregar.'),
  manejar((req) => rutaListaDireccionamiento(pool, propiosDe(req)))
);
router.get(
  '/documentos/entregados',
  permiso('direccionamiento', 'lectura', 'Tu cuenta no tiene permisos para ver los documentos entregados.'),
  manejar((req) => rutaListaEntregados(pool, req.query, propiosDe(req)))
);
router.get(
  '/documentos/por-entregar-cliente',
  permiso('direccionamiento', 'lectura', 'Tu cuenta no tiene permisos para ver los trabajos por entregar al cliente.'),
  manejar((req) => rutaListaPorEntregarCliente(pool, req.query, propiosDe(req)))
);
router.post(
  '/documentos/:id/estado',
  permiso('dashboard', 'edicion', 'Tu cuenta no tiene permisos para cambiar el estado de los documentos.'),
  manejar((req) => rutaCambiarEstado(pool, id(req.params.id), req.body || {}, req.documentos.id, req.documentos.rol))
);
router.post(
  '/documentos/:id/entrega',
  permiso('direccionamiento', 'edicion', 'Tu cuenta no tiene permisos para entregar documentos al contador.'),
  exigirDocumentoPropio,
  manejar((req) => rutaEntregarDocumento(pool, id(req.params.id), req.body || {}, req.documentos.id, carpetaAdjuntos()))
);
router.post(
  '/documentos/:id/entrega-cliente',
  permiso('direccionamiento', 'edicion', 'Tu cuenta no tiene permisos para entregar trabajos al cliente.'),
  exigirDocumentoPropio,
  manejar((req) => rutaEntregarAlCliente(pool, id(req.params.id), req.body || {}, req.documentos.id, carpetaAdjuntos()))
);
router.get(
  '/documentos/:id/archivos/:archivoId',
  permiso('seguimiento', 'lectura', 'Tu cuenta no tiene permisos para descargar archivos.'),
  exigirDocumentoPropio,
  manejar((req) =>
    rutaDescargarArchivo(
      pool,
      carpetaAdjuntos(),
      id(req.params.id),
      id(req.params.archivoId),
      req.documentos.id,
      req.documentos.rol,
      null // el portal de clientes (rol Cliente) todavía no está activo
    )
  )
);

router.get(
  '/clientes/frecuentes',
  permiso('recepcion', 'lectura', 'Tu cuenta no tiene permisos para recepcionar documentos.'),
  manejar((req) => rutaClientesFrecuentes(pool, propiosDe(req)))
);
const SECCIONES_BORRADOR = ['recepcion', 'borradores'];
const MENSAJE_BORRADOR = 'Tu cuenta no tiene permisos para trabajar con borradores de recepción.';
// Borradores de la recepción: compartidos por cliente o grupo, sin firmas ni archivos. Los usa quien tiene «Nueva
// recepción» o «Borradores de recepción» (el contador que ayuda a recepción).
router.get(
  '/borradores',
  permiso(SECCIONES_BORRADOR, 'lectura', MENSAJE_BORRADOR),
  manejar(() => rutaListarBorradores(pool))
);
router.put(
  '/borradores',
  permiso(SECCIONES_BORRADOR, 'edicion', MENSAJE_BORRADOR),
  manejar((req) => rutaGuardarBorrador(pool, req.documentos.id, req.body || {}))
);
router.delete(
  '/borradores/:id',
  permiso(SECCIONES_BORRADOR, 'edicion', MENSAJE_BORRADOR),
  manejar((req) => rutaEliminarBorrador(pool, id(req.params.id)))
);

router.get(
  '/clientes',
  permiso('clientes', 'lectura', 'Tu cuenta no tiene permisos para ver el directorio de clientes.'),
  manejar((req) => rutaClientes(pool, req.query, propiosDe(req)))
);
router.get(
  '/clientes/:id',
  permiso('clientes', 'lectura', 'Tu cuenta no tiene permisos para ver el expediente del cliente.'),
  exigirClientePropio,
  manejar((req) => rutaConsultarCliente(pool, id(req.params.id), propiosDe(req)))
);
router.get(
  '/clientes/:id/requeridos',
  permiso(['clientes', 'seguimiento'], 'lectura', 'Tu cuenta no tiene permisos para ver los documentos requeridos.'),
  exigirClientePropio,
  manejar((req) => rutaConsultarRequeridos(pool, id(req.params.id), req.query, propiosDe(req)))
);
router.post(
  '/clientes/:id/requeridos',
  permiso('recepcion', 'edicion', 'Tu cuenta no tiene permisos para cambiar los documentos requeridos.'),
  exigirClientePropio,
  manejar((req) => rutaCrearRequerido(pool, id(req.params.id), req.body || {}))
);

router.get(
  '/seguimiento',
  permiso('seguimiento', 'lectura', 'Tu cuenta no tiene permisos para ver el seguimiento.'),
  manejar((req) => rutaSeguimiento(pool, req.query, null, req.documentos.rol, propiosDe(req)))
);

router.get(
  '/resumen',
  permiso('resumen', 'lectura', 'Tu cuenta no tiene permisos para ver el resumen de documentos.'),
  manejar((req) => rutaResumen(pool, req.query))
);

// El acceso y el rol de cada cuenta en el módulo se administran en /ajustes/usuarios/:id/permisos (65b).

module.exports = router;
