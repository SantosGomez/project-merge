const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const {
  listar,
  crear,
  editar,
  borrar,
  opcionesEncargados,
  opcionesClientes,
  opcionesCasos,
} = require('../controllers/honorarioController');
const { asyncHandler } = require('../utils/asyncHandler');

// Honorarios por mes (rebanada 66b). El alcance (todo o solo lo propio) lo decide el controlador.

// GET /honorarios/opciones/... — Listas para elegir en el formulario (66d); solo con edición
const editarHonorarios = requierePermiso('seguimiento', 'honorarios', 'edicion');
router.get('/opciones/encargados', authenticateToken, editarHonorarios, asyncHandler(opcionesEncargados));
router.get('/opciones/clientes', authenticateToken, editarHonorarios, asyncHandler(opcionesClientes));
router.get('/opciones/casos', authenticateToken, editarHonorarios, asyncHandler(opcionesCasos));

// GET /honorarios?periodo=AAAA-MM — Filas del mes y sus totales (lectura)
router.get('/', authenticateToken, requierePermiso('seguimiento', 'honorarios', 'lectura'), asyncHandler(listar));

// POST /honorarios — Alta (edición)
router.post('/', authenticateToken, requierePermiso('seguimiento', 'honorarios', 'edicion'), asyncHandler(crear));

// PATCH /honorarios/:id — Con lectura, solo los minutos de una fila propia; con edición, todo
router.patch('/:id', authenticateToken, requierePermiso('seguimiento', 'honorarios', 'lectura'), asyncHandler(editar));

// DELETE /honorarios/:id — Borrado (edición)
router.delete('/:id', authenticateToken, requierePermiso('seguimiento', 'honorarios', 'edicion'), asyncHandler(borrar));

module.exports = router;
