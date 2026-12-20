$ErrorActionPreference = 'Stop'
$install = Join-Path $PSScriptRoot '..\scripts\install.ps1'
$uninstall = Join-Path $PSScriptRoot '..\scripts\uninstall.ps1'
$root = Join-Path $PSScriptRoot "..\.agents\temp\install ps-$([guid]::NewGuid())"
$original = '%USERPROFILE%\bin;C:\User Tools'
$fixture = [pscustomobject]@{ Path = $original; Fault = ''; Kind = 'ExpandString' }
function Assert($condition, $name) { if (-not $condition) { throw $name } }

# 用内存对象代替注册表和环境广播，不修改实际用户 PATH。
class TavilyCliPath { static [void] Notify() {} }
$fixture | Add-Member ScriptMethod GetValue {
    param($name, $default, $mode)
    Assert ($mode -eq 'DoNotExpandEnvironmentNames') '不能展开已有变量'
    $this.Path
}
$fixture | Add-Member ScriptMethod GetValueKind { $this.Kind }
function Get-Item($LiteralPath) {
    Assert ($LiteralPath -eq 'HKCU:\Environment') '错误的注册表路径'
    $fixture
}
function New-ItemProperty($LiteralPath, $Name, $PropertyType, $Value, [switch]$Force) {
    Assert ($Name -eq 'Path' -and $PropertyType -eq $fixture.Kind -and $LiteralPath -eq 'HKCU:\Environment') '保留 Path 类型'
    $fixture.Path = $Value
}
function Invoke-WebRequest($Uri, $OutFile, $TimeoutSec, $Proxy, [switch]$UseBasicParsing) {
    if ($Uri -eq 'https://api.github.com/repos/EnderLiquid/tavily-cli/releases/latest') {
        return @{ Content = '{"tag_name":"v1.0.0"}' }
    }
    Assert ($Uri -match '^https://github.com/EnderLiquid/tavily-cli/releases/download/v([0-9.]+)/(.+)$') '资源路径'
    $v = $Matches[1]
    $asset = "tavily-cli-$v-windows-x64.exe"
    if ($Matches[2] -eq 'SHA256SUMS.txt') {
        $payload = Join-Path $root 'payload'
        [IO.File]::WriteAllText($payload, $v)
        $hash = (Get-FileHash -LiteralPath $payload).Hash.ToLowerInvariant()
        return @{ Content = [Text.Encoding]::UTF8.GetBytes("$hash  $asset") }
    }
    Assert ($Matches[2] -eq $asset) 'Windows 资源名'
    if ($fixture.Fault -eq 'offline') { throw 'offline' }
    if ($fixture.Fault -eq 'corrupt') { $v = 'broken' }
    [IO.File]::WriteAllText($OutFile, $v)
}

$saved = $env:LOCALAPPDATA, $env:USERPROFILE, $env:TAVILY_CLI_HOME, $env:TAVILY_CLI_VERSION
try {
    $env:LOCALAPPDATA = $env:USERPROFILE = $root
    $env:TAVILY_CLI_HOME = Join-Path $root 'other'
    $env:TAVILY_CLI_VERSION = $null
    $data = Join-Path $root '.tavily-cli'
    $dir = Join-Path $root 'Programs\tavily-cli'
    $exe = Join-Path $dir 'tavily-cli.exe'
    [IO.Directory]::CreateDirectory($data) | Out-Null
    [IO.Directory]::CreateDirectory($env:TAVILY_CLI_HOME) | Out-Null
    [IO.File]::WriteAllText("$data\config.json", '{}')
    [IO.File]::WriteAllText("$env:TAVILY_CLI_HOME\state.json", '{}')
    & { [IO.File]::ReadAllText($install) | Invoke-Expression }
    $fixture.Fault = 'offline'
    & $install -Version v1.0.0
    Assert ($fixture.Path -ceq "$original;$dir") '重复安装不重复添加 PATH'
    foreach ($issue in 'offline', 'corrupt') {
        $fixture.Fault = $issue
        $failed = $false
        try { & $install -Version 2.0.0 } catch { $failed = $true }
        Assert ($failed -and [IO.File]::ReadAllText($exe) -eq '1.0.0') '失败保留旧文件'
    }
    $fixture.Fault = ''
    $env:TAVILY_CLI_VERSION = '2.0.0'
    $handle = [IO.File]::Open($exe, 'Open', 'Read', 'Read')
    try {
        $blocked = $false
        try { & $install } catch { $blocked = $_.Exception.Message -like 'Cannot replace*' }
        Assert ($blocked -and [IO.File]::ReadAllText($exe) -eq '1.0.0') '旧文件被占用时保留原安装'
    } finally { $handle.Dispose() }
    & $install
    Assert ([IO.File]::ReadAllText($exe) -eq '2.0.0') '升级成功'
    & $uninstall
    Assert ($fixture.Path -ceq $original -and [IO.File]::Exists("$data\config.json") -and -not [IO.File]::Exists($exe)) '还原 PATH 并保留数据'
    & $uninstall -Purge
    Assert (-not [IO.Directory]::Exists($data) -and [IO.File]::Exists("$env:TAVILY_CLI_HOME\state.json")) '仅清理默认目录'
} finally {
    $env:LOCALAPPDATA, $env:USERPROFILE, $env:TAVILY_CLI_HOME, $env:TAVILY_CLI_VERSION = $saved
}
