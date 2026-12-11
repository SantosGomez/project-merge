@echo off
rem Descarga del SAT (motor de DelGrow_SAT_Diario, sin modificar) y envio de los resultados a Delgrow Flow.
rem Requisito: haber corrido antes motor\1_instalar.bat y motor\2_registrar_clientes.bat en esta PC.
rem La e.firma nunca sale de esta PC: solo se envian los resultados (historial y PDFs).
chcp 65001 >nul
set PYTHONUTF8=1
setlocal EnableExtensions
set "AQUI=%~dp0"
set "PY=%AQUI%motor\.venv\Scripts\python.exe"
title Delgrow Flow - Descarga y envio del SAT

if not exist "%PY%" (
  echo Primero ejecuta motor\1_instalar.bat
  pause & exit /b 1
)

rem DELGROWFLOW_URL y SAT_API_KEY: se leen de envio.local.cmd (copia envio.local.cmd.example) o del entorno.
if exist "%AQUI%envio.local.cmd" call "%AQUI%envio.local.cmd"
if "%DELGROWFLOW_URL%"=="" ( echo Falta DELGROWFLOW_URL. Crea envio.local.cmd a partir de envio.local.cmd.example & pause & exit /b 1 )
if "%SAT_API_KEY%"=="" ( echo Falta SAT_API_KEY. Crea envio.local.cmd a partir de envio.local.cmd.example & pause & exit /b 1 )

echo [1/2] Descargando constancias y opiniones de los clientes activos...
"%PY%" "%AQUI%motor\app\sat_diario.py" --sin-ventana %*
set "CODIGO=%errorlevel%"
if "%CODIGO%"=="2" (
  echo No hay clientes registrados. Ejecuta motor\2_registrar_clientes.bat
  pause & exit /b 2
)
rem Codigo 1 = algun cliente fallo: igual se envia lo que si se descargo.

echo [2/2] Enviando resultados a Delgrow Flow...
"%PY%" "%AQUI%enviar_resultados.py"
if errorlevel 1 ( echo No se pudo enviar. Revisa DELGROWFLOW_URL, SAT_API_KEY y la conexion. & pause & exit /b 1 )

echo Listo.
exit /b %CODIGO%
