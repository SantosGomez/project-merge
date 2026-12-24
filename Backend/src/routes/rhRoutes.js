const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const {
  listarMias,
  verPase,
  crear,
  cancelar,
  listarParaAprobar,
  resolver,
  listarDeMiEquipo,
  verEquipo,
  darVistoBueno,
  cambiarEncargado,
  confirmarReposicion,
  listarReposiciones,
  fijarDatosDePersona,
  saldoPropio,
  listarEmpleados,
  fijarIngreso,
  listarPolitica,
  fijarTramo,
} = require('../controllers/rhController');
const areas = require('../controllers/rhAreasController');
const kardex = require('../controllers/rhKardexController');
const incapacidades = require('../controllers/rhIncapacidadesController');
const calendario = require('../controllers/rhCalendarioController');
const { asyncHandler } = require('../utils/asyncHandler');

// Recursos Humanos (rebanadas 140 y 141): solicitudes de permiso y vacaciones; 142: incapacidades. Cada ruta pide su sección del módulo `rh`.
const MENSAJE_SIN_PERMISO = 'Sin permiso sobre Solicitud de Permisos: pide a un administrador que te dé acceso a esta sección';
const verMisSolicitudes = requierePermiso('rh', 'mis_solicitudes', 'lectura', MENSAJE_SIN_PERMISO);
const editarMisSolicitudes = requierePermiso('rh', 'mis_solicitudes', 'edicion', MENSAJE_SIN_PERMISO);
const verAprobaciones = requierePermiso('rh', 'aprobaciones', 'lectura', MENSAJE_SIN_PERMISO);
const editarAprobaciones = requierePermiso('rh', 'aprobaciones', 'edicion', MENSAJE_SIN_PERMISO);
const verVacacionesAjustes = requierePermiso('rh', 'vacaciones_ajustes', 'lectura', MENSAJE_SIN_PERMISO);
const editarVacacionesAjustes = requierePermiso('rh', 'vacaciones_ajustes', 'edicion', MENSAJE_SIN_PERMISO);
const verIncapacidades = requierePermiso('rh', 'incapacidades', 'lectura', MENSAJE_SIN_PERMISO);
const editarIncapacidades = requierePermiso('rh', 'incapacidades', 'edicion', MENSAJE_SIN_PERMISO);
const verCalendario = requierePermiso('rh', 'calendario_ausencias', 'lectura', MENSAJE_SIN_PERMISO);

// GET /rh/solicitudes/mias — Las solicitudes de quien consulta (lectura)
router.get('/solicitudes/mias', authenticateToken, verMisSolicitudes, asyncHandler(listarMias));

// GET /rh/solicitudes/:id/pase — Pase de un permiso aprobado (lectura de Mis solicitudes o de Aprobaciones; quién ve
// cuál, en el controlador)
const verPases = requierePermiso('rh', ['mis_solicitudes', 'aprobaciones'], 'lectura', MENSAJE_SIN_PERMISO);
router.get('/solicitudes/:id/pase', authenticateToken, verPases, asyncHandler(verPase));

// POST /rh/solicitudes — Pedir un permiso (edición)
router.post('/solicitudes', authenticateToken, editarMisSolicitudes, asyncHandler(crear));

// PATCH /rh/solicitudes/:id/cancelar — Cancelar una solicitud propia pendiente (edición)
router.patch('/solicitudes/:id/cancelar', authenticateToken, editarMisSolicitudes, asyncHandler(cancelar));

// GET /rh/solicitudes?estado=pendiente|historial — Solicitudes de todos (lectura de Aprobaciones)
router.get('/solicitudes', authenticateToken, verAprobaciones, asyncHandler(listarParaAprobar));

// PATCH /rh/solicitudes/:id/resolver — Aprobar o rechazar (edición de Aprobaciones)
router.patch('/solicitudes/:id/resolver', authenticateToken, editarAprobaciones, asyncHandler(resolver));

// Visto bueno del encargado (rebanada 157)
// GET /rh/solicitudes/mi-equipo?estado=pendiente|historial — Las de quien consulta como encargado (lectura de Mis solicitudes)
router.get('/solicitudes/mi-equipo', authenticateToken, verMisSolicitudes, asyncHandler(listarDeMiEquipo));

// PATCH /rh/solicitudes/:id/visto-bueno — El encargado autoriza o rechaza (edición de Mis solicitudes)
router.patch('/solicitudes/:id/visto-bueno', authenticateToken, editarMisSolicitudes, asyncHandler(darVistoBueno));

// PATCH /rh/solicitudes/:id/encargado — RH cambia o quita al encargado (edición de Aprobaciones)
router.patch('/solicitudes/:id/encargado', authenticateToken, editarAprobaciones, asyncHandler(cambiarEncargado));

// GET /rh/reposiciones?estado=pendiente|historial — Permisos con horas por reponer (edición de Confirmar horas repuestas, rebanada 166)
const confirmarHoras = requierePermiso('rh', 'reposiciones', 'edicion', MENSAJE_SIN_PERMISO);
router.get('/reposiciones', authenticateToken, confirmarHoras, asyncHandler(listarReposiciones));

// PATCH /rh/solicitudes/:id/reposicion — Confirmar que se repusieron las horas (rebanada 164): el encargado, con edición
// de Mis solicitudes; RH, con edición de Aprobaciones, o quien tiene Confirmar horas repuestas; quién puede con cuál, en
// el controlador
const editarReposicion = requierePermiso('rh', ['mis_solicitudes', 'aprobaciones', 'reposiciones'], 'edicion', MENSAJE_SIN_PERMISO);
router.patch('/solicitudes/:id/reposicion', authenticateToken, editarReposicion, asyncHandler(confirmarReposicion));

// Áreas y equipos (rebanada 163)
// GET /rh/equipo — Mi encargado y la gente a mi cargo (lectura de Mis solicitudes)
router.get('/equipo', authenticateToken, verMisSolicitudes, asyncHandler(verEquipo));

// GET /rh/areas — Áreas con su encargado (lectura de Ajustes de vacaciones)
router.get('/areas', authenticateToken, verVacacionesAjustes, asyncHandler(areas.listar));

// POST /rh/areas, PATCH y DELETE /rh/areas/:id — Agregar, editar y borrar (edición)
router.post('/areas', authenticateToken, editarVacacionesAjustes, asyncHandler(areas.crear));
router.patch('/areas/:id', authenticateToken, editarVacacionesAjustes, asyncHandler(areas.editar));
router.delete('/areas/:id', authenticateToken, editarVacacionesAjustes, asyncHandler(areas.borrar));

// Vacaciones (rebanada 141)
// GET /rh/vacaciones/saldo — Saldo propio (lectura de Mis solicitudes)
router.get('/vacaciones/saldo', authenticateToken, verMisSolicitudes, asyncHandler(saldoPropio));

// GET /rh/vacaciones/empleados — Personas con fecha de ingreso y saldo (lectura de Ajustes de vacaciones)
router.get('/vacaciones/empleados', authenticateToken, verVacacionesAjustes, asyncHandler(listarEmpleados));

// PATCH /rh/vacaciones/empleados/:id/ingreso — Capturar o limpiar la fecha de ingreso (edición)
router.patch('/vacaciones/empleados/:id/ingreso', authenticateToken, editarVacacionesAjustes, asyncHandler(fijarIngreso));

// PATCH /rh/vacaciones/empleados/:id/datos — Capturar área y encargado (edición)
router.patch('/vacaciones/empleados/:id/datos', authenticateToken, editarVacacionesAjustes, asyncHandler(fijarDatosDePersona));

// GET /rh/vacaciones/politica — Días por antigüedad (lectura)
router.get('/vacaciones/politica', authenticateToken, verVacacionesAjustes, asyncHandler(listarPolitica));

// PATCH /rh/vacaciones/politica/:anios_desde — Cambiar los días de un tramo (edición)
router.patch('/vacaciones/politica/:anios_desde', authenticateToken, editarVacacionesAjustes, asyncHandler(fijarTramo));

// Kardex e historial anterior (rebanada 165)
// GET /rh/vacaciones/kardex — El propio (lectura de Mis solicitudes)
router.get('/vacaciones/kardex', authenticateToken, verMisSolicitudes, asyncHandler(kardex.verPropio));

// GET /rh/vacaciones/empleados/:id/kardex — El de una persona (lectura de Ajustes de vacaciones)
router.get('/vacaciones/empleados/:id/kardex', authenticateToken, verVacacionesAjustes, asyncHandler(kardex.verDePersona));

// POST /rh/vacaciones/empleados/:id/historial — Registrar vacaciones ya tomadas (edición)
router.post('/vacaciones/empleados/:id/historial', authenticateToken, editarVacacionesAjustes, asyncHandler(kardex.registrar));

// POST /rh/vacaciones/empleados/:id/kardex — Importar un kardex leído en el navegador, con ensayo (edición, rebanada 167)
router.post('/vacaciones/empleados/:id/kardex', authenticateToken, editarVacacionesAjustes, asyncHandler(kardex.importar));

// PATCH /rh/vacaciones/historial/:id/anular — Anular un registro anterior (edición)
router.patch('/vacaciones/historial/:id/anular', authenticateToken, editarVacacionesAjustes, asyncHandler(kardex.anular));

// Incapacidades (rebanada 142): las registra solo RH, sin aprobación y sin borrado
// GET /rh/incapacidades?usuario_id=&anio= — Lista (lectura de Incapacidades)
router.get('/incapacidades', authenticateToken, verIncapacidades, asyncHandler(incapacidades.listar));

// GET /rh/incapacidades/personas — Personas que se pueden elegir (lectura)
router.get('/incapacidades/personas', authenticateToken, verIncapacidades, asyncHandler(incapacidades.listarPersonas));

// POST /rh/incapacidades — Registrar una incapacidad (edición)
router.post('/incapacidades', authenticateToken, editarIncapacidades, asyncHandler(incapacidades.crear));

// PATCH /rh/incapacidades/:id — Corregir una incapacidad (edición)
router.patch('/incapacidades/:id', authenticateToken, editarIncapacidades, asyncHandler(incapacidades.editar));

// Calendario de ausencias (rebanada 143): solo lectura
// GET /rh/calendario?mes=AAAA-MM — Ausencias aprobadas del mes (lectura de Calendario de ausencias)
router.get('/calendario', authenticateToken, verCalendario, asyncHandler(calendario.listar));

module.exports = router;
