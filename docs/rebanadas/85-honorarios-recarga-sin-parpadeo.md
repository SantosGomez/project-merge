# 85 — Honorarios: recarga sin parpadeo

- **Riesgo:** medio (cambia el flujo de carga de la página y agrega estado de resaltado; solo frontend)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer`, Sonnet)
- **Estado:** refinada

## Historia

Como persona que registra y cobra honorarios, quiero que después de guardar, cobrar o borrar la lista se actualice sin desaparecer, para no perder mi lugar y ver qué fila cambió.

Sale de la crítica de diseño de Honorarios (2026-12-07), problema P1: hoy `cargar()` pone `cargando = true` y el `v-if` de `HonorariosPage.vue` cambia toda la lista por el esqueleto. Se desmontan los paneles, se pierde la posición de la página y el foco, y el cambio no se nota. El usuario pidió seguir con este punto después de la rebanada 84.

## Criterios de aceptación

1. **Esqueleto solo cuando no hay nada que mostrar del año.** Al entrar a la vista y al cambiar de año, se ve el esqueleto como hoy (el contenido anterior es de otro año y no debe quedar a la vista).
2. **Recarga en silencio tras guardar, cobrar o borrar.** `alGuardar` (cuando la fila queda en el mismo año), `alCobrar` y `confirmarBorrado` recargan sin quitar el contenido:
   - El resumen y los paneles siguen montados (los meses abiertos, la posición de la página y el foco se conservan).
   - Mientras llega la respuesta se ve una barra fina indeterminada (`q-linear-progress`, color de la paleta) arriba de la lista, con texto accesible «Actualizando honorarios…» (`role="status"` o `aria-label`), y la lista lleva `aria-busy="true"`.
   - Si la fila guardada quedó en otro año, sigue el camino de hoy (`irAAnio`, con esqueleto).
3. **Si la recarga en silencio falla, no se presenta como fallo del guardado** (regla de AGENTS.md): se conservan los datos que ya se veían, no aparece `ErrorState` en lugar de la lista y se avisa con `$q.notify` (tipo `warning`) en tres partes, por ejemplo: «No se pudo actualizar la lista de honorarios. Lo que guardaste sí quedó guardado. Recarga la página para ver los cambios.» Un fallo en la primera carga o al cambiar de año se sigue mostrando con `ErrorState` como hoy.
4. **Resaltar la fila cambiada.** Tras guardar (alta, edición o solo tiempo) y tras marcar cobrado, la fila de ese `id` se resalta un momento cuando llegan los datos nuevos:
   - En la tabla y en las tarjetas de `HonorariosMes.vue` (prop nueva, p. ej. `idResaltado`).
   - Fondo `dg-info-fondo` (o variable `--dg-info-fondo`) que se desvanece: queda ~1.5 s y vuelve al fondo normal con transición de `background-color` (curva `$curva-salida`; con `prefers-reduced-motion` puede quedarse el cambio de color, que no es movimiento).
   - No es el único indicador: el aviso «Cambios guardados.» / «Marcado como cobrado.» sigue saliendo.
   - El temporizador se limpia al desmontar la página y al resaltar otra fila.
   - El borrado no resalta nada (la fila ya no existe).
5. Las peticiones que llegan tarde siguen descartándose con `ultimaPeticion`, también en la recarga en silencio.
6. Responsivo y sin desborde a 1440, 1024, 768, 375 y 320 (la barra no empuja ni desborda). Sin hexadecimales sueltos.
7. Nada cambia en el backend, en los diálogos ni en lo de la rebanada 84 (etiqueta «Por cobrar», apertura de meses con pendientes, clic del resumen).

## Archivos autorizados

- `Seguimiento-proyectos/src/pages/HonorariosPage.vue`
- `Seguimiento-proyectos/src/components/HonorariosMes.vue`
- `Seguimiento-proyectos/src/utils/honorarios.js` (solo si conviene una función pura nueva)
- `Seguimiento-proyectos/test/honorariosAnio.test.js`, `honorariosAcciones.test.js`, `honorariosVista.test.js` (sin aflojar lo que ya comprueban)
- este archivo (solo la sección «Reporte del implementer»)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- TDD: primero las pruebas (rojo). Si la lógica de «qué se muestra» (esqueleto / barra / contenido / error) cabe en una función pura, mejor: se prueba sin montar la página.
- Para resaltar filas en `q-table`, comprobar con Context7 la API de Quasar v2 (prop de clase por fila o slot `body`); no inventar props.
- Hay muchas pruebas de texto que fijan `v-if` literales de la página: si una se rompe, ajustarla para comprobar el comportamiento nuevo, sin aflojarla.
- Puertas en `Seguimiento-proyectos/`: `npm run lint:check`, `npx prettier --check --end-of-line auto <archivos tocados>`, `npm run build`, `node --test`. No se toca backend ni base de datos; el navegador lo revisa el orquestador.
- No usar `git stash`. Varios `.vue` usan CRLF: editar con Edit. No dejar procesos en segundo plano; no tocar `MEMORY.md`; no hacer commit.
- No entra: recarga en `visibilitychange`, desplazar la página hasta la fila, devolver el foco tras borrar, formato de montos ni `tabular-nums`.

---

## Reporte del implementer

1. Rebanada completada: 85, recarga en silencio y resaltado de la fila en Honorarios (solo frontend).
2. Archivos modificados: Seguimiento-proyectos/src/pages/HonorariosPage.vue, src/components/HonorariosMes.vue, test/honorariosAnio.test.js (describe nuevo «recarga sin parpadeo»).
3. Prueba en rojo y por qué falló: las 5 pruebas nuevas fallaron por aserto (no existían recargando, enSilencio, resaltarFila, idResaltado ni table-row-class-fn).
4. Puertas: lint:check verde; prettier --check verde; npm run build verde; node --test 2845 pasan, 0 fallan. Navegador: lo revisa el orquestador. Backend no se tocó.
5. Decisiones no cubiertas: cargar({ enSilencio }) en vez de una función pura (la lógica es de estado, se prueba por texto); la barra vive en un hueco fijo de 4 px para no empujar el contenido; resaltado con entrada rápida (150 ms) y salida lenta (1200 ms) y duración de 1.5 s; en tabla con table-row-class-fn y estilos sobre td. Se envolvió la lista en un div con aria-busy (reindentó el bloque por prettier).
6. Para la memoria: Honorarios recarga en silencio tras guardar/cobrar/borrar (barra q-linear-progress, aviso warning si falla); la fila guardada o cobrada se resalta 1.5 s con --dg-info-fondo. Pendiente: verificar en navegador.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA (reviewer, Sonnet). Puertas en verde (lint, prettier, build con código 0, 2845 pruebas). Comprobó contra el código cada criterio, `ultimaPeticion` en ambos caminos, `table-row-class-fn` en `QTable.json` de Quasar v2, que existan `--dg-info-fondo` y `--dg-curva-salida`, y que la 84 siga intacta. Opcional: verificar en navegador que ninguna regla de `q-table` gane sobre el fondo resaltado.

## Cierre del orquestador (2026-12-07)

- Texto del aviso de fallo: «Lo que guardaste» sonaba mal tras borrar; ahora dice «No se pudo actualizar la lista de honorarios. Tu cambio sí quedó guardado. Recarga la página para ver los cambios.» (prueba ajustada).
- Navegador (admin_seed, filas temporales `zz_test_`, ya borradas: 0 restantes):
  - 1024 (tarjetas): al marcar cobrado no apareció el esqueleto, la lista siguió montada (marca en el DOM intacta), el scroll se conservó (400 px) y la fila se resaltó 1.5 s.
  - 1440 (tabla), con la lectura retrasada 1.5 s: barra visible, `aria-busy="true"`, sin esqueleto. El fondo resaltado de la celda es `--dg-info-fondo` (nada de `q-table` lo pisa).
  - Lectura fallida a propósito tras borrar: «Fila borrada.» más el aviso `warning` de tres partes, sin `ErrorState` y con las filas a la vista.
  - 320: sin desborde.
- Build, lint, prettier y 2845 pruebas en verde tras el ajuste.
