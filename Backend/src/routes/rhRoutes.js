const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const { listarMias, crear, cancelar, listarParaAprobar, resolver } = require('../controllers/rhController');
const { asyncHandler } = require('../utils/asyncHandler');

// Recursos Humanos (rebanada 140): solicitudes de permiso. Cada ruta pide su sección del módulo `rh`.
const MENSAJE_SIN_PERMISO = 'Sin permiso sobre Recursos Humanos: pide a un administrador que te dé acceso a esta sección';
const verMisSolicitudes = requierePermiso('rh', 'mis_solicitudes', 'lectura', MENSAJE_SIN_PERMISO);
const editarMisSolicitudes = requierePermiso('rh', 'mis_solicitudes', 'edicion', MENSAJE_SIN_PERMISO);
const verAprobaciones = requierePermiso('rh', 'aprobaciones', 'lectura', MENSAJE_SIN_PERMISO);
const editarAprobaciones = requierePermiso('rh', 'aprobaciones', 'edicion', MENSAJE_SIN_PERMISO);

// GET /rh/solicitudes/mias — Las solicitudes de quien consulta (lectura)
router.get('/solicitudes/mias', authenticateToken, verMisSolicitudes, asyncHandler(listarMias));

// POST /rh/solicitudes — Pedir un permiso (edición)
router.post('/solicitudes', authenticateToken, editarMisSolicitudes, asyncHandler(crear));

// PATCH /rh/solicitudes/:id/cancelar — Cancelar una solicitud propia pendiente (edición)
router.patch('/solicitudes/:id/cancelar', authenticateToken, editarMisSolicitudes, asyncHandler(cancelar));

// GET /rh/solicitudes?estado=pendiente|historial — Solicitudes de todos (lectura de Aprobaciones)
router.get('/solicitudes', authenticateToken, verAprobaciones, asyncHandler(listarParaAprobar));

// PATCH /rh/solicitudes/:id/resolver — Aprobar o rechazar (edición de Aprobaciones)
router.patch('/solicitudes/:id/resolver', authenticateToken, editarAprobaciones, asyncHandler(resolver));

module.exports = router;
