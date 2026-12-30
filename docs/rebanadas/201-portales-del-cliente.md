# Rebanada 201 — Pestaña «Portales» en el formulario de clientes

- **Estado:** aprobada por el usuario el 2026-12-30 («Formulario de clientes: pestaña Portales, tablas y cifrado; sin automatizar portales»).
- **Riesgo:** alto (credenciales de clientes, tablas nuevas). Implementa Sonnet, revisa Opus con la skill `revision-seguridad`.
- Sustituye el orden del plan 200: primero se capturan los accesos; el REPSE diario con e.firma va después, en su propia rebanada.

## Historia

Como contador, quiero capturar en el formulario del cliente (agregar y editar) si requiere REPSE y sus accesos a los portales, para que
el motor los use cuando se automatice cada portal.

## Qué se captura

| Dato | Para qué portal |
|---|---|
| «¿Requiere REPSE?» (Sí, No, Por definir; el mismo `repse_registros.requiere` de la vista REPSE) | — |
| `.cer`, `.key` y contraseña de la **empresa**; solo si requiere REPSE y no hay una vigente en Monitoreo SAT | REPSE |
| Registro patronal, correo y contraseña; uno o varios | Infonavit empresas |
| `.cer`, `.key` y contraseña del **representante legal**; uno | IDSE |

El Escritorio Virtual y el Buzón IMSS entran con la e.firma de la empresa, que ya está en el motor: la pestaña lo dice en un texto y no pide
nada. Lo del SAT no se toca.

## Base de datos (`seed.js`, repetible, sin borrar nada)

**`cliente_accesos`**: `id`; `cliente_id` INT **NULL** (FK `ON DELETE SET NULL`); `portal` ENUM('infonavit','idse','repse'); `identificador` VARCHAR(13) (registro
patronal o RFC del certificado); `correo` VARCHAR(150) NULL; `vence_efirma` DATE NULL; `cer`, `llave_cifrada`, `iv`, `paquete_cifrado` (NULL, tipos de
`sat_solicitudes_efirma`); `estado` ENUM('pendiente','guardado','error','borrar') DEFAULT 'pendiente'; `mensaje` VARCHAR(500) NULL; `version` INT DEFAULT 1;
`capturado_por` (FK usuarios SET NULL); `capturado_en`; `procesado_en`. Único (`cliente_id`, `portal`, `identificador`).

- Reemplazar conserva el `id`, sube `version` y vuelve a `pendiente`.
- Quitar borra en ese momento `cer` y lo cifrado y deja `borrar`; la fila desaparece cuando el motor confirma que borró su copia. Una fila sin cliente se
  trata como `borrar`. Capturar de nuevo un identificador en `borrar` lo revive (`version` + 1).

## Cifrado

Igual que la e.firma (133): el navegador cifra con la llave pública del motor; el servidor y la base nunca ven la contraseña ni el `.key`. Texto del
paquete, JSON UTF-8: `{ portal, identificador, correo, contrasena, key_b64 }` (`key_b64` solo en REPSE e IDSE, `correo` solo en Infonavit). El motor comprueba que
`portal`, `identificador` y `correo` coincidan con la fila. Se extrae de `cifrarEfirma.js` una función común; `cifrarEfirma` conserva su contrato y pruebas.

## Rutas (`satRoutes.js`, y todas en `autorizacionMatriz.test.js`)

| Ruta | Permiso |
|---|---|
| `GET /sat/repse/:clienteId` → `{ requiere, efirma_sat: { vence, vigente } \| null }`; se cambia con el `PATCH` que ya existía | `repse` lectura |
| `GET /sat/accesos/:clienteId` → `{ accesos }` | `efirma` lectura |
| `POST /sat/accesos/:clienteId` (límite 200 kb) | `efirma` edición |
| `DELETE /sat/accesos/:clienteId/:id` | `efirma` edición |
| `GET /sat/buzon/accesos` | `SAT_API_KEY` |
| `POST /sat/buzon/accesos/:id/resultado` `{ version, ok, mensaje, reintentar }` | `SAT_API_KEY` |

- Además del permiso, el cliente debe ser elegible para quien consulta (`ClienteModel.validarClienteElegible`), como en la e.firma.
- Ninguna respuesta con sesión trae `cer`, lo cifrado ni la llave: solo id, portal, identificador, correo, vencimiento, estado, mensaje, quién y cuándo.
- Registro patronal: sin espacios ni guiones, mayúsculas, `^[A-Z0-9]\d{10}$`. Correo con `CORREO_VALIDO`.
- IDSE: el `.cer` lo lee `leerCertificado`; RFC de 13 (persona física), vigente. Un segundo representante responde 409: hay que quitar el anterior.
- REPSE: el RFC del `.cer` debe ser el del cliente. Una sola e.firma; si cambió el RFC, 409 hasta quitar la anterior.
- `efirma_sat`: la registrada o por registrarse en el buzón, o la que usó el motor en su última revisión; gana la que vence después.
- Resultado del motor: UPDATE condicionado a `version`; si cambió, 409 y no se toca nada. `ok` → `guardado` (o borra la fila si era `borrar`) y limpia lo
  cifrado; error → `error` y limpia; `reintentar` → sigue igual y solo guarda el mensaje.
- Bitácora de seguridad: captura, retiro, recogida y resultado, con id, portal y cliente; nunca correo, contraseña ni contenido.
- `consolidarClientesRepetidos.js`: mueve los accesos con `UPDATE IGNORE`; lo que no se movió queda sin cliente y el motor lo borra.

## Motor (`herramientas/sat/recoger_accesos.py`, archivo nuevo)

