param([string]$Out = "$PSScriptRoot\..\e2e-results\big.jpg", [int]$W = 3000, [int]$H = 4000)
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap $W, $H
$g = [System.Drawing.Graphics]::FromImage($bmp)
$rnd = New-Object System.Random 42
$g.Clear([System.Drawing.Color]::SteelBlue)
for ($i = 0; $i -lt 1500; $i++) {
  $c = [System.Drawing.Color]::FromArgb($rnd.Next(256), $rnd.Next(256), $rnd.Next(256))
  $b = New-Object System.Drawing.SolidBrush $c
  $g.FillEllipse($b, $rnd.Next($W), $rnd.Next($H), $rnd.Next(20, 400), $rnd.Next(20, 400))
  $b.Dispose()
}
New-Item -ItemType Directory -Force (Split-Path $Out) | Out-Null
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Jpeg)
$g.Dispose(); $bmp.Dispose()
