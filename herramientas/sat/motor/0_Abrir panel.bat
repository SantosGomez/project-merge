@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\pythonw.exe" ( echo Primero ejecuta 1_instalar.bat & pause & exit /b 1 )
rem El panel crea o actualiza solo sus accesos (escritorio y menu Inicio)
start "" ".venv\Scripts\pythonw.exe" "%~dp0app\panel.py"
