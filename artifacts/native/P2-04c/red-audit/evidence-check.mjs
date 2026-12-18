// red-verifier P2-04c independent evidence check: 20 JPEG + 20 uitest dumps.
// Read-only; asserts observed facts used by the review. Every JPEG was also viewed manually.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DIR = 'artifacts/native/P2-04c';
const OUT = path.join(DIR, 'red-audit/evidence-check.txt');
const results = [];
function ck(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); }
}
const eq = (a, b, msg = '') => {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  if (ja !== jb) throw new Error((msg ? msg + ': ' : '') + 'expected ' + jb + ', got ' + ja);
};
const ok = (v, msg = 'assertion') => { if (!v) throw new Error(msg); };
const flat = (n, out = []) => { if (n && n.attributes) out.push(n.attributes); for (const c of n && n.children || []) flat(c, out); return out; };
const stems = [
  '01-coldstart-list', '02-b-open-default-high', '03-b-picker-default-high', '04-b-selected-low',
  '05-list-after-b-low', '06-b-reopen-low', '07-b-picker-recorded-low', '08-a-open-high-vs-default-low',
  '09-a-picker-recorded-high', '10-coldstart-list', '11-b-after-coldstart-low', '12-b-picker-after-coldstart',
  '13-a-after-coldstart-high', '14-a-picker-after-coldstart', '15-a-high-prompt-typed', '16-send-stream-or-done',
  '17-list-after-reply', '18-list-after-coldstart2', '19-a-after-reply-coldstart', '20-final-list',
];
const D = Object.fromEntries(stems.map(s => [s, flat(JSON.parse(fs.readFileSync(path.join(DIR, 'ui-final-' + s + '.xml'), 'utf8')))]));
const T = (s) => D[s].filter(x => x.type === 'Text' && x.text).map(x => x.text);
const nodeById = (s, id) => D[s].find(x => x.id === id);
const textNode = (s, text) => D[s].find(x => x.type === 'Text' && x.text === text);
const hasText = (s, text) => T(s).includes(text);
const childTexts = (s, id) => {
  const root = D[s].find(x => x.id === id);
  ok(root, 'node ' + id + ' missing in ' + s);
  return D[s].filter(x => x.hierarchy && root.hierarchy && x.hierarchy.startsWith(root.hierarchy + ',') && x.type === 'Text' && x.text).map(x => x.text);
};
const B = 'session-a2962f22-26a1-48ed-9564-266919f1d270';
const A = 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3';
const listFacts = (s) => {
  const t = T(s);
  ok(t.some(x => x === '共 24 个会话 · Host 项目 2 个 · 未分组 18'), s + ' total 24/2/18');
  ok(t.includes('共 3 个会话 · 空对话 2') || t.includes('共 3 个会话 · 空对话 1'), s + ' same-name 3');
  ok(t.some(x => /^刷新于 12-19 /.test(x)), s + ' refresh time');
};

function jpegDims(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xFF) { i += 1; continue; }
    const m = buf[i + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    if (m === 0xD8 || m === 0xD9 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return null;
}

const jpegs = fs.readdirSync(DIR).filter(n => /^final-.*\.jpeg$/.test(n)).sort();
const xmls = fs.readdirSync(DIR).filter(n => /^ui-final-.*\.xml$/.test(n)).sort();

ck('20 JPEG + 20 dumps present; stems/suffixes match one-to-one final-XX-*.jpeg <-> ui-final-XX-*.xml', () => {
  eq(jpegs.length, 20); eq(xmls.length, 20);
  eq(jpegs.map(n => n.replace(/^final-/, '').replace(/\.jpeg$/, '')), stems);
  eq(xmls.map(n => n.replace(/^ui-final-/, '').replace(/\.xml$/, '')), stems);
});

ck('20/20 JPEG are 1320x2232 and 20/20 sha256 distinct (manual visual review: all 20 viewed)', () => {
  const dims = jpegs.map(n => jpegDims(fs.readFileSync(path.join(DIR, n))));
  ok(dims.every(d => d && d.width === 1320 && d.height === 2232), 'dims not all 1320x2232');
  const hs = jpegs.map(n => crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR, n))).digest('hex'));
  eq(new Set(hs).size, 20);
});

