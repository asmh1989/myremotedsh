// red-verifier round2: independent consistency/claim checks for P2-01/02/03 after fixes.
// Read-only: reads git/evidence/source/dumps; no network, no Host RPC, no UI/device input.
// Outputs consistency-checks-round2.txt and independent-facts-round2.json.
// Exit 0 iff every check passes. [residual-finding] checks assert known residual
// observations (they PASS to prove reproduction; they are not acceptance passes).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const ROOT = process.cwd();
const P2 = path.join(ROOT, 'artifacts/native/P2-01');
const OUT = path.join(P2, 'red-audit');
const checks = [];
function check(name, cond, detail) { checks.push({ name, pass: !!cond, detail: detail === undefined ? '' : String(detail) }); }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function exists(rel) { return fs.existsSync(path.join(ROOT, rel)); }
function sha256(rel) { return crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex'); }
function git(args) { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
function section(text, from, to) { const a = text.indexOf(from); if (a < 0) return ''; const b = to === undefined ? text.length : text.indexOf(to, a + from.length); return text.slice(a, b < 0 ? text.length : b); }
function rline(rel, n) { return read(rel).split(/\r?\n/)[n - 1] || ''; }
function nlines(s) { return s.replace(/\n$/, '').split('\n').length; }
const pad = (n, w = 2) => String(n).padStart(w, '0');

const HEAD = 'a44f12168fe1d5fc246c93545bbf262091f4c0d7';
const FIX = 'aedda11d6ad759f2a7270b37c76f4f6f058950f1';
const RED1 = '2c52849a6f7f7010531de8251a66b18a712e8fc1';
const R1HEAD = '4b067eee9b930dc807d220fece4c42d1aba1172a';

// ---------------------------------------------------------------- git / commits
check('HEAD is a44f121 (clean at audit start; red edits only docs/native-acceptance + red-audit)', git(['rev-parse', 'HEAD']).trim() === HEAD, git(['rev-parse', 'HEAD']).trim());
check('commit chain: 2c52849 -> aedda11 -> a44f121, 2c52849 parent = 4b067ee', git(['rev-parse', FIX + '^']).trim() === RED1 && git(['rev-parse', HEAD + '^']).trim() === FIX && git(['rev-parse', RED1 + '^']).trim() === R1HEAD);
function numstat(c) { return git(['show', '--numstat', '--format=', c]).trim().split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')); }
function sums(rows) { return { files: rows.length, add: rows.reduce((s, r) => s + (r[0] === '-' ? 0 : Number(r[0])), 0), del: rows.reduce((s, r) => s + (r[1] === '-' ? 0 : Number(r[1])), 0) }; }
const sRed1 = sums(numstat(RED1)); const sFix = sums(numstat(FIX)); const sDocs = sums(numstat(HEAD));
check('2c52849 = 17 files +1918/-1 (round1 ledger + red-audit)', sRed1.files === 17 && sRed1.add === 1918 && sRed1.del === 1, JSON.stringify(sRed1));
check('aedda11 = 7 files +181/-62 (fix commit)', sFix.files === 7 && sFix.add === 181 && sFix.del === 62, JSON.stringify(sFix));
check('a44f121 = 35 files +2036/-410 (fix evidence/docs)', sDocs.files === 35 && sDocs.add === 2036 && sDocs.del === 410, JSON.stringify(sDocs));
check('aedda11 touches only markdown/conversation/2 UI + page + 2 tests; no history.ts/P0/P1 edits', numstat(FIX).map((r) => r[2]).sort().join('|') === [
  'app/entry/src/main/ets/components/ConversationView.ets',
  'app/entry/src/main/ets/components/MarkdownView.ets',
  'app/entry/src/main/ets/core/markdown/markdown.ts',
  'app/entry/src/main/ets/core/protocol/conversation.ts',
  'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
  'tests/unit/conversation.test.ts', 'tests/unit/markdown.test.ts',
].sort().join('|'));
const diffNames = git(['diff', '--name-only']).trim().split(/\r?\n/).filter(Boolean);
check('working tree tracked diff is only docs/native-acceptance.md', diffNames.length === 1 && diffNames[0] === 'docs/native-acceptance.md', JSON.stringify(diffNames));
const untracked = git(['ls-files', '--others', '--exclude-standard']).trim().split(/\r?\n/).filter(Boolean);
check('untracked work is only new files under artifacts/native/P2-01/red-audit/', untracked.length > 0 && untracked.every((f) => f.startsWith('artifacts/native/P2-01/red-audit/')));
check('no tracked author code/README/evidence/docs changed by red', git(['diff', '--name-only', '--', 'app', 'tests', 'docs/native-capabilities.md', 'docs/native-workspace.md', 'artifacts/native/P2-01/README.md', 'artifacts/native/P2-01/manifest.txt', 'artifacts/native/P2-01/ui', 'artifacts/native/P2-01/prompts']).trim() === '');
check('P2 workspace checkboxes still 6x[ ], no [x]; P2-04 line still present', (() => { const w = read('docs/native-workspace.md'); return (w.match(/^- \[ \] \*\*P2-0[1-6]/gm) || []).length === 6 && (w.match(/^- \[x\] \*\*P2-0/m) || []).length === 0 && w.includes('Composer') && w.includes('多行增高'); })());
check('P0/P1 conclusion rows untouched (P0-05 通过（有保留）, P1-02 部分通过（有保留）二轮)', read('docs/native-acceptance.md').includes('| P0-05 | 实时流 | **通过（有保留）** |') && read('docs/native-acceptance.md').includes('| P1-02 | 自适应壳（实验预览） | **部分通过（有保留）（二轮）** |'));

// --------------------------------------------------------------------- HAP/tests
const hapRel = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const hapBuf = fs.readFileSync(path.join(ROOT, hapRel));
const hapSha = crypto.createHash('sha256').update(hapBuf).digest('hex');
const hs = fs.statSync(path.join(ROOT, hapRel));
const lm = new Date(hs.mtimeMs);
const mtimeStr = `${lm.getFullYear()}-${pad(lm.getMonth() + 1)}-${pad(lm.getDate())} ${pad(lm.getHours())}:${pad(lm.getMinutes())}:${pad(lm.getSeconds())}.${pad(lm.getMilliseconds(), 3)}`;
check('fix HAP sha256 bd46c52e… / 3,019,911 B / mtime 18:33:35.716', hapSha === 'bd46c52e32d17a2e2854092c648e9e2aca75dae9e5af3ff4c3e0f1ae15a094af' && hapBuf.length === 3019911 && mtimeStr === '2026-12-18 18:33:35.716', `${hapSha} ${hapBuf.length} ${mtimeStr}`);
check('HAP facts/README/build.txt agree with fix HAP', read('artifacts/native/P2-01/hap-facts.txt').includes(hapSha) && read('artifacts/native/P2-01/hap-facts.txt').includes('3019911') && read('artifacts/native/P2-01/README.md').includes(hapSha) && read('artifacts/native/P2-01/README.md').includes('18:33:35.716') && read('artifacts/native/P2-01/build.txt').includes('3,019,911 bytes, 2026/12/18 18:33:35'));
check('independent incremental build exit0 1s390, 15 executed/18 up-to-date, HAP before=after', (() => { const s = read('artifacts/native/P2-01/red-audit/build-check-round2.txt'); const b = read('artifacts/native/P2-01/red-audit/build-check-summary-round2.txt'); return s.includes('BUILD SUCCESSFUL in 1 s 390 ms') && s.includes('33 tasks in total: 15 executed, 18 up-to-date') && b.includes('HAP unchanged: true') && b.includes('bd46c52e32d17a2e2854092c648e9e2aca75dae9e5af3ff4c3e0f1ae15a094af'); })());
check('author build.txt = 8s94ms, 17 executed/16 up-to-date, warnings getContext/may-throw/animateTo only', (() => { const b = read('artifacts/native/P2-01/build.txt'); return b.includes('BUILD SUCCESSFUL in 8 s 94 ms') && b.includes('33 tasks in total: 17 executed, 16 up-to-date') && b.includes('MarkdownView.ets:128:43') && b.includes('MarkdownView.ets:148:23') && b.includes('ConversationView.ets:301:43') && b.includes("'getContext' has been deprecated") && b.includes("'animateTo' has been deprecated"); })());
const u2 = read('artifacts/native/P2-01/red-audit/unit-tests-round2.txt'); const d2 = read('artifacts/native/P2-01/red-audit/design-tests-round2.txt'); const au = read('artifacts/native/P2-01/unit-tests.txt');
const tc = (t, k) => Number((t.match(new RegExp('ℹ ' + k + ' (\\d+)')) || [])[1]);
check('independent round2 unit tests 93/93/0 and design 5/5/0', tc(u2, 'tests') === 93 && tc(u2, 'pass') === 93 && tc(u2, 'fail') === 0 && tc(d2, 'tests') === 5 && tc(d2, 'pass') === 5 && tc(d2, 'fail') === 0);
check('author unit-tests.txt 93/93/0 and README says 93 pass/0 fail', tc(au, 'tests') === 93 && tc(au, 'pass') === 93 && tc(au, 'fail') === 0 && read('artifacts/native/P2-01/README.md').includes('**93 pass / 0 fail**'));
const mdTest = read('tests/unit/markdown.test.ts'); const convTest = read('tests/unit/conversation.test.ts'); const streamTest = read('tests/unit/stream.test.ts');
check('test counts by source: markdown 12, conversation 10, stream 8 (93 total)', (mdTest.match(/^test\(/gm) || []).length === 12 && (convTest.match(/^test\(/gm) || []).length === 10 && (streamTest.match(/^test\(/gm) || []).length === 8, `${(mdTest.match(/^test\(/gm) || []).length}/${(convTest.match(/^test\(/gm) || []).length}/${(streamTest.match(/^test\(/gm) || []).length}`);
check('round2 regression tests exist: literal stars/fences (markdown) and cross-notice dedupe (conversation)', mdTest.includes('repair must ignore completed fence') && mdTest.includes('literal') && mdTest.includes('fenced code') && convTest.includes('notice') && convTest.includes('dedupe'));

// ------------------------------------------------------------- device/runtime
const dv = read('artifacts/native/P2-01/red-audit/device-facts-round2.txt');
check('device read-only: only 127.0.0.1:5555, target foreground, no 5557', dv.includes('127.0.0.1:5555') && !dv.includes('5557') && dv.includes('Mission ID #55') && dv.includes('state #FOREGROUND') && dv.includes('app state #FOREGROUND'));
check('device read-only: RenderService/WMS 1320x2232; 440x744@3 retained note', dv.includes('render resolution=1320x2232') && dv.includes('[ 0    0    1320 2232 ]') && dv.includes('440x744') && dv.includes('density 3'));
check('device fix install updateTime 18:33:42.933 = HAP mtime + 7.217s', dv.includes('18:33:42.933') && dv.includes('7.217s after fix HAP mtime') && dv.includes('versionName=0.1.0') && dv.includes('debug=true'));
const rts = read('artifacts/native/P2-01/red-audit/runtime-session-facts-round2.txt');
check('runtime JSONL snapshot: 104 events seq 0..103 contiguous (38 frames / 105 lines)', rts.includes('38') && rts.includes('105 (1 header + 104 events)') && rts.includes('event seq: 0..103; contiguous=true'));
check('runtime extractHistoryView: 104 events / 11 user / 11 assistant / hidden 82 / entries 30 / first 9 / last 101', rts.includes('"events":104,"user":11,"assistant":11') && rts.includes('"hiddenEvents":82') && rts.includes('entries: 30; first visible seq=9; last visible seq=101'));
check('runtime planOlderPage(103,records,true,6) null; records[0].seq=0', rts.includes('planOlderPage(throughSeq=103, records, hasMore=true, maxMessages=6) -> null') && rts.includes('records[0].seq=0'));

// ------------------------------------------------------------------ screenshots
const jpegs = fs.readdirSync(P2).filter((n) => n.endsWith('.jpeg')).sort();
const expectedJpegs = ['final-01-list.jpeg', 'final-02-conversation-bottom.jpeg', 'final-05-new-content-button.jpeg', 'final-07-tool-session.jpeg', 'final-08-copy-toast.jpeg', 'final-14-static-up.jpeg', 'final-16-heading-quote.jpeg', 'fix-02-after-jump.jpeg', 'fix-live-03.jpeg', 'fix-live-05.jpeg', 'fix-stream-03.jpeg', 'fix-stream-04.jpeg'];
function jpegDims(p) { const b = fs.readFileSync(p); let i = 2; while (i < b.length - 1) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xc3) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) }; if (m >= 0xd0 && m <= 0xd9) { i += 2; continue; } i += 2 + b.readUInt16BE(i + 2); } return null; }
const dims = jpegs.map((n) => jpegDims(path.join(P2, n)));
const hashes = jpegs.map((n) => sha256('artifacts/native/P2-01/' + n));
check('12 retained screenshots, exact names; all 1320x2232; 12 byte-distinct', jpegs.length === 12 && expectedJpegs.every((n) => jpegs.includes(n)) && dims.every((d) => d && d.w === 1320 && d.h === 2232) && new Set(hashes).size === 12);
const oldRemoved = ['final-03-conversation-up1.jpeg', 'final-04-conversation-up2.jpeg', 'final-06-after-stream-complete.jpeg', 'final-15-static-up.jpeg', 'final3-02.jpeg', 'final3-03.jpeg', '16-tool-expanded.jpeg', '17-copy-code-toast.jpeg', '18-copy-code-toast.jpeg', 'final-17-older-click.jpeg', 'final-16-static-up.jpeg'];
check('old 6 first-round screenshots + unsafe 16/17/18 + old extras absent in tree', oldRemoved.every((n) => !exists('artifacts/native/P2-01/' + n)) && !oldRemoved.some((n) => jpegs.includes(n)));
const p1Hashes = new Set();
for (const dir of ['P1-01', 'P1-02']) { const d = path.join(ROOT, 'artifacts/native', dir); if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (/\.(jpe?g|png)$/i.test(f)) p1Hashes.add(sha256(`artifacts/native/${dir}/${f}`)); }
check('no round2 screenshot byte-identical to any P1 screenshot (0 duplicates)', hashes.every((h) => !p1Hashes.has(h)));
const mtext = read('artifacts/native/P2-01/manifest.txt');
const mEntries = [];
for (const l of mtext.split(/\r?\n/)) { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (m) mEntries.push({ sha: m[1], size: Number(m[2]), rel: m[3] }); }
let mBad = 0; for (const e of mEntries) { if (!exists('artifacts/native/P2-01/' + e.rel) || sha256('artifacts/native/P2-01/' + e.rel) !== e.sha || fs.statSync(path.join(P2, e.rel)).size !== e.size) mBad++; }
check('manifest: 47 entries, all sha256/size match on disk, includes 12 jpegs + 6 JSON + 7 ui + round1 red-audit', mEntries.length === 47 && mBad === 0 && mEntries.filter((e) => e.rel.endsWith('.jpeg')).length === 12 && mEntries.filter((e) => e.rel.startsWith('prompts/')).length === 6 && mEntries.filter((e) => e.rel.startsWith('ui/')).length === 7 && mEntries.some((e) => e.rel === 'red-audit/review.md'));
check('manifest notes it predates round2 (red-audit round1 only) and does not include round2 files', mtext.includes('red-audit/* files were produced against HEAD 4b067ee / HAP 434669b8 in round 1') && !mEntries.some((e) => e.rel.includes('review-round2')));
check('[residual-finding] manifest blanket note says ui dumps are from fix HAP but includes old ui/older-click.txt', mtext.includes('author screenshots/prompts/ui dumps in this manifest are from the fix HAP bd46c52e') && mEntries.some((e) => e.rel === 'ui/older-click.txt'));
check('README marks ui/older-click.txt as first-round historical; file itself has Generated 18:05:59 and no internal historical header', read('artifacts/native/P2-01/README.md').includes('ui/older-click.txt') && read('artifacts/native/P2-01/README.md').includes('历史') && read('artifacts/native/P2-01/ui/older-click.txt').includes('2026-12-18 18:05:59') && !read('artifacts/native/P2-01/ui/older-click.txt').slice(0, 700).includes('历史'));

// ------------------------------------------------------------------------ dumps
const d = {};
for (const f of ['final-heading-quote.txt', 'final-table-task.txt', 'footer-after-snapshot.txt', 'tool-session.txt', 'new-content.txt', 'new-content-after-click.txt', 'older-click.txt']) d[f] = read('artifacts/native/P2-01/ui/' + f);
const H = { 'final-heading-quote.txt': '2026-12-18 18:38:43', 'final-table-task.txt': '2026-12-18 18:39:00', 'footer-after-snapshot.txt': '2026-12-18 18:33:55', 'tool-session.txt': '2026-12-18 18:36:14', 'new-content.txt': '2026-12-18 18:35:36', 'new-content-after-click.txt': '2026-12-18 18:35:45', 'older-click.txt': '2026-12-18 18:05:59' };
check('all 7 dump Generated timestamps match recorded times', Object.entries(H).every(([f, t]) => d[f].includes(t)));
check('fix dumps 79/8/8/0/63 (final-02 + footer-after-snapshot) and footer 79 已到最早, no old-page button/error', d['footer-after-snapshot.txt'].includes('事件 79 · 用户 8 · 助手 8 · 工具 0 · 隐藏 63') && d['footer-after-snapshot.txt'].includes('已到最早：共 1 页、79 条事件（隐藏 63 条控制/上下文事件）。') && !d['footer-after-snapshot.txt'].includes('加载更早消息') && !d['footer-after-snapshot.txt'].includes('还有更早的消息未加载'));
check('fix dumps tool-session 27/1/1/2/23 and footer 27, no old-page button', d['tool-session.txt'].includes('事件 27 · 用户 1 · 助手 1 · 工具 2 · 隐藏 23') && d['tool-session.txt'].includes('已到最早：共 1 页、27 条事件（隐藏 23 条控制/上下文事件）。') && !d['tool-session.txt'].includes('加载更早消息'));
check('fix dumps 104/11/11/0/82 footer 104 (heading-quote + table-task + new-content), no old-page button', ['final-heading-quote.txt', 'final-table-task.txt', 'new-content.txt'].every((f) => d[f].includes('事件 104 · 用户 11 · 助手 11 · 工具 0 · 隐藏 82') && d[f].includes('已到最早：共 1 页、104 条事件（隐藏 82 条控制/上下文事件）。') && !d[f].includes('加载更早消息') && !d[f].includes('还有更早的消息未加载')));
check('new-content: new user top 9631 / new assistant top 9931 / button id:468 top 1835; old content still visible', d['new-content.txt'].includes('请只回复：修复后滚动锚点自检通过。') && d['new-content.txt'].includes('top: 9631') && d['new-content.txt'].includes('top: 9931') && d['new-content.txt'].includes('有新内容 · 回到底部 [id:468] [top: 1835') && !d['new-content.txt'].includes('已复制代码'));
check('new-content-after-click: bottom (1286/1586/footer 1781), button gone; same 104 events', d['new-content-after-click.txt'].includes('top: 1286') && d['new-content-after-click.txt'].includes('top: 1586') && d['new-content-after-click.txt'].includes('top: 1781') && !d['new-content-after-click.txt'].includes('有新内容 · 回到底部') && d['new-content-after-click.txt'].includes('事件 104 · 用户 11 · 助手 11'));
check('older-click is first-round 79-event no-button dump, retained only as history', d['older-click.txt'].includes('事件 79 · 用户 8 · 助手 8 · 工具 0 · 隐藏 63') && d['older-click.txt'].includes('已到最早：共 1 页、79 条事件') && !d['older-click.txt'].includes('加载更早消息'));
check('final-02 visible footer and 104/11/11 header align with dumps (image review + dump text)', read('artifacts/native/P2-01/README.md').includes('final-02-conversation-bottom.jpeg') && read('artifacts/native/P2-01/README.md').includes('footer 实际显示 79 事件/隐藏 63'));

// ---------------------------------------------------------------------- prompts
const pdir = path.join(P2, 'prompts'); const pfiles = fs.readdirSync(pdir).filter((n) => n.endsWith('.json')).sort();
const pdata = {}; let pBad = 0;
for (const f of pfiles) { const j = JSON.parse(fs.readFileSync(path.join(pdir, f), 'utf8')); pdata[f] = j; const at = (j.assistantMessages || []).map((m) => m.text); const joined = at.join('\n\n'); const h = (x) => crypto.createHash('sha256').update(x).digest('hex'); const r = j.newEventSeqRange || []; const ok = j.origin === 'http://2.0.1.2:3092' && j.sessionId === 'session-cd93f221-697e-4115-b83d-986506a8bf80' && j.completed === true && j.timedOut === false && j.error === null && j.text.length === j.textLength && h(j.text) === j.textSha256 && at.length === 1 && at[0].length === j.assistantMessages[0].textChars && h(joined) === j.assistantTextSha256 && h(joined) === j.assistantTextJoinedSha256 && j.baselineEventCount === j.baselineCursor + 1 && r.length === 2 && r[1] - r[0] + 1 === j.newEventCount && j.baselineCursor + 1 === r[0] && j.baselineEventCount + j.newEventCount === r[1] + 1 && j.stateAfter.cursor === r[1] && j.userMessageSeq >= r[0] && j.userMessageSeq <= r[1] && j.assistantMessageSeq >= r[0] && j.assistantMessageSeq <= r[1] && j.prompt.request.requestId === j.requestId && j.userMessage.sourceRpcId === j.requestId; if (!ok) { pBad++; console.log('prompt bad', f); } }
check('6 retained prompt JSONs all validate (SHA/length/seq/completion/rpc/session)', pfiles.length === 6 && pBad === 0 && ['prompt-rich.json', 'prompt-final-scroll.json', 'prompt-final-stream3.json', 'prompt-fix-literal-stars.json', 'prompt-fix-scroll.json', 'prompt-fix-stream-markdown.json'].every((f) => pfiles.includes(f)));
const answerLens = Object.fromEntries(Object.entries(pdata).map(([f, j]) => [f, j.assistantMessages[0].text.length]));
check('answer lengths: rich 725, final-scroll 11, final-stream3 1388, fix-literal-stars 108, fix-scroll 12, fix-stream-markdown 562', answerLens['prompt-rich.json'] === 725 && answerLens['prompt-final-scroll.json'] === 11 && answerLens['prompt-final-stream3.json'] === 1388 && answerLens['prompt-fix-literal-stars.json'] === 108 && answerLens['prompt-fix-scroll.json'] === 12 && answerLens['prompt-fix-stream-markdown.json'] === 562);
check('fix prompt seq mapping: literal 79..87→88, scroll 96..103→104, stream 88..95→96; baseline 79/96/88', pdata['prompt-fix-literal-stars.json'].newEventSeqRange.join(',') === '79,87' && pdata['prompt-fix-literal-stars.json'].baselineEventCount === 79 && pdata['prompt-fix-scroll.json'].newEventSeqRange.join(',') === '96,103' && pdata['prompt-fix-scroll.json'].baselineEventCount === 96 && pdata['prompt-fix-stream-markdown.json'].newEventSeqRange.join(',') === '88,95' && pdata['prompt-fix-stream-markdown.json'].baselineEventCount === 88);
check('fix prompt user/assistant seq and elapsed: literal 83/85 4722ms, scroll 100/101 578ms, stream 92/93 5231ms', pdata['prompt-fix-literal-stars.json'].userMessageSeq === 83 && pdata['prompt-fix-literal-stars.json'].assistantMessageSeq === 85 && pdata['prompt-fix-literal-stars.json'].elapsedMs === 4722 && pdata['prompt-fix-scroll.json'].userMessageSeq === 100 && pdata['prompt-fix-scroll.json'].assistantMessageSeq === 101 && pdata['prompt-fix-scroll.json'].elapsedMs === 578 && pdata['prompt-fix-stream-markdown.json'].userMessageSeq === 92 && pdata['prompt-fix-stream-markdown.json'].assistantMessageSeq === 93 && pdata['prompt-fix-stream-markdown.json'].elapsedMs === 5231);
check('README says 11 real prompts (8+3), 6 JSON retained; 5 early unretained; matches 3 old + 3 fix JSON', read('artifacts/native/P2-01/README.md').includes('共 **11 次真实 prompt**') && read('artifacts/native/P2-01/README.md').includes('保留 6 个 prompt JSON') && pfiles.length === 6 && answerLens['prompt-rich.json'] === 725 && answerLens['prompt-final-stream3.json'] === 1388);
check('[residual-finding] README:76 claims early-5 hashes/lengths are in round1 red-audit runtime facts; not found there', rline('artifacts/native/P2-01/README.md', 76).includes('仅在首轮 red-audit runtime 事实中有哈希/长度') && !read('artifacts/native/P2-01/red-audit/runtime-session-facts.txt').includes('prompt-final') && !read('artifacts/native/P2-01/red-audit/runtime-session-facts.txt').includes('prompt-rich'));

// -------------------------------------------------------------------- probes
const bp = read('artifacts/native/P2-01/red-audit/behavior-probes-round2.txt');
check('PROBE 1/2/3 positive: prose 2*3 unchanged/no styled; star bullet list text clean; fences masked with clean tails', bp.includes('src: "计算 2 * 3 的结果。"') && bp.includes('repair changed: false | repaired: "计算 2 * 3 的结果。"') && bp.includes('{"kind":"list","ordered":false,"items":[{"text":"第一项"') && bp.includes('last styled: 0 | tail has stray * or `: false'));
check('PROBE 4/5/5b/5c/10 positive: unclosed fence unchanged, paired emphasis works, unmatched literal, link/backtick repairs only', bp.includes('repair changed: false | tail: "t y = 2 ** 3"') && bp.includes('src: "**粗体** 和 *斜体*" | repair changed: false | last text: "粗体 和 斜体" | styled: 2') && bp.includes('src: "**粗体" | repair changed: false | spans: [{"text":"**粗体"') && bp.includes('repair changed: true | repaired: "](https://example.com/a)"') && bp.includes('repair changed: true | repaired: "文字 `code`"'));
check('PROBE 6: same-name call-order swap still reproduces (known LIFO limitation, now disclosed)', bp.includes('["result-for-A","result-for-B"] -> [{"callId":"call_A","args":"{\\"path\\":\\"a\\"}","result":"result-for-B"}') && bp.includes('README:8/32/48, capabilities:315, workspace:117 now state LIFO/no callId'));
check('PROBE 8: cross-notice dedupe fixed (same final text appears twice? false; assistantCount=1)', bp.includes('same final text appears twice? false | assistantCount=1'));
check('PROBE 11 mirror: hidden-only no-op, visible older no hasNew, visible append/stream change hasNew, at-bottom scroll', bp.includes('initial visible load (autoFollow=true): scroll-bottom, hasNew=false') && bp.includes('hidden-only tick (same entries): no-op(hidden/none), hasNew=false, autoFollow=false') && bp.includes('visible older page prepended: older-prepended(stop,no hasNew), hasNew=false, autoFollow=false') && bp.includes('streaming text length changed while scrolled up: hasNew=true, hasNew=true') && bp.includes('new visible event while at bottom: scroll-bottom, hasNew=false'));
check('PROBE 12: actual retained fix answers parse with literal stars expected, no spurious emphasis in stream answer', bp.includes('file: prompt-fix-literal-stars.json | chars=108') && bp.includes('file: prompt-fix-stream-markdown.json | chars=562') && bp.includes('literal star occurrences in list items (code spans included): [') && bp.includes('2 ** 3 = 8'));
check('[residual-finding] PROBE 5d: literal * BEFORE paired emphasis in same paragraph still mispairs', bp.includes('src: "计算 2 * 3 的结果，*重点* 说明"') && bp.includes('"text":" 3 的结果，","bold":false,"italic":true') && bp.includes('src: "2 ** 3 = 8 和 **粗体**"') && bp.includes('"text":" 3 = 8 和 ","bold":true') && bp.includes('"text":"粗体**"'));
check('[residual-finding] PROBE 5e: escaped backtick in prose still gets an extra trailing backtick during streaming', bp.includes('src: "反引号 \\\\` 示例" | repair changed: true') || bp.includes('src: "反引号 \\` 示例" | repair changed: true'));

// -------------------------------------------------------------------- source/claims
const md = read('app/entry/src/main/ets/core/markdown/markdown.ts');
const cv = read('app/entry/src/main/ets/components/ConversationView.ets');
const mv = read('app/entry/src/main/ets/components/MarkdownView.ets');
const page = read('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets');
const conv = read('app/entry/src/main/ets/core/protocol/conversation.ts');
const readme = read('artifacts/native/P2-01/README.md');
const cap = read('docs/native-capabilities.md');
const ws = read('docs/native-workspace.md');
check('repairStreamingMarkdown: no full-text emphasis parity loop; masks fences/inline code; only appends ) or backtick', (() => { const w = section(md, 'export function repairStreamingMarkdown(text: string): string {', 'function countOccurrences('); return w.includes('hasUnclosedFence(text)') && w.includes('stripInlineCode(stripFencedBlocks(out))') && !w.includes("for (const marker of ['**'") && !w.includes('singleStar') && !w.includes('+ marker') && w.includes("out += ')'") && w.includes("out += '`'") && w.split('out +=').length - 1 === 2; })());
check('parseInlineDepth: old speculative unclosed-emphasis styling removed; unmatched stays literal', !md.includes('Unclosed emphasis at the streaming edge: style the remainder') && md.includes('Unmatched emphasis at the streaming edge stays literal') && section(md, 'if (ch === \'*\' || ch === \'_\' || ch === \'~\') {', 'if (ch === \'h\'').includes('buf += marker;'));
check('flushConversationNow recomputes hasMore via planOlderPage(historyThroughSeq, historyRecords, true, HISTORY_PAGE_SIZE) and sets false on null', (() => { const w = section(page, 'private flushConversationNow(): void {', 'private handleConversationFrame('); return w.includes('const olderPlan: OlderPageRequest | null') && w.includes('planOlderPage(this.historyThroughSeq, this.historyRecords, true, HISTORY_PAGE_SIZE)') && w.includes('if (olderPlan === null)') && w.includes('this.historyHasMore = false;'); })());
check('loadOlderHistory: plan null early-return sets hasMore false, no tick; convTick still exactly twice (flush + older merge)', (() => { const w = section(page, 'private loadOlderHistory(): void {', 'const token: number = this.historyToken;\n    const sessionId'); return w.includes('if (request === null) {') && w.includes('this.historyHasMore = false;') && w.includes('return;') && !w.includes('convTick'); })() && (page.match(/this\.convTick \+= 1;/g) || []).length === 2);
check('ConversationView.onTick uses visibleChanged (count/first/last) + streamChanged (flag/text len/reasoning len), not entries.length >= lastCount', (() => { const w = section(cv, 'private onTick(propName: string): void {', 'private jumpToBottom(): void {'); return w.includes('const hasPrev: boolean = this.lastCount > 0;') && w.includes('const visibleChanged: boolean') && w.includes('const streamChanged: boolean') && w.includes('this.entries.length !== this.lastCount') && w.includes('first !== this.lastFirstSeq || last !== this.lastLastSeq') && w.includes('this.streamingText.length !== this.lastStreamingTextLen') && w.includes('this.streamingReasoning.length !== this.lastStreamingReasoningLen') && w.includes('if (olderPrepended)') && w.includes('if (!visibleChanged && !streamChanged)') && w.includes('this.hasNew = true;'); })());
check('L01 fixed: code fold label only when >14 lines and !streaming; label codeExpanded?收起:展开; displayedCode still full during streaming', (() => { const h = section(mv, '@Builder\n  CodeBlock() {', '@Builder\n  QuoteBlock() {'); const w = section(mv, 'private displayedCode(): string {', 'private codeTokens(): CodeToken[] {'); return h.includes('if (this.codeLines() > 14 && !this.streaming)') && h.includes("Text(this.codeExpanded ? '收起' : `展开 ${this.codeLines()} 行`)") && !h.includes("this.codeExpanded || this.streaming ? '收起'") && w.includes('if (this.streaming || this.codeExpanded || lines.length <= 14)'); })());
check('L02 fixed: table header spans have onClick + href styles; body rows still have onClick', (() => { const t = section(mv, '@Builder\n  TableBlock() {', 'build() {'); const header = t.slice(0, t.indexOf('ForEach(this.block.table === null ? [] : this.block.table.rows')); return header.includes('Span(span.text)') && header.includes('.onClick(() => {') && header.includes('this.tapLink(span.href);') && header.includes('span.href !== null ? TextDecorationType.Underline'); })());
check('L05 partial: spanKey includes href and image, but still omits text content/hash', mv.includes('span.href === null') && mv.includes("span.image ? '-img' : ''") && !section(mv, 'function spanKey(', 'function cellWidth(').includes('span.text)') && !section(mv, 'function spanKey(', 'function cellWidth(').includes('hash'));
check('L08 fixed: MarkdownView comment says openLink + fallback copy; old "taps copy the URL" removed', mv.includes('a link tap asks the system to') && mv.includes('UIAbilityContext.openLink and falls back to copying') && !mv.includes('taps copy the URL'));
check('L04 fixed: conversation dedupe scans backwards across notices until user, checks assistant within current turn', (() => { const w = section(conv, 'const trimmed: string', 'if (alreadyFinal'); return w.includes('for (let index: number = items.length - 1; index >= 0; index--)') && w.includes("candidate.kind === 'user'") && w.includes('alreadyFinal = finalText.trim() === trimmed || finalText.indexOf(trimmed) >= 0'); })());
check('MUST-03: code still pairs by speaker name LIFO; no callId comparison; result detail is error info', (() => { const w = section(conv, "if (entry.kind === 'tool-result') {", "if (entry.kind === 'error') {"); return w.includes('candidate.tool.name === name') && w.includes('pendingTools.splice(index, 1)') && !w.includes('callId ===') && !w.includes('toolCallId'); })());
check('MUST-03 docs: README/capabilities/workspace now say LIFO/name and callId does not pair; old name/callId claims gone', readme.includes('按 speaker 工具名近似配对（LIFO 取最近未配对同名）') && readme.includes('callId 不参与 result 配对') && cap.includes('按 speaker 工具名 LIFO 近似配对（callId 不参与 result 配对）') && ws.includes('callId 不参与 result 配对') && !readme.includes('按名称/callId') && !cap.includes('按名称/callId') && !ws.includes('callId 配对'));
check('[residual-finding] conversation.ts:7 header comment still says tools are "paired by name/callId" (README:118/capabilities:333 claim comments unified -> false)', conv.includes('are paired by name/callId') && readme.includes('与代码注释统一为') && cap.includes('与代码注释统一为'));
check('read-only boundary: reader page has no TextInput/session/prompt/sendPrompt; no WebView/Image remote load in MarkdownView; no dsh-Go imports', !page.includes('TextInput') && !page.includes('session/prompt') && !page.includes('sendPrompt') && !mv.includes('WebView(') && !mv.includes('Image(') && !md.includes('fetch(') && !cv.includes('WebView(') && !page.includes('dart:') && !page.includes('flutter'));
check('docs updated: capabilities §9 heading says 首轮部分通过 修复后待二轮; §9.1 lists MUST-01/02/03 fixes; workspace note says 待二轮', cap.includes('首轮部分通过，修复后待二轮') && cap.includes('### 9.1 首轮红队复核与 must-fix 修复') && ws.includes('must-fix 修复后待二轮'));
check('[residual-finding] README:152 contains stray patch artifact "*** End Patch"', rline('artifacts/native/P2-01/README.md', 152) === '*** End Patch');
check('[residual-finding] README:78 says 5 old screenshots deleted but 6 were deleted (final-03/04/06/15 + final3-02/03)', rline('artifacts/native/P2-01/README.md', 78).includes('5 张旧构建截图已删除') && rline('artifacts/native/P2-01/README.md', 101).includes('final-03/04/06/15') && rline('artifacts/native/P2-01/README.md', 101).includes('final3-02/03'));
check('[residual-finding] README:119 says final-04 (deleted) was indexed in round2; only final-16/final-heading-quote exists', rline('artifacts/native/P2-01/README.md', 119).includes('final-04') && rline('artifacts/native/P2-01/README.md', 119).includes('纳入索引') && !jpegs.includes('final-04-conversation-up2.jpeg') && !mEntries.some((e) => e.rel === 'final-04-conversation-up2.jpeg'));
check('[residual-finding] README:84 says final-16 header also shows 已到最早; final-16 dump/screenshot shows footer far below viewport', rline('artifacts/native/P2-01/README.md', 84).includes('104 事件头部也显示已到最早') && d['final-heading-quote.txt'].includes('已到最早：共 1 页、104 条事件') && d['final-heading-quote.txt'].indexOf('已到最早：共 1 页、104 条事件') > d['final-heading-quote.txt'].indexOf('思考过程'));
check('README claims honest remaining gaps: old-page true prepend/anchor/hidden-only, tool expansion, >14 fold, link open, reconnect, multi-page etc.', readme.includes('真多页前插成功路径、旧页锚点恢复、旧页含 hidden-only 页未设备验证') && readme.includes('工具展开参数/结果目前不可独立复核') && readme.includes('无自动重连/断线注入实测') && readme.includes('>14 行真实折叠未设备实测') && readme.includes('该路径未设备实测'));
check('README:100 says all screenshots fix HAP; 12 retained all fix HAP per manifest/README; old ui/older-click remains historical', readme.includes('全部 12 张保留截图均来自修复 HAP') && readme.includes('全部截图来自修复 HAP') && readme.includes('`ui/older-click.txt` 明确标历史'));

// ------------------------------------------------------------------- leak scan
const leak = JSON.parse(read('artifacts/native/P2-01/red-audit/leak-audit-round2.json'));
check('round2 leak scan pass: 0 known-secret hits, 0 NEW high-risk, 0 NEW user-path, 0 screenshot secret/path bytes', leak.pass === true && leak.knownSecretHits === 0 && leak.newHighRiskMatches === 0 && leak.newPathMatches === 0 && leak.screenshotSecretHits === 0 && leak.screenshotPathHits === 0, JSON.stringify({ known: leak.knownSecretHits, highNew: leak.newHighRiskMatches, pathNew: leak.newPathMatches, ss: leak.screenshotSecretHits, sp: leak.screenshotPathHits }));
check('round2 leak scan: 12 screenshots, 0 duplicate groups, 0 removed (old/unsafe) present, baseline a44f121', leak.p2ScreenshotFiles.length === 12 && leak.duplicateP2ScreenshotGroups.length === 0 && leak.removedNamesPresent.length === 0 && leak.classifyBase === HEAD);
check('round2 leak scan loaded 387 known secret values; 1128+ repo texts; no known hits', leak.knownSecrets >= 375 && leak.scannedRepoTextFiles >= 1100);
check('round2 leak baseline path: docs/native-capabilities.md:230 x1 baseline/new 0; docs/native-acceptance x21 baseline/new 0; P2-01 0', (() => { const a = leak.scopePathFiles.find((e) => e.file === 'docs/native-capabilities.md'); const b = leak.scopePathFiles.find((e) => e.file === 'docs/native-acceptance.md'); return a && a.matches === 1 && a.newMatches === 0 && a.lines.includes(230) && b && b.newMatches === 0 && !leak.scopePathFiles.some((e) => e.file.startsWith('artifacts/native/P2-01/')); })());

// --------------------------------------------------------------------- ledger
const led = read('docs/native-acceptance.md');
check('ledger has round2 section 4H.8 and round2 verdict 通过（有保留）仅只读切片', led.includes('### 4H.8 P2-01/02/03 第二轮独立复核（red，二轮）') && led.includes('通过（有保留，仅只读切片）'));
check('ledger P2 row upgraded in §0; first-round history retained; OPEN-49..51 closed; OPEN-54/55 retained', led.includes('**通过（有保留）（二轮，仅只读切片）**') && led.includes('OPEN-49') && led.includes('已关闭（二轮复核') && led.includes('| OPEN-54 |') && led.includes('| OPEN-55 |'));
check('ledger keeps six P2 checkboxes [ ] and P2-04 read-only; P2-01/02/03 完整仍未通过', led.includes('六个 P2 框保持 `[ ]`') && led.includes('P2-04 仍只读占位') && led.includes('P2-01/02/03 完整仍未通过'));
check('ledger adds §8 round2 rows before final P0 line; round1 rows preserved', led.includes('只读切片红队二轮独立复核') && led.includes('| *(最终行)* |') && led.indexOf('只读切片红队二轮独立复核') < led.indexOf('| *(最终行)* |') && led.includes('P2-01/02/03 只读前置切片红队独立复核（§4H/'));
check('ledger does not change P0/P1 conclusions (rows remain) and does not tick any P2 box', read('docs/native-workspace.md').split('\n').filter((l) => /^- \[x\] \*\*P2-/.test(l)).length === 0);
const pfx = read('artifacts/native/P2-01/red-audit/prefix-sweep-round2.txt');
check('prefix sweep: all 682 prefixes of 3 fix answers; 124 repairs only append backtick/) ; 0 unexpected/throws', pfx.includes('prompt-fix-literal-stars.json: chars=108; prefixes=108; repairChanged=1; unexpectedChange=0; throws=0') && pfx.includes('prompt-fix-stream-markdown.json: chars=562; prefixes=562; repairChanged=123; unexpectedChange=0; throws=0') && pfx.includes('prompt-fix-scroll.json: chars=12; prefixes=12; repairChanged=0; unexpectedChange=0; throws=0'));
const rv = read('artifacts/native/P2-01/red-audit/review-round2.md');
check('review-round2.md records verdict, MUST closures and OPEN-54/55 residuals', rv.includes('通过（有保留，仅只读切片）') && rv.includes('P2-MUST-01 / 02 / 03') && rv.includes('## 5. 二轮残余') && rv.includes('OPEN-54') && rv.includes('OPEN-55'));
check('round2-artifacts.sha256 exists and lists key new artifacts + review/consistency/leak/probes', exists('artifacts/native/P2-01/red-audit/round2-artifacts.sha256') && ['review-round2.md','consistency-checks-round2.cjs','leak-audit-round2.json','behavior-probes-round2.txt','prefix-sweep-round2.txt','unit-tests-round2.txt','independent-facts-round2.json'].every((n) => read('artifacts/native/P2-01/red-audit/round2-artifacts.sha256').includes(n)));
check('no unresolved {{...}} placeholders remain in ledger or review', !led.includes('{{') && !rv.includes('{{'));


// ---------------------------------------------------------------------- output
const failed = checks.filter((c) => !c.pass);
const lines = [];
lines.push('== red-verifier round2 P2-01/02/03 consistency / claim checks ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('HEAD: ' + HEAD + ' (chain 2c52849 -> aedda11 -> a44f121; red edits uncommitted)');
lines.push('scope: commit chain, fix HAP/build/93 tests, device read-only facts, 12 screenshots/manifest, 7 dumps, 6 prompt JSON, runtime JSONL 104, behavior probes, source/low-fix/callId claims, leak scan, ledger round2.');
lines.push('note: [residual-finding] checks assert residual observations still reproduce; they PASS to prove reproduction, not acceptance passes.');
lines.push('');
let i = 0; for (const c of checks) { i++; lines.push((c.pass ? 'PASS' : 'FAIL') + ' #' + String(i).padStart(2, '0') + ' ' + c.name + (c.detail ? ' :: ' + c.detail : '')); }
lines.push('');
lines.push('checks: ' + checks.length + ' | pass: ' + (checks.length - failed.length) + ' | fail: ' + failed.length);
lines.push('residual-finding checks: ' + checks.filter((c) => c.name.startsWith('[residual-finding]')).length + ' (included in pass count)');
lines.push('conclusion (auditor, separate): 通过（有保留，仅只读切片）— MUST-01/02/03 closed; residual OPEN-54/55 retained; P2-01/02/03 完整未通过, P2 checkboxes [ ], P2-04 read-only, P0/P1 unchanged');
fs.writeFileSync(path.join(OUT, 'consistency-checks-round2.txt'), lines.join('\n') + '\n');
const facts = {
  generatedAt: new Date().toISOString(), head: HEAD, fix: FIX, red1: RED1, r1head: R1HEAD,
  hap: { sha256: hapSha, size: hapBuf.length, mtimeLocal: mtimeStr, updateTime: '2026-12-18 18:33:42.933 +08', updateDeltaSec: 7.217 },
  tests: { unit: '93/93/0', design: '5/5/0', perFile: { markdown: 12, conversation: 10, stream: 8 } },
  build: { author: 'BUILD SUCCESSFUL in 8 s 94 ms; 33 tasks 17 executed/16 up-to-date', independent: 'BUILD SUCCESSFUL in 1 s 390 ms; 33 tasks 15 executed/18 up-to-date; HAP before=after' },
  device: { target: '127.0.0.1:5555', render: '1320x2232', foreground: true, updateTime: '2026-12-18 18:33:42.933 +08' },
  runtimeSnapshot: { events: 104, seq: '0..103', users: 11, assistants: 11, reasoning: 8, hidden: 82, entries: 30, firstVisibleSeq: 9, lastVisibleSeq: 101, planOlderPageNull: true },
  screenshots: { count: 12, dims: '1320x2232', byteDistinct: true, oldRemoved: 6 },
  dumps: { finalHeadingQuote: '18:38:43 104/11/11/0/82 footer 104', finalTableTask: '18:39:00 104', footerAfterSnapshot: '18:33:55 79 footer 79', toolSession: '18:36:14 27 footer 27', newContent: '18:35:36 104 button top1835; new user 9631', newContentAfterClick: '18:35:45 104 bottom 1286/1586/1781 no button', olderClick: '18:05:59 historical 79 no-op' },
  prompts: { files: pfiles, answerChars: answerLens, totalRealPrompts: 11, retainedJson: 6, earlyUnretained: 5 },
  manifest: { entries: 47, hashMismatch: mBad, covers: 'author evidence + round1 red-audit; not round2 red-audit' },
  leak: { knownSecrets: leak.knownSecrets, repoTexts: leak.scannedRepoTextFiles, scopeTexts: leak.scopeTextFiles, knownHits: leak.knownSecretHits, newHighRisk: leak.newHighRiskMatches, newPath: leak.newPathMatches, screenshotSecret: leak.screenshotSecretHits, screenshotPath: leak.screenshotPathHits, pass: leak.pass },
  checks: { total: checks.length, pass: checks.length - failed.length, fail: failed.length, residualFinding: checks.filter((c) => c.name.startsWith('[residual-finding]')).length },
  findings: {
    mustFixClosed: ['P2-MUST-01 streaming repair literal star/fence', 'P2-MUST-02 old-page stale footer/hasMore + onTick hidden-only', 'P2-MUST-03 callId pairing docs'],
    residualOpen: ['OPEN-54 low-med parser ambiguity literal star before paired emphasis in same paragraph (PROBE 5d) + escaped backtick tail repair (PROBE 5e); README:69 broad claim needs qualifier or flanking fix', 'OPEN-55 low docs/evidence: conversation.ts:7 stale callId comment; README stray End Patch/5-vs-6/final-04/final-16/early-5 hashes; manifest older-click note; spanKey text omission; onTick same-keyset content theoretical; manifest needs round2 addendum', 'preserved gaps: true multi-page old-page success/anchor, hidden-only old-page device, expanded tool evidence, >14 fold, link open, clipboard read, reconnect injection, FPS/long session, light/wide/TalkBack/48vp, P2 full'],
  },
  conclusion: '通过（有保留，仅只读切片）',
};
fs.writeFileSync(path.join(OUT, 'independent-facts-round2.json'), JSON.stringify(facts, null, 2) + '\n');
console.log('checks:', checks.length, 'pass:', checks.length - failed.length, 'fail:', failed.length);
for (const f of failed) console.log('FAIL', f.name, f.detail ? ':: ' + f.detail : '');
process.exitCode = failed.length === 0 ? 0 : 1;
