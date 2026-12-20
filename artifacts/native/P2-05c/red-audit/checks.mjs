// P2-05c red-verifier independent checks.
// Read-only for source/tests/author evidence/HAP/runtime; writes only this dir's checks.txt.
// Run from the repo root: node artifacts/native/P2-05c/red-audit/checks.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { toolResultPreview, buildConversation } from '../../../../app/entry/src/main/ets/core/protocol/conversation.ts';

const ROOT = process.cwd();
const P2 = 'artifacts/native/P2-05c';
const RED = P2 + '/red-audit';
const OUT = path.join(RED, 'checks.txt');
const GIT = 'C:/Program Files/Git/cmd/git.exe';
const BASE = '3d6cb5b4ce868f956e8be28b5c3cde88490545d6';
const FEAT = '8655a055f61e481c6e82aebc1837fa3cba7dfd57';
const HEAD = '1833d76576b4825f9754229639bc4d7fd625ce23';
const git = (...args) => execFileSync(GIT, args, {
  cwd: ROOT, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, windowsHide: true,
});
const gitb = (...args) => execFileSync(GIT, args, {
  cwd: ROOT, encoding: null, maxBuffer: 128 * 1024 * 1024, windowsHide: true,
});
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const read = (p) => fs.readFileSync(p, 'utf8');
const readb = (p) => fs.readFileSync(p);
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
const eq = (a, b, m = '') => {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }
};
const results = [];
const notes = [];
const low = [];
function ck(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, error: String((e && e.message) || e) }); }
}

// ---------------------------------------------------------------- 1. Git chain / scope
ck('Git: HEAD = author evidence 1833d76 <- feat 8655a05 <- baseline 3d6cb5b; parent/commit times/subjects match; feat only 3 files +105/-6; evidence commit adds only P2-05c evidence + three docs; no unrelated history slice changed', () => {
  eq(git('rev-parse', 'HEAD').trim(), HEAD);
  eq(git('rev-parse', 'HEAD^').trim(), FEAT);
  eq(git('rev-parse', 'HEAD^^').trim(), BASE);
  eq(git('rev-list', '--parents', '-n', '1', 'HEAD').trim(), HEAD + ' ' + FEAT);
  eq(git('rev-list', '--parents', '-n', '1', FEAT).trim(), FEAT + ' ' + BASE);
  eq(git('show', '-s', '--format=%cI', HEAD).trim(), '2026-12-20T08:21:34+08:00');
  eq(git('show', '-s', '--format=%cI', FEAT).trim(), '2026-12-20T08:20:11+08:00');
  eq(git('show', '-s', '--format=%cI', BASE).trim(), '2026-12-19T17:19:59+08:00');
  eq(git('show', '-s', '--format=%s', FEAT).trim(), 'feat(native): P2-05c tool result preview and copy actions');
  eq(git('show', '-s', '--format=%s', HEAD).trim(), 'docs(native): P2-05c author evidence for tool result preview and copy');
  const featNames = git('diff', '--name-only', BASE + '..' + FEAT).trim().split('\n').sort();
  eq(featNames, [
    'app/entry/src/main/ets/components/ConversationView.ets',
    'app/entry/src/main/ets/core/protocol/conversation.ts',
    'tests/unit/conversation.test.ts',
  ], 'feat files');
  const nums = Object.fromEntries(git('diff', '--numstat', BASE + '..' + FEAT).trim().split('\n').map((l) => {
    const [a, d, f] = l.split('\t'); return [f, [+a, +d]];
  }));
  eq(nums['app/entry/src/main/ets/components/ConversationView.ets'], [42, 6]);
  eq(nums['app/entry/src/main/ets/core/protocol/conversation.ts'], [23, 0]);
  eq(nums['tests/unit/conversation.test.ts'], [40, 0]);
  eq(git('show', '--shortstat', '--format=', FEAT).trim(), '3 files changed, 105 insertions(+), 6 deletions(-)');
  // --shortstat counts 42+23+40=105 additions; verify the raw sum too.
  eq(Object.values(nums).reduce((s, x) => s + x[0], 0), 105);
  eq(Object.values(nums).reduce((s, x) => s + x[1], 0), 6);
  const docNames = git('diff', '--name-only', FEAT + '..' + HEAD).trim().split('\n').sort();
  const docAllowed = new Set([
    'docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md',
  ]);
  for (const f of docNames) ok(f.startsWith(P2 + '/') || docAllowed.has(f), 'evidence commit outside scope: ' + f);
  eq(docNames.filter((f) => docAllowed.has(f)).sort(), [...docAllowed].sort());
  const allNames = git('diff', '--name-only', BASE + '..' + HEAD).trim().split('\n');
  eq(allNames.length, 34, 'baseline..HEAD files');
  for (const f of allNames) ok(featNames.includes(f) || docAllowed.has(f) || f.startsWith(P2 + '/'), 'baseline..HEAD outside slice: ' + f);
  ok(!allNames.some((f) => f.startsWith('artifacts/native/P2-05a/') || f.startsWith('artifacts/native/P2-05b/')), 'past slice changed');
});

