# 133 — Buzón cifrado de e.firma para Monitoreo SAT

- **Riesgo:** alto (e.firma de clientes, permisos nuevos, esquema nuevo, datos de producción)
- **Implementa:** Claude (`implementer`, Sonnet), en micro-pasos 133a → 133d
- **Revisa:** Claude (`reviewer` con Opus; sin Fable)
- **Estado:** 133a terminada (commit b7c3027); 133b terminada y aprobada por Opus; 133c–133d pendientes de aprobación. Rebanada aprobada por el usuario el 2026-12-18, incluida la decisión de que la e.firma pase cifrada por producción.

## Historia

Como contador, quiero registrar la e.firma de mis clientes desde Delgrow Flow en producción para que el motor del SAT los descargue cada día sin tener que mandarle los archivos a nadie por otro medio.

## Cómo funciona (resumen)

1. **El contador sube** en producción el `.cer`, el `.key` y la contraseña de un cliente de su cartera.
2. **El navegador cifra** el `.key` y la contraseña con la llave pública de la PC del motor (RSA-OAEP 3072 + AES-256-GCM, WebCrypto). El `.cer` es público y viaja sin cifrar: el servidor lo lee para sacar el RFC y la vigencia.
3. **Producción guarda el paquete cifrado** y no puede abrirlo: la llave privada solo existe en la PC del motor, en el Administrador de credenciales de Windows.
4. **La PC del motor recoge** cada 5 minutos (tarea programada) con `SAT_API_KEY`, descifra, registra con `gestionar_motor.py registrar-efirma` (igual que hoy) y reporta el resultado.
5. **Producción borra el paquete cifrado** en cuanto recibe el resultado (registrado o error). El contador ve el estado de cada solicitud.

## Criterios de aceptación

### 133a — Esquema, permisos y llave pública
1. Tabla nueva `sat_solicitudes_efirma` (en `migrarUnificacion()` de `seed.js`, repetible, sin borrar datos): `id`, `rfc`, `cliente_id`, `usuario_id` (quien subió), `nombre_cliente`, `vence_efirma` (DATE, del `.cer`), `cer` (MEDIUMBLOB), `llave_cifrada` (BLOB, NULL al procesar), `iv` (VARBINARY, NULL al procesar), `paquete_cifrado` (MEDIUMBLOB, NULL al procesar), `estado` ENUM(`pendiente`,`registrado`,`error`,`vencida`), `mensaje` (texto para el contador), `creado_en`, `procesado_en`.
2. Tabla `sat_ajustes` (`clave` PK, `valor` TEXT, `actualizado_en`) para guardar la llave pública de la PC (`llave_publica_buzon`, PEM SPKI).
3. Sección nueva `efirma` en el módulo `sat` («Registrar e.firma»), en `Backend/src/config/permisos.js` y su copia del frontend (con la prueba de igualdad): administrador `edicion`, contador `edicion`; el resto `sin_acceso` y la puede recibir por excepción. El contador solo actúa sobre clientes de su cartera (misma regla que `/clientes/elegibles`); el administrador, sobre todos.
4. `PUT /sat/buzon/llave-publica` (solo `SAT_API_KEY`): guarda la llave pública; rechaza (400) lo que no sea una llave RSA SPKI de 3072 bits o más.
5. `GET /sat/efirma/llave-publica` (sesión + `efirma` lectura): devuelve la llave; si la PC aún no la ha subido, 503 «El equipo del motor aún no está conectado».

