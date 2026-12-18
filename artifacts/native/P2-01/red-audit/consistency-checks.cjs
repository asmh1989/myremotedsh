// red-verifier: independent P2-01/02/03 consistency/claim checks.
// Reads git/evidence/source/dumps; no network, no Host RPC, no UI/device input.
// Outputs consistency-checks.txt and consistency-checks.json. Exit 0 iff every
// check passes. Defect-reproduction checks are assertions that the audited
// code still exhibits the listed finding at this HEAD; they are labelled
// [finding-repro], not acceptance passes.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const ROOT = process.cwd();
const OUT = path.join(ROOT, 'artifacts/native/P2-01/red-audit');
const P2 = path.join(ROOT, 'artifacts/native/P2-01');
const checks = [];
function check(name, cond, detail) { checks.push({ name, pass: !!cond, detail: detail === undefined ? '' : String(detail) }); }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function exists(rel) { return fs.existsSync(path.join(ROOT, rel)); }
function sha256(rel) { return crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex'); }
function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}
function section(text, from, to) {
  const a = text.indexOf(from); if (a < 0) return '';
  const b = to === undefined ? text.length : text.indexOf(to, a + from.length);
  return text.slice(a, b < 0 ? text.length : b);
}
function lineOf(text, needle) { return text.split('\n').findIndex((l) => l.includes(needle)) + 1; }
function readmeLine(rel, n) { return read(rel).split(/\r?\n/)[n - 1] || ''; }

const HEAD = git(['rev-parse', 'HEAD']).trim();
const FEAT = '7c5cb82e629fd11152ad6b50b678094f8d742051';
const DOCS = '4b067eee9b930dc807d220fece4c42d1aba1172a';
const BASE = '5ed935796c125679588a2bda5d4464b0658a1d34';

// ------------------------------------------------------------ repo/commit facts
check('repo HEAD is docs commit 4b067ee', HEAD === DOCS, HEAD);
check('feat commit 7c5cb82 exists and parent is P1 close 5ed9357', git(['rev-parse', FEAT + '^']).trim() === BASE);
check('docs commit 4b067ee parent is feat 7c5cb82', git(['rev-parse', DOCS + '^']).trim() === FEAT);
const featStat = git(['show', '--numstat', '--format=', FEAT]).trim().split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
const docsStat = git(['show', '--numstat', '--format=', DOCS]).trim().split(/\r?\n/).filter(Boolean);
check('feat 9 files +2826/-101', featStat.length === 9 && featStat.reduce((s, r) => s + Number(r[0]), 0) === 2826 && featStat.reduce((s, r) => s + Number(r[1]), 0) === 101, featStat.length + ' files');
const docsAdd = docsStat.reduce((s, l) => s + (l.startsWith('-\t') ? 0 : Number(l.split('\t')[0])), 0);
const docsDel = docsStat.reduce((s, l) => s + (l.startsWith('-\t') ? 0 : Number(l.split('\t')[1])), 0);
check('docs 26 files +1326/-0 (13 binary screenshots)', docsStat.length === 26 && docsAdd === 1326 && docsDel === 0 && docsStat.filter((l) => l.startsWith('-\t')).length === 13, docsStat.length + ' files / +' + docsAdd + '/-' + docsDel);
check('feat changed only the expected 9 source/test paths', featStat.map((r) => r[2]).sort().join('|') === [
  'app/entry/src/main/ets/components/ConversationView.ets',
  'app/entry/src/main/ets/components/MarkdownView.ets',
  'app/entry/src/main/ets/core/markdown/markdown.ts',
  'app/entry/src/main/ets/core/protocol/conversation.ts',
  'app/entry/src/main/ets/core/protocol/stream.ts',
  'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
  'tests/unit/conversation.test.ts', 'tests/unit/markdown.test.ts', 'tests/unit/stream.test.ts',
].sort().join('|'));
const diffNames = git(['diff', '--name-only']).trim().split(/\r?\n/).filter(Boolean);
check('working tree tracked diff is only docs/native-acceptance.md', diffNames.length === 1 && diffNames[0] === 'docs/native-acceptance.md', JSON.stringify(diffNames));
const statusLines = git(['status', '--porcelain', '--untracked-files=normal']).trim().split(/\r?\n/).filter(Boolean);
check('untracked work is only artifacts/native/P2-01/red-audit/', statusLines.length === 2 && statusLines[0].trim() === 'M docs/native-acceptance.md' && statusLines[1].trim() === '?? artifacts/native/P2-01/red-audit/', JSON.stringify(statusLines));
check('author code/evidence untouched by red (no diff under app/ or P2-01 outside red-audit)',
  git(['diff', '--name-only', '--', 'app', 'tests', 'docs/native-capabilities.md', 'docs/native-workspace.md', 'artifacts/native/P2-01']).trim() === '' &&
  !git(['status', '--porcelain', '--', 'artifacts/native/P2-01/README.md']).trim());
check('P0/P1 acceptance conclusions unchanged by feat/docs commits (no docs/native-acceptance diff before red)',
  git(['diff', BASE, DOCS, '--', 'docs/native-acceptance.md']).trim() === '');
