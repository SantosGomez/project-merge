# DelGrow - Monitoreo SAT: crea/actualiza la tarea programada de Windows (lunes a viernes).
param([string]$Hora = "07:00")
$ErrorActionPreference = "Stop"

if ($Hora -notmatch '^\d{1,2}:\d{2}$') { Write-Host "Hora invalida: $Hora (usa HH:MM)"; exit 1 }
$raiz = Split-Path -Parent $PSScriptRoot
$bat  = Join-Path $raiz "ejecutar_diario.bat"
$nombre = "DelGrow - Monitoreo SAT diario"

$accion     = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$bat`"" -WorkingDirectory $raiz
$disparador = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At ([datetime]$Hora)
# StartWhenAvailable: si la PC estaba apagada a esa hora, corre en cuanto se enciende.
$ajustes    = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
                -ExecutionTimeLimit (New-TimeSpan -Hours 3) -MultipleInstances IgnoreNew
# Corre con tu usuario y solo con la sesion iniciada: asi puede leer el Administrador de credenciales.
$principal  = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $disparador -Settings $ajustes `
    -Principal $principal -Description "Descarga diaria de Constancia de Situacion Fiscal y Opinion 32-D (DelGrow)." -Force | Out-Null

Write-Host "Tarea '$nombre' programada de lunes a viernes a las $Hora."
