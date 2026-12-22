# El sistema SEO de cada día en el Programador de tareas de Windows: corre seo_diario.js a las 9:15 a.m., sin ventana.
#   powershell -ExecutionPolicy Bypass -File instalar_seo_diario.ps1            la pone (o la vuelve a poner)
#   powershell -ExecutionPolicy Bypass -File instalar_seo_diario.ps1 -Quitar    la quita
#   powershell -ExecutionPolicy Bypass -File instalar_seo_diario.ps1 -Ahora     la corre en este momento
# La tarea se llama «Atomic SEO diario». Si la compu estaba apagada a esa hora, corre en cuanto se prenda.
param([switch]$Quitar, [switch]$Ahora)
$nombre = 'Atomic SEO diario'
if ($Quitar) { Unregister-ScheduledTask -TaskName $nombre -Confirm:$false -ErrorAction SilentlyContinue; Write-Output "Quitada: $nombre"; exit 0 }
if ($Ahora) { Start-ScheduledTask -TaskName $nombre; Write-Output "Corriendo: $nombre"; exit 0 }
$node = (Get-Command node -ErrorAction Stop).Source
$script = Join-Path $PSScriptRoot 'seo_diario.js'
$accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -Command `"& '$node' '$script'`"" -WorkingDirectory $PSScriptRoot
$cuando = New-ScheduledTaskTrigger -Daily -At '9:15AM'
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $cuando -Settings $ajustes -Force `
  -Description 'Sistema SEO de Atomic Castle: cada día lee Facebook y TikTok del nicho, arma la tabla de posiciones y aprende de lo publicado.' | Out-Null
Write-Output "Instalada: $nombre (cada día a las 9:15 a.m.)"
