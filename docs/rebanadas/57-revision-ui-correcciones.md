# 57 — Correcciones de idioma, etiquetas de tabla y descarga de adjuntos

- **Riesgo:** bajo (el cambio de la URL de descarga se trató con cuidado medio: es la única parte funcional, la ruta ya existe en el backend)
- **Implementa:** opencode (Big Pickle), con TDD
- **Revisa:** reviewer-ligero (pendiente de asignar)
- **Estado:** aprobada (2026-11-27)ón pendiente

## Historia

Como persona que usa la app, quiero que los textos estén en español y en tú, que las tablas expliquen por qué no hay filas y que los adjuntos se descarguen de la ruta que sí existe, para entenderme con la interfaz sin tropezar con enlaces rotos.

## Criterios de aceptación

1. `urlDescargaArchivo(documentoId, archivoId)` en `Seguimiento-proyectos/src/modulos/documentos/servicios/api.js` devuelve `${BASE_DOC}/documentos/${documentoId}/archivos/${archivoId}`. `SeguimientoPage.vue` usa esa función en el `href` y conserva `target="_blank"`, `aria-label="Descargar archivo"` y el `q-tooltip`. No se crea backend nuevo: la ruta `/doc/documentos/:id/archivos/:archivoId` ya existe.
2. `InformesActividades.vue` etiqueta la tabla «Detalle de bloques de tiempo» con `no-data-label="Todavía no hay bloques de tiempo en este periodo."` y `no-results-label="Ningún bloque coincide con lo que buscas. Prueba con otro filtro."`.
3. `AuditoriasTabla.vue` y `CountersDirectoryPage.vue` llevan `no-data-label` y `no-results-label` en español y en tú.
4. Direccionamiento usa: «Elige el contador que recibe», «Dibuja la firma con el dedo o el ratón», «Confirma la recepción del documento» y el aviso «Elige el contador que recibe la documentación.». No se cambia la parte «sobre X» de `buildError`.
5. `AccesoDocumentosPage.vue`: cuando la fila entra por rol (`porRol`), el selector no ofrece «Sin acceso» (`null`); las demás filas sí. Se conserva el aviso que impide quitar el acceso como red de seguridad del backend.
6. Oráculos nuevos (cada uno falla sin su cambio): `SeguimientoPage.test.js` prohíbe `/api/documentos/` y exige `/doc/documentos/`, `DireccionamientoPage.test.js` cubre los textos en tú, `test/informesActividades.test.js`, `test/auditoriasTabla.test.js` y `test/directorioUsuarios.test.js`/`test/ajustes.test.js` cubren las etiquetas y la opción por rol. Se crea este documento con el reporte.

## Archivos autorizados