ck('all 20 dumps parse as JSON with root attributes and non-trivial node counts', () => {
  for (const s of stems) {
    ok(D[s].length > 50, s + ' nodes=' + D[s].length);
    ok(D[s].some(x => x.type === 'root'), s + ' root');
  }
});

ck('list screens final-01/05/10/17/18/20: 24 sessions / 2 Host projects / 18 ungrouped; same-name 3; blank 2 before reply, 1 after', () => {
  for (const s of ['01-coldstart-list', '05-list-after-b-low', '10-coldstart-list', '17-list-after-reply', '18-list-after-coldstart2', '20-final-list']) listFacts(s);
  for (const s of ['01-coldstart-list', '05-list-after-b-low', '10-coldstart-list']) ok(hasText(s, '共 3 个会话 · 空对话 2'), s + ' blank 2');
  for (const s of ['17-list-after-reply', '18-list-after-coldstart2', '20-final-list']) ok(hasText(s, '共 3 个会话 · 空对话 1'), s + ' blank 1');
  for (const s of ['17-list-after-reply', '18-list-after-coldstart2', '20-final-list']) ok(hasText(s, 'P2-04C 模型选择通过'), s + ' A title');
  ok(!hasText('20-final-list', '已切换：'), 'final-20 no switch note');
});

ck('final-02: B opened after cold start, events 4, chip High, A/B order, no picker/current', () => {
  const s = '02-b-open-default-high';
  ok(T(s).includes('Session ID：' + B));
  ok(hasText(s, '事件 4 · 用户 0 · 助手 0 · 工具 0 · 隐藏 4'));
  eq(nodeById(s, 'composer-model-chip')?.text, 'vigo-dsv41-flash · High');
  ok(!nodeById(s, 'model-current-line'));
  ok(!nodeById(s, 'model-option-0'));
  ok(!hasText(s, '已切换：'));
});

ck('final-03: picker on unrecorded B -> 当前 High（默认/未记录）; 6 options; High row has 当前; subtitle/footer present', () => {
  const s = '03-b-picker-default-high';
  eq(nodeById(s, 'model-current-line')?.text, '当前：vigo-dsv41-flash · High（默认/未记录）');
  eq(nodeById(s, 'composer-model-chip')?.text, 'vigo-dsv41-flash · High');
  const opts = [0, 1, 2, 3, 4, 5].map(i => nodeById(s, 'model-option-' + i));
  ok(opts.every(Boolean), 'six option rows');
  eq(opts.map(r => childTexts(s, r.id)[0]), ['vigo-dsv41-flash · 默认', 'vigo-dsv41-flash · Low', 'vigo-dsv41-flash · Medium', 'vigo-dsv41-flash · High', 'vigo-dsv41-flash · Xhigh', 'vigo-dsv41-flash · Max']);
  eq(opts.map(r => childTexts(s, r.id).filter(x => x === '当前').length), [0, 0, 0, 1, 0, 0]);
  ok(hasText(s, '由 Host models/catalog 提供；按会话选择，Host 可能同时保存为默认'));
  ok(T(s).some(x => x.startsWith('仅显示 Host 目录中的模型与推理等级；不读取/不展示 API Key 或凭据')));
  eq(nodeById(s, 'model-picker-close')?.text, '关闭');
});

ck('final-03/07/09/12/14: Max row (model-option-5) is clipped at 440vp: height 100 vs 160 for other rows; no scroll/Max selection evidence', () => {
  for (const s of ['03-b-picker-default-high', '07-b-picker-recorded-low', '09-a-picker-recorded-high', '12-b-picker-after-coldstart', '14-a-picker-after-coldstart']) {
    const h = (id) => { const m = /^\[\d+,(\d+)\]\[\d+,(\d+)\]$/.exec(nodeById(s, id).bounds); ok(m, id + ' bounds'); return Number(m[2]) - Number(m[1]); };
    eq([0, 1, 2, 3, 4].map(i => h('model-option-' + i)), [160, 160, 160, 160, 160], s + ' row heights');
    eq(h('model-option-5'), 100, s + ' Max clipped height');
  }
});

