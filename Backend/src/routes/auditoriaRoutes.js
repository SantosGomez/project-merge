const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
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

// Permisos por sección (65d): «Auditorías». Consultar pide lectura; registrar, editar, escribir en la bitácora
// o en el chat, edición. Quien la tiene por excepción (no por su rol) ve solo las auditorías donde está asignado.
const verAuditorias = requierePermiso('seguimiento', 'auditorias', 'lectura');
const editarAuditorias = requierePermiso('seguimiento', 'auditorias', 'edicion');
// Entregas pendientes de todas las auditorías (dashboard y calendario del administrador): datos de todo el despacho
// El contador con «Resumen del despacho» (105) también las consulta, todas y en solo lectura.
const verResumenEquipo = requierePermiso('seguimiento', 'resumen_equipo', 'lectura', undefined, {
  seccionesExtraPorRol: { contador: ['resumen_despacho'] },
});

// GET /auditorias — Listar auditorías (el contador solo ve aquellas donde está asignado)
router.get('/', authenticateToken, verAuditorias, asyncHandler(listAuditorias));

// GET /auditorias/calendario — Eventos pendientes de todas las auditorías («Resumen del equipo»); antes de /:id
router.get('/calendario', authenticateToken, verResumenEquipo, asyncHandler(entregasParaCalendario));

// GET /auditorias/sin-cliente — Las que creó la cuenta y aún no tienen cliente del catálogo; antes de /:id
router.get('/sin-cliente', authenticateToken, verAuditorias, asyncHandler(auditoriasSinCliente));

// PUT /auditorias/:id/cliente — Quien la creó la liga con un cliente del catálogo (no cambia el texto)
router.put('/:id/cliente', authenticateToken, editarAuditorias, asyncHandler(ligarAuditoriaACliente));

// POST /auditorias — Registrar una auditoría (administrador o contador)
router.post('/', authenticateToken, editarAuditorias, asyncHandler(createAuditoria));

// PATCH /auditorias/:id — Editar (el contador solo si está asignado; solo el administrador reasigna)
router.patch('/:id', authenticateToken, editarAuditorias, asyncHandler(updateAuditoria));

// GET /auditorias/fases — Catálogo de fases (para el formulario de la bitácora)
router.get('/fases', authenticateToken, verAuditorias, asyncHandler(listFases));

// GET /auditorias/:id — Una auditoría con su seguimiento (ficha); va después de /fases
router.get('/:id', authenticateToken, verAuditorias, asyncHandler(getAuditoria));

// GET /auditorias/:id/eventos — Bitácora en orden cronológico (administrador o contador asignado)
router.get('/:id/eventos', authenticateToken, verAuditorias, asyncHandler(listEventos));

// POST /auditorias/:id/eventos — Registrar un evento en la bitácora (administrador o contador asignado)
router.post('/:id/eventos', authenticateToken, editarAuditorias, asyncHandler(createEvento));

// PATCH /auditorias/:id/eventos/:eventoId — Editar un evento (p. ej. registrar la entrega)
router.patch('/:id/eventos/:eventoId', authenticateToken, editarAuditorias, asyncHandler(updateEvento));

// DELETE /auditorias/:id/eventos/:eventoId — Borrar un evento capturado por error
router.delete('/:id/eventos/:eventoId', authenticateToken, editarAuditorias, asyncHandler(deleteEvento));

// GET /auditorias/:id/mensajes — Chat de la auditoría (administrador o contador asignado)
router.get('/:id/mensajes', authenticateToken, verAuditorias, asyncHandler(listMensajes));

// POST /auditorias/:id/mensajes — Enviar un mensaje al chat (administrador o contador asignado)
router.post('/:id/mensajes', authenticateToken, editarAuditorias, asyncHandler(createMensaje));

module.exports = router;
