param([switch]$Purge)

& {
    $ErrorActionPreference = 'Stop'
    $dir = Join-Path $env:LOCALAPPDATA 'Programs\tavily-cli'
    $exe = Join-Path $dir 'tavily-cli.exe'
    if ([IO.Directory]::Exists($dir)) {
        if ([IO.File]::GetAttributes($dir) -band [IO.FileAttributes]::ReparsePoint) {
            throw "Refusing to remove files from a link: $dir"
        }
        if ([IO.File]::Exists($exe)) { [IO.File]::Delete($exe) }
        if (-not [IO.Directory]::GetFileSystemEntries($dir).Length) { [IO.Directory]::Delete($dir) }
    }

    $key = Get-Item -LiteralPath 'HKCU:\Environment'
    $path = $key.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    $kind = if ($null -eq $path) { 'ExpandString' } else { $key.GetValueKind('Path').ToString() }
    if ($kind -notin 'String', 'ExpandString') { throw 'Unsupported user Path registry type.' }
    $parts = @(if ($path) {
        foreach ($item in ($path -split ';')) {
            $expanded = [Environment]::ExpandEnvironmentVariables($item.Trim().Trim('"')).Replace('/', '\').TrimEnd('\')
            if ($expanded -ne $dir) { $item }
        }
    })
    $updated = $parts -join ';'
    if ($updated -cne [string]$path) {
        New-ItemProperty -LiteralPath 'HKCU:\Environment' -Name Path -PropertyType $kind -Value $updated -Force | Out-Null
        if (-not ('TavilyCliPath' -as [type])) {
            Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TavilyCliPath {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr wParam, string text,
        uint flags, uint timeout, IntPtr result);
    public static void Notify() {
        SendMessageTimeout((IntPtr)0xffff, 0x1a, IntPtr.Zero, "Environment", 2, 2000, IntPtr.Zero);
    }
}
'@
        }
        [TavilyCliPath]::Notify()
    }

    if ($Purge) {
        $data = Join-Path $env:USERPROFILE '.tavily-cli'
        if ([IO.Directory]::Exists($data)) {
            if ([IO.File]::GetAttributes($data) -band [IO.FileAttributes]::ReparsePoint) {
                throw "Refusing to purge a link: $data"
            }
            foreach ($name in 'config.json', 'state.json') {
                $file = Join-Path $data $name
                if ([IO.File]::Exists($file) -and -not ([IO.File]::GetAttributes($file) -band [IO.FileAttributes]::ReparsePoint)) {
                    [IO.File]::Delete($file)
                }
            }
            if (-not [IO.Directory]::GetFileSystemEntries($data).Length) { [IO.Directory]::Delete($data) }
        }
    }
    Write-Output 'tavily-cli uninstalled. Restart your terminal to refresh PATH.'
}
