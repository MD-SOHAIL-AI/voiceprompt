$ErrorActionPreference = 'Continue'
$out = '.design\heavy'; New-Item -ItemType Directory -Force $out | Out-Null; $out = (Resolve-Path $out).Path
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool r);' -Name U -Namespace W
[W.U]::SetProcessDPIAware() | Out-Null
function Say($t) { "$t" | Tee-Object -Append (Join-Path $out 'app.txt') }
function Snap($name) { $b = [System.Windows.Forms.SystemInformation]::VirtualScreen; $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size); $bmp.Save((Join-Path $out "$name.png")); $g.Dispose(); $bmp.Dispose() }
function Gauge($name, $seconds = 8) {
  $kinds = @{}; Get-CimInstance Win32_Process | ForEach-Object { $k = switch -Regex ("$($_.Name) $($_.CommandLine)") { 'VoicePromptEngine' { 'engine'; break } '^VoicePrompt.exe' { 'shell'; break } '--utility-sub-type=\S+\.(\w+)' { 'web ' + $Matches[1]; break } '--type=([\w-]+)' { 'web ' + $Matches[1]; break } 'msedgewebview2' { 'web browser'; break } '^dwm' { 'desktop'; break } '^MsMpEng' { 'defender'; break } default { '' } }; if ($k) { $kinds[[int]$_.ProcessId] = $k } }
  $before = @{}; Get-Process | ForEach-Object { $before[$_.Id] = $_.TotalProcessorTime.TotalSeconds }; Start-Sleep $seconds; $sum = @{}
  Get-Process | Where-Object { $kinds[$_.Id] } | ForEach-Object { $k = $kinds[$_.Id] + $(if ($kinds[$_.Id] -eq 'web renderer') { " $($_.Id)" }); $sum[$k] += 100 * ($_.TotalProcessorTime.TotalSeconds - [double]($before[$_.Id])) / $seconds }
  Say ('{0,-34} {1}' -f $name, (($sum.GetEnumerator() | Where-Object { $_.Value -gt .4 } | Sort-Object Value -Descending | ForEach-Object { '{0} {1:n0}%' -f $_.Key, $_.Value }) -join '  '))
  $all = ($sum.GetEnumerator() | Where-Object { $_.Key -notmatch 'defender|desktop' } | Measure-Object Value -Sum).Sum; Say ('      in all {0:n0}% of one core, private {1:n0} MB' -f $all, ((Get-Process | Where-Object { $_.ProcessName -match 'VoicePrompt|msedgewebview2' } | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB))
}
function Talk($name, $every) { node .design\talk.cjs talk 15 $every | Out-Null; Start-Sleep 3; Snap ($name -replace '\W+', '-'); Gauge $name; Start-Sleep 4 }
Set-DisplayResolution -Width 1920 -Height 1080 -Force; Start-Sleep 3
gh release download v2.1.0 --pattern '*x64.exe' --dir .tools\old
Start-Process (Get-ChildItem .tools\old\*.exe | Select-Object -First 1).FullName -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',"/DIR=$PWD\.tools\old-app" -Wait
Get-Process | Where-Object { $_.ProcessName -match '^VoicePrompt' } | Stop-Process -Force
foreach ($round in 1, 2) { foreach ($version in '2.1.0', 'new') {
  $exe = if ($version -eq 'new') { "$PWD\dist\VoicePrompt\VoicePrompt.exe" } else { "$PWD\.tools\old-app\VoicePrompt.exe" }; $every = if ($version -eq 'new') { 50 } else { 33 }
  $folder = Join-Path $PWD ".tools\profile-$version-$round"; python scripts\create_acceptance_profile.py $folder | Out-Null
  $env:VOICEPROMPT_ACCEPTANCE_DIR = $folder; $env:VOICEPROMPT_INSPECT_PORT = '9333'
  (New-Object -ComObject Shell.Application).MinimizeAll(); $began = Get-Date; $app = Start-Process $exe -PassThru; Start-Sleep 12
  node .design\talk.cjs ready; Start-Sleep 6; Gauge "$version $round open, just looked at" 8; Start-Sleep 22; Gauge "$version $round open, left alone"
  Talk "$version $round talking, app in front" $every
  $note = Start-Process notepad -PassThru; Start-Sleep 3; $h = (Get-Process notepad | Select-Object -First 1).MainWindowHandle; [W.U]::MoveWindow($h, 0, 700, 500, 300, $true) | Out-Null; [W.U]::SetForegroundWindow($h) | Out-Null; Start-Sleep 1
  node .design\talk.cjs hidden | ForEach-Object { Say "   $_" }; Talk "$version $round talking into another app" $every
  node .design\talk.cjs close; Start-Sleep 3; node .design\talk.cjs hidden | ForEach-Object { Say "   $_" }; Talk "$version $round talking, only the pill" $every
  Get-Process notepad -ErrorAction SilentlyContinue | Stop-Process -Force; Stop-Process -Id $app.Id -Force; Start-Sleep 2; Get-Process | Where-Object { $_.ProcessName -match 'VoicePrompt|msedgewebview2' } | Stop-Process -Force; Start-Sleep 3
} }
