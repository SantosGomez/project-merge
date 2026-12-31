# Plan de publicación (propuesta: versión 2.7.0)

Escrito el 30-12-2026. **Nada de esto se ha ejecutado.** Producción está en la 2.6.2 (`7c508c9`).

## Qué entra

Rebanadas 189 a 206. Lo que se nota:

- **Monitoreo SAT:** vista «Seguridad social» (REPSE y opinión del IMSS), descargas a pedido, opinión del IMSS en el visor, vencimiento de la e.firma con semáforo, opinión «Sin obligaciones», y el buzón ya no pierde e.firmas por una falla del equipo.
- **Clientes:** pestaña «Portales» y filtros en Ajustes.
- **Otras pantallas:** filtros en Aprobaciones y Proyectos especiales, buscador en «Mis casos», faltantes en «Nueva recepción», atraso en Direccionamiento.

Base de datos: 4 tablas nuevas (`repse_registros`, `imss_clientes`, `imss_opiniones`, `cliente_accesos`) y dos valores más en la opinión de `sat_revisiones`. No se borra nada.

## Etapa 1. Preparar (sin tocar producción)

1. Commit y push de la 206.
2. Suite completa del backend (`verificarPruebas.js`) y del frontend, más `npm audit` en las tres carpetas.
3. Decidir versión y anuncio; agregar el bloque en `novedades.js`, `package.json` y `package-lock.json`.
4. Ensayar la migración en una copia temporal de la base de producción: contar filas antes y después, y arrancar la 2.6.2 sobre la base migrada para comprobar la vuelta atrás.
5. Construir las imágenes desde `git archive` del commit, con `docker build` en PowerShell, para no meter archivos sueltos.

## Etapa 2. Publicar (corte de unos segundos)

Cuándo: en día hábil, después de las 15:00. El motor envía tras las corridas de 7:00, 10:30 y 13:30.

1. Comprobar que no haya una corrida del motor en marcha.
2. Etiquetar las imágenes actuales `:antes-2-7-0-AAAAMMDD` y respaldar la base y los adjuntos fuera del proyecto.
3. `up -d --no-deps backend frontend` con los **dos** archivos: `docker-compose.yml` y `docker-compose.compartida.yml`. El túnel no se toca, así conserva su dirección.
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

1. ¿Lleva anuncio? Propuesta: sí, 2.7.0, con aviso al entrar y sin correo.
2. ¿Qué día se publica?
3. ¿Quién consigue los permisos y cuáles son los 3 primeros clientes?

## Texto propuesto del anuncio

**Seguridad social en un solo lugar**

- *Monitoreo SAT* — «Seguridad social»: consulta el REPSE y la opinión del IMSS de tus clientes, con aviso de cuándo renovar.
- *Monitoreo SAT* — Vencimiento de la e.firma: se marca en verde, amarillo y rojo en los 90 días antes de vencer.
- *Seguimiento* — Portales del cliente: guarda ahí si requiere REPSE y sus accesos. Nadie puede ver las contraseñas.
- *Seguimiento* — «Mis casos» con buscador y filtros nuevos en Clientes, Aprobaciones y Proyectos especiales.
- *Recepción de documentos* — «Nueva recepción» marca todo lo que falta y Direccionamiento dice cuántos días lleva vencido.
