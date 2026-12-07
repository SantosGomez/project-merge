# 87 — Honorarios: formulario en bloques, montos con miles y cobro más seguro

- **Riesgo:** alto (fechas, montos y una validación nueva en el backend)
- **Implementa:** Claude (`implementer`, Sonnet)
- **Revisa:** Claude (`reviewer` con modelo Opus)
- **Estado:** refinada

## Historia

Como persona que registra honorarios, quiero un formulario ordenado por partes, montos legibles y que no se me pierda ni se guarde mal una fecha de cobro, para capturar rápido y sin errores.

Sale de la crítica de diseño de Honorarios (2026-12-07), punto P2 del formulario y menores del diálogo de cobro, pedidos por el usuario. **Decisión del usuario:** una fecha de cobro posterior a hoy se **rechaza**, en el frontend y también en el backend.

## Criterios de aceptación

### A. Formulario (`HonorarioFormDialog.vue`)

1. **Tres bloques con subtítulo** (encabezado de sección visible, p. ej. `h3` con la clase de subtítulo que ya use el proyecto, y separador sutil):
   - «Trabajo»: mes y año, **cliente**, concepto, caso (opcional) y **encargado** (el cliente pasa a ir antes que el encargado).
   - «Reparto»: total de honorarios, las tres participaciones y la línea de «Sin asignar».
   - «Tiempo y cobro»: horas, minutos y fecha de cobro.
   - En modo `soloTiempo` (el contador que solo captura su tiempo) se ve como hoy: lo que hoy es texto sigue siendo texto; no se agregan bloques vacíos.
   - El orden de foco de teclado sigue el orden visual. `enfocarPrimerError` sigue enfocando el primer campo con error en el nuevo orden.
2. **Textos:** la etiqueta «Honorarios total» pasa a «Total de honorarios». Cuando el reparto cuadra exacto (sin asignar = 0) la línea dice «Reparto completo»; con sobrante sigue «Sin asignar: $X» y con exceso sigue el mensaje de hoy («pasa del total por $X»).
3. **Montos con separador de miles:**
   - Al salir de un campo de monto (total y las tres participaciones), si el valor es válido se reescribe con comas de miles y dos decimales: `80000` → `80,000.00`, `1234.5` → `1,234.50`. Un valor inválido no se toca (se deja para que la validación lo marque).
   - Se aceptan al escribir tanto `80000.00` como `80,000.00`. Formato válido: dígitos, comas de miles **solo en posiciones correctas** (`80,000` sí; `8,0000` no), y hasta 2 decimales.
   - Antes de enviar a la API se manda sin comas (`"80000.00"`), igual que hoy. El backend no cambia para montos.
   - `montoACentavos` (y lo que dependa de él: sumas, «Sin asignar», `hayDatosSinGuardar`) acepta las comas. `hayDatosSinGuardar` no debe marcar cambio solo porque `80000.00` se reescribió como `80,000.00`.
   - Funciones puras en `utils/honorarios.js` con pruebas (p. ej. `formatearMontoEnCampo`, `montoParaApi`), incluidos casos límite: vacío, `0`, `.5`, `1,000,000.00`, comas mal puestas, más de 2 decimales, espacios.
4. **Fecha de cobro futura en el formulario:** si la fecha de cobro es posterior a hoy (fecha local), error de campo en tres partes, por ejemplo: «La fecha de cobro no puede ser posterior a hoy. Elige la fecha en que se cobró, hoy o antes.» (sigue la convención de `erroresCampo`/`enfocarPrimerError`). Además, el `q-date` del campo deshabilita los días futuros (`options`).

### B. Diálogo «Marcar cobrado» (`HonorarioCobroDialog.vue`)

5. **«¿Descartar los cambios?»** con el patrón de los demás diálogos (`hayDatosSinGuardar` + `:persistent` + `@shake` → confirmación), como en `HonorarioFormDialog.vue`. Hay datos sin guardar cuando la fecha escrita difiere de la que se puso al abrir (hoy).
6. **Fecha futura:** mismo error y misma restricción del `q-date` que en el criterio 4. No se envía la petición.

### C. Backend (`honorarioController.js`)

7. En alta (`POST /honorarios`) y edición (`PATCH /honorarios/:id`), una `fecha_cobro` posterior a hoy (fecha **local** del servidor, nunca `toISOString()`) responde 400 con el formato de error de campo que ya usa el controlador (`errorDeCampo('fecha_cobro', …)`, mensaje en tres partes). Hoy y fechas pasadas se siguen aceptando; `null` (quitar el cobro) también.
8. Prueba en `Backend/test/honorarios.test.js`: fecha futura → 400 en alta y en edición; hoy → 201/200. Con cuentas `zz_test_` y 0 filas `zz_test_%` al terminar.

### D. General

9. Responsivo sin desborde a 1440, 1024, 768, 375 y 320; textos en tú; colores de la paleta; sin hexadecimales sueltos.
10. No cambia nada fuera de esto (rebanadas 84-86 intactas, otras vistas, rutas, permisos).

## Archivos autorizados

