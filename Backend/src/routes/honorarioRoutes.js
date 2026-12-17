const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const {
  listar,
  crear,
  editar,
  borrar,
  agregarCobro,
  editarCobro,
  quitarCobro,
  opcionesEncargados,
  opcionesClientes,
  opcionesCasos,
} = require('../controllers/honorarioController');
const { asyncHandler } = require('../utils/asyncHandler');

// Honorarios por mes (rebanada 66b). Desde la 107 todas las rutas piden nivel edicion y el alcance es total.
const editarHonorarios = requierePermiso('seguimiento', 'honorarios', 'edicion');

// GET /honorarios/opciones/... — Listas para elegir en el formulario (66d)
router.get('/opciones/encargados', authenticateToken, editarHonorarios, asyncHandler(opcionesEncargados));
router.get('/opciones/clientes', authenticateToken, editarHonorarios, asyncHandler(opcionesClientes));
router.get('/opciones/casos', authenticateToken, editarHonorarios, asyncHandler(opcionesCasos));

// GET /honorarios?periodo=AAAA-MM o ?anio=AAAA — Filas y totales
router.get('/', authenticateToken, editarHonorarios, asyncHandler(listar));

// POST /honorarios — Alta
router.post('/', authenticateToken, editarHonorarios, asyncHandler(crear));

// PATCH /honorarios/:id — Edición
router.patch('/:id', authenticateToken, editarHonorarios, asyncHandler(editar));

// DELETE /honorarios/:id — Borrado
router.delete('/:id', authenticateToken, editarHonorarios, asyncHandler(borrar));

// Cobros con monto (rebanada 113): cada uno lleva fecha y monto; la suma no pasa del total del honorario.
router.post('/:id/cobros', authenticateToken, editarHonorarios, asyncHandler(agregarCobro));
router.patch('/:id/cobros/:cobroId', authenticateToken, editarHonorarios, asyncHandler(editarCobro));
router.delete('/:id/cobros/:cobroId', authenticateToken, editarHonorarios, asyncHandler(quitarCobro));

module.exports = router;