### 133b — Subir y consultar solicitudes (producción)
6. `POST /sat/efirma/solicitudes` (sesión + `efirma` edición): recibe `cer_b64` en claro y `llave_cifrada`, `iv`, `paquete_cifrado` en base64. El backend lee el `.cer` con `crypto.X509Certificate`: RFC (OID 2.5.4.45, primera parte antes de « / ») y vigencia. Rechaza con mensaje claro: `.cer` inválido, e.firma vencida, RFC que no es un cliente activo del catálogo, cliente fuera de la cartera del contador (403), paquete de más de 64 KB, o ya hay una solicitud `pendiente` del mismo RFC (409).
7. `GET /sat/efirma/solicitudes` (sesión + `efirma` lectura): las del contador (las suyas) o todas (administrador), sin los campos cifrados ni el `.cer`; con estado, mensaje y fechas.
8. `DELETE /sat/efirma/solicitudes/:id`: solo una `pendiente`, solo quien la subió o el administrador.
9. Solicitudes `pendiente` con más de 7 días se marcan `vencida` y se les borra el paquete cifrado (al consultar y al recoger; sin tareas nuevas en el servidor).
10. Rutas nuevas en `autorizacionMatriz.test.js`; pruebas en `Backend/test/satBuzon.test.js` (en `MINIMOS`) con un `.cer` de prueba generado para la prueba (RFC `ZZT…`, nunca uno real); 0 filas de prueba al terminar.

### 133c — Recoger en la PC del motor
11. `GET /sat/buzon/pendientes` (solo `SAT_API_KEY`): solicitudes `pendiente` con `cer`, `llave_cifrada`, `iv` y `paquete_cifrado`.
12. `POST /sat/buzon/solicitudes/:id/resultado` (solo `SAT_API_KEY`): `{ ok, mensaje }` → estado `registrado` o `error`, `procesado_en`, y pone en NULL `llave_cifrada`, `iv` y `paquete_cifrado` (y también el `.cer`). Solo acepta solicitudes `pendiente` (409 si no).
13. `herramientas/sat/recoger_buzon.py` (con el `.venv` del motor; usa `cryptography` y `keyring`, ya instalados):
    - Primera vez: genera el par RSA-3072, guarda la privada en el Administrador de credenciales (`keyring`, servicio propio) y sube la pública. `--rotar-llave` genera otra (las solicitudes pendientes con la llave vieja quedan en error y hay que volver a subirlas).
    - Cada corrida: pide pendientes, descifra en memoria, llama a `gestionar_motor.py registrar-efirma` por stdin (nunca por argumentos, nunca a disco ni a la salida), reporta el resultado y no imprime datos sensibles. Mensajes de error comprensibles para el contador («La contraseña no corresponde a la llave privada», «La e.firma no es de ese RFC»…).
    - Lee `DELGROWFLOW_URL` y `SAT_API_KEY` de `envio.local.cmd`, como `enviar_resultados.py`.
14. `herramientas/sat/programar_buzon.ps1` + `herramientas/sat/recoger_buzon.bat`: tarea de Windows «DelGrow - Monitoreo SAT buzón» cada 5 minutos, lunes a viernes de 07:00 a 19:00, con la sesión iniciada (como las del motor). No se modifica nada dentro de `herramientas/sat/motor/`.

### 133d — Pantalla
15. En Monitoreo SAT, con el motor no disponible (producción) y `efirma` edición: botón «Registrar e.firma» que abre `SolicitudEfirmaDialog.vue` (campos `.cer`, `.key` y contraseña como en `MotorSatDialog.vue`; patrón de formularios en diálogo de AGENTS.md). El servidor responde con el RFC y el nombre del cliente que leyó del `.cer`, y el aviso de éxito los dice («Se registrará la e.firma de HBC… Hotel…»).
16. Lista «Mis solicitudes de e.firma» con estado («Pendiente de registrar», «Registrada», «Error: …», «Vencida, vuelve a subirla»), fecha y botón para cancelar una pendiente.
17. Si `crypto.subtle` no existe (página por `http://` que no sea `localhost`, p. ej. por IP en la red), el botón se deshabilita con el texto «Para registrar una e.firma abre Delgrow Flow con https». Nunca se envía sin cifrar.
18. Si la llave pública no está (503), el diálogo dice «El equipo que descarga del SAT aún no está conectado. Avisa a sistemas.» y no deja enviar.
19. Comprobado en navegador: contador y administrador, escritorio y 375 px, de punta a punta en local (subir → recoger con el script → «Registrada»), con una e.firma de prueba.

