# 105 — «Resumen del despacho» para un contador (apoyo al administrador)

- **Riesgo:** alto (permisos y alcance de datos de todo el despacho)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer`, Opus: no se usa Fable)
- **Estado:** refinada

## Historia

Como administrador, quiero darle a una contadora de apoyo (Brenda) la vista completa de «Resumen del equipo» para que
me ayude a llevar el orden de las actividades y apoye a los auxiliares y a los contadores nuevos, sin darle el rol de
administrador.

## Decisiones del usuario (2026-12-14)

- Sección nueva por excepción: `resumen_despacho`, etiqueta visible **«Resumen del despacho»**. Ningún rol la tiene por
  omisión; solo la puede recibir un **contador**, y la única excepción útil es `edicion` (patrón de `clientes_ajustes`,
  `cartera_clientes`). Se da en Ajustes → Usuarios → «Permisos».
- Con ella, en «Resumen del equipo» la persona ve el **despacho completo**: todos los contadores, auxiliares y casos
  (**todos los casos**, no solo los «Importante»). Hoy un contador con `resumen_equipo` solo ve su equipo (65e).
- Puede **cambiar la prioridad** de cualquier caso (como el administrador) y **pasar casos** entre cualquier contador y
  auxiliar. Se avisa a quien recibe y a quien pierde el caso (igual que hoy dentro de un equipo).
- **Auditorías:** ve las de todos, **solo lectura**; editar sigue limitado a las suyas.
- **Fuera:** actividades y juntas de los demás («Mis actividades», «Mi Calendario») no cambian.
- Los demás contadores y auxiliares con `resumen_equipo` siguen viendo solo su equipo; el administrador no cambia.

## Criterios de aceptación

1. Catálogo `seguimiento` con la sección `resumen_despacho` en el backend (`config/permisos.js`) y su copia del frontend
   (`utils/permisosCatalogo.js`, prueba de igualdad): plantilla vacía; `ROLES_QUE_PUEDEN_RECIBIR` = `['contador']`;
   nombre visible «Resumen del despacho». Auxiliar, recepcionista y los demás roles reciben 400 al guardarla.
2. Contador **sin** la excepción: todo igual que hoy (solo su equipo, sus auditorías, sin cambiar prioridad ajena).
3. Contador **con** la excepción `edicion`:
   - `GET /contadores`, `/contadores/resumen`, `/contadores/:id/conteos`, `/contadores/:id/casos` y
     `/contadores/casos-importantes` devuelven todo el despacho (ya no 403 «Solo puedes consultar a las personas de tu
     equipo»); el detalle de cualquier contador o auxiliar trae todos sus casos.
   - `PATCH /casos/:id/prioridad` funciona con cualquier caso y avisa como cuando lo hace el administrador.
   - `PATCH /casos/:id/responsable` le deja pasar un caso de cualquier persona a cualquier contador o auxiliar
     (UPDATE condicional con 409 si algo cambió; aviso a quien recibe y a quien pierde). Sin la excepción, el contador
     sigue pasando solo dentro de su equipo.
   - `GET /auditorias` (y `GET /auditorias/calendario`) trae las de todos en solo lectura; `POST/PUT/PATCH/DELETE`
     de auditorías ajenas dan 403.
   - Conserva «Mi resumen», «Mi trabajo» y su calendario como contador, sin cambios.
4. Frontend: quien tiene la excepción ve «Resumen del equipo» en el menú (dock y menú lateral del celular) y su
   dashboard con todo el despacho, con el selector de prioridad y la acción de pasar casos disponibles; se muestran
   también los casos que no son «Importante». Las acciones que son solo del administrador (por ejemplo asignar casos
   desde el directorio u otras fuera de lo decidido) no aparecen. Textos en español, tú, sin ambigüedad.
   `PermisosUsuarioDialog.vue` ofrece la sección solo a contadores, con ayuda breve que explique qué da.
5. Las reglas de negocio siguen detrás del permiso: auxiliar sin «Importante», un auxiliar apoya a un solo contador
   (pasar un caso a un auxiliar no cambia a su contador), `requierePermiso` lee la BD en cada petición.
6. Rutas nuevas o cambiadas en `autorizacionMatriz.test.js`; cada archivo de prueba nuevo en `MINIMOS`; prueba de
   inventario de secciones del router al día.
7. Puertas: backend `node --test --test-concurrency=1` por archivo + `node soporte-pruebas/verificarPruebas.js`;
   frontend `npm run lint:check`, `npx prettier --check`, `npm run build`, `node --test`; navegador (escritorio y
   375 px) con un contador con la excepción, uno sin ella y el administrador. Datos de prueba `zz_test_`, 0 filas al
   terminar.

## Archivos autorizados

Backend:
- `Backend/src/config/permisos.js`
- `Backend/src/middlewares/permisos.js` (etiqueta y, si hace falta, soporte para una sección alterna)
- `Backend/src/controllers/CounterController.js` (`equipoDeLaPeticion`)
- `Backend/src/controllers/CaseController.js` (`pasarCaso`, `cambiarPrioridadComoAdmin`)
- `Backend/src/controllers/AuditoriaController.js` (o el que atienda `/auditorias`; solo lectura ampliada)
- `Backend/src/routes/counterRoutes.js`, `caseRoutes.js`, `auditoriaRoutes.js`
- `Backend/src/models/AuxiliarModel.js`, `CaseModel.js`, `AuditoriaModel.js` solo si el filtro lo exige
- `Backend/test/**` nuevos y ajustes mínimos a `autorizacionMatriz.test.js`, `permisosCatalogo.test.js` y a las
  pruebas de texto que fijen el código anterior (ver trampa de AGENTS.md: no esquivarlas moviendo texto)
- `Backend/soporte-pruebas/verificarPruebas.js` (`MINIMOS`)

Frontend (`Seguimiento-proyectos/`):
- `src/utils/permisosCatalogo.js`, `permisosUsuario.js`, `modulos.js`
- `src/components/PermisosUsuarioDialog.vue`
- `src/router/index.js`, `src/layouts/MaquetaLayout.vue`, `src/components/MenuDock.vue`
- `src/pages/AdminDashboardPage.vue`, `src/components/ResumenEquipo.vue`, `DetalleContador.vue`, `CasoItem.vue`
  (solo lo necesario para mostrar y habilitar las acciones del contador de apoyo)
- `test/**` nuevos y ajustes mínimos

Fuera de esta lista, el implementer para y pregunta.

### Ampliación autorizada por el usuario (2026-12-14, tras la vuelta 0 del implementer)

El dashboard debe mostrar **todos los casos** (no solo «Importante») y a los **auxiliares** como filas, y el contador de
apoyo debe poder pasar casos también a auxiliares. Se autorizan además:
- `Seguimiento-proyectos/src/stores/counters.js` y `src/services/counterService.js` (dejar de fijar «solo importantes»
  para quien tiene `resumen_despacho`; el administrador sigue igual).
- Backend: ampliar `/contadores` o un endpoint nuevo mínimo que liste auxiliares para quien tiene `resumen_despacho`
  (lo que sea más pequeño); `AuditoriaEventoController.js` y `MensajeAuditoriaController.js` solo para **lectura**
  (`GET .../eventos` y `GET .../mensajes`) de auditorías ajenas con `resumen_despacho`; nada de escribir.
- Frontend: `DetalleContador.vue`/`AdminDashboardPage.vue` para que «Pasar a…» ofrezca contadores y auxiliares (si la
  prueba existente exige la etiqueta «Pasar a otro contador», ajustarla mínimamente) y para que el aviso del diálogo
  diga a quién se avisa según el caso (no «a quien lo tenía» al pasarlo a tu propia lista).
- `lectura` queda como la dejó el implementer (ver todo el despacho y las auditorías; `edicion` además prioridad y pasar).

### Segunda ampliación autorizada (2026-12-14, tras la revisión 1)

Para que la persona con `resumen_despacho` no vea «Editar» ni el chat editable en auditorías donde no está asignada:
`Seguimiento-proyectos/src/pages/AuditoriasPage.vue`, `src/components/AuditoriaItem.vue`, `AuditoriasTabla.vue` y la
ficha de auditoría (el componente que la pinta), solo lo necesario y con prueba.

## Notas del orquestador

- **Trampa 1:** `requierePermiso` fija `req.alcance = 'propio'` si una sección se subió por excepción. No usar
  `req.alcance` para decidir «despacho completo»: leer el nivel efectivo de `resumen_despacho` (helper único) y usarlo
  en `equipoDeLaPeticion`, prioridad, pasar casos y auditorías.
- **Trampa 2:** el frontend asume en `AdminDashboardPage.vue` (≈ línea 504) que `edicion` en `resumen_equipo` sin ser
  auxiliar es el administrador. La persona de apoyo es contador y a la vez tiene «Mi resumen»: no mezclar las dos
  pantallas ni quitarle las suyas. Revisar qué botones salen de cada una.
- **Trampa 3:** hoy `PATCH /casos/:id/responsable` exige `requireContador` y equipo propio; ampliarlo solo para quien
  tiene `resumen_despacho`. Un auxiliar nunca pasa casos y no puede recibir esta sección.
- Los administradores y sistemas siguen igual; recepcionista no cambia.
- Si algo de «todos los casos» obliga a tocar el endpoint de detalle más allá de `soloImportantes`, parar y preguntar.
- El caso de Brenda se da en Ajustes → Usuarios → «Permisos» con datos reales solo cuando el usuario lo decida; las
  pruebas usan cuentas `zz_test_`.

---

## Reporte del implementer

1. Rebanada completada: sí, con la ampliación. Backend: `nivelDeDespacho(req)` (middlewares/permisos.js) decide el
   alcance, no `req.alcance`; `lectura` abre el resumen y las auditorías de todos, `edicion` además cambia prioridad y
   pasa casos (UPDATE condicional, 409, avisos a quien recibe y a quien pierde). `?despacho=true` en `/contadores*`
   (solo se honra con `resumen_despacho`) devuelve contadores y auxiliares, cada cuenta con sus casos propios, todos.
   `GET .../eventos` y `.../mensajes` de auditorías ajenas en solo lectura. Frontend: dock, menú del celular y router
   usan `nivelDeSeccionSeguimiento`; `fijarModoDespacho` en el store; filas de auxiliares «(auxiliar)»; «Pasar a otra
   persona» (contadores y auxiliares); aviso del diálogo según el destino.
2. Archivos modificados: backend `config/permisos.js`, `middlewares/permisos.js`, `CounterController`, `CaseController`,
   `AuditoriaController`, `AuditoriaEventoController`, `MensajeAuditoriaController`, `CaseModel`, `AuxiliarModel`,
   rutas de casos, contadores y auditorías, `verificarPruebas.js`, pruebas `resumenDespacho.test.js` (26),
   `permisosCatalogo`, `rolAdministrativo`; frontend `permisosCatalogo`, `permisosUsuario`, `modulos`, router,
   `MaquetaLayout`, `AdminDashboardPage`, `CasoItem`, `DetalleContador`, `counterService`, `counters` y
   `resumenDespacho105.test.js` (15), más ajustes mínimos de regex en pruebas de texto existentes.
3. Prueba en rojo y por qué falló: catálogo sin la sección; 6 + 4 pruebas del backend con 403/404 antes de abrir las
   rutas; pruebas del frontend sin `nivelDeSeccionSeguimiento`, sin `fijarModoDespacho` y con el aviso anterior.
4. Puertas: backend verde (1519 pruebas, 0 fallidas, `delgrow_merge`); frontend lint, prettier (`--end-of-line auto`),
   build y 3143 pruebas en verde; navegador verde (contador con `edicion`, sin la excepción y 375 px); 0 filas
   `zz_test_%`. El administrador no se probó en navegador.
5. Decisiones no cubiertas: (a) con `?despacho=true` la fila de un contador ya no suma lo escalado de sus auxiliares
   (cada auxiliar es su fila); (b) los textos del dashboard siguen diciendo «casos importantes» aunque se vean todos;
   (c) calendario y «Requiere atención» siguen con solo importantes; (d) «Asignar caso» sigue solo del administrador.
6. Para la memoria: `resumen_despacho` (solo contador) se decide con `nivelDeSeccionSeguimiento` (front) y
   `nivelDeDespacho(req)` (back), nunca con `req.alcance`; `?despacho=true` es el modo despacho; `fijarModoDespacho`
   va después de `cargarResumen()` en `onMounted`; `prettier --check` necesita `--end-of-line auto`.

## Veredicto del reviewer (vuelta 1)

VEREDICTO:
