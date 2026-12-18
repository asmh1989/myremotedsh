// Convert a raw `uitest dumpLayout` JSON into a compact LF text tree for P1-04c evidence.
// Usage: node p104c-ui-convert.cjs <raw-layout.json> <out.txt> <Generated local time>
const fs = require('fs');
const [rawPath, outPath, generated] = process.argv.slice(2);
if (!rawPath || !outPath || !generated) throw new Error('usage: raw out generated');
const root = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
const keepTypes = new Set(['Text', 'TextInput', 'Button', 'Image', 'Row', 'Scroll']);
function boundsOf(s) {
  const m = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(s || '');
  if (!m) return null;
  const left = Number(m[1]);
  const top = Number(m[2]);
  const right = Number(m[3]);
  const bottom = Number(m[4]);
  return { left, top, width: right - left, height: bottom - top };
}
const out = [];
out.push('# Widget Tree Analysis');
out.push('');
out.push('- **Generated**: ' + generated);
out.push('- **Mode**: Interactive Only');
out.push('- **Source**: raw `uitest dumpLayout` JSON, filtered to visible Text/TextInput/Button/Image/Row/Scroll (plus any node with text or a non-empty id); [id:N] is the raw accessibilityId; bounds converted to top/left/width/height; `[enabled:false]` annotated when applicable; LF text.');
out.push('');
out.push('---');
out.push('');
out.push('## Widget Tree');
out.push('');
let count = 0;
function walk(node, depth) {
  const a = node.attributes || {};
  const b = boundsOf(a.bounds);
  const type = String(a.type || '');
  const visible = a.visible !== 'false';
  const labelText = a.text || a.originalText || '';
  const idAttr = String(a.id || '');
  const aid = String(a.accessibilityId || '');
  const keep = visible && b !== null && type !== 'root' && (
    keepTypes.has(type) || labelText.length > 0 || idAttr.length > 0 || (aid.length > 0 && type !== 'Column' && type !== 'Stack')
  );
  let childDepth = depth;
  if (keep) {
    let name = '';
    if (type === 'Text') name = labelText;
    else if (type === 'TextInput') name = (idAttr || aid || 'TextInput') + (labelText.length > 0 ? ` value="${labelText.replace(/\n/g, '\\n')}"` : '');
    else if (type === 'Button' || type === 'Image' || type === 'Row' || type === 'Scroll') name = labelText || idAttr || type;
    else name = labelText || idAttr || aid || type;
    const enabled = a.enabled === 'false' ? ' [enabled:false]' : '';
    const note = a.accessibilityText && type !== 'Text' ? '' : '';
    out.push('  '.repeat(depth) + `- ${type} ${name} [id:${aid || '-'}] [top: ${b.top}, left: ${b.left}, width: ${b.width}, height: ${b.height}]${enabled}${note}`);
    count += 1;
    childDepth = depth + 1;
  }
  for (const child of node.children || []) walk(child, childDepth);
}
walk(root, 0);
out.push('');
out.push(`# nodes listed: ${count}`);
fs.writeFileSync(outPath, out.join('\n') + '\n', 'utf8');
console.log('wrote', outPath, 'nodes', count);
