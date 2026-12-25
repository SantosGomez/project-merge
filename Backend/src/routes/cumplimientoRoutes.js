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
  resumenDelEquipo,
  tableroDelEquipo,
  vencimientosDelCalendario,
} = require('../controllers/cumplimientoController');
const { verNotificacion, enviarNotificacion } = require('../controllers/cumplimientoNotificarController');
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

// GET /cumplimientos/calendario?desde=&hasta= — Lo que vence en el rango, por obligación y día, para «Mi Calendario» (lectura; rebanada 178)
router.get('/calendario', authenticateToken, requierePermiso('seguimiento', 'cumplimientos', 'lectura'), asyncHandler(vencimientosDelCalendario));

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

// Rebanada 147: «Resumen del despacho» consulta los cumplimientos de cada persona y notifica a cualquier cliente. La sección
// abre la ruta; el controlador comprueba qué personas y clientes alcanza quien pide.
const CUMPLIMIENTOS_O_DESPACHO = ['cumplimientos', 'resumen_despacho'];

// GET /cumplimientos/equipo?periodo=AAAA-MM — Cifras del mes por contador y auxiliar (lectura)
router.get('/equipo', authenticateToken, requierePermiso('seguimiento', CUMPLIMIENTOS_O_DESPACHO, 'lectura'), asyncHandler(resumenDelEquipo));

// GET /cumplimientos/equipo/:usuarioId?periodo=AAAA-MM — Clientes de una persona (o `sin-asignar`) con sus obligaciones (lectura)
router.get('/equipo/:usuarioId', authenticateToken, requierePermiso('seguimiento', CUMPLIMIENTOS_O_DESPACHO, 'lectura'), asyncHandler(tableroDelEquipo));

// GET /cumplimientos/clientes/:clienteId/notificacion?periodo=AAAA-MM — Vista previa del correo al cliente (edición)
router.get(
  '/clientes/:clienteId/notificacion',
  authenticateToken,
  requierePermiso('seguimiento', CUMPLIMIENTOS_O_DESPACHO, 'edicion'),
  asyncHandler(verNotificacion)
);

// POST /cumplimientos/clientes/:clienteId/notificacion — Envía el correo al cliente (edición)
router.post(
  '/clientes/:clienteId/notificacion',
  authenticateToken,
  requierePermiso('seguimiento', CUMPLIMIENTOS_O_DESPACHO, 'edicion'),
  asyncHandler(enviarNotificacion)
);

module.exports = router;
