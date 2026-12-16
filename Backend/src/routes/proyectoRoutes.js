const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const { requireContadorOAuxiliar } = require('../middlewares/roleMiddleware');
const { requireProyectosEspeciales } = require('../middlewares/moduloMiddleware');
const {
  listar,
  obtener,
  crear,
  editar,
  proponer,
  misPropuestas,
  aprobar,
  rechazar,
  opcionesResponsables,
  opcionesClientes,
} = require('../controllers/ProyectoController');
const { asyncHandler } = require('../utils/asyncHandler');

// Proyectos especiales (rebanada 128). `lectura` consulta; `edicion` crea y edita. No hay DELETE: se cierran con el estado.
const consultarProyectos = requierePermiso('seguimiento', 'proyectos', 'lectura');
const editarProyectos = requierePermiso('seguimiento', 'proyectos', 'edicion');

// GET /proyectos/opciones/... — Listas para elegir en el formulario (van antes de /:id)
router.get('/opciones/responsables', authenticateToken, editarProyectos, asyncHandler(opcionesResponsables));
router.get('/opciones/clientes', authenticateToken, editarProyectos, asyncHandler(opcionesClientes));

// Propuestas (rebanada 131): contador y auxiliar proponen y consultan las suyas, sin necesitar la sección `proyectos`.
// Van antes de /:id para que «mis-propuestas» no se tome por un id.
router.post('/propuestas', authenticateToken, requireProyectosEspeciales, requireContadorOAuxiliar, asyncHandler(proponer));
router.get('/mis-propuestas', authenticateToken, requireProyectosEspeciales, requireContadorOAuxiliar, asyncHandler(misPropuestas));

// GET /proyectos?estado=&q= — Lista
router.get('/', authenticateToken, consultarProyectos, asyncHandler(listar));

// GET /proyectos/:id — Un proyecto
router.get('/:id', authenticateToken, consultarProyectos, asyncHandler(obtener));

// POST /proyectos — Alta
router.post('/', authenticateToken, editarProyectos, asyncHandler(crear));

// PATCH /proyectos/:id — Edición
router.patch('/:id', authenticateToken, editarProyectos, asyncHandler(editar));

// POST /proyectos/:id/aprobar y /rechazar — Gerencia resuelve una propuesta (solo desde «propuesto»; si ya se resolvió, 409)
router.post('/:id/aprobar', authenticateToken, editarProyectos, asyncHandler(aprobar));
router.post('/:id/rechazar', authenticateToken, editarProyectos, asyncHandler(rechazar));

module.exports = router;
