# Rebanada 176 — Visor de PDFs: un registro por día

Riesgo: bajo (solo interfaz). Pedida por el usuario el 2026-12-24.

## Problema

Los reintentos (10:30 y 13:30) no vuelven a descargar lo que ya salió, pero cada corrida guarda su revisión. El visor las listaba todas y abrían el
mismo archivo, porque el PDF se guarda por RFC y día.

## Qué cambia

- «Revisión / fecha» muestra un registro por día: el primer intento que obtuvo ese documento (`logica/historialVisor.js`), por separado para
  constancia y opinión. Si el de las 7:00 falló, sale el siguiente que sí lo obtuvo.
- No se borra ninguna revisión: siguen en la base como bitácora de corridas. El servidor no cambia.

## Verificación

Prueba en rojo antes del cambio. Frontend 3918 en verde, lint, prettier y build bien.
Navegador (administrador, datos locales): cinco días con corridas repetidas quedan en un registro cada uno; el 22-12 muestra las 10:30 (falló la de
las 7:00); el PDF abre.

## Límite conocido, sin cambiar

El servidor manda las 60 revisiones más recientes por cliente. Con tres corridas diarias son unos 20 días de corridas.
