# Pendientes de la revisión de UI (rama `revision-ui`)

Última actualización: 2026-11-30. Revisión de UI 57–62 completa (la 61 y la 62 se cerraron en esta sesión).

## Dónde estamos

- Rama `revision-ui`, creada desde el árbol de trabajo con la 56e. Commit `6d01ec1` hecho; **sin
  push confirmado.**
- **57 aprobada** (`57-revision-ui-correcciones.md`): descarga de adjuntos por `/doc/...`, etiquetas
  de tablas en español y Direccionamiento en tú.
- **58 aprobada** (`58-revision-ui-coherencia.md`): iconos canónicos, 180/220 ms, clases táctiles y
  desbordes en 0 a los cinco anchos.
- **59 aprobada** (`59-tokens-colores-documentos.md`): `documentos.scss` y las vistas del módulo
  sin hexadecimales ni canales sueltos; el recorrido de `paletaColores` ya incluye
  `src/modulos/documentos/**`. Falta la comprobación en navegador (sin credenciales a mano).
- **61 aprobada** (`61-lienzo-compartido-y-componentes.md`): `crearLienzoFirma` y `tintaDePaleta` viven en `composables/lienzoFirma.js` y los dos lienzos de Recepción y Direccionamiento los importan; segundo dedo ignorado; `CampanaAvisos.vue` y `CasoItem.vue` con `boton-presionable`. Revisada por el orquestador; navegador pendiente.
- **62 aprobada** (`62-documentacion.md`): `DESIGN.md` y `PRODUCT.md` describen la app unida (módulos, roles, documentos, `$dg-colores`, movimiento); veredictos de 57/58 rellenados. Propuestas para `AGENTS.md` en el reporte.
- **Revisión de UI completa** (57 a 62). Solo queda la comprobación en navegador de 59, 60 y 61 (sin credenciales a mano) y el commit/push de la rama, que requieren autorización.

## 61 — Lienzo compartido y componentes pendientes (hecha)

`61-lienzo-compartido-y-componentes.md`: `crearLienzoFirma`/`tintaDePaleta` en `composables/lienzoFirma.js`;
segundo dedo ignorado; `CampanaAvisos.vue` y `CasoItem.vue` con `boton-presionable`. Aprobada por el
orquestador; navegador pendiente.

## 62 — Documentación (hecha)

`62-documentacion.md`: `DESIGN.md` y `PRODUCT.md` de la app unida; veredictos de 57/58 rellenados;
propuestas para `AGENTS.md` en el reporte. Aprobada por el orquestador.

## Pendientes sueltos

- `CampanaAvisos.vue` y `CasoItem.vue`: completados en la 61 (clase `boton-presionable` agregada; sin hex, `transition: all` ni `rgba()` sueltos). Resto de criterios ya se cumplía.
- `MaquetaLayout.vue`: ya se tocó en la revisión de UI (commit `6d01ec1`); cualquier cambio nuevo requiere aprobación.
- `CambiarContrasenaPage.vue`: tampoco muestra la pantalla de sesión cerrada (mismo caso que
  `/modulos`); hoy cae en el aviso del login. Requiere aprobación.
- Adjunto con 404 en `admin_seed`: es un desajuste de la carpeta `respaldo` en disco, no de la URL
  (rebanada 57). No tocar sin aprobación.
- `--dg-texto-oscuro` en `ModulosPage.vue`: decisión deliberada del usuario; la prueba de CSS sigue
  en rojo a propósito.
- Los 5 fallos de `node --test` (`perfilAuxiliar` ×2, `revisionUiConjunto2` ×2 y `selectorModulos`
  ×1): no se arreglan en esta rama.
- `prettier --check` global sigue en rojo por formato previo (~180 archivos).

## Puertas para cada rebanada

- Frontend: `node --test`, `npm run lint:check` (ojo: no valida formato), `npx prettier --check` de
  los archivos tocados y `npm run build`.
- Navegador con el panel visible: 1440, 1024, 768, 375 y 320 px; comprobar
  `scrollWidth - clientWidth` de la página y de la tabla.
- No usar `git stash`; no hacer commit ni push sin autorización.
