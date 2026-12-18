@echo off
rem Lo usa la tarea programada de reintentos (10:30 y 13:30). Solo intenta lo que falto hoy.
chcp 65001 >nul
set PYTHONUTF8=1
cd /d "%~dp0"
title DelGrow - Monitoreo SAT - Reintento (no cierres esta ventana)
".venv\Scripts\python.exe" app\sat_diario.py --pendientes --sin-segunda-vuelta
exit /b %errorlevel%
