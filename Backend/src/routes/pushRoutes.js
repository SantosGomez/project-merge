const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { obtenerClave, guardarSuscripcion, quitarSuscripcion } = require('../controllers/PushController');
const { asyncHandler } = require('../utils/asyncHandler');

// GET /push/clave — Clave pública VAPID que el navegador necesita para suscribirse
router.get('/clave', authenticateToken, asyncHandler(obtenerClave));

// POST /push/suscripciones — Guarda la suscripción push del equipo de la cuenta con sesión
router.post('/suscripciones', authenticateToken, asyncHandler(guardarSuscripcion));

// DELETE /push/suscripciones — Quita la suscripción push de este equipo (endpoint en el cuerpo)
router.delete('/suscripciones', authenticateToken, asyncHandler(quitarSuscripcion));

module.exports = router;
