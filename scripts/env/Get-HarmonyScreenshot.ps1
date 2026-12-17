#requires -Version 5.1
<#
.SYNOPSIS
    Take a screenshot of the running HarmonyOS emulator and return the saved PNG path.

.DESCRIPTION
    Uses the emulator scenario command
        Emulator -instance <Name> -screenshot -screenshotPath <OutDir>
    The emulator writes a timestamped file such as Screenshot_2026-12-17T175011.png into
    OutDir. The file appears asynchronously (it can be 0 bytes for a second), so this
    script waits until a new non-empty PNG is present.

    Note: the CLI -screenshotPath is a directory, not a file name. The emulator picks the
    file name itself.

.EXAMPLE
    .\scripts\env\Get-HarmonyScreenshot.ps1
.EXAMPLE
    $png = .\scripts\env\Get-HarmonyScreenshot.ps1 -OutDir C:\Users\sun\AppData\Local\Temp\harmony-env-scratch\screenshots
#>
[CmdletBinding()]
param(
    [string]$Instance,
    [string]$OutDir,
    [string]$CltRoot,
    [int]$TimeoutSeconds = 30
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'activate.ps1') -CltRoot $CltRoot -Quiet

if (-not $Instance) { $Instance = $env:HARMONY_EMULATOR_INSTANCE }
if (-not $OutDir) { $OutDir = Join-Path $env:HARMONY_EMULATOR_HOME 'screenshots' }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = [System.IO.Path]::GetFullPath($OutDir).TrimEnd('\')
$exe = Join-Path $env:HARMONY_CLT_ROOT 'emulator\Emulator.exe'

$before = @{}
Get-ChildItem -LiteralPath $OutDir -Filter '*.png' -File -ErrorAction SilentlyContinue | ForEach-Object { $before[$_.FullName] = $true }

& $exe -instance $Instance -screenshot -screenshotPath $OutDir
if ($LASTEXITCODE -ne 0) { throw "Emulator -screenshot failed with exit code $LASTEXITCODE" }

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$shot = $null
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 500
    $candidates = @(Get-ChildItem -LiteralPath $OutDir -Filter '*.png' -File -ErrorAction SilentlyContinue |
        Where-Object { -not $before.ContainsKey($_.FullName) -and $_.Length -gt 0 } |
        Sort-Object LastWriteTime -Descending)
    if ($candidates.Count -gt 0) { $shot = $candidates[0]; break }
    # Fallback: the emulator may reuse/overwrite a same-second filename that existed before.
    $any = @(Get-ChildItem -LiteralPath $OutDir -Filter '*.png' -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Length -gt 0 -and $_.LastWriteTime -gt (Get-Date).AddSeconds(-$TimeoutSeconds - 5) } |
        Sort-Object LastWriteTime -Descending)
    if ($any.Count -gt 0) { $shot = $any[0]; break }
}
if (-not $shot) { throw "No new non-empty screenshot appeared in $OutDir within ${TimeoutSeconds}s." }

Write-Host ("Screenshot: {0}  ({1:N0} bytes)" -f $shot.FullName, $shot.Length) -ForegroundColor Green
return $shot.FullName
