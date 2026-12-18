# 133 — Buzón cifrado de e.firma para Monitoreo SAT

- **Riesgo:** alto (e.firma de clientes, permisos nuevos, esquema nuevo, datos de producción)
- **Implementa:** Claude (`implementer`, Sonnet), en micro-pasos 133a → 133d
- **Revisa:** Claude (`reviewer` con Opus; sin Fable)
- **Estado:** 133a terminada (commit b7c3027); 133b terminada y aprobada por Opus; 133c terminada y aprobada por Opus en la vuelta 2 (tarea de Windows sin crear); 133d terminada y aprobada (Opus y, en la vuelta 2, revisión ligera). Rebanada completa y en producción desde el 2026-12-18 (versión 2.3.0, llave subida y tarea creada). Rebanada aprobada por el usuario el 2026-12-18, incluida la decisión de que la e.firma pase cifrada por producción.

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
14. `herramientas/sat/programar_buzon.ps1` + `herramientas/sat/recoger_buzon.bat`: tarea de Windows «DelGrow - Monitoreo SAT buzon» cada 5 minutos, lunes a viernes de 07:00 a 19:00, con la sesión iniciada (como las del motor). No se modifica nada dentro de `herramientas/sat/motor/`.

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
- `herramientas/sat/recoger_buzon.py`, `herramientas/sat/recoger_buzon.bat`, `herramientas/sat/programar_buzon.ps1` (nuevos), `herramientas/sat/test_recoger_buzon.py` (nuevo: pruebas del script)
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

## Reporte del implementer (133c)

