param([string]$Name)
$tmp=$env:TEMP
hdc shell "uitest dumpLayout -p /data/local/tmp/p205b-$Name.xml" | Out-Null
hdc file recv /data/local/tmp/p205b-$Name.xml "$tmp\p205b-$Name.xml" | Out-Null
hdc shell "snapshot_display -f /data/local/tmp/p205b-$Name.jpeg" | Out-Null
hdc file recv /data/local/tmp/p205b-$Name.jpeg "$tmp\p205b-$Name.jpeg" | Out-Null
$xml=Get-Item "$tmp\p205b-$Name.xml"; $jpg=Get-Item "$tmp\p205b-$Name.jpeg"
"captured $Name xml=$($xml.Length) jpeg=$($jpg.Length) at $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss.fff'))"
