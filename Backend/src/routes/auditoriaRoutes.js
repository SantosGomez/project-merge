const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requireAdmin, requireAdminOrContador } = require('../middlewares/roleMiddleware');
const { auditoriasSinCliente, ligarAuditoriaACliente, createAuditoria, listAuditorias, getAuditoria, updateAuditoria, entregasParaCalendario } = require('../controllers/AuditoriaController');
const {
  createEvento,
  listEventos,
  listFases,
  updateEvento,
  deleteEvento,
} = require('../controllers/AuditoriaEventoController');
const { listMensajes, createMensaje } = require('../controllers/MensajeAuditoriaController');
const { asyncHandler } = require('../utils/asyncHandler');

// GET /auditorias — Listar auditorías (el contador solo ve aquellas donde está asignado)
router.get('/', authenticateToken, requireAdminOrContador, asyncHandler(listAuditorias));

// GET /auditorias/calendario — Eventos pendientes de todas las auditorías (solo administrador); antes de /:id
router.get('/calendario', authenticateToken, requireAdmin, asyncHandler(entregasParaCalendario));

// GET /auditorias/sin-cliente — Las que creó la cuenta y aún no tienen cliente del catálogo; antes de /:id
router.get('/sin-cliente', authenticateToken, requireAdminOrContador, asyncHandler(auditoriasSinCliente));

// PUT /auditorias/:id/cliente — Quien la creó la liga con un cliente del catálogo (no cambia el texto)
router.put('/:id/cliente', authenticateToken, requireAdminOrContador, asyncHandler(ligarAuditoriaACliente));

// POST /auditorias — Registrar una auditoría (administrador o contador)
router.post('/', authenticateToken, requireAdminOrContador, asyncHandler(createAuditoria));

// PATCH /auditorias/:id — Editar (el contador solo si está asignado; solo el administrador reasigna)
router.patch('/:id', authenticateToken, requireAdminOrContador, asyncHandler(updateAuditoria));

// GET /auditorias/fases — Catálogo de fases (para el formulario de la bitácora)
router.get('/fases', authenticateToken, requireAdminOrContador, asyncHandler(listFases));

// GET /auditorias/:id — Una auditoría con su seguimiento (ficha); va después de /fases
router.get('/:id', authenticateToken, requireAdminOrContador, asyncHandler(getAuditoria));

// GET /auditorias/:id/eventos — Bitácora en orden cronológico (administrador o contador asignado)
router.get('/:id/eventos', authenticateToken, requireAdminOrContador, asyncHandler(listEventos));

// POST /auditorias/:id/eventos — Registrar un evento en la bitácora (administrador o contador asignado)
router.post('/:id/eventos', authenticateToken, requireAdminOrContador, asyncHandler(createEvento));

// PATCH /auditorias/:id/eventos/:eventoId — Editar un evento (p. ej. registrar la entrega)
router.patch('/:id/eventos/:eventoId', authenticateToken, requireAdminOrContador, asyncHandler(updateEvento));

// DELETE /auditorias/:id/eventos/:eventoId — Borrar un evento capturado por error
router.delete('/:id/eventos/:eventoId', authenticateToken, requireAdminOrContador, asyncHandler(deleteEvento));

// GET /auditorias/:id/mensajes — Chat de la auditoría (administrador o contador asignado)
router.get('/:id/mensajes', authenticateToken, requireAdminOrContador, asyncHandler(listMensajes));

// POST /auditorias/:id/mensajes — Enviar un mensaje al chat (administrador o contador asignado)
router.post('/:id/mensajes', authenticateToken, requireAdminOrContador, asyncHandler(createMensaje));

module.exports = router;
