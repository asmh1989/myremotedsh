<#
.SYNOPSIS
    Activate the HarmonyOS 7 (API 26) command-line toolchain in the current PowerShell session.

.DESCRIPTION
    Dot-source this file so the environment changes stay in your shell:

        . D:\git\myremotedsh\scripts\env\activate.ps1

    It sets DEVECO_SDK_HOME, DEVECO_NODE_HOME, JAVA_HOME and DEVECO_CLI_CLT_PATH and puts
    hvigorw / ohpm / hdc / node / Emulator / java on PATH for the current process.

    -Persistent additionally writes the values to the *user* environment (no admin
    required).  The operation is idempotent: running it repeatedly never duplicates
    PATH entries.  The machine-level DEVECO_SDK_HOME / JAVA_HOME still point at the old,
    deleted "C:\Program Files\Huawei\DevEco Studio" tree; per-user variables override
    them for interactive logons.

    Paths can be overridden with parameters or with the HARMONY_CLT_ROOT,
    HARMONY_JAVA_HOME and HARMONY_EMULATOR_HOME environment variables.

.PARAMETER CltRoot
    Command Line Tools root. Default: D:\HarmonyOS\command-line-tools
.PARAMETER JavaHome
    JDK 21 home used by PackageHap (app_packing_tool.jar).
    Default: auto-detect D:\HarmonyOS\jdk\*\bin\java.exe
.PARAMETER EmulatorHome
    Root for emulator images / instances. Default: D:\HarmonyOS\emulator
.PARAMETER Persistent
    Also persist the variables and PATH additions at User scope.
.PARAMETER Quiet
    Do not print the activation summary.

.EXAMPLE
    . .\scripts\env\activate.ps1

.EXAMPLE
    . .\scripts\env\activate.ps1 -Persistent

.EXAMPLE
    pwsh -NoProfile -Command ". .\scripts\env\activate.ps1; hvigorw -v"
#>
[CmdletBinding()]
param(
    [string]$CltRoot,
    [string]$JavaHome,
    [string]$EmulatorHome,
    [switch]$Persistent,
    [switch]$Quiet
)

$previousEap = $ErrorActionPreference
$ErrorActionPreference = 'Stop'
$script:__harmonyActivateOk = $false

