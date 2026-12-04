# 73 — Mi Calendario para todos (usuario de sistema)

- **Riesgo:** medio (cambia el catálogo de permisos y las reglas de juntas; afecta a todos los roles, sobre todo a `usuarios_de_sistema`)
- **Implementa:** opencode (orquestador)
- **Revisa:** pendiente
- **Estado:** implementada; puertas del backend en verde (110/110 archivos y `verificarPruebas` OK) y del frontend en verde salvo la falla conocida de `selectorModulos.test.js` (decisión del usuario en `MEMORY.md`)

## Historia

Como usuario de sistema quiero entrar a «Mi Calendario» con la misma cuenta con la que administro el despacho, para que me inviten a juntas y recibir sus avisos sin tener que usar otra cuenta.

## Criterios de aceptación

1. **Catálogo de permisos:** `calendario` da `edicion` a `usuarios_de_sistema` en `Backend/src/config/permisos.js` y en la copia `Seguimiento-proyectos/src/utils/permisosCatalogo.js` (las dos deben quedar idénticas).
2. **Reglas de juntas:** `JuntaModel.ROLES_CALENDARIO` incluye `usuarios_de_sistema`: puede organizar juntas, ser invitado, consultar agendas de otros roles del calendario y recibir los avisos de junta.
3. **Menú:** el usuario de sistema ve una sección «Sistema» con «Mi Calendario» (subtítulo «Juntas y vencimientos») en el menú lateral y en el dock, solo con esa opción. En el menú lateral no lleva tooltip, como el resto de ítems.
4. **Entrada a Seguimiento:** al abrir el módulo, el usuario de sistema llega a `/juntas` (su primera sección con acceso), no a Ajustes. Si pierde la sección, conserva `/ajustes`.
5. **Avisos:** la campana de avisos y el enlace de un aviso de junta funcionan para `usuarios_de_sistema`.
6. **Directorio:** el administrador y la recepcionista ven «Agendar junta» en la fila del usuario de sistema.
7. **Vencimientos:** los vencimientos de casos no se muestran a sistemas (no trabajan casos); la pantalla sigue siendo «Mi Calendario».
8. **Pruebas:** catálogo, matriz de autorización, juntas, agenda, permisos por sección, vistas, avisos, campana y directorio.

## Archivos autorizados

- `Backend/src/config/permisos.js`
- `Backend/src/models/JuntaModel.js`
- `Backend/test/permisosCatalogo.test.js`
- `Backend/test/autorizacionMatriz.test.js`
- `Backend/test/juntas.test.js`
- `Backend/test/agendaJuntas.test.js`
- `Backend/test/permisosSeguimiento.test.js`
- `Backend/test/clienteIdObligatorio.test.js`
- `Seguimiento-proyectos/src/utils/permisosCatalogo.js`
- `Seguimiento-proyectos/src/utils/avisos.js`
- `Seguimiento-proyectos/src/utils/juntas.js`
- `Seguimiento-proyectos/src/utils/modulos.js`
- `Seguimiento-proyectos/src/stores/session.js`
- `Seguimiento-proyectos/src/layouts/MaquetaLayout.vue`
- `Seguimiento-proyectos/src/router/index.js`
- `Seguimiento-proyectos/test/permisosSeguimientoVistas.test.js`
- `Seguimiento-proyectos/test/juntasPantalla.test.js`
- `Seguimiento-proyectos/test/juntasRespuestas.test.js`
- `Seguimiento-proyectos/test/campanaAdministrador.test.js`
- `Seguimiento-proyectos/test/juntasUtils.test.js`
- `Seguimiento-proyectos/test/rolRecepcionista.test.js`
- `Seguimiento-proyectos/test/modulosUnion.test.js`
- `Seguimiento-proyectos/test/ajustes.test.js`
- `Seguimiento-proyectos/test/directorioUsuarios.test.js`
- `Seguimiento-proyectos/test/layout-drawer-check.js`

## Notas del orquestador

- **Cliente en la junta:** `condicionDeElegibles` deja a sistemas sin cartera, igual que al rol `administrativo`. `GET /clientes/elegibles` responde 200 con lista vacía y el cliente de una junta es opcional; no se amplía la cartera en esta rebanada.
- **No entra:** cambiar el CSS de `ModulosPage.vue` ni la prueba `selectorModulos.test.js` que prohíbe `--dg-texto-oscuro` (decisión del usuario en `MEMORY.md`). Los vencimientos de casos para sistemas quedan fuera (no trabajan casos).
- **Trampa:** `JuntaModel.ROLES_CALENDARIO` alimenta también `buscarUsuarioDelCalendario`, `idsConRolDeCalendario` y `participantesDisponibles`; al agregar a sistemas hay que ajustar las pruebas que lo trataban como invitado inválido o como tercera persona.
- **Trampa:** hay tres pruebas de texto que afirmaban que el menú no tenía sección para sistemas (`ajustes.test.js`, `directorioUsuarios.test.js`, `layout-drawer-check.js`); se actualizaron a la sección nueva.

---

## Reporte del implementer

1. Rebanada completada: 73 (Mi Calendario para todos).
2. Archivos modificados: los de la lista de arriba.
3. Prueba en rojo y por qué falló: se agregaron primero las expectativas nuevas (sistemas con `calendario` en edición, sin 403 en juntas y agenda, menú y ruta principal) y fallaron porque el catálogo y las listas de roles aún no incluían a `usuarios_de_sistema`.
4. Puertas:
   - Backend: `node --test --test-concurrency=1` por archivo, 110/110 archivos en verde; `node soporte-pruebas/verificarPruebas.js` con RESULTADO: OK (1334 pruebas).
   - Frontend: `node --test` 2789/2790; la única falla es `selectorModulos.test.js` (decisión del usuario, no de esta rebanada). `npm run build` y `eslint` en verde. `prettier --check` sigue marcando los mismos 4 archivos que ya fallaban en `HEAD` (`MaquetaLayout.vue`, `router/index.js`, `directorioUsuarios.test.js`, `layout-drawer-check.js`); no se reformatearon para no inflar el diff.
5. Decisiones no cubiertas: la cartera de clientes de sistemas queda vacía (igual que `administrativo`); no se amplía.
6. Para la memoria: sistemas ya usa el calendario con nivel `edicion`, entra a `/juntas` y recibe avisos; el menú tiene sección «Sistema».

## Veredicto del reviewer

Pendiente.
