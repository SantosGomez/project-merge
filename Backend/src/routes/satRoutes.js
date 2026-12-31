const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middlewares/authMiddleware');
const { requierePermiso } = require('../middlewares/permisos');
const { requiereClaveSat } = require('../middlewares/claveSatMiddleware');
const {
  recibirRevisiones,
  recibirPdf,
  resumen,
  descargarPdf,
  historialCliente,
  descargarPdfDeRevision,
} = require('../controllers/satController');
const {
  obtenerEstado,
  listarClientes,
  registrarCliente,
  actualizarCliente,
  eliminarCliente,
  ejecutarMotor,
  detenerMotor,
} = require('../controllers/satMotorController');
const {
  subirLlavePublica,
  obtenerLlavePublica,
  crearSolicitud,
  listarSolicitudes,
  cancelarSolicitud,
  listarPendientes,
  recibirResultado,
} = require('../controllers/satBuzonController');
const { crearOrden, obtenerOrden, ordenParaMotor, resultadoOrden } = require('../controllers/satOrdenController');
const {
  listarRepse,
  consultarRepse,
  actualizarRepse,
  repseParaMotor,
  padronParaMotor,
  resultadoDeLectura,
} = require('../controllers/repseController');
const {
  obtenerDescargaSat,
  cambiarDescargaSat,
  sinDescargaParaMotor,
  obtenerRepse,
  listarAccesos,
  capturarAcceso,
  retirarAcceso,
  accesosParaMotor,
  resultadoDeAcceso,
} = require('../controllers/portalesController');
const imss = require('../controllers/imssController');
const descargas = require('../controllers/satDescargasController');
const { asyncHandler } = require('../utils/asyncHandler');

// Monitoreo SAT (rebanada 105). Va montado antes del parser global de 100 kb: lleva sus propios parsers
// (lote de revisiones en JSON y PDFs en crudo).
const MENSAJE_SIN_PERMISO = 'Sin permiso sobre Monitoreo SAT: pide a un administrador que te dé acceso a esta sección';
const editarMonitoreo = requierePermiso('sat', 'monitoreo', 'edicion', MENSAJE_SIN_PERMISO);
const verMonitoreo = requierePermiso('sat', 'monitoreo', 'lectura', MENSAJE_SIN_PERMISO);

// POST /sat/revisiones — Recepción de una corrida (clave del programa de descarga, sin sesión)
router.post('/revisiones', requiereClaveSat, express.json({ limit: '1mb' }), asyncHandler(recibirRevisiones));

// PUT /sat/revisiones/:id/pdf/:tipo — PDF de una revisión (clave del programa de descarga, sin sesión)
router.put('/revisiones/:id/pdf/:tipo', requiereClaveSat, express.raw({ type: () => true, limit: '10mb' }), asyncHandler(recibirPdf));

// GET /sat/resumen — Última revisión de cada cliente (lectura)
router.get('/resumen', authenticateToken, verMonitoreo, asyncHandler(resumen));

// GET /sat/clientes/:rfc/pdf/:tipo — PDF vigente de un cliente (lectura)
router.get('/clientes/:rfc/pdf/:tipo', authenticateToken, verMonitoreo, asyncHandler(descargarPdf));

// GET /sat/clientes/:rfc/revisiones — Historial de revisiones con PDFs de un cliente (lectura)
router.get('/clientes/:rfc/revisiones', authenticateToken, verMonitoreo, asyncHandler(historialCliente));

// GET /sat/revisiones/:id/pdf/:tipo — PDF de una revisión histórica (lectura)
router.get('/revisiones/:id/pdf/:tipo', authenticateToken, verMonitoreo, asyncHandler(descargarPdfDeRevision));

// Importación desde el navegador: la persona elige la carpeta de resultados, el navegador la lee y manda lo
// mismo que el programa (revisiones y PDFs), pero con su sesión y permiso de edición (sin clave).
// POST /sat/importar/revisiones — Lote de revisiones (edición)
router.post('/importar/revisiones', authenticateToken, editarMonitoreo, express.json({ limit: '1mb' }), asyncHandler(recibirRevisiones));

