# Enciende o apaga el puente de impresion. Lo llaman los accesos directos del escritorio.
# (Sin acentos a proposito: Windows PowerShell los lee mal en un archivo sin BOM.)
param(
  [Parameter(Mandatory)][ValidateSet("encender", "apagar")][string]$Accion,
  [switch]$SinAviso
)
$ErrorActionPreference = "Stop"
$carpeta = $PSScriptRoot
$programa = Join-Path $carpeta "puente.mjs"

function Show-Aviso($mensaje) {
  if ($SinAviso) { Write-Output $mensaje }
  else { (New-Object -ComObject WScript.Shell).Popup($mensaje, 6, "CautivApp", 64) | Out-Null }
}
function Get-Puente {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like "*$programa*" }
}

try {
  if ($Accion -eq "apagar") {
    $corriendo = @(Get-Puente)
    $corriendo | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    if ($corriendo.Count) { Show-Aviso "Impresora apagada." } else { Show-Aviso "La impresora ya estaba apagada." }
  }
  elseif (Get-Puente) { Show-Aviso "La impresora ya estaba encendida." }
  else {
    $node = (Get-Command node).Source
    $proceso = Start-Process $node -ArgumentList "`"$programa`"" -WorkingDirectory $carpeta -WindowStyle Hidden -PassThru `
      -RedirectStandardOutput (Join-Path $carpeta "puente.log") -RedirectStandardError (Join-Path $carpeta "puente-error.log")
    Start-Sleep -Seconds 2
    if ($proceso.HasExited) { Show-Aviso "No se pudo encender. Revisa config.json y puente-error.log." }
    else { Show-Aviso "Impresora encendida." }
  }
}
catch { Show-Aviso "Algo fallo: $($_.Exception.Message)" }
