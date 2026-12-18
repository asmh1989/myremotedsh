// Checks that fixed-sidebar buttons and texts do not overlap each other in
// the widefold 940vp layout dumps (lead self-check; independent red checks are
// in ../P1-02/red-audit/).
// Usage: node artifacts/native/P1-02/sidebar-overlap-check.cjs <dump.txt> [...]
const fs = require('fs');

const files = process.argv.slice(2);
let failed = false;
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const nodes = [];
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const m = line.match(/^\s*-\s+(Button|Text)\s+(.*?)\s+\[id:(\d+)\]\s+\[top:\s*(\d+), left:\s*(\d+), width:\s*(\d+), height:\s*(\d+)\]/);
    if (!m) continue;
    const [, kind, rawLabel, id, top, left, width, height] = m;
    if (Number(left) >= 770) continue; // sidebar only on widefold-unfolded
    let label = rawLabel.trim();
    if (kind === 'Button') {
      // ArkUI dumps label the button node as "Button" and place the visible
      // Text on the next line; use that for identification.
      const next = lines[li + 1] || '';
      const tm = next.match(/^\s*-\s+Text\s+(.*?)\s+\[id:/);
      if (tm) label = tm[1].trim();
    }
    nodes.push({ kind, label, id, top: +top, left: +left, width: +width, height: +height });
  }
  const overlaps = [];
  for (const kind of ['Button', 'Text']) {
    const list = nodes.filter(n => n.kind === kind);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const x = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
        const y = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
        if (x > 0 && y > 0) overlaps.push({ kind, a, b, x, y });
      }
    }
  }
  const recovery = nodes.find(n => n.kind === 'Button' && n.label === '恢复与注入自检');
  const settings = nodes.find(n => n.kind === 'Button' && n.label === '设置与关于');
  const leave = nodes.find(n => n.kind === 'Button' && n.label === '离开工作台');
  console.log(`FILE ${file}`);
  console.log(`  sidebar nodes: ${nodes.filter(n => n.kind === 'Button').length} buttons, ${nodes.filter(n => n.kind === 'Text').length} texts`);
  console.log(`  button/button or text/text overlaps in sidebar: ${overlaps.length}`);
  for (const o of overlaps) console.log(`    OVERLAP ${o.kind} "${o.a.label}" (${o.a.id}) vs "${o.b.label}" (${o.b.id}): ${o.x}x${o.y}px`);
  for (const [name, n] of [['recovery', recovery], ['settings', settings], ['leave', leave]]) {
    if (n) console.log(`  ${name}: id=${n.id} top=${n.top} bottom=${n.top + n.height} left=${n.left} width=${n.width}`);
    else console.log(`  ${name}: NOT IN DUMP`);
  }
  if (recovery && settings) {
    const gap = settings.top - (recovery.top + recovery.height);
    console.log(`  recovery->settings vertical gap: ${gap}px`);
    if (gap < 0) failed = true;
  }
  if (overlaps.length > 0) failed = true;
}
process.exit(failed ? 1 : 0);
