# Rebanada 67 — Entrega del trabajo al cliente con acuse firmado (propuesta)

Estado: **propuesta, pendiente de aprobación** (2026-12-03).

## Qué pidió el usuario

En Recepción de documentos falta cerrar el ciclo: cuando el contador termina el trabajo, que regrese a recepción; y cuando el cliente venga por él, generar un acuse de entrega firmado por recepción y por el cliente, guardado en la carpeta compartida (`CARPETA_ADJUNTOS`), igual que el acuse de recepción.

## Decisiones tomadas (2026-12-03)

1. **Estado nuevo** `ENTREGADO_CLIENTE` («Entregado al cliente») después de `COMPLETADO`.
2. **Regreso automático:** al marcar «Completado», el documento queda en recepción como «Por entregar al cliente». El contador no firma.
3. **Pantalla:** pestaña «Por entregar al cliente» dentro de Direccionamiento (permiso de la sección `direccionamiento`: administrador, recepcionista y sistemas con `edicion`).
4. **Quién recoge:** campo obligatorio con el nombre de quien recoge; sale bajo la firma del cliente en el acuse.

## Reglas

- `COMPLETADO → ENTREGADO_CLIENTE` solo por la entrega firmada (como `RECEPCIONADO → EN_PROCESO` solo por Direccionamiento). Desde el Dashboard no se ofrece.
- Mientras no se entregue, el contador puede seguir reabriendo un «Completado» (vuelve a «En proceso» y sale de la lista de recepción).
- `ENTREGADO_CLIENTE` es final: no cambia a ningún otro estado.
- Semáforo: «Entregado al cliente» cuenta como terminado (nunca «vencido»), igual que «Completado».

## Cambios de datos (requieren tu aprobación)

En `seed.js` (`migrarUnificacion`, repetible, no borra datos):

- `documentos.estado`: agregar `'ENTREGADO_CLIENTE'` al ENUM (CREATE y ALTER … MODIFY).
- Columnas nuevas en `documentos`:
  - `entrega_cliente_fecha DATETIME NULL`
  - `entrega_cliente_usuario_id INT NULL` (FK a `usuarios`: quién de recepción entregó)
  - `entrega_cliente_recibe VARCHAR(150) NULL` (nombre de quien recoge)
  - `firma_cliente_entrega_ruta VARCHAR(255) NULL`
  - `firma_recep_entrega_ruta VARCHAR(255) NULL`
- Historial: una fila `COMPLETADO → ENTREGADO_CLIENTE` en `documento_historial` con «Recoge: {nombre}».

## Sub-rebanadas

### 67a — Backend

- `logica/estadosDocumento.mjs` (+ copia idéntica del frontend): estado nuevo, transiciones y motivo («Este trabajo se entrega al cliente desde Direccionamiento, con las firmas»).
- `GET /doc/documentos/por-entregar-cliente` (lista de `COMPLETADO`, con mes, cliente y contador) — sección `direccionamiento`, `lectura`.
- `POST /doc/documentos/:id/entrega-cliente` `{ recibe, firmaCliente, firmaRecepcion }` — sección `direccionamiento`, `edicion`. `SELECT … FOR UPDATE`; si no está en `COMPLETADO`, 400; firmas como PNG en la carpeta del documento (`firma-cliente-entrega.png`, `firma-recepcion-entrega.png`) con `escribirFirmas`; devuelve los datos del acuse.
- Semáforo y listas que filtran por estado aceptan el nuevo.
- Pruebas: transiciones, entrega feliz, sin firmas/sin nombre (400), doble entrega (400), documento no completado (400), permisos por rol, rutas en `autorizacionMatriz.test.js`.

### 67b — Frontend

- Direccionamiento: pestaña «Por entregar al cliente» con la lista y el botón «Entregar al cliente».
- Diálogo de entrega: nombre de quien recoge, firma del cliente y firma de recepción (lienzo compartido), con `hayDatosSinGuardar`, bandera de reentrada y lectura del lienzo antes de armar los datos.
- Acuse de entrega (componente nuevo `AcuseEntregaCliente.vue`, mismo diseño que `AcuseImprimir.vue`): folio, cliente, asunto, periodo, contador que hizo el trabajo, fecha de recepción y de entrega, firmas y nombre de quien recoge. Se genera con `html2pdf.js` (import estático) y se sube como `acuse-entrega-{folio}.pdf` a la carpeta del cliente (`{clave} {razón social}/{MM MES}/`, el mes sale del periodo, con el folio al inicio del nombre), igual que el acuse de recepción. Si la subida falla, aviso con «Reintentar», sin perder el acuse.
- Dashboard y Seguimiento: estado «Entregado al cliente» en filtros, tarjetas y etiqueta; «Completado» con ayuda «Terminado, en recepción por entregar».

## Puertas

Backend `node --test --test-concurrency=1` por archivo + `verificarPruebas.js`; frontend `lint:check`, `prettier --check`, `build`, `node --test`; navegador con recepcionista, contador y administrador (`zz_test_`), a 1440/1024/768/375/320, y comprobación de que el PDF y las firmas quedan en la carpeta del cliente.

## Riesgo

Medio-alto (estado nuevo, cambio de esquema, firmas y archivos): revisión con `reviewer` (opus).
