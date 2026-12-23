# Rebanada 163 — Permisos: áreas, encargado automático y equipos

Riesgo: medio-alto (quién autoriza, privacidad, tabla nueva). Revisión: `reviewer`. Requiere la 162.
Aprobada por el usuario el 2026-12-23, con la tabla nueva.

## Decisiones del usuario

- El encargado sale solo, en este orden: 1) el que RH elija a mano (`usuarios.encargado_id`); 2) el contador al que apoya
  (`contador_auxiliar`); 3) el encargado de su área. Los contadores y auxiliares sin área son de «Contabilidad fiscal».
- Las encargadas de área se autorizan a sí mismas y su solicitud la aprueba **un administrador** (no el resto de RH).
- RH ve todos los equipos; cada encargado, solo a su gente; cada empleado, quién es su encargado.
- Ningún nombre real va en el código ni en el seed: RH elige a los encargados en pantalla.

## Base de datos (`migrarRh()`, repetible, sin borrar datos)

Tabla `rh_areas`: `id`; `nombre` VARCHAR(80) NOT NULL UNIQUE; `encargado_id` INT NULL (FK a `usuarios`, SET NULL); `clave` VARCHAR(20) NULL UNIQUE
(`contabilidad` = área de contadores y auxiliares sin área; `sistemas` = de `usuarios_de_sistema` sin área).
Se siembran una sola vez, solo si la tabla está vacía y sin encargado: Contabilidad fiscal (`contabilidad`), Sistemas (`sistemas`), Seguro social,
Limpieza y Mantenimiento. Después, `INSERT IGNORE` de las áreas ya escritas en `usuarios.area`. `usuarios.area` sigue siendo el nombre.

## Reglas (en un solo lugar de `RhModel`, usadas por todo lo demás)

- **Área efectiva**: `usuarios.area`; si no tiene, la de la clave que le toca por rol; si no, ninguna. Es la que sale como `area` en las
  solicitudes y la que se copia en `pase_area`.
- **Encargado efectivo**: manual → si la persona es encargada de alguna área, ninguno → contador al que apoya → encargado de su área
  efectiva → ninguno. Nunca uno mismo. Si el que resulta no tiene acceso al módulo, la solicitud nueva va directo a RH (como en la 157), sin
  saltar al siguiente. Si un auxiliar tuviera varios contadores, el de menor id.
- **Requiere administrador**: quien pidió es encargada de alguna área. Se calcula al consultar, no se guarda.
- Las solicitudes ya hechas conservan su encargado copiado.

## Contrato

1. Solicitudes: agregan `requiere_administrador` (booleano). Crear copia el encargado efectivo.
2. Aprobar o rechazar en RH (`resolver`) con `requiere_administrador`: solo rol general `administrador`; a los demás, 403 en tres partes. Vale también en
   `visto-bueno`: un encargado con edición en `aprobaciones` que no sea administrador solo da el visto bueno y queda pendiente. La condición va también dentro del
   UPDATE. Nadie resuelve la propia. Los avisos de RH de estas solicitudes van solo a administradores con acceso a `aprobaciones`, y dicen
   «Falta la aprobación de un administrador».
3. `GET /rh/areas` (`vacaciones_ajustes`, lectura) → `{ areas: [{ id, nombre, clave, encargado_id, nombre_encargado, encargado_con_acceso, personas }] }`
   (`personas` = cuántas con acceso al módulo tienen esa área efectiva).
4. `POST /rh/areas` y `PATCH /rh/areas/:id` (edición), `{ nombre, encargado_id }`: nombre 1–80 recortado (400), repetido 409, encargado con acceso
   al módulo o null (400), 404. Renombrar cambia también `usuarios.area` en la misma transacción.
5. `DELETE /rh/areas/:id` (edición): 409 si tiene `clave` o si alguna cuenta la tiene escrita en `usuarios.area`.
6. `PATCH /rh/vacaciones/empleados/:id/datos`: el `area` debe existir en `rh_areas` (400) o ser null; `encargado_id` null = automático.
7. `GET /rh/vacaciones/empleados`: cada persona trae `area` (la escrita), `area_efectiva`, `encargado_id` (el manual), `encargado`
   (`{ id, nombre, origen: 'manual'|'contador'|'area', con_acceso }` o null) y `requiere_administrador`. Se retira `encargado_sugerido`.
8. `GET /rh/equipo` (`mis_solicitudes`, lectura) → `{ encargado: { nombre }|null, requiere_administrador, personas: [{ id, nombre, area }] }`: el encargado propio
   (null si no tiene acceso al módulo) y la gente cuyo encargado efectivo soy yo. Sin fechas de ingreso, saldos ni otros equipos.
9. `es_encargado` usa el encargado efectivo o tener solicitudes a su cargo.
10. Bitácora: `rh_area_creada`, `rh_area_cambiada`, `rh_area_borrada`, solo con ids. Rutas nuevas en `autorizacionMatriz.test.js`.

## Pantallas

- **Ajustes de vacaciones**: pestañas «Personas», «Equipos», «Áreas» y «Días por antigüedad».
  - Personas: la fila dice el encargado y de dónde sale («Encargado: Ana · por su contador», «· por su área», «· elegido por RH»); sin encargado, «Sin encargado»;
    en encargadas de área, «La aprueba un administrador». El diálogo elige el área de una lista y el encargado con «Automático» por omisión
    (con texto que dice quién resulta) o una persona. Se quita «Usar a {nombre}».
  - Equipos: una tarjeta por encargado con su número de personas y la lista (nombre y área); al final «Sin encargado», con aviso de que van directo a
    RH, y las encargadas de área. Buscador por persona o encargado. Sale de `GET /rh/vacaciones/empleados`. Encargado sin acceso al módulo: aviso visible.
  - Áreas: lista con encargado y número de personas; agregar, editar y borrar (con confirmación). Aviso si un área no tiene encargado o no tiene acceso.
