# Rebanada 209: «Portales» en renglones plegables

**Pedido (31-dic-2026):** acortar la pestaña «Portales» de los datos del cliente. Se propuso un boceto y el usuario eligió renglones plegables en lugar de un diálogo encima de otro (dos botones de guardar y más pasos).

## Qué cambia (solo interfaz)

- Cada portal es un renglón con su detalle y su estado; se abre uno a la vez (al entrar, el primero).
- El estado sigue lo elegido aunque no se haya guardado, y el renglón marca «Cambios sin guardar». Cerrar un renglón no pierde lo escrito.
- «Se descarga» solo sale si hay e.firma vigente: si falta o venció, el renglón lo dice. Sin permiso para saberlo, no afirma que falta.
- Si un dato está mal o el servidor lo rechaza, se abre el renglón que falló.
- Pregunta y «Sí / No» en la misma línea; certificado, clave y contraseña en una fila. En celular, el estado va debajo del nombre y los campos uno bajo otro.

Los datos, los permisos y el orden de guardado no cambian. Vale para los dos diálogos (Ajustes y «Mi cartera»).

## Dónde

- `composables/portalesCliente.js`: `resumenDe`, `sinGuardar`, `portalConFallo` y `estado.fallo`.
- `components/ClientePortales.vue`: `q-list` con `q-expansion-item`.
- `test/portalesRenglones209.test.js`.

## Comprobación

- Pruebas del frontend, eslint, prettier y build en verde.
- En navegador (local, cliente de prueba): abrir y cerrar con clic y teclado, error dentro de un renglón cerrado, guardar y reabrir, 1280 px y 320 px sin desborde.
- La llave del motor se simuló en la página para habilitar los campos; no se envió ninguna e.firma.
- Visto en Ajustes; «Mi cartera» usa el mismo componente y no se abrió.
