# 206 — Descargar el REPSE y la opinión del IMSS desde «Seguridad social»

Pedido el 30-12-2026. Riesgo alto: entra a portales con la e.firma de los clientes.

## Qué hace

- Dos botones en la vista, «Descargar REPSE» y «Descargar opinión del IMSS», solo para quien edita Monitoreo SAT (por omisión el administrador; a otra persona, también a sistemas, solo si se le sube en «Permisos», y también descargaría todos). Piden confirmación.
- Cada uno descarga la de **todos los clientes marcados «Sí»**. El botón «Pedir opinión de hoy» del visor se quitó (31 dic): el visor es solo de consulta. La ruta `/sat/motor/imss` del backend se conserva sin uso en pantalla.
- Debajo se ve en qué va: en espera, descargando, cuántos se guardaron o por qué no se completó. Al terminar, la tabla se actualiza.

## Cómo

| Dónde | Quién la corre |
| --- | --- |
| Local (el servidor tiene el motor) | El servidor lanza `repse_diario.py` o `imss_diario.py` con `--pedida`, contra sí mismo y con llaves y copias aparte de producción |
| Producción (Docker, sin motor) | Queda una orden; `recoger_buzon.py` la recoge cada 5 minutos (lunes a viernes, 7:00 a 19:00) y lanza la tarea «a pedido» |

- Una orden por portal en `sat_ajustes` (`descarga_repse`, `descarga_imss`). Sin tablas nuevas. A los 150 minutos sin noticias pasa a «sin respuesta» y se puede volver a pedir.
- El programa avisa al terminar (`pedidos.py`). El servidor no manda nada que entre en la línea de comandos.
- Las tareas «a pedido» no tienen horario y se registran con `programar_pedidas.ps1`. **Sin registrar todavía**: hasta entonces, en producción el botón terminaría en «No se pudo iniciar».

## Límites que se respetan

- Una e.firma rechazada no vuelve a entrar hasta que la cambien. Tras un captcha, ese día ya no se entra en ese portal.
- IMSS: una opinión al día por cliente; una descarga pedida solo va con los que faltan y no gasta la corrida diaria. Van 35 por vez; si quedan más, el aviso lo dice.
- REPSE: cada descarga pedida vuelve a entrar con todos los marcados, aunque se hayan leído hoy.
- Dos fallas seguidas detienen la corrida. Nunca corren dos del mismo portal a la vez.


## Revisión y pruebas

La revisión independiente pidió cuatro cambios, ya hechos con su prueba: el REPSE recuerda el captcha del día; las copias locales del IMSS van aparte de las de producción; el aviso dice cuántos quedaron fuera por el tope; y una descarga local cortada por un reinicio del servidor ya no bloquea el botón 150 minutos.

Comprobado en navegador con respuestas simuladas: administrador en 1440, 768, 375 y 320 (sin desborde), confirmar, cancelar, estados y recarga; el contador no ve los botones.

Comprobado en producción el 31 dic: una descarga real del IMSS pedida con el botón (1 cliente, 154 s), otra del REPSE (1 cliente, 11 s, con su periodo de renovación) y las dos tareas «a pedido».

**Cuidado en local:** guardar un archivo del backend durante una descarga reinicia el servidor y la corta. En REPSE, el cliente que estaba entrando queda como rechazado en esta PC, también para producción, hasta usar `repse_diario.bat --solo RFC`.

## Ajuste del 31 dic: textos de «Portales»

- Se quitó el aviso que mencionaba el Escritorio Virtual, que aún no está disponible.
- «Buzón IMSS» dice siempre que solo se descarga con «Sí» y que tener la e.firma en Monitoreo SAT no la activa. La regla no cambió: nadie nace marcado.

## Ajuste del 31 dic: e.firma de Monitoreo SAT desde la ficha del cliente

- «Portales» (Ajustes y «Mi cartera») tiene el bloque «Monitoreo SAT»: registra o reemplaza la e.firma por el mismo buzón cifrado de «Registrar e.firma» (`POST /sat/efirma/solicitudes` con `cliente_id`). El backend no cambió. Permiso: `efirma` en edición (administrador y contador por omisión).
- Los campos esperan a saber si ya hay una vigente; con REPSE en lectura también se sabe. Con la del SAT vigente o escrita, el REPSE no pide otra.
- Sin la llave pública del motor (como en local) los campos salen bloqueados con aviso: ahí se registra en «Clientes e.firma».
- **Sin comprobar:** un registro real de punta a punta desde esta pantalla.
