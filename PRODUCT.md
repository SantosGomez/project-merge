# Product

<!-- impeccable:product-schema 1 -->

<!-- Los encabezados van en inglés porque la herramienta de la skill impeccable los lee por nombre; el contenido va en español. -->

## Platform

web

## Users

- **Contador** (usuario principal): trabaja en la oficina, en escritorio, durante toda la jornada. Registra y actualiza el estado de sus casos («Mis casos»), consulta «Mi resumen» y da seguimiento a las auditorías que tiene asignadas (bitácora de oficios, requerimientos y actas). En documentos ve y trabaja la papelería de sus clientes. El celular es un uso secundario.
- **Administrador**: coordina al equipo de contadores. Revisa la carga de cada contador y los casos urgentes en el dashboard, cambia prioridades, registra auditorías y las asigna. En documentos administra el directorio y el acceso a módulos.
- **Usuario de sistema**: solo administra cuentas (alta y restablecimiento de contraseña) desde el directorio de usuarios; no ve casos ni auditorías.
- **Recepcionista**: recibe la papelería de los clientes, firma el acuse, direcciona cada documento al contador y da seguimiento. Funciona como secretaria de los administradores en «Mi Calendario».
- **Auxiliar**: apoya a un solo contador; ve y trabaja los casos que ese contador le pasa.
- **Practicante**: consulta el directorio y el seguimiento de documentos (sin registrar recepción).
- **Sistemas**: administra cuentas y el catálogo de clientes desde «Ajustes»; no ve casos ni auditorías.

## Product Purpose

Herramienta interna de Grupo DelGrow S.C. para saber el estado de urgencia del trabajo de los contadores en casos y clientes importantes, dar seguimiento a las auditorías (SAT y estatales) y recibir la papelería de los clientes con firma y direccionamiento al contador responsable.

La app funciona bien cuando:

1. **No se vence ningún plazo**: ningún caso ni plazo de auditoría pasa de su fecha de vencimiento sin que alguien lo vea venir.
2. **La carga del equipo se ve de un vistazo**: el administrador sabe qué contador está saturado y qué es urgente sin preguntar uno por uno.
3. **Ningún documento se pierde**: cada recepción queda firmada, con folio y direccionada al contador que la trabaja.

## Operating Context

- Uso diario en escritorio dentro de la oficina; también como PWA en el celular y como aplicación de escritorio para Windows (.exe con Electron).
- Publicada en Docker; acceso remoto por túnel de Cloudflare.
- Avisos en tiempo real (Server-Sent Events) cuando cambian casos y auditorías.
- La ficha de auditoría se imprime o se guarda como PDF con la bitácora completa.
- El acuse de recepción de documentos se imprime o se guarda como PDF; las firmas se capturan en lienzo.
- Fechas en formato `DD-MM-AAAA` en pantalla, siempre en hora local.
- El acuse de recepción de documentos se imprime o se guarda como PDF; las firmas se capturan en lienzo.
- Fechas en formato `DD-MM-AAAA` en pantalla, siempre en hora local.

## Capabilities and Constraints

## Capabilities and Constraints

- **Módulos:** la app tiene dos módulos, Seguimiento y Recepción de documentos. Toda cuenta nace con Seguimiento; el administrador asigna los demás desde «Ajustes». Rol general (`usuarios.rol`) más rol por módulo (`usuario_modulos`); el selector `/modulos` es la entrada única.
- **Roles generales:** `administrador`, `contador`, `auxiliar`, `usuarios_de_sistema`, `recepcionista`.
- **Roles del módulo de documentos:** Administrador, Contador, Recepcionista, Practicante, Sistemas (Cliente apagado).
- **Casos:** cliente, estado (Pendiente / En proceso / Finalizado), prioridad, fecha de inicio, fecha de vencimiento (la captura el contador y no depende de la prioridad), descripción, observaciones y marca de «Importante». Un caso Finalizado se pinta en verde y ese verde gana sobre «Importante».
- **Auditorías:** datos generales, contadores asignados, bitácora por fases (6 fases) y semáforo calculado (Vencido, Crítico, En atención, En tiempo, Concluida).
- **Recepción de documentos:** recepción con firma del cliente y de recepción, folio, direccionamiento al contador (`POST /doc/documentos/:id/entrega`), estados Recepcionado → En proceso, seguimiento por folio o RFC, adjuntos por cliente.
- **Clientes:** catálogo único (`clientes`) con varios contadores por cliente (`cliente_contador`); alta/edición en «Ajustes».
- **Mi Calendario:** juntas con invitados, confirmación y estados calculados; la recepcionista actúa como secretaria de los administradores de `ADMINISTRADORES_DE_RECEPCION`.
- **Frontend** en Vue 3 con Quasar v2; **backend** Express con MariaDB.
- **Reglas de trabajo y de dominio** en `AGENTS.md` y `docs/constitution.md`: no se agregan campos a formularios que no existan en las tablas, y los cambios se aprueban antes de aplicarse.

## Brand Commitments

## Brand Commitments

- La app se llama «Seguimiento de Proyectos» y comparte la identidad de las demás apps de Grupo DelGrow S.C.: en escritorio, dock flotante a la izquierda con logo en azulejo, opciones del módulo actual, perfil y cierre de sesión; en celular, menú lateral con píldoras.
- Selector de módulos (`/modulos`) como entrada única, con aviso si no hay acceso.
- Todos los textos de la interfaz en español, sin ambigüedad, con tooltips para dar contexto.
- Componentes de Quasar en todas las vistas; colores solo desde la paleta `$dg-colores` (`src/css/quasar.variables.scss`).
- Movimiento con 180 ms en selectores y menús y 220 ms en diálogos, con `$curva-salida` y respeto a `prefers-reduced-motion`.
- Logos en `Seguimiento-proyectos/public/logos/`.

## Evidence on Hand

## Evidence on Hand

- Cuentas reales de contadores (16) en la base; para pruebas se usan cuentas `zz_test_*` que se borran al terminar.
- Cuentas de prueba: `admin_seed@prueba.local` (documentos por su rol) y `contador_seed@prueba.local`.
- No hay testimonios, métricas de uso ni capturas de referencia; no se deben inventar.

## Product Principles

1. **Lo urgente se ve primero**: vencimientos, semáforos y prioridades deben destacar sin que el usuario los busque.
2. **El color nunca es el único indicador**: cada estado de color lleva también su texto.
3. **Precisión sobre expresión**: es una herramienta de trabajo diario; la claridad, la consistencia y la velocidad pesan más que la decoración.
4. **Nada se pierde**: lo escrito se conserva si algo falla, y las fechas no se desplazan.

## Accessibility & Inclusion

Estándar WCAG AA: contraste suficiente (los pares de texto y fondo se prueban en `test/paletaColores.test.js`), navegación completa con teclado, foco visible y nombres accesibles en los controles. Áreas táctiles de al menos 44 px.
