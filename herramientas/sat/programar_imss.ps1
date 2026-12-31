# DelGrow - Opinion IMSS: crea o actualiza la tarea programada de Windows (rebanada 204c, lunes a viernes).
# Nace APAGADA. Encenderla solo despues de publicar el servidor:  .\programar_imss.ps1 -Encender
param([string[]]$Horas = @("11:00", "17:00"), [switch]$Encender)  # la segunda solo va con quienes fallaron en la primera
$ErrorActionPreference = "Stop"

foreach ($h in $Horas) { if ($h -notmatch '^\d{1,2}:\d{2}$') { Write-Host "Hora invalida: $h (usa HH:MM)"; exit 1 } }
$raiz = $PSScriptRoot
$dias = @("Monday","Tuesday","Wednesday","Thursday","Friday")
# Cambiar el horario no apaga una tarea que ya estaba encendida.
$previa = Get-ScheduledTask -TaskName "DelGrow - Opinion IMSS diaria" -ErrorAction SilentlyContinue
if ($previa -and $previa.State -ne "Disabled") { $Encender = $true }
$ajustes   = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
               -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew -Disable:(-not $Encender)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

$nombre = "DelGrow - Opinion IMSS diaria"
$accion = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$(Join-Path $raiz 'imss_diario.bat')`"" -WorkingDirectory $raiz
$disp   = $Horas | ForEach-Object { New-ScheduledTaskTrigger -Weekly -DaysOfWeek $dias -At ([datetime]$_) }
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $disp -Settings $ajustes -Principal $principal `
    -Description "Descarga del Buzon IMSS la opinion de cumplimiento de los clientes marcados Si (DelGrow)." -Force | Out-Null
$estado = if ($Encender) { "ENCENDIDA" } else { "APAGADA" }
Write-Host "Tarea '$nombre' de lunes a viernes a las $($Horas -join ' y '), $estado."
