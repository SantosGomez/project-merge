@echo off
rem Recoge las e.firmas del buzon de Delgrow Flow y las registra en el motor (lo lanza la tarea "DelGrow - Monitoreo SAT buzon").
rem Requisito: motor\1_instalar.bat. Las llaves del buzon viven en el Administrador de credenciales de Windows.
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

"%PY%" "%AQUI%recoger_buzon.py" %*
exit /b %errorlevel%
