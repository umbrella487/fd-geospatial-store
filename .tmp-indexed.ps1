Add-Type -AssemblyName System.Drawing
$src = (Resolve-Path "imgs\store-logo.png").Path
$img = [System.Drawing.Bitmap]::FromFile($src)

$s = 192
$b = New-Object System.Drawing.Bitmap $s, $s, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($b)
$g.Clear([System.Drawing.Color]::Transparent)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.DrawImage($img, 0, 0, $s, $s)
$g.Dispose()

# Quantize to 8-bit palette (transparent preserved via alpha threshold)
$q = [System.Drawing.Image]::FromStream((New-Object System.IO.MemoryStream(, [byte[]]@())))
$ms = New-Object System.IO.MemoryStream
$b.Save($ms, [System.Drawing.Imaging.ImageFormat]::Bmp)
$ms.Position = 0

# Manual octree-ish quantize is heavy; use GetPixel + nearest color map (simple 6x6x6 cube)
$cube = @{}
$out = New-Object System.Drawing.Bitmap $s, $s, ([System.Drawing.Imaging.PixelFormat]::Format8bppIndexed)
# Build palette: 216 web-safe + 40 grays
$pal = $out.Palette
$entries = New-Object 'System.Drawing.Imaging.ColorPalette'
$colors = New-Object System.Collections.Generic.List[System.Drawing.Color]
for ($r = 0; $r -lt 6; $r++) {
  for ($g2 = 0; $g2 -lt 6; $g2++) {
    for ($bl = 0; $bl -lt 6; $bl++) {
      $colors.Add([System.Drawing.Color]::FromArgb(255, $r * 51, $g2 * 51, $bl * 51))
    } 
  } 
}
for ($i = 0; $i -lt 40; $i++) { $v = [int](($i / 39.0) * 255); $colors.Add([System.Drawing.Color]::FromArgb(255, $v, $v, $v)) }
$colors[0] = [System.Drawing.Color]::FromArgb(0, 0, 0, 0)  # index 0 = transparent
while ($colors.Count -lt 256) { $colors.Add([System.Drawing.Color]::Black) }
$entries.Entries = $colors.ToArray()
$out.Palette = $entries

$lock = $out.LockBits((New-Object System.Drawing.Rectangle 0, 0, $s, $s), [System.Drawing.Imaging.ImageLockMode]::WriteOnly, $out.PixelFormat)
$stride = $lock.Stride
$buf = New-Object byte[] ($stride * $s)

for ($y = 0; $y -lt $s; $y++) {
  for ($x = 0; $x -lt $s; $x++) {
    $p = $b.GetPixel($x, $y)
    if ($p.A -lt 24) { $idx = 0 }
    else {
      $ri = [int][Math]::Round($p.R / 51); $gi = [int][Math]::Round($p.G / 51); $bi = [int][Math]::Round($p.B / 51)
      $idx = 1 + $ri * 36 + $gi * 6 + $bi
    }
    $buf[$y * $stride + $x] = [byte]$idx
  }
}
[System.Runtime.InteropServices.Marshal]::Copy($buf, 0, $lock.Scan0, $buf.Length)
$out.UnlockBits($lock)
$pout = Join-Path (Get-Location) ".tmp-indexed.png"
$out.Save($pout, [System.Drawing.Imaging.ImageFormat]::Png)
$out.Dispose(); $b.Dispose()
Write-Output ("192px indexed: {0} bytes" -f (Get-Item $pout).Length)
