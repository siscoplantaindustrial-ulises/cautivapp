# Crea en el escritorio los accesos "Encender impresora" y "Apagar impresora".
# Ejecutar en PowerShell desde esta carpeta:  powershell -ExecutionPolicy Bypass -File .\instalar-windows.ps1
$ErrorActionPreference = "Stop"
$carpeta = $PSScriptRoot
if (-not (Test-Path "$carpeta\config.json")) { throw "Falta config.json (copia config.example.json y completalo)" }
Get-Command node | Out-Null

$shell = New-Object -ComObject WScript.Shell
$escritorio = [Environment]::GetFolderPath("Desktop")
foreach ($accion in "Encender", "Apagar") {
  $acceso = $shell.CreateShortcut("$escritorio\$accion impresora.lnk")
  $acceso.TargetPath = "powershell.exe"
  $acceso.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$carpeta\impresora.ps1`" $($accion.ToLower())"
  $acceso.WorkingDirectory = $carpeta
  $acceso.Save()
}
Write-Host "Listo: accesos creados en el escritorio. Mantene esta carpeta donde esta."