// PUT /sat/importar/revisiones/:id/pdf/:tipo — PDF de una revisión (edición)
router.put(
  '/importar/revisiones/:id/pdf/:tipo',
  authenticateToken,
  editarMonitoreo,
  express.raw({ type: () => true, limit: '10mb' }),
  asyncHandler(recibirPdf)
);

// Buzón de e.firma (rebanada 133a): la PC del motor sube su llave pública (solo con la clave, sin sesión) y el
// navegador la consulta para cifrar (sesión + sección «efirma»).
const MENSAJE_SIN_PERMISO_EFIRMA = 'Sin permiso para registrar e.firma: pide a un administrador que te dé acceso a esta sección';
const verEfirma = requierePermiso('sat', 'efirma', 'lectura', MENSAJE_SIN_PERMISO_EFIRMA);
router.put('/buzon/llave-publica', requiereClaveSat, express.json({ limit: '16kb' }), asyncHandler(subirLlavePublica));
router.get('/efirma/llave-publica', authenticateToken, verEfirma, asyncHandler(obtenerLlavePublica));

// Rebanada 133b: solicitudes de e.firma. El cuerpo lleva el .cer y el paquete cifrado (máx. 64 KB): límite propio.
const editarEfirma = requierePermiso('sat', 'efirma', 'edicion', MENSAJE_SIN_PERMISO_EFIRMA);
router.post('/efirma/solicitudes', authenticateToken, editarEfirma, express.json({ limit: '200kb' }), asyncHandler(crearSolicitud));
router.get('/efirma/solicitudes', authenticateToken, verEfirma, asyncHandler(listarSolicitudes));
router.delete('/efirma/solicitudes/:id', authenticateToken, editarEfirma, asyncHandler(cancelarSolicitud));

// Rebanada 208: «¿Descargar constancia y opinión 32-D?» de un cliente, y a quién se salta el motor.
router.get('/efirma/clientes/:clienteId', authenticateToken, editarEfirma, asyncHandler(obtenerDescargaSat));
router.patch('/efirma/clientes/:clienteId', authenticateToken, editarEfirma, express.json({ limit: '1kb' }), asyncHandler(cambiarDescargaSat));
router.get('/buzon/sin-descarga', requiereClaveSat, asyncHandler(sinDescargaParaMotor));

// Rebanada 133c: la PC del motor recoge las pendientes y reporta el resultado (solo con la clave, sin sesión).
router.get('/buzon/pendientes', requiereClaveSat, asyncHandler(listarPendientes));
router.post('/buzon/solicitudes/:id/resultado', requiereClaveSat, express.json({ limit: '16kb' }), asyncHandler(recibirResultado));

// Rebanada 174: orden de descarga para un servidor sin motor. La pide la sesión y la recoge la PC del motor.
router.get('/descarga/orden', authenticateToken, editarMonitoreo, asyncHandler(obtenerOrden));
router.post('/descarga/orden', authenticateToken, editarMonitoreo, asyncHandler(crearOrden));
router.get('/buzon/orden', requiereClaveSat, asyncHandler(ordenParaMotor));
router.post('/buzon/orden/resultado', requiereClaveSat, express.json({ limit: '16kb' }), asyncHandler(resultadoOrden));

// Rebanada 206: descargas del REPSE y del IMSS desde «Seguridad social». Entran con la e.firma de todos los marcados: exigen
// edición de Monitoreo SAT, como la descarga del SAT.
router.get('/descargas', authenticateToken, editarMonitoreo, asyncHandler(descargas.listarDescargas));
router.post('/descargas/:tipo', authenticateToken, editarMonitoreo, asyncHandler(descargas.pedirDescarga));
router.get('/buzon/descargas', requiereClaveSat, asyncHandler(descargas.descargasParaMotor));
router.post('/buzon/descargas/:tipo/resultado', requiereClaveSat, express.json({ limit: '4kb' }), asyncHandler(descargas.resultadoDescarga));

// Rebanada 189: REPSE (padrón público de la STPS). Consultar y marcar exigen edición de la sección «repse».
const MENSAJE_SIN_PERMISO_REPSE = 'Sin permiso sobre REPSE: pide a un administrador que te dé acceso a esta sección';
const verRepse = requierePermiso('sat', 'repse', 'lectura', MENSAJE_SIN_PERMISO_REPSE);
const editarRepse = requierePermiso('sat', 'repse', 'edicion', MENSAJE_SIN_PERMISO_REPSE);
router.get('/repse', authenticateToken, verRepse, asyncHandler(listarRepse));
router.post('/repse/:clienteId/consultar', authenticateToken, editarRepse, asyncHandler(consultarRepse));
router.patch('/repse/:clienteId', authenticateToken, editarRepse, express.json({ limit: '1kb' }), asyncHandler(actualizarRepse));

