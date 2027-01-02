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
Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;
public static class D{[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);
[DllImport("user32.dll")]static extern int GetDisplayConfigBufferSizes(uint f,out uint p,out uint m);[DllImport("user32.dll")]static extern int QueryDisplayConfig(uint f,ref uint p,byte[] ps,ref uint m,byte[] ms,IntPtr t);[DllImport("user32.dll")]static extern int DisplayConfigGetDeviceInfo(byte[] b);[DllImport("user32.dll")]static extern int DisplayConfigSetDeviceInfo(byte[] b);
[DllImport("user32.dll",SetLastError=true)]static extern bool SystemParametersInfo(uint a,uint b,IntPtr c,uint f);
public static string Motion(){return "motion "+SystemParametersInfo(0x1043,0,(IntPtr)1,3)+" drag "+SystemParametersInfo(0x25,1,IntPtr.Zero,3);}
public static string Scale(int percent){uint p,m;int r=GetDisplayConfigBufferSizes(2,out p,out m);var ps=new byte[72*p];var ms=new byte[64*m];r=QueryDisplayConfig(2,ref p,ps,ref m,ms,IntPtr.Zero);if(r!=0)return "query "+r;
var g=new byte[32];BitConverter.GetBytes(-3).CopyTo(g,0);BitConverter.GetBytes(32).CopyTo(g,4);Array.Copy(ps,0,g,8,12);r=DisplayConfigGetDeviceInfo(g);int min=BitConverter.ToInt32(g,20),cur=BitConverter.ToInt32(g,24),max=BitConverter.ToInt32(g,28);
int want=(percent-100)/25+min;var s=new byte[24];BitConverter.GetBytes(-4).CopyTo(s,0);BitConverter.GetBytes(24).CopyTo(s,4);Array.Copy(ps,0,s,8,12);BitConverter.GetBytes(want).CopyTo(s,20);int q=DisplayConfigSetDeviceInfo(s);return "scale "+percent+" get "+r+" min "+min+" cur "+cur+" max "+max+" set "+q;}}
"@

$label = $env:LABEL; $exe = "$PWD\.tools\$label-app\VoicePrompt.exe"
function Say($t) { "$t" | Tee-Object -Append (Join-Path $out "$label.txt") }
function Drive { $r = node .design\drive.cjs @args; if ($args[0] -in 'status', 'watch') { Say "  $($args -join ' '): $r" } }
function Snap($name) { $null = [W]::SetThreadDpiAwarenessContext([IntPtr](-4)); $w = [int](340 * $s); $h = [int](140 * $s); $bmp = New-Object System.Drawing.Bitmap $w, $h; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen([int]($cx - $w / 2), $area[3] - $h, 0, 0, $bmp.Size); $bmp.Save((Join-Path $out "$label-$name.png")); $g.Dispose(); $bmp.Dispose() }
Set-DisplayResolution -Width 1920 -Height 1080 -Force; Start-Sleep 2; Say ([D]::Motion())
(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 1
$folder = Join-Path $PWD '.tools\profile-clip'; python scripts\create_acceptance_profile.py $folder | Out-Null
foreach ($percent in 100, 150, 175, 125) {
  Say ([D]::Scale($percent)); Start-Sleep 3; $s = $percent / 100; $area = [W]::Area(); $cx = ($area[0] + $area[2]) / 2; $bottom = $area[3] - 16 * $s
  $env:VOICEPROMPT_ACCEPTANCE_DIR = $folder; $env:VOICEPROMPT_INSPECT_PORT = '9333'
  $app = Start-Process $exe -PassThru; Start-Sleep 10; Drive theme singularity; Start-Sleep 4; Drive clean; Drive close; Start-Sleep 1
  [W]::Tidy() | Out-Null; [W]::SetCursorPos(300, 300) | Out-Null; Drive rest; Start-Sleep 2; Snap "rest-$percent"
  Drive speak 4 $label; Start-Sleep -Milliseconds 2500; Snap "talk-$percent"; Start-Sleep 2; Drive busy; Start-Sleep -Milliseconds 1200; Snap "write-$percent"; Drive rest; Start-Sleep 1
  if ($percent -eq 125) {
    Drive speak 9 $label; Start-Sleep 1; Drive watch 6; Start-Sleep 3; Drive rest
    foreach ($turn in 1..3) { foreach ($what in 'rest', 'talk') {
      if ($what -eq 'talk') { Drive speak 12 $label; Start-Sleep 1 }
      $ours = { (Get-Process | Where-Object { $_.ProcessName -match '^VoicePrompt$|msedgewebview2' } | ForEach-Object { $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum }
      $c = & $ours; $t = Get-Date; Start-Sleep 9; $used = ((& $ours) - $c) / ((Get-Date) - $t).TotalSeconds * 100
      $mb = (Get-Process | Where-Object { $_.ProcessName -match '^VoicePrompt$|msedgewebview2' } | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB
      Say ("weight $what {0:n1}% of one core, {1:n0} MB" -f $used, $mb); Start-Sleep 3 } }; Drive rest
    $w = [int](300 * $s); $h = [int](64 * $s)
    $rec = Start-Process powershell -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '.design\record.ps1', '-Folder', "$out\$label-clip", '-X', ([int]($cx - $w / 2)), '-Y', ([int]($bottom - $h + 14 * $s)), '-W', $w, '-H', $h, '-Seconds', 16
    Start-Sleep 4; Drive speak 7 $label; Start-Sleep -Milliseconds 7100; Drive busy; Start-Sleep 2; Drive done; $rec.WaitForExit(40000) | Out-Null; Drive rest
    # The same while a speech model works on the processor beside it.
    python scripts\check_models.py --engine "$PWD\.tools\$label-app\engine\VoicePromptEngine.exe" --models parakeet-110m-q8 --devices cpu --library "$PWD\.tools\models" --output .tools\m.json | Out-Null
    $load = Start-Process pwsh -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-Command', "while (`$true) { python scripts\check_models.py --engine '$PWD\.tools\$label-app\engine\VoicePromptEngine.exe' --models parakeet-110m-q8 --devices cpu --library '$PWD\.tools\models' --output .tools\m.json }"
    Start-Sleep 6; Drive speak 24 $label; Start-Sleep 1; Say "busy: $((Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average)%"; Drive watch 20; Say "busy: $((Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average)%"
    Stop-Process -Id $load.Id -Force }
  Stop-Process -Id $app.Id -Force; Start-Sleep 1; Get-Process | Where-Object { $_.ProcessName -match 'VoicePrompt|msedgewebview2' } | Stop-Process -Force; Start-Sleep 2
}
Say "frames $((Get-ChildItem $out\$label-clip -ErrorAction SilentlyContinue).Count)"
