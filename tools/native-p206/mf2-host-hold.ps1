param(
  [Parameter(Mandatory = $true)][int]$TargetPid,
  [int]$TimeoutSec = 120,
  [Parameter(Mandatory = $true)][string]$ReadyFile,
  [Parameter(Mandatory = $true)][string]$ResumeFile,
  [Parameter(Mandatory = $true)][string]$DoneFile
)

$ErrorActionPreference = 'Stop'
if ($TargetPid -eq $PID) { throw 'Refusing to suspend the helper process itself' }
if ($TimeoutSec -lt 1 -or $TimeoutSec -gt 600) { throw 'TimeoutSec must be between 1 and 600' }

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class Mf2HostSuspender {
  [DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h);
  [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr h);
}
"@

$proc = Get-Process -Id $TargetPid -ErrorAction Stop
$handle = $proc.Handle
$status = [Mf2HostSuspender]::NtSuspendProcess($handle)
[IO.File]::WriteAllText($ReadyFile, [string]$status)

$deadline = (Get-Date).AddSeconds($TimeoutSec)
$reason = 'timeout'
try {
  while (-not (Test-Path -LiteralPath $ResumeFile) -and (Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 50
  }
  if (Test-Path -LiteralPath $ResumeFile) { $reason = 'requested' }
} finally {
  $res = [Mf2HostSuspender]::NtResumeProcess($handle)
  [IO.File]::WriteAllText($DoneFile, "$reason $res")
}
