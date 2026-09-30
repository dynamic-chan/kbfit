# KBFit 에뮬레이터 E2E. 사용: powershell -File scripts/e2e.ps1
# 전제: 에뮬레이터 부팅 + Expo Go 설치 + `npx expo start` 실행 중(포트 8081).
param(
  [string]$Adb = "$env:ANDROID_HOME\platform-tools\adb.exe",
  [string]$ExpoUrl = "exp://10.10.0.128:8081",
  [string]$Out = "$PSScriptRoot\..\e2e-results"
)
$ErrorActionPreference = 'Continue'
if (-not (Test-Path $Adb)) { $Adb = 'D:\Android\Sdk\platform-tools\adb.exe' }
New-Item -ItemType Directory -Force $Out | Out-Null
$results = @()

function Dump {
  & $Adb shell uiautomator dump /data/local/tmp/ui.xml | Out-Null
  & $Adb pull /data/local/tmp/ui.xml "$Out\ui.xml" 2>&1 | Out-Null
  [xml](Get-Content "$Out\ui.xml" -Encoding utf8)
}
function Find($xml, [scriptblock]$pred) {
  $xml.SelectNodes('//node') | Where-Object $pred | Select-Object -First 1
}
function Center($node) {
  $m = [regex]::Match($node.bounds, '\[(\d+),(\d+)\]\[(\d+),(\d+)\]')
  @([int](([int]$m.Groups[1].Value + [int]$m.Groups[3].Value) / 2), [int](([int]$m.Groups[2].Value + [int]$m.Groups[4].Value) / 2))
}
function TapText([string]$text, [int]$timeoutSec = 20) {
  $end = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $end) {
    $n = Find (Dump) { $_.text -eq $text -or $_.'content-desc' -eq $text }
    if ($n) { $c = Center $n; & $Adb shell input tap $c[0] $c[1]; return }
    Start-Sleep 1
  }
  throw "element not found: '$text'"
}
function Shot([string]$name) {
  & $Adb shell screencap -p /data/local/tmp/s.png
  & $Adb pull /data/local/tmp/s.png "$Out\$name.png" 2>&1 | Out-Null
}
function ResultLine([int]$timeoutSec = 90) {
  $end = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $end) {
    $x = Dump
    $n = Find $x { $_.text -match '^\d+\.\d+ KB \S' }
    if ($n) { return $n.text }
    # the size line renders below the fold once the result header exists: scroll and look again
    if (Find $x { $_.text -like 'Result*' }) {
      & $Adb shell input swipe 540 1700 540 700 300
      Start-Sleep 1
      $n = Find (Dump) { $_.text -match '^\d+\.\d+ KB \S' }
      & $Adb shell input swipe 540 700 540 1700 300
      Start-Sleep 1
      if ($n) { return $n.text }
    }
    Start-Sleep 2
  }
  return $null
}
function Add-Result($name, $pass, $detail) {
  $script:results += [pscustomobject]@{ Case = $name; Pass = $pass; Detail = $detail }
}

# 준비: 테스트 이미지
& powershell -NoProfile -File "$PSScriptRoot\make-test-image.ps1" -Out "$Out\big.jpg"
& $Adb shell rm -f /sdcard/Pictures/big.jpg /sdcard/s.png | Out-Null
& $Adb push "$Out\big.jpg" /sdcard/Pictures/big.jpg 2>&1 | Out-Null
& $Adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Pictures/big.jpg | Out-Null

& $Adb logcat -c
# 앱 실행
& $Adb shell am force-stop host.exp.exponent
& $Adb shell am start -a android.intent.action.VIEW -d $ExpoUrl | Out-Null
TapText 'Choose a photo' 120
Start-Sleep 3
$photo = $null
$end = (Get-Date).AddSeconds(20)
while (-not $photo -and (Get-Date) -lt $end) {
  $photo = Find (Dump) { $_.'content-desc' -like 'Photo taken*' }
  if (-not $photo) { Start-Sleep 1 }
}
if (-not $photo) { throw 'photo not found in picker' }
$c = Center $photo; & $Adb shell input tap $c[0] $c[1]
# 사진이 선택되면 Compress 버튼이 나타난다 (탭하지 않고 나타날 때까지만 대기)
$end = (Get-Date).AddSeconds(30)
while (-not (Find (Dump) { $_.text -eq 'Compress' }) -and (Get-Date) -lt $end) { Start-Sleep 1 }

function WaitText([string]$like, [int]$timeoutSec) {
  $end = (Get-Date).AddSeconds($timeoutSec)
  while ((Get-Date) -lt $end) {
    $n = Find (Dump) { $_.text -like $like }
    if ($n) { return $n }
    Start-Sleep 1
  }
  return $null
}

function RunCase([string]$name, [scriptblock]$select, [double]$targetKB, [string]$expect) {
  & $select
  Start-Sleep 2   # the first tap right after the keyboard closes can be swallowed
  TapText 'Compress' 10
  $safe = ($name -replace '\W', '_')
  if ($expect -eq 'hit') {
    $line = ResultLine 90
    Shot "case-$safe"
    if (-not $line) { Add-Result $name $false 'no result line'; return }
    $kb = [double]([regex]::Match($line, '^\d+\.\d+').Value)
    $ok = ($kb -le $targetKB) -and ($kb -ge $targetKB * 0.5)
    Add-Result $name $ok "$line (target <= $targetKB KB)"
  } else {
    $like = if ($expect -eq 'miss') { 'Could not get under*' } else { 'This photo is already under*' }
    $found = WaitText $like 20
    Shot "case-$safe"
    Add-Result $name ([bool]$found) ("expected notice '$like' shown=" + [bool]$found)
  }
}

RunCase '100KB' { TapText '100 KB' 10 } 100 'hit'
RunCase '20KB'  { TapText '20 KB' 10 } 20 'hit'
RunCase '500KB' { TapText '500 KB' 10 } 500 'hit'
RunCase '5000KB-already-small' {
  $n = Find (Dump) { $_.text -eq 'Custom (KB)' -or $_.class -eq 'android.widget.EditText' }
  $c = Center $n; & $Adb shell input tap $c[0] $c[1]
  Start-Sleep 1
  & $Adb shell input text 5000
  # ENTER submits the single-line input and hides the keyboard. Do not use BACK: with a
  # floating keyboard BACK is not consumed by the IME and closes the app instead.
  & $Adb shell input keyevent 66
  Start-Sleep 1
} 5000 'small'

$results | Format-Table -AutoSize | Out-String | Write-Host
$perf = (& $Adb logcat -d -s ReactNativeJS:V) | Where-Object { $_ -match '\[kbfit\] compress' }
$perf | ForEach-Object { ($_ -replace '^.*\[kbfit\]', '[kbfit]') } | Tee-Object -FilePath "$Out\perf.txt" | Write-Host
$results | ConvertTo-Json | Set-Content "$Out\results.json" -Encoding utf8
if ($results | Where-Object { -not $_.Pass }) { exit 1 }