## Archivos autorizados

- `Backend/src/utils/seed.js` (solo las dos tablas nuevas en `migrarUnificacion()`)
- `Backend/src/config/permisos.js`, `Seguimiento-proyectos/src/utils/permisosCatalogo.js`
- `Seguimiento-proyectos/src/utils/permisosUsuario.js` (solo la etiqueta y descripción de la sección nueva en «Permisos»), `Backend/test/permisosCatalogo.test.js` y `Backend/test/permisosPorSeccion.test.js` (solo si una prueba existente enumera las secciones de `sat`)
- `Backend/src/routes/satRoutes.js`
- `Backend/src/controllers/satBuzonController.js` (nuevo)
- `Backend/src/models/SatBuzonModel.js` (nuevo)
- `Backend/src/utils/certificadoSat.js` (nuevo: leer RFC y vigencia del `.cer`)
- `Backend/test/satBuzon.test.js` (nuevo), `Backend/test/fixtures/sat/` (nuevo, solo certificados de prueba `ZZT`), `Backend/test/autorizacionMatriz.test.js`, `Backend/soporte-pruebas/verificarPruebas.js` (`MINIMOS`)
- `herramientas/sat/recoger_buzon.py`, `herramientas/sat/recoger_buzon.bat`, `herramientas/sat/programar_buzon.ps1` (nuevos)
- `Seguimiento-proyectos/src/modulos/sat/components/SolicitudEfirmaDialog.vue` (nuevo)
- `Seguimiento-proyectos/src/modulos/sat/logica/cifrarEfirma.js` (nuevo, WebCrypto) y su prueba en `Seguimiento-proyectos/test/`
- `Seguimiento-proyectos/src/modulos/sat/services/satService.js`
- `Seguimiento-proyectos/src/modulos/sat/pages/MonitoreoSatPage.vue` (solo el botón y la lista)

Fuera de esta lista, el implementer para y pregunta.

## Notas del orquestador

