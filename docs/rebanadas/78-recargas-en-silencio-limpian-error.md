# Rebanada 78 — Las recargas en silencio limpian el error de carga

Riesgo: bajo-medio (frontend). Revisión: `reviewer-ligero`.

## Problema

Las pantallas con plazos recargan en silencio en `visibilitychange` (regla de AGENTS.md). Si la carga inicial falló
(se muestra el aviso de error de carga) y después una recarga en silencio sí trae los datos, el aviso de error se
queda. Pasa en casos (`cases.refrescarEnSilencio` del store), auditorías y «Mi perfil»; revisar si hay más pantallas
con el mismo patrón (`visibilitychange`).

## Decisión del usuario (2026-12-07)

Atacarlo: cuando una recarga en silencio trae datos, se quita el aviso de error de la carga inicial.

## Diseño

- Una recarga en silencio **exitosa** limpia el estado de error de carga de esa pantalla/store.
- Una recarga en silencio **fallida** sigue sin mostrar error nuevo y sin borrar los datos que ya había (regla actual:
  «un fallo al releer no se presenta como fallo del guardado»).
- No se cambia el intervalo ni el disparador de las recargas.

## Criterios de aceptación

1. Prueba por pantalla/store: error inicial → recarga en silencio OK → sin error y con datos.
2. Recarga en silencio fallida con datos previos: datos intactos y sin aviso nuevo.
3. Puertas del frontend; comprobación en navegador simulando el fallo (p. ej. backend detenido y vuelto a arrancar).

## Reporte

- Cambios: `stores/cases.js` (`refrescarEnSilencio` pone `error = null` al traer datos), `pages/AuditoriasPage.vue`,
  `pages/AuditoriaFichaPage.vue` y `pages/ContadorAuxiliaresPage.vue` («Mi perfil»: cuenta y «Contador que apoyas»).
  Antes esas pantallas salían de la recarga en silencio si había error de carga, así que el aviso no se quitaba
  nunca; ahora la recarga corre y, si trae datos, limpia el error (y carga lo que la carga inicial no alcanzó:
  contadores asignables y fases). Una recarga fallida no muestra error nuevo ni borra datos.
- Pruebas: `test/recargaSilencioLimpiaError.test.js` (2 de store por comportamiento, 3 de páginas leyendo la fuente).
  Rojo: el store seguía con `error` y las páginas conservaban el `return` ante el error.
- Revisadas sin cambio: `counters.js` (con error no hay contadores que releer; no es el mismo patrón),
  `TableroAuditorias.vue` (sin `visibilitychange`; con error `onActivated` hace carga completa), `auxiliares.js`
  (ya limpiaba el error, rebanada 41). El resto de las pantallas con `visibilitychange` no tiene error de carga
  que se quede.
- Navegador: fallo simulado desde la página (XHR a un puerto cerrado), luego `visibilitychange`: Mis casos,
  Auditorías y Mi perfil salen del error y muestran datos; en Auditorías una recarga fallida mantuvo el error.
  La ficha de auditoría se cubre solo con la prueba de fuente (no había auditorías de prueba).
