# Rebanada 189 — Vista «REPSE» en el módulo del SAT

- **Riesgo:** alto (tabla nueva y permiso nuevo)
- **Implementa:** `implementer` (Sonnet)
- **Revisa:** `reviewer` (Opus)
- **Estado:** hecha, revisada y probada; sin publicar. Aprobada por el usuario el 2026-12-29, con las tres decisiones propuestas.

## Historia

Como contador, quiero ver qué clientes tienen su registro REPSE vigente y cuándo vence, para renovarlo a tiempo y no enterarme cuando ya lo cancelaron.

## Qué se comprobó (29 dic 2026)

- El padrón público (`https://repse.stps.gob.mx/`) acepta el RFC exacto y devuelve JSON, sin captcha ni e.firma. Se probó con RFC públicos de empresas grandes, no con clientes.
- Funciona también desde Node con `fetch`: **no hace falta el motor del SAT ni una dependencia nueva**.
- Trae folio, razón social, RFC, entidad, municipio, número de aviso, fecha de registro, vencimiento y servicios. No trae PDF.
- Un RFC inexistente devuelve una lista vacía. Si la empresa aparece sin registro vigente, el portal responde con `registro` distinto de 1; ese caso se leyó en el código del portal, no se vio en vivo.
- La vigencia es de tres años y la renovación se hace en los tres meses previos al vencimiento.

## Qué vería el usuario

Opción nueva «REPSE» en el menú del módulo, junto a «Monitoreo SAT» y «Visor de PDFs».

- **Tarjetas que filtran:** Vigentes, Por vencer, Requieren atención, Por definir.
- **Tabla:** cliente y RFC, «¿Requiere REPSE?», estado, vigencia, última consulta y acciones.
- **Detalle:** folio, aviso, entidad, servicios registrados y enlace al portal oficial.
- **Buscador** por cliente o RFC.
- En celular, tarjetas en lugar de tabla.

| Estado | Cuándo |
|---|---|
| Vigente | Vence en más de tres meses, o el padrón lo da por vigente sin fecha («Sin fecha») |
| Por vencer | Vence en tres meses o menos: ya se puede renovar |
| Vencido | La fecha guardada ya pasó |
| Sin registro vigente | Está en el padrón sin registro vigente y el portal confirma el RFC |
| No aparece | El RFC no está en el padrón |
| Sin consultar | Nunca se ha consultado |
| Sin RFC válido | El cliente no tiene RFC, es genérico o está mal escrito; no se puede consultar |

## Criterios de aceptación

1. La vista lista los clientes activos de la cartera: todos para administrador y administrativo; para el contador, los suyos y los de sus auxiliares; para el auxiliar, los suyos y los de su contador.
2. «Consultar» busca un cliente en el padrón, guarda el resultado y actualiza su fila.
3. Solo se acepta un resultado cuyo RFC sea idéntico al del cliente. La búsqueda del portal es por coincidencia parcial. Sin registro vigente el portal puede responder solo `registro: 0`, sin RFC: se muestra un error que lo explica y no se guarda nada (decidido por el usuario el 2026-12-29).
4. Si el portal falla, tarda más de 15 segundos o cambia de formato, se conserva el último resultado y se avisa. Un fallo nunca se guarda como «No aparece».
5. «¿Requiere REPSE?» admite Sí, No y Por definir. Empieza en «Por definir»; quien aparece vigente en el padrón no necesita que se marque.
6. «Requieren atención» cuenta los clientes marcados «Sí» que están vencidos, sin registro vigente o que no aparecen, y los vencidos sin marcar. Un «No» nunca alerta.
7. Si cambia el RFC del cliente, el resultado anterior deja de mostrarse y vuelve a «Sin consultar».
8. Sin permiso de edición se consulta la información guardada, pero no se ven «Consultar» ni el cambio de «¿Requiere REPSE?», y el servidor responde 403.
9. Un cliente fuera de la cartera responde 404 y no se envía su RFC al portal.
10. La vista funciona a 1440, 1024, 768, 375 y 320 px sin desborde, y el estado siempre lleva texto además del color.

## Diseño técnico

**Tabla nueva `repse_registros`**, una fila por cliente. No cambia ninguna tabla existente ni `sat_revisiones`.

| Columna | Uso |
|---|---|
| `cliente_id` | Llave primaria y foránea a `clientes` (se borra con el cliente) |
| `requiere` | `TINYINT(1) NULL`: 1 sí, 0 no, NULL por definir |
| `rfc_consultado` | Para descartar el resultado si cambia el RFC |
| `resultado` | `VARCHAR(20) NULL`: `vigente`, `sin_vigencia`, `no_aparece` |
| `folio`, `aviso`, `razon_social`, `entidad`, `municipio` | Datos del padrón |
| `fecha_registro`, `fecha_vencimiento` | `DATE` |
| `servicios` | `TEXT`, JSON con las descripciones |
| `consultado_en`, `consultado_por` | Última consulta correcta y quién la hizo |

«Por vencer» y «Vencido» se calculan al leer; no se guardan.

**Rutas** (van en `autorizacionMatriz.test.js`):

- `GET /sat/repse`: lista con el último resultado.
- `POST /sat/repse/:clienteId/consultar`: consulta el portal y guarda.
- `PATCH /sat/repse/:clienteId`: cambia `requiere`.

