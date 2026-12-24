# Rebanada 168 — Clave de carpeta automática al dar de alta un cliente

Riesgo: medio (la clave decide en qué carpeta se guardan los documentos). Aprobada por el usuario el 2026-12-24.

## Decisiones del usuario

- El contador ya no escribe la clave al dar de alta un cliente desde su cartera: se asigna sola.
- En Ajustes también se asigna sola si se deja vacía; quien da de alta ahí aún puede escribir otra.

## Servidor (sin cambios en la base)

1. `utils/claveCliente.js`: `siguienteClave` da la primera clave libre de cuatro dígitos desde la 0151. Compara por número («154» ocupa
   la «0154»), no brinca por una clave alta (0160, 0200) y no usa huecos de las carpetas que ya existían (0024).
2. Tampoco usa una clave que ya tenga carpeta en `CARPETA_ADJUNTOS`: Recepción guarda en la carpeta que empieza con la clave y se
   mezclarían documentos de dos clientes. Si la carpeta falla o tarda más de 3 s, se sigue solo con las claves de la base.
3. `ClienteModel.crearConClaveAutomatica`: si dos altas simultáneas calculan la misma clave, el índice único rechaza a una y toma la siguiente.
4. `POST /clientes/propio` no toma en cuenta una clave enviada. `POST /ajustes/clientes` la respeta; vacía o ausente, la asigna.
   Al editar en Ajustes, la clave sigue sin poder quedar vacía si el cliente ya tenía.

## Pantallas

- Cartera (`ClienteCarteraDialog.vue`): «Se asigna sola al guardar» en lugar del campo; el aviso final dice qué clave le tocó.
- Ajustes (`ClienteCatalogoDialog.vue`): «Clave de carpeta (opcional)», con «Automática» como ejemplo; el aviso final también la dice.

## Fuera de esta rebanada

- Las claves «153» y «154» (sin ceros) y los clientes sin clave se quedan como están.

## Cierre (2026-12-24)

`reviewer`: APROBADO, sin fallos. Backend 2691 pruebas y frontend 3894, sin fallas; lint y build bien. Navegador a 1024 y 320 px: alta en la
cartera (contador, 0155) y en Ajustes (administrador, 0156) con las claves que tocaban en la base de pruebas.
Opcional sin hacer: probar el límite de 3 s de la carpeta compartida (solo se prueba una carpeta inexistente).
