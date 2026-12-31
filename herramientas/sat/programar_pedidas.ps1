# DelGrow - REPSE e IMSS a pedido (rebanada 206): crea o actualiza las tareas que lanza el buzon cuando alguien
# pide la descarga en "Seguridad social". No tienen horario: por si solas no hacen nada. Para quitarlas:  -Quitar
param([switch]$Quitar)
$ErrorActionPreference = "Stop"

$raiz = $PSScriptRoot
$tareas = @{ "DelGrow - REPSE a pedido" = "repse_diario.bat"; "DelGrow - Opinion IMSS a pedido" = "imss_diario.bat" }
if ($Quitar) {
  foreach ($nombre in $tareas.Keys) { Unregister-ScheduledTask -TaskName $nombre -Confirm:$false -ErrorAction SilentlyContinue }
  Write-Host "Tareas a pedido quitadas."
  exit 0
}
$ajustes   = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
               -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
foreach ($nombre in $tareas.Keys) {
  $accion = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c `"`"$(Join-Path $raiz $tareas[$nombre])`" --pedida`"" -WorkingDirectory $raiz
  Register-ScheduledTask -TaskName $nombre -Action $accion -Settings $ajustes -Principal $principal `
      -Description "Descarga pedida desde Seguridad social en Delgrow Flow. La lanza el buzon; no tiene horario." -Force | Out-Null
  Write-Host "Tarea '$nombre' lista, sin horario."
}
