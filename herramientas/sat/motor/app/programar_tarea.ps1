# DelGrow - Monitoreo SAT: crea/actualiza las tareas programadas de Windows (lunes a viernes).
#   1) "DelGrow - Monitoreo SAT diario": la corrida completa (Constancia y Opinion 32-D).
#   2) "DelGrow - Monitoreo SAT reintentos": solo lo que falto ese dia (7:00, 10:30 y 13:30 si no se indica otra cosa).
#      El portal de la 32-D suele fallar temprano; los reintentos la obtienen cuando ya responde.
param([string]$Hora = "01:00", [string]$Reintentos = "07:00,10:30,13:30")
$ErrorActionPreference = "Stop"

if ($Hora -notmatch '^\d{1,2}:\d{2}$') { Write-Host "Hora invalida: $Hora (usa HH:MM)"; exit 1 }
# La primera vez es la proxima que toque: con una hora ya pasada, StartWhenAvailable podria lanzarla al registrarla.
function Get-ProximaHora([string]$h) { $d = [datetime]$h; if ($d -le (Get-Date)) { $d = $d.AddDays(1) }; return $d }
$raiz = Split-Path -Parent $PSScriptRoot
$dias = @("Monday","Tuesday","Wednesday","Thursday","Friday")
# Limite de 5 h 45 min: un dia lento del SAT no se corta a la mitad y la de la 1:00 acaba antes de la de las 7:00.
# StartWhenAvailable: si la PC estaba apagada a esa hora, corre en cuanto se enciende.
$ajustes   = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
               -ExecutionTimeLimit (New-TimeSpan -Hours 5 -Minutes 45) -MultipleInstances IgnoreNew
# Corre con tu usuario y solo con la sesion iniciada: asi puede leer el Administrador de credenciales.
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

# 1) Corrida diaria
$nombre = "DelGrow - Monitoreo SAT diario"
$accion = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$(Join-Path $raiz 'ejecutar_diario.bat')`"" -WorkingDirectory $raiz
$disp   = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $dias -At (Get-ProximaHora $Hora)
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $disp -Settings $ajustes -Principal $principal `
    -Description "Descarga diaria de Constancia de Situacion Fiscal y Opinion 32-D (DelGrow)." -Force | Out-Null
Write-Host "Tarea '$nombre' programada de lunes a viernes a las $Hora."

# 2) Reintentos de lo que falto
$horas = @($Reintentos -split "," | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^\d{1,2}:\d{2}$' })
$nombre2 = "DelGrow - Monitoreo SAT reintentos"
if ($horas.Count -gt 0) {
    $accion2 = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$(Join-Path $raiz 'ejecutar_reintento.bat')`"" -WorkingDirectory $raiz
    $disps2  = @($horas | ForEach-Object { New-ScheduledTaskTrigger -Weekly -DaysOfWeek $dias -At (Get-ProximaHora $_) })
    Register-ScheduledTask -TaskName $nombre2 -Action $accion2 -Trigger $disps2 -Settings $ajustes -Principal $principal `
        -Description "Reintenta solo lo que no se obtuvo hoy (DelGrow)." -Force | Out-Null
    Write-Host "Tarea '$nombre2' programada de lunes a viernes a las $($horas -join ' y ')."
} else {
    Unregister-ScheduledTask -TaskName $nombre2 -Confirm:$false -ErrorAction SilentlyContinue
}
