# El despertador del Video Hub en el Programador de tareas de Windows: arranca al iniciar sesión, sin ventana.
#   powershell -ExecutionPolicy Bypass -File hub\instalar.ps1             instala (o reinstala con el código nuevo) y lo arranca
#   powershell -ExecutionPolicy Bypass -File hub\instalar.ps1 -Detener    lo detiene un rato (vuelve solo en 5 min o al iniciar sesión)
#   powershell -ExecutionPolicy Bypass -File hub\instalar.ps1 -Quitar     lo quita del todo
# La tarea se llama «Atomic Despertador». Se vuelve a lanzar cada 5 minutos: si el despertador ya corre, Windows no abre otro
# (y el candado del despertador tampoco); si se cayó, así revive.
param([switch]$Quitar, [switch]$Detener)
$nombre = 'Atomic Despertador'
# Detener de verdad: la tarea abre powershell y este abre node; al parar la tarea, node puede quedarse vivo, así que se cierra aparte
function Stop-Despertador {
  Stop-ScheduledTask -TaskName $nombre -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*hub*despertador.js*' } |
    ForEach-Object { Invoke-CimMethod -InputObject $_ -MethodName Terminate | Out-Null }
}
if ($Quitar) { Stop-Despertador; Unregister-ScheduledTask -TaskName $nombre -Confirm:$false -ErrorAction SilentlyContinue; Write-Output "Quitado: $nombre"; exit 0 }
if ($Detener) { Stop-Despertador; Write-Output "Detenido: $nombre (vuelve solo en 5 minutos o al iniciar sesión)"; exit 0 }
$node = (Get-Command node -ErrorAction Stop).Source
$script = Join-Path $PSScriptRoot 'despertador.js'
$accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -Command `"& '$node' '$script'`"" -WorkingDirectory $PSScriptRoot
# Dos disparadores: al iniciar sesión y, desde ahora, cada 5 minutos (la repetición del de inicio de sesión solo cuenta desde
# el siguiente inicio de sesión, así que sin el segundo no reviviría en la sesión de hoy)
$alEntrar = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$cadaCinco = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$cuando = @($alEntrar, $cadaCinco)
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
Stop-Despertador
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $cuando -Settings $ajustes -Force `
  -Description 'Video Hub de Atomic Master Studio: le avisa a Ultron que la compu está prendida y hace los trabajos del hub.' | Out-Null
Start-ScheduledTask -TaskName $nombre
Write-Output "Instalado y arrancado: $nombre"
