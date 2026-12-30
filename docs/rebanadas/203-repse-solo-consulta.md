# Rebanada 203 — REPSE: vista solo de consulta

Pedida el 2026-12-30. Estado: hecha en local, sin publicar.

## Qué cambia

- La vista «REPSE» muestra **solo a los clientes marcados «Sí»** en «¿Requiere REPSE?». Son los que lee el motor. Si a un «Sí» le falta un RFC válido, sale en la vista como «Sin RFC válido» y el motor no lo lee.
- Ya no se cambia «¿Requiere REPSE?» en la vista, ni uno por uno ni en grupo. Se cambia al editar el cliente, pestaña «Portales».
- Se quedan «Consultar en el padrón» (con edición) y «Ver detalle».
- Se quita la tarjeta «Por definir».
- El servidor retira `PATCH /sat/repse` (cambio en grupo, 191). `PATCH /sat/repse/:clienteId` se conserva: lo usa «Portales».

El motor ya leía solo a los marcados «Sí»; el servidor lo comprueba al dar la lista, al consultar el padrón y al guardar. No cambió.

## Consecuencias

- Un cliente sin marcar no sale en la vista, aunque su registro esté vencido. Antes salía en «Requieren atención».
- Marcar a muchos clientes se hace uno por uno.

## Comprobado

- Pruebas en rojo y luego verdes. Navegador con administrador, contador y auxiliar en 1280, 1024, 768, 375 y 320: sin desborde ni errores de consola.
