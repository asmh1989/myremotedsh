$ErrorActionPreference = 'Continue'
$root = 'D:\git\myremotedsh'
$node = 'C:\Users\sun\AppData\Roaming\fnm\aliases\default\node.exe'
$reader = "$root\artifacts\native\P2-05c\ui-reader.mjs"
$dump = "$env:TEMP\r35-auto.xml"
$swipes = 0
$seen = @{}
$btnSeen = $false
$log = New-Object System.Collections.Generic.List[string]
function Add-Log($s){ $script:log.Add($s); Write-Output $s }
for ($iter = 0; $iter -lt 700; $iter++) {
  hdc shell "uitest dumpLayout -p /data/local/tmp/r35-auto.xml" | Out-Null
  hdc file recv /data/local/tmp/r35-auto.xml $dump | Out-Null
  $out = (& $node $reader $dump list 2>$null | Out-String)
  $ev = -1; if ($out -match '事件\s*(\d+)\s*·') { $ev = [int]$matches[1] }
  $pg = -1; $ms = -1
  if ($out -match '第\s*(\d+)\s*页\s*·\s*(\d+)\s*ms') { $pg = [int]$matches[1]; $ms = [int]$matches[2] }
  if ($ev -gt 0 -and -not $seen.ContainsKey($ev)) {
    $seen[$ev] = $true
    Copy-Item $dump "$env:TEMP\r35-page$pg-$ev.xml" -Force
    Add-Log ("CAPTURED page={0} events={1} ms={2} iter={3} swipes={4}" -f $pg,$ev,$ms,$iter,$swipes)
  }
  if ($out -match '已到最早') { Add-Log ("REACHED_OLDEST iter={0} page={1} events={2} swipes={3}" -f $iter,$pg,$ev,$swipes); break }
  if ($ev -ge 3005) { Add-Log ("ALL_EVENTS iter={0} page={1} events={2} swipes={3}" -f $iter,$pg,$ev,$swipes); break }
  if ($out -match '正在加载更早消息') { Add-Log ("LOADING page={0} events={1} iter={2}" -f $pg,$ev,$iter); Start-Sleep -Milliseconds 350; continue }
  $btn = (& $node $reader $dump list '加载更早消息' 2>$null | Select-Object -First 1)
  if ($btn -and $btn -match '@(\d+),(\d+)') {
    $x = $matches[1]; $y = $matches[2]
    if (-not $btnSeen) {
      $btnSeen = $true
      Copy-Item $dump "$env:TEMP\r35-loadolder-button.xml" -Force
      hdc shell "uitest screenCap -p /data/local/tmp/r35-loadolder-button.png" | Out-Null
      hdc file recv /data/local/tmp/r35-loadolder-button.png "$env:TEMP\r35-loadolder-button.png" | Out-Null
    }
    Add-Log ("CLICK iter={0} page={1} events={2} at={3},{4}" -f $iter,$pg,$ev,$x,$y)
    hdc shell "uitest uiInput click $x $y" | Out-Null
    Start-Sleep -Milliseconds 600
    continue
  }
  if (($iter % 10) -eq 0) { Add-Log ("SCROLL iter={0} page={1} events={2} swipes={3}" -f $iter,$pg,$ev,$swipes) }
  hdc shell "uitest uiInput fling 660 700 660 1500 5000 10000" | Out-Null
  $swipes += 1
  Start-Sleep -Milliseconds 120
}
hdc shell "uitest dumpLayout -p /data/local/tmp/r35-auto-final.xml" | Out-Null
hdc file recv /data/local/tmp/r35-auto-final.xml "$env:TEMP\r35-auto-final.xml" | Out-Null
$out = (& $node $reader "$env:TEMP\r35-auto-final.xml" list | Out-String)
$log.Add('---FINAL_SUMMARY---')
$log.Add($out)
[IO.File]::WriteAllLines("$env:TEMP\r35-autopage.log",$log,[Text.UTF8Encoding]::new($false))
$out -split "`r?`n" | Select-Object -First 12