#requires -Version 5.1
<#
.SYNOPSIS
    Ensure the HarmonyOS 7 (API 26) phone emulator is downloaded, created, started and
    reachable over hdc. Idempotent: re-running only checks state.

.DESCRIPTION
    Steps (each skipped when already satisfied):
      1. accept the emulator licence agreements if needed (-license accept);
      2. save the default instance/image directories (-config);
      3. download the requested phone system image (-install ... -force) if missing;
      4. create the emulator instance (-create) if it does not exist;
      5. start it (-start) if it is not running; wait until hdc sees 127.0.0.1:<port>.

    The verified defaults are: instance dsh_remote_api26, image HarmonyOS 7.0.0(26.0.0),
    phone device type, image root D:\HarmonyOS\emulator\images,
    instance root D:\HarmonyOS\emulator\instances.

.PARAMETER Name
    Emulator instance name. Default: dsh_remote_api26
.PARAMETER OsVersion
    System image version. Default: HarmonyOS 7.0.0(26.0.0)
.PARAMETER DeviceType
    Emulator device type. Default: phone
.PARAMETER Recreate
    Delete and recreate the instance (keeps the downloaded image and virtual data? no:
    deleting the instance removes its data images).
.PARAMETER SkipImageDownload
    Fail instead of downloading a missing image.
.PARAMETER TimeoutSeconds
    Seconds to wait for the emulator to boot and hdc to list a target. Default: 240
.PARAMETER NoWait
    Launch and return immediately without waiting for hdc.
.PARAMETER CltRoot
    Optional CLT root override (passed to activate.ps1).

.EXAMPLE
    .\scripts\env\Start-HarmonyEmulator.ps1
.EXAMPLE
    .\scripts\env\Start-HarmonyEmulator.ps1 -Name dsh_remote_api26 -TimeoutSeconds 300
#>
[CmdletBinding()]
param(
    [string]$Name,
    [string]$OsVersion,
    [string]$DeviceType = 'phone',
    [string]$CltRoot,
    [switch]$Recreate,
    [switch]$SkipImageDownload,
    [int]$TimeoutSeconds = 240,
    [switch]$NoWait
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'activate.ps1') -CltRoot $CltRoot -Quiet

if (-not $Name) {
    if ($env:HARMONY_EMULATOR_INSTANCE) { $Name = $env:HARMONY_EMULATOR_INSTANCE } else { $Name = 'dsh_remote_api26' }
}
if (-not $OsVersion) {
    if ($env:HARMONY_EMULATOR_OS_VERSION) { $OsVersion = $env:HARMONY_EMULATOR_OS_VERSION } else { $OsVersion = 'HarmonyOS 7.0.0(26.0.0)' }
}

$emulatorHome = $env:HARMONY_EMULATOR_HOME
$instanceRoot = Join-Path $emulatorHome 'instances'
$imageRoot = Join-Path $emulatorHome 'images'
$screenshotRoot = Join-Path $emulatorHome 'screenshots'
$exe = Join-Path $env:HARMONY_CLT_ROOT 'emulator\Emulator.exe'
$hdc = Join-Path $env:HARMONY_CLT_ROOT 'sdk\default\openharmony\toolchains\hdc.exe'
New-Item -ItemType Directory -Force -Path $instanceRoot, $imageRoot, $screenshotRoot | Out-Null

function Get-EmulatorJson {
    param([string[]]$Arguments)
    $raw = (& $exe @Arguments 2>$null | Out-String).Trim()
    if (-not $raw -or $raw -eq '[Empty]') { return @() }
    $start = $raw.IndexOf('[')
    if ($start -lt 0) {
        $start = $raw.IndexOf('{')
        if ($start -lt 0) { return @() }
    }
    return @($raw.Substring($start) | ConvertFrom-Json)
}

function Get-HdcTargets {
    $lines = @(& $hdc list targets 2>$null | ForEach-Object { "$_".Trim() } | Where-Object { $_ -and $_ -ne '[Empty]' })
    return $lines
}

# 1. licence agreements ------------------------------------------------------
$emuConfig = Join-Path $env:LOCALAPPDATA 'Huawei\Emulator26.0\.emu_config'
$licenceAccepted = $false
if (Test-Path -LiteralPath $emuConfig) {
    $cfgText = Get-Content -LiteralPath $emuConfig -Raw
    $licenceAccepted = ($cfgText -match 'HarmonyOS_Software_Service_Agreement:agree')
}
if (-not $licenceAccepted) {
    Write-Host '[emulator] Accepting HarmonyOS emulator licence agreements (Emulator -license accept)...' -ForegroundColor Cyan
    & $exe -license accept *> $null
    if ($LASTEXITCODE -ne 0) { throw "Emulator -license accept failed with exit code $LASTEXITCODE" }
}

# 2. default instance/image directories -------------------------------------
& $exe -config -path $instanceRoot -imageRoot $imageRoot *> $null