try {
    # ---------- defaults / overrides ----------
    if (-not $CltRoot) {
        if ($env:HARMONY_CLT_ROOT) { $CltRoot = $env:HARMONY_CLT_ROOT }
        else { $CltRoot = 'D:\HarmonyOS\command-line-tools' }
    }
    if (-not $EmulatorHome) {
        if ($env:HARMONY_EMULATOR_HOME) { $EmulatorHome = $env:HARMONY_EMULATOR_HOME }
        else { $EmulatorHome = 'D:\HarmonyOS\emulator' }
    }
    $CltRoot = [System.IO.Path]::GetFullPath($CltRoot).TrimEnd('\')
    $EmulatorHome = [System.IO.Path]::GetFullPath($EmulatorHome).TrimEnd('\')

    $required = @(
        (Join-Path $CltRoot 'bin\hvigorw.bat'),
        (Join-Path $CltRoot 'bin\ohpm.bat'),
        (Join-Path $CltRoot 'sdk\default\openharmony\toolchains\hdc.exe'),
        (Join-Path $CltRoot 'tool\node\node.exe'),
        (Join-Path $CltRoot 'emulator\Emulator.exe')
    )
    $missing = @($required | Where-Object { -not (Test-Path -LiteralPath $_) })
    if ($missing.Count -gt 0) {
        throw ("HarmonyOS Command Line Tools 26.0.0.865 not found under '$CltRoot'. " +
            "Missing: $($missing -join ', '). See docs/environment.md for the install layout.")
    }

    # ---------- resolve JDK 21 ----------
    if (-not $JavaHome) {
        if ($env:HARMONY_JAVA_HOME -and (Test-Path -LiteralPath (Join-Path $env:HARMONY_JAVA_HOME 'bin\java.exe'))) {
            $JavaHome = $env:HARMONY_JAVA_HOME
        }
        elseif ($env:JAVA_HOME -and (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
            $JavaHome = $env:JAVA_HOME
        }
        else {
            $jdkCandidates = @(Get-ChildItem -Path 'D:\HarmonyOS\jdk' -Directory -ErrorAction SilentlyContinue |
                Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin\java.exe') } |
                Sort-Object Name -Descending)
            if ($jdkCandidates.Count -gt 0) {
                $JavaHome = $jdkCandidates[0].FullName
            }
            else {
                $javaCmd = Get-Command java.exe -ErrorAction SilentlyContinue
                if ($javaCmd) { $JavaHome = Split-Path -Parent (Split-Path -Parent $javaCmd.Source) }
            }
        }
    }
    if (-not $JavaHome -or -not (Test-Path -LiteralPath (Join-Path $JavaHome 'bin\java.exe'))) {
        throw ("JDK 21 not found (needed by PackageHap: app_packing_tool.jar). " +
            "Expected e.g. D:\HarmonyOS\jdk\jdk-21.0.13.1+2. See docs/environment.md 'JDK' section.")
    }
    $JavaHome = [System.IO.Path]::GetFullPath($JavaHome).TrimEnd('\')

    # ---------- PATH entries for this process ----------
    $toolPaths = @(
        (Join-Path $CltRoot 'bin'),
        (Join-Path $CltRoot 'emulator'),
        (Join-Path $CltRoot 'sdk\default\openharmony\toolchains'),
        (Join-Path $CltRoot 'tool\node'),
        (Join-Path $JavaHome 'bin')
    ) | ForEach-Object { $_.TrimEnd('\') }

    $currentEntries = @($env:Path -split ';' | Where-Object { $_ -ne '' })
    $keptEntries = @($currentEntries | Where-Object { $toolPaths -notcontains $_.TrimEnd('\') })
    $env:Path = (@($toolPaths) + $keptEntries) -join ';'

    # ---------- environment variables for this process ----------
    $sdkHome = Join-Path $CltRoot 'sdk'
    $nodeHome = Join-Path $CltRoot 'tool\node'
    $instanceName = 'dsh_remote_api26'
    $osVersion = 'HarmonyOS 7.0.0(26.0.0)'

    $env:DEVECO_SDK_HOME = $sdkHome
    $env:DEVECO_NODE_HOME = $nodeHome
    $env:JAVA_HOME = $JavaHome
    $env:DEVECO_CLI_CLT_PATH = $CltRoot
    $env:HARMONY_CLT_ROOT = $CltRoot
    $env:HARMONY_JAVA_HOME = $JavaHome
    $env:HARMONY_EMULATOR_HOME = $EmulatorHome
    $env:HARMONY_EMULATOR_INSTANCE = $instanceName
    $env:HARMONY_EMULATOR_OS_VERSION = $osVersion

    # ---------- optional persistent (User scope) ----------
    if ($Persistent) {
        $userVars = [ordered]@{
            DEVECO_SDK_HOME          = $sdkHome
            DEVECO_NODE_HOME         = $nodeHome
            JAVA_HOME                = $JavaHome
            DEVECO_CLI_CLT_PATH      = $CltRoot
            HARMONY_CLT_ROOT         = $CltRoot
            HARMONY_JAVA_HOME        = $JavaHome
            HARMONY_EMULATOR_HOME    = $EmulatorHome
            HARMONY_EMULATOR_INSTANCE = $instanceName
            HARMONY_EMULATOR_OS_VERSION = $osVersion
        }

        # Update user PATH at the registry level so existing %VAR% entries stay raw
        # (REG_EXPAND_SZ) and are not expanded or duplicated.
        $envChanged = $false
        $broadcasted = $false
        $envKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
        if (-not $envKey) { throw 'Cannot open HKCU\Environment for writing.' }
        try {
            $rawUserPath = [string]$envKey.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
            $userEntries = @($rawUserPath -split ';' | Where-Object { $_ -ne '' })
            $missingEntries = @($toolPaths | Where-Object { $userEntries -notcontains $_.TrimEnd('\') })
            if ($missingEntries.Count -gt 0) {
                $newRawUserPath = (@($missingEntries) + $userEntries) -join ';'
                $envKey.SetValue('Path', $newRawUserPath, [Microsoft.Win32.RegistryValueKind]::ExpandString)
                $envChanged = $true
            }
        }
        finally {
            $envKey.Close()
        }

        # User-scope variables take precedence over the stale machine-scope values.
        # SetEnvironmentVariable also broadcasts WM_SETTINGCHANGE, which can take a
        # while if some top-level window is busy; only write values that changed so
        # repeated runs are fast (and idempotent).
        foreach ($entry in $userVars.GetEnumerator()) {
            $wanted = [string]$entry.Value
            $currentUserValue = [Environment]::GetEnvironmentVariable($entry.Key, 'User')
            if ($currentUserValue -ne $wanted) {
                [Environment]::SetEnvironmentVariable($entry.Key, $wanted, 'User')
                $envChanged = $true
                $broadcasted = $true
            }
        }
        if ($envChanged -and -not $broadcasted) {
            # PATH was updated but no scalar changed: force the environment broadcast.
            [Environment]::SetEnvironmentVariable('HARMONY_EMULATOR_OS_VERSION', $osVersion, 'User')
        }
    }

    $script:__harmonyActivateOk = $true

    if (-not $Quiet) {
        Write-Host 'HarmonyOS 7 (API 26) toolchain environment activated for this PowerShell session:' -ForegroundColor Green
        Write-Host ("  DEVECO_SDK_HOME   = {0}" -f $env:DEVECO_SDK_HOME)
        Write-Host ("  DEVECO_NODE_HOME  = {0}" -f $env:DEVECO_NODE_HOME)
        Write-Host ("  JAVA_HOME         = {0}" -f $env:JAVA_HOME)
        Write-Host ("  CLT root          = {0}" -f $CltRoot)
        Write-Host ("  Emulator home     = {0}" -f $EmulatorHome)
        Write-Host ("  Emulator instance = {0}  ({1})" -f $instanceName, $osVersion)
        Write-Host '  Tools on PATH: hvigorw, ohpm, hdc, node, Emulator, java'
        Write-Host '  Next: . .\scripts\env\Test-HarmonyEnv.ps1   (or run hvigorw in the project)'
        if ($Persistent) {
            Write-Host '  User-level environment updated (new terminals / logons pick it up; current session is already set).' -ForegroundColor Yellow
        }
    }
}
finally {
    $ErrorActionPreference = $previousEap
}
