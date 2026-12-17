const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const {
  listarContadores,
  listarObligaciones,
  obligacionesDelCliente,
  guardarObligacionesDelCliente,
  tableroDelMes,
  guardarCelda,
  guardarMasivo,
  exportarTablero,
  historialDeCelda,
} = require('../controllers/cumplimientoController');
const { asyncHandler } = require('../utils/asyncHandler');

// Cumplimientos fiscales (rebanada 104a). El alcance por cartera lo aplica el controlador.

// GET /cumplimientos?periodo=AAAA-MM — Tablero del mes (lectura; rebanada 104b)
router.get('/', authenticateToken, requierePermiso('seguimiento', 'cumplimientos', 'lectura'), asyncHandler(tableroDelMes));

// PUT /cumplimientos/clientes/:clienteId/obligaciones/:obligacionId/:periodo — Captura de una celda (edición)
router.put(
  '/clientes/:clienteId/obligaciones/:obligacionId/:periodo',
  authenticateToken,
  requierePermiso('seguimiento', 'cumplimientos', 'edicion'),
  asyncHandler(guardarCelda)
);

// POST /cumplimientos/masivo — Marca una obligación como presentada o pagada en varios clientes (edición; rebanada 123)
router.post('/masivo', authenticateToken, requierePermiso('seguimiento', 'cumplimientos', 'edicion'), asyncHandler(guardarMasivo));

// GET /cumplimientos/exportar?periodo=AAAA-MM — Descarga el tablero del mes como CSV (lectura; rebanada 124)
router.get('/exportar', authenticateToken, requierePermiso('seguimiento', 'cumplimientos', 'lectura'), asyncHandler(exportarTablero));

// GET /cumplimientos/historial?cliente_id=&obligacion_id=&periodo= — Últimos cambios de una celda (lectura; rebanada 124)
router.get('/historial', authenticateToken, requierePermiso('seguimiento', 'cumplimientos', 'lectura'), asyncHandler(historialDeCelda));

// GET /cumplimientos/contadores — Contadores con clientes, para el filtro del administrador (lectura; rebanada 104c)
router.get('/contadores', authenticateToken, requierePermiso('seguimiento', 'cumplimientos', 'lectura'), asyncHandler(listarContadores));

// GET /cumplimientos/obligaciones — Catálogo de obligaciones activas (lectura)
router.get('/obligaciones', authenticateToken, requierePermiso('seguimiento', 'cumplimientos', 'lectura'), asyncHandler(listarObligaciones));

// GET /cumplimientos/clientes/:clienteId/obligaciones — Obligaciones que aplican al cliente (lectura)
router.get(
  '/clientes/:clienteId/obligaciones',
  authenticateToken,
  requierePermiso('seguimiento', 'cumplimientos', 'lectura'),
  asyncHandler(obligacionesDelCliente)
);

// PUT /cumplimientos/clientes/:clienteId/obligaciones — Reemplaza las obligaciones del cliente (edición)
router.put(
  '/clientes/:clienteId/obligaciones',
  authenticateToken,
  requierePermiso('seguimiento', 'cumplimientos', 'edicion'),
  asyncHandler(guardarObligacionesDelCliente)
);

module.exports = router;