- `Seguimiento-proyectos/src/modulos/documentos/servicios/api.js`
- `Seguimiento-proyectos/src/modulos/documentos/pages/SeguimientoPage.vue` y su `SeguimientoPage.test.js`
- `Seguimiento-proyectos/src/components/InformesActividades.vue` y `Seguimiento-proyectos/test/informesActividades.test.js`
- `Seguimiento-proyectos/src/components/AuditoriasTabla.vue` y `Seguimiento-proyectos/test/auditoriasTabla.test.js`
- `Seguimiento-proyectos/src/pages/CountersDirectoryPage.vue` y `Seguimiento-proyectos/test/directorioUsuarios.test.js`
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.vue` y su `DireccionamientoPage.test.js`
- `Seguimiento-proyectos/src/modulos/documentos/pages/AccesoDocumentosPage.vue` y `Seguimiento-proyectos/test/ajustes.test.js`
- `docs/rebanadas/57-revision-ui-correcciones.md`

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- No se arreglan en esta rama los 5 fallos preexistentes de `node --test` (`perfilAuxiliar` ×2, `revisionUiConjunto2` ×2 y `selectorModulos` ×1). Tres son textos desactualizados; el de `selectorModulos` es una decisión deliberada del usuario (`--dg-texto-oscuro`). No se relaja ninguna aserción.
- No se tocan los cambios sin confirmar de la 56e (`Backend/soporte-pruebas/*`, importador, `unificacion.test.js`, `MEMORY.md`, `MaquetaLayout.vue`, `router/index.js`, etc.), ni backend, dependencias, permisos, las copias de `normalizar.js`, `getPrioridadFondo` de `IndexPage.vue`, ni `--dg-texto-oscuro` de `ModulosPage.vue`.
- Servidores `merge-backend` (3000) y `merge-frontend` (9000) ya levantados por el usuario: no arrancar ni cerrar.
- `MEMORY.md` lo edita solo el orquestador; el implementer no hace `git add`, commit ni push.
- `lint:check` no revisa formato: correr además `prettier --check` solo sobre los archivos tocados. Cuatro de ellos ya estaban fuera de formato en `HEAD`; no se reformatea código ajeno a la rebanada.

---

## Reporte del implementer

1. **Rebanada completada:** los seis criterios quedaron cubiertos con sus oráculos en verde.
2. **Archivos modificados:** los 13 archivos de código/prueba de la lista autorizada más este documento. No se tocó ningún archivo del backend ni de la 56e.
3. **Prueba en rojo y por qué falló:** el primer oráculo murió al importar `urlDescargaArchivo` (`SyntaxError: does not provide an export named`); al añadir la función, el segundo falló porque la vista seguía con ``:href="`/api/documentos/...`"``. Los otros cinco ciclos fallaron por ausencia de las etiquetas, de los textos en tú o de `opcionesRolDe(props.row)`. Todas las nuevas pruebas pasaron solo después de su cambio mínimo.
4. **Puertas (verde / rojo / no aplica):**
   - `npm run lint:check`: **verde** (`EXIT=0`).
   - `npm run build`: **verde** (`Build succeeded`).
   - `node --test`: **rojo por los 5 fallos preexistentes**, sin ninguno nuevo. Línea base 2315 pruebas / 2310 pasan / 5 fallan; final 2322 / 2317 / 5 (7 oráculos nuevos, todos verdes). Fallos: `test/perfilAuxiliar.test.js:15`, `:22`, `test/revisionUiConjunto2.test.js:71`, `:177` y `test/selectorModulos.test.js:50`.
   - `npx prettier --check` sobre los 14 archivos tocados: **10 verdes y 4 rojos por formato preexistente** (`AuditoriasTabla.vue`, `CountersDirectoryPage.vue`, `test/auditoriasTabla.test.js`, `test/directorioUsuarios.test.js`). Los cuatro ya fallaban en `HEAD` y las líneas añadidas por esta rebanada salen idénticas del formateador. Los 4 archivos que sí se desformatearon con mis cambios se corrigieron y quedaron verdes.
   - Navegador: **parcial**. El frontend sirve en `http://localhost:9000/#/login` y la pantalla carga sin desborde a 375 px (`scrollWidth = clientWidth = 375`). No se pudieron revisar las vistas autenticadas afectadas porque no había credenciales `zz_test_` disponibles; queda pendiente verificarlas con cada rol del módulo. La pestaña del navegador se dejó como estaba (`about:blank`) y los servidores del usuario no se tocaron.
   - Backend: **no aplica** (ningún archivo del backend entra en la rebanada).
5. **Decisiones no cubiertas:** para que Prettier no parta la frase en dos líneas, el icono `gesture` quedó en su propia línea y el texto «Dibuja la firma con el dedo o el ratón» en la siguiente (el espacio se conserva al renderizar). En `CountersDirectoryPage.vue` se reutilizó el texto ya existente de `no-data-label` como `no-results-label` porque el criterio pedía español pero no fijaba la redacción exacta. Los cinco fallos viejos y el formato previo se reportan, no se arreglan.
6. **Para la memoria:** la rebanada 57 corrige la descarga de adjuntos (`/doc/...`, ya existente en el backend) y textos/etiquetas de tablas; las 7 pruebas nuevas pasan y siguen los 5 fallos preexistentes ajenos. Prettier sigue rojo solo en 4 archivos tocados que ya lo estaban en `HEAD`; navegador solo verificado en login.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA. Las 7 pruebas nuevas son aditivas y están en rojo contra HEAD; la descarga de adjuntos usa `/doc/documentos/:id/archivos/:id` (la ruta que existe en el backend) y las etiquetas vacías de tablas quedaron en español; «Sin acceso» dejó de ofrecerse a filas `porRol`. No hay cambios fuera del alcance de la rebanada. Puertas: lint y build verdes; `node --test` 2317/2322 con los 5 fallos preexistentes idénticos; Prettier rojo solo en 4 archivos ya rojos en `HEAD`. Navegador: descarga y textos verificados con `admin_seed`/`contador_seed`; quedan pendientes los textos condicionales de Direccionamiento y los roles recepcionista/practicante/sistemas (sin cuentas `zz_test_`). Observación: el 404 del adjunto es un desajuste de la carpeta `respaldo` en disco, no de la URL (no tocar sin aprobación). (Transcrito del reporte y de la aprobación registrada en `MEMORY.md`; la respuesta original del reviewer no se conservó en este archivo.)
