# The window must draw its page again however it was put away: minimized, closed
# to the tray, for a moment or for longer, and after Windows took a process of
# it. A program error in the page must leave a way back, never an empty window.
param([string]$Python = 'python', [string]$AppDirectory = '', [int]$Long = 75)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $AppDirectory) { $AppDirectory = Join-Path $root 'dist\VoicePrompt' }
$exe = Join-Path $AppDirectory 'VoicePrompt.exe'
$shots = Join-Path $root '.impeccable\review'
New-Item -ItemType Directory -Force $shots, (Join-Path $root 'build') | Out-Null
$profile = Join-Path $root ('.tools\restore-profile-' + [guid]::NewGuid().ToString('N'))
& $Python (Join-Path $root 'scripts\create_acceptance_profile.py') $profile
if ($LASTEXITCODE -ne 0) { throw 'Could not create isolated verification data' }
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class Shown {
    public delegate bool Each(IntPtr window, IntPtr data);
    [StructLayout(LayoutKind.Sequential)] public struct Box { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool EnumWindows(Each each, IntPtr data);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr first, IntPtr second);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Box box);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    public static IntPtr Main(int process) {
        IntPtr found = IntPtr.Zero;
        EnumWindows((window, data) => {
            uint owner; GetWindowThreadProcessId(window, out owner);
            var text = new StringBuilder(64); GetWindowText(window, text, 64);
            if (owner == process && text.ToString() == "VoicePrompt") found = window;
            return true;
        }, IntPtr.Zero);
        return found;
    }
}
"@
[Shown]::SetProcessDPIAware() | Out-Null
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start(); $port = $listener.LocalEndpoint.Port; $listener.Stop()
$kept = @{}
$settings = @{ VOICEPROMPT_ACCEPTANCE_DIR = $profile; VOICEPROMPT_INSPECT_PORT = [string]$port }
foreach ($name in $settings.Keys) { $kept[$name] = [Environment]::GetEnvironmentVariable($name); [Environment]::SetEnvironmentVariable($name, $settings[$name]) }
$report = [ordered]@{ passed = $false; looks = [Collections.ArrayList]@() }
$app = $null

function Ask([string]$Step) {
    $answer = node (Join-Path $root 'desktop\scripts\page-state.cjs') $port $Step
    if ($LASTEXITCODE -ne 0) { throw "The page does not answer: $Step" }
    $answer | ConvertFrom-Json
}
function Send([int]$Command) { [Shown]::PostMessage([Shown]::Main($app.Id), 0x112, [IntPtr]$Command, [IntPtr]::Zero) | Out-Null }
function Minimize { Send 0xF020; Start-Sleep 2 }
function Restore { Send 0xF120; Start-Sleep 3 }
function Close-ToTray { Send 0xF060; Start-Sleep 2 }
function Open-Again { Start-Process $exe | Out-Null; Start-Sleep 6 }
function Assert-Resting([string]$Name) {
    if (-not (Ask 'state').hidden) { throw "The page keeps drawing while nobody can see it: $Name" }
}
function Assert-Drawn([string]$Name, [switch]$Stopped) {
    $window = [Shown]::Main($app.Id)
    if ($window -eq [IntPtr]::Zero -or -not [Shown]::IsWindowVisible($window) -or [Shown]::IsIconic($window)) { throw "The window is not open: $Name" }
    [Shown]::SetForegroundWindow($window) | Out-Null
    $colours = 0
    $enough = if ($Stopped) { 30 } else { 200 }  # The message is a few words on one colour.
    for ($try = 0; $try -lt 5 -and $colours -lt $enough; $try++) {
        if ($try) { Start-Sleep 1 }
        $box = New-Object Shown+Box
        [Shown]::GetWindowRect($window, [ref]$box) | Out-Null
        $width = $box.Right - $box.Left; $height = $box.Bottom - $box.Top
        $picture = New-Object Drawing.Bitmap $width, $height
        $canvas = [Drawing.Graphics]::FromImage($picture)
        $canvas.CopyFromScreen($box.Left, $box.Top, 0, 0, $picture.Size)
        $seen = @{}
        for ($x = 16; $x -lt $width - 16; $x += 11) { for ($y = 12; $y -lt $height - 60; $y += 11) { $seen[$picture.GetPixel($x, $y).ToArgb()] = 1 } }
        $colours = $seen.Count
        $picture.Save((Join-Path $shots ('native-restore-' + ($Name -replace '\W+', '-') + '.png')))
        $canvas.Dispose(); $picture.Dispose()
    }
    $state = Ask 'state'
    $report.looks.Add([ordered]@{ name = $Name; colours = $colours; zoomed = [Shown]::IsZoomed($window); page = $state }) | Out-Null
    Write-Host ("{0,-44} {1,5} colours, {2} frames, zoom {3}" -f $Name, $colours, $state.frames, $state.zoom)
    if ($colours -lt $enough) { throw "The window is empty: $Name" }
    if ($state.hidden -or $state.parts -lt 1 -or $state.frames -lt 3) { throw "The page did not wake up: $Name" }
    if ($state.stopped -ne [bool]$Stopped) { throw "The page shows the wrong thing: $Name" }
}
function Stop-Page([string]$Kind) {
    $found = @(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -match "--type=$Kind" -and $_.CommandLine -match 'restore-profile' })
    if (-not $found.Count) { throw "No $Kind process to stop" }
    $found | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
}

