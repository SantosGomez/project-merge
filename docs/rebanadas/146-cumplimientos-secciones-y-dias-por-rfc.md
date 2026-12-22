# 146 — Cumplimientos: secciones, mes anterior, días por RFC y empresas dictaminadas

- **Riesgo:** medio (columna nueva en `clientes`, cálculo de fechas y dos obligaciones retiradas)
- **Implementa:** Claude
- **Estado:** implementada, con los hallazgos del `reviewer` corregidos, sin commit

## Historia

Como contador, quiero ver las obligaciones separadas por sección, abrir el mes que toca entregar y que cada cliente traiga su fecha límite con los días adicionales de su RFC, salvo si está dictaminado.

## Decisiones (del usuario, 2026-12-22)

- Secciones: **Parte fiscal** (ISR, IVA, Retenciones, DIOT, contabilidad electrónica), **Seguro social** (Cuotas IMSS) y **Otros** (ISN).
- Se quitan «Timbrado de nómina y conciliación» y «Buzón tributario y opinión de cumplimiento».
- La pantalla abre en el **mes anterior**: en diciembre se trabaja noviembre, con fecha límite en diciembre.
- Los días adicionales salen del **sexto dígito numérico** del RFC: 1-2 = 1, 3-4 = 2, 5-6 = 3, 7-8 = 4, 9-0 = 5 días hábiles.
- Los llevan ISR, IVA, Retenciones **y DIOT**. IMSS se queda en el día 17; contabilidad electrónica e ISN siguen con captura manual.
- Las empresas dictaminadas no llevan días adicionales. Se marca con un interruptor al editar el cliente.

## Decisiones de la implementación

- Las dos obligaciones retiradas quedan con `activo = 0`, no se borran: desaparecen de la tabla, los totales, Ajustes y el CSV, y lo capturado se conserva.
- Sección, orden y regla de días por obligación viven en `Backend/src/config/obligaciones.js`, sin columnas nuevas en el catálogo.
- `clientes.dictaminada TINYINT(1) NOT NULL DEFAULT 0`. Se edita en Ajustes › Clientes y en la cartera propia.
- El cálculo por RFC reutiliza la regla de «Mis actividades» (`utils/vencimientoActividad.js`), que también salta los festivos de la LFT. Si el 17 cae en fin de semana, primero pasa al lunes y desde ahí se suman los días.
- Sin RFC válido no hay días adicionales.
- `generarCeldasDelMes` crea las celdas del mes anterior al de hoy; ya no las del mes en curso.
- Al guardar un cliente con otro RFC u otro valor de «dictaminada» se corrige la fecha de sus celdas pendientes que nadie guardó, del mes de trabajo en adelante (`models/CumplimientoFechaModel.js`). Lo guardado por una persona no se mueve, ni lo existente al cambiar el día límite en Ajustes (regla de la 121).
- La primera vez que arranca el backend, el seed suma los días por RFC a las celdas de esos meses que ya estaban creadas sin ellos.
- Al fusionar clientes repetidos, el que queda conserva la marca de dictaminada de cualquiera de los dos.
- El aviso de «Mi resumen» usa el mismo mes de trabajo: «este mes» es lo que se entrega este mes.

## Validado por el usuario (2026-12-22)

- La DIOT sí lleva los días adicionales por RFC.
- Si el 17 cae en fin de semana, pasa al siguiente día hábil y desde ahí se cuentan los días adicionales (como ya estaba).
- Límite conocido: si ese lunes es festivo, la fecha sin días adicionales no se recorre otra vez. Con el día 17 pasa por primera vez en marzo de 2029.

## Antes de publicar

- El mes por entregar pasa a ser el anterior: sus celdas se crean al abrir la pantalla, y las que ya pasaron su fecha aparecen como vencidas desde el primer día, aunque se hayan presentado sin capturarlas aquí.
