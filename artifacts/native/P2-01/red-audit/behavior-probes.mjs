// red-verifier: pure-function probes for P2-01/02/03 claims. No device/UI or
// network access. Outputs observed behavior for suspected edge cases; these
// are audit probes, not an acceptance suite.
import {
  parseMarkdown,
  repairStreamingMarkdown,
  parseInline,
} from '../../../../app/entry/src/main/ets/core/markdown/markdown.ts';
import { buildConversation } from '../../../../app/entry/src/main/ets/core/protocol/conversation.ts';

const out = [];
function log(s) { out.push(s); }
function compactSpans(spans) {
  return spans.map((s) => ({
    text: s.text,
    bold: s.bold,
    italic: s.italic,
    strike: s.strike,
    code: s.code,
    href: s.href,
    image: s.image,
  }));
}
function flattenBlock(b) {
  if (b.kind === 'code') return { kind: b.kind, lang: b.lang, code: b.code };
  if (b.kind === 'list') return { kind: b.kind, items: b.items.map((i) => ({ text: i.spans.map((s) => s.text).join(''), spans: compactSpans(i.spans) })) };
  if (b.kind === 'table') return { kind: b.kind, cells: b.table ? b.table.rows.map((r) => r.cells.map((c) => c.spans.map((s) => s.text).join(''))) : [] };
  return { kind: b.kind, text: b.spans.map((s) => s.text).join(''), spans: compactSpans(b.spans) };
}

log('== red-verifier P2-01/02/03 pure-function behavior probes ==');
log('scope: markdown.ts / conversation.ts only; no ArKUI/page runtime, no device, no network');
log('');

log('-- PROBE 1: streaming repair with a literal single asterisk in ordinary prose');
for (const src of ['计算 2 * 3 的结果。', '价格是 $5 * 2 = $10，继续说明', '公式：a * b + c']) {
  const repaired = repairStreamingMarkdown(src);
  const blocks = parseMarkdown(src, { streaming: true });
  log('src: ' + JSON.stringify(src));
  log('repair changed: ' + (repaired !== src) + ' | repaired tail: ' + JSON.stringify(repaired.slice(-14)));
  log('streaming blocks: ' + JSON.stringify(blocks.map(flattenBlock)));
}
log('');

log('-- PROBE 2: streaming repair with star bullets (odd count of * bullets while streaming)');
for (const src of ['* 第一项\n', '列表：\n* 唯一一项', '- 普通项\n* 星号项\n* 第二星号项']) {
  const repaired = repairStreamingMarkdown(src);
  const blocks = parseMarkdown(src, { streaming: true });
  log('src: ' + JSON.stringify(src));
  log('repair changed: ' + (repaired !== src) + ' | repaired tail: ' + JSON.stringify(repaired.slice(-16)));
  log('streaming blocks: ' + JSON.stringify(blocks.map(flattenBlock)));
}
log('');

log('-- PROBE 3: streaming repair after a completed fenced code block containing * / ** / backticks');
const fences = [
  '```js\nconst x = 2 * 3;\n```\n\n接下来说明',
  '```c\nint *p = &x;\n```\n\n继续',
  '```sql\nSELECT * FROM t;\n```\n\n继续',
  '```py\ndef f(*args, **kwargs):\n  pass\n```\n\n继续',
  '```js\nconst x = 2 ** 3;\n```\n\n已完成段落',
  '```md\nUse **bold\n```\n\n继续',
  '```js\nconst s = "a`b";\n```\n\n继续',
];
for (const src of fences) {
  const repaired = repairStreamingMarkdown(src);
  const blocks = parseMarkdown(src, { streaming: true });
  log('src: ' + JSON.stringify(src));
  log('repair changed: ' + (repaired !== src) + ' | repaired tail: ' + JSON.stringify(repaired.slice(-20)));
  log('streaming blocks: ' + JSON.stringify(blocks.map(flattenBlock)));
}
log('');

log('-- PROBE 4: streaming repair on an unclosed fence (control: should NOT append inline repair)');
{
  const src = '说明\n\n```js\nconst x = 2 * 3;\nconst y = 2 ** 3';
  const repaired = repairStreamingMarkdown(src);
  const blocks = parseMarkdown(src, { streaming: true });
  log('src: ' + JSON.stringify(src));
  log('repair changed: ' + (repaired !== src) + ' | tail: ' + JSON.stringify(repaired.slice(-12)));
  log('blocks: ' + JSON.stringify(blocks.map(flattenBlock)));
}
log('');

log('-- PROBE 5: normal paired emphasis/control (no stray marker)');
for (const src of ['**粗体** 和 *斜体*', '2 * 3 = 6，**粗体** 收尾']) {
  const repaired = repairStreamingMarkdown(src);
  log('src: ' + JSON.stringify(src) + ' | changed: ' + (repaired !== src) + ' | tail: ' + JSON.stringify(repaired.slice(-10)));
}
log('');

