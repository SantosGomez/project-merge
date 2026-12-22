# MEMORY.md — Delgrow Flow
Memoria entre sesiones (máx. ~50 líneas: resumir, no apilar). Reglas fijas en `AGENTS.md`; detalle en `docs/rebanadas/` y en git (historial largo hasta `9ceb34f`: `git show 9ceb34f:MEMORY.md`). Nada sensible aquí.

## Estado (2026-12-22)
- Revisión de «Mi Calendario» (22 dic, con commit, sin publicar), todo corregido: elegir una agenda con nombre largo ya no ensancha la página; «Nueva junta» flotante va sobre el calendario (`z-index: 5`; sus capas llegan a 4); el aviso vacío va arriba en celular; «Modalidad» con borde y 44 px; «Ver agenda de» con buscador también en celular y ancho fijo en computadora (si crece al abrirse, la cabecera salta de renglón); el nombre de la agenda ajena ya no se repite; en Mes, pulsar un día lo abre (también con teclado); campos de 16 px en celular para que iPhone no acerque la pantalla. Segunda pasada por roles (22 dic, con commit, sin publicar): el Mes y la tira de Semana del celular marcan los días con ausencias (línea punteada, como en Año); con otra agenda abierta, el aviso de la recepcionista solo dice de quién es y «Volver a mi agenda»; `/modulos` ya no se sale de la pantalla; las pestañas deslizantes caben en celular con una sola línea; «Mis casos» y «Mi resumen» con textos según el rol y «Elige» en vez de «Haz clic». Falta: teléfono real.
- Revisión de interfaz de RH, Cumplimientos y Resumen del despacho (22 dic, 17 hallazgos en `.impeccable/critique/`): los 5 graves en la rebanada 149, los medios (6 a 17) en la 152 y los menores en la 153 (solo frontend, con commit, sin publicar). La pantalla «Resumen del equipo» ahora se llama «Resumen del despacho» (lo decidió el usuario); los dos permisos conservan su nombre. La fila «Sin asignar» (clientes que no lleva ningún contador ni auxiliar) quedó en la 154, con servidor, con commit, sin publicar.
- Con commit, sin publicar: rebanada 150, `consolidarClientesRepetidos` ya conserva obligaciones, celdas e historial al fusionar (gana lo capturado; `actualizado_por` nulo no prueba que una celda sea automática: queda nulo al borrar la cuenta). Rebanada 151 (con commit): también mueve proyectos, SAT, e.firma, grupo y borradores, y recalcula las fechas límite. Una tabla nueva con `cliente_id` debe agregarse a `moverReferencias`.
- Con commit, sin publicar: rebanada 148, empresas de transporte (`clientes.transporte`, interruptor en los dos formularios de cliente) con «Estímulos» (mensual) y «Avisos» (anual, `mes_entrega` = 3: solo existe en el periodo de febrero). Toda consulta que una `cumplimiento_obligaciones` con un periodo debe usar `condicionDeMes`. Falta confirmar con el despacho que los avisos vencen el 17 de marzo.
- Con commit `4004616` (subido a GitHub), sin publicar: rebanada 147, «Notificar» al cliente por correo desde Cumplimientos (rápida o personalizada) y pestaña «Cumplimientos» por persona en «Resumen del equipo» (administrador y `resumen_despacho`; ver y notificar, no editar lo ajeno). 147b: «Notificar» también dentro del diálogo de cada cumplimiento, con menú de motivo (falta información / falta aprobación para la línea de captura); texto del segundo motivo confirmado. Sin historial visible de avisos (sería tabla nueva). Para probar correo, usar un SMTP falso local (`SMTP_HOST=127.0.0.1`), nunca el del `.env`.
- Hecha, con commit `f5bc04a` (subido a GitHub): rebanada 146, Cumplimientos por secciones (`config/obligaciones.js`), abre en el mes anterior (`mesDeTrabajo`), días hábiles por sexto dígito del RFC (ISR, IVA, retenciones, DIOT) salvo `clientes.dictaminada`. «Timbrado» y «Buzón» quedan con `activo = 0`, sin borrar. Al publicar, lo de noviembre ya vencido y no capturado saldrá en rojo. Confirmado por el usuario: la DIOT lleva días extra y, si el 17 cae en fin de semana, se cuentan desde el siguiente día hábil.
- Hecha, con commit `e88b3c1`: rebanada 145, vacaciones por periodo anual (periodo = aniversario; caducan a 18 meses, fecha exclusiva y fin de mes; se descuenta del periodo más antiguo vigente al inicio de la solicitud). El saldo se calcula en cada consulta, sin columnas nuevas; `sin_cubrir > 0` es la señal para rechazar al pedir, aprobar o cambiar el ingreso. Pendiente opcional: prueba de paridad entre `repartirSolicitudes` (backend) y `repartoDeSolicitud` (frontend).
- Trampa de pruebas en navegador: los puertos 3000 y 9000 los usa el usuario; probar en otros (`PORT`, `CORS_ORIGENES`, `API_URL`) y reiniciar su backend para ver cambios.
- El módulo `rh` se llama «Solicitud de Permisos» (22 dic, lo decidió el usuario; con commit, sin publicar): selector, menú, Ajustes → Permisos y mensajes de acceso. «Recursos Humanos» se queda solo para nombrar al área («Recursos Humanos aprobará tu solicitud»); la clave `rh` no cambia. `quasar.config.js` permite compartir las pruebas por un túnel con `COMPARTIR_API` (sin ella no cambia nada).
- Producción: versión 2.3.1 (buzón e.firma 133 y 135) + permisos por pestañas (solo frontend, sin anuncio; vuelta atrás `seguimiento-proyectos-frontend:previo-permisos-pestanas`).
- Sin publicar: 146, 147, 148, RH (139-145) y lo de backend de la 136. El frontend de 136-138 debió subir con las pestañas (deducido por horas de commit, sin verificar).
- Skills: opencode lee `.agents/skills/` y Claude Code `.claude/skills/`; se copian a mano en las dos (22 dic: `find-skills`, `systematic-debugging` y `web-design-guidelines`). No copiadas: `grill-me` (llama a `grilling`, que no está), `local-date` (escrita para otro proyecto) y `frontend-design` (ya está como plugin).
- Respaldos en `~/respaldos-seguimiento-proyectos/` y `Documents\respaldos-delgrow` (sin cifrar, nunca versionar). Imágenes previas etiquetadas `:antes-<cambio>-<fecha>`.

