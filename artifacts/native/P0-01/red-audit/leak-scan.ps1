#requires -Version 5.1
<#
  red-verifier 泄漏扫描（只读）。
  扫描范围：仓库内所有 git 未跟踪 / 已忽略的 artifacts/native 文件、docs、artifacts、tools、scripts、tests，
  外加 tracked 文本（用于确认没有新增泄漏）。
  不打印任何疑似秘密的完整值；只输出 文件:行号 + 规则 + 脱敏片段。
  额外：用 %TEMP% 下若干隔离 runtime 的 owner-url token / credentials secret / anonymous-user-id / deviceId
  作为“已知秘密”，在仓库文本里做字面量反查（只报命中文件与行号，不回显秘密）。
#>
[CmdletBinding()]
param(
  [string]$Root = 'D:\git\myremotedsh',
  [string]$OutFile = 'D:\git\myremotedsh\artifacts\native\P0-01\red-audit\leak-scan.txt'
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $Root

$out = [System.Collections.Generic.List[string]]::new()
function W([string]$s) { $out.Add($s); Write-Host $s }

# ---- 1. text file universe -------------------------------------------------
$skipDirs = @('\.git\', '\app\entry\build\', '\app\.hvigor\', '\.hvigor\', '\node_modules\', '\oh_modules\', '\artifacts\screenshots\', '\artifacts\native\P0-01\web\*.png')
$binaryExt = @('.png','.jpg','.jpeg','.webp','.gif','.hap','.asar','.jar','.zip','.db','.sqlite','.so','.dll','.exe','.bin','.ico','.ttf','.woff','.woff2')
function Get-ScopedFiles {
  $all = @(Get-ChildItem -LiteralPath $Root -Recurse -File -Force -ErrorAction SilentlyContinue)
  $all | Where-Object {
    $p = $_.FullName
    if ($p -match '\\\.git\\') { return $false }
    if ($p -match '\\app\\entry\\build\\' -or $p -match '\\app\\\.hvigor\\' -or $p -match '\\\.hvigor\\' -or $p -match '\\node_modules\\' -or $p -match '\\oh_modules\\') { return $false }
    if ($binaryExt -contains $_.Extension.ToLowerInvariant()) { return $false }
    return $true
  }
}
$files = Get-ScopedFiles
W "== red-verifier leak scan $(Get-Date -Format o) =="
W "root=$Root"
W "text files scanned: $($files.Count)"
W ""

# ---- 2. pattern rules ------------------------------------------------------
# Each rule: name, regex, group (0=whole match), redact-len
$rules = @(
  @{ n='json-secret-key'; r='"(?:token|secret|apiKey|api_key|password|cookie|authorization|ownerUrl|owner-url|privateKey|pairingSecret|cookieValue|accessToken|refreshToken)"\s*:\s*"[^"]{6,}"' },
  @{ n='cookie-remote-pair'; r='dsh-remote-[A-Za-z0-9_-]{8,}\s*=\s*[^\s;''"<>]{6,}' },
  @{ n='cookie-auth-pair';   r='dsh-auth-[A-Za-z0-9_-]{2,}\s*=\s*[^\s;''"<>]{6,}' },
  @{ n='set-cookie-or-cookie-header'; r='(?m)^\s*(?:set-)?cookie\s*:\s*\S{12,}' },
  @{ n='authorization-bearer'; r='(?i)authorization\s*:\s*bearer\s+[A-Za-z0-9._~+/-]{12,}' },
  @{ n='x-dsh-auth-token'; r='(?i)x-dsh-auth-token\s*[:=]' },
  @{ n='jwt'; r='eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}' },
  @{ n='api-key-sk'; r='\bsk-[A-Za-z0-9_-]{16,}' },
  @{ n='token-assignment'; r='(?i)(?:[?&]|\b)token\s*[=:]\s*[''"]?[A-Za-z0-9._~%+/-]{16,}' },
  @{ n='secret-assignment'; r='(?i)\bsecret\s*[=:]\s*[''"]?[A-Za-z0-9._~%+/-]{12,}' },
  @{ n='owner-url-literal'; r='(?i)owner[-_]?url\s*[\w]*\s*[=:]\s*[''"]?https?://\S+' },
  @{ n='base64url-43'; r='(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])' },
  @{ n='uuid'; r='\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b' },
  @{ n='user-path-c-users'; r='[Cc]:[\\/]Users[\\/][^\\/\s"''`<>|]+' },
  @{ n='user-path-home'; r='(?<![\w.-])/(?:Users|home)/[A-Za-z0-9._-]+' },
  @{ n='temp-runtime-path'; r='dsh-remote-e2e|dsh-native-inventory|dsh-remote-e2e-401|AppData[\\/]Local[\\/]Temp' },
  @{ n='credentials-filename'; r='\.credentials\.yaml|owner-url\.txt' },
  @{ n='lan-or-local-origin'; r='https?://(?:2\.0\.1\.3|127\.0\.0\.1|localhost|\[::1\]):\d+' }
)

function Redact([string]$s) {
  $t = ($s -replace '\s+', ' ').Trim()
  if ($t.Length -le 24) { return $t }
  return $t.Substring(0, 12) + '…[len=' + $t.Length + ']'
}

$findings = [System.Collections.Generic.List[object]]::new()
foreach ($f in $files) {
  $rel = $f.FullName.Substring($Root.Length + 1)
  $lines = $null
  try { $lines = [System.IO.File]::ReadAllLines($f.FullName) } catch { continue }
  foreach ($rule in $rules) {
    $hits = 0
    for ($i = 0; $i -lt $lines.Count; $i++) {
      $m = [regex]::Matches($lines[$i], $rule.r)
      if ($m.Count -eq 0) { continue }
      foreach ($mm in $m) {
        $hits++
        if ($hits -le 25) {
          $findings.Add([pscustomobject]@{ File=$rel; Line=$i+1; Rule=$rule.n; Snippet=(Redact $mm.Value) })
        }
      }
    }
    if ($hits -gt 25) { $findings.Add([pscustomobject]@{ File=$rel; Line=0; Rule=$rule.n; Snippet="(+$($hits-25) more)" }) }
  }
}

W "== pattern findings (redacted) =="
if ($findings.Count -eq 0) { W "(none)" }
foreach ($x in $findings) { W ("{0}:{1} | {2} | {3}" -f $x.File, $x.Line, $x.Rule, $x.Snippet) }
W ""

# ---- 3. known-secret literal probe ----------------------------------------
W "== known-secret literal probe (values never printed) =="
$secrets = [System.Collections.Generic.List[object]]::new()
$temps = @(Get-ChildItem -LiteralPath $env:TEMP -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'dsh-remote-e2e|dsh-native-inventory|dsh-native-probe|dsh-native-p03' })
$homeDirs = [System.Collections.Generic.List[string]]::new()
foreach ($t in $temps) {
  $ownerFiles = @(Get-ChildItem -LiteralPath $t.FullName -Filter 'owner-url*.txt' -File -ErrorAction SilentlyContinue)
  foreach ($owner in $ownerFiles) {
    $text = Get-Content -LiteralPath $owner -Raw -ErrorAction SilentlyContinue
    foreach ($m in [regex]::Matches([string]$text, '[?&]token=([^&\s]+)')) {
      $v = [uri]::UnescapeDataString($m.Groups[1].Value)
      if ($v.Length -ge 12) { $secrets.Add([pscustomobject]@{ Kind='owner-token'; Source=($t.Name + '/' + $owner.Name); Value=$v }) }
    }
  }
  # any directory up to depth 2 holding .credentials.yaml (home, home-isolation, runtime root…)
  $credFiles = @(Get-ChildItem -LiteralPath $t.FullName -Filter '.credentials.yaml' -File -Recurse -Depth 2 -Force -ErrorAction SilentlyContinue)
  foreach ($cf in $credFiles) { if (-not $homeDirs.Contains($cf.DirectoryName)) { $homeDirs.Add($cf.DirectoryName) } }
}
foreach ($h in $homeDirs) {
  $cred = Join-Path $h '.credentials.yaml'
  if (Test-Path -LiteralPath $cred) {
    $lines = Get-Content -LiteralPath $cred -ErrorAction SilentlyContinue
    foreach ($ln in $lines) {
      # secret: <43+ base64url> 以及任何长 token
      if ($ln -match '^\s*(?:secret|token|apiKey|api_key)\s*:\s*[''"]?([A-Za-z0-9._~+/-]{16,})') {
        $secrets.Add([pscustomobject]@{ Kind='credential-secret'; Source=((Split-Path $h -Leaf)); Value=$Matches[1] })
      }
      if ($ln -match '^\s*deviceId\s*:\s*[''"]?([0-9a-fA-F-]{36})') {
        $secrets.Add([pscustomobject]@{ Kind='deviceId'; Source=((Split-Path $h -Leaf)); Value=$Matches[1] })
      }
      if ($ln -match '^\s{8}([A-Za-z0-9_-]{43}):\s*$') {
        $secrets.Add([pscustomobject]@{ Kind='cookie-fingerprint-key'; Source=((Split-Path $h -Leaf)); Value=$Matches[1] })
      }
    }
  }
  $anon = Join-Path $h '.anonymous-user-id'
  if (Test-Path -LiteralPath $anon) {
    $v = (Get-Content -LiteralPath $anon -Raw -ErrorAction SilentlyContinue).Trim()
    if ($v.Length -ge 8) { $secrets.Add([pscustomobject]@{ Kind='anonymous-user-id'; Source=((Split-Path $h -Leaf)); Value=$v }) }
  }
}
$secrets = @($secrets | Where-Object { $_.Value.Length -ge 16 } | Sort-Object Value -Unique)
W "distinct known secret values loaded: $($secrets.Count) (kinds: $((($secrets | Group-Object Kind | ForEach-Object { "$($_.Name)x$($_.Count)" }) -join ', ')))"
$knownHits = 0
foreach ($s in $secrets) {
  $v = $s.Value
  foreach ($f in $files) {
    $raw = $null
    try { $raw = [System.IO.File]::ReadAllText($f.FullName) } catch { continue }
    if ($raw.IndexOf($v, [System.StringComparison]::Ordinal) -ge 0) {
      $knownHits++
      W ("KNOWN-SECRET HIT | kind={0} source={1} | file={2} | literal length={3}" -f $s.Kind, $s.Source, $f.FullName.Substring($Root.Length + 1), $v.Length)
    }
  }
}
if ($knownHits -eq 0) { W "known-secret literal hits in repo text files: 0" }
W ""

# ---- 4. git inventory ------------------------------------------------------
W "== git inventory =="
W "--- git status --short --untracked-files=all ---"
git status --short --untracked-files=all | ForEach-Object { W $_ }
W "--- git status --ignored --short (artifacts/docs/tools) ---"
git status --ignored --short -- artifacts docs tools | ForEach-Object { W $_ }
W "--- single file that .gitignore hides under artifacts/native ---"
git check-ignore -v artifacts/native/P0-01/baseline-commands.log 2>&1 | ForEach-Object { W $_ }
W "--- new-line delta vs HEAD for tracked files (should be empty except native-workspace) ---"
git diff --stat HEAD | ForEach-Object { W $_ }
W ""

$out | Set-Content -LiteralPath $OutFile -Encoding UTF8
Write-Host "WROTE $OutFile"
