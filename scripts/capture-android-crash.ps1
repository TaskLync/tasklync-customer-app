<#
  Captures the REAL Android crash for a TaskLync build, so the root cause comes from evidence.

  Usage (phone connected by USB, USB debugging ON):
    .\scripts\capture-android-crash.ps1                      # Customer app (com.tasklync.user)
    .\scripts\capture-android-crash.ps1 -Package com.tasklync.worker
  Then reproduce: Home -> Select Location -> Add New Address. Press Ctrl+C after the crash.
  Output: crash-logcat-<timestamp>.txt  (send the "FATAL EXCEPTION" block + "Caused by:" lines)
#>
param(
  [string]$Package = 'com.tasklync.user'
)

$adb = (Get-Command adb -ErrorAction SilentlyContinue).Source
if (-not $adb) {
  $candidate = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
  if (Test-Path $candidate) { $adb = $candidate }
}
if (-not $adb) {
  $candidate = Get-ChildItem -Path "$env:LOCALAPPDATA\Microsoft\WinGet" -Filter 'adb.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
  if ($candidate) { $adb = $candidate }
}
if (-not $adb) {
  Write-Host "adb not found. Install platform-tools:  winget install Google.PlatformTools" -ForegroundColor Yellow
  exit 1
}

& $adb devices
$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
$out = "crash-logcat-$ts.txt"

& $adb logcat -c
Write-Host "Logcat cleared. Reproduce the crash now; press Ctrl+C when the app has closed." -ForegroundColor Cyan

# Whole process tree of the app + the usual native suspects (Maps SDK, GL, tombstones, Hermes, RN).
& $adb logcat -v threadtime |
  Select-String -Pattern @(
    $Package, 'FATAL EXCEPTION', 'AndroidRuntime', 'DEBUG\s', 'signal \d+ \(SIG', 'Fatal signal',
    'libc\s+: Fatal', 'ReactNativeJS', 'ReactNative', 'hermes', 'Hermes', 'Maps', 'maps', 'GoogleApiManager',
    'Authorization failure', 'API key', 'Fabric', 'SurfaceMountingManager', 'Reanimated', 'Worklets'
  ) |
  Tee-Object -FilePath $out
