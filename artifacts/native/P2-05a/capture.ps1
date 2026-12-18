param([string]$Name)
$tmp=$env:TEMP
hdc shell "uitest dumpLayout -p /data/local/tmp/p205-$Name.xml" | Out-Null
hdc file recv /data/local/tmp/p205-$Name.xml "$tmp\p205-$Name.xml" | Out-Null
hdc shell "snapshot_display -f /data/local/tmp/p205-$Name.jpeg" | Out-Null
hdc file recv /data/local/tmp/p205-$Name.jpeg "$tmp\p205-$Name.jpeg" | Out-Null
$xml=Get-Item "$tmp\p205-$Name.xml"; $jpg=Get-Item "$tmp\p205-$Name.jpeg"
"captured $Name xml=$($xml.Length) jpeg=$($jpg.Length) at $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss.fff'))"
