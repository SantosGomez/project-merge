@echo off
rem Lee el periodo de renovacion del REPSE de los clientes marcados "Si" (lo lanza la tarea "DelGrow - Monitoreo REPSE diario").
rem Requisito: motor\1_instalar.bat. Un solo cliente: repse_diario.bat --solo RFC
chcp 65001 >nul
set PYTHONUTF8=1
setlocal EnableExtensions
set "AQUI=%~dp0"
set "PY=%AQUI%motor\.venv\Scripts\python.exe"

if not exist "%PY%" (
  echo Primero ejecuta motor\1_instalar.bat
  exit /b 1
)

rem DELGROWFLOW_URL y SAT_API_KEY: si ya vienen en el entorno se respetan; si no, se leen de envio.local.cmd.
if "%DELGROWFLOW_URL%"=="" if exist "%AQUI%envio.local.cmd" call "%AQUI%envio.local.cmd"
if "%DELGROWFLOW_URL%"=="" ( echo Falta DELGROWFLOW_URL. Crea envio.local.cmd a partir de envio.local.cmd.example & exit /b 1 )
if "%SAT_API_KEY%"=="" ( echo Falta SAT_API_KEY. Crea envio.local.cmd a partir de envio.local.cmd.example & exit /b 1 )

"%PY%" "%AQUI%repse_diario.py" %*
exit /b %errorlevel%
