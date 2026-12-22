# 150 — Fusionar clientes repetidos conserva sus cumplimientos

- **Riesgo:** medio (script que borra clientes; sin cambios de esquema, API ni pantallas)
- **Estado:** implementada, revisada (`reviewer`) y probada; sin publicar. El script no se ha ejecutado sobre datos reales.

## Defecto

`consolidarClientesRepetidos.js` no movía `cliente_obligaciones`, `cumplimientos` ni `cumplimientos_historial`: el `DELETE FROM clientes` de la variante los borraba en cascada y se perdía lo capturado. Confirmado con una prueba en rojo.

## Regla (aprobada por el usuario, 2026-12-22)

- El conservado queda con las obligaciones de los dos, sin repetir.
- Si los dos tienen la misma obligación y mes, gana la celda capturada sobre la automática. Si las dos están capturadas, queda la del conservado; si además son distintas, el script informa cuál descartó.
- Si las dos son automáticas, queda la del conservado.
- El historial de los dos se conserva siempre.

## Implementación (`moverCumplimientos`)

- **«Capturada»** es una definición técnica, no una decisión del usuario: tiene `actualizado_por`, un estado distinto de «pendiente», fecha de cumplimiento, observaciones o historial. No basta `actualizado_por`, porque queda en NULL al borrar la cuenta de quien capturó.
- El conflicto sale completo en `conflictos` del resultado (la consola lo imprime, con las observaciones). La bitácora registra `consolidar_clientes_cumplimiento_descartado` con ids, mes y estados, sin las observaciones.
- Los conflictos se conocen al aplicar; la vista previa no los muestra.
- Mover una celda no cambia su `actualizado_en`.

## Pruebas

`Backend/test/consolidarClientesRepetidos.test.js`: 25 (mínimo actualizado de 22 a 25). Sin conflicto; y con conflicto en diez meses: cada combinación de capturada y automática, capturas iguales y distintas, y capturas de una cuenta borrada.

## Pendiente

- Los demás datos ligados al cliente y las fechas límite se resolvieron en la rebanada 151.
