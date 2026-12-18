@echo off
chcp 65001 >nul
schtasks /Delete /TN "DelGrow - Monitoreo SAT diario" /F
schtasks /Delete /TN "DelGrow - Monitoreo SAT reintentos" /F
pause
