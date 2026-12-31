# Rebanada 207 — Descarga del SAT por bloques, para crecer a todos los clientes

- **Estado:** bloques **en pausa** por decisión del usuario (2026-12-31); primero se prueban solo los horarios nuevos con el motor como está.
  - **Horarios, aplicados el 2026-12-31:** corrida diaria a la 1:00 y reintentos a las 7:00, 10:30 y 13:30, con límite de 5 h 45 min (`programar_tarea.ps1`). La diaria va
    con `--sin-ventana`: la ventana de alertas detenía el envío hasta que alguien la cerrara.
  - **207a a medias y sin revisar:** en la rama `worktree-agent-a168a1bd7664e57d8` (`.claude/worktrees/agent-a168a1bd7664e57d8`), sin commit. Están el planificador
    `bloques.py` y sus pruebas; falta conectarlo y probarlo en `sat_diario.py`. No borrar esa carpeta.
  - **Para retomarla:** unos días de medición. Si a las 8:00 siguen faltando opiniones por cortes del SAT, o al agregar muchos clientes.
- **Riesgo:** alto (e.firma de clientes, motor en vivo y columna nueva en la base).
- **Implementa / revisa:** `implementer` (Sonnet) / `reviewer` (Opus).

## Historia

Como despacho, quiero la opinión 32-D de cada cliente todos los días aunque sean casi 200, sin que el SAT corte la conexión a media corrida.

## Lo que decidió el usuario

La opinión sale **todos los días** para todos, empezando de madrugada, en bloques en fila. Horarios: **1:00, 7:00, 10:30 y 13:30**, para tener todo
o casi todo a las 8:00, cuando empieza a trabajar el despacho. La propuesta que aceptó incluye la Constancia una vez por semana.

## Lo que se midió (28 al 31 de diciembre)

- El 31 la corrida de las 7:00 duró 53 min y terminó completos 31 de 53 clientes: el SAT cortó la 32-D tres veces.
- Antes de cada corte entraron de 1 a 12 opiniones. **Ningún tamaño de bloque está probado.**
- Mientras la 32-D estaba cortada, la Constancia siguió saliendo, con algunos cortes propios (entran por servidores distintos).
- El 30, el 73 % de los 106 min fue esperar el acceso de la Constancia.
- Una prueba con las dos a la vez y 3 clientes no fue más rápida (163 s contra 145 s): quedan en una sola fila.

## Cómo funciona

1. De lunes a viernes hay cuatro corridas. La de la **1:00** va por todos; las de **7:00, 10:30 y 13:30** solo por lo que falte de hoy, también por bloques.
2. **Bloque:** hasta 8 opiniones, una cada 40 s. El siguiente empieza 15 min después de que empezó el anterior.
3. **Descanso:** se bajan las Constancias que toquen y quepan antes del siguiente bloque. Si una se alarga, el bloque espera.
4. **Corte del SAT:** termina el bloque, se descansa al menos 8 min y lo pendiente pasa al final de la fila. Tres cortes seguidos sin
   ninguna opinión terminan la corrida.
5. **Intentos:** una falla no se repite en seguida; máximo tres por documento en la corrida, en bloques distintos.
6. **Envío:** al terminar cada bloque se manda lo obtenido a Delgrow Flow, sin esperar al final.
7. **Sin encimarse:** ninguna corrida empieza un bloque después de 15 min antes de la siguiente (6:45, 10:15 y 13:15). La de las 13:30 para a las 16:45.
   Si no queda nada pendiente, la corrida termina enseguida sin entrar al SAT.

| Clientes | Bloques | Duración sin cortes | Terminaría |
|---|---|---|---|
| 53 | 7 | 1 h 45 min | 2:45 |
| 100 | 13 | 3 h 15 min | 4:15 |
| 190 | 24 | 6 h | 7:00 |

La corrida de la 1:00 tiene lugar para 24 bloques (192 opiniones), y entre las 7:00 y las 8:00 caben otros 4 (32). Con unos 190 clientes ya no sobra tiempo: cada
corte del SAT pasa opiniones a la de las 7:00.

