# Says whether the sign-in window is on the screen, as Windows sees it.
Add-Type @'
using System;using System.Text;using System.Runtime.InteropServices;
public class W{ delegate bool P(IntPtr h,IntPtr l);[DllImport("user32.dll")]static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr h,StringBuilder s,int n);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);
public static void Go(){EnumWindows((h,l)=>{var s=new StringBuilder(200);GetWindowText(h,s,200);if(s.ToString().StartsWith("Sign in to Tesla"))Console.WriteLine("visible="+IsWindowVisible(h));return true;},IntPtr.Zero);}}
'@
[W]::Go()
