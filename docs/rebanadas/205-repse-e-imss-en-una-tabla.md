# Rebanada 205 — REPSE y opinión del IMSS en una tabla

Pedida el 2026-12-30: adaptar la vista «REPSE» al boceto de «IMSS e Infonavit», solo con lo que ya se obtiene. Las demás columnas se agregan cuando exista su descarga. Estado: hecha en local, sin publicar.

## Qué cambia

- La vista se llama «Seguridad social», con el subtítulo «REPSE y opinión del IMSS», para no renombrarla con cada columna nueva; primero se llamó «REPSE e IMSS» (misma ruta `/sat/repse` y misma sección de permisos `repse`).
- Una columna por documento: **REPSE** (estado y periodo de renovación) y **Opinión IMSS** (resultado, fecha, falla del último intento y «Ver PDF», que abre el visor en ese cliente). Siguen «e.firma vence», «Consultar en el padrón» y «Ver detalle».
- Salen los clientes con REPSE en «Sí», con la descarga del IMSS en «Sí» o con alguna opinión guardada. Antes solo los del REPSE.
- Las tarjetas miran todos los documentos: «Al día», «Por vencer», «Requieren atención» y «Falta información». Un cliente puede estar en varias.
- «Renovación» va dentro de la columna REPSE, y «Última consulta» solo en el detalle, para dejar lugar a las columnas que vienen.

## Cómo

- `GET /sat/repse` agrega `imss: { requiere, opinion, falla }` a cada cliente. La opinión usa la misma regla de cartera que su PDF.
- `logica/tablaCumplimiento.js`: lista `DOCUMENTOS`. Para una columna nueva: su entrada ahí, su celda (`CeldaRepse.vue` y `CeldaImss.vue` son el ejemplo) y su columna en `RepsePage.vue`.

## Decisiones

- «Sin opinión» solo informa: no cuenta como atención, pero el cliente tampoco sale en «Al día», aunque su REPSE esté vigente.
- Una falla posterior a la última opinión cuenta como «Falta información», aunque la opinión sea positiva.
- Un registro REPSE guardado de quien ya no lo requiere no se muestra ni cuenta.
- La opinión no se marca como vieja por su fecha mientras la descarga diaria siga apagada: se muestra la fecha.

## Fuera

EMA, EBA, Infonavit, «Subir PDF» y el selector de mes del boceto.

## Comprobado

- Pruebas en rojo y luego verdes; frontend completo, lint y build; backend: `repse`, `sat`, `imssOpiniones`, `portalesCliente`, `permisosCatalogo` y `autorizacionMatriz`. El resto del backend no se corrió.
- Navegador con administrador, contador y auxiliar en 1440, y con administrador en 1280, 1024, 768, 375 y 320: sin desborde. 0 filas `zz_test_`.
- Revisión independiente: aprobada. Se corrigió que «Sin opinión» con REPSE vigente contara como «Al día».

## Opcionales

- Un REPSE vigente sin fecha de vencimiento cuenta como «Al día»; podría ir en «Falta información».
- `clienteDelRfc` (`SatModel.js`) no quita espacios al RFC del catálogo: con uno, la opinión se guarda sin cliente y el contador no la ve. Hoy no hay casos en local.
