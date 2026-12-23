# Rebanada 162 — Permisos: el pase se imprime y se firma a mano

Riesgo: medio (retira un paso obligatorio del servidor). Revisión: `reviewer`, junto con la 163.
Aprobada por el usuario el 2026-12-23. Reemplaza la 160 (firma dibujada) y la parte de firmas de la 161.

## Decisiones del usuario

- Se quita la firma electrónica: se pide, autoriza y aprueba sin dibujar nada.
- El permiso aprobado se imprime con las tres líneas en blanco; el papel firmado va al expediente de la persona.
- Las firmas ya guardadas no se borran.

## Servidor

1. `POST /rh/solicitudes`, `PATCH …/visto-bueno` y `PATCH …/resolver` ya no piden ni guardan `firma`; si llega, se ignora.
2. Se conserva todo lo demás de cada camino: transacciones, UPDATE condicional, 403/404/409, avisos y la copia `pase_nombre`/`pase_area`.
3. `GET /rh/solicitudes/:id/pase` sigue igual (quién la ve, 409, `no-store`), pero sin `firmas`.
4. `seed.js` deja de crear `rh_firmas`; no lleva `DROP`: donde ya existe se queda como está y nadie la lee. La migración debe
   funcionar igual con la tabla y sin ella.
5. Se retira el código que solo servía a la firma. `rh_solicitudes.usuario_id` sigue en RESTRICT.

## Pantallas

- «Pedir permiso» sin «Tu firma». «Autorizar» y «Aprobar» un permiso vuelven a la confirmación simple que hoy usan las vacaciones, con el
  mismo resumen y consecuencia. Se borran `FirmaRecuadro.vue`, `FirmarSolicitudDialog.vue` y `logica/firma.js` si nadie más los usa.
- «Ver pase» se conserva, con la hoja en pantalla. Las tres firmas (Empleado, Encargado de área, Encargado de RRHH) llevan un espacio en
  blanco de al menos 18 mm sobre la línea y debajo la constancia del sistema (solicitada el…, autorizada por… el…).
- Fuera de la hoja, un texto visible: «Descárgalo, imprímelo y fírmenlo a mano. El original va al expediente.» El botón dice «Descargar PDF».
- El PDF cabe en una hoja carta con descripción de 500 letras y reposición.

## Pruebas (rojo antes de implementar)

Pedir, autorizar y aprobar un permiso sin `firma` responde bien por cada camino (con encargado, sin él y encargado que también es RH); una `firma`
inválida se ignora; el pase no trae `firmas`; el seed corre con y sin `rh_firmas`. `rhFirmas.test.js` y `rhFirmas160.test.js` se retiran (también de
`MINIMOS`); lo que cubrían y sigue vigente (dos autorizaciones simultáneas, nada cambia tras un 409) debe quedar en otra prueba.

## Reporte (2026-12-23)

**Hecho.** `POST /rh/solicitudes`, visto bueno y resolver ya no leen `firma`. El pase no trae `firmas`. `migrarRh()` ya no crea
`rh_firmas` (sin `DROP`). Se borraron `FirmaRecuadro.vue`, `FirmarSolicitudDialog.vue` y `logica/firma.js`; «Autorizar» y «Aprobar»
vuelven a la confirmación simple. «Ver pase» deja 20 mm en blanco por firma, muestra el aviso de imprimir y firmar (fuera de la hoja) y
el botón dice «Descargar PDF».

**Decisiones.** Se quitó también la revisión previa de «ya resuelta» en `resolver` (existía solo para responder antes que la firma; el
UPDATE condicional sigue dando 409). `resolverPendiente` conserva su transacción por `pase_nombre`/`pase_area`. La zona con desplazamiento
del diálogo bajó de 70vh a 60vh: con el aviso, a 320 × 568 los botones quedaban fuera. La prueba de migración aparta `rh_firmas` con
`RENAME` (a `zz_test_rh_firmas`) y la regresa; no borra filas.

**Rojo.** `rhPapel.test.js` 8 de 8 (400 por falta de firma; el seed intentaba crear la tabla), `rhPase` 7 de 9, y las pruebas devueltas a
su versión sin firma. Frontend: 6 de 7 por aserto.

**Pruebas.** `rhFirmas.test.js` y `rhFirmas160.test.js` retiradas; nuevas `Backend/test/rhPapel.test.js` (en `MINIMOS`) y
`test/rhPapel162.test.js`.

**Navegador** (puerto 9002, API simulada, sin base): pase a 1440, 375 y 320 px sin desborde; PDF de una hoja con 500 letras y reposición,
generado desde 1440 y 375 px; confirmación simple en «Aprobar» (envía solo `decision`); «Pedir permiso» sin recuadro de firma.

**Sin probar.** Navegador contra el backend real, teléfono real, «Autorizar» del encargado en navegador (solo pruebas) e impresión en papel.

**Puertas.** Backend: `rhPapel` 8/8, `rhPase` 9/9, `rhSolicitudes` 36/36, `rhEncargado` 25/25, `rhVacaciones` 32/32;
`verificarPruebas.js` OK (151 archivos, 2188 pruebas, 0 fallas). Frontend: `node --test` 3824/3824, `lint:check`, `build` y
`prettier --check` en lo tocado, en verde.

## Cierre (orquestador, 2026-12-23)

`reviewer`: APROBADO. Navegador contra el servidor real: pedir, autorizar, aprobar y PDF de una hoja con las líneas en blanco. Sin probar: impresión en papel y teléfono real.
