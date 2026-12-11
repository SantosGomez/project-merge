@echo off
chcp 65001 >nul
set PYTHONUTF8=1
cd /d "%~dp0"
title DelGrow - Monitoreo SAT - Ejecucion manual
if not exist ".venv\Scripts\python.exe" ( echo Primero ejecuta 1_instalar.bat & pause & exit /b 1 )
echo Ejecutando la descarga de todos los clientes activos (navegador visible)...
".venv\Scripts\python.exe" app\sat_diario.py --visible
echo.
pause
