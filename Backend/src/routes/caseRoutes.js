const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requireContador } = require('../middlewares/roleMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const { checkCaseOwnership } = require('../middlewares/ownershipMiddleware');
const {
  createCase,
  updateCase,
  cambiarPrioridadComoAdmin,
  crearCasoComoAuxiliar,
  crearCasoParaMiAuxiliar,
  pasarCaso,
  casosSinCliente,
  ligarCasoACliente,
} = require('../controllers/CaseController');
const { getMyCases } = require('../controllers/CounterController');
const { asyncHandler } = require('../utils/asyncHandler');

// Permisos por sección (65d): «Mi trabajo» (casos propios), «Resumen del equipo» (prioridad del administrador)
// y el calendario, que también muestra los vencimientos de los casos propios.
const verMiTrabajo = requierePermiso('seguimiento', 'mi_trabajo', 'lectura');
const editarMiTrabajo = requierePermiso('seguimiento', 'mi_trabajo', 'edicion');
const editarResumenEquipo = requierePermiso('seguimiento', 'resumen_equipo', 'edicion', undefined, {
  seccionesExtraPorRol: { contador: ['resumen_despacho'] },
});
const verMisCasos = requierePermiso('seguimiento', ['mi_trabajo', 'mi_resumen', 'calendario'], 'lectura');

// POST /casos — Registrar un nuevo caso (contador o auxiliar autenticado) (RF-09, RF-17 a RF-21)
router.post('/', authenticateToken, editarMiTrabajo, asyncHandler(createCase));

// POST /casos/para-auxiliar — El auxiliar crea un caso a nombre de su contador (RF-AX-13)
router.post('/para-auxiliar', authenticateToken, editarMiTrabajo, asyncHandler(crearCasoComoAuxiliar));

// POST /casos/para-mi-auxiliar — El contador registra un caso nuevo a nombre de uno de sus auxiliares
router.post(
  '/para-mi-auxiliar',
  authenticateToken,
  editarMiTrabajo,
  requireContador,
  asyncHandler(crearCasoParaMiAuxiliar)
);

// PATCH /casos/:id — Editar un caso propio o del equipo (contador o auxiliar, checkCaseOwnership) (RF-22)
router.patch('/:id', authenticateToken, editarMiTrabajo, asyncHandler(checkCaseOwnership), asyncHandler(updateCase));

// PATCH /casos/:id/responsable — El contador pasa un caso a él mismo o a uno de sus auxiliares
router.patch('/:id/responsable', authenticateToken, editarMiTrabajo, requireContador, asyncHandler(pasarCaso));

// PATCH /casos/:id/prioridad — Cambia la prioridad del caso de cualquier contador y lo avisa
// (lo hace el administrador; con «Resumen del equipo» en edición, también quien lo tenga)
router.patch('/:id/prioridad', authenticateToken, editarResumenEquipo, asyncHandler(cambiarPrioridadComoAdmin));

// GET /casos/sin-cliente — Casos propios sin cliente del catálogo, con sugerencias (rebanada 63c)
router.get('/sin-cliente', authenticateToken, verMiTrabajo, asyncHandler(casosSinCliente));

// PUT /casos/:id/cliente — El dueño liga su caso con un cliente del catálogo (no cambia el texto)
router.put('/:id/cliente', authenticateToken, editarMiTrabajo, asyncHandler(ligarCasoACliente));

// GET /casos/mis-casos — Leer los propios casos de la cuenta autenticada (RF-15, RF-24)
router.get('/mis-casos', authenticateToken, verMisCasos, asyncHandler(getMyCases));

module.exports = router;
