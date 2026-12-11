@echo off
chcp 65001 >nul
set PYTHONUTF8=1
cd /d "%~dp0"
title DelGrow - Monitoreo SAT - Registro de clientes
if not exist ".venv\Scripts\python.exe" ( echo Primero ejecuta 1_instalar.bat & pause & exit /b 1 )
".venv\Scripts\python.exe" app\registrar_cliente.py
