# Rebanada 186 — El auxiliar consulta Monitoreo SAT

Riesgo: medio (permisos). Aprobada por el usuario el 2026-12-29.

## Qué cambia

- El rol auxiliar pasa de «Sin acceso» a «Solo lectura» en la sección `monitoreo` (`config/permisos.js` y su copia `permisosCatalogo.js`).
- El módulo se sigue encendiendo por persona en Ajustes → Usuarios → «Permisos». Al activar «Tiene acceso», el auxiliar queda en consulta.

## Reglas

- Ve los clientes de su cartera y los del contador al que apoya; sin ninguno, la lista sale vacía. Es la regla que ya existía (`condicionDeElegibles`).
- No importa carpetas, no pide descargas, no administra el motor ni registra e.firma: el servidor responde 403.
- Quien ya tenga una excepción guardada la conserva. Sin migración.

## Verificación

Pruebas en rojo antes del cambio. Servidor 2307 e interfaz 3967 sin fallos; lint y build bien. Navegador como auxiliar con datos ficticios (ya borrados) a
1024 y 375 px, sin desborde ni botones de edición. No se probó en navegador el interruptor de «Permisos» con un auxiliar ni un PDF real en el visor.
