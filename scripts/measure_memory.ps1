# Adds up the memory of every process VoicePrompt runs, by part, in the states
# people leave it in. Uses an isolated profile, no microphone and no model.
param([string]$Python = 'python', [string]$AppDirectory = '', [string]$Label = 'app', [string]$BrowserArguments = '', [int]$Settle = 45)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $AppDirectory) { $AppDirectory = Join-Path $root 'dist\VoicePrompt' }
$profile = Join-Path $root ('.tools\memory-profile-' + [guid]::NewGuid().ToString('N'))
& $Python (Join-Path $root 'scripts\create_acceptance_profile.py') $profile | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not create isolated data' }
if (-not ('MemoryWindows' -as [type])) {
    Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class MemoryWindows {
    delegate bool Callback(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(Callback callback, IntPtr data);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int count);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr a, IntPtr b);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    public static List<string> Visible(int process) {
        var found = new List<string>();
        EnumWindows((window, data) => { uint owner; GetWindowThreadProcessId(window, out owner);
            if (owner == process && IsWindowVisible(window)) { var text = new StringBuilder(200); GetWindowText(window, text, 200); found.Add(text.ToString()); } return true; }, IntPtr.Zero);
        return found;
    }
    public static bool Close(int process, string title) {
        bool sent = false;
        EnumWindows((window, data) => { uint owner; GetWindowThreadProcessId(window, out owner);
            var text = new StringBuilder(200); GetWindowText(window, text, 200);
            if (owner == process && text.ToString() == title) { PostMessage(window, 0x10, IntPtr.Zero, IntPtr.Zero); sent = true; } return true; }, IntPtr.Zero);
        return sent;
    }
}
'@
}
function Get-Parts([int]$Id) {
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, CommandLine
    $ours = @{ $Id = 'shell' }
    do {
        $before = $ours.Count
        foreach ($process in $all) {
            if ($ours.ContainsKey([int]$process.ProcessId) -or -not $ours.ContainsKey([int]$process.ParentProcessId)) { continue }
            $kind = switch -Regex ([string]$process.CommandLine) {
                '--speech-worker' { 'model'; break }
                'VoicePromptEngine' { 'engine'; break }
                '--utility-sub-type=(\S+?)\.mojom\.(\w+)' { 'web ' + $Matches[2]; break }
                '--type=([\w-]+)' { 'web ' + $Matches[1]; break }
                'msedgewebview2' { 'web browser'; break }
                default { $process.Name }
            }
            $ours[[int]$process.ProcessId] = $kind
        }
    } while ($ours.Count -ne $before)
    foreach ($row in Get-CimInstance Win32_PerfRawData_PerfProc_Process) {
        if ($ours.ContainsKey([int]$row.IDProcess)) {
            [pscustomobject]@{ part = $ours[[int]$row.IDProcess]; private_ws = $row.WorkingSetPrivate / 1MB; working = $row.WorkingSet / 1MB; commit = $row.PrivateBytes / 1MB }
        }
    }
}
function Show-State([int]$Id, [string]$State) {
    $parts = @(Get-Parts $Id | Sort-Object private_ws -Descending)
    $sum = { param($name) [int]($parts | Measure-Object $name -Sum).Sum }
    '{0,-22} {1,-14} in use {2,4} MB  committed {3,4} MB  working set {4,4} MB  windows [{5}]' -f $Label, $State, (& $sum private_ws), (& $sum commit), (& $sum working), ([MemoryWindows]::Visible($Id) -join ', ')
    '    ' + (($parts | ForEach-Object { '{0} {1:n0}/{2:n0}' -f $_.part, $_.private_ws, $_.commit }) -join '  ')
}
$saved = @{}
foreach ($name in 'VOICEPROMPT_ACCEPTANCE_DIR', 'WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS') { $saved[$name] = [Environment]::GetEnvironmentVariable($name) }
$app = $null
try {
    $env:VOICEPROMPT_ACCEPTANCE_DIR = $profile
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $BrowserArguments
    $app = Start-Process -FilePath (Join-Path $AppDirectory 'VoicePrompt.exe') -PassThru
    Start-Sleep $Settle
    Show-State $app.Id 'window open'
    if (-not [MemoryWindows]::Close($app.Id, 'VoicePrompt')) { throw 'The main window was not found' }
    Start-Sleep 10
    Show-State $app.Id 'closed 10 s'
    Start-Sleep ($Settle + 10)
    Show-State $app.Id 'closed 1 min'
} finally {
    if ($app -and -not $app.HasExited) {
        try {
            $event = [Threading.EventWaitHandle]::OpenExisting('Local\VoicePrompt.Exit.' + $app.Id)
            try { $event.Set() | Out-Null } finally { $event.Dispose() }
            if (-not $app.WaitForExit(10000)) { $app.Kill() }
        } catch { $app.Kill() }
    }
    foreach ($name in $saved.Keys) { [Environment]::SetEnvironmentVariable($name, $saved[$name]) }
}
