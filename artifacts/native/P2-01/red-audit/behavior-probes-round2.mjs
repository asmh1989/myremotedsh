// red-verifier round2: pure-function probes for the P2-01/02/03 MUST-fix round.
// No device/UI or network access. These are audit probes, not an acceptance suite.
// Outputs behavior-probes-round2.txt (first-round behavior-probes.* left untouched).
import {
  parseMarkdown,
  repairStreamingMarkdown,
  parseInline,
} from '../../../../app/entry/src/main/ets/core/markdown/markdown.ts';
import { buildConversation } from '../../../../app/entry/src/main/ets/core/protocol/conversation.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = [];
function log(s) { out.push(s); }
function compactSpans(spans) {
  return spans.map((s) => ({ text: s.text, bold: s.bold, italic: s.italic, strike: s.strike, code: s.code, href: s.href, image: s.image }));
}
function flattenBlock(b) {
  if (b.kind === 'code') return { kind: b.kind, lang: b.lang, code: b.code };
  if (b.kind === 'list') return { kind: b.kind, ordered: b.ordered, items: b.items.map((i) => ({ text: i.spans.map((s) => s.text).join(''), spans: compactSpans(i.spans) })) };
  if (b.kind === 'table') return { kind: b.kind, cells: b.table ? b.table.rows.map((r) => r.cells.map((c) => c.spans.map((s) => s.text).join(''))) : [] };
  return { kind: b.kind, text: b.spans.map((s) => s.text).join(''), spans: compactSpans(b.spans) };
}
function styled(spans) { return spans.filter((s) => s.bold || s.italic || s.strike).length; }
function tailInfo(src) {
  const repaired = repairStreamingMarkdown(src);
  const blocks = parseMarkdown(src, { streaming: true });
  const last = blocks[blocks.length - 1];
  const lastText = last.kind === 'code' ? last.code : last.kind === 'list'
    ? last.items.map((i) => i.spans.map((s) => s.text).join('')).join(' | ')
    : last.kind === 'table' ? JSON.stringify(flattenBlock(last).cells) : last.spans.map((s) => s.text).join('');
  const lastSpans = last.kind === 'paragraph' || last.kind === 'heading' ? last.spans : [];
  return { repaired, blocks, lastText, lastStyled: styled(lastSpans), repairChanged: repaired !== src };
}

log('== red-verifier round2 P2-01/02/03 pure-function behavior probes ==');
log('scope: markdown.ts / conversation.ts only; no ArkUI/page runtime, no device, no network');
log('HEAD: a44f12168fe1d5fc246c93545bbf262091f4c0d7; fix commit aedda11; HAP bd46c52e…');
log('');

log('-- PROBE 1: literal single asterisk in ordinary prose (MUST-01; old failure expected fixed)');
for (const src of ['计算 2 * 3 的结果。', '价格是 $5 * 2 = $10，继续说明', '公式：a * b + c']) {
  const t = tailInfo(src);
  log('src: ' + JSON.stringify(src));
  log('repair changed: ' + t.repairChanged + ' | repaired: ' + JSON.stringify(t.repaired));
  log('last block: ' + JSON.stringify(t.lastText) + ' | styled spans in last block: ' + t.lastStyled);
  log('blocks: ' + JSON.stringify(t.blocks.map(flattenBlock)));
}
log('');

log('-- PROBE 2: star bullets while streaming (MUST-01; old trailing * expected fixed)');
for (const src of ['* 第一项\n', '列表：\n* 唯一一项', '- 普通项\n* 星号项\n* 第二星号项']) {
  const t = tailInfo(src);
  log('src: ' + JSON.stringify(src));
  log('repair changed: ' + t.repairChanged + ' | repaired tail: ' + JSON.stringify(t.repaired.slice(-16)));
  log('blocks: ' + JSON.stringify(t.blocks.map(flattenBlock)));
}
log('');

