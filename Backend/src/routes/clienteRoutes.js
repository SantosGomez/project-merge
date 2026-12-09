const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requireContadorOAuxiliar, requireLlevaClientes } = require('../middlewares/roleMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const {
  listarMisClientes,
  miCartera,
  buscarCatalogo,
  listarElegibles,
  crearProvisional,
  crearClientePropio,
  actualizarClientePropio,
  vincularClientes,
  desvincularCliente,
} = require('../controllers/ClienteController');
const { requireModuloActividades } = require('../middlewares/moduloMiddleware');
const { asyncHandler } = require('../utils/asyncHandler');

// GET /clientes — Clientes propios del contador o auxiliar
router.get('/', authenticateToken, requireContadorOAuxiliar, requireModuloActividades, asyncHandler(listarMisClientes));

// Cartera propia: la ve y la cambia quien puede llevar clientes. No lleva requireModuloActividades
// porque «Mi perfil» lo ve todo el que trabaja casos.

// GET /clientes/mi-cartera — Clientes vinculados a quien consulta
router.get('/mi-cartera', authenticateToken, requireLlevaClientes, asyncHandler(miCartera));

// GET /clientes/catalogo — Busca clientes activos del catálogo para vincularlos
router.get('/catalogo', authenticateToken, requireLlevaClientes, asyncHandler(buscarCatalogo));

// GET /clientes/elegibles — Clientes activos que quien consulta puede elegir en casos, auditorías y juntas
// Lo piden los formularios de casos, auditorías y juntas: basta con poder editar en alguna de esas secciones.
router.get(
  '/elegibles',
  authenticateToken,
  requierePermiso('seguimiento', ['mi_trabajo', 'auditorias', 'calendario'], 'edicion'),
  asyncHandler(listarElegibles)
);

// POST /clientes/provisional — Alta de un cliente escrito a mano (provisional) desde los formularios de casos,
// auditorías, juntas y honorarios; basta con poder editar en alguna de esas secciones.
router.post(
  '/provisional',
  authenticateToken,
  requierePermiso('seguimiento', ['mi_trabajo', 'auditorias', 'calendario', 'honorarios'], 'edicion'),
  asyncHandler(crearProvisional)
);

// POST /clientes/propio — Alta de un cliente completo en la cartera propia (solo contador con el permiso, rebanada 100)
router.post(
  '/propio',
  authenticateToken,
  requierePermiso('seguimiento', 'cartera_clientes', 'edicion'),
  asyncHandler(crearClientePropio)
);

// PATCH /clientes/propio/:id — Edita nombre, RFC, correo y teléfono de un cliente de la cartera alcanzable
router.patch(
  '/propio/:id',
  authenticateToken,
  requierePermiso('seguimiento', 'cartera_clientes', 'edicion'),
  asyncHandler(actualizarClientePropio)
);

// POST /clientes/vinculos — Vincula clientes del catálogo a la cartera propia (todo o nada)
router.post('/vinculos', authenticateToken, requireLlevaClientes, asyncHandler(vincularClientes));

// DELETE /clientes/vinculos/:clienteId — Quita solo el vínculo propio con un cliente
router.delete('/vinculos/:clienteId', authenticateToken, requireLlevaClientes, asyncHandler(desvincularCliente));

module.exports = router;
