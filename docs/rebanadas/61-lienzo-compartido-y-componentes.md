# 61 — Lienzo de firma compartido y componentes pendientes

- **Riesgo:** medio (toca Recepción, que ya funciona y se probó en navegador)
- **Implementa:** opencode (DeepSeek V4.1 Flash Free), con TDD
- **Revisa:** orquestador (el reviewer independiente sigue sin cupo del proveedor)
- **Estado:** aprobada (2026-11-30, revisada por el orquestador; el reviewer independiente sigue sin cupo del proveedor). Navegador pendiente.ón hecha por el orquestador (el reviewer
  independiente sigue sin cupo del proveedor). Navegador pendiente

## Alcance aprobado por el usuario (2026-11-30)

La 61 del plan estaba reservada a «lo que salga de tablas y formularios» y no tenía alcance
escrito. El usuario aprobó el alcance que ya estaba registrado como observación de la 60:

1. Quitar la duplicación del lienzo de firma: `crearLienzo` y `tintaInstitucional` viven hoy
   copiados en `IndexPage.vue` (Recepción) y `DireccionamientoPage.vue`.
2. Ignorar el segundo dedo en el lienzo (`isPrimary`), opcional que quedó pendiente en la 49.
3. Revisar `CampanaAvisos.vue` y `CasoItem.vue` (excluidos de la 58 por acuerdo) con el resto de
   criterios de la revisión UI.

## Criterios de aceptación

1. `composables/lienzoFirma.js` exporta la fábrica `crearLienzoFirma` con la lógica que hoy está
   duplicada: medidas con `devicePixelRatio`, `ResizeObserver`, trazos en coordenadas CSS,
   repintado al cambiar de tamaño, punto en un toque, puntero capturado y `limpiar`. Recibe los
   refs, `alDibujar` y la función de tinta, además de `Observador`/`leerDpr` inyectables para
   poder probarla con dobles en `node --test`.
2. `isPrimary`: el lienzo ignora punteros no primarios de tipo táctil/lápiz (el segundo dedo no
   escribe). El ratón sigue funcionando igual.
3. `IndexPage.vue` y `DireccionamientoPage.vue` importan `crearLienzoFirma` y `tintaDePaleta` y ya
   no definen su propio `crearLienzo` ni leen `--q-primary` a mano. El comportamiento visible no
   cambia: mismos eventos del template, mismas firmas en base64 y misma limpieza.
4. `CampanaAvisos.vue` y `CasoItem.vue` quedan con los criterios de la 58 que les falten
   (`boton-presionable`, tooltips duplicados, tokenización), sin cambiar su comportamiento.
5. Las pruebas existentes que miraban estos detalles en las vistas se mueven al módulo con
   pruebas reales de la fábrica (no basta con mover texto); el template de cada vista sigue
   exigiendo eventos pointer y ausencia de `mouse*`/`touch*`.
6. Sin cambios de backend, rutas ni permisos. No se relajan aserciones ni se tocan los 5 fallos
   preexistentes.

## Archivos autorizados

- `Seguimiento-proyectos/src/modulos/documentos/composables/lienzoFirma.js`
- `Seguimiento-proyectos/src/modulos/documentos/composables/lienzoFirma.test.js`
- `Seguimiento-proyectos/src/modulos/documentos/pages/IndexPage.vue`
- `Seguimiento-proyectos/src/modulos/documentos/pages/IndexPage.firmas.test.js`
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.vue`
- `Seguimiento-proyectos/src/modulos/documentos/pages/DireccionamientoPage.test.js`
- `Seguimiento-proyectos/src/components/CampanaAvisos.vue`
- `Seguimiento-proyectos/src/components/CasoItem.vue`
- `Seguimiento-proyectos/test/*.test.js` (solo pruebas nuevas o ajuste de las que miran estos
  archivos)
- `docs/rebanadas/61-lienzo-compartido-y-componentes.md`
- `docs/rebanadas/pendientes-revision-ui.md`
- `MEMORY.md` (solo el orquestador)

Fuera de esta lista, el implementer para y pregunta.

## Reporte

### Qué se hizo

- `composables/lienzoFirma.js` ahora exporta `crearLienzoFirma` (la fábrica del lienzo) y
  `tintaDePaleta` (lectura de la tinta). La fábrica recibe `canvas` y `vacia` (refs), `tinta`,
  `alDibujar` y, opcionalmente, `Observador` y `leerDpr` para las pruebas. Incluye el punto de un
  toque, el repintado al redimensionar y el `limpiar`.
- **Segundo dedo:** `empezar` ignora los punteros no primarios que no son ratón (`isPrimary ===
  false`), así que el segundo dedo ya no escribe. El botón derecho sigue ignorado.
- `IndexPage.vue` y `DireccionamientoPage.vue` ya no tienen su copia de `crearLienzo` ni leen
  `--q-primary` a mano: importan `crearLienzoFirma` y `tintaDePaleta` y les pasan
  `tinta: tintaInstitucional`. El comportamiento visible no cambia (mismos eventos del template,
  mismas firmas en base64, misma limpieza); en Direccionamiento se conserva `alDibujar` para quitar
  el error de campo.
- `CampanaAvisos.vue` y `CasoItem.vue`: se les agregó `boton-presionable` al botón de la campana y
  a la estrella de «Importante». No tenían hexadecimales, `transition: all` ni `rgba()` sueltos; el
  resto de criterios (tokens, `control-touch`, tooltips, 180 ms) ya se cumplía.

### Pruebas nuevas (rojo antes del cambio)

- `composables/lienzoFirma.test.js`: de 3 a 11 pruebas. La fábrica se prueba **con dobles**
  (canvas, contexto y `ResizeObserver` falsos): mide con `devicePixelRatio`, se re-mide al cambiar
  el tamaño repintando lo ya firmado, no falla sin canvas, deja punto en un toque, ignora el segundo
  dedo y el botón derecho, cierra el trazo, limpia, y `tintaDePaleta` cae en `--dg-texto` cuando no
  hay `--q-primary`. Antes del cambio, el archivo no importaba estas funciones y fallaba.
- `IndexPage.firmas.test.js`: los oráculos de la 49 se movieron con el código: la vista ya no
  repite `getContext`/`ResizeObserver`/`medidasDelLienzo`; ahora se exige que use **dos veces** la
  fábrica, que le pase la tinta de la paleta y que suelte los observadores. El template sigue
  exigiendo eventos pointer y nada de `mouse*`/`touch*`.
- `DireccionamientoPage.test.js`: igual, el oráculo de la 60 exige la fábrica compartida y que no
  vuelva a aparecer `const crearLienzo`.
- `test/revisionUi61.test.js` (nuevo): exige `control-touch boton-presionable` en la campana y en la
  estrella, y que ninguno de los dos tenga hex, `transition: all` ni `rgba()` numéricos. La estrella
  falló antes de agregarle la clase.

### Puertas

- `node --test`: **2358 pruebas, 2353 pasan, 5 fallos** preexistentes (`perfilAuxiliar` ×2,
  `revisionUiConjunto2` ×2, `selectorModulos` ×1).
- ESLint: verde en los 9 archivos tocados. Prettier: verde en todos salvo `CasoItem.vue`, que ya
  estaba rojo en `HEAD` antes de esta rebanada (no se reformateó deuda previa).
- `npm run build`: **Build succeeded** (exit 0).

### Pendiente

- Comprobación en navegador de que la firma sigue igual en Recepción y Direccionamiento (ratón,
  dedo y giro de pantalla). Sin credenciales de prueba a mano.
- El reviewer independiente no pudo correr por límite del proveedor; la revisión la hizo el
  orquestador.
