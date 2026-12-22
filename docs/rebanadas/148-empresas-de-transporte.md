# 148 — Empresas de transporte: avisos y estímulos

- **Riesgo:** alto (estructura de datos y todas las consultas de Cumplimientos)
- **Estado:** implementada, revisada (`reviewer`, Opus) y probada en navegador; sin publicar

## Decisiones del usuario (2026-12-22)

- Las empresas de transporte presentan **avisos** y **estímulos**: dos columnas, en una sección nueva «Transporte».
- **Estímulos:** cada mes. **Avisos:** una vez al año, se entregan en **marzo** (periodo de febrero).
- Fecha límite: día **17, sin días adicionales por RFC**.
- Se marcan con un interruptor «Empresa de transporte» en el cliente, como «Empresa dictaminada».

## Datos (`migrarCumplimientos` en `seed.js`; repetible, sin borrar datos)

- `clientes.transporte TINYINT(1) NOT NULL DEFAULT 0` (después de `dictaminada`).
- `cumplimiento_obligaciones.mes_entrega TINYINT NULL`: NULL = cada mes; 1–12 = una vez al año, en ese mes de entrega.
- Dos obligaciones nuevas: «Estímulos de transporte» (`dia_limite` 17) y «Avisos de transporte» (`dia_limite` 17, `mes_entrega` 3). Esos valores se escriben solo al insertarlas: el seed no pisa un día que el despacho cambie en Ajustes. Se insertan cuando ya existen `dia_limite` y `mes_entrega`.
- No se marca a ningún cliente automáticamente.

## Servidor

- `config/obligaciones.js`: sección `transporte: 'Transporte'` después de Seguro social y antes de Otros; las dos obligaciones con `diasPorRfc: false`, `llevaPago: false`; primero Avisos, luego Estímulos. Exporta `OBLIGACIONES_DE_TRANSPORTE` (nombres).
- `transporte` se valida, guarda y devuelve en los mismos lugares que `dictaminada` (catálogo de Ajustes y cartera propia, alta y edición, `consolidarClientesRepetidos`).
- Al **pasar** de no a sí (o al dar de alta con sí), en la misma transacción se le agregan las dos obligaciones (`INSERT IGNORE`). Al pasar de sí a no, se le quitan esas dos de `cliente_obligaciones`; lo capturado en `cumplimientos` se conserva. Guardar sin cambiar el valor no toca sus obligaciones (el despacho pudo quitar una a mano). No toca las demás.
- **Una obligación anual solo existe en su mes.** Fuera del periodo cuyo mes siguiente es `mes_entrega`, no sale en el tablero, totales, filtros por semáforo, orden por fecha, resumen por persona, exportación CSV, aviso del inicio ni correo al cliente; no se generan sus celdas; capturarla responde igual que una no asignada y la captura masiva, igual que una obligación inválida. Una sola función arma esa condición SQL (el mes se calcula en JS como entero) y se usa en todas las consultas que unen `cumplimiento_obligaciones` con un periodo.
- `GET /cumplimientos/obligaciones` y `GET /ajustes/obligaciones` agregan `mes_entrega`.

## Pantalla

- `ClienteCatalogoDialog.vue` y `ClienteCarteraDialog.vue`: interruptor «Empresa de transporte» debajo de «Empresa dictaminada», mismo patrón. Ayuda: «Se le agregan «Estímulos de transporte», cada mes, y «Avisos de transporte», una vez al año, en marzo.»
- `CumplimientosPage.vue`: la tabla, las tarjetas y la barra masiva solo usan las obligaciones del mes que se ve (función pura en `semaforoCumplimiento.js`). La columna «Avisos de transporte» solo aparece en febrero.
- `ObligacionesClienteDialog.vue` y `AjustesObligaciones.vue`: bajo una obligación anual, el texto «Una vez al año: se entrega en marzo» (mes según `mes_entrega`).

## Reporte (2026-12-22)

- Revisión: aprobada, sin hallazgos que bloqueen.
- Corregido al probar en navegador: los encabezados de la tabla cortaban palabras en febrero (ahora llevan el mismo relleno que las celdas); la fecha del chip se partía en dos (`CumplimientoChip.vue`); y con «Seleccionar» en febrero, por debajo de 1440 px se usan tarjetas.
- Navegador (administrador y contador; 1440, 1366 y 375 px): interruptor en los dos formularios, noviembre y febrero, «Obligaciones», Ajustes y barra masiva. Sin desborde. Al apagar el interruptor se conservó lo capturado.

## Por validar o pendiente

- El despacho debe confirmar que los avisos vencen el 17 de marzo y no otro día de ese mes (se cambia en Ajustes → Obligaciones).
- Al publicar: marcar a mano las empresas de transporte. Los estímulos del mes por entregar aparecerán vencidos si ya pasó el día 17.
- Previo a esta rebanada: `consolidarClientesRepetidos` no traslada `cliente_obligaciones` ni `cumplimientos` del cliente que se borra. Resolverlo antes de volver a usarlo.
- Un cliente que solo tenga «Avisos» dirá «Sin obligaciones asignadas» fuera de febrero.
