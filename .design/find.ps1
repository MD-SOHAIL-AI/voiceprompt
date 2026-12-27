$ErrorActionPreference = 'Continue'
$out = '.design\find'; New-Item -ItemType Directory -Force $out | Out-Null; $out = (Resolve-Path $out).Path
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool r);' -Name U -Namespace W
[W.U]::SetProcessDPIAware() | Out-Null
function Say($t) { "$t" | Tee-Object -Append (Join-Path $out 'log.txt') }
function Snap($name) { $b = [System.Windows.Forms.SystemInformation]::VirtualScreen; $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size); $bmp.Save((Join-Path $out "$name.png")); $g.Dispose(); $bmp.Dispose() }
function Gauge($name, $seconds = 8) {
  $kinds = @{}; Get-CimInstance Win32_Process | ForEach-Object { $k = switch -Regex ("$($_.Name) $($_.CommandLine)") { 'VoicePromptEngine' { 'engine'; break } '^VoicePrompt.exe' { 'shell'; break } '--utility-sub-type=\S+\.(\w+)' { 'web ' + $Matches[1]; break } '--type=([\w-]+)' { 'web ' + $Matches[1]; break } 'msedgewebview2' { 'web browser'; break } '^dwm' { 'desktop'; break } '^MsMpEng' { 'defender'; break } default { '' } }; if ($k) { $kinds[[int]$_.ProcessId] = $k } }
  $before = @{}; Get-Process | ForEach-Object { $before[$_.Id] = $_.TotalProcessorTime.TotalSeconds }; Start-Sleep $seconds; $sum = @{}
  Get-Process | Where-Object { $kinds[$_.Id] } | ForEach-Object { $k = $kinds[$_.Id] + $(if ($kinds[$_.Id] -eq 'web renderer') { " $($_.Id)" }); $sum[$k] += 100 * ($_.TotalProcessorTime.TotalSeconds - [double]($before[$_.Id])) / $seconds }
  Say ('{0,-34} {1}' -f $name, (($sum.GetEnumerator() | Where-Object { $_.Value -gt .4 } | Sort-Object Value -Descending | ForEach-Object { '{0} {1:n0}%' -f $_.Key, $_.Value }) -join '  '))
}
function Talk($name, $every, $what) { node .design\talk.cjs talk 20 $every $what | Out-Null; Start-Sleep 3; Snap ($name -replace '\W+', '-'); Gauge $name; if ($what -eq 'both') { node .design\talk.cjs profile | ForEach-Object { Say $_ } }; Start-Sleep 11 }
Set-DisplayResolution -Width 1920 -Height 1080 -Force; Start-Sleep 3
gh release download "v$env:VERSION" --pattern '*x64.exe' --dir .tools\old
Start-Process (Get-ChildItem .tools\old\*.exe | Select-Object -First 1).FullName -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',"/DIR=$PWD\.tools\old-app" -Wait
Get-Process | Where-Object { $_.ProcessName -match '^VoicePrompt' } | Stop-Process -Force
$folder = Join-Path $PWD '.tools\profile'; python scripts\create_acceptance_profile.py $folder | Out-Null
$env:VOICEPROMPT_ACCEPTANCE_DIR = $folder; $env:VOICEPROMPT_INSPECT_PORT = '9333'
(New-Object -ComObject Shell.Application).MinimizeAll(); $app = Start-Process "$PWD\.tools\old-app\VoicePrompt.exe" -PassThru; Start-Sleep 12
node .design\talk.cjs ready; Start-Sleep 10; node .design\talk.cjs info | ForEach-Object { Say $_ }
node .design\talk.cjs close; Start-Sleep 3
function Part($name, $css, $theme = 'rift', $motion = 'full') {
  node .design\talk.cjs style $css "$theme,$motion" | Out-Null; Start-Sleep 4; node .design\talk.cjs css $css | Out-Null
  node .design\talk.cjs talk 14 33 both | Out-Null; Start-Sleep 3; node .design\talk.cjs size | ForEach-Object { Say "   $_" }; Snap ($name -replace '\W+', '-'); Gauge $name 6; Start-Sleep 6
}
Part 'as it is' ''
Part 'no picture' 'canvas{display:none!important}'
Part 'no shadows or blur' '*{box-shadow:none!important;filter:none!important;backdrop-filter:none!important;text-shadow:none!important}'
Part 'no transitions' '*{animation:none!important;transition:none!important}'
Part 'opaque page' 'html,body,#root{background:#123!important}'
Part 'calm' '' 'rift' 'calm'
Part 'metro, drawn without the graphics card' '' 'metro'
Part 'deck' '' 'deck'
Part 'as it is, again' ''
Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue
