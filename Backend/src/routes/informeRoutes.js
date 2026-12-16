const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requireContadorOAuxiliar } = require('../middlewares/roleMiddleware');
const { obtenerTiempo } = require('../controllers/InformeTiempoController');
const { obtenerProyectos } = require('../controllers/InformeProyectosController');
const { requierePermiso } = require('../middlewares/permisos');
const { requireModuloActividades } = require('../middlewares/moduloMiddleware');
const { asyncHandler } = require('../utils/asyncHandler');

// Informes de horas del contador o auxiliar: cada quien solo los suyos (ni el administrador ni el contador ven los ajenos)
router.get('/tiempo', authenticateToken, requireContadorOAuxiliar, requireModuloActividades, asyncHandler(obtenerTiempo));

// Horas por proyecto especial para gerencia (rebanada 130): de todas las personas; la abre la sección «proyectos» (lectura o edición)
router.get('/proyectos', authenticateToken, requierePermiso('seguimiento', 'proyectos', 'lectura'), asyncHandler(obtenerProyectos));

module.exports = router;