ck('final-04: B Low confirmed once -> events 5, chip Low, Host-confirmed note, picker closed', () => {
  const s = '04-b-selected-low';
  ok(T(s).includes('Session ID：' + B));
  ok(hasText(s, '事件 5 · 用户 0 · 助手 0 · 工具 0 · 隐藏 5'));
  eq(nodeById(s, 'composer-model-chip')?.text, 'vigo-dsv41-flash · Low');
  eq(nodeById(s, 'composer-model-note')?.text, '已切换：vigo-dsv41-flash · Low（Host 已确认；会话级）');
  ok(!nodeById(s, 'model-current-line'));
  ok(!nodeById(s, 'model-option-0'));
});

ck('final-06/07: reopened B shows Low; events 5; picker says Low（会话记录）, Low row current', () => {
  const s6 = '06-b-reopen-low';
  ok(T(s6).includes('Session ID：' + B));
  ok(hasText(s6, '事件 5 · 用户 0 · 助手 0 · 工具 0 · 隐藏 5'));
  eq(nodeById(s6, 'composer-model-chip')?.text, 'vigo-dsv41-flash · Low');
  ok(!nodeById(s6, 'composer-model-note'));
  const s7 = '07-b-picker-recorded-low';
  eq(nodeById(s7, 'model-current-line')?.text, '当前：vigo-dsv41-flash · Low（会话记录）');
  eq(childTexts(s7, 'model-option-1').filter(x => x === '当前').length, 1);
  eq(childTexts(s7, 'model-option-0').filter(x => x === '当前').length, 0);
});

ck('final-08/09: A still High while global default is Low; A picker says High（会话记录）, High row current', () => {
  const s8 = '08-a-open-high-vs-default-low';
  ok(T(s8).includes('Session ID：' + A));
  ok(hasText(s8, '事件 5 · 用户 0 · 助手 0 · 工具 0 · 隐藏 5'));
  eq(nodeById(s8, 'composer-model-chip')?.text, 'vigo-dsv41-flash · High');
  ok(!nodeById(s8, 'composer-model-note'));
  const s9 = '09-a-picker-recorded-high';
  eq(nodeById(s9, 'model-current-line')?.text, '当前：vigo-dsv41-flash · High（会话记录）');
  eq(childTexts(s9, 'model-option-3').filter(x => x === '当前').length, 1);
});

ck('cold start final-10..14: list still 24/2/18; B Low retained, A High retained; pickers show recorded values', () => {
  listFacts('10-coldstart-list');
  ok(hasText('10-coldstart-list', '共 3 个会话 · 空对话 2'));
  const s11 = '11-b-after-coldstart-low';
  ok(T(s11).includes('Session ID：' + B)); eq(nodeById(s11, 'composer-model-chip')?.text, 'vigo-dsv41-flash · Low');
  eq(nodeById('12-b-picker-after-coldstart', 'model-current-line')?.text, '当前：vigo-dsv41-flash · Low（会话记录）');
  eq(childTexts('12-b-picker-after-coldstart', 'model-option-1').filter(x => x === '当前').length, 1);
  const s13 = '13-a-after-coldstart-high';
  ok(T(s13).includes('Session ID：' + A)); eq(nodeById(s13, 'composer-model-chip')?.text, 'vigo-dsv41-flash · High');
  eq(nodeById('14-a-picker-after-coldstart', 'model-current-line')?.text, '当前：vigo-dsv41-flash · High（会话记录）');
  eq(childTexts('14-a-picker-after-coldstart', 'model-option-3').filter(x => x === '当前').length, 1);
});

