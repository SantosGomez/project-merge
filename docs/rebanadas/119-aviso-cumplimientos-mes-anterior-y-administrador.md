# 119 — Aviso de Cumplimientos: mes anterior y administrador

- **Riesgo:** bajo (solo frontend; reutiliza `GET /cumplimientos` y sus `totales`; sin endpoints, datos ni permisos nuevos)
- **Implementa:** Claude
- **Estado:** implementada, sin revisión del `reviewer`, sin commit

## Historia

Como contador o administrador, quiero que el aviso de obligaciones fiscales vencidas cuente también lo que quedó sin cumplir el mes anterior, y que el administrador lo vea con las cifras de todo el despacho, para no perder de vista pendientes que ya no están en el mes en curso.

## Decisiones (del usuario)

- Contar **solo el mes anterior** (no 3 meses).
- Mostrarlo al **administrador**; el auxiliar queda fuera (no se eligió).
- La revisión del `reviewer` de las rebanadas 117 y 118 salió **aprobada** (sin bloqueantes; sugirió una prueba de que el aviso se oculta sin permiso, que cubre la condición `veCumplimientos` de texto).

## Decisiones de la implementación

- `avisoDeCumplimientos(totales, anterior, { despacho })` (`utils/semaforoCumplimiento.js`): del mes anterior solo cuentan las vencidas (en un mes pasado no hay «por vencer»). Devuelve además `enlaces` (`etiqueta`, `semaforo`, `desplazamiento` 0 o -1).
  - vencidas este mes y el anterior: «Tienes N obligaciones fiscales vencidas este mes y M del mes anterior.» con «Ver este mes» y «Ver mes anterior»;
  - solo del mes anterior: «Tienes M obligaciones fiscales vencidas del mes anterior.» con «Ver mes anterior»;
  - sin cambios si no hay vencidas del mes anterior (botón único «Ver cumplimientos»).
  - `despacho: true` dice «Hay…» en lugar de «Tienes…».
- `AvisoCumplimientos.vue` pide los dos meses en paralelo; cada lectura falla por separado (si falla una se avisa con la otra). Prop `despacho`.
- `CumplimientosPage.vue` acepta `?periodo=AAAA-MM` (solo si es un mes válido) además de `?semaforo=`.
- `AdminDashboardPage.vue` («Resumen del equipo»): `veCumplimientos` = administrador con nivel distinto de `sin_acceso` en `cumplimientos`. Para el administrador el tablero no tiene filtro de contador, así que las cifras son de todo el despacho.
- Backend sin cambios: los `totales` ya cuentan vencidas por fecha límite de cualquier mes.

## Archivos

Frontend: `src/utils/semaforoCumplimiento.js`, `src/components/AvisoCumplimientos.vue`, `src/pages/CumplimientosPage.vue`, `src/pages/AdminDashboardPage.vue`. Pruebas: `test/avisoCumplimientos119.test.js` (nueva) y `test/avisoCumplimientos118.test.js` (ajustada al nuevo componente).

## Reporte de puertas

- Rojo inicial: con la prueba escrita y sin código fallaron 7 pruebas (texto con mes anterior, componente, `?periodo=`, administrador).
- Frontend: `lint:check` verde, `build` verde, `node --test` 3283/3283 (antes 3272), `prettier` verde en los archivos tocados.
- Backend: no cambia, no se corrió.
- Navegador (frontend en 9000 y backend en 3000 ya en marcha, cuentas `zz_test_`): contador con una vencida este mes, una por vencer y una vencida del mes anterior: «Tienes 1 obligación fiscal vencida este mes y 1 del mes anterior. Además, 1 vence hoy o en los próximos 3 días.» con los dos botones; «Ver mes anterior» abre `/cumplimientos?semaforo=vencido&periodo=2026-11` con noviembre y «Vencidos 1». Administrador: «Resumen del equipo» muestra «Hay 3 obligaciones fiscales vencidas este mes y 1 del mes anterior…» (incluye datos de la base de pruebas). Solo vista angosta (833 px). No se probó el auxiliar ni el caso «solo mes anterior» en navegador (lo cubre la función pura). 0 filas `zz_test_` al terminar.
