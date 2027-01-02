$ErrorActionPreference = 'Continue'
Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;using System.Text;
public static class W{public struct R{public int l,t,r,b;} public struct MI{public int s;public R m,w;public uint f;}
[DllImport("user32.dll")]public static extern bool SetProcessDpiAwarenessContext(IntPtr c);[DllImport("user32.dll")]public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);
[DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr h,out R r);[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr h,StringBuilder s,int n);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);
delegate bool E(IntPtr h,IntPtr l);[DllImport("user32.dll")]static extern bool EnumWindows(E e,IntPtr l);
[DllImport("user32.dll")]static extern IntPtr MonitorFromPoint(long p,uint f);[DllImport("user32.dll")]static extern bool GetMonitorInfo(IntPtr m,ref MI i);
[DllImport("user32.dll")]static extern IntPtr WindowFromPoint(long p);[DllImport("user32.dll")]static extern IntPtr GetAncestor(IntPtr h,uint f);
public static string At(int x,int y){var s=new StringBuilder(200);GetWindowText(GetAncestor(WindowFromPoint(((long)y<<32)|(uint)x),2),s,200);return s.ToString();}
[DllImport("user32.dll")]static extern bool PostMessage(IntPtr h,uint m,IntPtr a,IntPtr b);
public static string Tidy(){var o=new StringBuilder();EnumWindows((h,l)=>{var t=new StringBuilder(200);GetWindowText(h,t,200);if(IsWindowVisible(h)&&t.Length>0&&t.ToString()!="Program Manager"&&!t.ToString().StartsWith("VoicePrompt")){R r;GetWindowRect(h,out r);o.Append(t+" "+(r.r-r.l)+"x"+(r.b-r.t)+"; ");if(t.ToString().StartsWith("System Properties"))PostMessage(h,16,IntPtr.Zero,IntPtr.Zero);}return true;},IntPtr.Zero);return o.ToString();}
public static int[] Area(){var i=new MI();i.s=Marshal.SizeOf(typeof(MI));GetMonitorInfo(MonitorFromPoint(0,1),ref i);return new[]{i.w.l,i.w.t,i.w.r,i.w.b,i.m.r,i.m.b};}
public static int[] Find(string t){int[] f=null;EnumWindows((h,l)=>{var s=new StringBuilder(200);GetWindowText(h,s,200);if(IsWindowVisible(h)&&s.ToString()==t){R r;GetWindowRect(h,out r);f=new[]{r.l,r.t,r.r,r.b};}return true;},IntPtr.Zero);return f;}}
"@
$a = [W]::SetProcessDpiAwarenessContext([IntPtr](-4)); $b = [W]::SetThreadDpiAwarenessContext([IntPtr](-4))
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$out = '.design\real'; New-Item -ItemType Directory -Force $out | Out-Null; $out = (Resolve-Path $out).Path
function Say($t) { "$t" | Tee-Object -Append (Join-Path $out 'log.txt') }
$area = [W]::Area(); $s = [int]$env:SCALE / 100; Say "aware $a $b area $area scale $s"
function Snap($name) { $null = [W]::SetThreadDpiAwarenessContext([IntPtr](-4)); $bmp = New-Object System.Drawing.Bitmap $area[4], $area[5]; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen(0, 0, 0, 0, $bmp.Size); $bmp.Save((Join-Path $out "$name.png")); $g.Dispose(); $bmp.Dispose(); Say "  $name window $([W]::Find('VoicePrompt island') -join ',')" }
function Drive { $r = node .design\drive.cjs @args; if ($args[0] -in 'status', 'clean') { Say "  $($args -join ' '): $r" } }
$cx = ($area[0] + $area[2]) / 2; $bottom = $area[3] - 16 * $s
function At($dx, $dy) { [W]::SetCursorPos([int]($cx + $dx * $s), [int]($bottom - $dy * $s)) | Out-Null }
function Click { [W]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [W]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 1
$folder = Join-Path $PWD '.tools\profile-clip'; python scripts\create_acceptance_profile.py $folder | Out-Null
$env:VOICEPROMPT_ACCEPTANCE_DIR = $folder; $env:VOICEPROMPT_INSPECT_PORT = '9333'
$app = Start-Process "$PWD\.tools\new-app\VoicePrompt.exe" -PassThru; Start-Sleep 12; Drive theme singularity; Start-Sleep 4; Drive clean; Drive close; Start-Sleep 2
Say "  open: $([W]::Tidy())"; Start-Sleep 1; Say "  still: $([W]::Tidy())"; At 300 300; Drive rest; Start-Sleep 2; Drive status; Snap 'rest'
Say "  on the drop: $([W]::At([int]$cx, [int]($bottom - 18 * $s))), beside it: $([W]::At([int]($cx + 60 * $s), [int]($bottom - 18 * $s))), above it: $([W]::At([int]$cx, [int]($bottom - 70 * $s)))"
$w = [int](340 * $s * 1.1); $h = [int](150 * $s)
$rec = Start-Process powershell -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '.design\record.ps1', '-Folder', "$out\clip", '-X', ([int]($cx - $w / 2)), '-Y', ([int]($bottom - $h + 14 * $s)), '-W', $w, '-H', $h, '-Seconds', 36
Start-Sleep 4
At 0 18; Start-Sleep 2; Snap 'hover'; At 300 300; Start-Sleep 1
Drive talk 5 33; Start-Sleep 3; Snap 'talk'; Start-Sleep -Milliseconds 2300; Drive busy; Start-Sleep -Milliseconds 1300; Snap 'busy'; Drive done; Start-Sleep -Milliseconds 700; Snap 'done'; Start-Sleep 2
Drive missed; Start-Sleep 2; Snap 'missed'; Drive rest; Start-Sleep 1
At 0 18; Start-Sleep -Milliseconds 400; Click; Start-Sleep 2; Drive status; Snap 'open'
foreach ($tab in 1, 2, 3) { At ((136, 177, 220)[$tab - 1] - 160) 18; Start-Sleep -Milliseconds 300; Click; Start-Sleep 1; Snap "tab$tab" }
[System.Windows.Forms.SendKeys]::SendWait('{ESC}'); At 300 300; Start-Sleep 2; Drive status; Snap 'folded'
# Drag the drop to the right edge of the screen and let go.
At 0 18; Start-Sleep 1; [W]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); $x0 = $cx; $y0 = $bottom - 18 * $s
for ($i = 1; $i -le 40; $i++) { [W]::SetCursorPos([int]($x0 + ($area[2] - 4 - $x0) * $i / 40), [int]($y0 - 250 * $i / 40)) | Out-Null; Start-Sleep -Milliseconds 20; if ($i -eq 20) { Start-Sleep 1; Snap 'dragging' } }; Start-Sleep -Milliseconds 300; [W]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep 2; [W]::SetCursorPos(300, 300) | Out-Null; Start-Sleep 2; Snap 'corner'; Drive status; Drive talk 3 33; Start-Sleep 2; Snap 'corner-talk'; Start-Sleep 2; Drive rest; Start-Sleep 1; Snap 'corner-rest'
$p = [W]::Find('VoicePrompt island'); [W]::SetCursorPos([int]($p[2] - 26 * $s), [int]($p[3] - 26 * $s)) | Out-Null; Start-Sleep -Milliseconds 400; Click; Start-Sleep 2; Snap 'corner-open'
[System.Windows.Forms.SendKeys]::SendWait('{ESC}'); [W]::SetCursorPos(300, 500) | Out-Null; Start-Sleep 2
# And from there to the top left corner.
$p = [W]::Find('VoicePrompt island'); $x0 = $area[2] - 26 * $s; $y0 = $p[3] - 26 * $s; [W]::SetCursorPos([int]$x0, [int]$y0) | Out-Null; Start-Sleep 1; Snap 'grab'; [W]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
for ($i = 1; $i -le 40; $i++) { [W]::SetCursorPos([int]($x0 + (6 - $x0) * $i / 40), [int]($y0 + (6 - $y0) * $i / 40)) | Out-Null; Start-Sleep -Milliseconds 20; if ($i -eq 20) { Start-Sleep 1; Snap 'dragging2' } }; Start-Sleep -Milliseconds 300; [W]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep 2; [W]::SetCursorPos(900, 500) | Out-Null; Start-Sleep 2; Snap 'top'; Drive status; Drive talk 3 33; Start-Sleep 2; Snap 'top-talk'; Start-Sleep 2; Drive rest; Start-Sleep 1
[W]::SetCursorPos([int](26 * $s), [int](26 * $s)) | Out-Null; Start-Sleep -Milliseconds 400; Click; Start-Sleep 2; Snap 'top-open'
$rec.WaitForExit(90000) | Out-Null; Say "frames $((Get-ChildItem $out\clip -ErrorAction SilentlyContinue).Count)"
Stop-Process -Id $app.Id -Force
