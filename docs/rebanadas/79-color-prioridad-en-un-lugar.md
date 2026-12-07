# Rebanada 79 — Color por prioridad en un solo lugar (documentos)

**RETIRADA (2026-12-07, decisión del usuario):** el duplicado ya se había resuelto antes (`DireccionamientoPage` y
`DashboardPage` usan `composables/prioridadVista.js`). Solo queda `getPrioridadFondo` en `IndexPage.vue` para el punto
de color del selector, con colores propios a propósito; no se unifica. Sin cambios de código.

Riesgo: bajo (refactor sin cambio visible). Revisión: `reviewer-ligero`.

## Problema

El cálculo del color/fondo por prioridad está copiado en `src/modulos/documentos/pages/IndexPage.vue`
(`getPrioridadFondo`) y en `DireccionamientoPage.vue`.

## Decisión del usuario (2026-12-07)

Dejarlo en un solo lugar, sin cambio visible.

## Diseño

- Una función en `src/modulos/documentos/logica/` (archivo existente si encaja; si hace falta uno nuevo, nombre
  descriptivo) que usen las dos páginas. Colores de la paleta (`dg-prioridad-*`), nunca hexadecimales sueltos.
- Prueba unitaria de la función (alta, media, baja y valor desconocido) y prueba de que las dos páginas la importan y
  ya no tienen copia propia.
- Ninguna otra lógica de documentos se reescribe.

## Criterios de aceptación

1. Mismos colores que antes en las dos pantallas (comparar antes/después en navegador).
2. Puertas del frontend.

## Reporte

No implementada: la premisa no coincide con el código. `DireccionamientoPage.vue` ya no tiene copia propia del
cálculo (usa `estiloDePrioridadDocumento` de `composables/prioridadVista.js`, y su prueba
`DireccionamientoPage.rebanada5.test.js` exige que no exista `getPrioridadFondo`). El único `getPrioridadFondo` es el
de `IndexPage.vue` (clases Quasar `bg-negative/bg-warning/bg-info` + `fondo-prioridad-baja` para el punto del
selector), distinto de la píldora `chip-doc--*`. Falta decidir si se unifica con `prioridadVista.js` (cambiaría el
aspecto del punto) o se retira la rebanada.
