# Imprime un ticket con el driver de Windows. Lo llama el puente. (Sin acentos a proposito.)
param([Parameter(Mandatory)][string]$Archivo, [string]$Impresora)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$script:lineas = @((Get-Content -Raw -Encoding UTF8 $Archivo | ConvertFrom-Json) | ForEach-Object { $_ })
$script:i = 0

$doc = New-Object System.Drawing.Printing.PrintDocument
if ($Impresora) { $doc.PrinterSettings.PrinterName = $Impresora }
if (-not $doc.PrinterSettings.IsValid) { throw "No existe la impresora" }
$doc.DocumentName = "Comanda"
$doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
$doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(20, 20, 20, 20)

$doc.add_PrintPage({
  param($origen, $e)
  $x = $e.MarginBounds.Left
  $y = $e.MarginBounds.Top
  # Ancho de un ticket de 80 mm (en centesimas de pulgada), aunque el papel sea mas grande.
  $ancho = [Math]::Min(283, $e.MarginBounds.Width)
  while ($script:i -lt $script:lineas.Count) {
    $linea = $script:lineas[$script:i]
    $formato = New-Object System.Drawing.StringFormat
    switch ($linea.e) {
      "titulo" { $tamano = 20; $estilo = "Bold"; $formato.Alignment = "Center" }
      "grande" { $tamano = 14; $estilo = "Bold" }
      default { $tamano = 11; $estilo = "Regular" }
    }
    $fuente = New-Object System.Drawing.Font("Consolas", $tamano, [System.Drawing.FontStyle]$estilo)
    $texto = if ($linea.e -eq "separador") { "-" * 28 } else { [string]$linea.t }
    $alto = $e.Graphics.MeasureString($(if ($texto) { $texto } else { " " }), $fuente, [int]$ancho, $formato).Height
    if ($y + $alto -gt $e.MarginBounds.Bottom) { $e.HasMorePages = $true; return }
    $zona = New-Object System.Drawing.RectangleF($x, $y, $ancho, $alto)
    $e.Graphics.DrawString($texto, $fuente, [System.Drawing.Brushes]::Black, $zona, $formato)
    $y += $alto
    $script:i++
    $fuente.Dispose()
  }
})
$doc.Print()
