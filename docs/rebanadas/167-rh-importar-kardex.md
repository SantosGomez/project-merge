# Rebanada 167 — Importar el kardex de CONTPAQi

**Riesgo:** medio (escribe fecha de ingreso y vacaciones de la gente).

## Qué se pidió

Un botón para subir los kardex y llenar con ellos la información de vacaciones, en PDF y en Excel.

## Qué hace

- «Solicitud de Permisos» → Ajustes de vacaciones → Personas → **«Importar kardex»** (solo con edición en `vacaciones_ajustes`).
- Se eligen uno o varios archivos. Se leen **en el navegador**; al servidor solo van la fecha de ingreso y las vacaciones tomadas.
- Por cada kardex: propone la persona (corregible), muestra ingreso, saldo de CONTPAQi frente al del sistema, lo que entraría y lo que no con su motivo.
- Nada se guarda hasta «Guardar kardex». Subirlo dos veces no duplica. Si ya hay otra fecha de ingreso, solo se cambia al marcar la casilla.
- Si lo leído no suma el total del propio kardex, no se puede importar.

## Servidor

`POST /rh/vacaciones/empleados/:id/kardex` — `{ ensayo, reemplazar_ingreso, fecha_ingreso, registros[] }` (hasta 400). Todo en una transacción con la cuenta bloqueada; el ensayo hace lo mismo y lo deshace. 403 el propio, 404 sin módulo, 409 si el ingreso choca con lo registrado. Bitácora `rh_kardex_importado` (sin datos personales). Sin cambios de tablas.

## Decisiones

- Un lector para los dos formatos (`logica/kardexContpaqi.js`), que no depende de la columna.
- `pdfjs-dist` y `read-excel-file`, cargados solo al abrir la ventana. El proceso de pdf.js va con `?worker` porque nginx no sirve bien `.mjs`; el Excel se lee sin proceso aparte porque la política de seguridad bloquea los creados al vuelo.
- `.xls` antiguo no: se pide guardarlo como `.xlsx`.
- CONTPAQi sigue sumando los días vencidos y el sistema no: la pantalla explica esa diferencia.

## Pendiente

- **Excel sin comprobar con un archivo real de CONTPAQi** (se probó con uno inventado con el acomodo del PDF).
- Medios días: el sistema no los admite; esos renglones salen como no registrables.

## Reporte

- Servidor: 2,264 pruebas, 0 fallas. Interfaz: pruebas, lint, formato y build en verde.
- Navegador, con la política de seguridad de producción: PDF, Excel, archivo incompleto, repetido, cambio de fecha de ingreso, rechazo del servidor, 1024 y 320 px.
- Revisión independiente: dos hallazgos corregidos. Un encabezado no reconocido podía sumar los datos de una persona a la ficha de otra (ahora se bloquea) y una ficha se atascaba si fallaba el ensayo.
