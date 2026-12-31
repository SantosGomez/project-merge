@echo off
chcp 65001 >nul
cd /d "%~dp0"
title DelGrow - Monitoreo SAT - Actualizar tareas programadas
echo Actualiza las tareas de Windows: la corrida diaria y los reintentos de lo que falte.
echo.
set "HORA="
set /p HORA=Hora de la corrida diaria en formato 24 h (Enter = 01:00):
if "%HORA%"=="" set "HORA=01:00"
set "REIN="
set /p REIN=Horas de reintento separadas por coma (Enter = 07:00,10:30,13:30):
if "%REIN%"=="" set "REIN=07:00,10:30,13:30"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0app\programar_tarea.ps1" -Hora "%HORA%" -Reintentos "%REIN%"
if errorlevel 1 ( echo No se pudieron actualizar las tareas. & pause & exit /b 1 )
echo.
echo Listo.
pause
