const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requireAdminOrSistema } = require('../middlewares/roleMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const { createUser, resetPassword, listUsers, updateUser } = require('../controllers/UserController');
const { listarContadoresDeAuxiliar, ajustarContadoresDeAuxiliar } = require('../controllers/AuxiliarController');
const { asyncHandler } = require('../utils/asyncHandler');

// GET/PUT /usuarios/:id/contadores — El despacho consulta o fija a qué contadores apoya un auxiliar
router.get('/:id/contadores', authenticateToken, requireAdminOrSistema, asyncHandler(listarContadoresDeAuxiliar));
router.put('/:id/contadores', authenticateToken, requireAdminOrSistema, asyncHandler(ajustarContadoresDeAuxiliar));

// GET /usuarios — Directorio de cuentas con datos públicos, solo consulta. Administrador y sistemas lo usan siempre
// (Ajustes); el resto, con la sección «Directorio» (la recepcionista la trae por su rol; 65d).
router.get(
  '/',
  authenticateToken,
  requierePermiso('seguimiento', 'directorio', 'lectura', undefined, {
    rolesExentos: ['administrador', 'usuarios_de_sistema'],
  }),
  asyncHandler(listUsers)
);

// POST /usuarios — Alta de usuario protegida (solo administrador o usuarios_de_sistema) (RF-28 a RF-30)
router.post('/', authenticateToken, requireAdminOrSistema, asyncHandler(createUser));

// PATCH /usuarios/restablecer-contrasena — Restablecimiento por correo, que va en el cuerpo (RF-42 a RF-44, historia 9b)
router.patch(
  '/restablecer-contrasena',
  authenticateToken,
  requireAdminOrSistema,
  asyncHandler(resetPassword)
);

// PATCH /usuarios/:id — Edita nombre, correo, rol y contador que apoya (nunca la contraseña)
router.patch('/:id', authenticateToken, requireAdminOrSistema, asyncHandler(updateUser));

module.exports = router;
