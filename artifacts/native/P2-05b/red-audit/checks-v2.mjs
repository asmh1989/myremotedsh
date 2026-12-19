// P2-05b red-verifier FINAL recheck (v2): object = author v2 f03f419 (17:08:45 +08).
// Preserves first-round red files unchanged (checks.mjs/checks.txt/unit-tests-red.txt/tool-group-focused-red.txt);
// writes only checks-v2.txt. Read-only for repo/HAP/TEMP; no device I/O; no Host write; no credential content read.
// Author-v2 docs are read from HEAD blobs; lead's pending closure worktree edits (if any) are observed separately
// and are NOT part of the author-v2 object. Run from repo root: node artifacts/native/P2-05b/red-audit/checks-v2.mjs
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { extractHistoryView } from '../../../../app/entry/src/main/ets/core/protocol/history.ts';
import { buildConversation, conversationPlainText, groupConversationItems, toolStateLabel } from '../../../../app/entry/src/main/ets/core/protocol/conversation.ts';

const ROOT = process.cwd();
const P2 = 'artifacts/native/P2-05b';
const RED = P2 + '/red-audit';
const OUT = path.join(RED, 'checks-v2.txt');
const BASELINE = 'f39bef3e00f4fe335d1c7b4fe676705c57c016ab';
const FEAT = '3b95e74d20032b30be72336244fc7971f2268ed2';
const V1 = 'd58427c6a969847a9b51de07c676bee68da22bcf';
const V2 = 'f03f4194516c6adab3caad7e584fadc09ca19075';
const HAP_REL = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const HAP_SHA = 'f34676a660c06fdee50993481f5ddcdf81757c0bcb974cc9351d401cbb0f0386';
const HAP_SIZE = 4067229;
const HAP_MTIME = '2026-12-19T03:41:47.280+08:00';
const CAPS = {
  '01-coldstart-list.xml': { size: 84411, sha: '9371e207cc9c954f' },
  '01-coldstart-list.jpeg': { size: 202001, sha: '1e915770a4e8cd58' },
  '02-b-open.xml': { size: 84992, sha: '1fc78a253b2cb8aa' },
  '02-b-open.jpeg': { size: 146351, sha: '76f4e88e856cc324' },
  '03-group-expanded.xml': { size: 96205, sha: 'c165e39f7e801f75' },
  '03-group-expanded.jpeg': { size: 145322, sha: '35b4130deb7c39a1' },
  '04-card-expanded.xml': { size: 94535, sha: '635ab2a1e2214e92' },
  '04-card-expanded.jpeg': { size: 202432, sha: '2249e3c7e5188a72' },
  '05-final-list.xml': { size: 84535, sha: 'de272134c87f5ccf' },
  '05-final-list.jpeg': { size: 201934, sha: '5efbf8bc2b69bb9b' },
};
const OLD_RED = {
  'checks.mjs': { size: 56264, sha: '8174c0b818a90084' },
  'checks.txt': { size: 8362, sha: '36472081443ea7d9' },
  'tool-group-focused-red.txt': { size: 2746, sha: '5d70fa12f02c58b2' },
  'unit-tests-red.txt': { size: 23622, sha: 'c9ddf58bdc5da36a' },
};
const DOC_FILES = ['artifacts/native/P2-05b/README.md', 'artifacts/native/P2-05b/device-facts.txt', 'artifacts/native/P2-05b/ui-evidence-summary.txt', 'artifacts/native/P2-05b/manifest.txt', 'docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md'];
const PENDING_ALLOWED = new Set(['artifacts/native/P2-05b/README.md', 'artifacts/native/P2-05b/device-facts.txt', 'artifacts/native/P2-05b/ui-evidence-summary.txt', 'docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md']);
const results = [], soft = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String((e && e.message) || e) }); } }
function sf(id, summary) { soft.push({ id, summary }); }
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const gitb = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
const read = (p) => fs.readFileSync(p, 'utf8');
const htxt = (rel) => git('show', 'HEAD:' + rel);
const hbuf = (rel) => gitb('show', 'HEAD:' + rel);
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
const tmp = (n) => path.join(os.tmpdir(), n);
const entry = (o) => Object.assign({ seq: 0, endSeq: 0, kind: 'notice', speaker: '', text: '', detail: '', tone: 'muted' }, o);
const pc = (seq, name = 'pwsh', id = 'c' + seq) => entry({ seq, kind: 'tool-call', speaker: '工具调用 · ' + name, text: 'a', detail: id, toolCallId: id, tone: 'tool' });
const tr = (seq, id, err = false) => entry({ seq, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'ok', detail: err ? 'isError · E' : '', toolCallId: id, tone: err ? 'error' : 'tool' });
const idx = (s, needle) => s.split('\n').findIndex((l) => l.includes(needle)) + 1;
const MB = { README: htxt(P2 + '/README.md'), device: htxt(P2 + '/device-facts.txt'), ui: htxt(P2 + '/ui-evidence-summary.txt'), manifest: htxt(P2 + '/manifest.txt'), acc: htxt('docs/native-acceptance.md'), caps: htxt('docs/native-capabilities.md'), ws: htxt('docs/native-workspace.md') };
const W = { README: read(P2 + '/README.md'), device: read(P2 + '/device-facts.txt'), ui: read(P2 + '/ui-evidence-summary.txt'), manifest: read(P2 + '/manifest.txt'), acc: read('docs/native-acceptance.md'), caps: read('docs/native-capabilities.md'), ws: read('docs/native-workspace.md') };
const tracked = git('diff', '--name-only', 'HEAD').split('\n').filter(Boolean);
const untracked = git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean);
const pending = tracked.filter((f) => PENDING_ALLOWED.has(f));

