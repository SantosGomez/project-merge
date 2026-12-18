# DelGrow - Monitoreo SAT: si la carpeta del programa se movio, vuelve a apuntar las tareas programadas
# de Windows a la nueva ubicacion (con las mismas horas) y rehace los accesos del panel.
# Lo ejecuta el panel solo, en segundo plano, cuando detecta que el programa cambio de lugar.
$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $PSScriptRoot
$marca = Join-Path $PSScriptRoot "recursos\instalacion.ok"
$notas = @()

function HoraDe($disparador) {
    try { return ([datetime]$disparador.StartBoundary).ToString("HH:mm") } catch { return $null }
}

$diaria = Get-ScheduledTask -TaskName "DelGrow - Monitoreo SAT diario" -ErrorAction SilentlyContinue
$rein = Get-ScheduledTask -TaskName "DelGrow - Monitoreo SAT reintentos" -ErrorAction SilentlyContinue
$apuntan = $true
foreach ($t in @($diaria, $rein)) {
    if ($t -and $t.Actions.Count -gt 0) {
        $dir = [string]$t.Actions[0].WorkingDirectory
        if ($dir.TrimEnd('\') -ne $raiz.TrimEnd('\')) { $apuntan = $false }
    }
}
if ($diaria -and -not $apuntan) {
    $hora = HoraDe $diaria.Triggers[0]
    if (-not $hora) { $hora = "07:00" }
    $horas = @()
    if ($rein) { $horas = @($rein.Triggers | ForEach-Object { HoraDe $_ } | Where-Object { $_ }) }
    if ($horas.Count -eq 0) { $horas = @("10:30", "13:30") }
    & (Join-Path $PSScriptRoot "programar_tarea.ps1") -Hora $hora -Reintentos ($horas -join ",") | Out-Null
    $notas += "tareas programadas apuntadas a la nueva carpeta ($hora; reintentos $($horas -join ', '))"
} elseif (-not $diaria) {
    $notas += "no existe la tarea programada diaria (ejecuta 6_actualizar_tareas.bat)"
}

& (Join-Path $PSScriptRoot "acceso_directo.ps1") | Out-Null
$notas += "accesos del escritorio y del menu Inicio actualizados"

Set-Content -Path $marca -Value ($raiz + "`r`n" + (Get-Date -Format "dd/MM/yyyy HH:mm") + "`r`n" + ($notas -join "; ")) -Encoding UTF8
