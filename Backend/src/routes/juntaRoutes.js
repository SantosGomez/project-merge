const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const {
  listarParticipantesDisponibles,
  listarJuntas,
  obtenerAgenda,
  crearJunta,
  obtenerJunta,
  actualizarJunta,
  responderJunta,
  eliminarJunta,
} = require('../controllers/JuntaController');
const { listarParaMiCalendario } = require('../controllers/rhCalendarioController');
const { asyncHandler } = require('../utils/asyncHandler');

// Permisos por sección (65d): «Mi Calendario». Consultar pide lectura; crear, editar, borrar y responder, edición.
// Las reglas de quién ve y cambia cada junta siguen en `utils/accesoJuntas.js`.
const verCalendario = requierePermiso('seguimiento', 'calendario', 'lectura');
const editarCalendario = requierePermiso('seguimiento', 'calendario', 'edicion');

// GET /juntas/participantes-disponibles — Cuentas que se pueden invitar (va antes que /:id)
router.get('/participantes-disponibles', authenticateToken, verCalendario, asyncHandler(listarParticipantesDisponibles));

// GET /juntas/ausencias?desde=&hasta= — Ausencias aprobadas de RH (rebanada 144); no pide el módulo RH: el servidor decide el detalle (va antes que /:id)
router.get('/ausencias', authenticateToken, verCalendario, asyncHandler(listarParaMiCalendario));

// GET /juntas?desde=&hasta= — Juntas propias que se cruzan con el rango
router.get('/', authenticateToken, verCalendario, asyncHandler(listarJuntas));

// GET /juntas/agenda/:usuarioId?desde=&hasta= — Agenda de otra persona del calendario (va antes que /:id)
router.get('/agenda/:usuarioId', authenticateToken, verCalendario, asyncHandler(obtenerAgenda));

// POST /juntas — Crea una junta con invitados
router.post('/', authenticateToken, editarCalendario, asyncHandler(crearJunta));

// GET /juntas/:id — Una junta propia (organizada o con invitación)
router.get('/:id', authenticateToken, verCalendario, asyncHandler(obtenerJunta));

// PATCH /juntas/:id — Solo el organizador cambia la junta
router.patch('/:id', authenticateToken, editarCalendario, asyncHandler(actualizarJunta));

// PATCH /juntas/:id/respuesta — Un invitado acepta o rechaza
router.patch('/:id/respuesta', authenticateToken, editarCalendario, asyncHandler(responderJunta));

// DELETE /juntas/:id — Solo el organizador borra la junta
router.delete('/:id', authenticateToken, editarCalendario, asyncHandler(eliminarJunta));

module.exports = router;