- `Seguimiento-proyectos/src/components/HonorarioFormDialog.vue`
- `Seguimiento-proyectos/src/components/HonorarioCobroDialog.vue`
- `Seguimiento-proyectos/src/utils/honorarios.js`
- `Seguimiento-proyectos/test/honorariosFormulario.test.js`, `honorariosAcciones.test.js`, `honorariosVista.test.js`, `honorariosAnio.test.js` (sin aflojar lo que comprueban)
- `Backend/src/controllers/honorarioController.js` (y, si hace falta una función de fecha local, `Backend/src/utils/dateUtils.js`)
- `Backend/test/honorarios.test.js`
- este archivo (solo la sección «Reporte del implementer»)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- TDD: primero las pruebas (rojo) de las funciones puras, del backend y de los textos/patrones del diálogo.
- Fechas: contrato de AGENTS.md (`DD-MM-AAAA` en pantalla, `AAAA-MM-DD` en la API). Nunca `new Date('AAAA-MM-DD')`; usar `fechasCaso.js`/`dateUtils.js`. Comparar como texto `AAAA-MM-DD` contra la fecha local de hoy.
- Backend: correr con el directorio de trabajo en `Backend/` (comprobar que la base sea `delgrow_merge`), `node --test --test-concurrency=1 test/honorarios.test.js` y `node soporte-pruebas/verificarPruebas.js`. MariaDB de XAMPP (3306) debe responder; si no, parar y avisar. No es ruta nueva: no hace falta tocar `autorizacionMatriz.test.js`.
- Frontend: `npm run lint:check`, `npx prettier --check --end-of-line auto <archivos tocados>`, `npm run build`, `node --test`.
- Si una prueba de texto existente fija el orden viejo de los campos o «Honorarios total», ajustarla al comportamiento nuevo sin aflojarla.
- No usar `git stash`; editar `.vue` con Edit; no dejar procesos en segundo plano; no tocar `MEMORY.md`; no hacer commit. El navegador lo revisa el orquestador.
- No entra: el filtro «Encargado» con búsqueda, la tabla a 1280 px, el icono de calendario como `q-btn`, mensajes de validación de otros campos.

---

## Reporte del implementer

1. Rebanada completada: 87 completa (criterios 1-10). El navegador queda al orquestador.
2. Archivos modificados: `Backend/src/controllers/honorarioController.js`, `Backend/test/honorarios.test.js`, `Seguimiento-proyectos/src/utils/honorarios.js`, `src/components/HonorarioFormDialog.vue`, `src/components/HonorarioCobroDialog.vue`, `test/honorariosFormulario.test.js` (las otras tres pruebas autorizadas no hicieron falta).
3. Prueba en rojo y por qué falló: backend, «fecha de cobro posterior a hoy» dio 201 en vez de 400 (aserto). Frontend: las pruebas de funciones puras fallaron al no existir los exports (`formatearMontoEnCampo`, `montoParaApi`, `formularioComparable`, `fechaCobroFutura`, `diaPermitidoParaCobro`) y las de texto de los diálogos (bloques, «Total de honorarios», `@blur`, `:options`, confirmación de descarte en el cobro) fallaron por aserto.
4. Puertas: backend `honorarios.test.js` verde (45/45), `verificarPruebas.js` OK (111 archivos, 0 fallidas), 0 filas `zz_test_%` en usuarios, clientes y honorarios (base `delgrow_merge`). Frontend `lint:check` verde, `prettier --check` verde, `npm run build` verde, `node --test` 2861/0. Navegador: no aplica para mí (lo revisa el orquestador).
5. Decisiones no cubiertas: `.5` sigue siendo monto inválido (no se toca). Orden del bloque Trabajo: mes, año, cliente (ancho completo), concepto (ancho completo), caso, encargado. El subtítulo «Tiempo y cobro» no aparece en modo `soloTiempo`. Subtítulos `h3` con clase nueva `honorario-form__bloque` (borde `--dg-borde`). Mensaje futuro del backend: «La fecha de cobro es posterior a hoy sobre el campo fecha_cobro: Escribe la fecha en que se cobró, hoy o antes». `hayDatosSinGuardar` del formulario usa `formularioComparable` (montos en forma de API). El mensaje del frontend vive en `MENSAJE_FECHA_COBRO_FUTURA` (compartido por formulario y cobro).
6. Para la memoria: Honorarios rechaza fecha de cobro futura en frontend (formulario y cobro) y backend (fecha local, texto AAAA-MM-DD); los montos se capturan con comas de miles y se mandan sin ellas.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: APROBADA (reviewer, Opus). Puertas en verde: backend 45/45 y `verificarPruebas` OK (111 archivos), frontend lint, prettier, build y 2861 pruebas; 0 filas `zz_test_%`. Revisó el parser de montos (comas solo en posiciones correctas, nunca llega una coma a la API, `hayDatosSinGuardar` no cuenta el reformateo), las fechas locales en frontend y backend, y el patrón de descarte del cobro. Opcionales: una fila ya guardada con cobro futuro no deja editarse completa hasta corregir la fecha; con total 0 sale «Reparto completo»; el backend depende de `TZ` (ya en `docker-compose.yml`).

## Cierre del orquestador (2026-12-07)

- Navegador (admin_seed, fila temporal `zz_test_` ya borrada: 0 restantes):
  - 1440: bloques «Trabajo / Reparto / Tiempo y cobro», cliente antes que encargado y «Total de honorarios». Con el formulario vacío no sale ninguna línea de reparto. Al escribir `80000` y salir queda `80,000.00`, con total igual a la participación «Reparto completo», y `1234.5` → `1,234.50` con «Las participaciones pasan del total por $1,234.50…». Escape con cambios → «¿Descartar los cambios?».
  - «Marcar cobrado» con 08-12-2026 (mañana): error en el campo y el diálogo sigue abierto. El calendario apaga el 8 y el 9, y deja el 6 y el 7. Escape tras cambiar la fecha → «¿Descartar los cambios?». `PATCH` directo con fecha futura → 400.
  - 375: formulario sin desborde (ancho 327, `scrollWidth - clientWidth` = 0).
- Trampa vista: con el panel del navegador sin foco no llegan los `blur` (el monto no se reformateaba); al darle foco funcionó. No era un fallo de la app.
