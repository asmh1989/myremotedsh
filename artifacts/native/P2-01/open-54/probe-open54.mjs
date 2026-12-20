// OPEN-54 focused before/after probe for the P2-01 reader inline-markdown fix.
// Pure functions only; no device/UI/network. Run before and after the fix:
//   node probe-open54.mjs before.txt
//   node probe-open54.mjs after.txt
import {
  parseInline,
  parseMarkdown,
  repairStreamingMarkdown,
} from '../../../../app/entry/src/main/ets/core/markdown/markdown.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = [];
const log = (s) => out.push(s);
const compact = (spans) => spans.map((s) => ({
  text: s.text, bold: s.bold, italic: s.italic, strike: s.strike, code: s.code, href: s.href, image: s.image,
}));
const styled = (spans) => spans
  .filter((s) => s.bold || s.italic || s.strike)
  .map((s) => (s.bold ? 'bold' : '') + (s.italic ? 'italic' : '') + (s.strike ? 'strike' : '') + ':' + s.text);

log('== OPEN-54 before/after probe (P2-01 reader markdown.ts) ==');
log('');

log('-- PROBE 5d: literal * / ** before paired emphasis in the same paragraph');
for (const src of [
  '计算 2 * 3 的结果，*重点* 说明',
  '变量 int *p 和 *重点* 说明',
  '2 ** 3 = 8 和 **粗体**',
  '**kwargs 和 **粗体**',
  'a * b * c',
  '2 * 3 和 *重点*',
]) {
  const spans = parseInline(src, true);
  const blocks = parseMarkdown(src, { streaming: true });
  const paragraph = blocks.filter((b) => b.kind === 'paragraph').flatMap((b) => b.spans);
  log('src: ' + JSON.stringify(src));
  log('  repairUnchanged: ' + (repairStreamingMarkdown(src) === src));
  log('  parseInline styled: ' + JSON.stringify(styled(spans)));
  log('  parseInline text: ' + JSON.stringify(spans.map((s) => s.text).join('')));
  log('  parseMarkdown styled: ' + JSON.stringify(styled(paragraph)));
  log('  parseInline spans: ' + JSON.stringify(compact(spans)));
}
log('');

log('-- PROBE 5e: escaped backtick in prose must not trigger odd-backtick tail repair');
for (const src of ['反引号 \\` 示例', '- 列表 \\` 和 **粗**']) {
  const repaired = repairStreamingMarkdown(src);
  const blocks = parseMarkdown(src, { streaming: true });
  log('src: ' + JSON.stringify(src));
  log('  repairUnchanged: ' + (repaired === src) + ' | repaired: ' + JSON.stringify(repaired));
  log('  parseMarkdown blocks: ' + JSON.stringify(blocks.map((b) => {
    if (b.kind === 'list') return { kind: b.kind, items: b.items.map((i) => ({ text: i.spans.map((s) => s.text).join(''), styled: styled(i.spans) })) };
    if (b.kind === 'paragraph') return { kind: b.kind, text: b.spans.map((s) => s.text).join(''), styled: styled(b.spans) };
    return { kind: b.kind };
  })));
}
log('');

log('-- controls: existing paired emphasis / inline code / fence behaviour');
for (const src of [
  '**粗体** 和 *斜体*',
  '***重要***',
  '~~删除~~',
  '前 **粗体** 中 `a*b` 后 *斜体*',
  '```js\nconst x = 2 * 3;\n```\n\n继续',
]) {
  const spans = parseInline(src, true);
  const blocks = parseMarkdown(src, { streaming: true });
  log('src: ' + JSON.stringify(src));
  log('  repairUnchanged: ' + (repairStreamingMarkdown(src) === src));
  log('  parseInline styled: ' + JSON.stringify(styled(spans)));
  log('  parseMarkdown kinds: ' + JSON.stringify(blocks.map((b) => b.kind)));
}
for (const src of ['计算 2 * 3 的结果。', 'int *p = &x;', 'SELECT * FROM t;', '2 ** 3 = 8', '**kwargs 参数']) {
  const spans = parseInline(src, true);
  log('literal control: ' + JSON.stringify(src) + ' | repairUnchanged: ' + (repairStreamingMarkdown(src) === src)
    + ' | styled: ' + JSON.stringify(styled(spans)));
}
log('');

log('-- escape/code aware closer scan (same OPEN-54 scanner)');
for (const src of ['*斜\\*体*', '*斜 `a*b` 体*']) {
  const spans = parseInline(src, true);
  log('src: ' + JSON.stringify(src) + ' | styled: ' + JSON.stringify(styled(spans))
    + ' | text: ' + JSON.stringify(spans.map((s) => s.text).join('')));
}
log('');
log('legacy literal controls preserved by repair: '
  + JSON.stringify(['反引号 ` 示例', '文字 `code', '`a` 和 `b', 'a `b` c `d', '文字 ``a`b`` 余']
    .map((src) => ({ src, repaired: repairStreamingMarkdown(src) }))));

const text = out.join('\n') + '\n';
const target = process.argv[2];
if (target) {
  fs.writeFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), target), text, 'utf8');
} else {
  process.stdout.write(text);
}