Usa la llave y las funciones de `recoger_buzon.py`, que **no se modifica**, igual que `recoger_buzon.bat`. Recoge, descifra en memoria, valida (en REPSE e IDSE,
`.cer` y `.key` con `motor/app/efirma.py`) y guarda en el Administrador de credenciales, servicio `DelGrowFlow-accesos`, en partes de 1000 caracteres, por id
de acceso. Un `borrar` quita esa copia. No crea la llave del buzón: si no existe, avisa y termina. Nunca imprime ni registra credenciales ni el texto de
una excepción. **No se conecta a ninguna tarea ni `.bat`**: `herramientas/sat` corre en vivo contra producción. Activarlo es un paso aparte, al publicar.

## Interfaz

- `ClienteFormulario.vue`: sección «Portales» entre «Cumplimientos» y «Contadores», en Ajustes y en «Mi cartera», al agregar y al editar. Solo aparece
  con `edicion` en `repse` o en `efirma` del módulo `sat`, y muestra solo el bloque que corresponda.
- `ClientePortales.vue` (nuevo) y `composables/portalesCliente.js` (nuevo, o la carpeta que ya use el proyecto) con el estado, la validación y el guardado,
  comunes a los dos diálogos.
- Un acceso guardado muestra identificador, correo, quién y cuándo, y su estado con texto: «Por recoger», «Guardado en el equipo del motor», «No se pudo
  guardar: vuelve a capturarlo». Acciones: «Reemplazar» y «Quitar» (se aplica al guardar). La ayuda dice que la contraseña no se puede volver a ver.
- Contraseñas con `autocomplete="new-password"` y ojo; se vacían al cerrar. Nunca en almacenamiento del navegador ni consola.
- Todo se manda con «Guardar cambios» o «Agregar cliente». Primero el cliente y después los portales. **Si el alta sale bien y los portales fallan**, el
  diálogo queda abierto en edición de ese cliente, en «Portales», con lo pendiente y el error: reintentar nunca crea otro cliente ni repite lo ya guardado.
- Sin llave del motor (503) o sin WebCrypto se avisa y solo se bloquean los accesos; lo demás se guarda.
- «Descartar los cambios» también cuenta lo escrito en «Portales».

## Criterios de aceptación

1. Agregar y editar un cliente con REPSE, dos registros patronales y un representante, y verlo igual al volver a abrir.
2. Ni la base en claro, ni la API, ni la bitácora contienen la contraseña o el `.key` (prueba con un valor centinela).
3. Sin permiso o con un cliente ajeno: 403; la pestaña no aparece sin permiso.
4. Reemplazar mientras el motor procesa no marca como guardada la versión nueva.
5. Quien no toca «Portales» no manda ninguna petición de escritura de portales.
6. El motor abre un paquete cifrado por el código del navegador (prueba cruzada Node → Python).
7. Las vistas REPSE y Monitoreo SAT funcionan igual.

## Lo que NO entra

Entrar a cualquier portal, activar la recogida en la PC del motor, ver contraseñas guardadas, avisos de vencimiento del representante, cambios al SAT.

## Reporte (2026-12-30)

- **Revisión (Opus, con `revision-seguridad`):** CAMBIOS NECESARIOS y, tras corregir, APROBADO. Eran tres: una copia escrita a medias en la PC del motor
  no se podía borrar; el navegador no leía la «Ñ» en UTF-8 del RFC del `.cer`; un acceso ya quitado (404) atoraba el reintento. Los tres con prueba.
- **Agregado al probar:** un registro patronal «nuevo» que ya está guardado pide usar «Reemplazar»; reintentar la carga no pisa lo cambiado en el REPSE.
- **Navegador (administrador, contador y auxiliar; 1280, 768, 375 y 320 px):** alta con dos registros patronales y fallo provocado en el segundo:
  un solo cliente y al reintentar solo se mandó lo pendiente. Reemplazar, quitar, descartar y guardar sin cambios (ninguna escritura).
- **De punta a punta en local:** `recoger_accesos.py` recogió, reemplazó y borró accesos de Infonavit contra el servidor local, con servicios de prueba.
- **No probado en pantalla:** guardar el IDSE; la herramienta no permite subir un `.key`. Sus reglas y el cifrado tienen pruebas automáticas.

### Opcionales sin hacer

- Al fusionar dos clientes con representantes distintos, el conservado queda con dos y hay que quitar uno.
- Quien edita clientes en Ajustes sin llevarlos ve «Portales», pero recibe 403 al cargar o guardar.

### Para activar la recogida (al publicar)

Primero el backend (el seed crea las tablas); después llamar `recoger_accesos.py` desde `recoger_buzon.bat`, que ya define la dirección y la clave.

## Cambio del 2026-12-30: el REPSE sin «Dónde aplica»

El usuario aclaró que IMSS, Infonavit y SAT los mencionó porque de cada plataforma se sacan constancias u opiniones, no como datos del REPSE. Del REPSE
solo hace falta saber si lo requiere y poder entrar a ver el periodo de renovación. Eligió **pedir la e.firma solo si falta en Monitoreo SAT**.

- Se quitaron los ámbitos, los estados, sus rutas y su tabla (nunca se publicaron). Lo de arriba ya describe el resultado.
- Una e.firma vencida en Monitoreo SAT cuenta como faltante: se avisa la fecha y se piden los archivos.
- **Revisión (Opus):** APROBADO. Un fallo menor corregido: «Reemplazar» no abría nada si el cliente no requiere REPSE.
- **Navegador (administrador; 1280, 768, 375 y 320 px):** con y sin e.firma en Monitoreo SAT, guardar y reabrir. Solo salió el `PATCH` de «requiere».
- **Límite:** si se borra a un cliente del motor, la pantalla puede seguir diciendo que su e.firma está en Monitoreo SAT.
- En la base local queda `cliente_repse_ambitos`, vacía y sin uso.