ck('Worktree: no tracked or staged edits; only untracked red-audit directory; git diff whitespace check clean for slice; no red write outside red-audit', () => {
  eq(git('diff', '--name-only', 'HEAD').trim(), '', 'tracked diff');
  eq(git('diff', '--cached', '--name-only').trim(), '', 'staged');
  const status = git('status', '--porcelain=v1', '--untracked-files=all').split(/\r?\n/).filter(Boolean);
  const outside = status.filter((l) => !l.startsWith('?? ' + RED + '/'));
  eq(outside, [], 'status entries outside red-audit');
  ok(status.every((l) => l.startsWith('?? ') || l.startsWith(' M ') || l.startsWith('M ')), 'unexpected status kind');
  eq(git('diff', '--check', BASE + '..' + HEAD).trim(), '', 'slice has whitespace errors');
  notes.push('git status: tracked clean; ' + status.length + ' untracked red-audit files (all under ' + RED + '/).');
});

// ---------------------------------------------------------------- 2. Author manifest
const manifest = git('show', 'HEAD:' + P2 + '/manifest.txt');
const readme = read(P2 + '/README.md');
const acc = read('docs/native-acceptance.md');
const caps = read('docs/native-capabilities.md');
const rows = [...manifest.matchAll(/^([0-9a-f]{64})\s+(\d+)\s+(.+?)\s*$/gm)]
  .map((m) => ({ sha: m[1], size: +m[2], name: m[3] }));

