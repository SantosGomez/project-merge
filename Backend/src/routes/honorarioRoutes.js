const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const { listar, crear, editar, borrar } = require('../controllers/honorarioController');
const { asyncHandler } = require('../utils/asyncHandler');

// Honorarios por mes (rebanada 66b). El alcance (todo o solo lo propio) lo decide el controlador.

// GET /honorarios?periodo=AAAA-MM — Filas del mes y sus totales (lectura)
router.get('/', authenticateToken, requierePermiso('seguimiento', 'honorarios', 'lectura'), asyncHandler(listar));

// POST /honorarios — Alta (edición)
router.post('/', authenticateToken, requierePermiso('seguimiento', 'honorarios', 'edicion'), asyncHandler(crear));

// PATCH /honorarios/:id — Con lectura, solo los minutos de una fila propia; con edición, todo
router.patch('/:id', authenticateToken, requierePermiso('seguimiento', 'honorarios', 'lectura'), asyncHandler(editar));

// DELETE /honorarios/:id — Borrado (edición)
router.delete('/:id', authenticateToken, requierePermiso('seguimiento', 'honorarios', 'edicion'), asyncHandler(borrar));

module.exports = router;
