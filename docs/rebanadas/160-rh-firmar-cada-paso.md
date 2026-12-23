# Rebanada 160 — Permisos: cada persona firma su paso

Riesgo: medio-alto (permisos, datos personales, tabla nueva). Revisión: `reviewer`.
Aprobada por el usuario el 2026-12-23 («Aprobar el plan»), con la tabla nueva. Sigue la 161 («Ver pase»).

## Decisiones del usuario

- La firma se dibuja cada vez; no hay firma guardada en el perfil.
- El pase no se imprime: se conserva en el sistema y se consulta cuando haga falta (161).

## Base de datos (`migrarRh()`, repetible, sin borrar datos)

Tabla `rh_firmas`: `id`; `solicitud_id` INT NOT NULL (FK a `rh_solicitudes`, CASCADE); `paso` ENUM('empleado','encargado','rh') NOT NULL;
`usuario_id` INT NULL (FK a `usuarios`, SET NULL); `nombre` (copia del nombre de quien firma, mismo largo que `usuarios.nombre`);
`imagen` MEDIUMBLOB NOT NULL (bytes del PNG); `firmado_en` DATETIME NOT NULL (hora local). UNIQUE (`solicitud_id`, `paso`).

## Contrato

Campo nuevo `firma`: data URL PNG. Se decodifica con `decodificarFirmaPng` (`modulos/documentos/logica/almacenamiento.mjs`, sin
modificarlo) y con un tope propio de 60 000 caracteres, para caber en el cuerpo de 100 kb. Falta, formato inválido o exceso: 400 en tres
partes. Solo se pide en los **permisos**; las vacaciones no cambian y, si la mandan, se ignora.

1. `POST /rh/solicitudes` (permiso): `firma` obligatoria; guarda el paso `empleado`.
2. `PATCH /rh/solicitudes/:id/visto-bueno` con `aprobar`: obligatoria; guarda `encargado`. Si quien autoriza tiene edición en
   `aprobaciones` (queda aprobada de una vez), guarda también `rh` con la misma imagen.
3. `PATCH /rh/solicitudes/:id/resolver` con `aprobar`: obligatoria; guarda `rh`. Si esperaba a quien llama como encargado, guarda los dos.
4. Rechazar y cancelar no piden firma. Los 404, 403 y 409 actuales se responden antes que el 400 de la firma.
5. La firma y el cambio de estado van en **una sola transacción**: si el UPDATE condicional no cambia nada (409) o falla el INSERT, no
   queda ninguno de los dos.
6. La identidad y el paso salen de la sesión y del estado, nunca del cuerpo.
7. Ninguna respuesta de esta rebanada devuelve la imagen, y la firma nunca va a bitácora ni avisos.

## Pantallas

- Componente de recuadro de firma en `modulos/rh/components/`, sobre `crearLienzoFirma` (reutilizar, no modificar): etiqueta visible,
  «Limpiar», `touch-action: none`, error de campo, 44 px en los controles. Exporta un PNG de tamaño fijo y pequeño (como máximo 600 px de
  ancho) sin importar la densidad de la pantalla, por debajo del tope.
- `SolicitudPermisoDialog.vue`: «Tu firma», obligatoria, al final. Entra en `hayDatosSinGuardar` y en `enfocarPrimerError`.
- «Autorizar» (`PorAutorizar.vue`) y «Aprobar» (`AprobacionesPage.vue`) de un **permiso** abren un diálogo de firma con el mismo resumen
  y la misma consecuencia que la confirmación actual: «Firmar y autorizar» / «Firmar y aprobar». En vacaciones sigue la confirmación actual.
- Si el servidor falla, el diálogo queda abierto y conserva la firma. Bandera de reentrada en todo envío.
- Reglas de `AGENTS.md` para diálogos, colores, textos en tú, movimiento y celular.

## Pruebas (rojo antes de implementar)

Firma faltante, inválida y demasiado grande; pasos guardados en cada camino (encargado, RH, encargado que también es RH por las dos rutas,
sin encargado); firmar el paso de otra persona; dos autorizaciones simultáneas (una sola firma); nada guardado tras un 409; vacaciones sin
firma; ninguna respuesta con la imagen; migración repetible. Las pruebas anteriores que crean o aprueban permisos solo cambian para
mandar la firma.

## Reporte (2026-12-23)

**Hecho.** Tabla `rh_firmas` en `migrarRh()`. La firma se guarda en la misma transacción que la solicitud, el visto bueno o la
aprobación (`RhModel`). Recuadro `FirmaRecuadro.vue` (PNG de 480 × 160), diálogo `FirmarSolicitudDialog.vue` y `logica/firma.js`.
Pruebas nuevas en `Backend/test/rhFirmas.test.js` y `test/rhFirmas160.test.js`; las anteriores solo mandan la firma.

**Decisiones.** `POST` revisa el traslape antes que la firma faltante. `resolver` responde 409 a una solicitud ya resuelta antes
de mirar la firma. Si falla el guardado de la firma, no cambia el estado y se responde 503 (manejador global de errores de BD).

**Rojo.** Backend: 11 de 13 (sin tabla y sin validar la firma); las 2 verdes guardan el comportamiento actual (traslape y que
ninguna respuesta traiga la imagen). Frontend: 7 de 7 por aserto.

**Puertas.** Backend: cada archivo por separado, 2601 pruebas, 0 fallas; `verificarPruebas.js` OK. Frontend: `node --test` 3823/3823,
`lint:check`, `build` y `prettier --check` en lo tocado, en verde.

**Sin probar.** Navegador (escritorio y celular): dibujar la firma, desplazar el diálogo, giro de pantalla y la imagen guardada.

## Cierre de la revisión (orquestador, 2026-12-23)

`reviewer`: APROBADO, sin fallos que bloqueen. Se corrigieron tres observaciones de `FirmaRecuadro.vue`: si al estrecharse la pantalla la
firma queda cortada, se borra y lo dice; el error ocupa el renglón de la ayuda para no mover el recuadro bajo el dedo; y el lienzo lleva
`role="img"`. Queda anotado, sin corregir: si con el diálogo de firma abierto RH le quita al encargado su única solicitud, la pestaña se
cierra y el mensaje de error se pierde (no se guarda nada incorrecto).
