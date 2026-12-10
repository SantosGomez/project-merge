# Rebanada 102 — «Vincular clientes» con cuadrícula de tarjetas (como el modal de Recepción)

Riesgo: bajo-medio (interfaz nueva sobre un endpoint de solo lectura). Revisión: `reviewer-ligero`.
Estado: **aprobada e implementada (2026-12-09); revisión aplicada (texto de «sin resultados» con una letra y tooltip de tarjetas retirado).**

## Punto de partida

- `VincularClientesDialog.vue` (Mi perfil → «Mi cartera de clientes» → «Vincular clientes») pide a
  `GET /clientes/catalogo` solo 25 clientes (`limite: 25`, tope del backend 50) y obliga a escribir para ver más. Por eso
  «solo muestra unos cuantos».
- El selector de Recepción (`modulos/documentos/components/SelectorClienteDialogo.vue`) carga todo el catálogo, lo filtra
  en pantalla por clave, razón social o RFC y lo pinta en tarjetas de 20 por página, con contador y pantalla completa en celular.

## Decisiones del usuario (2026-12-09)

- Que el modal de vincular sea como el de Recepción: más intuitivo y mejor UX.
- Componente propio en `components/` con el mismo aspecto (no se reutiliza ni se toca el de documentos).

## Diseño

- **Backend**: `GET /clientes/catalogo` devuelve además `rfc` y acepta `todos=1`: sin límite, todos los clientes activos
  (con `q` filtra igual que hoy). Sin `todos`, el comportamiento actual no cambia (límite 25 por omisión, máximo 50).
  Sigue siendo solo lectura y con la misma autorización que hoy.
- **Frontend**: `VincularClientesDialog.vue` se rehace: al abrir carga todo el catálogo una vez (más la cartera para marcar
  «Ya en tu cartera») y filtra en pantalla con `filtrarOpcionesClientes` / `paginarClientes` / `textoRfc`
  (`modulos/documentos/composables/clientesVista.js`, solo se importan). Cuadrícula de tarjetas (4 columnas en escritorio,
  3, 2 y 1 en móvil, donde el modal es `maximized`), 20 por página, «Mostrando 1–20 de N clientes».
- **Selección múltiple**: la tarjeta se marca/desmarca (`aria-pressed`, icono de palomita y borde), la selección se
  conserva entre búsquedas y páginas, las tarjetas ya vinculadas salen deshabilitadas con «Ya en tu cartera». Pie con
  «N seleccionados» y botón «Vincular (N)». Se conservan el límite de 50 por vez (aviso al llegar), «¿Descartar los
  cambios?», `persistent`, el error de vincular y los estados de carga y error con «Reintentar».
- Textos en tú y en español; colores de la paleta; sin tooltips salvo el del nombre recortado.

## Fuera de alcance

El selector de Recepción, `LigarClientesDialog`, el alta/edición de la rebanada 100 y el endpoint `POST /clientes/vinculos`.

## Criterios de aceptación

1. `GET /clientes/catalogo?todos=1` trae todos los activos con `rfc` y `vinculado`; con `q` filtra; sin `todos` se comporta
   como antes (límite y validaciones iguales); inactivos nunca salen.
2. Con más de 25 clientes activos de prueba, el modal los muestra todos paginados y la búsqueda por clave, nombre o RFC
   funciona sin pedir al servidor.
3. Marcar clientes en varias páginas/búsquedas y vincular envía todos; ya vinculados no se pueden marcar; más de 50 avisa.
4. Cerrar con marcados pide «¿Descartar los cambios?»; error de carga muestra «Reintentar».
5. Puertas: backend por archivo + `verificarPruebas.js`; frontend `lint:check`, `prettier --check`, `build`, `node --test`;
   navegador (escritorio y 375 px) como contador; 0 filas `zz_test_`.

## Archivos previstos

Backend: `src/controllers/ClienteController.js`, `src/models/ClienteModel.js`, prueba del catálogo existente
(ampliada). Frontend: `src/components/VincularClientesDialog.vue`, `src/services/carteraService.js`, pruebas de
frontend del diálogo (nuevas o ajustadas).

## Reporte

Implementada (aprobada 2026-12-09).

- Backend: `GET /clientes/catalogo` devuelve `rfc` y acepta `todos=1` (todos los activos, sin límite, `limite` se ignora;
  con `q` filtra igual). Sin `todos` o con otro valor, igual que antes. `ClienteController.js`, `ClienteModel.js`
  (`buscarParaCartera` acepta `limite = null`).
- Frontend: `VincularClientesDialog.vue` rehecho como cuadrícula (importa `clientesVista.js`, no toca el de documentos);
  carga una vez catálogo (`todos`) + cartera; filtra y pagina en pantalla; selección entre páginas/búsquedas; ya
  vinculados deshabilitados con «Ya en tu cartera»; pie «N seleccionados» + «Vincular (N)»; tope 50 con aviso;
  se conserva descarte, error de carga con Reintentar y error de vincular; `maximized` en móvil.
  `carteraService.buscarEnCatalogo({ todos })` envía `{ q, todos: 1 }`.
- Pruebas: backend `clientesCartera.test.js` (llaves ahora incluyen `rfc`; prueba nueva de `todos=1`); frontend
  `carteraPerfil.test.js` (servicio con `todos`; diálogo: cuadrícula, filtro en pantalla, tope 50; ajustadas las de
  setTimeout/limite 25/checkbox/hint del buscador). No hubo archivos nuevos de prueba (MINIMOS sin cambios).
- Rojo inicial: `todos=1` devolvía 25 y las llaves no traían `rfc`; las pruebas del diálogo fallaban por el aserto.
- Puertas: backend por archivo y `verificarPruebas.js` OK; frontend `lint:check`, `prettier --check`, `build`, `node --test`
  (3048) OK; 0 filas `zz_test_`. Navegador (escritorio/375 px) pendiente de revisión.
