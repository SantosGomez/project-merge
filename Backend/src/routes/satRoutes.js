const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const { requiereClaveSat } = require('../middlewares/claveSatMiddleware');
const { recibirRevisiones, recibirPdf, resumen, descargarPdf } = require('../controllers/satController');
const { asyncHandler } = require('../utils/asyncHandler');

// Monitoreo SAT (rebanada 105). Va montado antes del parser global de 100 kb: lleva sus propios parsers
// (lote de revisiones en JSON y PDFs en crudo).
const MENSAJE_SIN_PERMISO = 'Sin permiso sobre Monitoreo SAT: pide a un administrador que te dé acceso a esta sección';
const editarMonitoreo = requierePermiso('sat', 'monitoreo', 'edicion', MENSAJE_SIN_PERMISO);
const verMonitoreo = requierePermiso('sat', 'monitoreo', 'lectura', MENSAJE_SIN_PERMISO);

// POST /sat/revisiones — Recepción de una corrida (clave del programa de descarga, sin sesión)
router.post('/revisiones', requiereClaveSat, express.json({ limit: '1mb' }), asyncHandler(recibirRevisiones));

// PUT /sat/revisiones/:id/pdf/:tipo — PDF de una revisión (clave del programa de descarga, sin sesión)
router.put('/revisiones/:id/pdf/:tipo', requiereClaveSat, express.raw({ type: () => true, limit: '10mb' }), asyncHandler(recibirPdf));

// GET /sat/resumen — Última revisión de cada cliente (lectura)
router.get('/resumen', authenticateToken, verMonitoreo, asyncHandler(resumen));

// GET /sat/clientes/:rfc/pdf/:tipo — PDF vigente de un cliente (lectura)
router.get('/clientes/:rfc/pdf/:tipo', authenticateToken, verMonitoreo, asyncHandler(descargarPdf));

// Importación desde el navegador: la persona elige la carpeta de resultados, el navegador la lee y manda lo
// mismo que el programa (revisiones y PDFs), pero con su sesión y permiso de edición (sin clave).
// POST /sat/importar/revisiones — Lote de revisiones (edición)
router.post('/importar/revisiones', authenticateToken, editarMonitoreo, express.json({ limit: '1mb' }), asyncHandler(recibirRevisiones));

// PUT /sat/importar/revisiones/:id/pdf/:tipo — PDF de una revisión (edición)
router.put(
  '/importar/revisiones/:id/pdf/:tipo',
  authenticateToken,
  editarMonitoreo,
  express.raw({ type: () => true, limit: '10mb' }),
  asyncHandler(recibirPdf)
);

module.exports = router;