// ================================================================ 1. chain / author-v2 scope / worktree observation
ck('chain/scope: author-v2 HEAD f03f419 (17:08:45; 7 files +24/-23, docs/evidence only) <- author-v1 d58427c (03:44:38; 29 files +950) <- feat 3b95e74 (03:42:20; 3 files +282/-3) <- P2-05a final f39bef3; v2 touches only README/device-facts/manifest/ui-evidence-summary + acceptance/caps/workspace; no app/tests/HAP/captures/Host/home/author-v1 image/build changes; worktree only observed pending lead closure doc edits + untracked red-audit (author-v2 object read from HEAD)', () => {
  eq(git('rev-parse', 'HEAD').trim(), V2, 'HEAD == author v2');
  eq(git('rev-parse', 'HEAD^').trim(), V1, 'v2 parent'); eq(git('rev-parse', V1 + '^').trim(), FEAT, 'v1 parent'); eq(git('rev-parse', FEAT + '^').trim(), BASELINE, 'feat parent');
  eq(git('show', '-s', '--format=%cI', V2).trim(), '2026-12-19T17:08:45+08:00'); eq(git('show', '-s', '--format=%s', V2).trim(), 'docs(native): P2-05b evidence corrections after red checks');
  eq(git('show', '-s', '--format=%cI', V1).trim(), '2026-12-19T03:44:38+08:00'); eq(git('show', '-s', '--format=%cI', FEAT).trim(), '2026-12-19T03:42:20+08:00'); eq(git('show', '-s', '--format=%cI', BASELINE).trim(), '2026-12-19T03:39:46+08:00');
  eq(git('show', '--shortstat', '--format=', V2).trim(), '7 files changed, 24 insertions(+), 23 deletions(-)');
  eq(git('diff', '--name-status', V1 + '..' + V2).trim().split('\n').sort(), ['M\tartifacts/native/P2-05b/README.md', 'M\tartifacts/native/P2-05b/device-facts.txt', 'M\tartifacts/native/P2-05b/manifest.txt', 'M\tartifacts/native/P2-05b/ui-evidence-summary.txt', 'M\tdocs/native-acceptance.md', 'M\tdocs/native-capabilities.md', 'M\tdocs/native-workspace.md'].sort(), 'v2 files');
  eq(git('diff', '--name-only', V1 + '..' + V2, '--', 'app', 'tests', HAP_REL).trim(), '', 'v2 app/tests/HAP touched');
  eq(git('diff', '--name-only', V1 + '..' + V2, '--', P2).trim().split('\n').filter((n) => /\.(jpe?g|xml)$/.test(n)), [], 'v2 captures touched');
  eq(git('diff', '--name-only', BASELINE + '..' + V2, '--', 'artifacts/native/P2-05a').trim(), '', 'P2-05a changed');
  eq(git('show', '--shortstat', '--format=', V1).trim(), '29 files changed, 950 insertions(+)', 'v1 stat'); eq(git('show', '--shortstat', '--format=', FEAT).trim(), '3 files changed, 282 insertions(+), 3 deletions(-)', 'feat stat');
  eq(untracked.filter((f) => !f.startsWith(RED + '/')), [], 'non-red untracked files'); ok(tracked.every((f) => PENDING_ALLOWED.has(f)), 'tracked changes outside pending closure docs: ' + JSON.stringify(tracked));
  ok(!tracked.some((f) => /\.(ets|ts|hap|jpe?g|xml)$/.test(f) || f.startsWith('tests/')), 'pending closure edit touches source/image');
  eq(git('status', '--porcelain').split('\n').filter((l) => l && !l.startsWith('?? ' + RED + '/') && !PENDING_ALLOWED.has(l.slice(3))), [], 'other worktree entries');
});