check('P2 workspace checkboxes still [ ] (6 unchecked, 0 checked)', (() => {
  const w = read('docs/native-workspace.md');
  return (w.match(/^- \[ \] \*\*P2-0[1-6]/gm) || []).length === 6 && (w.match(/^- \[x\] \*\*P2-0/m) || []).length === 0;
})());
check('capabilities §9 still says P2 awaiting red / does not mark complete',
  read('docs/native-capabilities.md').includes('## 9. P2-01/02/03 只读前置切片：原生对话阅读器（2026-12-18，待红队复核）') &&
  read('docs/native-capabilities.md').includes('不把 P2 勾为完成'));

// ------------------------------------------------------------- HAP/build/tests
const hapRel = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const hapBuf = fs.readFileSync(path.join(ROOT, hapRel));
const hapSha = crypto.createHash('sha256').update(hapBuf).digest('hex');
const hapStat = fs.statSync(path.join(ROOT, hapRel));
const hapFacts = read('artifacts/native/P2-01/hap-facts.txt');
check('HAP sha256 434669b8… matches hap-facts and README', hapSha === '434669b8545336db6b0f919acaa0c6e6fb7f45c1fa1e5f5e496d3b0eae7d1792' && hapFacts.includes(hapSha) && read('artifacts/native/P2-01/README.md').includes(hapSha));
check('HAP size 3,016,703 B matches hap-facts/build', hapBuf.length === 3016703 && hapFacts.includes('3016703') && read('artifacts/native/P2-01/build.txt').includes('3,016,703 bytes'));
const localMtime = new Date(hapStat.mtimeMs);
const pad = (n, w = 2) => String(n).padStart(w, '0');
const mtimeStr = `${localMtime.getFullYear()}-${pad(localMtime.getMonth() + 1)}-${pad(localMtime.getDate())} ${pad(localMtime.getHours())}:${pad(localMtime.getMinutes())}:${pad(localMtime.getSeconds())}.${pad(localMtime.getMilliseconds(), 3)}`;
check('HAP mtime 2026-12-18 18:00:13.526 matches facts/README', mtimeStr === '2026-12-18 18:00:13.526' && hapFacts.includes('18:00:13.526') && read('artifacts/native/P2-01/README.md').includes('18:00:13.526'), mtimeStr);
const buildCheckSummary = read('artifacts/native/P2-01/red-audit/build-check-summary.txt');
check('independent build exit 0 / SUCCESS and HAP unchanged', buildCheckSummary.includes('HAP unchanged: true') && read('artifacts/native/P2-01/red-audit/build-check.txt').includes('BUILD SUCCESSFUL') && read('artifacts/native/P2-01/build.txt').includes('BUILD SUCCESSFUL in 7 s 635 ms'));
const ourUnit = read('artifacts/native/P2-01/red-audit/unit-tests.txt');
const ourDesign = read('artifacts/native/P2-01/red-audit/design-tests.txt');
const authorUnit = read('artifacts/native/P2-01/unit-tests.txt');
const tailCount = (t, k) => Number((t.match(new RegExp('ℹ ' + k + ' (\\d+)')) || [])[1]);
check('independent unit 91 pass / 0 fail', tailCount(ourUnit, 'tests') === 91 && tailCount(ourUnit, 'pass') === 91 && tailCount(ourUnit, 'fail') === 0);
check('independent design 5 pass / 0 fail', tailCount(ourDesign, 'tests') === 5 && tailCount(ourDesign, 'pass') === 5 && tailCount(ourDesign, 'fail') === 0);
check('author unit-tests.txt 91/91/0 and README states 91', tailCount(authorUnit, 'tests') === 91 && tailCount(authorUnit, 'pass') === 91 && tailCount(authorUnit, 'fail') === 0 && read('artifacts/native/P2-01/README.md').includes('91 pass / 0 fail'));
check('author build.txt final HAP line is 3,016,703 B / 18:00:13', read('artifacts/native/P2-01/build.txt').includes('3,016,703 bytes, 2026/12/18 18:00:13'));
check('author build warnings exist as README describes', /MarkdownView\.ets:126:43[\s\S]{0,120}Function may throw/.test(read('artifacts/native/P2-01/build.txt')) && /MarkdownView\.ets:146:23[\s\S]{0,80}'getContext' has been deprecated/.test(read('artifacts/native/P2-01/build.txt')) && /ConversationView\.ets:284:43[\s\S]{0,80}Function may throw/.test(read('artifacts/native/P2-01/build.txt')) && read('artifacts/native/P2-01/build.txt').includes("'animateTo' has been deprecated"));

// ------------------------------------------------------------ device read-only
const dev = read('artifacts/native/P2-01/red-audit/device-facts.txt');
check('device read-only: target 127.0.0.1:5555 only', dev.includes('127.0.0.1:5555') && dev.split('\n').filter((l) => l.includes('127.0.0.1:5555')).length >= 2 && !dev.includes('5557'));
check('device read-only: 440x744 vp, density 3', /VirtualWidth:\s+440/.test(dev) && /VirtualHeight:\s+744/.test(dev) && /Density:\s+3/.test(dev));
check('device read-only: target app foreground', dev.includes('com.asmh1989.dshremote:entry:EntryAbility') && dev.includes('#FOREGROUND'));
check('device read-only: updateTime 18:00:21.956 is 8.43 s after HAP mtime', dev.includes('2026-12-18 18:00:21.956') && dev.includes('8.43s after final HAP mtime 18:00:13.526'));
check('device read-only: debug 0.1.0', dev.includes('versionName=0.1.0') && dev.includes('debug=true'));

