# DelGrow - Monitoreo SAT: crea (o actualiza) los accesos del panel en el escritorio y en el menu Inicio.
# Llevan el identificador de la aplicacion (AppUserModelID) que usa el panel: asi Windows sabe como volver
# a abrirlo cuando lo anclas a la barra de tareas desde la ventana abierta.
$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $PSScriptRoot
$pyw = Join-Path $raiz ".venv\Scripts\pythonw.exe"
$panel = Join-Path $PSScriptRoot "panel.py"
$icono = Join-Path $PSScriptRoot "recursos\delgrow.ico"
$aumid = "DelGrow.MonitoreoSAT"
$descripcion = "DelGrow - Monitoreo SAT (Constancia y Opinion 32-D)"
$argumentos = '"' + $panel + '"'
$accesos = @(
    (Join-Path ([Environment]::GetFolderPath("Desktop")) "Monitoreo SAT DelGrow.lnk"),
    (Join-Path ([Environment]::GetFolderPath("Programs")) "Monitoreo SAT DelGrow.lnk")
)

$cs = @"
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

public static class AccesoDelGrow {
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
    private class CShellLink { }

    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
    private interface IShellLinkW {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] System.Text.StringBuilder f, int c, IntPtr fd, uint fl);
        void GetIDList(out IntPtr p);
        void SetIDList(IntPtr p);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] System.Text.StringBuilder s, int c);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] System.Text.StringBuilder s, int c);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] System.Text.StringBuilder s, int c);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string s);
        void GetHotkey(out short h);
        void SetHotkey(short h);
        void GetShowCmd(out int c);
        void SetShowCmd(int c);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] System.Text.StringBuilder s, int c, out int i);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string s, int i);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string s, uint r);
        void Resolve(IntPtr h, uint f);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string s);
    }

    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
    private interface IPropertyStore {
        void GetCount(out uint c);
        void GetAt(uint i, out PropertyKey k);
        void GetValue(ref PropertyKey k, out PropVariant v);
        void SetValue(ref PropertyKey k, ref PropVariant v);
        void Commit();
    }

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    public struct PropertyKey { public Guid fmtid; public uint pid; }

    [StructLayout(LayoutKind.Explicit, Size = 24)]
    public struct PropVariant { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; }

    public static void Crear(string lnk, string destino, string args, string dir, string icono, string desc, string aumid) {
        IShellLinkW l = (IShellLinkW)new CShellLink();
        l.SetPath(destino);
        l.SetArguments(args);
        l.SetWorkingDirectory(dir);
        l.SetDescription(desc);
        if (!String.IsNullOrEmpty(icono)) l.SetIconLocation(icono, 0);
        IPropertyStore ps = (IPropertyStore)l;
        PropertyKey k = new PropertyKey();
        k.fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");   // System.AppUserModel.ID
        k.pid = 5;
        PropVariant v = new PropVariant();
        v.vt = 31;                                                     // VT_LPWSTR
        v.p = Marshal.StringToCoTaskMemUni(aumid);
        try { ps.SetValue(ref k, ref v); ps.Commit(); }
        finally { Marshal.FreeCoTaskMem(v.p); }
        ((IPersistFile)l).Save(lnk, true);
    }
}
"@

$conId = $true
try { Add-Type -TypeDefinition $cs -Language CSharp } catch { $conId = $false }
foreach ($lnk in $accesos) {
    $carpeta = Split-Path -Parent $lnk
    if (-not (Test-Path $carpeta)) { New-Item -ItemType Directory -Path $carpeta -Force | Out-Null }
    $ico = ""
    if (Test-Path $icono) { $ico = $icono }
    $hecho = $false
    if ($conId) {
        try { [AccesoDelGrow]::Crear($lnk, $pyw, $argumentos, $raiz, $ico, $descripcion, $aumid); $hecho = $true } catch { }
    }
    if (-not $hecho) {      # respaldo: acceso normal (sin identificador)
        $ws = New-Object -ComObject WScript.Shell
        $a = $ws.CreateShortcut($lnk)
        $a.TargetPath = $pyw
        $a.Arguments = $argumentos
        $a.WorkingDirectory = $raiz
        if ($ico) { $a.IconLocation = $ico }
        $a.Description = $descripcion
        $a.Save()
    }
    Write-Output ("Acceso listo: " + $lnk + $(if ($hecho) { " (con identificador)" } else { " (sin identificador)" }))
}
$marca = Join-Path $PSScriptRoot "recursos\accesos.ok"
Set-Content -Path $marca -Value ("v2.1|" + $pyw + "|" + $(if ($conId) { "id" } else { "sin-id" })) -Encoding ASCII