**Constancia semanal:** cada día toca a la quinta parte de los clientes, empezando por la más antigua. Un cliente sin Constancia va primero y una que
falla sigue siendo la más antigua, así que se intenta al día siguiente. Pedir un cliente a mano (`--solo`) baja siempre las dos.

## Lo que hay que resolver (visto en el código)

- **La tarea de Windows se corta a las 3 h** (`programar_tarea.ps1`): sube a 7 h, o una corrida de 6 h moriría a la mitad.
- **Hoy todo se envía al final** y el estado (`ultimo_estado.json`) se guarda al final: se guarda por cliente para poder enviar por bloque.
- **La pantalla solo conoce «Constancia de hoy» o «pendiente».** Con la semanal, casi todas dirían «pendiente», y reenviar la anterior como si fuera de hoy
  sería falso. Se propone una columna `sat_revisiones.csf_fecha` (DATE, puede ir vacía) y mostrar «Constancia del 29-12-2026».
- **Una corrida en marcha bloquea las órdenes de la app** («Ejecutar descarga» y e.firma nueva). Normalmente el motor queda libre al terminar la de las 7:00; si
  quedó mucho pendiente, las órdenes esperan a que acabe, a más tardar poco después de las 10:15.
- **La PC debe estar encendida y con la sesión de Windows iniciada** a la 1:00. No se suspende sola conectada a la corriente; un reinicio por actualización sí
  cerraría la sesión. Si la tarea no pudo salir a su hora, Windows la lanza en cuanto puede y se detiene antes del siguiente horario.
- **El motor corre desde esta carpeta: guardar un cambio ya es producción.** Todo nace detrás de `"bloques": false` en `config.json`; apagado, se comporta como hoy.

## Etapas

**207a — Bloques en el motor (apagados).** Archivo nuevo `motor/app/bloques.py` con el orden y los descansos, sin entrar al SAT; `sat_diario.py` lo usa solo con el
interruptor. Ajustes en `config.json`: `opiniones_por_bloque` 8, `minutos_entre_bloques` 15 y los cuatro horarios, de los que sale la hora de parar. Pruebas en `test_bloques.py`, con reloj y portal simulados.

**207b — Constancia semanal y su fecha.** Columna `csf_fecha`, envío, «Constancia del …» en Monitoreo SAT y selección diaria en el motor. El servidor se publica **antes** de
encender la semanal.

**207c — Horario y encendido.** Límite de 7 h, tarea diaria a la 1:00, reintentos a las 7:00, 10:30 y 13:30, y envío por bloque. Se enciende con los clientes de hoy.

Los bloques pueden encenderse sin la Constancia semanal; la semanal no se enciende sin la 207b publicada.

## Pruebas

- 53 clientes hacen 7 bloques (el último de 5), y 190 hacen 24; ninguna opinión empieza a menos de 40 s de la anterior.
- Un corte a media fila no pierde ni repite clientes, y respeta el descanso. Tres cortes seguidos terminan la corrida.
- Una Constancia atorada no se repite en seguida ni impide las opiniones.
- Cada corrida para antes de la siguiente, también si arrancó tarde, y los reintentos toman solo lo pendiente. Sin pendientes, no entran al SAT.
- En cinco días hábiles sin fallas, cada cliente recibe su Constancia una vez; uno nuevo la recibe el primer día.
- Un bloque enviado dos veces no duplica revisiones. Con el interruptor apagado, el orden y las llamadas son los de hoy.
- La pantalla nunca dice «hoy» con una Constancia de otro día.

## Medición después de encender

Una semana con los clientes de hoy. Se mira cuántas opiniones salen antes de las 8:00 y cuántos cortes hay. Sin cortes, se prueba con 10 por bloque; con cortes, con 6.
Solo entonces se agregan clientes, poco a poco. Volver atrás: `"bloques": false` y los horarios de antes (7:00, y reintentos a las 10:30 y 13:30).

## Falta que decida el usuario

1. Aprobar la columna `csf_fecha`.
2. Confirmar que la PC puede quedarse encendida con la sesión iniciada desde la 1:00.
3. Aceptar que un cambio en la Constancia (estatus, domicilio, régimen) puede tardar hasta una semana en verse.

## Fuera de alcance

Varios clientes a la vez, las dos descargas simultáneas, y REPSE e IMSS, que tienen sus propias tareas.
