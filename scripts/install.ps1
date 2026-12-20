param([string]$Version = $env:TAVILY_CLI_VERSION)

& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    $arch = $env:PROCESSOR_ARCHITEW6432
    if (-not $arch) { $arch = $env:PROCESSOR_ARCHITECTURE }
    if ($arch -ne 'AMD64') { throw 'Only Windows x64 is supported.' }
    if ($PSVersionTable.PSVersion.Major -eq 5 -and -not (Get-Command Get-FileHash -ErrorAction Ignore)) {
        Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1" -NoClobber
    }
    $dir = Join-Path $env:LOCALAPPDATA 'Programs\tavily-cli'
    $exe = Join-Path $dir 'tavily-cli.exe'
    $repo = 'EnderLiquid/tavily-cli'
    $options = @{ UseBasicParsing = $true; TimeoutSec = 300 }
    if ($env:HTTPS_PROXY) { $options.Proxy = $env:HTTPS_PROXY }

    function Get-ReleaseText([string]$Uri) {
        $content = (Invoke-WebRequest @options -Uri $Uri).Content
        if ($content -is [byte[]]) { return [Text.Encoding]::UTF8.GetString($content) }
        return $content
    }

    $tls = [Net.ServicePointManager]::SecurityProtocol
    $temp = $null
    try {
        [Net.ServicePointManager]::SecurityProtocol = $tls -bor [Net.SecurityProtocolType]::Tls12
        if (-not $Version) {
            $info = Get-ReleaseText "https://api.github.com/repos/$repo/releases/latest" | ConvertFrom-Json
            $Version = $info.tag_name
        }
        if ($Version -cnotmatch '\Av?[0-9]+\.[0-9]+\.[0-9]+\z') { throw 'Expected version X.Y.Z.' }
        $Version = $Version.TrimStart('v')
        $asset = "tavily-cli-$Version-windows-x64.exe"
        $base = "https://github.com/$repo/releases/download/v$Version"
        $pattern = '^[A-Fa-f0-9]{64}\s+' + [regex]::Escape($asset) + '$'
        $lines = @((Get-ReleaseText "$base/SHA256SUMS.txt") -split '\r?\n' -cmatch $pattern)
        if ($lines.Count -ne 1) { throw "Missing or ambiguous SHA-256 for $asset." }
        $expected = $lines[0].Substring(0, 64)
        if ([IO.Directory]::Exists($dir) -and ([IO.File]::GetAttributes($dir) -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Refusing to install into a link: $dir"
        }
        $existing = [IO.File]::Exists($exe)
        if ($existing -and ([IO.File]::GetAttributes($exe) -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Refusing to replace a link: $exe"
        }
        if (-not $existing -or (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -ne $expected) {
            [IO.Directory]::CreateDirectory($dir) | Out-Null
            $temp = Join-Path $dir ([IO.Path]::GetRandomFileName())
            Invoke-WebRequest @options -Uri "$base/$asset" -OutFile $temp
            if ((Get-FileHash -LiteralPath $temp -Algorithm SHA256).Hash -ne $expected) {
                throw "SHA-256 mismatch: $asset"
            }
            if ($existing) {
                try {
                    [IO.File]::Replace($temp, $exe, [System.Management.Automation.Language.NullString]::Value)
                } catch {
                    throw "Cannot replace $exe. Close running tavily-cli processes and retry. $_"
                }
            } else {
                [IO.File]::Move($temp, $exe)
            }
        }
    } finally {
        [Net.ServicePointManager]::SecurityProtocol = $tls
        if ($temp -and [IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
    }

    $key = Get-Item -LiteralPath 'HKCU:\Environment'
    $path = $key.GetValue('Path', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    $kind = if ($null -eq $path) { 'ExpandString' } else { $key.GetValueKind('Path').ToString() }
    if ($kind -notin 'String', 'ExpandString') { throw 'Unsupported user Path registry type.' }
    $found = $false
    $parts = @(if ($path) {
        foreach ($item in ($path -split ';')) {
            $expanded = [Environment]::ExpandEnvironmentVariables($item.Trim().Trim('"')).Replace('/', '\').TrimEnd('\')
            if ($expanded -ne $dir) { $item }
            elseif (-not $found) { $item; $found = $true }
        }
    })
    if (-not $found) { $parts += $dir }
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
    Write-Output "tavily-cli $Version installed at $exe. Restart your terminal to refresh PATH."
}
