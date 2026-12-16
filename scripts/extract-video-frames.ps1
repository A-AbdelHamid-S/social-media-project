param(
  [Parameter(Mandatory = $true)]
  [string]$VideoPath,

  [Parameter(Mandatory = $true)]
  [string]$OutDir
)

Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$player = New-Object System.Windows.Media.MediaPlayer
$opened = $false
$failed = $null

$player.add_MediaOpened({ $script:opened = $true })
$player.add_MediaFailed({ $script:failed = $_.ErrorException.Message })
$player.Open([Uri]::new((Resolve-Path -LiteralPath $VideoPath).Path))

$deadline = [DateTime]::Now.AddSeconds(10)
while (-not $opened -and -not $failed -and [DateTime]::Now -lt $deadline) {
  Start-Sleep -Milliseconds 100
}

if ($failed) {
  throw "Media failed: $failed"
}

if (-not $opened) {
  throw "Timed out opening media."
}

$width = [int]$player.NaturalVideoWidth
$height = [int]$player.NaturalVideoHeight
$duration = $player.NaturalDuration.TimeSpan.TotalSeconds
$times = @(0.2, 1.5, 3.0, 4.8, 6.2, 8.0, 10.5, [Math]::Max(0, $duration - 0.8))

foreach ($time in $times) {
  $player.Position = [TimeSpan]::FromSeconds([Math]::Min($time, $duration - 0.1))
  Start-Sleep -Milliseconds 900

  $visual = New-Object System.Windows.Media.DrawingVisual
  $context = $visual.RenderOpen()
  $rect = New-Object System.Windows.Rect(0, 0, $width, $height)
  $context.DrawVideo($player, $rect)
  $context.Close()

  $bitmap = New-Object System.Windows.Media.Imaging.RenderTargetBitmap($width, $height, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32)
  $bitmap.Render($visual)

  $encoder = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
  $encoder.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
  $safeTime = ('{0:0000}' -f [int]($time * 10))
  $outPath = Join-Path $OutDir "frame-$safeTime.png"
  $stream = [System.IO.File]::Create($outPath)
  $encoder.Save($stream)
  $stream.Close()
}

$player.Close()
Write-Output "Extracted $($times.Count) frames at ${width}x${height}, duration ${duration}s."
