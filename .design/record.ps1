param($Folder, [int]$X, [int]$Y, [int]$W, [int]$H, [double]$Seconds)
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;using System.Drawing;using System.Drawing.Imaging;using System.Diagnostics;using System.IO;using System.Runtime.InteropServices;using System.Collections.Concurrent;using System.Threading;
public static class Rec{[DllImport("user32.dll")]static extern bool SetProcessDPIAware();
public static void Run(string dir,int x,int y,int w,int h,double s){SetProcessDPIAware();var q=new BlockingCollection<Tuple<long,Bitmap>>(200);var ws=new Thread[3];for(int k=0;k<3;k++){ws[k]=new Thread(()=>{foreach(var f in q.GetConsumingEnumerable()){f.Item2.Save(Path.Combine(dir,f.Item1.ToString("D6")+".png"),ImageFormat.Png);f.Item2.Dispose();}});ws[k].Start();}
var t=Stopwatch.StartNew();long next=0;while(t.Elapsed.TotalSeconds<s){if(t.ElapsedMilliseconds<next){Thread.Sleep(1);continue;}next+=16;var b=new Bitmap(w,h,PixelFormat.Format24bppRgb);using(var g=Graphics.FromImage(b))g.CopyFromScreen(x,y,0,0,new Size(w,h));q.Add(Tuple.Create(t.ElapsedMilliseconds,b));}
q.CompleteAdding();foreach(var k in ws)k.Join();}}
"@
New-Item -ItemType Directory -Force $Folder | Out-Null
[Rec]::Run($Folder, $X, $Y, $W, $H, $Seconds)
