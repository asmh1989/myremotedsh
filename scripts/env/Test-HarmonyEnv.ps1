#requires -Version 5.1
<#
.SYNOPSIS
    Health check for the HarmonyOS 7 (API 26) toolchain installed on this machine.

.DESCRIPTION
    Dot-source or run this script. It activates the environment (activate.ps1), prints the
    versions of hvigorw / ohpm / hdc / Emulator / node / java, then reports the connected
    HDC targets and the emulator instances.

.EXAMPLE
    . .\scripts\env\Test-HarmonyEnv.ps1
.EXAMPLE
    pwsh -NoProfile -File .\scripts\env\Test-HarmonyEnv.ps1
#>
[CmdletBinding()]
param(
    [string]$CltRoot,
    [string]$JavaHome
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'activate.ps1') -CltRoot $CltRoot -JavaHome $JavaHome -Quiet

$script:failed = 0
function Write-Section([string]$Title) {
    Write-Host ''
    Write-Host "== $Title ==" -ForegroundColor Cyan
}
function Invoke-Check([string]$Label, [scriptblock]$Body) {
    try {
        $out = & $Body 2>&1 | Out-String
        $out = $out.Trim()
        if ($LASTEXITCODE -ne 0 -and $null -ne $LASTEXITCODE) {
            Write-Host ("[FAIL] {0}: exit {1}" -f $Label, $LASTEXITCODE) -ForegroundColor Red
            if ($out) { Write-Host $out }
            $script:failed++
        }
        else {
            Write-Host ("[ OK ] {0}" -f $Label) -ForegroundColor Green
            if ($out) { Write-Host $out }
        }
    }
    catch {
        Write-Host ("[FAIL] {0}: {1}" -f $Label, $_.Exception.Message) -ForegroundColor Red
        $script:failed++
    }
}

Write-Section 'Environment'
Write-Host "DEVECO_SDK_HOME    = $env:DEVECO_SDK_HOME"
Write-Host "DEVECO_NODE_HOME   = $env:DEVECO_NODE_HOME"
Write-Host "JAVA_HOME          = $env:JAVA_HOME"
Write-Host "HARMONY_CLT_ROOT   = $env:HARMONY_CLT_ROOT"
Write-Host "Emulator home      = $env:HARMONY_EMULATOR_HOME"
Write-Host "Emulator instance  = $env:HARMONY_EMULATOR_INSTANCE"

Write-Section 'Versions'
Invoke-Check 'hvigorw -v' { hvigorw -v }
Invoke-Check 'ohpm -v' { ohpm -v }
Invoke-Check 'hdc -v' { hdc -v }
Invoke-Check 'Emulator -version' { Emulator -version }
Invoke-Check 'node -v (CLT bundled)' { node -v }
Invoke-Check 'java -version (JDK 21)' { java -version }
$versionTxt = Join-Path $env:HARMONY_CLT_ROOT 'version.txt'
if (Test-Path -LiteralPath $versionTxt) {
    Write-Host '-- version.txt --'
    Get-Content -LiteralPath $versionTxt
}

Write-Section 'HDC targets'
$targets = @(& hdc list targets 2>&1 | ForEach-Object { "$_".Trim() } | Where-Object { $_ -and $_ -notmatch '^\[Empty\]$' })
if ($targets.Count -eq 0) {
    Write-Host 'No HDC target. Run .\scripts\env\Start-HarmonyEmulator.ps1 first.' -ForegroundColor Yellow
}
else {
    $targets | ForEach-Object { Write-Host "target: $_" -ForegroundColor Green }
}

Write-Section 'Emulator instances'
$emuListOut = (& Emulator -list -details 2>$null | Out-String).Trim()
if ($emuListOut -and $emuListOut -notmatch '^\[Empty\]') {
    try {
        $jsonStart = $emuListOut.IndexOf('[')
        $instances = @($emuListOut.Substring($jsonStart) | ConvertFrom-Json)
        foreach ($i in $instances) {
            Write-Host ("name={0}  os={1}  api={2}  running={3}  type={4}  screen={5}x{6}@{7}dpi  model={8}" -f `
                    $i.name, $i.'os.osVersion', $i.'os.apiVersion', $i.isRunning, $i.deviceType, `
                    $i.'hw.lcd.single.width', $i.'hw.lcd.single.height', $i.'hw.lcd.density', $i.productModel)
            Write-Host ("  instancePath={0}" -f $i.instancePath)
            Write-Host ("  imageRoot={0}" -f $i.imageRoot)
        }
    }
    catch {
        Write-Host $emuListOut
    }
}
else {
    Write-Host 'No emulator instance (create one with Start-HarmonyEmulator.ps1).'
}

Write-Section 'Summary'
if ($script:failed -gt 0) {
    Write-Host ("$($script:failed) check(s) FAILED.") -ForegroundColor Red
    if ($MyInvocation.InvocationName -eq '.') { return }   # dot-sourced: don't close the caller's shell
    exit 1
}
Write-Host 'All toolchain checks passed.' -ForegroundColor Green
