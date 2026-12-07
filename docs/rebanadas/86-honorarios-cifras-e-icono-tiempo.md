# 86 — Honorarios: cifras sin huecos e icono de «Capturar tiempo»

- **Riesgo:** bajo (solo estilos y un icono)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer-ligero`, Haiku)
- **Estado:** refinada

## Historia

Como persona que consulta honorarios, quiero leer los montos de corrido y distinguir el estado «Por cobrar» del botón «Capturar tiempo», para no confundirme al revisar cifras ni acciones.

Sale de la crítica de diseño de Honorarios (2026-12-07), puntos P2 1 y 3, pedidos por el usuario.

## Criterios de aceptación

1. **Montos sin huecos.** En Matter, `font-variant-numeric: tabular-nums` ensancha también la coma y el punto: los montos se ven «$45 , 000 . 00» (está anotado en `app.scss`, regla `.cifras-tabulares`: «solo para números»). En Honorarios se quita `tabular-nums` de toda regla que se aplique a un monto con formato (`$`, `,` y `.`):
   - `HonorariosPage.vue`: `.honorarios-page__resumen-cifra`, `.honorarios-page__mes-detalle`, `.honorarios-page__mes-porcobrar`.
   - `HonorariosMes.vue`: `.honorarios-mes__cifra` (tabla y tarjetas).
   - `HonorarioFormDialog.vue`: las dos reglas (~líneas 905 y 915).
   - `HonorarioCobroDialog.vue`: `.honorario-cobro__monto`.
   - **Se conserva** en `.honorarios-page__anio-texto` (el año, solo dígitos).
   - Las cifras de la tabla siguen alineadas a la derecha como hoy.
2. **Icono distinto para «Capturar tiempo».** En `HonorariosMes.vue`, la acción del contador que solo captura su tiempo usa el icono `timer` en lugar de `schedule` (tarjetas ~línea 70 y tabla ~línea 200). `schedule` queda solo para el estado «Por cobrar» (chips de `HonorariosMes.vue` y etiqueta del encabezado de la 84). «Editar» sigue con `edit`.
3. Prueba que lo fije: que ningún archivo de Honorarios aplique `tabular-nums` a montos (salvo el año) y que la acción de capturar tiempo use `timer`. Sin aflojar pruebas existentes; si una exige `tabular-nums` en Honorarios (p. ej. la del año en `honorariosAnio.test.js`), debe seguir pasando porque el año lo conserva.
4. Nada más cambia: textos, colores, backend, lógica ni otras vistas.

## Archivos autorizados

- `Seguimiento-proyectos/src/pages/HonorariosPage.vue`
- `Seguimiento-proyectos/src/components/HonorariosMes.vue`
- `Seguimiento-proyectos/src/components/HonorarioFormDialog.vue`
- `Seguimiento-proyectos/src/components/HonorarioCobroDialog.vue`
- `Seguimiento-proyectos/test/honorariosAnio.test.js`, `honorariosVista.test.js`, `honorariosAcciones.test.js`, `honorariosFormulario.test.js`
- este archivo (solo la sección «Reporte del implementer»)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- No entra: la regla global de `app.scss` ni los demás módulos que usan `tabular-nums` con montos (documentos, dashboards). Si ves alguno con el mismo problema, anótalo en «Decisiones no cubiertas», sin tocarlo.
- Las pruebas de texto deben normalizar `\r\n` (árbol CRLF).
- Puertas en `Seguimiento-proyectos/`: `npm run lint:check`, `npx prettier --check --end-of-line auto <archivos tocados>`, `npm run build`, `node --test`. Sin backend ni base de datos; el navegador lo revisa el orquestador.
- No usar `git stash`; editar `.vue` con Edit; no dejar procesos en segundo plano; no tocar `MEMORY.md`; no hacer commit.

---

## Reporte del implementer

1. Rebanada completada: 86 (criterios 1 a 4).
2. Archivos modificados: `HonorariosPage.vue`, `HonorariosMes.vue`, `HonorarioFormDialog.vue`, `HonorarioCobroDialog.vue` (se quitó `tabular-nums` de los montos; el año lo conserva; icono `timer` en «Capturar tiempo», tarjetas y tabla) y `test/honorariosAnio.test.js` (describe nuevo «rebanada 86»).
3. Prueba en rojo y por qué falló: las dos del describe nuevo. La de montos, porque `.honorarios-page__resumen-cifra` (y otras) aún traían `tabular-nums`; la del icono, porque no había `'edit' : 'timer'` (0 de 2).
4. Puertas: `lint:check` verde; `prettier --check --end-of-line auto` verde (HonorariosMes necesitó `--write` por la línea en blanco que dejó la regla borrada); `node --test` 2847/2847 verde; `npm run build` verde. Navegador: lo revisa el orquestador.
5. Decisiones no cubiertas: la regla `.honorario-form__reparto` (montos de reparto) también perdió `tabular-nums`, junto con `.honorario-form__cifra` (que quedó vacía y se eliminó). Los demás módulos con `tabular-nums` en montos no se tocaron ni se revisaron.
6. Para la memoria: en Honorarios `tabular-nums` solo en el año; los montos con `$ , .` no lo llevan (la prueba de la 86 lo fija).

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA (reviewer-ligero, Haiku). Puertas en verde (lint, prettier, build con código 0, 2847 pruebas). Comprobó que las pruebas nuevas fallan con los archivos de HEAD y que quitar `.honorario-form__cifra` no deja estilo perdido. Opcional: la prueba no vigila la clase global `.cifras-tabulares` (hoy no se usa en Honorarios).

## Cierre del orquestador (2026-12-07)

- Navegador a 1440 (admin_seed, fila temporal `zz_test_` ya borrada, 0 restantes): el resumen («$225,000.00», «$45,000.00»), la etiqueta «Por cobrar $45,000.00» y la tabla se leen sin huecos, y las cifras siguen alineadas a la derecha. `font-variant-numeric` es `normal` en montos y `tabular-nums` en el año.
- El icono `timer` solo lo ve el contador en su fila; se verificó en el código (no hay cuenta de contador con fila en la prueba).
- Pendiente fuera de la rebanada: otros módulos que usan `tabular-nums` con montos (documentos, dashboards) podrían tener los mismos huecos.