**Permiso:** sección nueva `repse` en el módulo `sat`. Administrador y contador, edición; administrativo y auxiliar, lectura. Depende de `monitoreo`, como `efirma`. Nadie que hoy no tenga el módulo lo recibe.

**Consulta al portal:** abre la página para obtener la sesión, busca por RFC y pide el detalle. Dirección fija en el código, una consulta a la vez, y los textos recibidos se validan y recortan antes de guardarse.

## Archivos autorizados

Nuevos:

- `Backend/src/utils/padronRepse.js`, `Backend/src/models/RepseModel.js`, `Backend/src/controllers/repseController.js`
- `Backend/test/repse.test.js`
- `Seguimiento-proyectos/src/modulos/sat/pages/RepsePage.vue`, `components/RepseDetalleDialog.vue`, `logica/estadoRepse.js`, y su prueba en `Seguimiento-proyectos/test/`

Se modifican:

- `Backend/src/utils/seed.js` (solo la tabla nueva), `Backend/src/routes/satRoutes.js`, `Backend/src/config/permisos.js`
- `Backend/src/models/SatModel.js`: solo exportar la regla de cartera para reutilizarla
- `Backend/test/autorizacionMatriz.test.js`, `Backend/soporte-pruebas/verificarPruebas.js` y las pruebas del catálogo de permisos
- `Seguimiento-proyectos/src/utils/permisosCatalogo.js`, `src/router/index.js`, `src/layouts/MaquetaLayout.vue` (menú lateral y dock) y el servicio del módulo

Fuera de esta lista, el implementer para y pregunta.

## Verificación

- Pruebas en rojo antes del cambio. Las automáticas usan respuestas simuladas; ninguna llama al portal real.
- Casos: vigente, límite exacto de tres meses, vencido, sin vigencia, no aparece, varios resultados con RFC parecido, error 500, tiempo agotado, formato inesperado, RFC cambiado, cartera de cada rol y permisos.
- Puertas completas de backend y frontend, y navegador con cada rol y cuentas `zz_test_`.
- Una consulta real, a mano, con un RFC público. Antes de publicar, confirmar que el contenedor del backend alcanza el portal.

## Lo que NO entra

- **Rebanada siguiente:** «Consultar todos», revisión semanal automática y avisos de vencimiento. Van aparte porque necesitan un proceso en segundo plano que espacie las consultas.
- IMSS, INFONAVIT, ICSOE, SISUB, revisión de proveedores, historial de consultas y exportar.

## Decisiones aprobadas

1. **Nombre.** «REPSE»; cuando entren IMSS e INFONAVIT se cambia a «REPSE y seguridad social».
2. **El contador puede consultar y marcar «¿Requiere REPSE?» en su cartera.** Auxiliar y administrativo solo ven.
3. **Envío del RFC.** Cada consulta manda el RFC del cliente al portal público de la STPS, igual que buscarlo a mano. Aceptado.

## Riesgos

- El portal no ofrece un servicio oficial para sistemas: si cambia, la consulta deja de funcionar hasta ajustarla. La vista conserva lo último guardado.
- «No aparece» no prueba por sí solo un incumplimiento: depende de si el cliente está obligado.

---

## Reporte

- **Rojo antes del cambio:** las rutas, la sección y los estados no existían. Las correcciones de la revisión también se vieron fallar primero.
- **Fuera de la lista inicial:** `Seguimiento-proyectos/src/utils/permisosUsuario.js`, solo el nombre y la ayuda de la sección en «Permisos».
- **Visto en vivo con empresas públicas:** hay registros vigentes con el vencimiento en `null`. Sin registro vigente el portal responde solo `{"success":true,"registro":0}` (se vio con un id inexistente; no se encontró una empresa real en ese caso).
- **Revisión independiente (Opus):** primera vuelta, CAMBIOS NECESARIOS: un cambio de formato en `registro` se guardaba como «Sin registro vigente» y un detalle sin RFC se aceptaba sin poder comprobarlo. Segunda vuelta, APROBADO; se aplicaron además tres de sus sugerencias.
- **Navegador:** contador, administrador, auxiliar y administrativo; 1440, 1024, 768, 375 y 320 px sin desborde ni errores de consola; consulta real con un RFC público. Datos `zz_test_` borrados.

## Preparación para publicar (29 dic 2026)

- **Fusión de clientes repetidos:** `consolidarClientesRepetidos.js` ya conserva `repse_registros` (`moverRepse`). Queda la consulta más reciente hecha con el RFC final; «¿Requiere REPSE?» es la del cliente conservado o, si está por definir, la del otro. Si las dos marcas difieren, la descartada queda en la bitácora (`requiere_repse`).
- **Portal desde producción:** consulta correcta desde el contenedor del backend con un RFC público, sin guardar nada.

## Pendiente

- Si un registro guardado como vigente se cancela y el portal no confirma el RFC, la consulta da error y la fila conserva el estado anterior: hay que comprobarlo en el portal.
- Con el portal lento y muchas consultas seguidas, las últimas pueden fallar en pantalla a los 60 s y guardarse después. Se resuelve con «Consultar todos» en segundo plano.
