# DelGrow - Monitoreo REPSE: crea o actualiza la tarea programada de Windows (rebanada 202c, lunes a viernes).
# Nace APAGADA. Encenderla solo despues de publicar el servidor:  .\programar_repse.ps1 -Encender
param([string]$Hora = "15:00", [switch]$Encender)
$ErrorActionPreference = "Stop"

if ($Hora -notmatch '^\d{1,2}:\d{2}$') { Write-Host "Hora invalida: $Hora (usa HH:MM)"; exit 1 }
$raiz = $PSScriptRoot
$dias = @("Monday","Tuesday","Wednesday","Thursday","Friday")
$ajustes   = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
               -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew -Disable:(-not $Encender)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

$nombre = "DelGrow - Monitoreo REPSE diario"
$accion = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$(Join-Path $raiz 'repse_diario.bat')`"" -WorkingDirectory $raiz
$disp   = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $dias -At ([datetime]$Hora)
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $disp -Settings $ajustes -Principal $principal `
    -Description "Lee en el portal del REPSE el periodo de renovacion de los clientes marcados Si (DelGrow)." -Force | Out-Null
$estado = if ($Encender) { "ENCENDIDA" } else { "APAGADA" }
Write-Host "Tarea '$nombre' de lunes a viernes a las $Hora, $estado."
