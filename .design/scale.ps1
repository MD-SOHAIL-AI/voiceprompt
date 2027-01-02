Add-Type -TypeDefinition @"
using System;using System.Runtime.InteropServices;
public static class W{[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);
[DllImport("user32.dll")]static extern int GetDisplayConfigBufferSizes(uint f,out uint p,out uint m);[DllImport("user32.dll")]static extern int QueryDisplayConfig(uint f,ref uint p,byte[] ps,ref uint m,byte[] ms,IntPtr t);[DllImport("user32.dll")]static extern int DisplayConfigGetDeviceInfo(byte[] b);[DllImport("user32.dll")]static extern int DisplayConfigSetDeviceInfo(byte[] b);
[DllImport("user32.dll",SetLastError=true)]static extern bool SystemParametersInfo(uint a,uint b,IntPtr c,uint f);
public static string Motion(){return "motion "+SystemParametersInfo(0x1043,0,(IntPtr)1,3)+" drag "+SystemParametersInfo(0x25,1,IntPtr.Zero,3);}
public static string Scale(int percent){uint p,m;int r=GetDisplayConfigBufferSizes(2,out p,out m);var ps=new byte[72*p];var ms=new byte[64*m];r=QueryDisplayConfig(2,ref p,ps,ref m,ms,IntPtr.Zero);if(r!=0)return "query "+r;
var g=new byte[32];BitConverter.GetBytes(-3).CopyTo(g,0);BitConverter.GetBytes(32).CopyTo(g,4);Array.Copy(ps,0,g,8,12);r=DisplayConfigGetDeviceInfo(g);int min=BitConverter.ToInt32(g,20),cur=BitConverter.ToInt32(g,24),max=BitConverter.ToInt32(g,28);
int want=(percent-100)/25+min;var s=new byte[24];BitConverter.GetBytes(-4).CopyTo(s,0);BitConverter.GetBytes(24).CopyTo(s,4);Array.Copy(ps,0,s,8,12);BitConverter.GetBytes(want).CopyTo(s,20);int q=DisplayConfigSetDeviceInfo(s);return "scale "+percent+" get "+r+" min "+min+" cur "+cur+" max "+max+" set "+q;}}
"@

foreach ($size in @(3840, 2160), @(2560, 1440), @(1920, 1080)) { Set-DisplayResolution -Width $size[0] -Height $size[1] -Force -ErrorAction SilentlyContinue; Start-Sleep 3; Add-Type -AssemblyName System.Windows.Forms; $now = (Get-CimInstance Win32_VideoController | Select-Object -First 1); "asked $size got $($now.CurrentHorizontalResolution)"; if ($now.CurrentHorizontalResolution -eq $size[0]) { break } }
$scale = if ($now.CurrentHorizontalResolution -ge 3840) { 300 } elseif ($now.CurrentHorizontalResolution -ge 2560) { 225 } else { 175 }
[W]::Scale($scale); [W]::Scale($scale); "SCALE=$scale" >> $env:GITHUB_ENV; Start-Sleep 2
[W]::Motion()
