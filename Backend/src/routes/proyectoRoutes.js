const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const { listar, obtener, crear, editar, opcionesResponsables, opcionesClientes } = require('../controllers/ProyectoController');
const { asyncHandler } = require('../utils/asyncHandler');

// Proyectos especiales (rebanada 128). `lectura` consulta; `edicion` crea y edita. No hay DELETE: se cierran con el estado.
const consultarProyectos = requierePermiso('seguimiento', 'proyectos', 'lectura');
const editarProyectos = requierePermiso('seguimiento', 'proyectos', 'edicion');

// GET /proyectos/opciones/... — Listas para elegir en el formulario (van antes de /:id)
router.get('/opciones/responsables', authenticateToken, editarProyectos, asyncHandler(opcionesResponsables));
router.get('/opciones/clientes', authenticateToken, editarProyectos, asyncHandler(opcionesClientes));

// GET /proyectos?estado=&q= — Lista
router.get('/', authenticateToken, consultarProyectos, asyncHandler(listar));

// GET /proyectos/:id — Un proyecto
router.get('/:id', authenticateToken, consultarProyectos, asyncHandler(obtener));

// POST /proyectos — Alta
router.post('/', authenticateToken, editarProyectos, asyncHandler(crear));

// PATCH /proyectos/:id — Edición
router.patch('/:id', authenticateToken, editarProyectos, asyncHandler(editar));

module.exports = router;
