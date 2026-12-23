# Rebanada 161 — Permisos: «Ver pase» con las firmas, guardado en el sistema

Riesgo: medio-alto (privacidad y cambio de una llave). Revisión: `reviewer`. Requiere la 160.
Aprobada por el usuario el 2026-12-23, con las columnas y el cambio de la llave.

## Base de datos (`migrarRh()`, repetible, sin borrar datos)

- `rh_solicitudes.pase_nombre` (mismo largo que `usuarios.nombre`) y `pase_area` VARCHAR(80), NULL: copia del nombre y el área de la
  persona en el momento en que el permiso queda aprobado (por cualquiera de los caminos), en la misma transacción.
- La llave `rh_solicitudes.usuario_id` → `usuarios` pasa de CASCADE a RESTRICT: no se puede borrar una cuenta con solicitudes. Dos ALTER
  (trampa de MariaDB) y solo si todavía es CASCADE. Ajustar la limpieza de datos de prueba: solicitudes antes que cuentas.

## Contrato

`GET /rh/solicitudes/:id/pase` → `{ pase }` con los datos de la solicitud, `nombre` y `area` (los guardados; si son de antes, los actuales) y
`firmas: [{ paso, nombre, firmado_en, imagen }]` (`imagen` como data URL PNG).
- La ven quien la pidió, su encargado guardado y quien tenga lectura en `aprobaciones`. A los demás, 404 igual que una inexistente.
- Solo permisos aprobados: vacaciones u otro estado, 409.
- `Cache-Control: no-store`. Las listas siguen sin imágenes. La ruta va en `autorizacionMatriz.test.js`.

## Pantallas

- «Ver pase» sustituye a «Descargar pase» en la ficha del permiso aprobado y abre un diálogo con el formato en pantalla, legible y sin
  desborde de 1440 a 320 px, con estados de carga y de error con «Reintentar».
- «Descargar» dentro del diálogo: mismo PDF carta de la 156, ahora con las firmas sobre las líneas. Sin `object-fit` (html2canvas no lo
  soporta): conservar la proporción de la firma con sus medidas.
- Un paso sin firma deja la línea en blanco. Bajo cada firma: quién y cuándo.

## Pruebas (rojo antes de implementar)

Quién la ve y quién no; estados; cambio de área y de nombre después de aprobar no altera el pase; borrar una cuenta con solicitudes falla;
migración repetible desde CASCADE; pase sin encargado; el encargado que también es RH sale en los dos espacios.

## Reporte (2026-12-23)

**Hecho.** `migrarRh()` agrega `pase_nombre` y `pase_area` y cambia la llave de la persona a RESTRICT (dos `ALTER`, solo si hace
falta). La copia se guarda en `RhModel.resolverPendiente`, en la misma transacción que la aprobación. Ruta
`GET /rh/solicitudes/:id/pase`. En la ficha, «Ver pase» abre el diálogo con el formato; «Descargar» genera el PDF desde esa misma
hoja, con las firmas. La limpieza de `soporte-pruebas/bd.js` borra las solicitudes antes que las cuentas.

**Decisiones.** La hoja es una sola para pantalla y PDF (rejillas que se acomodan solas, sin consultas de medios). Con firma, bajo la
línea sale «Solicitada/Autorizada por {nombre guardado en la firma} el {fecha}»; sin firma, el texto de antes. La respuesta no lleva
`nombre_solicitante`, solo `nombre`. `nombre_encargado` y `nombre_resuelto_por` siguen siendo los actuales y solo se ven en líneas sin firma.

**A saber.** `importarDocumentos.js --deshacer` (sin cambios) fallará y revertirá todo si una cuenta importada ya tiene solicitudes de
RH. La CSP de nginx ya permite `img-src data:`.

**Rojo.** Backend `rhPase.test.js`: 9 de 9. Frontend `rhPase161.test.js`: 5 de 5.

**Puertas.** Backend: `rhPase`, `rhFirmas`, `rhSolicitudes`, `rhEncargado`, `rhVacaciones`, `rhCalendario`, `juntasAusencias`,
`rhIncapacidades`, `autorizacionMatriz`, `juntas`, `seed` y `unificacion` por archivo; `verificarPruebas.js` OK (2193 pruebas, 0 fallas).
Frontend: `node --test` 3829/3829, `lint:check`, `build` y `prettier --check` en lo tocado.

**Sin probar.** Navegador (escritorio y 320–1440 px): el diálogo, «Reintentar» y el PDF con las firmas.

## Cierre (orquestador, 160 y 161, 2026-12-23)

`reviewer`: APROBADO. Se corrigió su única observación: un trazo que se sale del recuadro ya no cuenta para saber si la firma se cortó.
Navegador con empleado y encargado (375 px) y RH (1440 px): firma faltante, girar la pantalla, falla de conexión con la firma conservada,
doble clic con un solo envío, descartar, aprobar, «Ver pase» sin desborde a 1440, 768, 375 y 320 px, «Reintentar» y PDF de una página con
las tres firmas en proporción, generado desde 1440 y 375 px. Sin probar: teléfono real y, en navegador, el encargado que también es RH.