try {
    (New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 1
    $app = Start-Process $exe -PassThru; Start-Sleep 8
    Ask 'prepare' | Out-Null; Start-Sleep 4
    Assert-Drawn 'open'
    Minimize; Assert-Resting 'minimized'; Restore; Assert-Drawn 'minimized for a moment'
    Send 0xF030; Start-Sleep 2; Assert-Drawn 'maximized'
    $usual = $report.looks[-1].page.zoom
    if ($usual -gt 1) { throw "Contents grew by themselves to $usual" }
    Ask 'larger' | Out-Null; Start-Sleep 1
    $larger = (Ask 'state').zoom
    if ([Math]::Abs($larger / $usual - 1.15) -gt 0.04) { throw "A larger size gave $larger instead of 1.15 times $usual" }
    Ask 'normal' | Out-Null; Start-Sleep 1
    Minimize; Restore; Assert-Drawn 'maximized then minimized'
    if (-not $report.looks[-1].zoomed) { throw 'The window did not come back maximized' }
    Minimize; Start-Sleep $Long; Restore; Assert-Drawn 'minimized for longer'
    Minimize; Open-Again; Assert-Drawn 'minimized then started again'
    Close-ToTray; Assert-Resting 'in the tray'; Open-Again; Assert-Drawn 'closed then opened'
    Close-ToTray; Start-Sleep $Long; Open-Again; Assert-Drawn 'closed for longer then opened'
    Minimize; Stop-Page 'gpu-process'; Start-Sleep 2; Restore; Assert-Drawn 'graphics process lost while minimized'
    Minimize; Stop-Page 'renderer'; Start-Sleep 5; Restore; Assert-Drawn 'page process lost while minimized'
    Ask 'break' | Out-Null; Start-Sleep 2; Assert-Drawn 'program error in the page' -Stopped
    $report.passed = $true
} finally {
    $report | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $root 'build\restore-checks.json')
    if ($app -and -not $app.HasExited) {
        try {
            $event = [Threading.EventWaitHandle]::OpenExisting('Local\VoicePrompt.Exit.' + $app.Id)
            try { $event.Set() | Out-Null } finally { $event.Dispose() }
            if (-not $app.WaitForExit(10000)) { $app.Kill() }
        } catch { $app.Kill() }
    }
    foreach ($name in $kept.Keys) { [Environment]::SetEnvironmentVariable($name, $kept[$name]) }
}
