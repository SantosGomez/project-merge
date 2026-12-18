@echo off
chcp 65001 >nul
set PYTHONUTF8=1
cd /d "%~dp0"
title DelGrow - Monitoreo SAT - Reintentar pendientes de hoy
if not exist ".venv\Scripts\python.exe" ( echo Primero ejecuta 1_instalar.bat & pause & exit /b 1 )
echo Reintentando solo lo que no se obtuvo hoy (lo ya descargado se conserva)...
".venv\Scripts\python.exe" app\sat_diario.py --visible --pendientes --sin-segunda-vuelta
echo.
pause