// Rebanada 201: portales del cliente. «¿Requiere REPSE?» es de la sección «repse» y los accesos, de «efirma».
router.get('/repse/:clienteId', authenticateToken, verRepse, asyncHandler(obtenerRepse));
router.get('/accesos/:clienteId', authenticateToken, verEfirma, asyncHandler(listarAccesos));
router.post('/accesos/:clienteId', authenticateToken, editarEfirma, express.json({ limit: '200kb' }), asyncHandler(capturarAcceso));
router.delete('/accesos/:clienteId/:id', authenticateToken, editarEfirma, asyncHandler(retirarAcceso));
router.get('/buzon/accesos', requiereClaveSat, asyncHandler(accesosParaMotor));
router.post('/buzon/accesos/:id/resultado', requiereClaveSat, express.json({ limit: '16kb' }), asyncHandler(resultadoDeAcceso));

// Rebanada 202: la PC del motor lee el periodo de renovación en el portal del REPSE (solo con la clave, sin sesión).
router.get('/buzon/repse', requiereClaveSat, asyncHandler(repseParaMotor));
router.post('/buzon/repse/:clienteId/padron', requiereClaveSat, asyncHandler(padronParaMotor));
router.post('/buzon/repse/:clienteId/resultado', requiereClaveSat, express.json({ limit: '1kb' }), asyncHandler(resultadoDeLectura));

// Rebanada 204b: opinión del IMSS. La envía el lector con la clave; la ve quien ve los PDFs del SAT.
router.put('/buzon/imss', requiereClaveSat, express.json({ limit: '10mb' }), asyncHandler(imss.recibirOpinion));
router.get('/buzon/imss', requiereClaveSat, asyncHandler(imss.clientesParaMotor));
router.post('/buzon/imss/:clienteId/resultado', requiereClaveSat, express.json({ limit: '1kb' }), asyncHandler(imss.recibirFalla));
router.get('/imss/clientes/:clienteId', authenticateToken, editarMonitoreo, asyncHandler(imss.obtenerMarca));
router.patch('/imss/clientes/:clienteId', authenticateToken, editarMonitoreo, express.json({ limit: '1kb' }), asyncHandler(imss.cambiarMarca));
router.get('/motor/imss', authenticateToken, editarMonitoreo, asyncHandler(imss.estadoDelMotor));
router.post('/motor/imss', authenticateToken, editarMonitoreo, express.json({ limit: '1kb' }), asyncHandler(imss.pedirOpinion));
router.get('/imss', authenticateToken, verMonitoreo, asyncHandler(imss.listarClientes));
router.get('/imss/:rfc', authenticateToken, verMonitoreo, asyncHandler(imss.historial));
router.get('/imss/opiniones/:id/pdf', authenticateToken, verMonitoreo, asyncHandler(imss.descargarPdf));

// Administración y ejecución del motor local de Python desde la app web (edición)
router.get('/motor/estado', authenticateToken, editarMonitoreo, asyncHandler(obtenerEstado));
router.get('/motor/clientes', authenticateToken, editarMonitoreo, asyncHandler(listarClientes));
router.post('/motor/clientes', authenticateToken, editarMonitoreo, express.json({ limit: '512kb' }), asyncHandler(registrarCliente));
router.patch('/motor/clientes/:rfc', authenticateToken, editarMonitoreo, express.json({ limit: '16kb' }), asyncHandler(actualizarCliente));
router.delete('/motor/clientes/:rfc', authenticateToken, editarMonitoreo, asyncHandler(eliminarCliente));
router.post('/motor/ejecutar', authenticateToken, editarMonitoreo, express.json({ limit: '16kb' }), asyncHandler(ejecutarMotor));
router.post('/motor/detener', authenticateToken, editarMonitoreo, asyncHandler(detenerMotor));

module.exports = router;
