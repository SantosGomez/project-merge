# 159 · La campana abre los avisos de proyectos y del chat de auditoría

**Pedido:** enlazar también esos avisos en la campana (23-12-2026). Continúa la 158.

## Qué cambia

| Aviso | Qué abre |
|---|---|
| Mensaje en el chat de una auditoría | La ficha, con el chat abierto |
| Alguien propuso un proyecto (gerencia) | «Proyectos especiales», sin filtros |
| Gerencia aprobó o rechazó tu propuesta | «Mis casos» › «Mis actividades», con «Mis propuestas» a la vista |

- `utils/avisos.js`: la tabla `PANTALLAS` dice qué rutas se enlazan, con su texto y su icono. Una ruta que no está ahí no se enlaza.
- `ProyectoController`: el aviso de propuesta resuelta apuntaba a `/contador/casos`, donde no están las propuestas; ahora
  lleva `?tab=actividades`. También corrige lo que abre el push.
- `usarAvisoDeCampana` pasó de `modulos/rh/composables/` a `utils/`, porque ya lo usan dos módulos.
- **Fallo corregido en la ficha de auditoría:** estando ya en ella, `?chat=1` abría el chat y se cerraba solo. Quasar cierra un
  diálogo abierto cuando cambia la dirección; ahora primero se quita el parámetro y luego se abre.

## Límites

- Los avisos creados antes de la 158 no tienen ruta y siguen sin enlace.
- Sin «Mis actividades» habilitado, el aviso de propuesta resuelta abre «Mis casos».

## Reporte

Backend 2171 pruebas, 0 fallidas; frontend, lint, formato y build en verde. Navegador (vista de celular) como contador, auxiliar y
administrador: desde otra pantalla y estando ya en ella, con filtro puesto y desde «Horas». Sin revisión independiente.