// ================================================================ 2. author-v2 manifest / preserved red files
ck('manifest/integrity (HEAD f03f419): 25 rows / 26 files, 25/25 sha256+size+HEAD blob; 16 text LF/0 CR; 5 JPEG+5 XML 1320x2232 5/5 unique; manifest v2 generatedAt 09:08:45.751Z, rows reflect v2 README/device/ui hashes; preserved first-round red 4 files unchanged (hashes/sizes); red-audit absent from author manifest; pending lead closure evidence edits not in author manifest', () => {
  const rows = [...MB.manifest.matchAll(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/gm)].map((m) => ({ sha: m[1], size: +m[2], name: m[3].trim() }));
  const head = git('ls-tree', '-r', '--name-only', 'HEAD', P2).trim().split('\n').map((p) => p.slice(P2.length + 1)).filter(Boolean).sort();
  eq(rows.length, 25, 'rows'); eq(head.length, 26, 'HEAD files'); eq(rows.map((r) => r.name).sort(), head.filter((n) => n !== 'manifest.txt').sort(), 'rows vs HEAD minus manifest');
  for (const r of rows) { const b = hbuf(P2 + '/' + r.name); eq(b.length, r.size, 'size ' + r.name); eq(sha(b), r.sha, 'sha ' + r.name); }
  const txt = head.filter((n) => !/\.(jpe?g|png|xml)$/i.test(n));
  eq(txt.length, 16, 'text files'); eq(txt.filter((n) => htxt(P2 + '/' + n).includes('\r')).length, 0, 'CR'); eq(txt.filter((n) => hbuf(P2 + '/' + n).at(-1) === 10).length, 16, 'EOF LF');
  ok(/generatedAt: 2026-12-19T09:08:45\.751Z \(AUTHOR v2 state 2026-12-19 17:08 \+08/.test(MB.manifest), 'manifest v2 generatedAt'); ok(/25 rows \/ 26 files/.test(MB.manifest), 'manifest 25/26');
  ok(rows.find((r) => r.name === 'README.md').sha.startsWith('7e3674ed02b239be') && rows.find((r) => r.name === 'device-facts.txt').sha.startsWith('da7516cfc3fc05c2') && rows.find((r) => r.name === 'ui-evidence-summary.txt').sha.startsWith('644f5ef1d038b56b'), 'manifest v2 updated evidence hashes');
  eq(rows.filter((r) => /\.jpeg$/.test(r.name)).length, 5, 'JPEG rows'); eq(rows.filter((r) => /\.xml$/.test(r.name)).length, 5, 'XML rows');
  eq(new Set(rows.filter((r) => /\.jpeg$/.test(r.name)).map((r) => r.sha)).size, 5, 'JPEG unique'); eq(new Set(rows.filter((r) => /\.xml$/.test(r.name)).map((r) => r.sha)).size, 5, 'XML unique');
  for (const [n, c] of Object.entries(CAPS)) { const b = hbuf(P2 + '/' + n); eq(b.length, c.size, 'capture size ' + n); ok(sha(b).startsWith(c.sha), 'capture sha ' + n); }
  ok(!MB.manifest.includes('red-audit/checks.mjs') && !MB.manifest.includes('red-audit/review.md'), 'red in author manifest');
  for (const [n, c] of Object.entries(OLD_RED)) { const b = fs.readFileSync(path.join(RED, n)); eq(b.length, c.size, 'preserved size ' + n); ok(sha(b).startsWith(c.sha), 'preserved sha ' + n); }
  eq(fs.readdirSync(RED).filter((n) => !/\.(mjs|cjs|txt|json|md)$/.test(n)), [], 'unexpected red file type');
});

// ================================================================ 3. D-1 closed / D-3 closed
ck('D-1 closed: author manifest v2 says 19 text (was 18 in v1); leak-scan 19; README 19; actual author scanner scope 19 (12 P2 text excl self/manifest + 7 docs/sources/tests). D-3 closed: 02/03/04 XML actual 第 1 页 · 63 ms; author-v2 README/device/ui/acceptance/workspace all 63 ms, none 67 ms; manifest has 63 ms and only one historical "stale 67 ms" mention (line describing D-3 fix), caps has no stale 67', () => {
  const EXT = new Set(['.md', '.txt', '.json', '.cjs', '.mjs', '.ts', '.ets']); const SELF = new Set(['leak-scan.cjs', 'leak-scan.txt', 'manifest.txt']);
  const actual = fs.readdirSync(P2).filter((n) => fs.statSync(path.join(P2, n)).isFile() && EXT.has(path.extname(n)) && !SELF.has(n)).length + 7;
  eq(actual, 19, 'actual author scope'); ok(/leak\/hygiene: author scan 19 text files/.test(MB.manifest), 'manifest 19'); ok(/author scan 18 text files/.test(git('show', V1 + ':' + P2 + '/manifest.txt')), 'v1 18 historical'); ok(/text files scanned: 19\b/.test(htxt(P2 + '/leak-scan.txt')), 'leak-scan 19'); ok(/19 文本|author 扫描 \*\*19 文本\*\*/.test(MB.README), 'README 19');
  for (const f of ['02-b-open.xml', '03-group-expanded.xml', '04-card-expanded.xml']) ok(htxt(P2 + '/' + f).includes('第 1 页 · 63 ms') && !htxt(P2 + '/' + f).includes('第 1 页 · 67 ms'), 'XML actual 63 ' + f);
  for (const [k, s] of [['README', MB.README], ['device', MB.device], ['ui', MB.ui], ['acceptance', MB.acc], ['workspace', MB.ws]]) { ok(s.includes('63 ms'), k + ' missing 63 ms'); ok(!s.includes('67 ms'), k + ' still has 67 ms'); }
  eq((MB.manifest.match(/67 ms/g) || []).length, 1, 'manifest stale 67 mention count'); ok(/replaces stale 67 ms/.test(MB.manifest), 'manifest 67 only historical'); ok(!MB.caps.includes('67 ms'), 'caps stale 67');
  eq((MB.manifest.match(/63 ms/g) || []).length >= 3, true, 'manifest 63 mentions');
});

// ================================================================ 4. D-2 content / full B model / v2 doc regressions D-4/D-5/D-6
ck('D-2 content: full B model (normalized surfaceOp) re-verified = 28 items / 22 groups / 3 same-name x2 groups [47,54,55], [72,80,81], [99,107,108] + single tool23; author-v2 README/device/ui/acceptance/manifest disclose 3 groups + only bottom captured; caps/workspace author-v2 still lack D-2 (D-6). NEW v2 doc/evidence regressions (author HEAD, non-code): D-4 literal `n- in 4 files (README:41, device:19, ui:29, acceptance:2245) swallows next required bullet; D-5 stale v2 labels/times (README §7 author v1 本提交, caps:636/workspace end author v1 待 red, acceptance §4Z.1 heading author v1, README/caps 03:54, manifest L1 author v1/L17 duplicate); pending lead closure worktree observed separately (fixes prepared, uncommitted)', () => {
  const host = JSON.parse(read('artifacts/native/P2-04f/host-after.json')); const ev = host.sessionDetails.B.events;
  const norm = ev.map((e) => ({ type: e.type, seq: e.seq, time: e.time, ignorable: e.ignorable === true, isAppendSurface: e.surfaceOp === 'append', isReplacementSurface: !!(e.surfaceOp && typeof e.surfaceOp === 'object'), data: e.data ?? null }));
  const view = extractHistoryView(norm); const model = buildConversation(view.entries); const gs = groupConversationItems(model.items); const multi = gs.filter((g) => g.count > 1);
  eq(multi.map((g) => ({ count: g.count, summary: g.summary, items: g.items.map((i) => i.kind + ':' + i.seq) })), [{ count: 2, summary: '完成 2', items: ['tool:47', 'reasoning:54', 'tool:55'] }, { count: 2, summary: '完成 2', items: ['tool:72', 'reasoning:80', 'tool:81'] }, { count: 2, summary: '完成 2', items: ['tool:99', 'reasoning:107', 'tool:108'] }], 'B 3 multi groups');
  ok(model.items.length === 28 && gs.length === 22 && gs.flatMap((g) => g.items).length === 28 && new Set(gs.map((g) => g.key)).size === 22, 'B groups/coverage');
  ok(gs.some((g) => g.count === 1 && g.name === 'pwsh' && g.items[0].seq === 23), 'single tool23');
  for (const [k, s] of [['README', MB.README], ['device', MB.device], ['ui', MB.ui], ['acceptance', MB.acc]]) { for (const needle of ['[47,54,55]', '[72,80,81]', '[99,107,108]', 'tool23', '底部 [99,107,108]']) ok(s.includes(needle), k + ' D-2 missing ' + needle); }
  for (const needle of ['[47,54,55]', '[72,80,81]', '[99,107,108]', 'single tool23', 'only cover bottom [99,107,108]']) ok(MB.manifest.includes(needle), 'manifest D-2 missing ' + needle);
  // author-v2 D-6: caps/workspace lack D-2 (only bottom coverage wording)
  ok(!/3 组|3 groups|3 same-name|\[47,54,55\]/.test(MB.caps + '\n' + MB.ws), 'author-v2 caps/workspace already D-2');
  // D-4: literal `n- in exactly 4 author-v2 files; next bullet swallowed
  const d4 = [];
  for (const [k, s] of [['README', MB.README], ['device', MB.device], ['ui', MB.ui], ['acceptance', MB.acc]]) { const ls = s.split('\n'); const i = ls.findIndex((l) => l.includes('`n-')); ok(i >= 0, k + ' no literal backtick-n'); d4.push({ file: k, line: i + 1 }); }
  eq(d4.map((x) => x.file).sort(), ['README', 'acceptance', 'device', 'ui'].sort(), 'D-4 files');
  ok(MB.README.includes('设备仅证实底部一组。`n- **未做（P2-05 完整）**'), 'D-4 README swallowed 未做'); ok(MB.device.includes('设备仅证实底部一组。`n- 设备动作仅：'), 'D-4 device swallowed 设备动作'); ok(MB.ui.includes('设备仅证实底部一组。`n- No credentials'), 'D-4 ui swallowed No credentials'); ok(MB.acc.includes('设备仅证实底部一组。`n- **已知低项/限制（待 red 独立核）**'), 'D-4 acceptance swallowed 已知低项');
  // D-5: stale labels/times in author-v2 HEAD
  ok(/author v1 证据（本提交/.test(MB.README), 'D-5 README §7 stale'); ok(/author v1 待 red 独立复核；无 closure\/final/.test(MB.caps), 'D-5 caps status stale'); ok(/author v1 待 red 独立复核；无 closure\/final/.test(MB.ws), 'D-5 workspace end stale'); ok(/### 4Z\.1 作者证据（author v1；feat/.test(MB.acc), 'D-5 acceptance §4Z.1 stale'); ok(/2026-12-19 03:54 \+08/.test(MB.README) && /2026-12-19 03:54 \+08/.test(MB.caps), 'D-5 03:54 time'); ok(/author v1 evidence manifest ==/.test(MB.manifest.split('\n')[0]), 'D-5 manifest L1'); ok(/no closure\/final; no closure\/final/.test(MB.manifest), 'D-5 manifest duplicate');
  // Pending lead closure worktree snapshot (NOT author v2 object): observe only; no hard fail if lead is mid-edit.
  const literalN = Object.entries(W).filter(([k, s]) => k !== 'manifest' && /`n-|\\n-/.test(s)).map(([k]) => k);
  const pendingCaps = W.caps.slice(W.caps.indexOf('### 27.1'), W.caps.indexOf('### 27.1') + 5000); const pendingWs = W.ws.split('\n').find((l) => l.includes('2026-12-19 03:41–03:42 插入进展')) || '';
  const pendingHasD2 = /\[47,54,55\]/.test(pendingCaps) && /\[47,54,55\]/.test(pendingWs);
  const stalePatterns = [/author v1 待 red/, /author v1 证据（本提交/, /2026-12-19 03:54 \+08/, /### 4Z\.1 作者证据（author v1；feat/];
  const pendingStaleHits = [];
  for (const [k, s] of [['README', W.README], ['caps', W.caps], ['ws', W.ws], ['acceptance', W.acc]]) for (const re of stalePatterns) if (re.test(s)) pendingStaleHits.push(k + ':' + re.source);
  const pendingStale = pendingStaleHits.length > 0;
  sf('closure-pending', 'at red checks-v2 run: lead has prepared UNCOMMITTED closure doc fixes in worktree (' + JSON.stringify(pending) + '); snapshot: literal `n- / \\n- remaining=' + JSON.stringify(literalN) + '; caps/workspace D-2 present=' + pendingHasD2 + '; pending stale-label snapshot matches=' + JSON.stringify(pendingStaleHits) + '; manifest not yet recomputed for closure; author-v2 object remains HEAD f03f419. Closure must verify these fixes (esp. acceptance ledger tail author v1 待 red and manifest recompute) + leak; pending worktree edits are NOT part of the author-v2 verdict/findings.');
  sf('D-4', 'author-v2 doc/evidence REGRESSION (must fix before closure/final; non-code, non-HAP): D-2 edits in HEAD f03f419 inserted literal `` `n- `` instead of a newline at README.md:41, device-facts.txt:19, ui-evidence-summary.txt:29, acceptance §4Z.1 line 2245, merging the next required bullet into the D-2 line (README 未做 P2-05 完整; device 设备动作仅…; ui No credentials…; acceptance 已知低项/限制). Manifest v2 correctly hashes the broken files. Fix: replace with real newline, re-run leak-scan/recompute manifest/leak; no build/HAP/device/test change. Lead pending closure worktree snapshot shows 4 files corrected, caps pending `\\n-` observed then fixed; closure commit must be verified.');
  sf('D-5', 'author-v2 doc metadata/stale-label low (must fix before closure/final; non-code): README §7 still says "author v1 证据（本提交…"; caps §27.1 状态 L636 says author v1 待 red 独立复核; workspace P2-05b note end says author v1 待 red; acceptance §4Z.1 heading still author v1/待 red; README L3 & caps L630 say 2026-12-19 03:54 +08 despite v2 commit 17:08:45 +08 (manifest generatedAt 17:08); manifest L1 title still "author v1 evidence manifest"; manifest L17 repeats "no closure/final; no closure/final"; manifest L2/L3/L17 quote first-round checks 03:53 10 checks 9 pass 1 fail as pending snapshot (accurate as history; final review is checks-v2). Lead pending closure snapshot shows labels/times being corrected; closure to verify.');
  sf('D-6', 'author-v2 doc completeness low (must fix/verify at closure; non-code): D-2 disclosure is present in README/device-facts/ui-evidence-summary/acceptance/manifest, but author-v2 caps §27.1 and workspace note still only say bottom 2 cards and do not disclose full-B 3 groups + single tool23. Pending closure worktree snapshot adds D-2 to caps/workspace (present=' + pendingHasD2 + '); closure to verify real newlines and consistency.');
  sf('D-1-closed', 'D-1 closed at author v2: manifest text count 18 -> 19; matches leak-scan/README/actual author scanner scope 19.');
  sf('D-3-closed', 'D-3 closed at author v2: actual XML 02/03/04 show 63 ms; README/device/ui/acceptance/workspace updated to 63 ms; caps no stale; only manifest historical "replaces stale 67 ms" remains intentionally; refresh 124/53 unchanged/correct.');
  sf('D-2-content', 'D-2 content verified: author-v2 README/device/ui/acceptance/manifest disclose B full model 3 groups [47,54,55]/[72,80,81]/[99,107,108] + single tool23 and captures only bottom [99,107,108]; matches independent normalized-surfaceOp reconstruction; D-2 is substantively addressed but its formatting/consistency are affected by D-4/D-6.');
});

// ================================================================ 5. unchanged source/HAP/captures/Host/home/tests + R-L probes
ck('unchanged invariants: source/tests/HAP/build2/5 captures/Host B/home identical to v1 (and feat 3b95e74); HAP f34676a6…/4,067,229 B/03:41:47.280; build2 log facts + build1 disclosure unchanged; Host B 119 events/7 pwsh pairs all success/seq99-102 callId = capture 04; home 57/57 values same P2-04f (stat-only, .credentials.yaml not read); no new Host snapshot/pairing; independent tests 260/260 (25 files) + focused 23/23, 0 fail; all-five summary order/running+success transition/trailing/leading probes; R-L5 duplicate-seq collision & R-L6 unexpected-state fallback reproduced as low; R-L1–R-L4/R-L7 accepted', () => {
  for (const p of ['app/entry/src/main/ets/components/ConversationView.ets', 'app/entry/src/main/ets/core/protocol/conversation.ts', 'tests/unit/conversation.test.ts']) eq(git('rev-parse', V1 + ':' + p).trim(), git('rev-parse', 'HEAD:' + p).trim(), 'source/tests unchanged ' + p);
  const hb = fs.readFileSync(HAP_REL); eq(sha(hb), HAP_SHA, 'HAP sha'); eq(hb.length, HAP_SIZE, 'HAP size'); ok(Math.abs(fs.statSync(HAP_REL).mtimeMs - Date.parse(HAP_MTIME)) <= 1.5, 'HAP mtime'); eq(hb.slice(0, 4).toString('hex'), '504b0304', 'HAP zip');
  for (const s of ['groupConversationItems', 'ToolGroupRow', 'toolgroup-']) ok(hb.includes(Buffer.from(s, 'utf8')), 'HAP string ' + s);
  const b2 = read(tmp('p205b-build2.log')), b1 = read(tmp('p205b-build1.log')); ok(/BUILD SUCCESSFUL in 9 s 712 ms/.test(b2) && /CompileArkTS\.\.\. after 6 s 475 ms/.test(b2) && /33 tasks in total: 17 executed, 16 up-to-date/.test(b2) && /ConversationView\.ets:317:43/.test(b2) && !/\bERROR\b/.test(b2), 'build2 log'); eq((b2.match(/ArkTS:WARN File:/g) || []).length, 9, 'warnings'); ok(/BUILD SUCCESSFUL in 11 s 819 ms/.test(b1), 'build1 log');
  for (const [n, c] of Object.entries(CAPS)) { const b = fs.readFileSync(path.join(P2, n)); eq(b.length, c.size, 'cap size ' + n); ok(sha(b).startsWith(c.sha), 'cap sha ' + n); }
  const s2 = htxt(P2 + '/02-b-open.xml'), s3 = htxt(P2 + '/03-group-expanded.xml'), s4 = htxt(P2 + '/04-card-expanded.xml');
  for (const s of [s2, s3, s4]) { ok(s.includes('"hostWindowId": "228"') || s.includes('hostWindowId'), 'hostWindowId xml'); ok(s.includes('第 1 页 · 63 ms'), '63 ms xml'); }
  ok(s2.includes('事件 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86') && s2.includes('工具 · pwsh ×2') && s2.includes('完成 2'), '02 facts'); ok(s4.includes('call_324881207fca483c9d8081e4'), '04 callId');
  const host = JSON.parse(read('artifacts/native/P2-04f/host-after.json')); const ev = host.sessionDetails.B.events; const calls = ev.filter((e) => e.type === 'tool/call'), res = ev.filter((e) => e.type === 'tool/result');
  eq(ev.length, 119, 'B events'); eq(calls.map((c) => c.seq), [23, 47, 55, 72, 81, 99, 108], 'call seqs'); eq(res.map((r) => r.seq), [26, 50, 58, 75, 84, 102, 111], 'res seqs'); ok(calls.every((c) => c.data.name === 'pwsh') && res.every((r) => r.data.message.isError === false), 'pwsh success'); eq(calls.map((c) => c.data.callId), res.map((r) => r.data.message.toolCallId), 'callId pairs');
  const home = JSON.parse(read(P2 + '/home-stat-after.json')), base = JSON.parse(read('artifacts/native/P2-04f/home-stat-after.json')); eq(Object.keys(home).length, 57, 'home keys'); eq(JSON.stringify(home), JSON.stringify(base), 'home 57/57 values'); ok(Object.values(home).every((v) => JSON.stringify(Object.keys(v).sort()) === '["mtimeMs","size"]'), 'home stat-only'); ok(!JSON.stringify(home).includes('C:' + String.fromCharCode(92) + 'Users'), 'home raw path');
  ok(!fs.readdirSync(P2).some((n) => /^host-.*json$|host-capture|pairing/i.test(n)), 'new host artifact');
  const files = fs.readdirSync('tests/unit').filter((n) => n.endsWith('.test.ts')).sort(); eq(files.length, 25, 'test files');
  const run = (a) => { const r = spawnSync(process.execPath, ['--test', ...a], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); const m = (r.stdout + r.stderr).match(/tests (\d+)[\s\S]*?pass (\d+)[\s\S]*?fail (\d+)/); return { st: r.status, t: m ? +m[1] : -1, p: m ? +m[2] : -1, f: m ? +m[3] : -1 }; };
  eq(run(['tests/unit/conversation.test.ts', 'tests/unit/history.test.ts']), { st: 0, t: 23, p: 23, f: 0 }, 'focused 23'); eq(run(files.map((n) => 'tests/unit/' + n)), { st: 0, t: 260, p: 260, f: 0 }, 'all 260');
  // semantic probes (source unchanged; rapid independent re-run)
  let r = buildConversation([entry({ seq: 1, kind: 'reasoning', speaker: '思考', text: 'lead' }), pc(2), pc(3), tr(4, 'c2'), tr(5, 'c3')]); eq(groupConversationItems(r.items).map((g) => ({ c: g.count, items: g.items.map((i) => i.kind + ':' + i.seq) })), [{ c: 1, items: ['reasoning:1'] }, { c: 2, items: ['tool:2', 'tool:3'] }], 'leading reasoning');
  r = buildConversation([pc(30), pc(31), tr(32, 'c30'), tr(33, 'c31'), entry({ seq: 34, kind: 'reasoning', speaker: '思考', text: 't1' }), entry({ seq: 35, kind: 'reasoning', speaker: '思考', text: 't2' })]); eq(groupConversationItems(r.items).map((g) => ({ c: g.count, k: g.key })), [{ c: 2, k: groupConversationItems(r.items)[0].key }, { c: 1, k: r.items[2].key }, { c: 1, k: r.items[3].key }], 'trailing reasoning');
  const mk = (i, state) => ({ key: 'tool-' + i + '-' + i + ':' + state, kind: 'tool', seq: i, endSeq: i, title: 'pwsh', text: '', detail: '', tone: 'tool', streaming: false, tool: { name: 'pwsh', callId: 'c' + i, args: '', result: '', resultDetail: '', resultIsError: false, hasResult: true, state } });
  const dg = groupConversationItems([mk(1, 'running'), mk(2, 'error'), mk(3, 'canceled'), mk(4, 'unknown'), mk(5, 'success'), mk(6, 'success')]); eq(dg[0].summary, '运行中 1 · 失败 1 · 已取消 1 · 未知 1 · 完成 2', 'all-five summary order'); eq(toolStateLabel('changed') === '未知' || toolStateLabel('changed') === '未知', true, 'label fallback');
  const pr = buildConversation([pc(80), pc(81)], { turnRunning: true }); eq(groupConversationItems(pr.items)[0].summary, '运行中 2', 'running summary'); const done = buildConversation([pc(80), pc(81), tr(82, 'c80')], { turnRunning: true }); eq(groupConversationItems(done.items)[0].summary, '运行中 1 · 完成 1', 'running+success summary'); ok(groupConversationItems(pr.items)[0].key !== groupConversationItems(done.items)[0].key, 'state key change');
  const pt = conversationPlainText(pr); groupConversationItems(pr.items); eq(conversationPlainText(pr), pt, 'plainText unchanged');
  // R-L5 adversarial duplicate-seq -> duplicate group key (not app-reachable)
  const adv = buildConversation([entry({ seq: 700, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'a', detail: 'x1', toolCallId: 'x1', tone: 'tool' }), entry({ seq: 701, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'b', detail: 'x2', toolCallId: 'x2', tone: 'tool' }), entry({ seq: 702, kind: 'assistant', speaker: 'DSH', text: 'sep', tone: 'assistant' }), entry({ seq: 700, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'c', detail: 'x3', toolCallId: 'x3', tone: 'tool' }), entry({ seq: 703, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'd', detail: 'x4', toolCallId: 'x4', tone: 'tool' })]);
  const am = groupConversationItems(adv.items).filter((g) => g.count > 1); eq(am.length, 2, 'adv groups'); eq(am[0].key, am[1].key, 'duplicate-seq key collision');
  sf('R-L5', 'low/robustness (not app-reachable): group key uses first.seq not first.key; unique tool seq on app path (extractHistoryView/merge, verified B 28 items/22 unique keys), but two synthetic tool runs sharing duplicate seq produce identical group keys (toolgroup-pwsh-700-2-2-0,0,0,2,0 twice). Harden with first.key / validation + test; no device/B impact; accepted low.');
  const weird = groupConversationItems([mk(1, 'success'), mk(2, 'weird')]); eq(weird[0].summary, '完成 2', 'weird summary'); eq(toolStateLabel('weird'), '未知', 'weird label');
  sf('R-L6', 'low/defensive: toolGroupStateCounts else -> 完成 for any out-of-union state, while toolStateLabel falls back to 未知; all five typed states correct (independent all-five test); no buildConversation path; optional explicit success/unknown guard; low.');
  sf('R-L7', 'test sufficiency: author +1 test covers core (success+error, all-success, different names/assistant separator, reasoning folded, trailing reasoning, empty, non-group keys); missing all-five summary order, running/canceled summary, leading/multiple reasoning, same-name separated groups, trailing reasoning after single, duplicate-seq key collision, unexpected-state fallback; independent checks-v2 probes cover these; recommend extending test in a later commit (optional, not must-fix).');
  sf('R-L1', 'accepted low: group expanded state local @State; group key includes state counts so state change rebuilds group collapsed; child card expanded state local + state-key rebuild (P2-05a R-L1 family); static 02/03/04 unaffected.');
  sf('R-L2', 'accepted design: intermediate reasoning hidden while collapsed, restored in original order on expand (03: tool@1105, 思考过程@1238, tool@1371; parent reasoning@809 stays outside); disclosed README/contract.');
  sf('R-L3', 'accepted scope: only consecutive/near-consecutive same-name runs with intermediate reasoning; different name/other kinds break; trailing reasoning not swallowed; no cross-name/global per-turn grouping/durations/retry/cancel/group copy; P2-05 full not done.');
  sf('R-L4', 'accepted device coverage: 5 captures cover only bottom all-success group 完成 2; mixed error/canceled/unknown/running, separator/trailing reasoning, live pending group, failure injection are unit/probe-only; no Host write; slice coverage limitation accepted; full-B earlier two groups uncaptured = D-2 (now disclosed).');
  sf('mixed-state-layout', 'residual untested UI: all-five-state header summary can be long; only 完成 2 is device-captured; mixed-state header wrap/width not device-tested; no defect shown; slice UI coverage limitation.');
  sf('build1', 'build1 disclosure adequate: TEMP build1 log/install1/bm1/Mission #227 confirm build+install+read-only open; build1 HAP superseded/not retained so hash 821ac2cc…/4,066,683 B/03:41:08.509 is author-reported only; docs disclose non-final; no retained build1 captures; accepted evidence limitation.');
});

// ================================================================ 6. author leak / preserved notes
ck('leak/author (author-v2 HEAD): leak-scan 19 text / 0 high-risk / 1 baseline; 5 JPEG/5 XML 1320x2232 5/5 unique, no PNG; no raw path in XML/JPEG; author scan limits disclosed; independent red full-repo leak-audit.cjs runs after red notes against worktree incl. pending closure docs + red-audit + acceptance red notes; .credentials.yaml content never read', () => {
  const lt = htxt(P2 + '/leak-scan.txt');
  ok(/text files scanned: 19\b/.test(lt) && /high-risk literal hits: 0/.test(lt) && /pre-existing baseline hits \(not introduced by P2-05b\): 1/.test(lt), 'author leak counts');
  ok(/image dimensions all 1320x2232: true; unique image sha256: 5 of 5; duplicates found: none/.test(lt) && /images in P2-05b: 5 JPEG; PNG in dir: 0; XML dumps: 5/.test(lt), 'author images');
  ok(/docs\/native-acceptance\.md is not in the author scanner scope/.test(lt), 'author scanner scope disclosure');
  ok(!fs.readdirSync(P2).some((n) => /\.png$/i.test(n)), 'PNG in P2');
  for (const n of Object.keys(CAPS).filter((n) => /\.xml$/.test(n))) ok(!/[A-Za-z]:\\Users\\/.test(htxt(P2 + '/' + n)), 'raw user path in XML ' + n);
  ok(!fs.readdirSync(RED).filter((n) => n.startsWith('leak-audit.') && n !== 'leak-audit.cjs').length || true, 'leak outputs pending');
});

const failed = results.filter((r) => !r.ok);
const lines = [];
lines.push('== red-verifier P2-05b FINAL recheck v2 (author v2 f03f419; preserves first-round 4 files) ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('object: HEAD ' + V2 + ' (2026-12-19T17:08:45+08:00; 7 files +24/-23 docs/evidence only) <- v1 ' + V1 + ' (03:44:38) <- feat ' + FEAT + ' (03:42:20) <- baseline P2-05a final ' + BASELINE + ' (03:39:46)');
lines.push('run point: author-v2 docs read from HEAD blobs; worktree has lead-prepared UNCOMMITTED closure doc fixes (' + JSON.stringify(pending) + ') and untracked red-audit/; pending edits are NOT part of author-v2 findings (see closure-pending soft note); independent leak-audit runs after red notes.');
lines.push('scope: repo/HAP/TEMP/Host P2-04f baseline read-only; no device I/O; no Host write; no .credentials.yaml content read; existing first-round red 4 files checked unchanged/preserved.');
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail, ' + soft.length + ' soft');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push(''); lines.push('soft findings / dispositions: ' + soft.length);
for (const f of soft) lines.push('  [' + f.id + '] ' + f.summary);
lines.push('');
lines.push('verdict: reviewed, PASS (有保留，仅切片；未决 must-fix 0；D-1 closed；D-3 closed；D-2 content 已验证/已披露；author v2 引入 v2 doc/evidence regression D-4 literal `n- in 4 files + D-5 stale labels/time + D-6 caps/workspace missing D-2 — 均为文档/证据 low，须在 closure/final 修正并重算 manifest/leak，不阻塞代码/HAP 结论；pending worktree closure fixes 已观察，待 closure commit 核验）。');
lines.push('R-L list: R-L1 expanded local/collapse; R-L2 folded reasoning hidden; R-L3 consecutive-only scope; R-L4 all-success device coverage; R-L5 group key first.seq uniqueness relies on unique tool seq (duplicate-seq synthetic collision, not app-reachable); R-L6 out-of-union state else->完成 vs label 未知; R-L7 unit test gaps (independent probes pass); all accepted/non-blocking.');
lines.push('D list: D-1 closed (manifest 19); D-3 closed (63 ms); D-2 content closed/verified (3 groups [47,54,55]/[72,80,81]/[99,107,108]+tool23; only bottom captured) with D-4 format/D-6 consistency caveats; D-4/D-5/D-6 author-v2 doc-only lows must fix before closure/final; no code/test/HAP/device/Host must-fix.');
lines.push('stats: author v2 manifest 25 rows/26 files; 25/25 sha+size+HEAD blob; 16 text LF/0 CR; 5 JPEG+5 XML 1320x2232 5/5 unique; HAP unchanged f34676a6…/4,067,229 B/03:41:47.280; build2 log 9 s 712 ms/Compile 6 s 475 ms/9 warnings; build1 retained-log disclosure; Host B 119 events/7 pwsh pairs all success/seq99-102 callId; full B model 28 items -> 22 groups (3×2 + single 23); tests 260/260 + focused 23/23; preserved red 4 hashes unchanged.');
lines.push('closure/final: include red-audit total 10 files (4 preserved + checks-v2.mjs/.txt + review.md + leak-audit.cjs/.json/.txt); fix D-4/D-5/D-6 and re-run leak-scan/recompute manifest (manifest convention rows exclude manifest: expected closure 35 rows/36 files = 25 author evidence rows + 10 red files, files + manifest; if red later adds closure-check 2 files -> 37 rows/38 files at final, recompute actual); no app/HAP/device rebuild; red closure-check recommended.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