// ---------------------------------------------------------------- screenshots
const jpegs = fs.readdirSync(P2).filter((n) => n.endsWith('.jpeg')).sort();
function jpegDims(p) {
  const b = fs.readFileSync(p); let i = 2;
  while (i < b.length - 1) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xc3) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    if (m >= 0xd0 && m <= 0xd9) { i += 2; continue; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
const dims = jpegs.map((n) => jpegDims(path.join(P2, n)));
const jpegHashes = jpegs.map((n) => sha256('artifacts/native/P2-01/' + n));
check('13 retained screenshots, all 1320x2232 (440x744 @3x)', jpegs.length === 13 && dims.every((d) => d && d.w === 1320 && d.h === 2232));
check('13 screenshots are byte-distinct', new Set(jpegHashes).size === 13);
check('deleted unsafe screenshots absent from working tree', !['16-tool-expanded.jpeg', '17-copy-code-toast.jpeg', '18-copy-code-toast.jpeg', 'final-17-older-click.jpeg', 'final-16-static-up.jpeg'].some((n) => exists('artifacts/native/P2-01/' + n)));
const treeNames = git(['ls-tree', '-r', '--name-only', DOCS, '--', 'artifacts/native/P2-01']).split(/\r?\n/).filter(Boolean);
check('deleted unsafe screenshots absent from committed P2-01 tree', !treeNames.some((n) => /16-tool-expanded|17-copy-code-toast|18-copy-code-toast|final-17-older-click|final-16-static-up/.test(n)) && treeNames.filter((n) => n.endsWith('.jpeg')).length === 13);
check('screenshot final-01..08 / final3-02,03 / final-14..16 all present', ['final-01-list.jpeg', 'final-02-conversation-bottom.jpeg', 'final-03-conversation-up1.jpeg', 'final-04-conversation-up2.jpeg', 'final-05-new-content-button.jpeg', 'final-06-after-stream-complete.jpeg', 'final-07-tool-session.jpeg', 'final-08-copy-toast.jpeg', 'final3-02.jpeg', 'final3-03.jpeg', 'final-14-static-up.jpeg', 'final-15-static-up.jpeg', 'final-16-heading-quote.jpeg'].every((n) => jpegs.includes(n)));
check('README references all key screenshots (some only via wildcard/index line)', read('artifacts/native/P2-01/README.md').includes('final-16-heading-quote.jpeg') && read('artifacts/native/P2-01/README.md').includes('final-15-static-up.jpeg') && read('artifacts/native/P2-01/README.md').includes('final-14-static-up.jpeg') && read('artifacts/native/P2-01/README.md').includes('final3-02'));

// ----------------------------------------------------------------------- dumps
const oldDump = read('artifacts/native/P2-01/ui/older-click.txt');
const headingDump = read('artifacts/native/P2-01/ui/final-heading-quote.txt');
const hdr = '事件 79 · 用户 8 · 助手 8 · 工具 0 · 隐藏 63';
check('both dumps: 79 events / 8 users / 8 assistants / 0 tools / 63 hidden', oldDump.includes(hdr) && headingDump.includes(hdr));
check('both dumps: page 1', oldDump.includes('第 1 页') && headingDump.includes('第 1 页'));
check('pre-click dump has 加载更早消息 button and 还有更早 footer', headingDump.includes('Text 加载更早消息') && headingDump.includes('还有更早的消息未加载（已加载 79 条事件；第 1 页）。'));
check('post-click dump: 已到最早 footer with same 79 events / 1 page', oldDump.includes('已到最早：共 1 页、79 条事件（隐藏 63 条控制/上下文事件）。'));
check('post-click dump: no 加载更早消息 button / no older-page error text', !oldDump.includes('Text 加载更早消息') && !oldDump.includes('加载更早消息失败') && !oldDump.includes('没有取得更早的消息') && !oldDump.includes('更早的消息与已加载窗口'));
check('post-click dump: no event/page increment (still 79 / page 1)', !oldDump.includes('事件 80') && !oldDump.includes('第 2 页'));
const g1 = headingDump.match(/\*\*Generated\*\*: ([^\n]+)/); const g2 = oldDump.match(/\*\*Generated\*\*: ([^\n]+)/);
check('dump timestamps: 18:05:27 before 18:05:59 (same 18:05 session)', !!g1 && !!g2 && g1[1].trim() === '2026-12-18 18:05:27' && g2[1].trim() === '2026-12-18 18:05:59');
check('heading dump contains h2/h3/quote/list text nodes', headingDump.includes('原生对话阅读器自检') && headingDump.includes('排版元素核对') && headingDump.includes('思考过程') && headingDump.includes('复制 Markdown'));
check('README older-page entry text matches actual no-op (line 94/95)', readmeLine('artifacts/native/P2-01/README.md', 94).includes('无更早页时安全停止') && readmeLine('artifacts/native/P2-01/README.md', 95).includes('未在设备上验证真正 older 页前插'));
check('[finding-repro] README line 69 claims auto-follow was not pulled by 旧页加载 while line 95 says prepend untested', readmeLine('artifacts/native/P2-01/README.md', 69).includes('旧页加载') && readmeLine('artifacts/native/P2-01/README.md', 69).includes('最终 HAP 实测') && readmeLine('artifacts/native/P2-01/README.md', 95).includes('未在设备上验证真正 older 页前插'));
check('[finding-repro] ui/ lacks the dump coordinates cited by README line 92 (7178 / id:264 / 1835)', read('artifacts/native/P2-01/README.md').includes('top 7178') && read('artifacts/native/P2-01/README.md').includes('id:264') && !oldDump.includes('7178') && !headingDump.includes('7178') && !oldDump.includes('id:264') && !headingDump.includes('id:264'));

// --------------------------------------------------------------------- prompts
function parseJson(rel) { return JSON.parse(read(rel)); }
const promptFiles = ['prompt-rich.json', 'prompt-final-scroll.json', 'prompt-final-stream3.json'];
const pj = {};
for (const f of promptFiles) pj[f] = parseJson('artifacts/native/P2-01/prompts/' + f);
let promptFactsOk = true; let promptDetail = [];
for (const f of promptFiles) {
  const j = pj[f];
  const atexts = j.assistantMessages.map((m) => m.text);
  const joined = atexts.join('\n\n');
  const textSha = crypto.createHash('sha256').update(j.text).digest('hex');
  const joinedSha = crypto.createHash('sha256').update(joined).digest('hex');
  const range = j.newEventSeqRange;
  const ok = j.origin === 'http://2.0.1.2:3092' && j.sessionId === 'session-cd93f221-697e-4115-b83d-986506a8bf80' && j.completed === true && j.error === null && j.timedOut === false && j.text.length === j.textLength && textSha === j.textSha256 && joinedSha === j.assistantTextJoinedSha256 && atexts.length === 1 && range[1] - range[0] + 1 === j.newEventCount && j.baselineCursor + 1 === range[0] && j.baselineEventCount === j.baselineCursor + 1 && j.baselineEventCount + j.newEventCount === range[1] + 1 && j.userMessageSeq >= range[0] && j.userMessageSeq <= range[1] && j.assistantMessageSeq >= range[0] && j.assistantMessageSeq <= range[1] && j.stateAfter.cursor === range[1];
  if (!ok) { promptFactsOk = false; promptDetail.push(f); }
}
check('3 prompt JSONs: origin/session/completion/hash/seq/time fields internally consistent', promptFactsOk, promptDetail.join(','));
check('prompt answers lengths: rich=725, scroll=11, stream3=1388 chars; hashes match', pj['prompt-rich.json'].assistantMessages[0].text.length === 725 && pj['prompt-final-scroll.json'].assistantMessages[0].text.length === 11 && pj['prompt-final-stream3.json'].assistantMessages[0].text.length === 1388);
check('final prompt closes at seq 78 / 79 events (71 baseline + 8)', pj['prompt-final-stream3.json'].baselineEventCount === 71 && pj['prompt-final-stream3.json'].newEventSeqRange.join(',') === '71,78' && pj['prompt-final-stream3.json'].stateAfter.cursor === 78);
check('scroll prompt baseline 54 -> 62 events (matches final-05 62)', pj['prompt-final-scroll.json'].baselineEventCount === 54 && pj['prompt-final-stream3.json'].baselineCursor === 70 && pj['prompt-final-scroll.json'].baselineEventCount + pj['prompt-final-scroll.json'].newEventCount === 62);
check('Prompt JSONs retain only 3 of 8 prompts (README states only selected 3 retained)', promptFiles.length === 3 && read('artifacts/native/P2-01/README.md').includes('仅保留选用的 3 个 JSON') && read('artifacts/native/P2-01/README.md').includes('共 8 次真实 prompt'));

// ------------------------------------------------------------ runtime snapshot
const rts = read('artifacts/native/P2-01/red-audit/runtime-session-facts.txt');
check('runtime JSONL read-only snapshot: 79 events seq 0..78 contiguous', rts.includes('1 header + 79 events') && rts.includes('event seq: 0..78; contiguous=true'));
check('runtime extractHistoryView counts = 79/8/8/hidden 63, 22 entries', rts.includes('"events":79,"user":8,"assistant":8') && rts.includes('"hiddenEvents":63') && rts.includes('extractHistoryView entries: 22; first visible seq=9; last visible seq=76'));
check('runtime records[0].seq=0 => planOlderPage returns null (old-page click no-op root cause)', rts.includes('planOlderPage(throughSeq=78, records, hasMore=true, maxMessages=6) -> null') && rts.includes('records[0].seq=0'));

// ---------------------------------------------------------- source static facts
const cv = read('app/entry/src/main/ets/components/ConversationView.ets');
const mv = read('app/entry/src/main/ets/components/MarkdownView.ets');
const md = read('app/entry/src/main/ets/core/markdown/markdown.ts');
const conv = read('app/entry/src/main/ets/core/protocol/conversation.ts');
const page = read('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets');
const stream = read('app/entry/src/main/ets/core/protocol/stream.ts');
const hist = read('app/entry/src/main/ets/core/protocol/history.ts');
function nlines(s) { return s.replace(/\n$/, '').split('\n').length; }
check('source line counts match README table (544/428/815/327/2401)', nlines(cv) === 544 && nlines(mv) === 428 && nlines(md) === 815 && nlines(conv) === 327 && nlines(page) === 2401, [nlines(cv), nlines(mv), nlines(md), nlines(conv), nlines(page)].join('/'));
check('page: 45ms flush constant + setTimeout uses it', page.includes('const LIVE_FLUSH_MS: number = 45;') && page.includes('}, LIVE_FLUSH_MS);'));
check('page: read-only follow request (activate true, assistantStream true, no maxMessages in request)', (() => { const w = section(page, 'const request: ConvFollowRequest', 'const args: ConvFollowArgs'); return w.includes('activate: true') && w.includes('assistantStream: true') && !w.includes('maxMessages'); })());
check('page: follow open uses session/follow', page.includes("buildMuxOpen(this.convFollowId, 'session/follow', args)"));
check('page: no TextInput / session/prompt / sendPrompt in reader page', !page.includes('TextInput') && !page.includes('session/prompt') && !page.includes('sendPrompt'));
check('page: README composer placeholder remains read-only', page.includes('只读预览') && page.includes('P2-04'));
check('page: flush merges follow records into historyRecords and applies HistoryView, but never updates historyHasMore/historyPages', (() => { const w = section(page, 'private flushConversationNow(): void {', 'private handleConversationFrame('); return w.includes('this.historyRecords = merged;') && w.includes('this.applyHistoryView(extractHistoryView(merged));') && !w.includes('historyHasMore') && !w.includes('historyPages'); })());
check('[finding-repro] old-page early return before network/tick: planOlderPage null => hasMore=false; return', (() => { const w = section(page, 'private loadOlderHistory(): void {', 'const token: number = this.historyToken;\n    const sessionId'); return w.includes('if (request === null) {') && w.includes('this.historyHasMore = false;') && w.includes('return;') && !w.includes('convTick'); })());
check('page: convTick increments exactly twice (flush + older page merge), not on plan-null return', (page.match(/this\.convTick \+= 1;/g) || []).length === 2 && page.indexOf('this.convTick += 1;') < page.indexOf('private handleConversationFrame(') && section(page, 'const merged = mergeOlderRecords', 'private stepValue(').includes('this.convTick += 1;'));
check('page: HISTORY_PAGE_SIZE=6 initial request maxMessages; follow snapshot has no maxMessages cap', page.includes('const HISTORY_PAGE_SIZE: number = 6;') && page.includes('maxMessages: HISTORY_PAGE_SIZE,') && section(page, 'private startConversationFollow(', 'private scheduleConversationFlush(').indexOf('maxMessages') < 0);
check('history.ts planOlderPage returns null when records[0].seq <= 0', hist.includes('const minSeq: number = records[0].seq;') && hist.includes('if (minSeq <= 0 || minSeq > throughSeq)') && hist.includes('return null;'));
check('ConversationView onTick: olderPrepended + appended logic; hasNew set when streaming||appended', (() => { const w = section(cv, 'private onTick(propName: string): void {', 'private jumpToBottom(): void {'); return w.includes('const olderPrepended') && w.includes('const appended') && w.includes('if (olderPrepended)') && w.includes('else if (this.streaming || appended)') && w.includes('this.hasNew = true;'); })());
check('[finding-repro] hidden-only older page / hidden live events can set hasNew via appended (no explicit older-load reason per tick)', (() => { const w = section(cv, 'private onTick(propName: string): void {', 'private jumpToBottom(): void {'); return w.includes('this.entries.length >= this.lastCount') && w.includes('first >= this.lastFirstSeq') && w.includes('this.hasNew = true;'); })());
check('ConversationView auto-follow: onWillScroll excludes SCROLLER sources; onScrollStop/isAtEnd restore', cv.includes('onWillScroll(') && cv.includes('scrollSource !== ScrollSource.SCROLLER && scrollSource !== ScrollSource.SCROLLER_ANIMATION') && cv.includes('onScrollStop(') && cv.includes('this.scroller.isAtEnd()'));
check('ConversationView reconnect button shown for lost/error and calls onReconnect', cv.includes("this.liveState === 'lost' || this.liveState === 'error'") && cv.includes("Text('重连')") && cv.includes('this.onReconnect();'));
check('page lifecycle: stop on disappear/showScreen/backToList/auth outcome clears timer + disposes mux', page.includes('aboutToDisappear(): void {') && page.includes('this.stopConversationFollow();') && page.includes('mux.dispose(\'p2-conversation-leave\')') && page.includes('this.historyOlderLoading = false;'));
check('stream.ts: start clears streamedText/streamedReasoning/assistantOutcome; snapshot clears both', (() => { const w = section(stream, "if (frame.kind === 'start') {", "} else if (frame.kind === 'chunk') {"); return w.includes('next.streamedText = \'\';') && w.includes('next.streamedReasoning = \'\';') && w.includes('next.assistantOutcome = \'\';'); })() && section(stream, 'next.headerCwd = snapshot.header.cwd;', 'next.lastValueKind = \'snapshot\';').includes("next.streamedText = '';"));
check('stream.ts: reasoning-delta goes to streamedReasoning; other chunks to streamedText', stream.includes("if (frame.chunkType === 'reasoning-delta') {") && stream.includes('next.streamedReasoning = reasoning;') && stream.includes('next.streamedText = joined;'));
check('stream.ts streamedReasoning is copied in copyFollowState and initialized empty', stream.includes('streamedReasoning: \'\',') && stream.includes('streamedReasoning: state.streamedReasoning,'));
check('conversation.ts: tool result pairing scans pending tools by speaker name; no callId comparison', (() => { const w = section(conv, 'if (entry.kind === \'tool-result\') {', 'if (entry.kind === \'error\') {'); return w.includes('candidate.tool.name === name') && w.includes('pendingTools.splice(index, 1)') && !w.includes('callId ===') && !w.includes('toolCallId'); })());
check('conversation.ts: callId is only stored/copied as data (not used to pair)', conv.split('callId').length >= 5 && !conv.includes('tool.callId ===') && !conv.includes('.callId ==='));
check('[finding-repro] conversation.ts streaming tail dedupe checks only the last visible item (no scan of earlier assistant rows)', (() => { const w = section(conv, 'if (streamingText.trim().length > 0) {', 'return {\n    items,'); return w.includes('const last: ConversationItem | undefined') && w.includes('last.kind === \'assistant\'') && w.includes('finalText.indexOf(trimmed) >= 0'); })());
check('markdown.ts repairStreamingMarkdown: hasUnclosedFence early return; then counts global * / ** parity without excluding fenced code', (() => { const w = section(md, 'export function repairStreamingMarkdown(text: string): string {', 'function countOccurrences('); const after = w.slice(w.indexOf('let out')); return w.includes('hasUnclosedFence(text)') && after.includes('countOccurrences(withoutCode, marker)') && after.includes("const singleStar: string = withoutCode") && !after.includes('Fence') && !after.includes('```'); })());
check('markdown.ts: withoutCode only strips inline backtick spans, not fenced code', section(md, 'export function repairStreamingMarkdown', 'function countOccurrences(').includes("const withoutCode: string = out.replace(/`+[^`\\n]*`+/g, '');"));
check('MarkdownView: CodeBlock streaming bypasses 14-line collapse while label says 收起', (() => { const w = section(mv, 'private displayedCode(): string {', 'private codeTokens(): CodeToken[] {'); const h = section(mv, '@Builder\n  CodeBlock() {', '@Builder\n  QuoteBlock() {'); return w.includes('if (this.streaming || this.codeExpanded || lines.length <= 14)') && h.includes("this.codeExpanded || this.streaming ? '收起'") && h.includes("`展开 ${this.codeLines()} 行`"); })());
check('[finding-repro] MarkdownView table header spans have no onClick; body row spans do', (() => { const t = section(mv, '@Builder\n  TableBlock() {', 'build() {'); const header = t.slice(0, t.indexOf('ForEach(this.block.table === null ? [] : this.block.table.rows')); const rows = t.slice(t.indexOf('ForEach(this.block.table === null ? [] : this.block.table.rows')); return header.includes('Span(span.text)') && !header.includes('.onClick') && rows.includes('.onClick'); })());
check('MarkdownView stale comment says taps copy URL/open deferred while code calls context.openLink', mv.includes('taps copy the URL') && mv.includes('opening an\n * external browser is deferred') && mv.includes('context.openLink(href).catch'));
check('MarkdownView has no WebView/Image remote load; link only via openLink; parser owns sanitizeHref', !mv.includes('WebView(') && !mv.includes('Web({') && !mv.includes('Image(') && mv.includes('context.openLink(href).catch') && !mv.includes('http.get') && !mv.includes('fetch(') && md.includes('export function sanitizeHref(raw: string): string | null'));
check('new reader source has no WebView/JS engine/dsh-Go Dart/Flutter import', ![cv, mv, md, conv, page].some((s) => /import .*WebView|@ohos\.webgl|Web\(\{/.test(s)) && !mv.includes('dsh-Go') && !cv.includes('Flutter'));
check('MarkdownView link/image safety helper is in pure parser; dangerous schemes rejected by tests', md.includes('const SAFE_LINK = /^https?:\\/\\/[^\\s]+$/i;') && md.includes('export function sanitizeHref(raw: string): string | null'));
check('README claims callId pairing in §1/§2-role/§3 while code pairs by name only', readmeLine('artifacts/native/P2-01/README.md', 8).includes('callId') && readmeLine('artifacts/native/P2-01/README.md', 32).includes('callId') && readmeLine('artifacts/native/P2-01/README.md', 48).includes('callId') && read('docs/native-capabilities.md').split('\n')[314].includes('callId') && read('docs/native-workspace.md').split('\n')[116].includes('callId'));
check('README §3 line 52 does disclose same-name recent-unpaired approximation', readmeLine('artifacts/native/P2-01/README.md', 52).includes('不同 callId 同名并发工具的精确配对') && readmeLine('artifacts/native/P2-01/README.md', 52).includes('最近未配对同名'));
check('[finding-repro] README line 92 cites dump coordinates (top 7178 / button id:264 top 1835) but no retained dump contains them', read('artifacts/native/P2-01/README.md').includes('top 7178') && read('artifacts/native/P2-01/README.md').includes('id:264') && read('artifacts/native/P2-01/README.md').includes('点击后回底'));
check('retained expanded-tool screenshot absent (README discloses deletion); final-07 only collapsed tool card', !exists('artifacts/native/P2-01/16-tool-expanded.jpeg') && read('artifacts/native/P2-01/README.md').includes('16-tool-expanded.jpeg') && read('artifacts/native/P2-01/README.md').includes('已删') && jpegs.includes('final-07-tool-session.jpeg'));
check('README/evidence: no manifest.txt (P1 had per-slice manifests)', !exists('artifacts/native/P2-01/manifest.txt'));
check('README does not name final-04 or ui/final-heading-quote.txt explicitly (only wildcard groups)', !read('artifacts/native/P2-01/README.md').includes('final-04-conversation-up2.jpeg') && !read('artifacts/native/P2-01/README.md').includes('ui/final-heading-quote.txt'));
check('README header states evidence to 18:05 and HAP frozen 18:00:13', readmeLine('artifacts/native/P2-01/README.md', 3).includes('HAP 定格 **18:00:13 +08**') && readmeLine('artifacts/native/P2-01/README.md', 3).includes('设备证据截至 **18:05**'));
check('README claims 8 real prompts and lists 8 prompt themes', read('artifacts/native/P2-01/README.md').includes('共 8 次真实 prompt') && read('artifacts/native/P2-01/README.md').includes('prompt-rich.json') && read('artifacts/native/P2-01/README.md').includes('prompt-final-scroll.json') && read('artifacts/native/P2-01/README.md').includes('prompt-final-stream3.json'));

// --------------------------------------------------------------- behavior probes
const probes = read('artifacts/native/P2-01/red-audit/behavior-probes.txt');
check('[finding-repro] probe: prose single * repaired + italicized rest', probes.includes('src: "计算 2 * 3 的结果。"') && probes.includes('"text":" 3 的结果。","bold":false,"italic":true'));
check('[finding-repro] probe: star bullet gets trailing *', probes.includes('src: "* 第一项\\n"') && probes.includes('"text":"第一项\\n*"'));
check('[finding-repro] probe: completed code fence with 2 * 3 appends * to paragraph', probes.includes('repaired tail: "= 2 * 3;\\n```\\n\\n接下来说明*"') && probes.includes('"text":"接下来说明*"'));
check('[finding-repro] probe: completed code fence with **kwargs appends *** to paragraph', probes.includes('继续***'));
check('[finding-repro] probe: call-order same-name results swap (name-only/LIFO pairing)', probes.includes('["result-for-A","result-for-B"] -> [{"callId":"call_A","args":"{\\"path\\":\\"a\\"}","result":"result-for-B"}'));
check('[finding-repro] probe: pure-model tail dedupe duplicates final text when a notice follows', probes.includes('same final text appears twice? true'));
check('probe positive controls: unclosed fence unchanged; final non-streaming parse clean; HTML plain text', probes.includes('-- PROBE 4: streaming repair on an unclosed fence (control: should NOT append inline repair)') && probes.includes('-- PROBE 10: complete (non-streaming) final parse') && probes.includes('non-streaming last paragraph: "接下来说明"') && probes.includes('<script>alert(1)</script>'));

// --------------------------------------------------------------- leak results
const leak = JSON.parse(read('artifacts/native/P2-01/red-audit/leak-audit-p2.json'));
check('red leak scan pass: 0 known-secret hits, 0 NEW high-risk, 0 NEW user-path, 0 screenshot secret/path bytes', leak.pass === true && leak.knownSecretHits === 0 && leak.newHighRiskMatches === 0 && leak.newPathMatches === 0 && leak.screenshotSecretHits === 0 && leak.screenshotPathHits === 0, JSON.stringify({ known: leak.knownSecretHits, highNew: leak.newHighRiskMatches, pathNew: leak.newPathMatches, ss: leak.screenshotSecretHits, sp: leak.screenshotPathHits }));
check('red leak scan loaded 375 known secret values across repo 1,100+ text files', leak.knownSecrets === 375 && leak.scannedRepoTextFiles >= 1100, leak.scannedRepoTextFiles + ' texts / ' + leak.knownSecrets + ' values');
check('red leak scan P2 scope has 13 screenshots; no duplicate P2 groups; removed unsafe names absent', leak.p2ScreenshotFiles.length === 13 && leak.duplicateP2ScreenshotGroups.length === 0 && leak.removedNamesPresent.length === 0);
check('author baseline hit reproduced: docs/native-capabilities.md line 230 generic user-root path, baseline x1/new x0', leak.scopePathFiles.some((e) => e.file === 'docs/native-capabilities.md' && e.matches === 1 && e.baselineMatches === 1 && e.newMatches === 0 && e.lines.includes(230)));
check('P2-01 evidence/red-audit has zero full-user-path occurrences (new scope paths only baseline pre-existing)', leak.newPathMatches === 0);

// --------------------------------------------------------------- final ledger
const ledger = read('docs/native-acceptance.md');
check('ledger has new §4H section', ledger.includes('## 4H.'));
check('ledger P2 row/status names 部分通过（有保留）仅只读切片', ledger.includes('P2-01/02/03') && ledger.includes('部分通过（有保留）') && ledger.includes('仅只读切片'));
check('ledger records P2-MUST-01/02/03 and retains P2 checkboxes not completed', ledger.includes('P2-MUST-01') && ledger.includes('P2-MUST-02') && ledger.includes('P2-MUST-03') && ledger.includes('P2-01/02/03 完整仍未通过') && ledger.includes('六个 P2 框保持 `[ ]`'));
check('ledger adds OPEN-49.. without renumbering old OPEN-48', ledger.includes('| OPEN-49 |') && ledger.includes('| OPEN-48 |') && ledger.includes('| OPEN-50 |'));
check('ledger §8 has P2 row and keeps final P0 line', ledger.includes('2026-12-18 18:') && ledger.includes('P2-01/02/03') && ledger.includes('| *(最终行)* |'));
check('ledger does not change P0/P1 conclusion rows (P0-05 通过（有保留） / P1-02 部分通过（有保留） still present)', ledger.includes('| P0-05 | 实时流 | **通过（有保留）** |') && ledger.includes('| P1-02 | 自适应壳（实验预览） | **部分通过（有保留）（二轮）** |'));

// ----------------------------------------------------------------- output
const failed = checks.filter((c) => !c.pass);
const lines = [];
lines.push('== red-verifier P2-01/02/03 consistency / claim checks ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('HEAD: ' + HEAD + ' (audited commits: feat 7c5cb82, docs 4b067ee; red edits uncommitted)');
lines.push('scope: repo/commit facts, HAP/build/tests, device read-only facts, 13 screenshots, 2 UI dumps, 3 prompt JSONs, runtime JSONL snapshot, static source/claim checks, behavior probes, leak results, ledger. No Host RPC/UI input/network.');
lines.push('note: [finding-repro] checks assert the audited code still exhibits a documented finding; they PASS here to prove reproducibility, they are not acceptance passes.');
lines.push('');
let i = 0;
for (const c of checks) { i++; lines.push((c.pass ? 'PASS' : 'FAIL') + ' #' + String(i).padStart(2, '0') + ' ' + c.name + (c.detail ? ' :: ' + c.detail : '')); }
lines.push('');
lines.push('checks: ' + checks.length + ' | pass: ' + (checks.length - failed.length) + ' | fail: ' + failed.length);
lines.push('finding-repro checks: ' + checks.filter((c) => c.name.startsWith('[finding-repro]')).length + ' (all included in the pass count above)');
lines.push('conclusion (auditor, separate from check count): 部分通过（有保留，仅只读切片）; P2-01/02/03 workspace [ ]; P2-04 not started; P0/P1 conclusions unchanged');
fs.writeFileSync(path.join(OUT, 'consistency-checks.txt'), lines.join('\n') + '\n');
const facts = {
  generatedAt: new Date().toISOString(), head: HEAD, feat: FEAT, docs: DOCS, base: BASE,
  hap: { sha256: hapSha, size: hapBuf.length, mtimeLocal: mtimeStr },
  tests: { unit: '91/91/0', design: '5/5/0', source: 'independent run 2026-12-18 18:11:58 +08' },
  build: { result: 'BUILD SUCCESSFUL in 1 s 356 ms (output); HAP before=after', source: 'red-audit/build-check-summary.txt' },
  device: { target: '127.0.0.1:5555', vp: '440x744', density: 3, foreground: true, updateTime: '2026-12-18 18:00:21.956 +08' },
  screenshots: { count: 13, dims: '1320x2232', byteDistinct: true },
  dumps: { 'ui/final-heading-quote.txt': { generated: '2026-12-18 18:05:27', events: 79, page: 1, footer: '还有更早...' }, 'ui/older-click.txt': { generated: '2026-12-18 18:05:59', events: 79, page: 1, footer: '已到最早...' } },
  prompts: { files: promptFiles, richAnswerChars: 725, scrollAnswerChars: 11, stream3AnswerChars: 1388, finalSeq: 78, finalEvents: 79 },
  runtimeSnapshot: { events: 79, seq: '0..78', users: 8, assistants: 8, hidden: 63, entries: 22, firstVisibleSeq: 9, minSeqZero: true, planOlderPageWithHasMoreTrue: null },
  checks: { total: checks.length, pass: checks.length - failed.length, fail: failed.length, findingRepro: checks.filter((c) => c.name.startsWith('[finding-repro]')).length },
  findings: {
    mustFix: ['P2-MUST-01 streaming repair literal star / fenced code corruption', 'P2-MUST-02 old-page hasMore/footer stale after follow snapshot; old-page evidence/claim mismatch', 'P2-MUST-03 callId pairing claim false; name-only LIFO approximation'],
    low: ['L01 code >14 fold label no-op during streaming', 'L02 table header links not clickable', 'L03 hidden-only older page/live hidden event can set hasNew', 'L04 pure-model tail dedupe only last item', 'L05 spanKey omits href/image (potential reuse risk)', 'L06 unretained dump coordinates/expanded tool claims', 'L07 no manifest / two files only wildcard-indexed', 'L08 stale MarkdownView comment', 'L09 absolute 全程 auto-follow wording not instrumented', 'L10 exact README wording 700字 vs actual 1388 chars (prompt asked ~700)'],
  },
  conclusion: '部分通过（有保留，仅只读切片）',
};
fs.writeFileSync(path.join(OUT, 'independent-facts.json'), JSON.stringify(facts, null, 2) + '\n');
console.log('checks:', checks.length, 'pass:', checks.length - failed.length, 'fail:', failed.length);
for (const f of failed) console.log('FAIL', f.name, f.detail ? ':: ' + f.detail : '');
process.exitCode = failed.length === 0 ? 0 : 1;
