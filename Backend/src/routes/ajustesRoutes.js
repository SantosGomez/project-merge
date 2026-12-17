const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const {
  requireAdminOrSistema,
  requireAltaClientes,
  requireConsultaClientesAjustes,
} = require('../middlewares/roleMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const {
  listarClientes,
  listarContadores,
  crearCliente,
  actualizarCliente,
  reemplazarContadoresDelCliente,
} = require('../controllers/AjustesController');
const {
  listarGrupos,
  crearGrupo,
  actualizarGrupo,
  reemplazarClientesDelGrupo,
} = require('../controllers/GruposClientesController');
const { resumenPermisos, obtenerPermisos, guardarPermisos } = require('../controllers/PermisosController');
const { listarObligacionesConDia, cambiarDiaLimite } = require('../controllers/cumplimientoController');
const { asyncHandler } = require('../utils/asyncHandler');

// GET /ajustes/clientes — Catálogo de clientes (administrador, usuarios_de_sistema y recepcionista, o quien
// tenga «Modificar clientes (Ajustes)»)
router.get('/clientes', authenticateToken, requireConsultaClientesAjustes, asyncHandler(listarClientes));

// GET /ajustes/contadores — Cuentas que pueden llevar clientes (las mismas que consultan el catálogo)
router.get('/contadores', authenticateToken, requireConsultaClientesAjustes, asyncHandler(listarContadores));

// POST /ajustes/clientes — Alta de un cliente (administrador, usuarios_de_sistema y recepcionista)
router.post('/clientes', authenticateToken, requireAltaClientes, asyncHandler(crearCliente));

// PATCH /ajustes/clientes/:id — Editar datos (con «Modificar clientes (Ajustes)», de todos los clientes, sin alcance
// propio) y estado (el estado solo lo cambian administrador y usuarios_de_sistema: lo exige el controlador)
router.patch(
  '/clientes/:id',
  authenticateToken,
  requierePermiso('seguimiento', 'clientes_ajustes', 'edicion'),
  asyncHandler(actualizarCliente)
);

// PUT /ajustes/clientes/:id/contadores — Reemplazar sus contadores (solo administrador o usuarios_de_sistema)
router.put(
  '/clientes/:id/contadores',
  authenticateToken,
  requireAdminOrSistema,
  asyncHandler(reemplazarContadoresDelCliente)
);

// Grupos de clientes (empresas con el mismo dueño o patrón). Consulta como el catálogo; crear, renombrar y
// asignar clientes con «Modificar clientes (Ajustes)» (el estado, solo administrador y usuarios_de_sistema).
router.get('/grupos', authenticateToken, requireConsultaClientesAjustes, asyncHandler(listarGrupos));
router.post(
  '/grupos',
  authenticateToken,
  requierePermiso('seguimiento', 'clientes_ajustes', 'edicion'),
  asyncHandler(crearGrupo)
);
router.patch(
  '/grupos/:id',
  authenticateToken,
  requierePermiso('seguimiento', 'clientes_ajustes', 'edicion'),
  asyncHandler(actualizarGrupo)
);
router.put(
  '/grupos/:id/clientes',
  authenticateToken,
  requierePermiso('seguimiento', 'clientes_ajustes', 'edicion'),
  asyncHandler(reemplazarClientesDelGrupo)
);

// Días límite de las obligaciones de Cumplimientos (rebanada 121): administrador y sistemas por su rol; un contador
// con la excepción «Días límite de obligaciones (Ajustes)». Solo se edita el día, no se crean ni borran obligaciones.
router.get(
  '/obligaciones',
  authenticateToken,
  requierePermiso('seguimiento', 'obligaciones_ajustes', 'lectura'),
  asyncHandler(listarObligacionesConDia)
);
router.patch(
  '/obligaciones/:id',
  authenticateToken,
  requierePermiso('seguimiento', 'obligaciones_ajustes', 'edicion'),
  asyncHandler(cambiarDiaLimite)
);

// GET /ajustes/usuarios/permisos — Resumen de módulos y excepciones de todas las cuentas (directorio de Usuarios)
router.get('/usuarios/permisos', authenticateToken, requireAdminOrSistema, asyncHandler(resumenPermisos));

// GET /ajustes/usuarios/:id/permisos — Niveles por sección de una cuenta (administrador o usuarios_de_sistema)
router.get('/usuarios/:id/permisos', authenticateToken, requireAdminOrSistema, asyncHandler(obtenerPermisos));

// PUT /ajustes/usuarios/:id/permisos — Rol en Documentos y excepciones por sección (nadie cambia los propios)
router.put('/usuarios/:id/permisos', authenticateToken, requireAdminOrSistema, asyncHandler(guardarPermisos));

module.exports = router;
