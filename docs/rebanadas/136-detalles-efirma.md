# Rebanada 136 — Detalles pendientes de la e.firma (133d / 135)

Riesgo: bajo (textos, estilos, una condición SQL y una prueba). Revisión: `reviewer-ligero`.
Aprobada por el usuario el 2026-12-21 («puedes revisar los 5 detalles menores»). Sin despliegue.

## Criterios

1. **Tarjeta «Mis solicitudes de e.firma» a 375 px** (`MonitoreoSatPage.vue`): el RFC no se parte a la mitad
   ni la etiqueta «Pendiente de registrar» se corta en pedazos. En celular (< 600 px) el botón
   «Cancelar solicitud» baja debajo del contenido en lugar de quitarle ancho. Escritorio igual que hoy.
   Sin desborde horizontal a 320, 375, 768 y 1440.
2. **Texto del diálogo** (`SolicitudEfirmaDialog.vue`): mientras se pide elegir el cliente
   (`rfcSinCliente`), el párrafo de arriba no dice «El cliente se identifica por el RFC del certificado».
   Fuera de ese caso, el texto queda igual.
3. **Regla de espacios del RFC** (`SatBuzonModel.js`): el UPDATE condicional de `clientes.rfc` considera
   vacío un RFC que solo tenga espacios, tabuladores o saltos de línea (la misma regla que
   `normalizarRfc`, `\s+`). Prueba: cliente con `rfc = '\t'` recibe el RFC en lugar de 409 «otro RFC ()».
4. **Prueba de concurrencia**: el mismo cliente recibe a la vez dos solicitudes con RFC distintos
   (`ZZT010101AA1` y `ZZT010101AA2`); solo una completa el RFC y la otra responde 409
   `CLIENTE_CON_OTRO_RFC`. Actualizar `MINIMOS` de satBuzon.
5. **Foco al error en `MotorSatDialog.vue`**: `enfocarPrimerError` llama a `focus()` del componente
   (`campoCer.value?.focus?.()`, como `SolicitudEfirmaDialog.vue`), no a `$el.focus()`, y el foco
   llega al campo `.cer`/`.key` con error.

## Reporte del implementer

Cambios:
- Criterio 3: `SatBuzonModel.js`, el UPDATE condicional usa `REGEXP_REPLACE(rfc, '[[:space:]]+', '') = ''` (misma regla que `RFC_NORMALIZADO_SQL`).
- Criterio 4: prueba nueva en `Backend/test/satBuzon.test.js` (dos solicitudes simultáneas al mismo cliente, RFC AA1 y AA2: una 201, otra 409 `CLIENTE_CON_OTRO_RFC`, RFC guardado = el de la ganadora, una sola fila). El certificado de AA2 de la prueba existente está vencido, así que se generó con openssl un `.cer` público vigente (sin llave privada) y se embebió en la prueba. `MINIMOS` de satBuzon: 56 a 58.
- Criterio 2: `SolicitudEfirmaDialog.vue`, la frase «El cliente se identifica por el RFC del certificado.» va en un `<span v-if="!rfcSinCliente">`.
- Criterio 1: `MonitoreoSatPage.vue`, el RFC va en `<span class="monitoreo-sat__solicitud-rfc">` con `white-space: nowrap`; `.monitoreo-sat__solicitud-cliente` pasa de `overflow-wrap: anywhere` a `break-word`; en `max-width: 599px` el `q-item` pasa a columna y el botón «Cancelar solicitud» baja debajo del contenido.
- Criterio 5: `MotorSatDialog.vue`, `campoCer`/`campoKey` usan `.focus?.()` (no `$el.focus`).
- Pruebas de texto nuevas: `Seguimiento-proyectos/test/satEfirmaDetalles.test.js` (3).

Rojo a verde:
- Backend: prueba «RFC solo con espacios/tabulador/saltos de línea cuenta como vacío» falló con 409 «otro RFC ()» (el `TRIM` de MariaDB solo quita espacios); verde con el cambio. La prueba de concurrencia (4) pasaba ya con el código anterior: es una guarda de regresión, no un rojo.
- Frontend: las pruebas del texto del diálogo y de la tarjeta fallaron antes de editar; la de `MotorSatDialog` ya estaba en verde porque el cambio trivial se hizo antes de escribirla.

Puertas:
- Backend `node --test --test-concurrency=1 test/satBuzon.test.js`: 58/58 verde. `verificarPruebas.js`: RESULTADO OK (139 archivos, 0 fallidas). `autorizacionMatriz` no aplica (sin rutas nuevas). 0 filas `zz_test_%` y 0 solicitudes `ZZT%` en `delgrow_merge`.
- Frontend: `lint:check` verde, `npm run build` verde, `node --test` 3569/3569 verde. `prettier --check` verde en los archivos tocados salvo `MotorSatDialog.vue`, que falla solo porque la copia de trabajo está en CRLF (el blob de HEAD sí pasa; ya era así antes del cambio, no se reformateó).
- Navegador (375/320 px): NO realizado. Los puertos 3000 y 9000 ya estaban ocupados (procesos del usuario) y no se usaron ni se pararon. Queda pendiente verificar visualmente la tarjeta a 320, 375, 768 y 1440.

## Veredicto

`reviewer-ligero`: APROBADA, sin bloqueantes. Opcionales aplicados por el orquestador: (A) la prueba del `@media` exige `flex-direction: column` dentro del bloque; (B) el `.cer` público de AA2 se regeneró con `notBefore` 2026-01-01 (antes era la hora de generación). (C) La prueba de concurrencia es guarda de regresión (ya pasaba). Puertas tras los opcionales: satBuzon 58/58, verificarPruebas OK, satEfirmaDetalles 3/3, prettier OK.

Navegador (2026-12-21, servidores del usuario 3000/9000, cuentas zz_test_ borradas después): tarjeta con un contador de prueba a 320 y 375 px en columna, RFC en una línea (17 px), «Cancelar solicitud» debajo, sin desborde; a 768 y 1440 px en fila como antes. En el diálogo del motor (administrador), «Registrar e.firma» con campos vacíos deja el foco en el campo .cer. Criterio 2 no se probó en navegador (necesita llave pública del buzón en local); lo cubre la prueba de texto.