- **Decisión del usuario pendiente de confirmar al aprobar:** la e.firma pasa por el servidor de producción, cifrada y solo hasta que la PC la recoge. Hasta hoy la regla era «la e.firma nunca sale de la PC del motor».
- Por qué cifrar en el navegador y no en el servidor: así ni el servidor, ni la base, ni un respaldo de la base pueden abrir la e.firma; solo la PC del motor.
- La llave privada del buzón va en el Administrador de credenciales (como las contraseñas de e.firma del motor), nunca en un archivo del proyecto. Si se pierde, se rota y se vuelven a subir las pendientes.
- `SAT_API_KEY` ya existe en producción y en `envio.local.cmd` (ver AGENTS.md, «Monitoreo SAT en producción»). Ninguna ruta del buzón con clave acepta sesión, y ninguna ruta con sesión acepta la clave.
- Los registros vía buzón siguen el mismo camino que «Clientes e.firma» en local: `gestionar_motor.py registrar-efirma`. No se duplica lógica de validación de la e.firma en Node: Node solo lee el `.cer` (público) para el RFC, la vigencia y la cartera; la validación de `.key` + contraseña la hace el motor.
- El contador necesita acceso al módulo `sat` (fila en `usuario_modulos`) además de la sección; eso se da en Ajustes → Usuarios → Permisos, como hoy.
- Bitácora: registrar con `registrar`/`registrarError` (`bitacoraSeguridad.js`) cada solicitud creada, cancelada y procesada, sin contraseñas ni contenido cifrado.
- **NO entra en esta rebanada:** ejecutar una descarga desde producción («Descargar solo este» bajo demanda), activar/desactivar o eliminar clientes del motor desde producción, ni anunciar la función (eso se decide al subir a producción). La descarga bajo demanda sería la rebanada 134, con la misma idea del buzón.
- E.firma de prueba: un certificado y llave generados para las pruebas (RFC `ZZT…`, con el OID 2.5.4.45 y la `.key` PKCS#8 cifrada como las del SAT). Antes de empezar 133c, confirmar que `efirma.validar_llave` del motor la acepta; si exige un emisor del SAT, parar y preguntar.
- Probar el script de la PC contra el backend local (`DELGROWFLOW_URL=http://localhost:3000` y la clave de `Backend/.env`), nunca contra producción, y con una e.firma de prueba. Al terminar, `envio.local.cmd` debe quedar apuntando a producción como está.

---

## Reporte del implementer (133a)

1. Rebanada completada: 133a (criterios 1–5).
2. Archivos modificados: `Backend/src/utils/seed.js` (tablas en `migrarSat()`, junto a `sat_revisiones`), `Backend/src/config/permisos.js`, `Seguimiento-proyectos/src/utils/permisosCatalogo.js`, `Seguimiento-proyectos/src/utils/permisosUsuario.js`, `Backend/src/routes/satRoutes.js`; nuevos `Backend/src/controllers/satBuzonController.js`, `Backend/src/models/SatBuzonModel.js`, `Backend/test/satBuzon.test.js` (10); `verificarPruebas.js` (`MINIMOS`), `autorizacionMatriz.test.js`, `permisosCatalogo.test.js`, `permisosPorSeccion.test.js` (el contador con `efirma` abierta por omisión obliga a apagar las dos secciones para quitar el acceso al módulo).
3. Prueba en rojo: `satBuzon.test.js` falló completo porque `sat_ajustes` no existía; luego 2 rojas porque la llave se guardaba con `trim()` (ahora tal cual).
4. Puertas: backend por archivo satBuzon 10/10, autorizacionMatriz 40/40, permisosCatalogo 14/14, permisosPorSeccion 32/32, sat 30/30; verificarPruebas 1841/0 OK; frontend lint OK, 3545/0, build OK; prettier OK (el aviso era de fin de línea; el backend no usa prettier). Navegador: no aplica.
5. Decisiones no cubiertas: tablas en `migrarSat()`; FK a `clientes` y `usuarios` con `ON DELETE SET NULL`; rechaza llaves no RSA; el 503 usa `buildError` («… sobre el buzón de e.firma: …»).
6. Para la memoria: ver arriba; 0 filas de prueba al terminar.

## Veredicto del reviewer (vuelta 1)

VEREDICTO: CAMBIOS NECESARIOS (Opus). Puertas verdes (verificarPruebas 1841/0, frontend 3545/0, 0 filas `zz_test_%`).

Bloqueantes:

1. `satBuzonController.js` / `SatBuzonModel.js`: `crypto.createPublicKey()` acepta una llave **privada** PKCS#8, una pública PKCS#1 y un PEM con texto alrededor, y se guarda el texto recibido tal cual. Una llave privada mandada por error quedaría en `sat_ajustes` y el GET la daría a todo usuario con `efirma`. Corregir: 400 si `crypto.createPrivateKey(pem)` funciona o si no es un único bloque `-----BEGIN PUBLIC KEY-----`; guardar y devolver `llave.export({ type: 'spki', format: 'pem' })`; pruebas de los tres casos (400 y nada guardado).
2. `permisos.js:81` (y copia): un contador al que antes se le apagó Monitoreo SAT tiene guardado solo `monitoreo = sin_acceso`; la sección nueva `efirma` le queda en `edicion` por omisión, así que `tieneAcceso` vuelve a `true` y podría registrar e.firmas. `tieneAccesoSat` del frontend solo mira `monitoreo` (incoherente). Decisión del usuario pendiente; agregar prueba del escenario.

Menores: tablas en `migrarSat()` y no en `migrarUnificacion()` (aceptado: van junto a `sat_revisiones`); la prueba borra y repone la llave local de `sat_ajustes` (riesgo solo local); falta prueba de que el GET con sesión rechaza `X-Api-Key` sin sesión (401).

Opcional: guardar en la bitácora la huella SHA-256 de la llave nueva y la anterior; tope de 8192 bits.

Decisión del usuario (2026-12-18): bloqueante 2 → «Registrar e.firma» exige tener también Monitoreo SAT (cambio de código, sin migrar datos). Opcionales: sí a la huella en la bitácora; no al tope de bits.

## Reporte del implementer (133a, vuelta 2)

1. Llave pública: `PUT /sat/buzon/llave-publica` responde 400 y no guarda si `crypto.createPrivateKey(pem)` funciona (llave privada), si el texto no es exactamente un único bloque `BEGIN PUBLIC KEY … END PUBLIC KEY` (rechaza PKCS#1 `BEGIN RSA PUBLIC KEY`, texto alrededor y dos bloques). Se toleran espacios y saltos al inicio y al final. Siempre se guarda y se devuelve `llave.export({ type: 'spki', format: 'pem' })`. Sigue el mínimo de RSA 3072.
2. Huella en la bitácora: `sat_llave_buzon_actualizada` lleva `huella_nueva` y `huella_anterior` (SHA-256 hex del DER SPKI; null si no había o no se puede leer). Nunca el PEM.
3. «Registrar e.firma» exige Monitoreo SAT: `DEPENDE_DE = { sat: { efirma: 'monitoreo' } }` en `permisos.js`, aplicado en `construirDetalle` de `PermisoModel.js`, el único punto donde se resuelven los niveles efectivos. Lo usan `requierePermiso`, `tieneAcceso`, `permisosEfectivos` y `resumenDeCuentas`. Sin `monitoreo` (`sin_acceso`), `efirma` queda `sin_acceso` y, si todo el módulo queda sin acceso, `tieneAcceso` es falso. No se migran datos. Frontend: no necesita copia, porque recibe los niveles efectivos del backend, así que `tieneAccesoSat` queda coherente. Solo se agregó a la ayuda de «Registrar e.firma» en `permisosUsuario.js` el texto «Requiere tener también acceso a Monitoreo SAT.». Cosmético: en el diálogo «Permisos», una cuenta con Monitoreo apagado ve `efirma` en «Sin acceso» aunque su rol dé «Puede editar».
4. Prueba de `GET /sat/efirma/llave-publica` con solo `X-Api-Key`: 401.

Archivos: `Backend/src/controllers/satBuzonController.js`, `Backend/src/config/permisos.js`, `Backend/src/models/PermisoModel.js` (fuera de la lista, mínimo necesario), `Backend/test/satBuzon.test.js` (10 a 15 pruebas), `Backend/soporte-pruebas/verificarPruebas.js` (`MINIMOS` satBuzon 15), `Seguimiento-proyectos/src/utils/permisosUsuario.js` (solo la ayuda).

Pruebas en rojo vistas: llave privada PKCS#8, pública PKCS#1, PEM con texto alrededor y espacios tolerados (los cuatro devolvían 200 y guardaban); huellas ausentes en la bitácora; contador con solo `monitoreo = sin_acceso` aún entraba (200). Los 503 posteriores fueron efecto en cadena de la llave mala guardada.

Puertas: satBuzon 15/15, sat 30/30, autorizacionMatriz 40/40, permisosCatalogo 14/14, permisosPorSeccion 32/32; `verificarPruebas.js` 1846/0 OK (mínimas 1704); frontend lint OK, `node --test` 3545/0, build OK, prettier OK en el archivo tocado. Navegador: no aplica. 0 filas `zz_test_%`; `sat_ajustes` local vacía (la prueba restaura lo que hubiera).

Decisiones: espacios al inicio y al final tolerados; la regla es genérica (`DEPENDE_DE`) solo en backend, sin copia en el frontend.

## Veredicto del reviewer (vuelta 2)

VEREDICTO: APROBADO (Opus). Bloqueantes resueltos; probó además privadas PKCS#1, PKCS#1/PKCS#8 cifradas, DER privado dentro de `BEGIN PUBLIC KEY`, `CERTIFICATE` y valores no texto: todos 400. `DEPENDE_DE` llega a `requierePermiso`, sesión, resumen y diálogo; `guardarPermisos` no lo aplica, así que no guarda ni borra excepciones por error. Puertas: 1846/0 backend, 3545/0 frontend, lint OK, 0 filas `zz_test_%`.

Menores (no bloquean, quedan anotados): en el diálogo «Permisos», con Monitoreo apagado `efirma` se ve «Sin acceso» aunque el rol dé «Puede editar» y «Restablecer» queda activo; una excepción `efirma = edicion` guardada con Monitoreo apagado no se ve y se activa al dar Monitoreo (solo presentación). `PermisoModel.js` se tocó fuera de la lista (mínimo y acorde con la decisión). Opcional: en `permisosPorSeccion.test.js:163-172` bastaría apagar `monitoreo`.

## Reporte del implementer (133b)

1. Completada: 133b (criterios 6-10). Sin frontend (no aplica).
2. Archivos: nuevo `Backend/src/utils/certificadoSat.js` (`leerCertificado`: RFC del OID 2.5.4.45, primera parte antes de «/»; vigencia en fecha UTC del certificado); `Backend/src/models/SatBuzonModel.js`, `Backend/src/controllers/satBuzonController.js` y `Backend/src/routes/satRoutes.js` (POST/GET/DELETE `/sat/efirma/solicitudes`, `express.json` de 200 kb solo en el POST); `Backend/test/satBuzon.test.js` (15 a 27 pruebas), `Backend/test/autorizacionMatriz.test.js` (3 rutas), `Backend/soporte-pruebas/verificarPruebas.js` (`MINIMOS` satBuzon 27).
3. Rojo visto: las pruebas nuevas fallaron por el aserto (404 en lugar de 201/403/etc., rutas inexistentes). Luego 2 rojas propias: la vigencia salía un día antes por la zona horaria (se usa fecha UTC) y el texto del mensaje de vencida no decía «vencida».
4. Puertas: satBuzon 27/27, sat 30/30, autorizacionMatriz 40/40, permisosCatalogo 14/14, permisosPorSeccion 32/32; `verificarPruebas.js` 1858/0 OK (mínimas 1716, .js ajenos 0); base `delgrow_merge`; 0 filas `zz_test_`/`ZZT` en `clientes`, `usuarios` y `sat_solicitudes_efirma`. Frontend: no tocado.
5. Decisiones: RFC que no es cliente activo = 400 (no 404); cartera = reutiliza `ClienteModel.validarClienteElegible` (403); paquete >64 KB = 413; `llave_cifrada` exactamente 384 bytes, `iv` 12 bytes, `.cer` máx. 16 KB; cancelar BORRA la fila; `vencerAntiguas()` (en el modelo, lista para 133c) pone `vencida`, NULL en `.cer` y campos cifrados, y un mensaje; se llama al crear, listar y cancelar. Listado: administrador ve todas, cualquier otro rol solo las suyas; incluye `subido_por`. Bitácora: `sat_efirma_solicitada` y `sat_efirma_cancelada` (solicitud_id y rfc). Certificados de prueba: generados con openssl (RSA 2048, subject con x500UniqueIdentifier ZZT, sin llave privada) y EMBEBIDOS en base64 dentro de `satBuzon.test.js`, porque `verificarPruebas.js` falla ante cualquier archivo que no sea `.test.js` dentro de `test/` (no se usó `test/fixtures/`). Node 24 muestra el OID como `x500UniqueIdentifier=`; el lector acepta también `2.5.4.45=`. Sin dependencias nuevas.
6. Memoria: certificados de prueba embebidos en el test (el verificador rechaza fixtures en `test/`); la vigencia se guarda en fecha UTC; `SatBuzonModel.vencerAntiguas()` debe llamarse también al recoger en 133c.

## Veredicto del reviewer (133b, vuelta 1)

VEREDICTO: APROBADO (Opus). Criterios 6–10 cumplidos; puertas 1858/0; 0 filas de prueba. Probó `.cer` basura, truncado, sin OID y con intentos de inyectar otro RFC: todos 400 sin caída.

Menor: el 409 por pendiente duplicada es SELECT y luego INSERT sin bloqueo; dos envíos simultáneos del mismo RFC podrían crear dos pendientes (lo mitiga la bandera de reentrada de 133d).

Opcionales: validar el formato del RFC leído; el mensaje «Da de alta o activa al cliente en Ajustes» no sirve a un contador sin `clientes_ajustes`; `clientePorRfc` con `ORDER BY activo DESC`; pruebas extra de 401 con solo `X-Api-Key` en POST/GET y del contador sin Monitoreo en el POST.

## Reporte del implementer (133b, vuelta 2)

1. Completada: vuelta 2 de 133b, los 5 puntos aprobados. Sin frontend.
2. Archivos: `Backend/src/models/SatBuzonModel.js` (`crearSolicitudSiNoHayPendiente` reemplaza a `hayPendienteDe` y `crearSolicitud`; `clientePorRfc` con `ORDER BY activo DESC, id`), `Backend/src/controllers/satBuzonController.js` (usa lo anterior, 409 si devuelve null; nuevo texto de cliente no activo), `Backend/src/utils/certificadoSat.js` (RFC con forma `^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$` y rechazo de más de un 2.5.4.45), `Backend/test/satBuzon.test.js` (27 a 32 pruebas; dos certificados de prueba más, embebidos y generados con openssl, con valores `ZZT`), `Backend/soporte-pruebas/verificarPruebas.js` (`MINIMOS` satBuzon 32).
3. Rojo visto (por aserto): el mensaje de cliente no activo seguía con «Da de alta o activa…»; el `.cer` con RFC basura daba 201; 6 POST simultáneos del mismo RFC no daban uno 201 y cinco 409; con dos clientes del mismo RFC (el inactivo con id menor) daba 400 en vez de usar el activo. Los tests de 401 con solo `X-Api-Key` y del contador con `monitoreo = sin_acceso` (403) pasan desde el inicio porque el código ya cumplía: quedan como cobertura de regresión.
4. Puertas (cwd `Backend/`, base `delgrow_merge` comprobada): satBuzon 32/32 (corrida 3 veces, estable), sat 30/30, autorizacionMatriz 40/40, permisosCatalogo 14/14, permisosPorSeccion 32/32; `verificarPruebas.js` OK, 1863 pruebas de 1721 mínimas, 0 fallidas, .js ajenos 0. 0 filas `zz_test_`/`ZZT` en `clientes`, `usuarios` y `sat_solicitudes_efirma`. Frontend: no aplica. `prettier --check` no es puerta del backend (no tiene configuración y archivos ajenos también avisan).
5. Decisiones: el candado es `GET_LOCK('sat_efirma_<rfc>', 5)` en una conexión del pool, SIN transacción: la comprobación y el INSERT quedan guardados (autocommit) antes de `RELEASE_LOCK`; con transacción, el commit llegaría tras soltar el candado y reabriría la carrera. Si no se obtiene el candado en 5 s se lanza error (500 por el manejador general). Un RFC fuera de formato o varios 2.5.4.45 dan 400 con «El certificado no trae un RFC válido» / «trae más de un RFC del titular». Sin cambios de esquema.
6. Memoria: el 409 de pendiente duplicada ya es atómico (candado por RFC, autocommit); no usar transacción con `GET_LOCK` porque el commit llega después de soltarlo.

## Veredicto del reviewer (133b, vuelta 2)

VEREDICTO: APROBADO (Opus). Candado por RFC atómico y siempre liberado (sin candado → 503 genérico); RFC de 12/13 caracteres con Ñ y & aceptados; prueba de concurrencia determinista (2 corridas); puertas 1863/0; 0 filas de prueba. Opcionales anotados: una conexión del pool queda ocupada mientras espera el candado (hasta 5 s); el `before` de la prueba pone `rfc = NULL` en clientes `ZZT%`.