function entry(seq, kind, speaker, text, detail = '', tone = 'muted') {
  return { seq, endSeq: seq, kind, speaker, text, detail, tone };
}
log('-- PROBE 6: tool pairing uses name only, not callId; call-order same-name results can swap');
{
  const calls = [
    entry(1, 'tool-call', '工具调用 · read', '{"path":"a"}', 'call_A', 'tool'),
    entry(2, 'tool-call', '工具调用 · read', '{"path":"b"}', 'call_B', 'tool'),
  ];
  for (const order of [['result-for-A', 'result-for-B'], ['result-for-B', 'result-for-A']]) {
    const entries = [
      ...calls,
      entry(3, 'tool-result', '工具结果 · read', order[0], '', 'tool'),
      entry(4, 'tool-result', '工具结果 · read', order[1], '', 'tool'),
    ];
    const m = buildConversation(entries);
    log('result arrival order: ' + JSON.stringify(order) + ' -> ' + JSON.stringify(m.items.map((i) => ({ callId: i.tool?.callId, args: i.tool?.args, result: i.tool?.result }))));
  }
  log('note: pairing searches pending tools backwards by speaker name; it never reads ConversationTool.callId. Reversed arrival matches LIFO; call-order arrival swaps. README/§9 line claiming callId pairing is inaccurate; README §3 line 52 does disclose the same-name recent-unpaired approximation.');
}
log('');

log('-- PROBE 7: unnamed tool-result (speaker without resolved name) after an unrelated pending call (positive control)');
{
  const entries = [
    entry(1, 'tool-call', '工具调用 · read', '{"path":"a"}', 'call_A', 'tool'),
    entry(2, 'tool-result', '工具结果', 'orphan-result-from-unknown-call', '', 'tool'),
  ];
  const m = buildConversation(entries);
  log('items: ' + JSON.stringify(m.items.map((i) => ({ name: i.tool?.name, callId: i.tool?.callId, hasResult: i.tool?.hasResult, result: i.tool?.result }))));
  log('item count=' + m.items.length + ', toolCount=' + m.toolCount + ', pending read hasResult=' + (m.items[0].tool?.hasResult === true) + ' -> orphan stays separate as README says. (The name.length===0 fallback in conversation.ts is not reached by history.ts speaker \"工具结果\".)');
}
log('');

log('-- PROBE 8: streaming tail dedupe only checks the last visible item');
{
  const entries = [
    entry(1, 'user', '你', 'q', '', 'user'),
    entry(2, 'assistant', 'DSH', 'final answer', '', 'assistant'),
    entry(3, 'notice', '本轮已停止', 'partial notice', 'aborted', 'muted'),
  ];
  const m = buildConversation(entries, { streamingText: 'final answer', streaming: true });
  log('items: ' + JSON.stringify(m.items.map((i) => ({ kind: i.kind, text: i.text, streaming: i.streaming }))));
  log('same final text appears twice? ' + (m.items.filter((i) => i.kind === 'assistant' && i.text === 'final answer').length > 1));
}
log('');

log('-- PROBE 9: unknown/future kind mapping and HTML text (positive controls)');
{
  const m = buildConversation([
    entry(1, 'unknown', '未知内容', '[暂不支持的内容块：foo]', 'block 0', 'muted'),
    entry(2, 'future-shape', '将来', '保留可见', '', 'muted'),
  ]);
  log('kinds: ' + JSON.stringify(m.items.map((i) => i.kind)) + ' | future kind title: ' + JSON.stringify(m.items[1].title));
  const spans = parseInline('<script>alert(1)</script> **safe**');
  log('html spans: ' + JSON.stringify(compactSpans(spans)));
}
log('');

log('-- PROBE 10: complete (non-streaming) final parse of the same text is correct (control)');
{
  const src = '```js\nconst x = 2 * 3;\n```\n\n接下来说明';
  const blocks = parseMarkdown(src);
  log('non-streaming last paragraph: ' + JSON.stringify(blocks[blocks.length - 1].spans.map((s) => s.text).join('')));
}
log('');
log('notes:');
log('- PROBE 1-3 show repairStreamingMarkdown() changes raw text based on global * / ** parity without excluding fenced code. When a streaming tail has a literal single * (or odd **) in prose/code/list, the repaired text gets a spurious trailing marker and/or the remainder is styled italic/bold. The final non-streaming parse (PROBE 10) is correct.');
log('- PROBE 6: pairing is by speaker name only, never ConversationTool.callId. Call-order arrival of two same-name results swaps their cards; reverse-order arrival happens to match LIFO. README lines 8/32/48, capabilities §9 and workspace line 117 claiming callId pairing are inaccurate; the same-name recent-unpaired approximation is disclosed in README line 52 and capabilities line 321. PROBE 7 is a positive control: the unnamed-result orphan stays separate in the realistic history.ts speaker form.');
log('- PROBE 8: the pure model dedupe only checks the last item; the page currently clears tails on assistant/message/turn/end events, which masks this path in the live flow. Listed as a model edge/claim nuance, not a device-observed failure.');
log('- PROBE 9-10 are positive controls; HTML is plain text and final parse of the fence example is clean.');
log('');

const text = out.join('\n') + '\n';
const { writeFileSync } = await import('node:fs');
const { fileURLToPath } = await import('node:url');
const { dirname, join } = await import('node:path');
const here = dirname(fileURLToPath(import.meta.url));
writeFileSync(join(here, 'behavior-probes.txt'), text);
process.stdout.write(text);
