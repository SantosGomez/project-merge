# Rebanada 76 — Límite de intentos del login por cuenta

Riesgo: medio (seguridad). Revisión: `reviewer`.

## Problema

`limitarIntentosPorCuenta()` (montado en `Backend/src/app.js` sobre `/auth/login`) cuenta los intentos fallidos por
el texto escrito. Una persona puede entrar con su correo o con su alias (`usuarios.alias`), así que contra la misma
cuenta se puede intentar el doble de veces (5 con el correo + 5 con el alias).

## Decisión del usuario (2026-12-07)

**Por cuenta:** el correo y el alias de la misma persona suman al mismo contador. Si el texto no corresponde a
ninguna cuenta, se cuenta por lo que se escribió (normalizado, como hoy). El límite por IP (10 cada 15 min) no cambia.

## Diseño

- Resolver el identificador escrito a la cuenta (por correo o alias, con la misma normalización que usa el login) y
  usar como llave del contador el id de la cuenta (p. ej. `cuenta:{id}`); si no existe, la llave actual por texto.
- La respuesta del login no debe revelar si la cuenta existe (mismo mensaje y mismo código en los dos casos).
- Un inicio exitoso limpia el contador de esa cuenta, sin importar si entró con correo o alias.
- Sin cambios de esquema ni de textos visibles.

## Criterios de aceptación

1. 3 fallos con el correo + 2 con el alias de la misma cuenta → el siguiente intento (con cualquiera de los dos) da
   429 con el mensaje actual.
2. Dos cuentas distintas no se bloquean entre sí; un texto que no es de ninguna cuenta se sigue limitando.
3. El 429 por cuenta no dice si la cuenta existe.
4. Las pruebas usan `crearApp({ limitarLogin: true })` solo donde haga falta y cuentas `zz_test_` con alias.
5. Puertas del backend completas.

## Reporte

- `limiteCuentaMiddleware.js`: el middleware ahora es asíncrono y resuelve el texto escrito con `UserModel.findByCorreoOAlias` (misma normalización del login) a la llave `cuenta:{id}`; si no hay cuenta, textos no string, vacíos o de más de 150 caracteres, o falla la base, usa el texto (como antes). El limitador no cambió. El 429 conserva el mismo cuerpo exista o no la cuenta.
- Pruebas nuevas en `test/limiteIntentosCuenta.test.js` (4, con `crearApp({ limitarLogin: true })` y cuentas `zz_test_` con alias): 3 correo + 2 alias bloquean con ambos; dos cuentas independientes; un inicio con alias limpia lo contado con el correo; el 429 es idéntico al de un texto sin cuenta. Estuvieron en rojo por el aserto (200 en vez de 429 / 429 en vez de 401). `MINIMOS`: 4 → 8.
- Límite por IP sin cambios.

### Corrección tras la revisión (orquestador, 2026-12-07)

- Hallazgo del reviewer (medio): las llaves de texto y de cuenta compartían espacio, así que escribir `cuenta:{id}` (con cualquier mayúscula o espacio) en el campo del correo sumaba fallos a esa cuenta y permitía bloquearla sin conocer su correo.
- Arreglo: los textos que no son de ninguna cuenta usan la llave `texto:{lo escrito}` (`resolverLlave`, también en el respaldo por fallo de la base). Prueba nueva: 5 fallos con ` CUENTA:{id} ` y la cuenta real entra con 200; falla sin el arreglo (429). `MINIMOS` de `limiteIntentosCuenta.test.js` pasa a 9. `verificarPruebas`: 1358 pruebas, 0 fallidas.
