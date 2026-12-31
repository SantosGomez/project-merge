# Plan de publicación de la versión 2.7.0

Escrito el 30-12-2026. **Publicada el 31-12-2026 a las 09:25, sin anuncio** (commit `3b69c28`); antes estaba la 2.6.2 (`7c508c9`). El anuncio sale el lunes 4 de enero: `git revert 3b69c28`, ajustar la fecha, rehacer la imagen del frontend y publicar solo esa. La etapa 3 no ha empezado.

## Qué entra

Rebanadas 189 a 206. Lo que se nota:

- **Monitoreo SAT:** vista «Seguridad social» (REPSE y opinión del IMSS), descargas a pedido, opinión del IMSS en el visor, vencimiento de la e.firma con semáforo, opinión «Sin obligaciones», y el buzón ya no pierde e.firmas por una falla del equipo.
- **Clientes:** pestaña «Portales» y filtros en Ajustes.
- **Otras pantallas:** filtros en Aprobaciones y Proyectos especiales, buscador en «Mis casos», faltantes en «Nueva recepción», atraso en Direccionamiento.

Base de datos: 4 tablas nuevas (`repse_registros`, `imss_clientes`, `imss_opiniones`, `cliente_accesos`) y dos valores más en la opinión de `sat_revisiones`. No se borra nada.

## Etapa 1. Preparar (hecha, sin tocar producción)

1. Commit y push de la 206, con el registro de la e.firma del SAT desde «Portales».
2. Pruebas completas del backend, el frontend y el motor. `npm audit`: sin alertas en lo que corre en producción; quedan 10 en herramientas de desarrollo y compilación (una alta, `html-minifier-terser`). No se actualizaron.
3. Anuncio 2.7.0 en `novedades.js` y versión en `package.json` y `package-lock.json`. Solo aviso al entrar, sin correo.
4. Ensayo con una copia temporal de la base de producción (50 tablas; ya borrada): el servidor nuevo arrancó, creó las 4 tablas y amplió la opinión del SAT. Ninguna tabla perdió filas y repetir el arranque no cambia nada. Único dato distinto: el arranque ligó un caso a su cliente, como hace siempre con los nombres que coinciden.
5. Vuelta atrás ensayada: la 2.6.2 arranca sobre la base migrada, se inicia sesión y abren Monitoreo SAT, Ajustes, Documentos, el calendario y Cumplimientos.
6. Imágenes `seguimiento-proyectos-backend:v2-7-0` y `seguimiento-proyectos-frontend:v2-7-0`, hechas desde el commit. `:latest` sigue siendo la 2.6.2.

## Etapa 2. Publicar (corte de unos segundos)

Cuándo: en día hábil, después de las 15:00. El motor envía tras las corridas de 7:00, 10:30 y 13:30.

1. Comprobar que no haya una corrida del motor en marcha.
2. Etiquetar las imágenes actuales `:antes-2-7-0-AAAAMMDD` y respaldar la base y los adjuntos fuera del proyecto.
3. Etiquetar las `:v2-7-0` como `:latest` y `up -d --no-deps --no-build backend frontend` con los **dos** archivos: `docker-compose.yml` y `docker-compose.compartida.yml`. El túnel no se toca, así conserva su dirección.
4. Comprobar: contenedores sanos, conteos iguales, inicio de sesión, «Seguridad social», alta y edición de un cliente, visor de PDFs y Monitoreo SAT.
5. Confirmar en la siguiente corrida del motor que los resultados llegan.

**Vuelta atrás:** volver a las imágenes etiquetadas. Las tablas nuevas pueden quedarse; el respaldo de la base solo se usa si hubo daño en los datos.

## Etapa 3. Encender las descargas, poco a poco

Publicar no enciende nada: en producción nadie queda marcado «Sí».

1. Volver a subir las 5 e.firmas que fallaron el 28 y 30 de diciembre.
2. Reunir el permiso de cada cliente para entrar a su portal con su e.firma.
3. Marcar **3 clientes** con «Sí» y registrar las tareas a pedido (`programar_pedidas.ps1`). Usar los botones.
4. Leer un segundo cliente en otro día, en REPSE y en IMSS: hoy solo hay uno probado de cada uno.
5. Si salen bien varios días, encender las diarias: `programar_imss.ps1 -Encender` (11:00 y 17:00) y `programar_repse.ps1 -Encender` (15:00).
6. Ampliar a los demás clientes.

Para detenerlas: `programar_pedidas.ps1 -Quitar` y deshabilitar las dos tareas diarias.

## Riesgos

| Riesgo | Qué se hace |
| --- | --- |
| Los portales solo se han leído con un cliente | Empezar con 3 y revisar la bitácora cada día |
| El portal cambia o pide captcha | La corrida se detiene; no se esquiva |
| La PC del motor está apagada o sin sesión | La orden queda en espera y la pantalla lo dice |
| Cliente de prueba real, activo en el motor de producción | Decidir si se queda en «Clientes e.firma» |

## Por decidir

1. ¿Qué día se publica? La fecha del anuncio dice 31-12-2026: se cambia al publicar (y se rehace la imagen del frontend).
2. ¿Quién consigue los permisos y cuáles son los 3 primeros clientes?

## Anuncio

El texto está en `Seguimiento-proyectos/src/utils/novedades.js` (2.7.0, «Seguridad social en un solo lugar»). «Proyectos especiales» no se anuncia.

### Agregar al anuncio: 208, 209 y 210

Publicadas el 31-12-2026 a las 12:25 sin aviso, con la misma versión 2.7.0 (commit `d000fff`). El usuario pidió incluirlas en el anuncio del lunes. Texto **aprobado por el usuario el 31-12-2026**; se agrega a `novedades.js` después del `git revert 3b69c28`:

- **Elige si se descargan la constancia y la 32-D** (Clientes, «Portales»): «En «Portales», marca «No» si la e.firma del cliente es solo para REPSE o la opinión del IMSS».
- **«Portales», más corto** (Clientes): «Cada portal es un renglón con su estado; ábrelo para ver o cambiar sus datos».
- **«Sin descarga» en Monitoreo SAT**: «Los clientes que no se descargan ya no cuentan como faltantes».

Vuelta atrás de esta publicación: imágenes `:antes-208-210-20261231` y respaldo `antes-208-210-20261231`. La tabla `sat_clientes` puede quedarse.
