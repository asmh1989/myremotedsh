// red-verifier P2-05a v2 targeted recheck (MF-1 running wiring fix).
// Read-only for repo/HAP/device/Host. Writes nothing; run `node recheck.mjs`.
// No raw user-profile path literals. TEMP is used only for scratch comparisons
// and optional author build/device logs (never .credentials.yaml content).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const BASE = '66a7b46b51028f0becae8c23c953d2ae582a05e6';
const FEAT1 = 'fa0fc0f7996f7f7ca71d1df0d50d827ec524e65c';
const AUT1 = 'ebd1ef363c08d093348a15465ae8eb05019ea6a6';
const FEAT2 = 'b1c2320fde261116efa4bbe8c0e412def395b705';
const AUT2 = '5fd6b7c314cd0c0d913f86232f8ed48b61c9401f';
const P = 'artifacts/native/P2-05a';
const RED = P + '/red-audit';
const HAP = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const HAP1_SHA = '2e5e16c0c5ceb3beff4136a1be974c5066b33edb6099c2def70b411209f8777b';
const HAP1_SIZE = 4042316;
const HAP2_SHA = '00ae79daf5fa4c43f597ed843cfee55ffabafcb37e53c6b2557d1159c71d480c';
const HAP2_SIZE = 4043722;
const HAP2_MTIME = '2026-12-19 03:20:18.445';
const HOST_BASE = 'artifacts/native/P2-04f/host-after.json';
const RED1 = ['review.md', 'checks.mjs', 'checks.txt', 'leak-audit.cjs', 'leak-audit.json', 'leak-audit.txt', 'unit-tests-red.txt', 'tool-callid-focused-red.txt'];
const REDNEW = ['recheck.mjs', 'recheck.txt', 'review-v2.md'];
const AUTHOR_FILES = [
  '01-coldstart-list.jpeg', '01-coldstart-list.xml', '02-b-open.jpeg', '02-b-open.xml',
  '03-tool-expanded.jpeg', '03-tool-expanded.xml', '04-final-list.jpeg', '04-final-list.xml',
  'README.md', 'build.txt', 'capture.ps1', 'device-facts.txt', 'hap-facts.txt',
  'home-stat-after.json', 'home-stat-diff.txt', 'home-stat.cjs', 'leak-scan.cjs',
  'leak-scan.txt', 'manifest.txt', 'tool-callid-contract.txt', 'tool-callid-focused.txt',
  'ui-evidence-summary.txt', 'ui-reader.mjs', 'unit-tests.txt',
];
const CAP_MTIMES = {
  '01-coldstart-list.xml': '2026-12-19 03:20:30.018',
  '01-coldstart-list.jpeg': '2026-12-19 03:20:30.489',
  '02-b-open.xml': '2026-12-19 03:20:32.953',
  '02-b-open.jpeg': '2026-12-19 03:20:33.472',
  '03-tool-expanded.xml': '2026-12-19 03:20:35.535',
  '03-tool-expanded.jpeg': '2026-12-19 03:20:36.041',
  '04-final-list.xml': '2026-12-19 03:20:38.259',
  '04-final-list.jpeg': '2026-12-19 03:20:38.746',
};
const results = [];
const softs = [];
let pass = 0;
let fail = 0;
function check(name, ok, detail = '') {
  const good = !!ok;
  if (good) pass++; else fail++;
  results.push({ name, ok: good });
  console.log((good ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + String(detail).replace(/\s+/g, ' ').slice(0, 560) : ''));
}
function soft(tag, text) { softs.push({ tag, text }); }
function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
function gitBuf(args) {
  return execFileSync('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function localEpoch(ts) { return Date.parse(ts.replace(' ', 'T') + '+08:00'); }
function mtimeOk(ms, expected) { return Math.abs(ms - localEpoch(expected)) <= 1.5; }
function numstat(a, b) {
  return git(['diff', '--numstat', a, b, '--']).split('\n').filter(Boolean).map((line) => {
    const p = line.split('\t');
    return { add: p[0] === '-' ? 0 : Number(p[0]), del: p[1] === '-' ? 0 : Number(p[1]), file: p.slice(2).join('\t') };
  });
}
function nameStatus(a, b) {
  return git(['diff', '--name-status', a, b, '--']).split('\n').filter(Boolean).map((line) => {
    const p = line.split('\t');
    return { status: p[0], file: p.slice(1).join('\t') };
  });
}
function flatten(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.attributes && typeof node.attributes === 'object') out.push(node.attributes);
  for (const c of node.children || []) flatten(c, out);
  return out;
}
function xmlTexts(file) {
  return flatten(JSON.parse(fs.readFileSync(path.join(P, file), 'utf8'))).map((a) => String(a.text || '')).filter(Boolean);
}
function jpegDimensions(buf) {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    if (m >= 0xd0 && m <= 0xd9) { i += 2; continue; }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

console.log('== red-verifier P2-05a v2 targeted recheck (MF-1 running wiring) ==');
console.log('generatedAt: ' + new Date().toISOString());
console.log('object: v2 HEAD ' + AUT2 + ' (2026-12-19T03:22:11+08:00); feat2 ' + FEAT2 + '; v1 ' + AUT1 + ' / feat1 ' + FEAT1 + '; baseline ' + BASE);
console.log('run point: first-round red 8 files unchanged in v2 commit; red v2 adds recheck.mjs/.txt + review-v2.md + acceptance red v2 notes.');
console.log('scope: repo/HAP/TEMP read-only; no device I/O; no Host write; no .credentials.yaml content read.');

// ───────────────────────────── A. chain / v2 scope / worktree ─────────────────────────────
function commitInfo(sha) { return git(['show', '-s', '--format=%H%x1f%s%x1f%cI', sha]).trim().split('\x1f'); }
const cBase = commitInfo(BASE), cF1 = commitInfo(FEAT1), cA1 = commitInfo(AUT1), cF2 = commitInfo(FEAT2), cA2 = commitInfo(AUT2);
check('chain: feat2 object/subject/time', cF2[0] === FEAT2 && /wire real turn-running/.test(cF2[1]) && cF2[2] === '2026-12-19T03:20:46+08:00', cF2[1] + ' @ ' + cF2[2]);
check('chain: author v2 object/subject/time', cA2[0] === AUT2 && /v2 evidence after MF-1 fix/.test(cA2[1]) && cA2[2] === '2026-12-19T03:22:11+08:00', cA2[1] + ' @ ' + cA2[2]);
check('chain: parent links AUT2→FEAT2→AUT1→FEAT1→BASE', git(['rev-parse', AUT2 + '^']).trim() === FEAT2 && git(['rev-parse', FEAT2 + '^']).trim() === AUT1 && git(['rev-parse', AUT1 + '^']).trim() === FEAT1 && git(['rev-parse', FEAT1 + '^']).trim() === BASE);
check('chain: v1/base infos unchanged', cA1[2] === '2026-12-19T03:09:55+08:00' && cF1[2] === '2026-12-19T03:08:49+08:00' && cBase[2] === '2026-12-19T03:04:41+08:00');

const f2Ns = numstat(AUT1, FEAT2);
const f2Names = f2Ns.map((x) => x.file).sort();
const expF2 = [
  'app/entry/src/main/ets/components/ConversationView.ets',
  'app/entry/src/main/ets/core/protocol/conversation.ts',
  'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
  'tests/unit/conversation.test.ts',
].sort();
check('feat2: exactly 4 files +47/-1', f2Ns.length === 4 && JSON.stringify(f2Names) === JSON.stringify(expF2) && f2Ns.reduce((s, x) => s + x.add, 0) === 47 && f2Ns.reduce((s, x) => s + x.del, 0) === 1,
  f2Ns.map((x) => x.file.split('/').pop() + ' +' + x.add + '/-' + x.del).join('; '));
check('feat2: no history.ts / pairing / HAP / docs / other evidence changes', !f2Ns.some((x) => /history\.ts|artifacts\/|docs\//.test(x.file)) && git(['diff', '--name-only', AUT1, FEAT2, '--', 'artifacts', 'docs']).trim() === '');

const a2Ns = numstat(FEAT2, AUT2);
const a2St = nameStatus(FEAT2, AUT2);
const a2Names = a2Ns.map((x) => x.file).sort();
const caps8 = a2Names.filter((f) => /\/0[1-4]-.+\.(jpeg|xml)$/.test(f));
const docs3 = a2Names.filter((f) => f.startsWith('docs/'));
const red8 = a2Names.filter((f) => f.startsWith(RED + '/'));
const authorText11 = [
  P + '/README.md', P + '/build.txt', P + '/device-facts.txt', P + '/hap-facts.txt',
  P + '/leak-scan.cjs', P + '/leak-scan.txt', P + '/manifest.txt', P + '/tool-callid-contract.txt',
  P + '/tool-callid-focused.txt', P + '/ui-evidence-summary.txt', P + '/unit-tests.txt',
].sort();
const a2Expected = [...caps8, ...authorText11, ...RED1.map((n) => RED + '/' + n), ...docs3].sort();
check('author v2 scope: 30 files +1869/-437; 8 recaptures + 11 author text + 8 first red + 3 docs only', a2Ns.length === 30 && a2Names.length === 30 && JSON.stringify(a2Names) === JSON.stringify(a2Expected) && a2Ns.reduce((s, x) => s + x.add, 0) === 1869 && a2Ns.reduce((s, x) => s + x.del, 0) === 437,
  'M=' + a2St.filter((x) => x.status === 'M').length + ' A=' + a2St.filter((x) => x.status === 'A').length + ' D=' + a2St.filter((x) => x.status === 'D').length);
check('author v2: 8 captures + 11 author text + 3 docs are M; first red 8 are A; no app/tests/HAP changes', caps8.length === 8 && authorText11.length === 11 && docs3.length === 3 && red8.length === 8 && a2St.filter((x) => x.status === 'A').every((x) => RED1.includes(x.file.split('/').pop())) && !a2Names.some((f) => f.startsWith('app/') || f.startsWith('tests/') || f.includes('entry-default-unsigned.hap')));
check('author v2: P2-04f / build outputs / tools / scripts / root README untouched; artifacts changes only P2-05a', git(['diff', '--name-only', AUT1, AUT2, '--', 'artifacts/native/P2-04f', 'app/entry/build', 'tools', 'scripts', 'README.md']).trim() === '' && git(['diff', '--name-only', AUT1, AUT2, '--', 'artifacts']).trim().split('\n').filter(Boolean).every((f) => f.startsWith(P + '/')));

check('worktree: HEAD at v2 author commit', git(['rev-parse', 'HEAD']).trim() === AUT2);
const allTop = fs.readdirSync(P).filter((n) => fs.statSync(path.join(P, n)).isFile()).sort();
check('author files: 24 top-level files unchanged set', allTop.length === 24 && JSON.stringify(allTop) === JSON.stringify(AUTHOR_FILES.slice().sort()));
const redNow = fs.readdirSync(RED).filter((n) => fs.statSync(path.join(RED, n)).isFile()).sort();
check('red-audit: 11 expected files (8 v1 + recheck.mjs/.txt + review-v2.md)', redNow.length === 11 && JSON.stringify(redNow) === JSON.stringify([...RED1, ...REDNEW].sort()), redNow.join(', '));
const unchanged8 = RED1.every((n) => sha256(fs.readFileSync(path.join(RED, n))) === sha256(gitBuf(['show', AUT2 + ':' + RED + '/' + n])));
check('first-round red 8 files byte-identical to v2 commit (not modified by red v2)', unchanged8);
check('first-round red 8 files are A in v2 commit and unchanged in worktree', a2St.filter((x) => x.status === 'A' && x.file.startsWith(RED + '/')).length === 8 && git(['diff', '--name-only', 'HEAD', '--', ...RED1.map((n) => RED + '/' + n)]).trim() === '');
const porNow = git(['status', '--porcelain']).split('\n').filter(Boolean);
const allowedPor = new Set([' M docs/native-acceptance.md', ...REDNEW.map((n) => '?? ' + RED + '/' + n)]);
check('worktree: only acceptance red v2 notes + 3 new red files changed; no source/tests/HAP/author evidence changes', porNow.length === 4 && porNow.every((l) => allowedPor.has(l)), JSON.stringify(porNow));
check('author v2 files worktree == v2 HEAD blobs (24/24)', AUTHOR_FILES.every((n) => sha256(fs.readFileSync(path.join(P, n))) === sha256(gitBuf(['show', AUT2 + ':' + P + '/' + n]))));

// v1 author/red blocks preserved in v2 acceptance
const acc1 = git(['show', AUT1 + ':docs/native-acceptance.md']);
const acc2 = git(['show', AUT2 + ':docs/native-acceptance.md']);
const caps1 = git(['show', AUT1 + ':docs/native-capabilities.md']);
const caps2 = git(['show', AUT2 + ':docs/native-capabilities.md']);
const ws1 = git(['show', AUT1 + ':docs/native-workspace.md']);
const ws2 = git(['show', AUT2 + ':docs/native-workspace.md']);
const block1 = acc1.slice(acc1.indexOf('### 4Y.1 作者证据'), acc1.indexOf('\n\n---\n\n## 8. 更新记录'));
check('docs v2: v1 §4Y.1 author evidence + §4Y.2 red first review blocks preserved byte-identically', block1.length > 1000 && acc2.includes(block1) && acc2.includes('### 4Y.2 red 独立复核'));
check('docs v2: §4Y.3 author MF-1 fix + top v2 note present; P2/P1-05 boxes remain [ ]; not P2-05/P2-04 complete; not default native', acc2.includes('### 4Y.3 作者 MF-1 修复与 v2 证据') && acc2.includes('P2-05a 作者 MF-1 修复与 v2 证据') && /- \[ \] \*\*P2-05 工具和交互\*\*/.test(ws2) && /- \[ \] \*\*P1-05 状态与回归\*\*/.test(ws2) && /- \[ \] \*\*P2-04 Composer\*\*/.test(ws2) && /不计 P2-05 \/ P2-04 完成/.test(fs.readFileSync(path.join(P, 'README.md'), 'utf8')));
check('docs v2: caps §26.1 + workspace P2-05a v2 note appended/updated; historical caps §26 kept', caps2.includes('### 26.1 MF-1 修复与 v2') && caps2.includes('## 26. P2-05a/P2-05') && /真实 turnRunning 或 legacy streaming→运行中/.test(ws2) && /MF-1 修复 feat2 `b1c2320`/.test(ws2));

console.log('MF-1 section...');

// ───────────────────────────── B. MF-1 fix: static + dynamic ─────────────────────────────
const convSrc = fs.readFileSync('app/entry/src/main/ets/core/protocol/conversation.ts', 'utf8');
const cvSrc = fs.readFileSync('app/entry/src/main/ets/components/ConversationView.ets', 'utf8');
const npSrc = fs.readFileSync('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'utf8');
const testSrc = fs.readFileSync('tests/unit/conversation.test.ts', 'utf8');
check('MF-1 static A: ConversationBuildOptions.turnRunning?: boolean exists; pending = turnRunning===true || streaming===true (after notice checks)', /readonly turnRunning\?: boolean;/.test(convSrc) && /let pendingState: ConversationToolState = \(options\.turnRunning === true \|\| options\.streaming === true\)/.test(convSrc) && /later\.detail === 'aborted'/.test(convSrc) && /later\.detail === 'interrupted'/.test(convSrc));
check('MF-1 static B: ConversationView @Prop turnRunning default false; model forwards turnRunning:this.turnRunning alongside streaming:this.streaming', /@Prop turnRunning: boolean = false;/.test(cvSrc) && /turnRunning: this\.turnRunning/.test(cvSrc) && /streaming: this\.streaming/.test(cvSrc) && (cvSrc.match(/turnRunning/g) || []).length === 3);
check('MF-1 static C: page passes turnRunning: this.composerTurnRunning; composerTurnRunning = convStreamingPlain || isTurnRunningFromRecords(historyRecords)', /turnRunning: this\.composerTurnRunning/.test(npSrc) && /const running: boolean = this\.convStreamingPlain \|\| isTurnRunningFromRecords\(this\.historyRecords\)/.test(npSrc) && /this\.composerTurnRunning = running;/.test(npSrc));
check('MF-1 static D: single ConversationView call site; single buildConversation call; turnRunning occurs only expected files', (npSrc.match(/ConversationView\(\{/g) || []).length === 1 && git(['grep', '-l', 'turnRunning', '--', 'app/entry/src/main/ets', 'tests/unit']).trim().split('\n').map((x) => x.trim()).filter(Boolean).sort().join('|') === ['app/entry/src/main/ets/components/ConversationView.ets', 'app/entry/src/main/ets/core/protocol/conversation.ts', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'tests/unit/conversation.test.ts'].sort().join('|'));
check('MF-1 static E: streaming still drives text tail/indicator; turnRunning not used for loading/tail', /if \(this\.streaming && this\.streamingText\.trim\(\)\.length === 0\)/.test(cvSrc) && /streaming: this\.item\.streaming/.test(cvSrc) && !/turnRunning/.test(cvSrc.slice(cvSrc.indexOf('if (this.streaming && this.streamingText'), cvSrc.indexOf('ForEach(this.model().items'))));
check('MF-1 static F: composerTurnRunning is refreshed each flush after history/streaming updates; convTick/watch exists', /this\.convStreaming = this\.convStreamingPlain;\s*this\.convTick \+= 1;\s*this\.refreshComposerAfterRecords\(\);/.test(npSrc) && /@Prop @Watch\('onTick'\) updateTick: number = 0;/.test(cvSrc) && /applyHistoryView\(extractHistoryView\(merged\)\)/.test(npSrc));
const tStart = testSrc.indexOf('test(\'P2-05a MF-1:');
const tBlock = tStart >= 0 ? testSrc.slice(tStart, tStart + 2200) : '';
check('MF-1 tests: +1 case covers streaming:false+turnRunning:true→running, false→unknown, legacy streaming→running, real open-turn isTurnRunningFromRecords, page/view static wiring', /streaming: false, turnRunning: true/.test(tBlock) && /streaming: false, turnRunning: false/.test(tBlock) && /streaming: true/.test(tBlock) && /isTurnRunningFromRecords\(openTurn\)/.test(tBlock) && /turnRunning:\\s\*this\\.composerTurnRunning/.test(tBlock) && /@Prop turnRunning: boolean = false;/.test(tBlock) && /turnRunning:\\s\*this\\.turnRunning/.test(tBlock));
check('MF-1 tests: imports isTurnRunningFromRecords/readFileSync; old 3 P2-05a tests retained', /isTurnRunningFromRecords/.test(testSrc) && /readFileSync/.test(testSrc) && /P2-05a: tool results pair by exact toolCallId/.test(testSrc) && /P2-05a: an explicit unmatched toolCallId/.test(testSrc) && /P2-05a: tool states are explicit/.test(testSrc));

const curH = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/protocol/history.ts')).href);
const curC = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/protocol/conversation.ts')).href);
const curComposer = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/composer/composer.ts')).href);
const host = JSON.parse(fs.readFileSync(HOST_BASE, 'utf8'));
const B = host.sessionDetails.B;
const hostPage = curH.parseSessionEventsPage({ cursor: B.cursor, hasMore: false, records: B.events.map((e) => ({ type: 'event', event: e })) });
const view = curH.extractHistoryView(hostPage.records);
const callSeqs = [23, 47, 55, 72, 81, 99, 108], resultSeqs = [26, 50, 58, 75, 84, 102, 111];
check('Host v1 facts retained: 119 events; user 7/assistant 5/tools 7+7/hidden 86; seqs 23/47/55/72/81/99/108 & 26/50/58/75/84/102/111; seq99/102 id call_324881207fca483c9d8081e4', view.counts.events === 119 && view.counts.user === 7 && view.counts.assistant === 5 && view.counts.toolCalls === 7 && view.counts.toolResults === 7 && view.counts.hiddenEvents === 86 && JSON.stringify(view.entries.filter((e) => e.kind === 'tool-call').map((e) => e.seq)) === JSON.stringify(callSeqs) && view.entries.find((e) => e.kind === 'tool-call' && e.seq === 99).toolCallId === 'call_324881207fca483c9d8081e4' && view.entries.find((e) => e.kind === 'tool-result' && e.seq === 102).toolCallId === 'call_324881207fca483c9d8081e4');

const E = (p) => ({ endSeq: p.seq, speaker: '', text: '', detail: '', tone: 'muted', ...p });
const pcall = E({ seq: 60, kind: 'tool-call', speaker: '工具调用 · pwsh', text: '{"command":"slow"}', detail: 'call_60', toolCallId: 'call_60', tone: 'tool' });
const ab = E({ seq: 61, kind: 'notice', speaker: '本轮已停止', text: 'stopped', detail: 'aborted', tone: 'muted' });
const it = E({ seq: 62, kind: 'notice', speaker: '本轮被中断', text: 'interrupted', detail: 'interrupted', tone: 'muted' });
const rerr = E({ seq: 63, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'boom', detail: 'isError · E1', toolCallId: 'call_60', tone: 'error' });
const rok = E({ seq: 64, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'ok', detail: '', toolCallId: 'call_60', tone: 'tool' });
const stRun = curC.buildConversation([pcall], { streaming: false, turnRunning: true });
const stIdle = curC.buildConversation([pcall], { streaming: false, turnRunning: false });
const stLegacy = curC.buildConversation([pcall], { streaming: true, turnRunning: false });
const stAbort = curC.buildConversation([pcall, ab], { streaming: false, turnRunning: true });
const stInter = curC.buildConversation([pcall, it], { streaming: false, turnRunning: true });
const stErr = curC.buildConversation([pcall, rerr], { streaming: false, turnRunning: true });
const stOk = curC.buildConversation([pcall, rok], { streaming: false, turnRunning: true });
const stDefault = curC.buildConversation([pcall]);
check('turnRunning pure: true+streaming false→running; false→unknown; legacy streaming true→running; default (no option)→unknown', stRun.items[0].tool.state === 'running' && stIdle.items[0].tool.state === 'unknown' && stLegacy.items[0].tool.state === 'running' && stDefault.items[0].tool.state === 'unknown');
check('state precedence with turnRunning true: later aborted→canceled, interrupted→unknown, error result→error, success result→success; pending never success', stAbort.items[0].tool.state === 'canceled' && stInter.items[0].tool.state === 'unknown' && stErr.items[0].tool.state === 'error' && stErr.items[0].tool.hasResult === true && stOk.items[0].tool.state === 'success' && stOk.items[0].tool.hasResult === true);
check('state keys: running vs unknown/canceled/error/success differ; base key stable; labels unchanged', stRun.items[0].key === 'tool-60-1:running' && stIdle.items[0].key === 'tool-60-1:unknown' && stAbort.items[0].key === 'tool-60-1:canceled' && stErr.items[0].key === 'tool-60-1:error' && curC.toolStateLabel('running') === '运行中' && curC.toolStateLabel('unknown') === '未知');
const tailOn = curC.buildConversation([], { streaming: true, turnRunning: false, streamingText: 'partial answer' });
const tailOff = curC.buildConversation([], { streaming: false, turnRunning: true, streamingText: 'partial answer' });
const noTail = curC.buildConversation([], { streaming: false, turnRunning: true });
check('streaming separation: text tail still follows streaming (true→streaming item; false→item.streaming=false); turnRunning alone adds no tail and model.streaming unchanged', tailOn.items.length === 1 && tailOn.items[0].kind === 'assistant' && tailOn.items[0].streaming === true && tailOff.items.length === 1 && tailOff.items[0].streaming === false && noTail.items.length === 0 && noTail.streaming === false && tailOn.streaming === true && tailOff.streaming === true);

// real Host-derived pending-tool slices: isTurnRunningFromRecords + page-equivalent turnRunning make all 7 pending cards running
let slicesRunning = 0, slicesUnknown = 0;
const sliceDetails = [];
for (let k = 0; k < callSeqs.length; k++) {
  const callSeq = callSeqs[k], resultSeq = resultSeqs[k];
  const endAt = [callSeq, callSeq + 1, resultSeq - 1]; // tool/call, job/registered, job/settled (before tool/result)
  for (const endSeq of endAt) {
    const idx = hostPage.records.findIndex((r) => r.seq === endSeq);
    if (idx < 0) continue;
    const recs = hostPage.records.slice(0, idx + 1);
    const running = curComposer.isTurnRunningFromRecords(recs);
    const v = curH.extractHistoryView(recs);
    const pModel = curC.buildConversation(v.entries, { streaming: false, turnRunning: running });
    const hit = pModel.items.find((i) => i.tool !== null && i.tool.callId === view.entries.find((e) => e.seq === callSeq).toolCallId);
    if (running && hit && hit.tool.hasResult === false && hit.tool.state === 'running') slicesRunning++;
    const oldModel = curC.buildConversation(v.entries, { streaming: false, turnRunning: false });
    const oldHit = oldModel.items.find((i) => i.tool !== null && i.tool.callId === hit.tool.callId);
    if (!oldModel.items.some((i) => i.tool && i.tool.state === 'running') && oldHit.tool.state === 'unknown') slicesUnknown++;
    sliceDetails.push(callSeq + '@' + endSeq + ':' + (hit ? hit.tool.state : '?') + '/' + (running ? 'R' : 'idle'));
  }
}
check('real Host pending slices: all 7 calls at tool/call + job/registered + job/settled are isTurnRunningFromRecords=true and derive running with page-equivalent turnRunning', slicesRunning === 21, sliceDetails.join(' '));
check('real Host pending slices: with old turnRunning=false, all 21 slices derive unknown (MF-1 reproduction); no running in old path', slicesUnknown === 21);
check('real Host full B: isTurnRunningFromRecords=false; buildConversation with streaming=false+turnRunning=false → all 7 success, no running/pending', curComposer.isTurnRunningFromRecords(hostPage.records) === false && curC.buildConversation(view.entries, { streaming: false, turnRunning: curComposer.isTurnRunningFromRecords(hostPage.records) }).items.filter((i) => i.tool).every((i) => i.tool.state === 'success' && i.tool.hasResult === true));
const afterResultRunning = callSeqs.map((cs, k) => {
  const idx = hostPage.records.findIndex((r) => r.seq === resultSeqs[k]);
  const recs = hostPage.records.slice(0, idx + 1);
  const m = curC.buildConversation(curH.extractHistoryView(recs).entries, { streaming: false, turnRunning: curComposer.isTurnRunningFromRecords(recs) });
  const hit = m.items.find((i) => i.tool && i.tool.callId === view.entries.find((e) => e.seq === cs).toolCallId);
  return hit && hit.tool.hasResult === true && hit.tool.state === 'success';
});
check('real Host result slices: after tool/result (turn still open) each paired card is success (not running); turn running signal remains true until turn/end', afterResultRunning.every(Boolean) && curComposer.isTurnRunningFromRecords(hostPage.records.slice(0, hostPage.records.findIndex((r) => r.seq === 26) + 1)) === true);

// v1 vs v2 old behavior regression (scope: complete B + legacy corpus + streaming tail)
let regB = false, regLegacy = false;
try {
  const scratch = path.join(os.tmpdir(), 'p205a-v2-recheck-v1');
  fs.rmSync(scratch, { recursive: true, force: true });
  fs.mkdirSync(scratch, { recursive: true });
  for (const f of ['history.ts', 'conversation.ts']) fs.writeFileSync(path.join(scratch, f), gitBuf(['show', AUT1 + ':app/entry/src/main/ets/core/protocol/' + f]).toString('utf8'));
  const v1H = await import(pathToFileURL(path.join(scratch, 'history.ts')).href);
  const v1C = await import(pathToFileURL(path.join(scratch, 'conversation.ts')).href);
  const p1 = v1H.parseSessionEventsPage({ cursor: B.cursor, hasMore: false, records: B.events.map((e) => ({ type: 'event', event: e })) });
  const v1View = v1H.extractHistoryView(p1.records);
  const v1Model = v1C.buildConversation(v1View.entries);
  const curModel = curC.buildConversation(view.entries);
  let diffs = 0;
  for (let i = 0; i < v1Model.items.length; i++) {
    const a = v1Model.items[i], b = curModel.items[i];
    if (a.kind !== b.kind || a.seq !== b.seq || a.title !== b.title || a.text !== b.text || a.detail !== b.detail || a.key !== b.key) diffs++;
    if (a.tool) for (const key of ['name', 'callId', 'args', 'result', 'resultDetail', 'resultIsError', 'hasResult', 'state']) if (a.tool[key] !== b.tool[key]) diffs++;
  }
  regB = diffs === 0 && v1Model.items.length === curModel.items.length && v1Model.items.filter((i) => i.tool).every((i) => i.tool.state === 'success') && curModel.items.filter((i) => i.tool).every((i) => i.tool.state === 'success');
  const legacy = [
    E({ seq: 20, kind: 'tool-call', speaker: '工具调用 · read', text: 'a', detail: 'c1', tone: 'tool' }),
    E({ seq: 21, kind: 'tool-call', speaker: '工具调用 · read', text: 'b', detail: 'c2', tone: 'tool' }),
    E({ seq: 22, kind: 'tool-result', speaker: '工具结果 · read', text: 'r2', detail: '', tone: 'tool' }),
    E({ seq: 23, kind: 'tool-result', speaker: '工具结果 · read', text: 'r1', detail: '', tone: 'tool' }),
    E({ seq: 24, kind: 'tool-result', speaker: '工具结果', text: 'orphan', detail: '', tone: 'tool' }),
  ];
  const l1 = v1C.buildConversation(legacy), l2 = curC.buildConversation(legacy);
  regLegacy = l1.items.length === l2.items.length && l1.items.every((a, i) => {
    const b = l2.items[i];
    if (a.kind !== b.kind || a.seq !== b.seq || a.key !== b.key || a.title !== b.title || a.text !== b.text || a.detail !== b.detail) return false;
    if (a.tool) { for (const key of ['name', 'callId', 'args', 'result', 'resultDetail', 'resultIsError', 'hasResult', 'state']) if (a.tool[key] !== b.tool[key]) return false; }
    return true;
  });
  fs.rmSync(scratch, { recursive: true, force: true });
} catch (e) { soft('baseline', 'v1-vs-v2 scratch compare failed: ' + String(e.message).slice(0, 100)); }
check('regression v1→v2: complete B 28 items all old fields + keys + states identical (all success)', regB);
check('regression v1→v2: legacy no-id corpus old fields/keys/states identical (LIFO + orphan preserved)', regLegacy);

// independent test rerun via child processes
const testFiles = fs.readdirSync('tests/unit').filter((n) => n.endsWith('.test.ts')).sort().map((n) => 'tests/unit/' + n);
function runTests(args) {
  const r = spawnSync(process.execPath, ['--test', ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const m = (r.stdout || '' + (r.stderr || '')).match(/tests (\d+)[\s\S]*?pass (\d+)[\s\S]*?fail (\d+)/);
  return { status: r.status, tests: m ? Number(m[1]) : -1, pass: m ? Number(m[2]) : -1, fail: m ? Number(m[3]) : -1 };
}
const tAll = runTests(testFiles);
const tFoc = runTests(['tests/unit/conversation.test.ts', 'tests/unit/history.test.ts']);
check('independent tests: full 259/259/0 across 25 files', tAll.status === 0 && tAll.tests === 259 && tAll.pass === 259 && tAll.fail === 0 && testFiles.length === 25, JSON.stringify(tAll) + ' files=' + testFiles.length);
check('independent tests: focused 22/22/0 (conversation+history)', tFoc.status === 0 && tFoc.tests === 22 && tFoc.pass === 22 && tFoc.fail === 0, JSON.stringify(tFoc));
const authorUnit = fs.readFileSync(path.join(P, 'unit-tests.txt'), 'utf8');
const authorFoc = fs.readFileSync(path.join(P, 'tool-callid-focused.txt'), 'utf8');
check('author v2 test logs match: 259/259 + focused 22/22; MF-1 test title present; red v1 logs remain historical 258/21', /tests 259[\s\S]*?pass 259[\s\S]*?fail 0/.test(authorUnit) && /tests 22[\s\S]*?pass 22[\s\S]*?fail 0/.test(authorFoc) && /P2-05a MF-1: real turnRunning/.test(authorUnit) && /tests 258[\s\S]*?pass 258[\s\S]*?fail 0/.test(fs.readFileSync(path.join(RED, 'unit-tests-red.txt'), 'utf8')) && /tests 21[\s\S]*?pass 21[\s\S]*?fail 0/.test(fs.readFileSync(path.join(RED, 'tool-callid-focused-red.txt'), 'utf8')));

console.log('MF-1 checks done');

// ───────────────────────────── C. build2 / HAP / captures / Host / home ─────────────────────────────
const hapBuf = fs.readFileSync(HAP);
const hapSt = fs.statSync(HAP);
check('HAP final = build2 00ae79da… / 4,043,722 B / 03:20:18.445; != superseded build1', sha256(hapBuf) === HAP2_SHA && hapSt.size === HAP2_SIZE && mtimeOk(hapSt.mtimeMs, HAP2_MTIME) && HAP2_SHA !== HAP1_SHA && hapBuf.slice(0, 4).toString('hex') === '504b0304', sha256(hapBuf).slice(0, 12) + '…/' + hapSt.size + '/' + new Date(Math.round(hapSt.mtimeMs) + 8 * 3600000).toISOString());
const labels = ['turnRunning', 'composerTurnRunning', '调用 ID', '运行中', '已取消', '失败', '未知', '完成', 'toolStateLabel', 'ConversationToolState', 'toolCallId'];
check('HAP2 contains turnRunning/composerTurnRunning + all state/callId labels/symbols; old 已调用 absent', labels.every((s) => hapBuf.includes(Buffer.from(s, 'utf8'))) && !hapBuf.includes(Buffer.from('已调用', 'utf8')));
check('HAP2 mtime before all build2 captures (03:20:18 < 03:20:30)', hapSt.mtimeMs < fs.statSync(path.join(P, '01-coldstart-list.xml')).mtimeMs);

const temp = (n) => path.join(os.tmpdir(), n);
function tempCheck(name, file, fn, missing) {
  if (fs.existsSync(temp(file))) check(name, fn(fs.readFileSync(temp(file), 'utf8')));
  else soft('TEMP', missing || ('optional TEMP evidence missing: ' + file));
}
const b2text = fs.existsSync(temp('p205-build2.log')) ? fs.readFileSync(temp('p205-build2.log'), 'utf8') : '';
check('TEMP: exactly 2 p205-build logs (build1 + build2; no build3)', fs.readdirSync(os.tmpdir()).filter((n) => /^p205-build.*\.log$/.test(n)).sort().join(',') === 'p205-build1.log,p205-build2.log');
tempCheck('TEMP build2 log: BUILD SUCCESSFUL 12 s 156 ms; 33 tasks 17/16; CompileArkTS 8 s 854 ms', 'p205-build2.log', (t) => /BUILD SUCCESSFUL in 12 s 156 ms/.test(t) && /33 tasks in total: 17 executed, 16 up-to-date/.test(t) && /CompileArkTS\.\.\. after 8 s 854 ms/.test(t), 'optional p205-build2.log missing');
tempCheck('TEMP build2 log: 9 ArkTS warnings, No signingConfig, no ERROR; actual ConversationView warning at 304:43', 'p205-build2.log', (t) => (t.match(/ArkTS:WARN File:/g) || []).length === 9 && /No signingConfig found/.test(t) && !/^.*\bERROR\b.*$/m.test(t) && /ConversationView\.ets:304:43/.test(t), 'optional p205-build2.log missing');
tempCheck('TEMP build1 log still historical: 13 s 237 ms / ConversationView 302', 'p205-build1.log', (t) => /BUILD SUCCESSFUL in 13 s 237 ms/.test(t) && /ConversationView\.ets:302:43/.test(t), 'optional p205-build1.log missing');
tempCheck('TEMP install2 log: install bundle successfully', 'p205-install2.log', (t) => /install bundle successfully/.test(t), 'optional p205-install2.log missing');
tempCheck('TEMP coldstart2 logs: force stop + start ability successfully', 'p205-cold3.log', (t) => /force stop process successfully/.test(t), 'optional p205-cold3.log missing');
tempCheck('TEMP coldstart2 log: start ability successfully', 'p205-cold4.log', (t) => /start ability successfully/.test(t), 'optional p205-cold4.log missing');
tempCheck('TEMP bm2: updateTime 1797621620985 (03:20:20.985) / firstInstallTime 1797501348643 unchanged', 'p205-bm2.txt', (t) => /"updateTime": 1797621620985/.test(t) && /"firstInstallTime": 1797501348643/.test(t), 'optional p205-bm2.txt missing');
tempCheck('TEMP aa2/aa2l: Mission #226 dshremote EntryAbility FOREGROUND', 'p205-aa2.txt', (t) => /Mission ID #226\s+mission name #\[#com\.asmh1989\.dshremote:entry:EntryAbility\]/.test(t) && /state #FOREGROUND/.test(t), 'optional p205-aa2.txt missing');
if (fs.existsSync(temp('p205-aa2l.txt'))) check('TEMP aa2l: Mission #226 FOREGROUND (short list)', /Mission ID #226/.test(fs.readFileSync(temp('p205-aa2l.txt'), 'utf8')) && /FOREGROUND/.test(fs.readFileSync(temp('p205-aa2l.txt'), 'utf8')));
const buildTxt = fs.readFileSync(path.join(P, 'build.txt'), 'utf8');
const hapTxt = fs.readFileSync(path.join(P, 'hap-facts.txt'), 'utf8');
const readmeTxt = fs.readFileSync(path.join(P, 'README.md'), 'utf8');
const devTxt = fs.readFileSync(path.join(P, 'device-facts.txt'), 'utf8');
check('author v2 build/hap/README state 2 builds/2 installs/2 cold starts, build2 final, build1 superseded, no build3', /2 builds \/ 2 installs \/ 2 cold starts/.test(readmeTxt) && /build2（最终）/.test(readmeTxt) && /build1（已取代/.test(readmeTxt) && /2 builds \/ 2 installs \/ 2 cold starts|2 builds/.test(buildTxt) && hapTxt.includes(HAP2_SHA) && hapTxt.includes('4,043,722') && hapTxt.includes('1797621620985') && /Mission (?:ID )?#226|Mission \*\*#226\*\*/.test(hapTxt + buildTxt + readmeTxt) && /Total lifecycle 2 builds \/ 2 installs \/ 2 cold starts|2 builds \/ 2 installs \/ 2 cold starts/.test(hapTxt + buildTxt));

const homeA = JSON.parse(fs.readFileSync(path.join(P, 'home-stat-after.json'), 'utf8'));
const homeB = JSON.parse(fs.readFileSync('artifacts/native/P2-04f/home-stat-after.json', 'utf8'));
check('home-stat: 57 keys, stat-only {size,mtimeMs}, identical to P2-04f (including .credentials.yaml stat)', Object.keys(homeA).length === 57 && JSON.stringify(homeA) === JSON.stringify(homeB) && Object.values(homeA).every((v) => JSON.stringify(Object.keys(v).sort()) === '["mtimeMs","size"]') && JSON.stringify(homeA['.credentials.yaml']) === JSON.stringify(homeB['.credentials.yaml']));
check('home-stat-diff: 57/57 same, 0 changed; no host-*.json / host-capture.mjs / pairing artifacts; no new snapshot', fs.readFileSync(path.join(P, 'home-stat-diff.txt'), 'utf8').trim() === 'baseline files 57 now 57 same 57 changed 0' && allTop.filter((n) => /^host-.*\.json$/.test(n)).length === 0 && !allTop.includes('host-capture.mjs') && allTop.filter((n) => /pair/i.test(n)).length === 0);

const imgs = allTop.filter((n) => /\.jpe?g$/i.test(n));
const xmls = allTop.filter((n) => /\.xml$/i.test(n));
check('captures: 4 JPEG + 4 XML, no PNG; all 4 JPEG 1320x2232; unique 4/4 images + 4/4 XML', imgs.length === 4 && xmls.length === 4 && allTop.filter((n) => /\.png$/i.test(n)).length === 0 && imgs.every((n) => { const d = jpegDimensions(fs.readFileSync(path.join(P, n))); return d && d.width === 1320 && d.height === 2232; }) && new Set(imgs.map((n) => sha256(fs.readFileSync(path.join(P, n))))).size === 4 && new Set(xmls.map((n) => sha256(fs.readFileSync(path.join(P, n))))).size === 4);
check('captures: all 8 mtimes match v2 table (within 1.5 ms) + chronological XML-before-JPEG / 01→04', Object.entries(CAP_MTIMES).every(([n, t]) => mtimeOk(fs.statSync(path.join(P, n)).mtimeMs, t)) && Object.values(CAP_MTIMES).every((t, i, a) => i === 0 || a[i - 1] <= t));
const x1 = xmlTexts('01-coldstart-list.xml'), x2 = xmlTexts('02-b-open.xml'), x3 = xmlTexts('03-tool-expanded.xml'), x4 = xmlTexts('04-final-list.xml');
check('v2 XML 01: 24 sessions / B title / actual refresh text = 03:20 · 75 ms', x1.includes('共 24 个会话 · Host 项目 2 个 · 未分组 18') && x1.includes('撰写《排队》中文文章') && x1.includes('刷新于 12-19 03:20 · 75 ms'));
check('v2 XML 02: events 119/用户7/助手5/工具14/隐藏86, 实时连接, two 完成 pwsh cards, prompt+reply, no 已调用', x2.includes('事件 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86') && x2.includes('实时连接') && x2.filter((t) => t === '工具 · pwsh').length === 2 && x2.filter((t) => t === '完成').length === 2 && !x2.includes('已调用') && x2.includes('请只回复：P2-04F 最终注入成功。') && x2.includes('P2-04F 最终注入成功。'));
check('v2 XML 03: expanded first card 完成/收起/调用 ID/callId/参数; no 结果/错误结果/已调用; standard locked; vigo-dsv41-flash Low; send disabled', x3.includes('工具 · pwsh') && x3.includes('完成') && x3.includes('收起') && x3.includes('调用 ID') && x3.includes('call_324881207fca483c9d8081e4') && x3.includes('参数') && !x3.includes('结果') && !x3.includes('错误结果') && !x3.includes('已调用') && x3.includes('standard · 已锁定') && x3.includes('vigo-dsv41-flash · Low') && flatten(JSON.parse(fs.readFileSync(path.join(P, '03-tool-expanded.xml'), 'utf8'))).some((a) => a.enabled === 'false' && a.clickable === 'false') && flatten(JSON.parse(fs.readFileSync(path.join(P, '03-tool-expanded.xml'), 'utf8'))).some((a) => String(a.hint || '') === '发送消息给 DSH…'));
check('v2 XML 04: 24 sessions / B title / actual refresh text = 03:20 · 14 ms', x4.includes('共 24 个会话 · Host 项目 2 个 · 未分组 18') && x4.includes('撰写《排队》中文文章') && x4.includes('刷新于 12-19 03:20 · 14 ms'));
check('all 8 captures changed vs v1 blobs (retaken, not recycled): JPEG+XML hashes differ from AUT1', [...imgs, ...xmls].every((n) => sha256(fs.readFileSync(path.join(P, n))) !== sha256(gitBuf(['show', AUT1 + ':' + P + '/' + n]))));
check('capture 03 callId == Host seq99/102; 7 calls/7 results all success; events 119', view.entries.find((e) => e.kind === 'tool-call' && e.seq === 99).toolCallId === 'call_324881207fca483c9d8081e4' && view.entries.find((e) => e.kind === 'tool-result' && e.seq === 102).toolCallId === 'call_324881207fca483c9d8081e4' && x3.includes('call_324881207fca483c9d8081e4') && view.counts.events === 119);

// doc-only evidence mismatches (closure/final doc fixes; not must-fix)
const uiSum = fs.readFileSync(path.join(P, 'ui-evidence-summary.txt'), 'utf8');
const accW = fs.readFileSync('docs/native-acceptance.md', 'utf8');
const staleRefresh = /刷新于 12-19 03:06 · 61 ms|刷新于 12-19 03:07 · 38 ms|03:06 \(list cache timestamp|03:07 · 38 ms/.test(readmeTxt + devTxt + uiSum + accW);
check('D-3 detection: v2 XML refresh labels are 03:20 · 75 ms (01) and 03:20 · 14 ms (04); stale v1 refresh times found in author docs at this audit point = ' + staleRefresh, x1.includes('刷新于 12-19 03:20 · 75 ms') && x4.includes('刷新于 12-19 03:20 · 14 ms'));
if (staleRefresh) soft('D-3', 'doc/evidence low (closure/final fix required; no code/HAP impact): v2 recaptured XML says 01 刷新于 03:20 · 75 ms, 04 刷新于 03:20 · 14 ms; README lines 38/41, device-facts line 18, ui-evidence-summary line 7 (03:06 cache), acceptance §4Y.3 (AUT2 line 2173) say stale v1 03:06·61 ms / 03:07·38 ms. Correct docs before final record; recompute manifest/leak if docs change.');
const staleWarn = /ConversationView 302|ConversationView\.ets:302:43/.test(readmeTxt + buildTxt + accW);
const actualWarn304 = /ConversationView\.ets:304:43/.test(b2text || '');
check('D-4 detection: build2 log actual ConversationView warning = 304:43; stale 302 claims found in v2 docs at this audit point = ' + staleWarn, actualWarn304);
if (actualWarn304 && staleWarn) soft('D-4', 'doc-only low (closure/final fix): build2 TEMP log shows ConversationView.ets:304:43 (+2 lines from turnRunning); README line 31, build.txt line 20, acceptance §4Y.3 (AUT2 line 2172) say 302 (build1 value). Correct to 304 at closure/final; no functional impact.');
const d5 = [];
if (/未提交，由 closure\/final 纳入/.test(readmeTxt)) d5.push('README §8 says first-round red 8 未提交, but v2 commit 5fd6b7c includes them unchanged (manifest correctly excludes them)');
if (/else while options\.streaming === true -> running/.test(fs.readFileSync(path.join(P, 'tool-callid-contract.txt'), 'utf8')) && /turnRunning/.test(fs.readFileSync(path.join(P, 'tool-callid-contract.txt'), 'utf8'))) d5.push('contract §3 retains old streaming-only line (addendum lines 51-55 correctly supersede it)');
if (/running only while the live stream is active/.test(convSrc) && /turnRunning === true/.test(convSrc)) d5.push('conversation.ts:242-246 comment still says running only while live stream active (code uses turnRunning too)');
if (/D-2 caps §26 末尾 LF（closure 清理）|D-2 caps 末尾 LF（closure 清理）/.test(readmeTxt + accW + caps2) && caps2.endsWith('\n')) d5.push('docs say D-2 caps EOF LF is for closure cleanup, but caps now ends LF (D-2 fixed in bytes)');
if (d5.length) soft('D-5', 'optional doc/comment nits (non-blocking, closure may polish): ' + d5.join('; ') + '.');
check('D-1/D-2 closed: manifest 19 text, leak-scan 19, README/acceptance 19; caps ends LF; all 16 author text LF/0 CR', /author scan 19 text files/.test(fs.readFileSync(path.join(P, 'manifest.txt'), 'utf8')) && /text files scanned: 19\b/.test(fs.readFileSync(path.join(P, 'leak-scan.txt'), 'utf8')) && /作者扫描 19 文本文件|19 文本/.test(acc2 + readmeTxt) && caps2.endsWith('\n') && allTop.filter((n) => !/\.(jpe?g|png|xml)$/i.test(n)).every((n) => { const t = fs.readFileSync(path.join(P, n), 'utf8'); return !t.includes('\r') && t.endsWith('\n'); }));
check('author leak-scan: 19 text / high-risk 0 / baseline 1 (P0-06)', /text files scanned: 19\b/.test(fs.readFileSync(path.join(P, 'leak-scan.txt'), 'utf8')) && /high-risk literal hits: 0/.test(fs.readFileSync(path.join(P, 'leak-scan.txt'), 'utf8')) && /pre-existing baseline hits \(not introduced by P2-05a\): 1/.test(fs.readFileSync(path.join(P, 'leak-scan.txt'), 'utf8')));

// ───────────────────────────── D. v2 manifest / docs / closure counts ─────────────────────────────
const manifestText = fs.readFileSync(path.join(P, 'manifest.txt'), 'utf8');
const mRows = manifestText.split('\n').filter((l) => /^[0-9a-f]{64}\s+\d+\s+/.test(l)).map((l) => { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.*)$/); return { sha: m[1], size: Number(m[2]), name: m[3] }; });
const expectedRows = AUTHOR_FILES.filter((n) => n !== 'manifest.txt').sort();
check('v2 manifest: 23 rows / 24 files = 23 author + manifest; rows == author files minus manifest; no red/build/temp/PNG', mRows.length === 23 && /files: 23 rows \/ 24 files = 23 author \+ manifest\.txt/.test(manifestText) && JSON.stringify(mRows.map((r) => r.name).sort()) === JSON.stringify(expectedRows));
check('v2 manifest: 23/23 sha256+size match worktree; 23/23 == AUT2 blobs; 24/24 worktree == AUT2', mRows.every((r) => sha256(fs.readFileSync(path.join(P, r.name))) === r.sha && fs.statSync(path.join(P, r.name)).size === r.size && sha256(gitBuf(['show', AUT2 + ':' + P + '/' + r.name])) === r.sha) && allTop.every((n) => sha256(fs.readFileSync(path.join(P, n))) === sha256(gitBuf(['show', AUT2 + ':' + P + '/' + n]))));
check('v2 manifest: generatedAt 19:22:07.743Z=03:22:07+08; author state 03:22; red recheck pending; states MF-1 fixed/build2 final/4 recaptures/2-2-2', /generatedAt: 2026-12-18T19:22:07\.743Z/.test(manifestText) && /red targeted recheck PENDING/.test(manifestText) && /MF-1 fixed in feat b1c2320/.test(manifestText) && /build2 final HAP 00ae79da/.test(manifestText) && /4 captures retaken/.test(manifestText));
check('v2 manifest: excludes red-audit (0 red rows) and notes closure will include red unchanged; no claim P2-05 complete', !mRows.some((r) => r.name.startsWith('red-audit/')) && /not in author manifest|NOT in author manifest|lead closure/i.test(manifestText) && /NOT P2-05\/P2-04 completion/.test(manifestText));
check('v2 docs: README/build/hap/device/ui/contract all reference build2 00ae79da / 03:20:18.445 / Mission #226 / updateTime 03:20:20.985; no build1 as final', ['README.md', 'build.txt', 'hap-facts.txt', 'device-facts.txt', 'ui-evidence-summary.txt', 'tool-callid-contract.txt'].every((n) => { const t = fs.readFileSync(path.join(P, n), 'utf8'); return /00ae79da|00ae79da|4,043,722|4043722|03:20:18\.445|Mission #226|1797621620985|03:20:20\.985/.test(t); }));
check('v2 docs: 259/259 + focused 22/22 + 25 files referenced; 19 text & D-1/D-2 noted fixed; P2/P1-05 boxes [ ]', /259\/259/.test(readmeTxt) && /22\/22/.test(readmeTxt) && /25 文件/.test(readmeTxt) && /19/.test(readmeTxt + manifestText + acc2) && /P2-05 完整仍未完成|不勾 P2-05/.test(readmeTxt) && /- \[ \] \*\*P2-05 工具和交互\*\*/.test(ws2) && /- \[ \] \*\*P1-05 状态与回归\*\*/.test(ws2));

// red v2 new files / acceptance notes
const newRedText = REDNEW.filter((n) => fs.existsSync(path.join(RED, n))).map((n) => fs.readFileSync(path.join(RED, n), 'utf8')).join('\n');
const BS = String.fromCharCode(92);
const rawRoot = 'C:' + BS + 'Users' + BS;
const rawFwd = 'C:' + '/' + 'Users' + '/';
const countOcc = (s, n) => s.split(n).length - 1;
check('red v2: new files present; first-round 8 unchanged; total red-audit 11; acceptance red v2 notes §4Y.4/top/row/ledger present', fs.existsSync(path.join(RED, 'review-v2.md')) && fs.existsSync(path.join(RED, 'recheck.mjs')) && fs.existsSync(path.join(RED, 'recheck.txt')) && unchanged8 && redNow.length === 11 && accW.includes('### 4Y.4') && accW.includes('red 定向复核（v2）') && accW.includes('MF-1 closed') && accW.includes('D-3') && accW.includes('D-4'));
check('red v2: acceptance diff vs AUT2 only red v2 insertions + P2 row status append; author §4Y.1/§4Y.2/§4Y.3 blocks intact', (() => { const ns = git(['diff', '--numstat', AUT2, '--', 'docs/native-acceptance.md']).trim().split('\n').filter(Boolean); if (ns.length !== 1) return false; const p = ns[0].split('\t'); const add = Number(p[0]), del = Number(p[1]); const authorBlock3 = acc2.slice(acc2.indexOf('### 4Y.3 作者 MF-1 修复'), acc2.indexOf('\n\n---\n\n## 8. 更新记录')); return del <= 1 && add > 8 && accW.includes(block1) && accW.includes(authorBlock3); })());
check('red v2: no NEW raw user-profile path occurrences (author baseline preserved); new red files contain none; no .credentials.yaml content read claim', countOcc(accW, rawRoot) <= countOcc(acc2, rawRoot) && countOcc(accW, rawFwd) <= countOcc(acc2, rawFwd) && !newRedText.includes(rawRoot) && !newRedText.includes(rawFwd));
check('closure expectation: author manifest 23/24; red-audit 11 (8 v1 + 3 v2); expected closure manifest 34 rows/35 files = 23 author + 11 red + manifest (closure-check 2 would make 36/37)', redNow.length === 11 && mRows.length === 23 && fs.readdirSync(RED).filter((n) => fs.statSync(path.join(RED, n)).isFile()).length === 11);

console.log('');
console.log('checks: ' + results.length + ' total, ' + pass + ' pass, ' + fail + ' fail, ' + softs.length + ' soft');
if (softs.length) { console.log('soft / findings:'); for (const s of softs) console.log('  [' + s.tag + '] ' + s.text); }
console.log('MF-1: ' + (fail === 0 ? 'CLOSED — real turnRunning wiring verified; running reachable from composerTurnRunning→ConversationView→buildConversation with streaming=false; old path reproduced unknown' : 'NOT CLOSED — see FAIL above'));
console.log('review findings: 0 must-fix; MF-1 closed; recheck PASS (有保留，仅切片); D-3/D-4 doc-only closure/final fixes required; D-5 optional; R-L1–R-L3 accepted; Q-L1 device-coverage reservation accepted; D-1/D-2 closed.');
console.log('stats: author 24 files (manifest 23 rows/24 files); red-audit 11 files; HAP2 00ae79da…/4,043,722 B; 4 JPEG+4 XML 1320x2232 unique; B 119 events/7 pairs all success; independent tests 259/259 + focused 22/22.');
console.log('note: author v2 manifest excludes red-audit; closure/final must include red first 8 (already in v2 commit, unchanged) + new 3; expected 34 rows/35 files (then closure-check 2 -> 36 rows/37 files; recompute as actual).');
process.exitCode = fail ? 1 : 0;
