# Builds scan.exe, gatt.exe and at.exe with the .NET Framework compiler that ships with Windows (no SDK needed).
# Run from this folder:  powershell -ExecutionPolicy Bypass -File build.ps1
$f  = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319'
$wm = 'C:\Windows\System32\WinMetadata'
$refs = @("/r:$wm\Windows.Devices.winmd", "/r:$wm\Windows.Foundation.winmd", "/r:$wm\Windows.Storage.winmd",
          "/r:$f\System.Runtime.dll", "/r:$f\System.Runtime.WindowsRuntime.dll",
          "/r:$f\System.Runtime.InteropServices.WindowsRuntime.dll")
foreach ($n in 'scan', 'gatt', 'at', 'read') {
  & "$f\csc.exe" /nologo "/out:$PSScriptRoot\$n.exe" @refs "$PSScriptRoot\$n.cs"
}
