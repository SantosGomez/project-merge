# Rebanada 196 — Buzón de e.firma: certificados que el motor no leía y reintentos sin volver a subir

Riesgo: alto (e.firmas; el motor corre en vivo desde esta carpeta). Aprobada por el usuario el 2026-12-30.

## Causa

El SAT emite algunos nombres fuera del estándar X.509: la «Ñ» va en `T61String` con latin-1. OpenSSL (Node, el servidor) los lee; la librería
`cryptography` del motor falla al leer el titular. El registrador terminaba con una excepción y el contador veía «Avisa a sistemas». Confirmado con
un certificado real pendiente. «El archivo .cer no es un certificado válido» sale del mismo lector (caracteres no admitidos en `PrintableString` o
bytes sobrantes); esa causa es probable, no confirmada: los archivos ya se habían borrado. Cualquier error borraba el paquete cifrado.

## Qué cambia

- **Lector (`motor/app/efirma.py`):** si la lectura normal falla, se arma en memoria una copia con el emisor y el titular en UTF-8 y sin bytes
  sobrantes. Solo sirve para leer; se guarda y se envía al SAT el archivo original.
- **Falla del equipo o error de la persona (`recoger_buzon.py`):** contraseña, llave, vigencia o CSD siguen siendo un error definitivo. Lo demás es
  falla del equipo: se reporta con `reintentar: true`. Un `.cer` ilegible también, porque el servidor ya lo validó al recibirlo.
- **Servidor:** con `reintentar` la solicitud sigue `pendiente`, conserva lo cifrado y `procesado_en` guarda el último intento. Se vuelve a entregar
  cada hora, después de las nuevas, y vence a los 7 días de subida, como antes. Sin cambios en la base. El backend anterior ignora el campo.
- **Motivo técnico:** `_Sistema/Bitácora/buzon_errores.log`, con fecha, solicitud, RFC, tipo y lugar de la excepción. Nunca su texto (puede citar la
  contraseña), salvo el de la lectura del certificado, que es público.
- **Pantalla:** «Falla de la computadora del despacho. Se intenta de nuevo cada hora; no vuelvas a subir la e.firma.» y su conteo en el resumen.

## Verificación

Pruebas en rojo antes. Python: 39 (`test_recoger_buzon`). Backend completo: 2345, 0 fallas. Frontend: 4043, lint, prettier y build. Los 46 `.cer` reales
del motor dan los mismos datos con y sin la copia normalizada. Navegador en local como administrador: 375, 833 y 1440 px, sin desbordes.
Reviewer independiente: APROBADO, sin bloqueantes. Comprobado en producción el 30 dic, 10:05: una e.firma real con «Ñ» que había fallado a las 9:30 se registró.

## Opcionales (no hechos)

- Si el Administrador de credenciales no devuelve la llave del buzón, se genera otra y las pendientes se cierran con error, como antes.
- Una fila por cliente en la lista, con lo que falta primero.
