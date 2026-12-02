---
name: ui
description: Diseña o mejora un componente visual de Seguimiento de Proyectos (Vue 3 + Quasar v2), tomando ideas de Uiverse.io solo cuando aportan algo, y lo adapta a la identidad, la paleta y las reglas de movimiento del proyecto. Úsala cuando pidan un componente nuevo, "algo de Uiverse" o mejorar cómo se ve una parte de una vista.
---

# UI: componentes para Seguimiento de Proyectos

Antes de proponer nada, lee las secciones «Convenciones» y «Módulo de documentos» de `AGENTS.md`. Si algo de aquí choca con ellas, gana `AGENTS.md`.

## 1. Entender qué hace falta

- Qué vista es, quién la usa (rol y módulo) y qué problema hay: se entiende mal, no se ve bien en celular, falta que el usuario vea una respuesta a lo que hizo, etc.
- Si basta con un componente de Quasar o con ajustar el que ya está, la propuesta es esa. «Se vería más moderno» no basta para justificar un componente nuevo.

## 2. Usar Uiverse.io como referencia, no como algo que se copia

- Un componente de Uiverse (incluso si te pasan el enlace) solo da la idea: la forma, la distribución o una microinteracción. El HTML/CSS no se pega tal cual.
- Se descarta lo que choca con el proyecto:
  - **Color:** el color indica estado (semáforo, «Vencido», «Finalizado», «Vence pronto»). No se usan degradados de adorno, brillos, neón ni colores fuera de la paleta.
  - **Movimiento:** solo cuando responde a algo que hizo el usuario o explica un cambio. Nada en bucle, ni loaders decorativos, ni efectos al pasar el mouse que muevan el diseño.
  - Nada que dependa del hover para funcionar (en celular no existe).

## 3. Adaptarlo a Quasar y Vue 3

- Componentes de Quasar (`q-btn`, `q-card`, `q-input`, `q-chip`, `q-list`/`q-item`…). HTML nativo solo cuando Quasar no tiene equivalente, y se dice el motivo.
- `<script setup>`, nombres en español y comentarios solo donde aporten.
- **Colores:** de `$dg-colores` (`color="dg-*"`, `text-dg-*`/`bg-dg-*`, `var(--dg-*)`). Nunca un hexadecimal suelto. Si hace falta un color nuevo, se propone agregarlo a la paleta y, si es texto sobre fondo, a `test/paletaColores.test.js`.
- **Movimiento:** curva `$curva-salida`; diálogos con `dialogo-entra`/`dialogo-sale` (220 ms); selectores y calendarios con `jump-down` (180 ms, sin `cover`); botones con `.boton-presionable`. Todo lo nuevo respeta `prefers-reduced-motion` (como el bloque de `app.scss`).
- **Estilos:** `<style scoped>`, salvo lo que Quasar monta en `body` (menús de `q-select`, tooltips). En documentos, las clases globales van en `modulos/documentos/css/documentos.scss`.

## 4. Que todos lo puedan usar

- Textos en español, en tú y sin ambigüedad. Botones de solo icono con `q-tooltip` y `aria-label` del mismo texto (aplican las excepciones de `AGENTS.md`).
- Áreas táctiles de 44 px (`.control-touch`), foco visible, y el color nunca como único indicador.
- Funciona en celular: 375 y 320 px sin scroll horizontal.

## 5. Proponer antes de escribir

1. Explica en pocas líneas qué cambia, qué se tomó de la referencia y qué se descartó, y por qué.
2. Di qué archivos tocarías y si hay archivos nuevos.
3. **Espera la aprobación** antes de editar (regla de `AGENTS.md`).

## 6. Al implementar

- Sigue el flujo de rebanadas y TDD del proyecto si cambia comportamiento.
- Corre las puertas de `AGENTS.md`: `npm run lint:check`, `npx prettier --check`, `npm run build`, `node --test`.
- Comprueba en el navegador (`merge-backend` + `merge-frontend`) en escritorio y en móvil, con modo claro y movimiento reducido si aplica, y cierra los servidores al terminar.
