# Rebanada 182 — Responsable del contacto en empresas

Riesgo: medio (columna nueva y regla en el servidor). Aprobada por el usuario el 2026-12-28: solo el nombre, obligatorio en empresas con correo o
teléfono principal, y contactos adicionales sin cambios.

## Qué cambia

- Alta y edición de clientes (Ajustes y «Mi cartera»), sección «Contacto»: campo «Responsable del contacto», solo si es persona moral.
- Persona física o «sin definir»: no aparece ni se guarda. Si una empresa pasa a persona física, el responsable se quita.
- El tipo de persona es obligatorio también al editar (pedido por el usuario): sin él, las empresas «sin definir» quedarían sin responsable. Solo lo
  exige el formulario; la API sigue aceptando cambios de clientes sin tipo.
- Expediente de Documentos: muestra el responsable en las empresas («Sin capturar» si falta).

## Reglas

- Columna `clientes.responsable VARCHAR(80) NULL`. La agrega el seed al arrancar; no cambia datos existentes.
- La regla vive en `ClienteModel.resolverResponsable`. En la edición se revisa solo si cambia el RFC, el tipo, el correo, el teléfono o el responsable: una
  empresa anterior sin él se puede desactivar. El formulario sí lo pide siempre al guardar.
- Al fusionar repetidos, el conservado hereda el responsable si no tenía.

## Verificación

Pruebas en rojo antes del cambio. Servidor 2303 y frontend 3946 sin fallos; lint, prettier y build bien. Navegador con cuenta ficticia (ya borrada): alta,
error con foco en el campo, edición de una empresa anterior, paso a persona física y expediente; alta a 375 px sin desborde. «Mi cartera»
como contador: alta y edición de un cliente sin tipo. Falta: teléfono real.