1. Completada: 133c (criterios 11-14). Nunca se tocó producción (8080), ni `envio.local.cmd` (hash igual antes y después), ni `motor/`; no se registró la tarea de Windows ni el par de llaves real.
2. Archivos: `Backend/src/models/SatBuzonModel.js` (`listarPendientesParaMotor`, `registrarResultado`), `Backend/src/controllers/satBuzonController.js` (`listarPendientes`, `recibirResultado`), `Backend/src/routes/satRoutes.js`, `Backend/test/satBuzon.test.js` (32 a 41), `Backend/test/autorizacionMatriz.test.js` (2 rutas en `SIN_TOKEN`), `Backend/soporte-pruebas/verificarPruebas.js` (`MINIMOS` satBuzon 41); nuevos `herramientas/sat/recoger_buzon.py`, `recoger_buzon.bat`, `programar_buzon.ps1`, `test_recoger_buzon.py`.
3. Rojo visto: las pruebas de backend fallaron por el aserto (404 en las rutas inexistentes y evento de bitácora ausente); `nombre_cliente` ausente en pendientes. En Python, el flujo completo falló por el aserto (el registrador falso recibía otro `nombre`: un cliente `ZZT` sobrante de una corrida interrumpida ganaba por `ORDER BY activo DESC, id`); el ayudante ahora limpia `rfc ZZT%` al arrancar.
4. Puertas: satBuzon 41/41, sat 30/30, autorizacionMatriz 40/40, permisosCatalogo 14/14, permisosPorSeccion 32/32 (por archivo, `--test-concurrency=1`); `verificarPruebas.js` OK (1872 pruebas de 1730 mínimas, 0 fallidas, .js ajenos 0); Python (`.venv` del motor) 10/10, 3 corridas; frontend no tocado (no aplica); navegador no aplica.
5. Decisiones: (a) `GET /sat/buzon/pendientes` agrega `nombre_cliente` (el del catálogo), que va como `nombre` al registrador (sin él el motor usaría el nombre del certificado); (b) 400 si el cuerpo del resultado no es `{ ok: boolean, mensaje: string <= 500 }`, 404 si no existe, 409 si no está pendiente (UPDATE condicional; dos reportes simultáneos: 200 y 409); (c) bitácora `sat_efirma_recogida` (solo cantidad) y `sat_efirma_procesada` (solicitud_id, rfc, ok; sin mensaje ni contenido); (d) el Administrador de credenciales de Windows rechaza valores de mas de ~1280 caracteres: la llave privada (PEM, ~2.5 KB) se guarda en partes de 1000 caracteres (`llave-privada.0..N` + `llave-privada.partes`), servicio por omisión `DelGrowFlow-buzon`, configurable con `--servicio-llaves` o `BUZON_SERVICIO_LLAVES`; (e) al generar la llave se sube primero la pública y solo si el servidor la acepta se guarda la privada; (f) el registrador es `--registrador <script>` (por omisión `gestionar_motor.py`, que se llama con `registrar-efirma` y los datos por stdin, con `PYTHONUTF8=1`); (g) `recoger_buzon.py` lee solo del entorno; `recoger_buzon.bat` carga `envio.local.cmd` solo si `DELGROWFLOW_URL` no viene ya en el entorno; (h) errores del motor se traducen (contraseña incorrecta, llave que no es del certificado, no vigente, CSD, RFC, formato); lo desconocido da «No se pudo registrar la e.firma en el equipo del motor. Avisa a sistemas.» sin filtrar texto crudo; no se comprueba «La e.firma no es de ese RFC» porque el servidor saca el RFC del mismo `.cer` que recibe el motor (no puede diferir); (i) la prueba de flujo levanta el backend local en un puerto libre con una clave de pruebas (no lee `SAT_API_KEY`) y un ayudante Node temporal que además cifra con el WebCrypto real de Node; (j) comprobado en solo lectura con `efirma.leer_certificado` y `efirma.validar_llave` del motor real que una e.firma de prueba generada (RFC ZZT, `.key` PKCS#8 DER cifrada, `.cer` con OID 2.5.4.45, sin emisor del SAT) es aceptada, y que una contraseña distinta se rechaza. `programar_buzon.ps1`: sintaxis validada con el parser de PowerShell (0 errores), sin ejecutarlo; repite cada 5 min de 07:00 durante 12 h, lunes a viernes, con la sesion iniciada, `MultipleInstances IgnoreNew`. Para activarla: `powershell -ExecutionPolicy Bypass -File herramientas\sat\programar_buzon.ps1` (el orquestador pedirá permiso).
6. FORMATO DE CIFRADO PARA 133d (todo base64 estándar):
   - Llave pública: `GET /sat/efirma/llave-publica` da PEM SPKI RSA-3072. `crypto.subtle.importKey('spki', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])`.
   - Llave AES-256 aleatoria (`generateKey({ name: 'AES-GCM', length: 256 })`) e `iv` aleatorio de 12 bytes.
   - `paquete_cifrado` = `subtle.encrypt({ name: 'AES-GCM', iv }, aes, bytesUtf8(JSON.stringify({ key_b64, contrasena })))`, sin `additionalData`, etiqueta de 16 bytes ya al final (resultado por omisión de WebCrypto). `key_b64` = el `.key` en base64; `contrasena` = texto tal cual.
   - `llave_cifrada` = `subtle.encrypt({ name: 'RSA-OAEP' }, publica, await subtle.exportKey('raw', aes))` (SHA-256 en la importación; da 384 bytes).
   - `iv` = los 12 bytes del vector; `cer_b64` = el `.cer` en claro. Verificado: paquetes armados con el WebCrypto de Node se abren en Python.
7. Memoria: keyring de Windows no guarda mas de ~1280 caracteres por entrada (llave en partes); activar la tarea del buzon con `programar_buzon.ps1` pide permiso del usuario; `nombre_cliente` viaja en pendientes; las pruebas Python se corren con `motor\.venv\Scripts\python.exe -m unittest test_recoger_buzon -v` desde `herramientas/sat`.

## Veredicto del reviewer (133c, vuelta 1)

VEREDICTO: APROBADO (Opus). Rutas solo con `SAT_API_KEY` (sesión sin clave → 401), UPDATE condicional con 409, NULL de lo cifrado; criptografía interoperable con WebCrypto (probada con `subtle` de Node); secretos solo por stdin y nunca en salida; un registro repetido no duplica (el motor reemplaza por RFC); `programar_buzon.ps1` solo crea su tarea (no ejecutado). Puertas 1872/0 y Python 10/10; 0 filas de prueba; keyring sin entradas `DelGrowFlow`.

Opcionales: atrapar también `OSError`/`http.client.HTTPException` en `llamar` (hoy un corte de red sale como traza, sin secretos); tratar una salida del registrador que no sea objeto JSON; revisar longitudes antes de descifrar; no pasar `SAT_API_KEY` al subproceso; igualar «buzon»/«buzón» en el docstring y el criterio 14; límite de 10 min de la tarea frente a 120 s por solicitud; pruebas de: privada no guardada si el servidor rechaza la pública, aviso con 409/404 al reportar, `sat_efirma_recogida` sin contenido. Si el contador cancela mientras se procesa, la e.firma queda registrada en el motor (solo se avisa en la salida). `test_recoger_buzon.py` se agrega a los archivos autorizados (prueba del script).

La tarea programada se crea después de desplegar 133a–133d en producción (antes el script no tendría rutas a las que llamar).

## Reporte del implementer (133c, vuelta 2)

1. Completada: los 7 opcionales aprobados del veredicto de la vuelta 1. Sin tocar 8080, `envio.local.cmd` (hash igual antes y después), `.env`, `motor/`, puertos 3000/9000; `programar_buzon.ps1` no se ejecutó (solo el parser de PowerShell: 0 errores).
2. Archivos: `herramientas/sat/recoger_buzon.py`, `herramientas/sat/test_recoger_buzon.py`, `herramientas/sat/programar_buzon.ps1` (solo un comentario), `Backend/test/satBuzon.test.js` (42), `Backend/soporte-pruebas/verificarPruebas.js` (`MINIMOS` satBuzon 42), esta rebanada (criterio 14 con «buzon» y archivo autorizado).
3. Rojo visto (contra la versión anterior del script): lista/número/texto como salida del registrador daba `AttributeError: 'list' object has no attribute 'get'`; `TimeoutError`/`RemoteDisconnected` escapaban de `llamar` como traza; `descifrar_paquete` llamaba a `decrypt` con longitudes malas (3 veces); el registrador falso recibía `SAT_API_KEY`/`DELGROWFLOW_URL`; el tope daba 7 != 4 solicitudes por corrida. Las pruebas de «privada no se guarda si rechazan la pública», aviso 409/404 y bitácora `sat_efirma_recogida` sin contenido cubren comportamiento ya existente (faltaban las pruebas; pasan desde el inicio).
4. Cambios: (1) `llamar` atrapa `OSError` (incluye `TimeoutError`) y `http.client.HTTPException` como `ErrorDeRed` (sin detalle, solo el nombre de la clase); (2) salida del registrador que no sea objeto JSON, o JSON inválido = `MENSAJE_GENERICO`; (3) `llave_cifrada` 384, `iv` 12 y paquete >= 17 bytes se revisan antes de descifrar = `MENSAJE_PAQUETE`; (4) el subproceso registrador ya no recibe `SAT_API_KEY` ni `DELGROWFLOW_URL` (el registrador falso falla si las recibe); (5) docstring y criterio 14 dicen «buzon»; `test_recoger_buzon.py` agregado a archivos autorizados.
5. Punto 6 (límite de la tarea): elegí limitar el script a `MAX_POR_CORRIDA = 4` solicitudes (4 x 120 s = 8 min < 10 min de `ExecutionTimeLimit`, que no cambia); las demás se recogen 5 minutos después. Prueba incluida (con 7 pendientes procesa 4).
6. Puertas: Python `motor\.venv\Scripts\python.exe -m unittest test_recoger_buzon -v` 18/18; Backend por archivo con `--test-concurrency=1`: satBuzon 42/42, sat 30/30, autorizacionMatriz 40/40; `verificarPruebas.js` OK (1873 de 1731 mínimas, 0 fallidas, .js ajenos 0). `prettier --check` marca `satBuzon.test.js` y `verificarPruebas.js`, pero ya estaban marcados en HEAD (no es por esta vuelta; no los reformateé para no ensuciar el diff). Frontend/navegador: no aplica.
7. Limpieza: base `delgrow_merge`, 0 usuarios/clientes `zz_test_`/`ZZT%`, `sat_ajustes` vacía, keyring sin entradas `DelGrowFlow-buzon*`; no dejé procesos propios (hay procesos `node.exe` ajenos en la PC que no abrí).
8. Memoria: el script procesa máx. 4 solicitudes por corrida (tope por el límite de 10 min de la tarea); el registrador no recibe la clave de envío; `prettier --check` ya fallaba en `satBuzon.test.js` y `verificarPruebas.js` antes de 133c.

## Veredicto del reviewer (133c, vuelta 2)

VEREDICTO: APROBADO (Opus). Los 7 opcionales quedaron bien; el subproceso conserva `PATH`/`SYSTEMROOT` sin la clave; pendientes en orden de `id`, 4 por corrida (~576 al día). Puertas 1873/0 y Python 18/18; limpieza completa.

Quedan anotados (no bloquean, sin más vueltas): el peor caso teórico de tiempo (~14 min con red y motor al límite) pasa de los 10 min de la tarea, sin duplicar porque el motor reemplaza por RFC; `GET /sat/buzon/pendientes` devuelve todas aunque se procesen 4 (un `LIMIT` lo alinearía); `e.read()` dentro del `except HTTPError` podría lanzar un `OSError` no atrapado.

## Reporte del implementer (133d)

1. Completada: 133d (criterios 15-19). No se tocó el backend, 8080, `envio.local.cmd` (hash igual antes y después), el `.env` de la raíz ni `motor/`; no se ejecutó `programar_buzon.ps1`.
2. Archivos: nuevos `Seguimiento-proyectos/src/modulos/sat/logica/cifrarEfirma.js`, `logica/solicitudesEfirma.js`, `components/SolicitudEfirmaDialog.vue`, `test/satCifrarEfirma.test.js` (7), `test/satSolicitudesEfirma.test.js` (8); modificados `src/services/satService.js` (llave pública, crear, listar y cancelar) y `pages/MonitoreoSatPage.vue` (solo la tarjeta con botón y lista, y su lógica).
3. Rojo visto: `cifrarEfirma` con un esqueleto que lanzaba «pendiente» (las 6 pruebas de cifrado fallaron por el aserto) y las de etiquetas/servicio fallaron por módulo inexistente. Las del servicio pasaron en cuanto existió el código (no tenían otro rojo posible).
4. Puertas (frontend): `npm run lint:check` OK (eslint 0), `node --test` 3560/3560, `npm run build` OK, `prettier --check` OK en los 7 archivos tocados (MotorSatDialog, leerCarpeta, urgenciaSat y VisorSatPage ya avisaban antes: son CRLF ajenos). Backend: no tocado, no aplica. Navegador (Playwright, backend 3100 y quasar 9100 propios, ya cerrados por PID): contador y administrador a 1440 y 375 px, sin desborde horizontal (scrollWidth - clientWidth = 0 y -15 con el diálogo). Probado de punta a punta: 503 sin llave (aviso y envío bloqueado) → `recoger_buzon.py` sube la llave (keyring `DelGrowFlow-buzon-pruebas`) → el contador sube la e.firma ZZT → el script recoge con registrador falso → «Registrada»; registrador falso con error → «Error: La contraseña no corresponde a la llave privada (.key)»; cancelar con confirmación «No se puede deshacer»; errores del servidor en el campo (409 pendiente duplicada, RFC que no es cliente) y contraseña vacía tras cada envío; sin `crypto.subtle` (simulado) botón deshabilitado y texto «Para registrar una e.firma abre Delgrow Flow con https»; el administrador ve «por {nombre}». Motor «no disponible» forzado en mi backend con `SAT_HERRAMIENTAS_DIR` apuntando a una carpeta inexistente (variable existente).
5. Decisiones: (a) `satService.js` vive en `src/services/` (no en `modulos/sat/services/`, que no existe); (b) la tarjeta «Mis solicitudes de e.firma» (el administrador la ve como «Solicitudes de e.firma») va fuera de la tarjeta «Cargar resultados», porque esa tarjeta exige `monitoreo` edición (el contador solo tiene lectura) y se oculta en celular; la tarjeta sale con `efirma` lectura y, si hay motor en el servidor, solo cuando hay solicitudes; (c) el botón sale con `efirma` edición y `!motorEstado.disponible`: un contador sin `monitoreo` edición no consulta el estado del motor y siempre lo ve (en local con motor también); (d) los errores 4xx del servidor van en el campo del `.cer` (el RFC sale del certificado) o del `.key` (413 o texto sobre la llave), los 5xx y de red en un aviso del diálogo; el texto es el del backend, tal cual; (e) la contraseña se borra del estado al terminar el cifrado (antes de la petición) y al cerrar; (f) el diálogo es persistente mientras envía; (g) `aBase64` se exporta de `cifrarEfirma.js` y lo reutiliza el diálogo; (h) recarga en silencio en `visibilitychange`, sin sondeo.
6. Capturas (rutas completas, en el scratchpad):
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\01_contador_1440_pagina.png (tarjeta vacía con el botón, contador)
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\02_contador_1440_503.png (503: «El equipo que descarga del SAT aún no está conectado. Avisa a sistemas.» y envío deshabilitado)
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\03_contador_1440_errores_campo.png (errores por campo)
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\04_contador_1440_formulario_lleno.png
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\05_contador_1440_pendiente.png (aviso con RFC y cliente, y «Pendiente de registrar»)
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\06_contador_1440_error_409.png y C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\07_contador_1440_error_rfc_no_cliente.png
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\08_contador_1440_registrada_y_error.png («Registrada» y «Error: …»)
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\09_contador_1440_confirmar_cancelar.png
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\10_contador_375_lista.png y C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\11_contador_375_dialogo_error.png
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\12_admin_1440_lista.png y C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\13_admin_375_lista.png (con «por …»)
   - C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\14_admin_1440_sin_https.png (sin https)
7. Limpieza: 0 filas `zz_test_%`/`ZZT%` en usuarios y clientes, `sat_solicitudes_efirma` y `sat_ajustes` vacías, keyring sin entradas `DelGrowFlow*`, servidores 3100 y 9100 cerrados, hash de `envio.local.cmd` igual (4b425702…). No toqué los puertos 3000 ni 9000.
8. Memoria: la sección de solicitudes de e.firma está en una tarjeta propia de Monitoreo SAT (no en la de «Cargar resultados»); el botón depende de `efirma` edición y de que el motor no esté disponible; el contador no consulta el estado del motor (solo `monitoreo` edición lo hace).


## Veredicto del reviewer (133d, vuelta 1)

VEREDICTO: APROBADO (Opus). Cifrado idéntico a `descifrar_paquete` de `recoger_buzon.py`; solo se envían `cer_b64`, `llave_cifrada`, `iv`, `paquete_cifrado`; contraseña borrada tras cifrar, en error y al cerrar; criterios 17 y 18 con el texto exacto; patrón de formularios en diálogo completo; colores de la paleta. Puertas: lint 0, 3560/0, build y prettier OK; 0 filas de prueba.

Decisión (c) aceptada: el contador ve «Registrar e.firma» aunque el servidor tenga motor, porque `GET /sat/motor/estado` exige `monitoreo` edición; en producción nunca hay motor, y en local solo quedaría una solicitud sin recoger que vence a los 7 días.

Opcionales: el foco tras un error no se mueve (`$el` es el `<label>` de QField; usar `.focus()`), mismo patrón ya en `MotorSatDialog.vue`; el administrador ve el botón un instante en un servidor con motor; el icono del chip de estado va pegado al texto (`q-mr-xs`); un error al cifrar muestra el aviso genérico.

## Reporte del implementer (133d, vuelta 2)

1. Completados los cuatro opcionales aprobados, solo en archivos de 133d (no se tocó `MotorSatDialog.vue`).
2. Archivos: `Seguimiento-proyectos/src/modulos/sat/logica/solicitudesEfirma.js` (`puedeRegistrarEfirma`, `MENSAJE_ERROR_CIFRADO`), `components/SolicitudEfirmaDialog.vue`, `pages/MonitoreoSatPage.vue`, `test/satSolicitudesEfirma.test.js` (+2 pruebas).
3. Rojo: las dos pruebas nuevas fallaron por import inexistente de `MENSAJE_ERROR_CIFRADO` y `puedeRegistrarEfirma`; en verde al agregarlos.
4. Cambios: (1) el foco usa `campoCer/campoKey.value?.focus?.()` (QFile expone `focus` de `use-field`); (2) el botón espera a `motorConsultado` solo si la persona tiene `monitoreo` edición (la bandera se marca al terminar la primera consulta, con éxito o error); (3) icono del chip con `q-mr-xs`; (4) el cifrado va en su propio `try`: un fallo muestra `MENSAJE_ERROR_CIFRADO` («No se pudo cifrar la e.firma en este navegador. No se envió nada. Recarga la página e inténtalo de nuevo; si sigue, avisa a sistemas.») y borra la contraseña.
5. Puertas (frontend): lint:check 0, `node --test` 3562/0, `npm run build` OK, prettier OK en los 4 archivos. Backend no tocado.
6. Navegador (Playwright, backend 3100 con `SAT_HERRAMIENTAS_DIR` inexistente y quasar 9100; administrador `zz_test_`, llave RSA de prueba generada y subida por PUT; el contador no tiene sección Monitoreo, así que se usó el administrador): foco tras enviar vacío en el .cer y luego en el .key cae dentro del q-file (antes no se movía), y en la contraseña en el input; con el estado del motor demorado 2,5 s el botón no aparece a 1,2 s y sí después; chip con margen de 4 px entre icono y texto; con llave pública inválida interceptada sale el mensaje propio. Capturas: C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\15_v2_chip.png, C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\16_v2_foco_cer.png, C:\Users\DBS-IT1\AppData\Local\Temp\claude\s\925651193646\scratchpad\efirma133d\17_v2_error_cifrado.png.
7. Limpieza: 0 filas `zz_test_%` en usuarios y clientes, `sat_solicitudes_efirma` y `sat_ajustes` vacías, servidores 3100 y 9100 cerrados por PID. No se usó 3000/9000, 8080 ni los archivos prohibidos.
8. Memoria: nada.

## Veredicto del reviewer-ligero (133d, vuelta 2)

VEREDICTO: APROBADO. Los 4 opcionales corregidos: foco con `focus()` de QField; `puedeRegistrarEfirma` espera el estado del motor y, si la consulta falla, el administrador sigue viendo el botón (`motorConsultado` en `finally`); icono del chip separado; error de cifrado propio, borra la contraseña y no envía nada. Puertas: lint 0, 3562/0, prettier OK. `MotorSatDialog.vue` y el backend sin cambios (el mismo problema de foco sigue en `MotorSatDialog.vue`).