# 3. system image -----------------------------------------------------------
$images = Get-EmulatorJson @('-imageList', '-deviceType', $DeviceType, '-downloaded', 'true')
$image = $images | Where-Object { $_.osVersion -eq $OsVersion -and $_.downloaded -eq 'true' } | Select-Object -First 1
if (-not $image) {
    if ($SkipImageDownload) {
        throw "Emulator image '$OsVersion' ($DeviceType) is not downloaded. Re-run without -SkipImageDownload (about 2.1 GB)."
    }
    Write-Host "[emulator] Image '$OsVersion' ($DeviceType) is not downloaded; running Emulator -install (about 2.1 GB)..." -ForegroundColor Cyan
    & $exe -install -deviceType $DeviceType -osVersion $OsVersion -imageRoot $imageRoot -force
    if ($LASTEXITCODE -ne 0) { throw "Emulator -install failed with exit code $LASTEXITCODE" }
    $images = Get-EmulatorJson @('-imageList', '-deviceType', $DeviceType, '-downloaded', 'true')
    $image = $images | Where-Object { $_.osVersion -eq $OsVersion -and $_.downloaded -eq 'true' } | Select-Object -First 1
    if (-not $image) { throw "Image '$OsVersion' still not listed as downloaded after install." }
}
Write-Host ("[emulator] Image ready: {0} (SoftWareVersion {1}, {2})" -f $OsVersion, $image.SoftWareVersion, $image.releaseType)

# 4. instance ----------------------------------------------------------------
$instances = Get-EmulatorJson @('-list', '-details')
$instance = $instances | Where-Object { $_.name -eq $Name } | Select-Object -First 1
if ($instance -and $Recreate) {
    Write-Host "[emulator] Deleting existing instance '$Name' (-Recreate)..." -ForegroundColor Yellow
    & $exe -delete $Name -instancePath $instanceRoot -force *> $null
    $instance = $null
}
if (-not $instance) {
    Write-Host "[emulator] Creating instance '$Name' ($DeviceType, $OsVersion)..." -ForegroundColor Cyan
    & $exe -create $Name -deviceType $DeviceType -osVersion $OsVersion -instancePath $instanceRoot -imageRoot $imageRoot
    if ($LASTEXITCODE -ne 0) { throw "Emulator -create failed with exit code $LASTEXITCODE" }
    $instances = Get-EmulatorJson @('-list', '-details')
    $instance = $instances | Where-Object { $_.name -eq $Name } | Select-Object -First 1
    if (-not $instance) { throw "Instance '$Name' was not found after -create." }
}
else {
    if ($instance.'os.osVersion' -ne $OsVersion) {
        Write-Warning ("Existing instance '{0}' uses '{1}' instead of '{2}'. Use -Recreate to rebuild it." -f $Name, $instance.'os.osVersion', $OsVersion)
    }
    Write-Host ("[emulator] Instance exists: {0} (api={1}, os={2})" -f $Name, $instance.'os.apiVersion', $instance.'os.osVersion')
}

# 5. start -------------------------------------------------------------------
if ($instance.isRunning -eq 'true') {
    Write-Host "[emulator] '$Name' is already running." -ForegroundColor Green
}
else {
    Write-Host "[emulator] Starting '$Name' (first boot takes roughly 40-90 seconds)..." -ForegroundColor Cyan
    $startArgs = @('-start', $Name, '-instancePath', $instanceRoot, '-imageRoot', $imageRoot)
    $proc = Start-Process -FilePath $exe -ArgumentList $startArgs -PassThru
    if ($NoWait) {
        Write-Host ("[emulator] Started pid {0}; not waiting (-NoWait)." -f $proc.Id)
        return
    }
}

if ($NoWait) { return }

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$target = $null
$lastState = ''
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 5
    $current = Get-EmulatorJson @('-list', '-details') | Where-Object { $_.name -eq $Name } | Select-Object -First 1
    $targets = @(Get-HdcTargets)
    $running = ($current -and $current.isRunning -eq 'true')
    $state = "running=$running targets=$($targets -join ',')"
    if ($state -ne $lastState) {
        Write-Host ("[emulator] waiting... {0}" -f $state)
        $lastState = $state
    }
    if ($running -and $targets.Count -gt 0) { $target = $targets[0]; break }
    if ($proc -and $proc.HasExited) {
        throw ("Emulator process exited early (exit code {0}). See {1}" -f $proc.ExitCode, (Join-Path $instanceRoot "$Name\Log\Emulator.log"))
    }
}

if (-not $target) {
    throw ("Timed out after {0}s waiting for '$Name' and an hdc target. Check {1}" -f $TimeoutSeconds, (Join-Path $instanceRoot "$Name\Log\Emulator.log"))
}

$current = Get-EmulatorJson @('-list', '-details') | Where-Object { $_.name -eq $Name } | Select-Object -First 1
Write-Host ''
Write-Host 'Emulator is READY' -ForegroundColor Green
Write-Host ("  name           : {0}" -f $Name)
Write-Host ("  os / api       : {0} / {1}" -f $current.'os.osVersion', $current.'os.apiVersion')
Write-Host ("  model          : {0} ({1})" -f $current.productModel, $current.deviceModel)
Write-Host ("  screen         : {0} x {1} @ {2} dpi, {3} inch" -f $current.'hw.lcd.single.width', $current.'hw.lcd.single.height', $current.'hw.lcd.density', $current.'hw.lcd.single.diagonalSize')
Write-Host ("  hdc target     : {0}" -f $target)
Write-Host ("  instance path  : {0}" -f $current.instancePath)
Write-Host ("  image root     : {0}" -f $current.imageRoot)
Write-Host ''
Write-Host 'Useful next commands:'
Write-Host ("  hdc -t {0} install -r <path-to.hap>" -f $target)
Write-Host ("  hdc -t {0} shell aa start -a EntryAbility -b <bundleName>" -f $target)
Write-Host ("  Emulator -instance {0} -screenshot -screenshotPath `"{1}`"" -f $Name, $screenshotRoot)
Write-Host '  .\scripts\env\Stop-HarmonyEmulator.ps1'
return $target