- **Mis solicitudes**: «Tu encargado: {nombre}» (o «Tus solicitudes las aprueba un administrador», o «Tus solicitudes van directo a Recursos Humanos»).
  Quien tiene gente a cargo ve además la pestaña «Mi equipo» (`?tab=equipo`), de solo lectura.
- **Aprobaciones**: con `requiere_administrador`, quien no es administrador ve «Espera a un administrador» en vez de los botones; la ficha dice lo mismo.
- Reglas de `AGENTS.md`: Quasar, paleta, textos en tú, 44 px, diálogos con descarte, sin desborde de 1440 a 320 px, recarga silenciosa.

## Pruebas (rojo antes de implementar)

Cada origen del encargado y su prioridad; cambiar de contador cambia el encargado; sin contador → contabilidad; sin acceso → directo a RH; encargada de área con y sin
encargado manual; RH no administrador recibe 403 y administrador aprueba; administrador que es encargado de área y pide para sí; carrera en el UPDATE; privacidad
de `GET /rh/equipo`; áreas (repetida, renombrar, borrar en uso, clave); siembra repetible que no revive áreas borradas ni pisa encargados.

## Reporte (2026-12-23)

**Hecho.** Tabla `rh_areas` y su siembra; área y encargado efectivos definidos una sola vez en `RhModel`; aprobación solo de
administrador para las encargadas de área (controlador y dentro del UPDATE); `/rh/areas` (`rhAreasController.js`) y
`/rh/equipo`; pestañas «Equipos» y «Áreas» (`EquiposRh`, `AreasRh`, `AreaDialog`); «Mi equipo» y «Tu encargado» en Mis
solicitudes; textos de Aprobaciones y «Por autorizar».

**Decisiones y desviaciones del contrato.**
- `GET /rh/vacaciones/empleados` agrega `encargado_automatico` (lo que resulta sin elección manual), para que el diálogo diga
  quién es «Automático». Si se cambia el área en el diálogo y no hay contador, dice que se verá al guardar.
- Se quitó también `nombre_encargado` de esa lista: ya viene en `encargado.nombre`.
- `POST /rh/areas` responde 201 `{ mensaje }`. Editar valida el cuerpo antes que el id.
- En Aprobaciones, «Espera a un administrador» es la línea de espera de la ficha (no se repite en el lugar de los botones).
  Mientras falta el encargado dice «Espera a {nombre}».
- `/rh/equipo` y `es_encargado` cuentan solo personas con acceso al módulo. «Administrador con Aprobaciones» es nivel
  distinto de `sin_acceso`.
- El área de la persona se guarda con el nombre tal como está en `rh_areas`. Una auxiliar o contador sin área sale ahora con
  la de su rol, también en el pase (se ajustó esa prueba en `rhPase`).
- Como «requiere administrador» se calcula al consultar, quien puede editar Áreas puede quitar a una encargada y entonces RH
  ya puede aprobar su solicitud (queda en la bitácora `rh_area_cambiada`).
- Al probar en navegador, Mis solicitudes desbordaba a 320 px con tres pestañas; se corrigió.

**Rojo.** `rhAreas.test.js`: la migración (2 de 2 por aserto) y, ya con la tabla, 15 de 19 por aserto. Frontend
`rhAreas163.test.js`: 13 de 13 por aserto (con funciones vacías). Se ajustaron `rhEncargado`, `rhPase` y `rhEncargado157`
donde el contrato cambió (área de una lista, sin sugerido).

**Puertas.** Backend, por archivo: rhAreas 19/19, rhEncargado 25/25, rhPase 9/9, rhSolicitudes 36/36, rhPapel 8/8,
rhVacaciones 32/32, rhIncapacidades 24/24, rhCalendario 12/12, juntasAusencias 21/21, autorizacionMatriz 40/40.
`verificarPruebas.js`: 152 archivos, 2207 pruebas, 0 fallas. Frontend: `node --test` 3837/3837, `lint:check`, `build` y
`prettier --check` en lo tocado, en verde.

**Navegador** (puertos 3022/9022, `delgrow_merge`, cuentas `zz_test_`, sin correo): Ajustes (Personas, Equipos, Áreas, alta,
descarte y borrado de un área, diálogo de persona), Mi equipo, encargada de área que pide, Aprobaciones con RH y con
administrador; sin desborde a 1440, 1024, 768, 375 y 320 px. Al final, 0 cuentas `zz_test_` y ningún área con encargado.

**Sin probar.** Teléfono real, rama «Por autorizar» de una solicitud de encargada en navegador (con prueba automática).

**A tener presente.** `rhSolicitudes`, `rhPapel`, `rhPase` y `rhVacaciones` suponen que «Contabilidad fiscal» no tiene
encargado en `delgrow_merge`; si se le asigna uno a mano en esa base, pueden fallar.

## Cierre (orquestador, 2026-12-23)

`reviewer`: APROBADO, sin fallos que bloqueen. Se corrigieron dos observaciones: las pruebas de RH ya no dependen del encargado de «Contabilidad fiscal» de la base local, y un área que solo tienen cuentas sin acceso al módulo sí se puede borrar (se les quita). `verificarPruebas.js` OK (2207 pruebas, 0 fallas); frontend 3837/3837, lint, build y prettier en verde. Navegador con RH, administrador, encargada, contador, auxiliar con y sin contador; sin desborde a 1024, 768, 375 y 320 px. Límite aceptado por el usuario (2026-12-23), se deja así: RH sin ser administrador puede quitar a la encargada de su área y aprobarle, o ponerse de encargada de su solicitud y rechazarla.
