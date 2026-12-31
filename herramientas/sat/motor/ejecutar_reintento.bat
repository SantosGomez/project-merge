@echo off
rem Lo usa la tarea programada de reintentos (10:30 y 13:30). Solo intenta lo que falto hoy.
rem Sin ventana de alertas: nadie tiene que cerrarla para que se envien los resultados (se ven en Delgrow Flow).
chcp 65001 >nul
set PYTHONUTF8=1
cd /d "%~dp0"
title DelGrow - Monitoreo SAT - Reintento (no cierres esta ventana)
rem Actualiza a quien no descargarle (Delgrow Flow, "Portales"). Si falla, se usa la lista anterior y la corrida sigue.
if exist "%~dp0..\envio.local.cmd" if exist "%~dp0..\recoger_buzon.bat" call "%~dp0..\recoger_buzon.bat" --solo-sin-descarga
".venv\Scripts\python.exe" app\sat_diario.py --pendientes --sin-segunda-vuelta --sin-ventana
set "CODIGO=%errorlevel%"
rem Delgrow Flow: si existen ..\envio.local.cmd y ..\enviar_resultados.py, envia lo de hoy al servidor.
rem Si el envio falla, la siguiente corrida vuelve a mandar lo del dia (no duplica).
if exist "%~dp0..\envio.local.cmd" if exist "%~dp0..\enviar_resultados.py" (
  call "%~dp0..\envio.local.cmd"
  ".venv\Scripts\python.exe" "%~dp0..\enviar_resultados.py"
)
exit /b %CODIGO%
