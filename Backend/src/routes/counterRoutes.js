const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requireContador, requireContadorOAuxiliar } = require('../middlewares/roleMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const { listCounters, teamSummary, countCasesByStatus, getCasesByCounter, casosImportantesParaCalendario } =require('../controllers/CounterController');
const {
  listarAuxiliares,
  asignarAuxiliar,
  quitarAuxiliar,
  listarContadoresQueMeTienenComoAuxiliar,
  listarDisponiblesParaAuxiliar,
} = require('../controllers/AuxiliarController');
const { asignarCaso } = require('../controllers/CaseController');
const { asyncHandler } = require('../utils/asyncHandler');

// Permisos por sección (65d): «Resumen del equipo» (cifras y detalle de todo el despacho).
// El contador con «Resumen del despacho» (105) también abre estas rutas y ve todo el despacho.
const verResumenEquipo = requierePermiso('seguimiento', 'resumen_equipo', 'lectura', undefined, {
  seccionesExtraPorRol: { contador: ['resumen_despacho'] },
});
// La lista de contadores también la usa el administrador al elegir contadores en «Auditorías».
const listarParaElegir = requierePermiso('seguimiento', 'resumen_equipo', 'lectura', undefined, {
  seccionesExtraPorRol: { administrador: ['auditorias'], contador: ['resumen_despacho'] },
});
const editarResumenEquipo = requierePermiso('seguimiento', 'resumen_equipo', 'edicion');

// GET /contadores — Listar contadores («Resumen del equipo») (RF-12, RF-24)
router.get('/', authenticateToken, listarParaElegir, asyncHandler(listCounters));

// GET /contadores/resumen — Resumen de casos del equipo y por contador para los KPIs («Resumen del equipo»)
router.get('/resumen', authenticateToken, verResumenEquipo, asyncHandler(teamSummary));

// GET /contadores/casos-importantes — Casos importantes de todos (dashboard y capa del calendario del administrador);
// son datos de todo el despacho, así que los abre «Resumen del equipo»
router.get('/casos-importantes', authenticateToken, verResumenEquipo, asyncHandler(casosImportantesParaCalendario));

// Auxiliares: solo el contador dueño ve y cambia los suyos (RF-AX-01 a RF-AX-06). Viven en «Mi perfil», que no
// pertenece a ninguna sección: siguen con el rol, sin permiso por sección.
router.get('/:id/auxiliares', authenticateToken, requireContador, asyncHandler(listarAuxiliares));
router.get(
  '/:id/auxiliares-disponibles',
  authenticateToken,
  requireContador,
  asyncHandler(listarDisponiblesParaAuxiliar)
);
// El auxiliar consulta a qué contadores apoya (selector «Registrar caso para»)
router.get(
  '/:id/contadores-que-me-tienen-como-auxiliar',
  authenticateToken,
  requireContadorOAuxiliar,
  asyncHandler(listarContadoresQueMeTienenComoAuxiliar)
);
router.post(
  '/:id/auxiliares/:auxiliarId',
  authenticateToken,
  requireContador,
  asyncHandler(asignarAuxiliar)
);
router.delete(
  '/:id/auxiliares/:auxiliarId',
  authenticateToken,
  requireContador,
  asyncHandler(quitarAuxiliar)
);

// GET /contadores/:id/conteos — Conteo de casos por estado de un contador («Resumen del equipo») (RF-13, RF-16)
router.get('/:id/conteos', authenticateToken, verResumenEquipo, asyncHandler(countCasesByStatus));

// GET /contadores/:id/casos — Casos de un contador («Resumen del equipo») (RF-14, RF-16, RF-24)
router.get('/:id/casos', authenticateToken, verResumenEquipo, asyncHandler(getCasesByCounter));

// POST /contadores/:id/casos — Asigna un caso nuevo al contador y le avisa (lo hace el administrador)
router.post('/:id/casos', authenticateToken, editarResumenEquipo, asyncHandler(asignarCaso));

module.exports = router;
