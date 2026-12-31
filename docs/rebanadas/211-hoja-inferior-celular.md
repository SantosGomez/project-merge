# Rebanada 211: diálogos como hoja inferior en celular

**Pedido (31-dic-2026):** que en celular los diálogos suban desde abajo, como «Casos importantes de…» del resumen del despacho, en lugar de abrirse en el centro. El usuario eligió «hoja con excepciones».

## Qué cambia (solo interfaz, en menos de 600 px)

- Ventanas y formularios ocupan todo el ancho y suben desde el borde de abajo (220 ms; salen en 150 ms). Con «reducir movimiento» solo hay fundido.
- Título y botones quedan fijos mientras se desplaza el contenido. Con el teclado abierto, el título deja de estar fijo y la altura se ajusta a lo visible (`--q-dialog-viewport-height` de Quasar).
- Sin rayita de arrastre: Quasar no cierra la hoja al deslizarla.

**Quedan igual:** las confirmaciones (centradas), los 7 diálogos de pantalla completa, el chat de auditoría, las 2 hojas que ya existían, los calendarios y relojes, y todo a partir de 600 px.

## Dónde

- `src/css/app.scss`, bloque «hoja inferior en celular»: una sola regla global.
- Clase `dialogo-centrado` en el `q-dialog` de las 14 confirmaciones escritas en plantilla. Las de `$q.dialog` ya se excluyen solas.
- `test/hojaInferiorCelular211.test.js`: falla si una confirmación no lleva la clase o si la lleva otro diálogo.

Un diálogo nuevo sale como hoja sin hacer nada; una confirmación nueva en plantilla necesita `class="dialogo-centrado"`.

## Comprobación

- Pruebas del frontend, eslint, prettier y build en verde.
- En navegador con cuentas `zz_test_` (borradas): registrar caso, descartar cambios, ficha del caso, ligar clientes, nueva junta y su calendario, permisos, nuevo cliente, pedir permiso, kardex, detalle y cambio de estado de un documento. A 375 px o 320 px, sin desborde horizontal; a 1280 px sigue centrado.
- **Sin comprobar:** iPhone o Android real (el teclado se simuló con la clase y la altura de Quasar) y los demás diálogos uno por uno. Los de firmas no se abrieron.
