# Constitución — Seguimiento de Proyectos (Grupo DelGrow S.C.)

Principios innegociables. Todo cambio debe cumplirlos.

1. **Tests como puerta**: la lógica se prueba con `node --test`, sin instalar paquetes. Prohibido avanzar con tests en rojo. Cada carpeta que se toca corre sus puertas (`AGENTS.md`).

2. **Los datos del usuario son sagrados**: localStorage con compatibilidad hacia atrás y fechas siempre en hora local. Nunca se pierde una sesión ni se desplaza un día (`parseFechaInicio`/`formatearFechaISO`, nunca `new Date('AAAA-MM-DD')`).

3. **Idioma**: la sintaxis y las APIs de los lenguajes y librerías quedan en inglés; los nombres propios del proyecto (variables, funciones, archivos), los comentarios, la documentación y los textos de la interfaz van en español, en tú y sin ambigüedad.

4. **Seguridad**: todo hash de contraseña usa Argon2id; contraseñas de 12 o más y no comunes. En producción `JWT_SECRET` es obligatorio. Con la cookie de sesión, las escrituras exigen `X-Requested-With`; lo relevante se registra en la bitácora (`registrar`/`registrarError`), nunca con `console.error`.

5. **Una app, dos módulos**: seguimiento y documentos comparten una sesión, una base y un login. El acceso se decide por rol general (`usuarios.rol`), rol por módulo (`usuario_modulos`) y permisos por sección (`usuario_permisos`, aplicados con `requierePermiso`). Las reglas de negocio por rol viven detrás del permiso, no lo sustituyen.

## Estándar de Arquitectura del Backend

1. **Estructura modular obligatoria:** todo el código del servidor sigue la arquitectura desacoplada en `/backend/src/`:
   - `/config/`: variables de entorno, constantes y configuración de servicios/BD.
   - `/controllers/`: lógica de negocio de cada módulo o endpoint.
   - `/middlewares/`: capas de seguridad (JWT, Argon2id, roles, permisos) y manejo de peticiones.
   - `/models/`: capa de datos, consultas SQL o definidores de esquemas.
   - `/routes/`: definición y mapeo de rutas HTTP de Express.
   - `/utils/`: funciones auxiliares y formateadores globales.
   - `/modulos/documentos/`: backend de documentos en ESM (`.mjs`), con `logica/` y `rutas/` y sus `*.test.mjs` al lado; el código CommonJS lo carga con `require()`.

2. **Separación de responsabilidades en el servidor:**
   - `app.js`: solo configuración de Express, middlewares globales, CORS y montaje de rutas (incluido `/doc` antes del `express.json` de 100 kb, porque lleva su propio parser).
   - `server.js`: solo inicializa el servidor y escucha en el puerto.

3. **Inmutabilidad de la estructura:** no se crean controladores ni rutas planas en la raíz de `/backend/`. Una ruta nueva se registra en `app.js` y declara su sección de permisos (la prueba de inventario falla si no).
