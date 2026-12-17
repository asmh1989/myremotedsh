#requires -Version 5.1
<#
.SYNOPSIS
    Build a HarmonyOS 7 (API 26) ArkTS project with the installed Command Line Tools.

.DESCRIPTION
    Runs `ohpm install --all` (unless -SkipOhpm) and
    `hvigorw assembleHap --mode module -p product=<Product> -p buildMode=<BuildMode> --no-daemon`
    in the given project directory, using the environment from activate.ps1.

    With -Unsigned it also passes -p properties.enableSignTask=false, which is the path
    verified by this setup (the emulator accepts unsigned HAPs). Without -Unsigned,
    hvigor uses the signingConfig declared in build-profile.json5 if there is one.

.PARAMETER ProjectDir
    Root of the HarmonyOS project (the folder containing build-profile.json5 and hvigorfile.ts).
.PARAMETER Product
    Product name in build-profile.json5 app.products. Default: default
.PARAMETER BuildMode
    debug or release. Default: debug
.PARAMETER Unsigned
    Force unsigned output (-p properties.enableSignTask=false).
.PARAMETER SkipOhpm
    Do not run `ohpm install --all`.
.PARAMETER CltRoot
    Optional CLT root override (passed to activate.ps1).

.EXAMPLE
    .\scripts\env\Invoke-HarmonyBuild.ps1 -ProjectDir C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\hello -Unsigned
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$ProjectDir,
    [string]$Product = 'default',
    [ValidateSet('debug', 'release')]
    [string]$BuildMode = 'debug',
    [switch]$Unsigned,
    [switch]$SkipOhpm,
    [string]$CltRoot
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'activate.ps1') -CltRoot $CltRoot -Quiet

if (-not (Test-Path -LiteralPath $ProjectDir)) {
    throw "ProjectDir not found: $ProjectDir"
}
$ProjectDir = [System.IO.Path]::GetFullPath($ProjectDir).TrimEnd('\')
foreach ($requiredFile in 'build-profile.json5', 'hvigorfile.ts', 'oh-package.json5') {
    if (-not (Test-Path -LiteralPath (Join-Path $ProjectDir $requiredFile))) {
        throw "Not a HarmonyOS project root (missing $requiredFile): $ProjectDir"
    }
}

$ohpm = Join-Path $env:HARMONY_CLT_ROOT 'bin\ohpm.bat'
$hvigorw = Join-Path $env:HARMONY_CLT_ROOT 'bin\hvigorw.bat'

Push-Location -LiteralPath $ProjectDir
try {
    if (-not $SkipOhpm) {
        Write-Host "[build] ohpm install --all  (cwd=$ProjectDir)" -ForegroundColor Cyan
        & $ohpm install --all
        if ($LASTEXITCODE -ne 0) { throw "ohpm install --all failed with exit code $LASTEXITCODE" }
    }

    $hvigorArgs = @(
        'assembleHap',
        '--mode', 'module',
        '-p', "product=$Product",
        '-p', "buildMode=$BuildMode",
        '--no-daemon'
    )
    if ($Unsigned) {
        $hvigorArgs += @('-p', 'properties.enableSignTask=false')
    }

    Write-Host ("[build] hvigorw " + ($hvigorArgs -join ' ')) -ForegroundColor Cyan
    & $hvigorw @hvigorArgs
    $hvigorExit = $LASTEXITCODE
    if ($hvigorExit -ne 0) {
        throw "hvigorw assembleHap failed with exit code $hvigorExit (see output above; build log under .hvigor\outputs\build-logs\build.log)"
    }

    $haps = @(Get-ChildItem -LiteralPath (Join-Path $ProjectDir 'entry\build') -Recurse -Filter '*.hap' -File -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending)
    if ($haps.Count -eq 0) {
        $haps = @(Get-ChildItem -LiteralPath $ProjectDir -Recurse -Filter '*.hap' -File -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -notmatch '\\oh_modules\\' } | Sort-Object LastWriteTime -Descending)
    }
    Write-Host ''
    Write-Host '[build] BUILD SUCCESSFUL' -ForegroundColor Green
    foreach ($h in $haps) {
        Write-Host ("  HAP: {0}  ({1:N0} bytes, {2})" -f $h.FullName, $h.Length, $h.LastWriteTime)
    }
    # Return just paths so callers that capture output get clean strings.
    return @($haps | ForEach-Object { $_.FullName })
}
finally {
    Pop-Location
}
