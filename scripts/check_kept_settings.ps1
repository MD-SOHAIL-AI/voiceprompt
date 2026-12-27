# Temporary: settings survive 2.0.0 -> 2.1.0 -> 2.0.0 -> 2.1.0 in place.
param([string]$Old, [string]$New, [string]$OldVersion)
$ErrorActionPreference = 'Stop'
$target = Join-Path $env:RUNNER_TEMP 'kept'; $profile = Join-Path $env:RUNNER_TEMP 'kept-profile'
python scripts/create_acceptance_profile.py $profile; if ($LASTEXITCODE) { throw 'profile' }
$config = Join-Path $profile 'config.json'
$s = Get-Content $config -Raw | ConvertFrom-Json -AsHashtable
$s.backend = 'nemotron'; $s.selected_model_id = 'nemotron-q8'; $s.hotkey = 'f8'; $s.recording_mode = 'toggle'; $s.nemotron_device = 'cpu'; $s.replacements['kit'] = 'KIT'
$s | ConvertTo-Json -Depth 9 | Set-Content $config -Encoding utf8NoBOM
$env:VOICEPROMPT_ACCEPTANCE_DIR = $profile
function Run([string]$Setup, [string]$Version, [string]$Label) {
    $p = Start-Process $Setup -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="' + $target + '"'),'/MERGETASKS=!startup' -Wait -PassThru
    if ($p.ExitCode) { throw "$Label install $($p.ExitCode)" }
    $exe = Join-Path $target 'VoicePrompt.exe'
    if ((Get-Item $exe).VersionInfo.ProductVersion -ne $Version) { throw "$Label version" }
    $app = Start-Process $exe -PassThru; Start-Sleep 25
    if ($app.HasExited) { throw "$Label exited" }
    if (-not (Get-Process VoicePromptEngine -ErrorAction SilentlyContinue)) { throw "$Label engine" }
    $e = [Threading.EventWaitHandle]::OpenExisting('Local\VoicePrompt.Exit.' + $app.Id); $e.Set() | Out-Null
    if (-not $app.WaitForExit(15000)) { throw "$Label did not close" }
    $now = Get-Content $config -Raw | ConvertFrom-Json -AsHashtable
    $line = "$Label $Version"
    foreach ($k in 'backend','selected_model_id','hotkey','recording_mode','nemotron_device') { $line += " $k=$($now[$k])" }
    "KEPT $line kit=$($now.replacements['kit']) history=$((Get-Content (Join-Path $profile 'history.json') -Raw | ConvertFrom-Json).Count)"
    return
}
Run $Old $OldVersion 'old'; Run $New '2.1.0' 'new'; Run $Old $OldVersion 'back'; Run $New '2.1.0' 'new again'
$s = Get-Content $config -Raw | ConvertFrom-Json -AsHashtable
$s.backend = 'compact'; $s.selected_model_id = 'parakeet-110m-q8'
$s | ConvertTo-Json -Depth 9 | Set-Content $config -Encoding utf8NoBOM
Run $New '2.1.0' 'with 110M'; Run $Old $OldVersion 'back with 110M'
