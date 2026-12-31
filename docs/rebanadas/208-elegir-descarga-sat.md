# Rebanada 208: elegir si se descargan la constancia y la 32-D

**Fecha:** 31-12-2026. **Riesgo:** medio. **Estado:** hecha, sin publicar.

## Qué hace

En la ficha del cliente, «Portales» → «Monitoreo SAT», la pregunta «¿Descargar constancia y opinión 32-D?» Sí / No.

- Sin elegir es «Sí»: los clientes de hoy siguen igual.
- Con «No», el motor no entra al SAT con ese cliente. Su e.firma se registra igual y la usan el REPSE y la opinión del IMSS.
- La elección se conserva al reemplazar la e.firma.

## Cómo

- Tabla nueva `sat_clientes` (`cliente_id`, `descargar`); sin fila es «Sí».
- `GET/PATCH /sat/efirma/clientes/:clienteId`: sección «e.firma» en edición y cliente de la cartera.
- `GET /sat/buzon/sin-descarga` (clave del motor): los RFC en «No». Dar de baja al cliente no reactiva la descarga; otro cliente activo con el mismo RFC en «Sí», sí.
- La PC del motor guarda la lista en `sin_descarga.json`, junto a `clientes.json`: en cada vuelta del buzón, antes de registrar e.firmas (registrar una lanza la descarga), y al empezar cada corrida del SAT, porque el buzón no trabaja de noche. Sin respuesta buena se usa la lista anterior.
- Con un servidor sin esta función (2.7.0) no cambia nada.
- «Seguridad social» toma también el vencimiento de la e.firma registrada, no solo el de la última revisión del SAT.
- Al fusionar clientes gana lo elegido en el que se conserva; si hereda un «No», se avisa.

## Límites

- **Monitoreo SAT** sigue mostrando la última revisión de un cliente en «No» y lo cuenta entre los que faltan. Pendiente de decidir.
- «Ejecutar descarga» en un servidor con motor propio (local) usa la lista que haya en esa PC; no la actualiza.
