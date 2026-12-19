# 135 — Registrar e.firma de un cliente sin RFC en el catálogo

- **Riesgo:** medio-alto (escribe el RFC de clientes de producción, permisos por cartera)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer` con Opus; sin Fable)
- **Estado:** terminada y aprobada por Opus (sin commit; aprobada por el usuario el 2026-12-18)

## Historia

Como contador, quiero registrar la e.firma de un cliente aunque su RFC no esté capturado en el catálogo, eligiéndolo yo, para no depender de que alguien capture antes el RFC; y que con eso el catálogo quede con el RFC correcto.

## Contexto

En producción solo 25 de 212 clientes activos tienen RFC. Hoy `POST /sat/efirma/solicitudes` (rebanada 133b) rechaza con 400 «El RFC … no es de un cliente activo del catálogo» si no encuentra el RFC del `.cer`.

## Criterios de aceptación

1. `POST /sat/efirma/solicitudes` acepta un `cliente_id` opcional.
   - Sin `cliente_id` y con el RFC del `.cer` en un cliente activo: igual que hoy.
   - Sin `cliente_id` y sin cliente activo con ese RFC: responde con un código propio (p. ej. 422 y `codigo: 'RFC_SIN_CLIENTE'`, con `rfc` y el nombre del titular del `.cer`), para que la pantalla pida elegir el cliente. No guarda nada.
   - Con `cliente_id`: el cliente debe existir, estar activo y ser elegible para quien sube (misma regla de cartera que hoy, `validarClienteElegible`; 403 si no).
     - Si ese cliente ya tiene el mismo RFC: se usa normal.
     - Si ese cliente tiene otro RFC (no vacío): 409 «Ese cliente ya tiene otro RFC (…)», sin cambiar nada.
     - Si otro cliente (activo o no) ya tiene el RFC del `.cer`: 409 que lo diga, sin cambiar nada (la persona debe pedir a un administrador que revise el catálogo).
     - Si el cliente no tiene RFC: se guarda el RFC del `.cer` en `clientes.rfc` con un UPDATE condicional (solo si sigue vacío) y se crea la solicitud. Las dos cosas bajo el mismo candado por RFC de 133b; si la solicitud no se crea (p. ej. pendiente duplicada), el RFC no se queda a medias sin explicación: decidir y anotar (recomendado: comprobar todo antes de escribir y escribir RFC + solicitud juntos).
   - Las demás validaciones de 133b siguen igual (vigencia, tamaños, pendiente duplicada 409, etc.).
2. Bitácora: `sat_cliente_rfc_completado` con `cliente_id`, `rfc` y quién lo hizo; nunca contenido cifrado.
3. La respuesta de éxito dice si se completó el RFC del cliente (p. ej. `rfc_completado: true`).
4. Pantalla (`SolicitudEfirmaDialog.vue`): si llega `RFC_SIN_CLIENTE`, el diálogo muestra «No encontramos un cliente con el RFC {rfc} ({titular}). Elige a qué cliente de tu cartera pertenece; guardaremos ese RFC en el cliente.» y el selector de clientes de cartera (`components/SelectorClienteCartera.vue`, sin alta provisional: si el selector no permite desactivarla, agregar una prop para ello). Al reenviar se usa el mismo paquete cifrado ya armado (no se vuelve a pedir la contraseña); el paquete solo vive en memoria del diálogo y se borra al cerrar. Los 409/403 del cliente elegido se muestran en el selector. El aviso de éxito agrega «También guardamos el RFC en el cliente.» cuando aplica.
5. Pruebas: backend en `Backend/test/satBuzon.test.js` (todos los casos del criterio 1, bitácora, y que no se escribe nada en los rechazos); frontend con prueba de la lógica nueva. Datos solo `zz_test_` / `ZZT…`, 0 filas al terminar.
6. Comprobado en navegador: contador y administrador, escritorio y 375 px; cliente con RFC (igual que antes), cliente sin RFC (elegir → «Pendiente de registrar» y el cliente queda con RFC), cliente con otro RFC (409).

## Archivos autorizados

- `Backend/src/controllers/satBuzonController.js`, `Backend/src/models/SatBuzonModel.js` (y, si hace falta, una función nueva en `Backend/src/models/ClienteModel.js` solo para completar el RFC)
- `Backend/test/satBuzon.test.js`, `Backend/soporte-pruebas/verificarPruebas.js` (`MINIMOS`)
- `Seguimiento-proyectos/src/modulos/sat/components/SolicitudEfirmaDialog.vue`, `Seguimiento-proyectos/src/modulos/sat/logica/solicitudesEfirma.js`, `Seguimiento-proyectos/src/services/satService.js`
- `Seguimiento-proyectos/src/components/SelectorClienteCartera.vue` (solo una prop para ocultar el alta provisional, si no existe)
- Pruebas del frontend en `Seguimiento-proyectos/test/`

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- Decisión del usuario (2026-12-18): el RFC del certificado del SAT completa el catálogo; nunca pisa un RFC distinto ya capturado.
- Los clientes sin contador asignado (146 de 212 en producción) no salen en la cartera de un contador: los sube el administrador o se les asigna contador. Fuera de esta rebanada.
- El motor recibe `nombre_cliente` del catálogo (ya lo hace 133c), así que el nombre registrado es el del cliente elegido.

---

## Reporte del implementer (135)

**Completada.** Criterios 1 a 6 cumplidos.

**Archivos modificados**
- `Backend/src/controllers/satBuzonController.js`, `Backend/src/models/SatBuzonModel.js`
- `Backend/test/satBuzon.test.js` (42 a 56 pruebas), `Backend/soporte-pruebas/verificarPruebas.js` (`MINIMOS` satBuzon: 56)
- `Seguimiento-proyectos/src/modulos/sat/components/SolicitudEfirmaDialog.vue`, `.../sat/logica/solicitudesEfirma.js`
- `Seguimiento-proyectos/src/components/SelectorClienteCartera.vue` (prop `permitirAlta`, por omisión verdadera)
- `Seguimiento-proyectos/test/satSolicitudesEfirma.test.js`, `Seguimiento-proyectos/test/selectorClienteCartera126.test.js` (inventario de props: se agregó `permitirAlta`)
- `satService.js` y `ClienteModel.js` no hicieron falta.

**Diseño**
- Sin `cliente_id`: igual que antes; si no hay cliente activo con el RFC, 422 `RFC_SIN_CLIENTE` con `rfc` y `titular` (CN del .cer). Se comparan los RFC en mayúsculas y sin espacios (`clientePorRfc` también).
- Con `cliente_id`: `validarClienteElegible` (400 dato mal formado, 403 no elegible). Bajo el candado por RFC: primero la pendiente duplicada (409), luego otro RFC del cliente (409 `CLIENTE_CON_OTRO_RFC`) y RFC en otro cliente activo o no (409 `RFC_DE_OTRO_CLIENTE`); todo se comprueba antes de escribir. Si el cliente no tiene RFC, UPDATE condicional del RFC e INSERT de la solicitud en una transacción (rollback si algo falla), antes de soltar el candado.
- Respuesta 201 con `rfc_completado`; bitácora `sat_cliente_rfc_completado` (cliente_id, rfc).
- Diálogo: con 422 muestra el aviso y el selector de cartera sin alta; reenvía el mismo paquete cifrado (variable simple, se borra al cerrar); 403/409 del cliente salen en el selector; aviso de éxito agrega «También guardamos el RFC en el cliente.».

**Pruebas en rojo:** las 15 nuevas de `satBuzon.test.js` fallaban por aserto (400 en vez de 422, sin `rfc_completado`, 201 en vez de 409, etc.); en el frontend las pruebas nuevas fallaban por exportaciones inexistentes.

**Puertas:** backend `satBuzon` 56/56, `sat` 30/30, `autorizacionMatriz` 40/40 verdes (por archivo, concurrencia 1), base `delgrow_merge` comprobada; `verificarPruebas.js` ver resultado abajo. Frontend: `lint:check` verde, `node --test` 3566/3566, `build` verde, `prettier --check` de los archivos tocados verde (4 archivos de `modulos/sat` ajenos ya salían con avisos de formato).
**Navegador:** contador y administrador, 1280 y 375 px: cliente con RFC (igual que antes), cliente sin RFC (elegir, aviso con «También guardamos el RFC» y el cliente queda con RFC), cliente con otro RFC (409 en el selector). Capturas en `C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma135\` (`desk_contador_elegir.png`, `desk_contador_409.png`, `desk_contador_ok.png`, `mov_contador_*.png`, `desk_admin_*.png`, `mov_admin_*.png`).

**Decisiones no cubiertas**
- Un solo RFC pendiente bloquea antes de cualquier escritura; el orden de validaciones con `cliente_id` es pendiente, otro RFC, RFC en otro cliente.
- El `titular` se lee del CN del certificado dentro del controlador (no se tocó `certificadoSat.js`, fuera de la lista).
- Se actualizó la prueba antigua «RFC sin cliente activo = 400» a 422 por cambio de contrato.
- El administrador ve todo el catálogo en el selector (217 clientes en local): hay que buscar por nombre.

**Para la memoria:** `POST /sat/efirma/solicitudes` acepta `cliente_id`; 422 `RFC_SIN_CLIENTE` pide elegir; el RFC del .cer se guarda en `clientes.rfc` solo si estaba vacío (transacción bajo el candado por RFC). La columna `clientes.rfc` mide 13: un RFC con espacios de más se trunca al guardarlo a mano.

**verificarPruebas.js:** RESULTADO OK (139 archivos, 1887 pruebas, 0 fallidas). Al final: 0 filas zz_test_/ZZT en usuarios, clientes y sat_solicitudes_efirma; sat_ajustes vacía; sin procesos propios.

## Veredicto del reviewer (135, vuelta 1)

VEREDICTO: APROBADO (Opus). COMMIT/ROLLBACK antes de `RELEASE_LOCK` en la misma conexión; todo se comprueba antes de escribir; el UPDATE condicional con 0 filas hace ROLLBACK (nunca RFC sin solicitud ni al revés); mismo cliente con dos RFC a la vez lo cubre el bloqueo de fila de InnoDB. 422 y 403/409 sin escribir; RFC normalizado; bitácora sin contenido; `permitirAlta` no cambia los demás usos del selector. Puertas: 1887/0, 3566/0, lint y prettier OK; 0 filas de prueba.

Opcionales: prueba de mismo cliente con dos RFC simultáneos; el UPDATE usa `TRIM(rfc) = ''` y no la misma regla de espacios que `normalizarRfc`; el texto de arriba del diálogo sigue diciendo «El cliente se identifica por el RFC del certificado» al pedir elegir; a 375 px la tarjeta de solicitudes parte el RFC y «Pendiente de registrar» (viene de 133d).