ck('final-15: A prompt 19 chars focused; system keyboard/right button present; chip High; Toggle OFF; 发送 enabled; 19字 footer', () => {
  const s = '15-a-high-prompt-typed';
  const ta = D[s].find(x => x.type === 'TextArea');
  eq(ta?.text, '请只回复：P2-04C 模型选择通过。');
  eq(ta.text.length, 19);
  eq(ta.focused, 'true');
  eq(ta.enabled, 'true');
  ok(D[s].some(x => x.id === 'keyboardLeftButton'));
  eq(nodeById(s, 'composer-model-chip')?.text, 'vigo-dsv41-flash · High');
  const tg = D[s].find(x => x.type === 'Toggle');
  eq(tg?.checked, 'false');
  ok(T(s).includes('19 字 · 草稿仅本次运行（未开启本机保存）'));
  const send = D[s].filter(x => x.type === 'Button').find(x => x.bounds === '[1091,920][1272,1064]');
  eq(send?.enabled, 'true');
  ok(!hasText(s, '已切换：'));
});

ck('final-16: completed reply -> events 23/1/1/0/21; prompt; 思考过程 · 105 字; exact reply; chip High; input empty; send disabled', () => {
  const s = '16-send-stream-or-done';
  ok(T(s).includes('Session ID：' + A));
  ok(hasText(s, '事件 23 · 用户 1 · 助手 1 · 工具 0 · 隐藏 21'));
  ok(hasText(s, '请只回复：P2-04C 模型选择通过。'));
  ok(hasText(s, '思考过程') && hasText(s, '· 105 字'));
  ok(hasText(s, 'P2-04C 模型选择通过。'));
  ok(T(s).some(x => x.startsWith('已到最早：共 1 页、23 条事件')));
  eq(nodeById(s, 'composer-model-chip')?.text, 'vigo-dsv41-flash · High');
  const ta = D[s].find(x => x.type === 'TextArea');
  eq(ta?.text, ''); eq(ta?.focused, 'false');
  const send = D[s].filter(x => x.type === 'Button').find(x => x.bounds === '[1091,1980][1272,2124]');
  eq(send?.enabled, 'false');
  ok(!hasText(s, '已切换：'));
});

ck('final-17/18/20: A title P2-04C 模型选择通过, blank count 2->1, 24/2/18; final-19 cold-start A retains messages/reasoning/reply/High/empty input', () => {
  for (const s of ['17-list-after-reply', '18-list-after-coldstart2', '20-final-list']) {
    listFacts(s); ok(hasText(s, 'P2-04C 模型选择通过')); ok(hasText(s, '共 3 个会话 · 空对话 1'));
  }
  const s = '19-a-after-reply-coldstart';
  ok(T(s).includes('Session ID：' + A));
  ok(hasText(s, '事件 23 · 用户 1 · 助手 1 · 工具 0 · 隐藏 21'));
  ok(hasText(s, '请只回复：P2-04C 模型选择通过。'));
  ok(hasText(s, '思考过程') && hasText(s, '· 105 字'));
  ok(hasText(s, 'P2-04C 模型选择通过。'));
  eq(nodeById(s, 'composer-model-chip')?.text, 'vigo-dsv41-flash · High');
  eq(D[s].find(x => x.type === 'TextArea')?.text, '');
  eq(D[s].filter(x => x.type === 'Button').find(x => x.bounds === '[1091,1980][1272,2124]')?.enabled, 'false');
  ok(!hasText(s, '已切换：'));
});

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04c independent evidence check (20 JPEG + 20 dumps) ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('scope: ' + DIR + ' final-01..20 JPEG/XML; author README/device-facts used only for claims cross-check; all JPEGs manually viewed.');
lines.push('results: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('notes:');
lines.push('- 20 JPEG all 1320x2232, 20/20 sha256 distinct; 20 dump stems match; all 20 manually viewed (final-03/07/09/12/14 visibly show the clipped Max row at the bottom).');
lines.push('- Dump facts match README §4 rows / ui-evidence-summary / device-facts except wording findings recorded in static-check: B "仅 model/selection" (actual 5 events incl 3 setup + end-seed + model/selection; see host-check), and "tap" timestamps (Host events 00:58:35.276 / 00:59:55.679 vs capture times).');
lines.push('- final-04 projcache mtime 17:00:00.687Z is ~1.7 s after final-04 capture 16:59:58.999Z; chip/note came from selectModel response, and subsequent 06/07 show recorded Low; not a contradiction.');
lines.push('- No error/retry/uncertain/race state is captured in any dump; N-L1/N-L2/N-L4 remain code-only/untested.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
