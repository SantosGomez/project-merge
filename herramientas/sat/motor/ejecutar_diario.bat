@echo off
rem Lo usa la tarea programada de Windows (lunes a viernes). No requiere intervencion.
chcp 65001 >nul
set PYTHONUTF8=1
cd /d "%~dp0"
title DelGrow - Monitoreo SAT (no cierres esta ventana)
".venv\Scripts\python.exe" app\sat_diario.py
exit /b %errorlevel%
