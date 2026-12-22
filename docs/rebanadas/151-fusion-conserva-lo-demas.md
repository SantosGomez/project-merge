# 151 — Fusionar clientes repetidos conserva lo demás ligado al cliente

- **Riesgo:** medio (script que borra clientes; sin cambios de esquema, API ni pantallas)
- **Estado:** implementada, revisada (`reviewer`) y probada; sin publicar. El script no se ha ejecutado sobre datos reales.
- Completa los pendientes de la rebanada 150, a petición del usuario (2026-12-22).

## Qué hace ahora la fusión

- **Proyectos, revisiones del SAT y solicitudes de e.firma** pasan al conservado; antes quedaban sin cliente.
- **Grupo:** el conservado hereda el grupo de la variante si no tenía. Si cada uno tiene uno distinto, queda el del conservado y se avisa como los demás datos descartados.
- **Provisional:** si la variante tenía clave, el conservado deja de ser provisional (misma regla que el catálogo).
- **Borrador de recepción:** pasa al conservado, con su clave (`c<id>`). Solo puede haber uno por cliente: si los dos tienen, queda el más reciente (decisión de implementación) y el otro sale completo en `borradoresDescartados`; la bitácora solo lleva los ids. También se cambia el id de la variante dentro de los borradores de grupo.
- **Fechas límite:** las celdas automáticas de los dos clientes se recalculan con el RFC y «dictaminada» con los que queda el conservado, con la regla de la app (`recalcularFechasDeCliente`): solo del mes de trabajo en adelante, pendientes, que nadie guardó y con la fecha que daban los datos anteriores.

## Pruebas

`Backend/test/consolidarClientesRepetidos.test.js`: 28 (mínimo de 25 a 28); las tres nuevas se vieron fallar antes del cambio.

Con esto se mueven todas las tablas con llave hacia `clientes` (revisadas en `information_schema`). Una tabla nueva con `cliente_id` debe agregarse a `moverReferencias`.

## Límite conocido

- Si los dos clientes son de grupos distintos, un borrador del grupo de la variante queda con el conservado como empresa principal, aunque no sea de ese grupo: hay que elegirla de nuevo al retomarlo. El aviso de grupo descartado no tiene prueba propia.