log('-- PROBE 3: completed fenced code blocks containing * / ** / backticks, followed by prose');
const fences = [
  '```js\nconst x = 2 * 3;\n```\n\n接下来说明',
  '```c\nint *p = &x;\n```\n\n继续',
  '```sql\nSELECT * FROM t;\n```\n\n继续',
  '```py\ndef f(*args, **kwargs):\n  pass\n```\n\n继续',
  '```js\nconst x = 2 ** 3;\n```\n\n已完成段落',
  '```md\nUse **bold\n```\n\n继续',
  '```js\nconst s = "a`b";\n```\n\n继续',
  '~~~\nSELECT * FROM t;\n~~~\n\n继续说明',
];
for (const src of fences) {
  const t = tailInfo(src);
  log('src: ' + JSON.stringify(src));
  log('repair changed: ' + t.repairChanged + ' | repaired tail: ' + JSON.stringify(t.repaired.slice(-20)));
  log('block kinds: ' + JSON.stringify(t.blocks.map((b) => b.kind)) + ' | last text: ' + JSON.stringify(t.lastText) + ' | last styled: ' + t.lastStyled + ' | tail has stray * or `: ' + (/[*`]/.test(t.lastText)));
  if (t.blocks[0]?.kind === 'code') log('first code block captured as code (code=' + JSON.stringify(t.blocks[0].code.slice(0, 80)) + ')');
}
log('');

log('-- PROBE 4: streaming repair on an unclosed fence (control: must stay unchanged / code to EOF)');
{
  const src = '说明\n\n```js\nconst x = 2 * 3;\nconst y = 2 ** 3';
  const repaired = repairStreamingMarkdown(src);
  const blocks = parseMarkdown(src, { streaming: true });
  log('src: ' + JSON.stringify(src));
  log('repair changed: ' + (repaired !== src) + ' | tail: ' + JSON.stringify(repaired.slice(-12)));
  log('block kinds: ' + JSON.stringify(blocks.map((b) => b.kind)) + ' | last code ends: ' + JSON.stringify(blocks[blocks.length - 1].code.slice(-30)));
}
log('');

log('-- PROBE 5: paired emphasis controls and literal-star-plus-emphasis (MUST-01)');
for (const src of ['**粗体** 和 *斜体*', '2 * 3 = 6，**粗体** 收尾', '**粗体**', '*斜体*', '~~删除~~', '***粗斜***']) {
  const t = tailInfo(src);
  log('src: ' + JSON.stringify(src) + ' | repair changed: ' + t.repairChanged + ' | last text: ' + JSON.stringify(t.lastText) + ' | styled: ' + t.lastStyled);
  if (src === '**粗体** 和 *斜体*') log('spans: ' + JSON.stringify(compactSpans(parseInline(src, true))));
}
log('');

log('-- PROBE 5b: unmatched emphasis while streaming stays literal; complete pair renders (conservative tradeoff)');
for (const raw of ['**粗体', '*斜体', '~~删除', '_斜体', '**粗体**', '*斜体*', '~~删除~~', '_斜体_']) {
  const spans = parseInline(raw, true);
  log('src: ' + JSON.stringify(raw) + ' | repair changed: ' + (repairStreamingMarkdown(raw) !== raw) + ' | spans: ' + JSON.stringify(compactSpans(spans)));
}
log('');

log('-- PROBE 5c: half link target / unclosed inline code are the only markers repaired');
for (const src of ['[标题](https://example.com/a', '[x](https://example.com/a)', '文字 `code', '`a` 和 `b', 'a `b` c `d', '文字 ``a`b`` 余', '```js\nconst s = "a`b";\n```\n\n继续 `tail']) {
  const repaired = repairStreamingMarkdown(src);
  const blocks = parseMarkdown(src, { streaming: true });
  log('src: ' + JSON.stringify(src) + ' | repair changed: ' + (repaired !== src) + ' | repaired: ' + JSON.stringify(repaired.slice(-24)));
  log('  blocks: ' + JSON.stringify(blocks.map(flattenBlock)));
}
log('');

log('-- PROBE 5d: remaining parser ambiguity — literal * or ** BEFORE a paired emphasis in the SAME paragraph');
for (const src of ['计算 2 * 3 的结果，*重点* 说明', '变量 int *p 和 *重点* 说明', '2 ** 3 = 8 和 **粗体**', '**kwargs 和 **粗体**', 'a * b * c', '2 * 3 和 *重点*']) {
  const spans = parseInline(src, true);
  const blocks = parseMarkdown(src, { streaming: true });
  log('src: ' + JSON.stringify(src) + ' | repair changed: ' + (repairStreamingMarkdown(src) !== src) + ' | spans: ' + JSON.stringify(compactSpans(spans)));
  log('  parseMarkdown paragraph spans: ' + JSON.stringify(blocks.filter((b) => b.kind === 'paragraph').flatMap((b) => compactSpans(b.spans))));
}
log('note: parseInline pairs a literal star with the next star when a later emphasis closes in the same paragraph (naive findClosing; no delimiter-flanking rules). This is an existing parser simplification, not introduced by the round2 repair change; retained fix answers use literal stars inside inline code or isolated prose (checked in PROBE 12). Not a MUST-01 regression, but README wording "literal * never italic" should be read as isolated literal cases / kept as residual limitation.');
log('');

log('-- PROBE 5e: escaped backtick in prose still triggers the odd-backtick tail repair');
for (const src of ['反引号 \\` 示例', '- 列表 \\` 和 **粗**']) {
  const repaired = repairStreamingMarkdown(src);
  log('src: ' + JSON.stringify(src) + ' | repair changed: ' + (repaired !== src) + ' | repaired: ' + JSON.stringify(repaired));
  log('  parseMarkdown streaming: ' + JSON.stringify(parseMarkdown(src, { streaming: true }).map(flattenBlock)));
}
log('note: stripInlineCode does not treat an escaped backtick as escaped, so prose containing a single \\` gets an extra trailing backtick during streaming. Low residual edge (not in prompts/screens; complete parse is unaffected).');
log('');

function entry(seq, kind, speaker, text, detail = '', tone = 'muted') {
  return { seq, endSeq: seq, kind, speaker, text, detail, tone };
}
log('-- PROBE 6: tool pairing still uses speaker name LIFO, not callId (now disclosed consistently in README/§9/workspace)');
{
  const calls = [
    entry(1, 'tool-call', '工具调用 · read', '{"path":"a"}', 'call_A', 'tool'),
    entry(2, 'tool-call', '工具调用 · read', '{"path":"b"}', 'call_B', 'tool'),
  ];
  for (const order of [['result-for-A', 'result-for-B'], ['result-for-B', 'result-for-A']]) {
    const entries = [...calls,
      entry(3, 'tool-result', '工具结果 · read', order[0], '', 'tool'),
      entry(4, 'tool-result', '工具结果 · read', order[1], '', 'tool')];
    const m = buildConversation(entries);
    log('result arrival order: ' + JSON.stringify(order) + ' -> ' + JSON.stringify(m.items.map((i) => ({ callId: i.tool?.callId, args: i.tool?.args, result: i.tool?.result }))));
  }
  log('note: call-order arrival swaps the two same-name cards; reverse arrival matches LIFO. README:8/32/48, capabilities:315, workspace:117 now state LIFO/no callId; README:49/53 + capabilities:321 disclose the limitation. Not expected to be fixed in this slice.');
}
log('');

log('-- PROBE 7: unnamed tool-result (speaker without resolved name) after unrelated pending call (positive control)');
{
  const entries = [
    entry(1, 'tool-call', '工具调用 · read', '{"path":"a"}', 'call_A', 'tool'),
    entry(2, 'tool-result', '工具结果', 'orphan-result-from-unknown-call', '', 'tool'),
  ];
  const m = buildConversation(entries);
  log('items: ' + JSON.stringify(m.items.map((i) => ({ name: i.tool?.name, callId: i.tool?.callId, hasResult: i.tool?.hasResult, result: i.tool?.result }))));
  log('item count=' + m.items.length + ', toolCount=' + m.toolCount + ', pending read hasResult=' + (m.items[0].tool?.hasResult === true) + ' -> orphan stays separate.');
}
log('');

log('-- PROBE 8: streaming tail dedupe now looks across the current turn (L04; old duplicate expected fixed)');
{
  const entries = [
    entry(1, 'user', '你', 'q', '', 'user'),
    entry(2, 'assistant', 'DSH', 'final answer', '', 'assistant'),
    entry(3, 'notice', '本轮已停止', 'partial notice', 'aborted', 'muted'),
  ];
  const m = buildConversation(entries, { streamingText: 'final answer', streaming: true });
  log('items: ' + JSON.stringify(m.items.map((i) => ({ kind: i.kind, text: i.text, streaming: i.streaming }))));
  log('same final text appears twice? ' + (m.items.filter((i) => i.kind === 'assistant' && i.text === 'final answer').length > 1) + ' | assistantCount=' + m.assistantCount + ' | model.streaming=' + m.streaming);
  const entries2 = [
    entry(1, 'user', '你', 'q', '', 'user'),
    entry(2, 'assistant', 'DSH', 'final answer', '', 'assistant'),
    entry(3, 'notice', '提示', 'partial notice', '', 'muted'),
  ];
  const m2 = buildConversation(entries2, { streamingText: 'new streaming tail', streaming: true });
  log('different tail still appends? ' + (m2.items.filter((i) => i.kind === 'assistant').length === 2) + ' | kinds: ' + JSON.stringify(m2.items.map((i) => i.kind)));
}
log('');

log('-- PROBE 9: unknown/future kind mapping and HTML text (positive controls)');
{
  const m = buildConversation([
    entry(1, 'unknown', '未知内容', '[暂不支持的内容块：foo]', 'block 0', 'muted'),
    entry(2, 'future-shape', '将来', '保留可见', '', 'muted'),
  ]);
  log('kinds: ' + JSON.stringify(m.items.map((i) => i.kind)) + ' | future kind title: ' + JSON.stringify(m.items[1].title));
  log('html spans: ' + JSON.stringify(compactSpans(parseInline('<script>alert(1)</script> **safe**'))));
}
log('');

log('-- PROBE 10: complete (non-streaming) final parse of literal/fence text is clean');
for (const src of ['```js\nconst x = 2 * 3;\n```\n\n接下来说明', '计算 2 * 3 的结果。', '```sql\nSELECT * FROM t;\n```\n\n继续']) {
  const blocks = parseMarkdown(src);
  log('src: ' + JSON.stringify(src) + ' -> ' + JSON.stringify(blocks.map(flattenBlock)));
}
log('');

log('-- PROBE 11: onTick logic mirror (derived from ConversationView.ets:71-106; NOT executing ArkUI)');
{
  const S = { autoFollow: true, hasNew: false, lastCount: 0, lastFirstSeq: -1, lastLastSeq: -1, lastStreaming: false, lastStreamingTextLen: 0, lastStreamingReasoningLen: 0 };
  function tick(st, entries, streaming, text, reasoning) {
    const hasPrev = st.lastCount > 0;
    const first = entries.length > 0 ? entries[0].seq : -1;
    const last = entries.length > 0 ? entries[entries.length - 1].seq : -1;
    const olderPrepended = hasPrev && entries.length > st.lastCount && first >= 0 && first < st.lastFirstSeq;
    const visibleChanged = !hasPrev || entries.length !== st.lastCount || (entries.length > 0 && (first !== st.lastFirstSeq || last !== st.lastLastSeq));
    const streamChanged = streaming !== st.lastStreaming || text.length !== st.lastStreamingTextLen || reasoning.length !== st.lastStreamingReasoningLen;
    st.lastCount = entries.length; st.lastFirstSeq = first; st.lastLastSeq = last; st.lastStreaming = streaming;
    st.lastStreamingTextLen = text.length; st.lastStreamingReasoningLen = reasoning.length;
    if (olderPrepended) { st.autoFollow = false; return 'older-prepended(stop,no hasNew)'; }
    if (!visibleChanged && !streamChanged) return 'no-op(hidden/none)';
    if (st.autoFollow) return 'scroll-bottom';
    st.hasNew = true; return 'hasNew=true';
  }
  const mk = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => ({ seq: a + i }));
  const st1 = { ...S }; const r1 = tick(st1, mk(9, 76), false, '', ''); log('initial visible load (autoFollow=true): ' + r1 + ', hasNew=' + st1.hasNew);
  const st2 = { ...st1, autoFollow: false, hasNew: false }; const r2 = tick(st2, mk(9, 76), false, '', ''); log('hidden-only tick (same entries): ' + r2 + ', hasNew=' + st2.hasNew + ', autoFollow=' + st2.autoFollow);
  const st3 = { ...st2 }; const r3 = tick(st3, mk(0, 76), false, '', ''); log('visible older page prepended: ' + r3 + ', hasNew=' + st3.hasNew + ', autoFollow=' + st3.autoFollow + ' (entries 68 → 77)');
  const st4 = { ...st2 }; const r4 = tick(st4, mk(9, 77), false, '', ''); log('new visible event while user scrolled up: ' + r4 + ', hasNew=' + st4.hasNew);
  const st5 = { ...st2 }; const r5 = tick(st5, mk(9, 76), true, 'part', ''); log('streaming text length changed while scrolled up: ' + r5 + ', hasNew=' + st5.hasNew);
  const st6 = { ...st2 }; const r6 = tick(st6, mk(9, 76), true, '', '思考'); log('streaming reasoning length changed while scrolled up: ' + r6 + ', hasNew=' + st6.hasNew);
  const st7 = { ...st1 }; const r7 = tick(st7, mk(9, 77), false, '', ''); log('new visible event while at bottom: ' + r7 + ', hasNew=' + st7.hasNew);
  log('note: this mirror is static-derived; no ArkUI scroll/widget runtime. Hidden-only older live ticks are expected to be no-ops; actual device old-page success path is still not tested (README declares).');
}
log('');

log('-- PROBE 12: actual retained fix answers (final parse) contain literal stars where expected and no spurious emphasis');
{
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prompts');
  for (const f of ['prompt-fix-literal-stars.json', 'prompt-fix-stream-markdown.json']) {
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const text = j.assistantMessages.map((m) => m.text).join('\n\n');
    const blocks = parseMarkdown(text);
    const styledSpans = blocks.flatMap((b) => {
      if (b.kind === 'paragraph' || b.kind === 'heading') return b.spans;
      if (b.kind === 'list') return b.items.flatMap((i) => i.spans);
      if (b.kind === 'table' && b.table) return b.table.rows.flatMap((r) => r.cells.flatMap((c) => c.spans));
      return [];
    }).filter((s) => s.bold || s.italic || s.strike);
    log('file: ' + f + ' | chars=' + text.length + ' | block kinds=' + JSON.stringify(blocks.map((b) => b.kind)) + ' | styled spans (bold/italic/strike; includes intended bold)=' + styledSpans.length);
    log('  blocks: ' + JSON.stringify(blocks.map(flattenBlock)));
    if (f === 'prompt-fix-stream-markdown.json') {
      const list = blocks.find((b) => b.kind === 'list');
      log('  literal star occurrences in list items (code spans included): ' + JSON.stringify(list ? list.items.map((i) => i.spans.map((s) => s.text).join('')) : []));
    }
  }
  log('note: the stream-markdown answer has all literal * / 2 * 3 / 2 ** 3 inside inline-code spans; the literal-stars answer has plain `2 * 3 = 6` in a paragraph with no other emphasis. So the retained fix evidence confirms the isolated cases, not the ambiguous mixed case in PROBE 5d.');
}
log('');
log('summary: PROBE 1-5c/10 positive for MUST-01; PROBE 6 still name-only LIFO (disclosed); PROBE 8 dedupe fixed; PROBE 5d/5e are residual low/limitations; PROBE 11 mirrors onTick hidden-only fix; PROBE 12 checks actual retained answers.');

const text = out.join('\n') + '\n';
const here = path.dirname(fileURLToPath(import.meta.url));
fs.writeFileSync(path.join(here, 'behavior-probes-round2.txt'), text);
process.stdout.write(text);
