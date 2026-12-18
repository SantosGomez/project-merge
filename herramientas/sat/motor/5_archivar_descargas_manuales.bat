@echo off
chcp 65001 >nul
set PYTHONUTF8=1
cd /d "%~dp0"
title DelGrow - Monitoreo SAT - Archivar descargas manuales
if not exist ".venv\Scripts\python.exe" ( echo Primero ejecuta 1_instalar.bat & pause & exit /b 1 )
echo Archivando los PDF que dejaste en  SAT Diario\Descargas manuales  (Constancia u Opinion 32-D)...
echo No se entra al portal del SAT.
echo.
".venv\Scripts\python.exe" app\sat_diario.py --archivar --sin-ventana
echo.
echo Listo. Revisa la carpeta de cada cliente en SAT Diario\Clientes y el Excel de hoy en Resumenes.
pause
