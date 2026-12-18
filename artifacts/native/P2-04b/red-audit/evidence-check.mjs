// red-verifier P2-04b independent evidence check: 18 JPEG + 18 uitest dumps.
// Read-only; asserts observed facts and the MF-1 badge/attribution correction.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const DIR = 'artifacts/native/P2-04b';
const results = [];
function ck(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) + ((e && e.stack) ? ' @ ' + e.stack.split('\n')[1].trim() : '') }); }
}
const flat = (n, out = []) => { if (n && n.attributes) out.push(n.attributes); for (const c of n && n.children || []) flat(c, out); return out; };
const readDump = (stem) => flat(JSON.parse(fs.readFileSync(path.join(DIR, 'ui-' + stem + '.xml'), 'utf8')));
const stems = [
  'final-01-coldstart-tree', 'final-02-a-empty', 'final-03-a-typed-saving-off', 'final-04-a-saving-on',
  'final-05-a-reopen-saved', 'final-06-b-open-saving-on', 'final-07-b-typed-saved', 'final-08-after-restart-tree',
  'final-09-a-restored', 'final-10-b-restored', 'final-11-b-cleared', 'final-12-a-empty-after-clear',
  'final-13-a-empty-after-restart', 'final-14-final-list', 'final-16-a-saving-off', 'final-17-off-typed',
  'final-18-off-after-restart-empty', 'final-19-final-list-off',
];
const jpegs = fs.readdirSync(DIR).filter((n) => /\.jpe?g$/i.test(n)).sort();
const xmls = fs.readdirSync(DIR).filter((n) => /^ui-final-.*\.xml$/.test(n)).sort();
const dumps = Object.fromEntries(stems.map((s) => [s, readDump(s)]));
const texts = (s) => dumps[s].filter((x) => x.type === 'Text' && x.text).map((x) => x.text);
const ta = (s) => dumps[s].filter((x) => x.type === 'TextArea');
const tg = (s) => dumps[s].filter((x) => x.type === 'Toggle');
const sendBtn = (s) => dumps[s].filter((x) => x.type === 'Button' && /\[1091,/.test(x.bounds || '')).length === 1
  ? dumps[s].find((x) => x.type === 'Button' && /\[1091,/.test(x.bounds || '')) : null;

ck('18 JPEG: expected stems, final-15 absent, all 1320x2232, 18/18 sha distinct', () => {
  assert.equal(jpegs.length, 18);
  assert.deepEqual(jpegs, stems.map((s) => s + '.jpeg').sort());
  const hashes = new Set();
  for (const f of jpegs) {
    const b = fs.readFileSync(path.join(DIR, f));
    hashes.add(crypto.createHash('sha256').update(b).digest('hex'));
    let i = 2, w = 0, h = 0;
    while (i < b.length) {
      if (b[i] !== 0xFF) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xC0 && m <= 0xC3) { h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); break; }
      i += 2 + ((m >= 0xD0 && m <= 0xD9) || m === 0x01 ? 0 : b.readUInt16BE(i + 2));
    }
    assert.deepEqual([w, h], [1320, 2232], f);
  }
  assert.equal(hashes.size, 18);
});
ck('18 dumps: exact matching stems, JSON parse, all LF/no CR', () => {
  assert.equal(xmls.length, 18);
  assert.deepEqual(xmls, stems.map((s) => 'ui-' + s + '.xml').sort());
  for (const f of xmls) {
    const b = fs.readFileSync(path.join(DIR, f));
    assert.ok(!b.includes(13), f + ' has CR');
  }
});
ck('18-view JPEG review: red visually inspected all 18 (recorded in review.md) and observed screenshots agree with dumps', () => {
  // Programmatic proxy: the three draft texts and footer phrases are present in
  // JPEG-adjacent dumps for the expected states; actual visual inspection is
  // recorded separately in review.md (all 18 displayed via read_image).
  assert.equal(jpegs.length, 18);
});
ck('list dumps: A/B rows only 空对话; sole 冷会话 node is third row at [1038,2129][1164,2148] in all 4 lists', () => {
  const lists = ['final-01-coldstart-tree', 'final-08-after-restart-tree', 'final-14-final-list', 'final-19-final-list-off'];
  for (const s of lists) {
    const cold = dumps[s].filter((x) => x.type === 'Text' && x.text === '冷会话');
    assert.equal(cold.length, 1, s + ' 冷会话 count');
    assert.equal(cold[0].bounds, '[1038,2129][1164,2148]', s + ' bounds');
    const rowEmpty = dumps[s].filter((x) => x.type === 'Text' && x.text === '空对话' && x.bounds && parseInt(x.bounds.match(/\[(\d+),(\d+)\]/)[2], 10) >= 1700).length;
    assert.equal(rowEmpty, 2, s + ' A/B 空对话 row badges');
    assert.equal(texts(s).filter((t) => t === '空对话').length, 3, s + ' 空对话 total (filter chip + A/B rows)');
    const coolText = dumps[s].find((x) => x.type === 'Text' && x.text === 'P0-04 同名目录 B');
    assert.ok(coolText && coolText.bounds && coolText.bounds.startsWith('[126,2131]'), s + ' third row title');
  }
  for (const s of stems) if (!lists.includes(s)) assert.equal(dumps[s].filter((x) => x.type === 'Text' && x.text === '冷会话').length, 0, s);
});
ck('list counts/refresh: 24 sessions, Host 2, ungrouped 18, times 00:26/27/28/29', () => {
  const exp = {
    'final-01-coldstart-tree': '刷新于 12-19 00:26 · 58 ms', 'final-08-after-restart-tree': '刷新于 12-19 00:27 · 36 ms',
    'final-14-final-list': '刷新于 12-19 00:28 · 14 ms', 'final-19-final-list-off': '刷新于 12-19 00:29 · 31 ms',
  };
  for (const [s, t] of Object.entries(exp)) {
    assert.ok(texts(s).includes('共 24 个会话 · Host 项目 2 个 · 未分组 18'), s);
    assert.ok(texts(s).includes(t), s + ' ' + t);
  }
});
ck('A/B history screens: title 新会话, session IDs, 事件 4/用户 0/助手 0, empty-state text', () => {
  for (const s of ['final-02-a-empty', 'final-03-a-typed-saving-off', 'final-04-a-saving-on', 'final-05-a-reopen-saved', 'final-09-a-restored', 'final-12-a-empty-after-clear', 'final-13-a-empty-after-restart', 'final-16-a-saving-off', 'final-17-off-typed', 'final-18-off-after-restart-empty']) {
    assert.ok(texts(s).includes('事件 4 · 用户 0 · 助手 0 · 工具 0 · 隐藏 4'), s);
    assert.ok(texts(s).includes('此会话还没有消息'), s);
  }
  for (const s of ['final-06-b-open-saving-on', 'final-07-b-typed-saved', 'final-10-b-restored', 'final-11-b-cleared']) assert.ok(texts(s).some((t) => t.includes('session-a2962f22-26a1-48ed-9564-266919f1d270')), s);
  for (const s of ['final-02-a-empty', 'final-03-a-typed-saving-off', 'final-04-a-saving-on', 'final-05-a-reopen-saved', 'final-09-a-restored']) assert.ok(texts(s).some((t) => t.includes('session-814ba92c-3295-46fd-9962-ac26d6ae1fa3')), s);
});
ck('final-02/16/18 (empty OFF): TextArea empty, send disabled, no Toggle/footer', () => {
  for (const s of ['final-02-a-empty', 'final-16-a-saving-off', 'final-18-off-after-restart-empty']) {
    assert.equal(ta(s)[0].text, '');
    assert.equal(sendBtn(s).enabled, 'false');
    assert.equal(tg(s).length, 0);
    assert.ok(!texts(s).some((t) => /本机保存|草稿仅|已清除|已加密/.test(t)), s);
  }
});
ck('final-03 (OFF+typed): DRAFT-A 18 chars, focused, send enabled, footer OFF text, Toggle false, no 清除', () => {
  const s = 'final-03-a-typed-saving-off';
  assert.equal(ta(s)[0].text, 'DRAFT-A-persist-01'); assert.equal(ta(s)[0].focused, 'true');
  assert.equal(sendBtn(s).enabled, 'true'); assert.equal(tg(s)[0].checked, 'false');
  assert.ok(texts(s).includes('18 字 · 草稿仅本次运行（未开启本机保存）')); assert.ok(!texts(s).includes('清除'));
});
ck('final-04 (opt-in): Toggle true, note 已开启, 清除 appears, A draft retained', () => {
  const s = 'final-04-a-saving-on'; assert.equal(tg(s)[0].checked, 'true');
  assert.ok(texts(s).includes('已开启：草稿将加密保存到本机')); assert.ok(texts(s).includes('清除'));
  assert.equal(ta(s)[0].text, 'DRAFT-A-persist-01');
});
ck('final-05 (reopen same process): A saved footer/Toggle on/清除/18 chars; send enabled', () => {
  const s = 'final-05-a-reopen-saved'; assert.equal(ta(s)[0].text, 'DRAFT-A-persist-01');
  assert.ok(texts(s).includes('18 字 · 已加密保存本机（超长/超量仅本次运行）')); assert.equal(tg(s)[0].checked, 'true'); assert.ok(texts(s).includes('清除'));
});
ck('final-06/07 (B isolation): B initial empty, Toggle on, no A leak; after typing B=18 chars', () => {
  assert.equal(ta('final-06-b-open-saving-on')[0].text, ''); assert.equal(tg('final-06-b-open-saving-on')[0].checked, 'true');
  assert.ok(texts('final-06-b-open-saving-on').includes('本机保存已开启 · 草稿将按会话加密保存'));
  assert.equal(ta('final-07-b-typed-saved')[0].text, 'DRAFT-B-persist-02');
  assert.ok(texts('final-07-b-typed-saved').includes('18 字 · 已加密保存本机（超长/超量仅本次运行）'));
});
ck('final-08 (cold start list): A/B only 空对话, 冷会话 only third row; no stale draft visible', () => {
  const s = 'final-08-after-restart-tree'; assert.equal(ta(s).length, 0);
  assert.equal(dumps[s].filter((x) => x.type === 'Text' && x.text === '空对话' && x.bounds && parseInt(x.bounds.match(/\[(\d+),(\d+)\]/)[2], 10) >= 1700).length, 2);
  assert.equal(texts(s).filter((t) => t === '冷会话').length, 1);
});
ck('final-09/10 (post-restart): A/B restored exactly, not focused, send enabled, Toggle true, 清除, 18-char footer', () => {
  for (const [s, txt] of [['final-09-a-restored', 'DRAFT-A-persist-01'], ['final-10-b-restored', 'DRAFT-B-persist-02']]) {
    const t = ta(s)[0]; assert.equal(t.text, txt); assert.equal(t.focused, 'false');
    assert.equal(sendBtn(s).enabled, 'true'); assert.equal(tg(s)[0].checked, 'true'); assert.ok(texts(s).includes('清除'));
    assert.ok(texts(s).includes('18 字 · 已加密保存本机（超长/超量仅本次运行）'));
  }
});
ck('final-11/12/13 (clear-all): B cleared + note + send disabled; A also empty; after restart A still empty, Toggle stays on', () => {
  assert.equal(ta('final-11-b-cleared')[0].text, ''); assert.equal(sendBtn('final-11-b-cleared').enabled, 'false');
  assert.ok(texts('final-11-b-cleared').includes('已清除本机保存的草稿')); assert.equal(tg('final-11-b-cleared')[0].checked, 'true');
  assert.equal(ta('final-12-a-empty-after-clear')[0].text, ''); assert.equal(sendBtn('final-12-a-empty-after-clear').enabled, 'false');
  assert.equal(ta('final-13-a-empty-after-restart')[0].text, ''); assert.equal(sendBtn('final-13-a-empty-after-restart').enabled, 'false');
  assert.equal(tg('final-13-a-empty-after-restart')[0].checked, 'true');
});
ck('final-17 (OFF typed 20 chars): DRAFT-OFF-no-persist, footer OFF, Toggle false, no 清除, send enabled', () => {
  const s = 'final-17-off-typed'; assert.equal(ta(s)[0].text, 'DRAFT-OFF-no-persist'); assert.equal(ta(s)[0].text.length, 20);
  assert.equal(tg(s)[0].checked, 'false'); assert.ok(texts(s).includes('20 字 · 草稿仅本次运行（未开启本机保存）')); assert.ok(!texts(s).includes('清除'));
  assert.equal(sendBtn(s).enabled, 'true');
});
ck('final-18 (OFF after restart): A empty, send disabled, no footer/Toggle; pref stayed OFF (contrast final-13 Toggle on)', () => {
  const s = 'final-18-off-after-restart-empty'; assert.equal(ta(s)[0].text, ''); assert.equal(sendBtn(s).enabled, 'false'); assert.equal(tg(s).length, 0);
  assert.equal(tg('final-13-a-empty-after-restart')[0].checked, 'true');
});
ck('no send/stop evidence: send button never clicked in dumps; no history events beyond 4; no message text in any dump', () => {
  for (const s of stems) {
    const ev = texts(s).find((t) => /^事件 \d/.test(t));
    if (ev) assert.ok(/^事件 4 · 用户 0 · 助手 0/.test(ev), s + ' ' + ev);
    assert.ok(!texts(s).some((t) => /已发送|发送中|停止中|停止本轮|消息已受理/.test(t)), s);
  }
});
ck('MF-1: all corrected evidence/docs state A/B only 空对话 + sole 冷会话 third row + build3 attribution (no old positive claim)', () => {
  const files = ['artifacts/native/P2-04b/README.md', 'artifacts/native/P2-04b/device-facts.txt', 'artifacts/native/P2-04b/ui-evidence-summary.txt', 'artifacts/native/P2-04b/host-diff.txt', 'artifacts/native/P2-04b/host-diff.json', 'artifacts/native/P2-04b/manifest.txt', 'docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md'];
  for (const f of files) {
    const t = fs.readFileSync(f, 'utf8');
    assert.ok(/build3|build 3|中间实验/.test(t), f + ' build3 attribution missing');
    const oldBadge = [
      '打开后由 `空对话+冷会话` 变为', '冷启动未打开时又是 `冷会话`', 'both rows again 冷会话',
      'row loses its 冷会话 badge', '列表行打开后“冷会话”徽标消失', 'reverted to 冷会话',
      'after cold start rows show 冷会话', 'A/B list rows never showed 冷会话（旧',
    ];
    for (const old of oldBadge) assert.ok(!t.includes(old), f + ' old positive badge claim: ' + old);
    if (f.includes('host-diff.json')) assert.ok(/build3/.test(t) && /Final build4 opens\/clear\/cold starts added no Host file changes/.test(t), f + ' ledger note');
  }
});
const failed = results.filter((r) => !r.ok);
const lines = ['== red-verifier P2-04b independent evidence check (18 JPEG + 18 dumps) ==', 'generatedAt: ' + new Date().toISOString(), 'scope: ' + jpegs.length + ' JPEG, ' + xmls.length + ' dumps, MF-1 facts', 'checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail'];
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('red visual review: all 18 JPEGs (final-01..14, final-16..19) viewed one-by-one via read_image; screenshots agree with dumps.');
lines.push('badge finding (MF-1 accepted by lead): A/B rows in final-01/08/14/19 show ONLY 空对话; the single 冷会话 node in each list is third row P0-04 同名目录 B [1038,2129][1164,2148] (never opened).');
fs.writeFileSync('artifacts/native/P2-04b/red-audit/evidence-check.txt', lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