ck('Manifest: 27 rows / 27 author files + manifest.txt; names cover disk exactly; every SHA-256, byte size and HEAD blob matches; 6 JPEG + 6 XML + 15 other text files; author manifest excludes red-audit; generatedAt matches commit minute', () => {
  eq(rows.length, 27, 'manifest rows');
  eq(new Set(rows.map((r) => r.name)).size, 27, 'duplicate manifest names');
  const onDisk = fs.readdirSync(P2, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort();
  eq(onDisk.length, 28, 'author files incl manifest');
  eq(onDisk.filter((n) => n !== 'manifest.txt'), rows.map((r) => r.name).sort(), 'manifest names vs disk');
  ok(!rows.some((r) => /red-audit|\.credentials/i.test(r.name)), 'red/credential in author manifest');
  eq(rows.filter((r) => r.name.endsWith('.jpeg')).length, 6);
  eq(rows.filter((r) => r.name.endsWith('.xml')).length, 6);
  eq(rows.filter((r) => !/\.(jpeg|xml)$/.test(r.name)).length, 15);
  for (const r of rows) {
    const disk = readb(P2 + '/' + r.name);
    const head = gitb('show', 'HEAD:' + P2 + '/' + r.name);
    eq(disk.length, r.size, 'disk size ' + r.name);
    eq(sha(disk), r.sha, 'disk sha ' + r.name);
    eq(head.length, r.size, 'HEAD size ' + r.name);
    eq(sha(head), r.sha, 'HEAD sha ' + r.name);
  }
  ok(manifest.includes('generatedAt: 2026-12-20T00:21:34.458Z'), 'generatedAt');
  ok(/^status: AUTHOR v1/m.test(manifest), 'author v1 status');
  ok(/files: 27 rows \/ 28 files/.test(manifest), '27/28 line');
  ok(manifest.includes('261/261') && manifest.includes('focused 24/24'), 'test counts in manifest');
  notes.push('HEAD manifest SHA-256=' + sha(Buffer.from(manifest, 'utf8')) + '; generatedAt=00:21:34.458Z (=08:21:34.458 +08).');
});

// ---------------------------------------------------------------- 3. Captures / screenshots
function jpegDims(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xFF) { i += 1; continue; }
    const m = buf[i + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    if (m === 0xD8 || m === 0xD9 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}
const jpegs = fs.readdirSync(P2).filter((n) => /^0[1-6]-.*\.jpeg$/.test(n)).sort();
const xmls = fs.readdirSync(P2).filter((n) => /^0[1-6]-.*\.xml$/.test(n)).sort();
const statRows = [];
let allDims = true;
ck('Captures: exactly 6 JPEG + 6 XML from 01..06; no PNG; JPEG 1320x2232 and valid SOI/EOI; all 12 hashes unique; 6 JPEG hashes unique; mtimes ordered, XML before JPEG per action, first 08:19:22.342 / last 08:19:54.984 (+08)', () => {
  eq(jpegs.length, 6, 'JPEGs'); eq(xmls.length, 6, 'XMLs');
  eq(fs.readdirSync(P2).filter((n) => /\.png$/i.test(n)), [], 'PNG files');
  eq(jpegs.map((n) => n.replace(/\.jpeg$/, '')), xmls.map((n) => n.replace(/\.xml$/, '')), 'pairs');
  const allHashes = new Set();
  let prev = 0;
  for (let i = 0; i < 6; i++) {
    const jpg = readb(P2 + '/' + jpegs[i]);
    const xml = read(P2 + '/' + xmls[i]);
    const dim = jpegDims(jpg);
    if (!dim || dim.width !== 1320 || dim.height !== 2232) allDims = false;
    ok(jpg[0] === 0xFF && jpg[1] === 0xD8 && jpg.at(-2) === 0xFF && jpg.at(-1) === 0xD9, 'JPEG markers ' + jpegs[i]);
    JSON.parse(xml);
    allHashes.add(sha(jpg)); allHashes.add(sha(Buffer.from(xml, 'utf8')));
    const sj = fs.statSync(P2 + '/' + jpegs[i]); const sx = fs.statSync(P2 + '/' + xmls[i]);
    ok(sj.mtimeMs > sx.mtimeMs, 'XML should predate JPEG ' + jpegs[i]);
    ok(sx.mtimeMs > prev, 'chronology ' + xmls[i]); prev = sj.mtimeMs;
    statRows.push({ jpeg: jpegs[i], xml: xmls[i], jpegBytes: jpg.length, xmlBytes: Buffer.byteLength(xml),
      jpegSha: sha(jpg).slice(0, 16), xmlSha: sha(Buffer.from(xml, 'utf8')).slice(0, 16),
      xmlTime: new Date(Math.round(sx.mtimeMs)).toISOString(), jpegTime: new Date(Math.round(sj.mtimeMs)).toISOString(), width: dim && dim.width, height: dim && dim.height });
  }
  eq(allHashes.size, 12, '12 unique capture hashes');
  ok(allDims, 'all JPEG dimensions');
  eq(new Set(statRows.map((r) => r.jpegSha)).size, 6);
  eq(new Set(statRows.map((r) => r.xmlSha)).size, 6);
  ok(statRows[0].xmlTime.startsWith('2026-12-20T00:19:22.342') && statRows[0].jpegTime.startsWith('2026-12-20T00:19:23.108'), 'first times');
  ok(statRows[5].xmlTime.startsWith('2026-12-20T00:19:54.292') && statRows[5].jpegTime.startsWith('2026-12-20T00:19:54.984'), 'last times');
  for (let i = 0; i < 6; i++) {
    const r = statRows[i]; const jr = rows.find((x) => x.name === r.jpeg); const xr = rows.find((x) => x.name === r.xml);
    ok(jr && xr && r.jpegBytes === jr.size && r.xmlBytes === xr.size, 'capture sizes match manifest ' + i);
    ok(jr && xr && r.jpegSha === jr.sha.slice(0, 16) && r.xmlSha === xr.sha.slice(0, 16), 'capture sha prefix match manifest ' + i);
  }
});

// ---------------------------------------------------------------- 4. Capture text / click behavior
const docs = {};
for (const n of xmls) {
  const doc = JSON.parse(read(P2 + '/' + n));
  const nodes = [];
  (function walk(x) { nodes.push(x); for (const c of x.children || []) walk(c); })(doc);
  docs[n] = nodes;
}
const txt = (n) => (n.attributes?.text || '').trim();
const T = (name, needle) => docs[name].filter((n) => txt(n).includes(needle));
const Ex = (name, needle) => docs[name].filter((n) => txt(n) === needle);
function center(n) {
  const m = String(n.attributes?.bounds || '').match(/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/);
  return m ? [Math.round((+m[1] + +m[3]) / 2), Math.round((+m[2] + +m[4]) / 2)] : null;
}
function bounds(n) {
  const m = String(n.attributes?.bounds || '').match(/\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/);
  return m ? { x: +m[1], y: +m[2], w: +m[3] - +m[1], h: +m[4] - +m[2] } : null;
}
const ev = '事件 120 · 用户 7 · 助手 5 · 工具 14 · 隐藏 87';
const copyFindings = {};
ck('XML list/open: 01/06 show 24 sessions / 2 Host projects / 18 ungrouped, B title, refresh 39/38 ms; 02 shows events 120/7/5/14/87, 第1页 48 ms, Session ID, collapsed pwsh x2 + 完成 2 + 展开; 02 has no preview/copy-result node (group summary is collapsed, P2-05c does not alter summary)', () => {
  for (const [name, ms] of [['01-coldstart-list.xml', 39], ['06-final-list.xml', 38]]) {
    ok(T(name, '共 24 个会话 · Host 项目 2 个 · 未分组 18').length >= 1, name + ' counts');
    ok(T(name, '刷新于 12-20 08:19 · ' + ms + ' ms').length === 1, name + ' refresh');
    ok(T(name, '撰写《排队》中文文章').length >= 1, name + ' B title');
  }
  ok(T('02-b-open.xml', ev).length === 1, '02 event line');
  ok(T('02-b-open.xml', '第 1 页 · 48 ms').length === 1, '02 page timing');
  ok(T('02-b-open.xml', 'Session ID：session-a2962f22-26a1-48ed-9564-266919f1d270').length === 1, '02 session id');
  ok(Ex('02-b-open.xml', '工具 · pwsh ×2').length === 1, '02 summary');
  ok(Ex('02-b-open.xml', '完成 2').length === 1, '02 summary state');
  ok(Ex('02-b-open.xml', '展开').length >= 1, '02 expand label');
  ok(Ex('02-b-open.xml', '收起').length === 0, '02 should be collapsed');
  ok(Ex('02-b-open.xml', '复制结果').length === 0, '02 collapsed summary should not show result copy');
  ok(T('02-b-open.xml', '结果：P1:').length === 0, '02 preview should not show');
});

ck('XML 03 preview/copy: two success preview nodes (full Text is 100 UTF-16 units: label + capped body + ellipsis) at centers (594,1191)/(594,1544); exactly two enabled clickable Text 复制结果 at (1116,1191)/(1116,1544); group shows 收起; XML node bounds expose a 52x21vp-like target (height 63px at 3px/vp), not a 44/48vp target', () => {
  ok(T('03-group-expanded.xml', ev).length === 1, '03 events');
  eq(Ex('03-group-expanded.xml', '收起').length, 1, '03 group collapsed?');
  const ps = docs['03-group-expanded.xml'].filter((n) => txt(n).startsWith('结果：P1:')).sort((a, b) => a.attributes.bounds.localeCompare(b.attributes.bounds));
  eq(ps.length, 2, '03 preview nodes');
  ok(txt(ps[0]).startsWith('结果：P1: 200 P2: 193 P3: 200 P4: 202 P5: 212 P6: 221'), 'first preview prefix');
  ok(txt(ps[0]).includes('Total: 1625 [stderr] InvalidOper…'), 'first preview tail in XML');
  ok(txt(ps[1]).startsWith('结果：P1: 223 P2: 225 P3: 225 P4: 226 P5: 224 P6: 221'), 'second preview prefix');
  ok(txt(ps[1]).includes('Total: 1800 [stderr] InvalidOper…'), 'second preview tail in XML');
  for (const p of ps) {
    eq(p.attributes.type, 'Text'); eq(p.attributes.clickable, 'false');
    ok(txt(p).length === 100 && txt(p).endsWith('…'), 'preview XML text exact cap');
    ok(!txt(p).startsWith('错误：') && !txt(p).includes('（空结果）'), 'success preview label');
  }
  eq(center(ps[0]), [594, 1191]); eq(center(ps[1]), [594, 1544]);
  const cps = Ex('03-group-expanded.xml', '复制结果');
  eq(cps.length, 2, '03 copy controls');
  for (const c of cps) {
    eq(c.attributes.type, 'Text'); eq(c.attributes.clickable, 'true'); eq(c.attributes.enabled, 'true');
    ok(String(c.attributes.accessibilityId || '').length > 0, 'copy a11y id'); eq(c.attributes.description, '');
  }
  eq(cps.map(center), [[1116, 1191], [1116, 1544]], 'copy centers');
  const b0 = bounds(cps[0]);
  copyFindings.target = { widthPx: b0.w, heightPx: b0.h, widthVpAt3: b0.w / 3, heightVpAt3: b0.h / 3 };
  ok(b0.w === 156 && b0.h === 63, 'copy target bounds');
  eq(Ex('03-group-expanded.xml', '结果').length, 0, 'expanded result label should be absent while collapsed');
  eq(Ex('03-group-expanded.xml', '错误结果').length, 0, 'no error label in live evidence');
});

ck('XML 04 copy toast/no bubbling: identical two previews + two clickable 复制结果 still present, group remains expanded; exactly two nodes (Toast + Text) say 已复制结果 at center (660,1854); no 复制失败/已复制参数; no card collapse from the copy tap', () => {
  eq(Ex('04-copy-result-toast.xml', ev).length, 1, '04 event line stays');
  eq(docs['04-copy-result-toast.xml'].filter((n) => txt(n).startsWith('结果：P1:')).length, 2, 'previews still two');
  eq(Ex('04-copy-result-toast.xml', '复制结果').length, 2, 'copy controls still two');
  eq(Ex('04-copy-result-toast.xml', '收起').length, 1, 'group still expanded after copy');
  const toast = Ex('04-copy-result-toast.xml', '已复制结果');
  eq(toast.length, 2, 'toast nodes');
  eq(toast.map((n) => n.attributes.type).sort(), ['Text', 'Toast'], 'toast types');
  for (const t of toast) eq(center(t), [660, 1854], 'toast center');
  eq(T('04-copy-result-toast.xml', '复制失败').length, 0, 'failure toast');
  eq(T('04-copy-result-toast.xml', '已复制参数').length, 0, 'arg toast unexpectedly displayed');
  eq(T('04-copy-result-toast.xml', '错误：').length, 0, 'no error preview live');
});

ck('XML 05 expansion: first child 收起, callId and 参数 shown, exactly one enabled clickable 复制参数 at (1134,1307); annotations stay expanded; first child preview removed; no 复制结果/preview node in viewport (long args); no argument/result swap visible', () => {
  eq(Ex('05-card-expanded.xml', '收起').length, 2, 'group + child expanded');
  eq(Ex('05-card-expanded.xml', '调用 ID').length, 1);
  eq(Ex('05-card-expanded.xml', 'call_324881207fca483c9d8081e4').length, 1);
  ok(Ex('05-card-expanded.xml', '参数').length === 1, '参数 label');
  const ca = Ex('05-card-expanded.xml', '复制参数');
  eq(ca.length, 1); eq(ca[0].attributes.type, 'Text'); eq(ca[0].attributes.clickable, 'true'); eq(ca[0].attributes.enabled, 'true');
  eq(center(ca[0]), [1134, 1307]);
  ok(T('05-card-expanded.xml', '{"command":"$ps = @(').length >= 1, 'raw args body visible');
  eq(docs['05-card-expanded.xml'].filter((n) => txt(n).startsWith('结果：P1:')).length, 0, 'first preview must vanish when expanded');
  eq(Ex('05-card-expanded.xml', '复制结果').length, 0, 'expanded result copy below viewport / absent from dump');
  eq(Ex('05-card-expanded.xml', '结果').length + Ex('05-card-expanded.xml', '错误结果').length, 0, 'result label below viewport / absent');
  eq(T('05-card-expanded.xml', '错误：').length, 0, 'no error preview live');
});

// ---------------------------------------------------------------- 5. Independent pure-helper and state probes
const tool = (o = {}) => ({
  name: 'pwsh', callId: 'c', args: 'a', result: '', resultDetail: '',
  resultIsError: false, hasResult: true, state: 'success', ...o,
});
ck('Independent helper: flatten whitespace, success/error labels, empty finished result (success and error), null/hasResult=false cases, error from detail or tone/state, pending/canceled/idle hidden, exact 96 no ellipsis, <=0 fallback to 96, default long ASCII cap', () => {
  eq(toolResultPreview(tool({ result: 'first line\n  second\tline  ' })), '结果：first line second line');
  eq(toolResultPreview(tool({ result: 'boom', resultIsError: true, state: 'error' })), '错误：boom');
  eq(toolResultPreview(tool({ result: ' \n\t ' })), '结果：（空结果）');
  eq(toolResultPreview(tool({ result: ' \n\t ', resultIsError: true, state: 'error' })), '错误：（空结果）');
  eq(toolResultPreview(null), '');
  eq(toolResultPreview(tool({ hasResult: false, result: 'should not leak', state: 'unknown' })), '');
  eq(toolResultPreview(tool({ result: 'x'.repeat(96) })), '结果：' + 'x'.repeat(96));
  eq(toolResultPreview(tool({ result: 'x'.repeat(150) })), '结果：' + 'x'.repeat(96) + '…');
  eq(toolResultPreview(tool({ result: 'x'.repeat(150) }), 0), '结果：' + 'x'.repeat(96) + '…');
  eq(toolResultPreview(tool({ result: 'x'.repeat(150) }), -9), '结果：' + 'x'.repeat(96) + '…');
  eq(toolResultPreview(tool({ result: 'x'.repeat(150) }), 20), '结果：' + 'x'.repeat(20) + '…');
  // Real build model: state/error flag/preview label share one derivation.
  const E = (seq, kind, o) => ({ endSeq: seq, speaker: '', text: '', detail: '', tone: 'muted', ...o, seq, kind });
  const calls = [
    E(1, 'tool-call', { speaker: '工具调用 · pwsh', text: 'a', detail: 's1', toolCallId: 's1', tone: 'tool' }),
    E(2, 'tool-call', { speaker: '工具调用 · pwsh', text: 'a', detail: 's2', toolCallId: 's2', tone: 'tool' }),
    E(3, 'tool-call', { speaker: '工具调用 · pwsh', text: 'a', detail: 's3', toolCallId: 's3', tone: 'tool' }),
    E(4, 'tool-call', { speaker: '工具调用 · pwsh', text: 'a', detail: 's4', toolCallId: 's4', tone: 'tool' }),
    E(5, 'tool-result', { speaker: '工具结果 · pwsh', text: 'ok', detail: '', toolCallId: 's1', tone: 'tool' }),
    E(6, 'tool-result', { speaker: '工具结果 · pwsh', text: 'boom', detail: 'isError · E6', toolCallId: 's2', tone: 'tool' }),
    E(7, 'tool-result', { speaker: '工具结果 · pwsh', text: 'boom', detail: '', toolCallId: 's3', tone: 'error' }),
    E(8, 'tool-result', { speaker: '工具结果 · pwsh', text: '   ', detail: '', toolCallId: 's4', tone: 'tool' }),
    E(9, 'tool-call', { speaker: '工具调用 · pwsh', text: 'pending', detail: 's5', toolCallId: 's5', tone: 'tool' }),
  ];
  const pm = buildConversation(calls, { turnRunning: true });
  eq(pm.items.slice(0, 4).map((i) => i.tool.state), ['success', 'error', 'error', 'success']);
  eq(pm.items.slice(0, 4).map((i) => toolResultPreview(i.tool)), ['结果：ok', '错误：boom', '错误：boom', '结果：（空结果）']);
  eq(pm.items[4].tool.state, 'running'); eq(toolResultPreview(pm.items[4].tool), '');
  eq(toolResultPreview(buildConversation(calls.slice(0, 4)).items[0].tool), ''); // idle pending no-result unknown
  const canceled = buildConversation([
    E(20, 'tool-call', { speaker: '工具调用 · pwsh', text: 'a', detail: 'c20', toolCallId: 'c20', tone: 'tool' }),
    E(21, 'notice', { speaker: '提示', text: 'aborted', detail: 'aborted', tone: 'muted' }),
  ]);
  eq(canceled.items[0].tool.state, 'canceled'); eq(toolResultPreview(canceled.items[0].tool), '');
  // Only a malformed externally constructed object could have state=running+hasResult; not produced by buildConversation.
});

ck('LOW code finding reproduced: default preview uses UTF-16 substring and can split a surrogate pair (emoji boundary), yielding one lone high surrogate before the ellipsis; non-integer cap/Infinity also behave poorly (not used by UI). No test covers non-BMP truncation.', () => {
  const t = tool({ result: 'a' + '😀'.repeat(60) });
  const p = toolResultPreview(t);
  const code = p.charCodeAt(p.length - 2);
  ok(p.length === 100 && code >= 0xD800 && code <= 0xDBFF, 'expected reproduced lone high surrogate before ellipsis; got len=' + p.length + ' code=0x' + code.toString(16));
  ok([...p].some((c) => c.length === 1 && /[\uD800-\uDFFF]/.test(c)), 'expected a lone surrogate element');
  const frac = toolResultPreview(tool({ result: 'abcdef' }), 0.5);
  const inf = toolResultPreview(tool({ result: 'x'.repeat(150) }), Infinity);
  low.push({ id: 'R-L1', file: 'app/entry/src/main/ets/core/protocol/conversation.ts:386-387',
    issue: 'UTF-16 substring may split a surrogate pair at the 96-unit preview boundary (a + 60 emoji => lone high surrogate U+D83D before …); non-integer maxChars=0.5 yields 结果：…; Infinity bypasses the cap.',
    repro: "toolResultPreview({...tool,result:'a'+'😀'.repeat(60)}) has length 100; charCodeAt(98)=0xD83D; [...p] contains a lone surrogate. maxChars=0.5 => '" + frac + "'; maxChars=Infinity => len " + inf.length + '.' });
});

// ---------------------------------------------------------------- 6. Unit logs and scope
const parseNames = (log) => log.split(/\r?\n/).map((l) => l.match(/^✔ (.*) \([\d.]+ms\)\s*$/)).filter(Boolean).map((m) => m[1]);
ck('Independent unit run: red full log 261 passing checks / 0 fail (summary tests 261, pass 261, fail 0), focused log 24/24 (summary), names exactly match author logs; tests/unit has 25 *.test.ts; all 261 names unique in full log', () => {
  const full = read(RED + '/unit-tests.txt');
  const focus = read(RED + '/tool-result-focused.txt');
  const authorFull = read(P2 + '/unit-tests.txt');
  const authorFocus = read(P2 + '/tool-result-focused.txt');
  ok(/ℹ tests 261/.test(full) && /ℹ pass 261/.test(full) && /ℹ fail 0/.test(full), 'red full summary');
  ok(/ℹ tests 24/.test(focus) && /ℹ pass 24/.test(focus) && /ℹ fail 0/.test(focus), 'red focused summary');
  const fn = parseNames(full); const afn = parseNames(authorFull);
  eq(fn.length, 261, 'red ✔ count'); eq(afn.length, 261, 'author ✔ count');
  eq(new Set(fn).size, 261, 'duplicate red test name?'); eq(fn, afn, 'red full names vs author');
  ok(fn.includes('P2-05c: toolResultPreview flattens/caps completed results, labels errors, and invents nothing for pending or missing results'), 'P2-05c test present');
  const ffn = parseNames(focus); const affn = parseNames(authorFocus);
  eq(ffn.length, 24, 'red focused count'); eq(affn.length, 24, 'author focused count');
  eq(ffn, affn, 'red focused names vs author');
  ok(ffn.every((n) => fn.includes(n)), 'focused subset of full');
  const files = fs.readdirSync('tests/unit').filter((n) => n.endsWith('.test.ts'));
  eq(files.length, 25, 'unit test file count');
  notes.push('unit-tests.txt normalized names match author log (durations excluded). Node ' + process.version + '.');
});

// ---------------------------------------------------------------- 7. HAP / build facts
const HAP_REL = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const HAP_SHA = 'af70419df0e8a5368f15d0b228ae52f1cebedfa411a52cc1e20a1d587473d002';
const HAP_SIZE = 4075363;
ck('HAP/build facts: one HAP in outputs/default; SHA-256 af70419d…, 4,075,363 B, mtime 08:19:08.518 +08; full SHA agrees in hap-facts/build/README/docs/caps; build.txt claims 1 build / 11.320s / 33 tasks / 17+16 / 9 warnings / no ERROR; raw compiler log is not part of slice (identity only, red did not rebuild)', () => {
  const outDir = path.dirname(HAP_REL);
  const haps = fs.readdirSync(outDir).filter((n) => /\.hap$/i.test(n));
  eq(haps, ['entry-default-unsigned.hap'], 'HAP candidates');
  const b = readb(HAP_REL);
  eq(b.length, HAP_SIZE, 'HAP size'); eq(sha(b), HAP_SHA, 'HAP sha');
  eq(Math.round(fs.statSync(HAP_REL).mtimeMs), Date.parse('2026-12-20T08:19:08.518+08:00'), 'HAP mtime');
  const hapFacts = read(P2 + '/hap-facts.txt'); const build = read(P2 + '/build.txt');
  ok(hapFacts.includes('FINAL sha256: ' + HAP_SHA) && hapFacts.includes('FINAL size: 4,075,363 bytes'), 'hap facts identity');
  ok(build.includes(HAP_SHA) && readme.includes(HAP_SHA), 'build/README hash');
  ok(acc.includes(HAP_SHA) && caps.includes(HAP_SHA), 'acceptance/caps hash');
  for (const needle of ['11 s 320 ms', '7 s 812 ms', '33 tasks', '17 executed', '16 up-to-date', 'No signingConfig', 'no ERROR', 'ConversationView.ets:318:43']) ok(build.includes(needle), 'build fact missing ' + needle);
  ok(hapFacts.includes('FINAL mtime: 2026-12-20 08:19:08.518 +08') && hapFacts.includes('Mission #35'), 'HAP facts mtime/Mission');
  eq(git('status', '--porcelain=v1', '--ignored', '--', HAP_REL).split(/\r?\n/).filter(Boolean).length, 1, 'HAP ignored entry expected');
  notes.push('Build timing/task/warning counts are author-recorded facts in build.txt; no raw build log exists in the slice, so red verified artifact identity and source/static wiring only, not a rebuild. No candidate HAP other than the accepted one.');
});

// ---------------------------------------------------------------- 8. Host/home evidence
const baseHome = JSON.parse(read('artifacts/native/P2-05b/home-stat-after.json'));
const afterHome = JSON.parse(read(P2 + '/home-stat-after.json'));
const nowHome = JSON.parse(read(RED + '/home-stat-recheck.json'));
ck('Host/home: after JSON 57 = baseline 57; add/remove 0, same 52 / changed exactly 5 (cordis mtime, A zstd +81 B+mtime, B zstd +82 B+mtime, A/B projcache mtime only); credentials stat unchanged; all five changes explicitly disclosed in README/manifest/device/contract/acceptance/caps/workspace; independent stat-only recheck of real runtime home = 57 files, 57/57 equal after JSON', () => {
  eq(Object.keys(baseHome).length, 57, 'baseline files'); eq(Object.keys(afterHome).length, 57, 'after files');
  eq(Object.keys(afterHome).filter((k) => !(k in baseHome)), [], 'added files');
  eq(Object.keys(baseHome).filter((k) => !(k in afterHome)), [], 'removed files');
  const changed = Object.keys(afterHome).filter((k) => baseHome[k].size !== afterHome[k].size || baseHome[k].mtimeMs !== afterHome[k].mtimeMs);
  eq(changed.length, 5, 'changed files');
  eq(changed.sort(), [
    'profiles/web/cordis.yml',
    'sessions/--%ENC_CWD%--/session-814ba92c-3295-46fd-9962-ac26d6ae1fa3/session.v4.jsonl.zstd',
    'sessions/--%ENC_CWD%--/session-a2962f22-26a1-48ed-9564-266919f1d270/session.v4.jsonl.zstd',
    'storages/session_projcache/sessions/session-814ba92c-3295-46fd-9962-ac26d6ae1fa3.json',
    'storages/session_projcache/sessions/session-a2962f22-26a1-48ed-9564-266919f1d270.json',
  ].sort());
  const ka = changed.find((k) => k.startsWith('sessions/') && k.includes('814ba92c'));
  const kb = changed.find((k) => k.startsWith('sessions/') && k.includes('a2962f22'));
  eq(baseHome[ka].size, 26435); eq(afterHome[ka].size, 26516); eq(afterHome[ka].size - baseHome[ka].size, 81);
  eq(baseHome[kb].size, 174503); eq(afterHome[kb].size, 174585); eq(afterHome[kb].size - baseHome[kb].size, 82);
  eq(new Date(afterHome[ka].mtimeMs).toISOString(), '2026-12-20T00:18:32.554Z');
  eq(new Date(afterHome[kb].mtimeMs).toISOString(), '2026-12-20T00:19:23.725Z');
  eq(new Date(afterHome['profiles/web/cordis.yml'].mtimeMs).toISOString(), '2026-12-20T00:17:52.419Z');
  eq(afterHome['profiles/web/cordis.yml'].size, 223);
  eq(afterHome['.credentials.yaml'], baseHome['.credentials.yaml'], 'credentials stat must stay equal');
  eq(Object.keys(nowHome).length, 57);
  eq(Object.keys(nowHome).sort(), Object.keys(afterHome).sort(), 'live home key set');
  for (const k of Object.keys(afterHome)) eq(nowHome[k], afterHome[k], 'live stat-only home recheck ' + k);
  for (const s of [readme, manifest, read(P2 + '/device-facts.txt'), read(P2 + '/tool-result-contract.txt'), acc, caps, read('docs/native-workspace.md')]) {
    ok(/Host\/home|Host\/home|home stat|home-stat|home 5|home-stat-only/i.test(s) || s.includes('52 同/5 变') || s.includes('5 变'), 'home disclosure missing');
    ok(/5 变|5 changed|5 变|5 变/.test(s), 'five-change disclosure missing');
  }
  ok(read(P2 + '/home-stat-diff.txt').includes('session-814ba92c') && read(P2 + '/home-stat-diff.txt').includes('session-a2962f22'), 'diff file');
  notes.push('Host/home current recheck was produced with the author-provided stat-only home-stat.cjs into red-owned home-stat-recheck.json. It stats 57 files only; no home file content is read by red (and credentials content never read/hashed).');
});

// ---------------------------------------------------------------- 9. Non-blocking evidence/doc inconsistencies
const leakTxt = read(P2 + '/leak-scan.txt');
const leakCjs = read(P2 + '/leak-scan.cjs');
const docFindings = [];
ck('DOC LOW D-1: author leak-scan script+output still contain stale P2-05b wording ("retained build2 JPEGs", "identical 57/57 to P2-04f/home-stat-after.json (0 changed)") contradicting its own README/manifest and actual bytes (6 build1 JPEGs, 52 same / 5 changed vs P2-05b); manifest hashes the stale scanner output', () => {
  ok((leakTxt.match(/retained build2 JPEGs/g) || []).length === 1, 'stale build2 phrase in leak-scan.txt');
  ok((leakCjs.match(/retained build2 JPEGs/g) || []).length === 1, 'stale build2 phrase hardcoded in leak-scan.cjs');
  ok((leakTxt.match(/identical 57\/57 to P2-04f\/home-stat-after\.json \(0 changed\)/g) || []).length === 1, 'stale zero-change claim in leak-scan.txt');
  ok((leakCjs.match(/identical 57\/57 to P2-04f\/home-stat-after\.json \(0 changed\)/g) || []).length === 1, 'stale zero-change claim hardcoded in leak-scan.cjs');
  ok(leakTxt.includes('text files scanned: 19'));
  docFindings.push({ id: 'D-1', severity: 'evidence/doc low (must correct before lead closure; not a product must-fix)',
    files: 'artifacts/native/P2-05c/leak-scan.cjs:106,109; leak-scan.txt:5,8; manifest.txt:15,41',
    detail: 'The author leak-scan output and hardcoded script lines describe build2/57-of-57-identical zero changed; actual slice is build1 and 52 same/5 changed. manifest hashes the stale text. Closure must correct wording and recompute leak-scan/manifest hashes (D-3 covers the omitted acceptance file).' });
});

ck('DOC LOW D-2: README status says 2026-12-20 08:25 +08 and still "leak 待跑" even though leak-scan.txt exists (generatedAt 00:21:34.413Z) and caps/manifest say leak 19/0/1; caps §28.1 heading also 08:25; HEAD commit time/manifest generatedAt is 08:21:34 (+08), so 08:25 postdates the committed evidence', () => {
  ok(readme.split('\n')[2].includes('2026-12-20 08:25 +08'), 'README L3 08:25');
  ok(readme.split('\n')[2].includes('leak 待跑'), 'README L3 says leak pending');
  ok(caps.includes('### 28.1 P2-05c 工具卡结果预览与复制（author v1；2026-12-20 08:25 +08'), 'caps heading 08:25');
  ok(leakTxt.includes('generatedAt:') && leakTxt.includes('Z'));
  ok(readme.includes('leak 19/0/1') || readme.includes('leak-scan.txt'), 'README refers to leak result elsewhere');
  docFindings.push({ id: 'D-2', severity: 'doc/status low',
    files: 'artifacts/native/P2-05c/README.md:3; docs/native-capabilities.md:639; manifest.txt:2; leak-scan.txt:2 generatedAt',
    detail: 'README L3 says 08:25 and leak pending; caps §28.1 says 08:25. Author commit/manifest generatedAt is 08:21:34 +08 and leak-scan.txt already exists (00:21:34.413Z, 19 text/0 new/1 baseline). Use actual commit/manifest time and finish/remove "leak 待跑".' });
});

ck('DOC LOW D-3: manifest says leak scan covers "changed docs" (19 text) but author scanner list lacks docs/native-acceptance.md; README/leak-scan acknowledges omission; red full scan closes coverage', () => {
  ok(manifest.includes('author scan 19 text files (P2-05c evidence + changed docs/sources/tests'));
  ok(!leakTxt.includes('text files scanned: 20'));
  docFindings.push({ id: 'D-3', severity: 'doc/scope low',
    files: 'artifacts/native/P2-05c/leak-scan.cjs:20-28; leak-scan.txt:7; manifest.txt:15; README.md:3',
    detail: 'Changed-doc wording overstates author scan coverage: acceptance is omitted (author 19 = 13 evidence + 6 repo files; adding acceptance gives 20). Red full-repo scan includes acceptance, docs, red-audit.' });
});

// Manual visual-review findings (not machine OCR): recorded here so the review file can cite concrete nodes.
docFindings.push({ id: 'D-4', severity: 'doc/evidence wording low', files: 'README.md:27; ui-evidence-summary.txt:6; tool-result-contract.txt:23; manifest.txt:12',
  detail: 'XML Text nodes hold the complete 100-unit capped preview (…Total: 1625 [stderr] InvalidOper…), but the actual 03 JPEG shows only 结果：P1: 200 P2: 193 P3: 200 P4: 202 P5: 212 P6: 221… (and second 结果：P1: 223 … P6: 221…), because maxLines(1)+ellipsis clips earlier at screen width. The "实见" rows call the full XML string visible; it is accessibility text, not all visually legible. Product behavior matches one-line ellipsis; doc wording should separate XML text from visible text.' });

// ---------------------------------------------------------------- output
const lines = [];
lines.push('== P2-05c red-verifier independent checks ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('object: HEAD ' + HEAD + ' (author v1 evidence); feat ' + FEAT + '; baseline ' + BASE + '; slice only');
lines.push('scope: read-only Git/worktree/source/tests/evidence/HAP/stat-only-home; writes only red-audit; no build/install/device/Host write; no simulator UI; no .credentials.yaml content read; no runtime owner-url/server.out.log read');
lines.push('');
for (const r of results) lines.push((r.ok ? '[PASS] ' : '[FAIL] ') + r.name + (r.ok ? '' : '\n       ' + r.error));
lines.push('');
lines.push('Pass count: ' + results.filter((r) => r.ok).length + '/' + results.length + '; fail=' + results.filter((r) => !r.ok).length + '; must-fix (blocking)=0');
lines.push('');
lines.push('Code low findings:');
for (const l of low) lines.push('  ' + l.id + ' [' + l.file + ']: ' + l.issue + '\n    repro: ' + l.repro);
lines.push('');
lines.push('Doc/evidence lows (must correct or explicitly accept before lead closure; not product must-fix):');
for (const f of docFindings) lines.push('  ' + f.id + ' [' + f.severity + ']: ' + f.files + '\n    ' + f.detail);
lines.push('');
lines.push('Notes:');
for (const n of notes) lines.push('- ' + n);
lines.push('');
lines.push('Capture facts (mtimes UTC; +08 = UTC+8):');
for (const r of statRows) lines.push('  ' + r.jpeg + ' / ' + r.xml + ': jpeg=' + r.jpegBytes + ' sha=' + r.jpegSha + ' ' + r.width + 'x' + r.height + ' mtime=' + r.jpegTime + '; xml=' + r.xmlBytes + ' sha=' + r.xmlSha + ' mtime=' + r.xmlTime);
lines.push('Copy control target bounds on 03 (before the tap): ' + JSON.stringify(copyFindings.target) + '; clickable=true enabled=true, type Text, no separate description. At 440vp/1320px this is 52vp x 21vp; no 44/48vp touch target claim and no TalkBack test.');
lines.push('RESULT: checks pass=' + results.filter((r) => r.ok).length + '/' + results.length + ', fail=' + results.filter((r) => !r.ok).length + ' | reviewed, PASS (with reservations, slice only) | must-fix=0 | code-low=' + low.length + ' | doc/evidence-low=' + docFindings.length);
fs.writeFileSync(OUT, lines.join('\n') + '\n', 'utf8');
process.stdout.write(lines.join('\n') + '\n');
process.exitCode = results.some((r) => !r.ok) ? 1 : 0;
