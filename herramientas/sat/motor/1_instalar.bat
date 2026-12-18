@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title DelGrow - Monitoreo SAT - Instalacion
echo ================================================================
echo   DelGrow - Monitoreo SAT (Constancia y Opinion 32-D)
echo   Instalacion
echo ================================================================
echo.

set "PY="
py -3 -c "import sys; sys.exit(0 if sys.version_info>=(3,9) else 1)" >nul 2>nul && set "PY=py -3"
if not defined PY (
  python -c "import sys; sys.exit(0 if sys.version_info>=(3,9) else 1)" >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo No se encontro Python 3.9 o superior. Intentando instalarlo con winget...
  winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements
  echo.
  echo Si la instalacion termino bien, CIERRA esta ventana y vuelve a ejecutar 1_instalar.bat
  echo Si no, instala Python desde https://www.python.org/downloads/ marcando "Add python.exe to PATH".
  pause
  exit /b 1
)

echo [1/4] Creando entorno de Python en esta carpeta...
if not exist ".venv\Scripts\python.exe" %PY% -m venv .venv
if errorlevel 1 ( echo Error al crear el entorno. & pause & exit /b 1 )

echo [2/4] Instalando componentes...
".venv\Scripts\python.exe" -m pip install --upgrade pip --quiet
".venv\Scripts\python.exe" -m pip install -r app\requirements.txt --quiet
if errorlevel 1 ( echo Error al instalar componentes. Revisa tu conexion a internet. & pause & exit /b 1 )

echo [3/4] Instalando navegador de respaldo (Chromium)...
".venv\Scripts\python.exe" -m playwright install chromium
if errorlevel 1 echo Aviso: no se instalo Chromium; se usara Microsoft Edge.

echo [4/4] Programando la ejecucion de lunes a viernes...
set "HORA="
set /p HORA=Hora de ejecucion diaria en formato 24 h (Enter = 07:00):
if "%HORA%"=="" set "HORA=07:00"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0app\programar_tarea.ps1" -Hora "%HORA%" -Reintentos "10:30,13:30"
if errorlevel 1 ( echo No se pudo crear la tarea programada. & pause & exit /b 1 )

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0app\acceso_directo.ps1" >nul 2>&1

echo.
echo ================================================================
echo   Instalacion terminada.
echo   En el escritorio quedo el acceso "Monitoreo SAT DelGrow" (panel).
echo   Siguiente paso: registra a tus clientes desde el panel o con 2_registrar_clientes.bat
echo ================================================================
pause
