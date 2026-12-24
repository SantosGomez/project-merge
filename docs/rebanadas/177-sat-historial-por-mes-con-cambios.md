# Rebanada 177 — Visor de PDFs: historial por mes con los cambios marcados

Riesgo: bajo a medio (interfaz y una consulta de lectura). Pedida por el usuario el 2026-12-24.

## Qué cambia

- El menú «Revisión / fecha» se sustituye por la lista `components/HistorialSat.vue`, agrupada por mes: día, hora, resultado de la opinión y qué cambió.
- Desde 1280 px va junto al PDF; en pantallas menores se abre con «Historial».
- Cambios que se marcan (`historialConCambios`): opinión 32-D, estatus, régimen y código postal, contra el último dato conocido. Un dato vacío
  (corrida fallida) no es un cambio, ni las mayúsculas o el orden de los regímenes.
- «Solo días con cambios» deja solo esos días.
- `historialDeCliente` manda, por día, el primer intento que obtuvo cada documento; el tope pasa de 60 corridas a 1000 registros (más de dos años).
- El visor usa todo el ancho y alto de la pantalla (antes 1400 px y 75 %), y el PDF se abre ajustado al ancho y sin miniaturas: en 1920 px, al 138 %.

Sin cambios en la base ni en permisos. Lo que cambió dentro del PDF y no está en esos cuatro datos (domicilio, actividades) no se marca.

## Verificación

Pruebas en rojo antes del cambio, en servidor y pantalla. Servidor completo 2317 (sat 32), frontend 3921, lint, prettier y build bien.
Navegador (administrador): datos locales y meses y cambios simulados; elegir fecha, filtro, cambio de documento, descarga; sin desborde de 320 a 1440 px.
