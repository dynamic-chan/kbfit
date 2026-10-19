# KBFit 아이콘 생성 (System.Drawing). 사용: powershell -NoProfile -File scripts/make-icons.ps1
# 출력: assets/icon.png, android-icon-{background,foreground,monochrome}.png (모두 1024x1024)
param([string]$OutDir = "$PSScriptRoot\..\assets")
Add-Type -AssemblyName System.Drawing

$S = 1024
$brand = [System.Drawing.ColorTranslator]::FromHtml('#1A73E8')

function New-Canvas { param([bool]$Transparent)
  $bmp = New-Object System.Drawing.Bitmap $S, $S, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.InterpolationMode = 'HighQualityBicubic'
  if ($Transparent) { $g.Clear([System.Drawing.Color]::Transparent) } else { $g.Clear($brand) }
  return @{ Bmp = $bmp; G = $g }
}

# "KB" 글자 + 그 아래 가운데로 모이는 화살표(줄어듦). 안드로이드 적응형 아이콘의 안전 영역(중앙 약 66%) 안에 둔다.
function Draw-Mark { param($G, [System.Drawing.Color]$Color)
  $brush = New-Object System.Drawing.SolidBrush $Color
  $font = New-Object System.Drawing.Font('Arial Black', 250, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = 'Center'; $fmt.LineAlignment = 'Center'
  $G.DrawString('KB', $font, $brush, (New-Object System.Drawing.RectangleF 0, 250, $S, 320), $fmt)
  # 아래쪽 화살표: 막대 + 삼각형
  $cx = $S / 2
  $G.FillRectangle($brush, ($cx - 34), 560, 68, 90)
  $tri = @(
    (New-Object System.Drawing.PointF ($cx - 120), 640),
    (New-Object System.Drawing.PointF ($cx + 120), 640),
    (New-Object System.Drawing.PointF $cx, 770)
  )
  $G.FillPolygon($brush, $tri)
  # 화살표 아래 '바닥선'(목표 용량)
  $G.FillRectangle($brush, ($cx - 180), 790, 360, 40)
  $brush.Dispose(); $font.Dispose()
}

function Save-Png { param($C, [string]$Name)
  $path = Join-Path $OutDir $Name
  $C.Bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $C.G.Dispose(); $C.Bmp.Dispose()
  "{0}  {1:N0} KB" -f $Name, ((Get-Item $path).Length / 1KB)
}

$white = [System.Drawing.Color]::White
$black = [System.Drawing.Color]::Black

$c = New-Canvas $false;  Draw-Mark $c.G $white;  Save-Png $c 'icon.png'
$c = New-Canvas $false;                          Save-Png $c 'android-icon-background.png'
$c = New-Canvas $true;   Draw-Mark $c.G $white;  Save-Png $c 'android-icon-foreground.png'
$c = New-Canvas $true;   Draw-Mark $c.G $black;  Save-Png $c 'android-icon-monochrome.png'