## Módulos
- Seguimiento (casos, auditorías, actividades, Mi Calendario, Cumplimientos 104-124 y 146), Documentos, Honorarios (66, 107-127), Monitoreo SAT (105, 132-138) y Recursos Humanos (139-145). En <1024 px: barra inferior (`opcionesDock`) + menú de módulos.
- Proyectos especiales (128-131): APAGADOS en producción (`PROYECTOS_ESPECIALES_HABILITADOS`); encender solo tras revisarlos con Brenda (`true` en el `.env` raíz y `up -d --no-deps backend`).
- Honorarios: acceso de administrador, administrativo o excepción `edicion`; participaciones en %, N cobros automáticos; cliente con `SelectorClienteCartera`/`SelectorClienteDialogo`.
- SAT: motor en `herramientas/sat/motor/` (sin modificar), corre en la PC del Docker y envía a `localhost:8080/api`; buzón e.firma con tarea cada 5 min (llave: `recoger_buzon.bat --rotar-llave`). Contadores entran por https.
- RH: solo solicitudes aprobadas en calendario; incapacidades son dato de salud (tipo y observaciones nunca a bitácora ni avisos). Reglas de privacidad del calendario por confirmar.
- Novedades: `utils/novedades.js` (popup). Correo aparte con `enviarNovedades.js` (ensayo sin `--enviar`; 2.1.0 ya enviado a todos, no repetir; 2.2.1 no enviado).

## Decisiones del usuario (no replantear)
- `usuarios_de_sistema` sí administra cuentas de administrador. Sin `AvisoSesionCaducada` en cambiar contraseña. Botón «Ajustes» de `/modulos` transparente.
- Honorarios: no juntar meses vacíos; fecha de cobro futura se rechaza; «quitar último cobro» ordena por fecha e id.
- Cumplimientos: se trabaja el mes anterior (146); el aviso cuenta ese mes y el previo; no se generan otros meses. Solo se anuncia lo que el usuario confirma.
- No se prueban en navegador: entrega al cliente con admin/sistemas ni «Reintentar»; correo de Recepción en producción. No se vacía el Base64 viejo de firmas.

## Pendientes
- Con el usuario: excepciones de Brenda en Permisos («Resumen del despacho», Honorarios `edicion`); validar días límite de Cumplimientos y la regla fiscal; corregir auditorías «Periodo por confirmar»; restablecer contraseñas reales.
- Probar en producción: carpeta compartida (recibir y ver el archivo), cartera propia (rebanada 100), popup de novedades, Auditorías con despacho, ausencias en agenda ajena (sin probar en navegador).
- RH: corregir incapacidades de más de 1 año, `fijarTramo` sin revisar saldos, festivos no contemplados.
- Clientes: 46 provisionales de carpetas sin clave/RFC; muchos sin RFC ni contador. Contador en Documentos › Clientes: ver solo su cartera (solo anotado, no implementar aún).
- Documentos: plantilla y documentos requeridos por cliente; contenedor, original/copia y `periodo_fin` para después.
- Unión: 63 (FK `cliente_id`), 56e (consolidar→importar), preguntas 1-3 de la 65; probar Web Push; túnel con nombre (falta dominio).
- Cuentas apagadas en Seguimiento aún usan rutas sin `requierePermiso` (actividades, jornadas, informes, clientes).
- Proponer a `AGENTS.md`: secciones nuevas (Cumplimientos, SAT, RH, Honorarios), `TooltipRecortado` en celdas y calendario siempre con `q-btn`.

## Entorno y pruebas
- Base de prueba `delgrow_merge`; cuentas `admin_seed@` y `contador_seed@prueba.local`. La base del Docker se llama `delgrow_contadores` como la de XAMPP: comprobar `@@version` (11.4).
- `Y:` es la carpeta real de clientes: no probar recepciones completas ahí. `Backend/.env` envía correo real de pruebas si `SMTP_*` está activo.
- Si 3000/9000 están ocupados, `preview_start` cae a 3001/9001 y CORS bloquea; un backend viejo no ve rutas nuevas (reiniciar o usar 3002/9002 propio).
- `prettier --check --end-of-line auto` (árbol CRLF; no formatear `test/*.js` en masa). Pruebas de texto: tolerar `\r\n` y `\s+`.
- Pruebas: una corrida interrumpida deja `zz_test_` (sesiones antes que cuentas; las creadas por navegador no las borra `limpiarDatosDePrueba`). Una sección nueva rompe tablas fijas de permisos.
- MariaDB: `DELETE` sin alias; cambiar FK = dos ALTER; `INSERT … SELECT` con conteo se interbloquea (usar `FOR UPDATE`). XAMPP «log sequence number in the future»: copiar `mysql\data` antes de tocar.
- `docker compose build` desde PowerShell sin `2>&1`; en Git Bash `docker compose cp` necesita ruta `C:/…`.
