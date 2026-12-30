# Rebanada 191 — Revisión de interfaz: los seis medios

Riesgo: medio (una ruta nueva en el servidor; lo demás es interfaz). Aprobada por el usuario el 2026-12-29. Sale de la revisión
`.impeccable/critique/2026-12-30T00-25-19Z__seguimiento-proyectos-src.md`, hallazgos 5 a 10.

## Qué cambia

- **REPSE:** 25 clientes por página. Con permiso de edición, casillas para marcar «¿Requiere REPSE?» a varios (página o todos los filtrados); si se
  sustituye una respuesta ya dada, pregunta antes. La selección se vacía al buscar o filtrar.
- **`PATCH /sat/repse`** `{ clienteIds, requiere }`: a todos o a ninguno; 404 si alguno no está en la cartera o está inactivo, 400 con una lista
  inválida o de más de 1000. Mismo permiso que el cambio de uno. Existe porque el tope de 60 escrituras por minuto cortaría el cambio uno por uno.
- **Documentos:** un solo título (el del layout; el saludo al cliente sigue), botones sin mayúsculas sostenidas, semáforo con mayúscula inicial,
  «Neutro» en gris claro y el texto del semáforo con su color (la clase de fondo no existía y `text-color` recibía una clase).
- **Letra:** píldoras de Documentos y etiquetas del calendario a 12 px; barra inferior del celular entre 11 y 12 px, con casillas según su texto.
- **Resumen del administrador:** «N vencidos» en cada contador, la dona debajo de la lista, «Casos vencidos» en la tarjeta (el «Vencidos» de arriba
  también cuenta auditorías y entregas) y aviso de cumplimientos en un renglón. El aviso en un renglón también se ve en «Mi resumen».
- **Accesibilidad:** nombre en el campo de archivos y 44 px en «Ver expediente». Los chips de «Mis casos» ya tenían área táctil de 42 a 44 px y el
  día del calendario responde en toda su celda: no se cambiaron.
- **Agendas de recepción:** con más de dos administradores dice cuántos son; con dos o más, un botón «Elegir agenda» con la lista.

## Límites conocidos

- A 1440 × 900 la lista de contadores empieza en y=689 (antes 940) y el primer contador en y=858 (antes 1130): sigue habiendo que bajar para ver a los demás.
- Las flechas de página de las tablas de Documentos siguen en 34 px (son de Quasar).

## Verificación

Backend: `repse.test.js` 23 (4 nuevas, en rojo antes) y matriz de permisos. Frontend: pruebas, lint, prettier y build. Navegador con cuentas y clientes
ficticios (ya borrados): administrador, contador y recepcionista; Documentos a 1440, 1024, 768, 375 y 320 px sin desborde. No probado: teléfono real,
lector de pantalla real ni los roles auxiliar, administrativo y practicante.
