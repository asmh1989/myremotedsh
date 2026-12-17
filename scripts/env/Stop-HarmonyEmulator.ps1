#requires -Version 5.1
<#
.SYNOPSIS
    Stop a running HarmonyOS emulator instance and wait until hdc no longer lists it.

.DESCRIPTION
    Runs `Emulator -stop <Name>` and waits for the instance's isRunning flag to become
    false (and for the hdc target to disappear, unless another target remains).

.EXAMPLE
    .\scripts\env\Stop-HarmonyEmulator.ps1
.EXAMPLE
    .\scripts\env\Stop-HarmonyEmulator.ps1 -Name dsh_remote_api26
#>
[CmdletBinding()]
param(
    [string]$Name,
    [string]$CltRoot,
    [int]$TimeoutSeconds = 90
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'activate.ps1') -CltRoot $CltRoot -Quiet

if (-not $Name) { $Name = $env:HARMONY_EMULATOR_INSTANCE }
$exe = Join-Path $env:HARMONY_CLT_ROOT 'emulator\Emulator.exe'
$hdc = Join-Path $env:HARMONY_CLT_ROOT 'sdk\default\openharmony\toolchains\hdc.exe'

function Get-InstanceState {
    $raw = (& $exe -list -details 2>$null | Out-String).Trim()
    if (-not $raw -or $raw -eq '[Empty]') { return $null }
    $start = $raw.IndexOf('[')
    if ($start -lt 0) { return $null }
    return (@($raw.Substring($start) | ConvertFrom-Json) | Where-Object { $_.name -eq $Name } | Select-Object -First 1)
}

$state = Get-InstanceState
if (-not $state) {
    Write-Host "[emulator] Instance '$Name' does not exist; nothing to stop."
    return
}
if ($state.isRunning -ne 'true') {
    Write-Host "[emulator] Instance '$Name' is not running."
    return
}

Write-Host ("[emulator] Stopping '{0}'..." -f $Name) -ForegroundColor Cyan
& $exe -stop $Name
if ($LASTEXITCODE -ne 0) { throw "Emulator -stop failed with exit code $LASTEXITCODE" }

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$stopped = $false
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 2
    $state = Get-InstanceState
    if (-not $state -or $state.isRunning -ne 'true') { $stopped = $true; break }
}
if (-not $stopped) { throw "Timed out after ${TimeoutSeconds}s waiting for '$Name' to stop." }

$targets = @(& $hdc list targets 2>$null | ForEach-Object { "$_".Trim() } | Where-Object { $_ -and $_ -ne '[Empty]' })
if ($targets.Count -eq 0) {
    Write-Host ("[emulator] '{0}' stopped; hdc has no targets." -f $Name) -ForegroundColor Green
}
else {
    Write-Host ("[emulator] '{0}' stopped; other hdc targets remain: {1}" -f $Name, ($targets -join ', ')) -ForegroundColor Yellow
}
