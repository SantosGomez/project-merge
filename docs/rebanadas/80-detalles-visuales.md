# Rebanada 80 — Detalles visuales (deuda técnica)

Riesgo: bajo (estilos e interfaz). Revisión: `reviewer-ligero`.

Hallazgos medidos por el orquestador en navegador (2026-12-07) y decisiones del usuario:

## 1. Ajustes → Usuarios: nombre y correo partidos a ~800 px

- Hoy, a 820 px, las columnas Nombre y Correo quedan tan angostas que el texto se parte a media palabra
  («contador_s / eed», «admin_see / d@prueba. / local»). No hay desborde (`scrollWidth - clientWidth` = 0).
- **Decisión:** entre 600 y 1024 px se oculta la columna Correo y el correo se muestra en gris (`text-dg-texto-tenue`)
  debajo del nombre, en la misma celda. En ≥1024 px la tabla queda como hoy; bajo 600 px siguen las tarjetas.
- Verificar a 1440, 1024, 900, 820, 768, 640, 375 y 320: sin palabras partidas en Nombre, sin desborde, y la
  búsqueda por correo sigue funcionando.

## 2. Diálogo «Permisos»: «Guardar» suelto a 375 px

- Hoy, a 375 px, el pie pone «Restablecer según el rol» y «Cancelar» en una fila y «Guardar» solo en la siguiente,
  pegado a la izquierda (`PermisosUsuarioDialog.vue`).
- **Decisión:** en celular (bajo 600 px), dos filas: arriba «Restablecer según el rol»; abajo «Cancelar» y «Guardar»
  juntos a la derecha. En escritorio no cambia. Botones con `.control-touch` (44 px).

## 3. Odómetro (`components/ContadorRodante.vue`): copiar copia dígitos ocultos

- **Decisión:** los dígitos que ruedan no se pueden seleccionar (`user-select: none` en la parte visible) y, al copiar
  una selección que incluya la cifra, el portapapeles recibe la cifra real (`texto`). Se ve igual; el `sr-only` sigue
  para lectores de pantalla.

## 4. `modulos/documentos/components/SeccionAnimada.vue`: animación de 1 s

- **Decisión:** 0.5 s (`:duration="0.5"`) y menos desenfoque (6 px). Mismo efecto (barrido desde la izquierda, orden
  aleatorio); con «reducir movimiento» sigue sin animar. Actualizar el comentario y `SeccionAnimada.test.js`.

## Criterios de aceptación

1. Cada punto con su prueba (de texto o comportamiento, que falle sin el cambio).
2. Puertas del frontend: `lint:check`, `prettier --check --end-of-line auto` sobre lo tocado, `build`, `node --test`.
3. Navegador con capturas antes/después de los puntos 1 y 2 en los anchos indicados.

## Reporte

- Pruebas: `Seguimiento-proyectos/test/detallesVisuales80.test.js` (7, de texto sobre las fuentes) y `SeccionAnimada.test.js` actualizado (0.5 s, desenfoque 6).
- Cambios: `CountersDirectoryPage.vue` (columna Correo `gt-sm`, celda `#body-cell-nombre` con el correo en `text-dg-texto-tenue gt-xs lt-md`, nombre sin partir desde 768 px), `PermisosUsuarioDialog.vue` (pie en dos filas bajo 600 px), `ContadorRodante.vue` (`user-select: none` y `@copy` con la cifra real), `SeccionAnimada.vue` (0.5 s, 6 px).
- Navegador (`zz_test_` borrada): `scrollWidth - clientWidth` de `.q-table__middle` = 0 a 1440, 1024, 900, 820 y 768; sin nombres partidos de 768 a 1440; tarjetas a 375. A 640 y 600 px la tabla desborda 23 y 63 px por el ancho de las píldoras del Rol y las columnas Último acceso y Acciones (ya ocurría antes: tenía además la columna Correo); queda pendiente decidir cómo resolverlo. Diálogo Permisos: Restablecer arriba y Cancelar/Guardar juntos a la derecha a 375 y 320 px; a 768 px sin cambios.
- Píldoras en dos líneas (decisión del usuario): entre 600 y 768 px las píldoras del Rol de la tabla (`.directory-modulos__bajo-rol`) parten su texto (`height: auto` y `white-space: normal` en `.q-chip__content .ellipsis`) en `CountersDirectoryPage.vue`. `ModulosDeCuenta` solo se usa en esa página. Medido: `scrollWidth - clientWidth` = 0 a 600, 640, 700, 768 y 820 px (antes 63 y 23 a 600 y 640); a 768, 820, 1024 y 1440 px sin cambios (píldoras de 21 px en una línea, 0 nombres partidos de 768 a 1440). Bajo 768 px un nombre largo puede partirse a media palabra.

### Corrección tras la revisión (orquestador, 2026-12-07)

- Odómetro: `alCopiar` ya no toca el portapapeles si la selección está colapsada (solo el cursor); prueba nueva, en rojo antes del cambio.
- `CountersDirectoryPage.vue`: la columna Correo en varias líneas (pasaba de 100 caracteres); la prueba lee el objeto en cualquier formato.
- **Decisión del usuario:** se acepta que entre 600 y 767 px un nombre largo pueda partirse a media palabra (dar más ancho al nombre vuelve a desbordar la tabla).
- Frontend: 2818/2818. Prettier del proyecto queda para después (decisión del usuario).
