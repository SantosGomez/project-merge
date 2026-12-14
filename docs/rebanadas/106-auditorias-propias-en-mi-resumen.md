# 106 — «Mi resumen» y «Mi Calendario» solo con las auditorías propias

- **Riesgo:** medio (contrato de un endpoint de lectura y alcance de datos)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer`, Opus: no se usa Fable)
- **Estado:** refinada

## Historia

Como contador con «Resumen del despacho» (Brenda), quiero que «Mi resumen» y «Mi Calendario» sigan mostrando solo mis
auditorías, y que «Resumen del equipo» y «Auditorías» muestren las de todo el despacho, para que cada vista sirva a su
propósito.

## Diagnóstico (2026-12-14)

- `GET /auditorias` decide el alcance por la persona (`veTodasLasAuditorias`: administrador o contador con
  `resumen_despacho`), no por la vista. Hasta la rebanada 105 un contador siempre recibía solo las suyas, y
  `TableroAuditorias propias` (Mi resumen) dependía de eso (la prop solo cambia textos y alertas).
- Con `resumen_despacho`, «Mi resumen» (`ContadorDashboardPage.vue` → `TableroAuditorias propias`) y los vencimientos de
  auditorías de «Mi Calendario» (`JuntasPage.vue`, ≈ línea 622, `listarAuditorias()` si `rol === 'contador'`) reciben
  todas las del despacho.

## Criterios de aceptación

1. `GET /auditorias?propias=true` devuelve solo las auditorías donde la cuenta está asignada, aunque sea
   administrador o tenga `resumen_despacho`. Sin el parámetro (o con otro valor), el comportamiento no cambia. Para
   quien ya recibe solo las suyas, el parámetro no cambia nada. El parámetro nunca amplía el alcance.
2. `listarAuditorias({ propias })` en `auditoriaService.js`: con `propias: true` manda `?propias=true`; sin opciones, la
   misma llamada de hoy.
3. «Mi resumen» (`TableroAuditorias` con la prop `propias`) pide solo las propias, en la carga inicial y en la recarga
   silenciosa. «Mi Calendario» (`JuntasPage.vue`) pide las propias para los vencimientos del contador.
4. «Resumen del equipo» (`AdminDashboardPage.vue`) y la página «Auditorías» (`AuditoriasPage.vue`) siguen pidiendo sin
   el parámetro: el administrador y el contador con despacho ven todas; el contador sin despacho, las suyas, como hoy.
5. Un contador con `resumen_despacho`: `GET /auditorias` trae todas, `GET /auditorias?propias=true` solo las suyas
   (prueba con auditorías propias y ajenas `zz_test_`); un contador sin la excepción recibe lo mismo con y sin el
   parámetro; el administrador con `?propias=true` recibe solo las suyas (si no tiene, lista vacía).
6. Pruebas de texto del frontend que fijaban `listarAuditorias()` sin opciones se ajustan lo mínimo, sin moverlas de
   archivo. Cada archivo de prueba nuevo del backend va en `MINIMOS`.
7. Puertas: backend `node --test --test-concurrency=1` por archivo + `node soporte-pruebas/verificarPruebas.js`;
   frontend `npm run lint:check`, `npx prettier --check --end-of-line auto src test`, `npm run build`, `node --test`;
   comprobación en navegador si se puede sin crear cuentas fuera de las `zz_test_` (si no, indicarlo). 0 filas
   `zz_test_%` al terminar.

## Archivos autorizados

Backend:
- `Backend/src/controllers/AuditoriaController.js` (`listAuditorias`)
- `Backend/src/models/AuditoriaModel.js` solo si el filtro lo exige
- `Backend/test/**` nuevos (por ejemplo `auditoriasPropias.test.js`, en `MINIMOS` de `soporte-pruebas/verificarPruebas.js`)

Frontend (`Seguimiento-proyectos/`):
- `src/services/auditoriaService.js`
- `src/components/TableroAuditorias.vue`
- `src/pages/JuntasPage.vue`
- `test/**` nuevos y ajustes mínimos de pruebas de texto

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- **No entra:** `GET /auditorias/calendario` (lo usa «Resumen del equipo», que debe ver todo). Tampoco cambia lo que ve un
  contador sin despacho en «Resumen del equipo» (solo sus auditorías, decisión de la 65e): si el usuario quiere ver las
  de su equipo, es otra rebanada.
- **Trampa:** la ruta no usa `req.alcance`; el alcance de despacho sale de `veTodasLasAuditorias(req)` (rebanada 105).
  `propias=true` solo puede restringir.
- **Trampa:** `TableroAuditorias` carga en dos sitios (carga inicial y recarga silenciosa tras un aviso); los dos deben
  mandar el parámetro.
- La ruta ya está en `autorizacionMatriz.test.js`; no hay ruta nueva.

---

## Reporte del implementer

1. Rebanada completada: sí. `GET /auditorias?propias=true` filtra por `contadorId` (solo restringe); sin el parámetro o
   con otro valor, igual que antes. «Mi resumen» (`TableroAuditorias` con `propias`, carga inicial y recarga silenciosa)
   y «Mi Calendario» (`JuntasPage.vue`) lo mandan; «Resumen del equipo» y «Auditorías» no.
2. Archivos modificados: `AuditoriaController.js` (`listAuditorias`), `auditoriasPropias.test.js` (nuevo, 4, en
   `MINIMOS` de `verificarPruebas.js`), `auditoriaService.js`, `TableroAuditorias.vue`, `JuntasPage.vue`,
   `auditoriaService.test.js` y ajustes mínimos de regex en `tableroAuditorias.test.js`,
   `juntasAnioVencimientosPantalla.test.js` y `permisosSeguimientoVistas.test.js`.
3. Prueba en rojo y por qué falló: backend, con `?propias=true` el contador con despacho recibía las 3 auditorías
   `zz_test_` y el administrador las 3 en vez de lista vacía; frontend, el servicio mandaba `/auditorias` sin el
   parámetro y las pruebas de texto exigían la llamada con opciones.
4. Puertas: backend por archivo de auditorías verde, `verificarPruebas.js` OK (123 archivos, 1523 pruebas, 0 fallidas);
   frontend lint, prettier, build y 3149 pruebas en verde; 0 filas `zz_test_%`; navegador no realizado (sin cuentas
   fuera de `zz_test_`).
5. Decisiones no cubiertas: URL con query string en el servicio (la api falsa de las pruebas solo registra la URL);
   `verificarPruebas.js` no figuraba en los archivos autorizados pero el criterio 6 lo exigía.
6. Para la memoria: `?propias=true` solo restringe; lo usan «Mi resumen» y «Mi Calendario». Pendiente: comprobación
   visual con un contador con `resumen_despacho`.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADO (reviewer, Opus). `propias=true` solo restringe (`AuditoriaController.js:256-258`), sin el
parámetro o con otro valor nada cambia, «Mi resumen» y «Mi Calendario» lo mandan y «Resumen del equipo» y «Auditorías»
no; las pruebas de texto ajustadas son más estrictas, no más flojas. Backend 1523/0 y frontend 3149/0, 0 filas
`zz_test_%`. No verificado: navegador. Aparte, `semaforoCumplimiento.test.js:171` (rebanada 104) usa `test` sin
importarlo y deja `node --test` con código 1. Opcional: un caso de auxiliar con `?propias=true`.
