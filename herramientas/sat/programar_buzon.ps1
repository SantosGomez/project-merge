# DelGrow - Monitoreo SAT buzon: crea/actualiza la tarea programada de Windows que recoge las e.firmas del buzon.
# Corre cada 5 minutos, de lunes a viernes de 07:00 a 19:00, con tu usuario y solo con la sesion iniciada
# (asi puede leer el Administrador de credenciales). No toca las tareas del motor.
param([string]$Desde = "07:00", [int]$CadaMinutos = 5, [int]$Horas = 12)
$ErrorActionPreference = "Stop"

if ($Desde -notmatch '^\d{1,2}:\d{2}$') { Write-Host "Hora invalida: $Desde (usa HH:MM)"; exit 1 }
$raiz = $PSScriptRoot
$dias = @("Monday","Tuesday","Wednesday","Thursday","Friday")
# recoger_buzon.py procesa como maximo 4 solicitudes por corrida (4 x 120 s < 10 min del limite).
# StartWhenAvailable: si la PC estaba apagada a esa hora, corre en cuanto se enciende. IgnoreNew: nunca dos a la vez.
$ajustes   = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
               -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

$nombre = "DelGrow - Monitoreo SAT buzon"
$accion = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"$(Join-Path $raiz 'recoger_buzon.bat')`"" -WorkingDirectory $raiz
$disp   = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $dias -At ([datetime]$Desde)
# La repeticion se toma de un disparador unico: cada N minutos durante las horas indicadas.
$repite = New-ScheduledTaskTrigger -Once -At ([datetime]$Desde) -RepetitionInterval (New-TimeSpan -Minutes $CadaMinutos) -RepetitionDuration (New-TimeSpan -Hours $Horas)
$disp.Repetition = $repite.Repetition
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $disp -Settings $ajustes -Principal $principal `
    -Description "Recoge las e.firmas del buzon de Delgrow Flow y las registra en el motor del SAT (DelGrow)." -Force | Out-Null
Write-Host "Tarea '$nombre' programada de lunes a viernes, cada $CadaMinutos minutos desde las $Desde durante $Horas horas."
