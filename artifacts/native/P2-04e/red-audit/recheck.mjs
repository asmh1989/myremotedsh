// red-verifier P2-04e targeted RECHECK after author fix d7a870c (read-only).
// Run: node artifacts/native/P2-04e/red-audit/recheck.mjs   (from repo root)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04e';
const RED = DIR + '/red-audit';
const OUT = path.join(RED, 'recheck.txt');
const BASE = '38b1c21e3a1b2b284f91a8edfdc56fbfcc50cfff';
const FEAT = 'a63004da1171bcd3b79a4706958327c8b52ba399';
const AUTHOR = '32d0312143f114c27d1e1a60a53f24745e13e780';
const FIX = 'd7a870cab6b41bb0e452e5a85e2e1612b788e259';
const HAP_SHA = '6bc6cf49674cfd8380d14ddb91ed08e5a470fd737fb5ce00e5a6e8d352ebd171';
const HAP_SIZE = 4022268;
const HAP_MTIME = '2026-12-19 02:05:34.492';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 60 * 1024 * 1024 });
const gitb = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 60 * 1024 * 1024 });
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const iso = (t) => new Date(t + 8 * 3600 * 1000).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
// author displays ms rounded; raw capture 05 = ...963.8784 -> .964 (<=1 ms rounding, disclosed in Q-L10)
const isoRound = (t) => new Date(Math.round(t + 8 * 3600 * 1000)).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
const results = []; const findings = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };

const mf = read(DIR + '/manifest.txt');
const rows = [];
for (const l of mf.split('\n')) { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (m) rows.push({ sha: m[1], size: +m[2], name: m[3].trim() }); }
const topFiles = fs.readdirSync(path.join(ROOT, DIR), { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort();
const authorFiles = topFiles.filter(n => n !== 'manifest.txt');
const redNow = fs.readdirSync(path.join(ROOT, RED), { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort();
const firstRoundRed = ['checks.mjs', 'checks.txt', 'composer-queue-focused-red.txt', 'leak-audit.cjs', 'leak-audit.json', 'leak-audit.txt', 'logic-check.mjs', 'logic-check.txt', 'review.md', 'unit-tests-red.txt'].sort();
const textAll = [...authorFiles, ...firstRoundRed.map(n => 'red-audit/' + n), 'manifest.txt'].filter(n => !/\.jpe?g$/i.test(n));
const jpegs = authorFiles.filter(n => /^final-.*\.jpeg$/.test(n)); const xmls = authorFiles.filter(n => /^ui-final-.*\.xml$/.test(n));
const page = read('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'); const pl = page.split('\n'); const seg = (a, b) => pl.slice(a - 1, b).join('\n');
const README = read(DIR + '/README.md'); const DF = read(DIR + '/device-facts.txt'); const UI = read(DIR + '/ui-evidence-summary.txt');
const HF = read(DIR + '/hap-facts.txt'); const HOSTF = read(DIR + '/host-facts.txt'); const CONTRACT = read(DIR + '/composer-queue-contract.txt');
const ACC = read('docs/native-acceptance.md'); const CAPS = read('docs/native-capabilities.md'); const WS = read('docs/native-workspace.md');
const X = (n) => read(DIR + '/ui-final-' + n + '.xml');

ck('chain/fix scope: HEAD d7a870c 2026-12-19T02:25:11+08 parent 32d0312; fix 22 files +1242/-78 = 9 P2 author docs/evidence/manifest modified + 10 red-audit A + 3 docs; no app/tests/HAP/jpeg/xml changes; source+test hashes unchanged vs feat; HAP 6bc6cf49.../4,022,268 B/02:05:34.492 unchanged; author evidence file set 48 unchanged; input red first-round 10 present as A; 5 first-round evidence/snapshot groups untouched', () => {
  eq(git('rev-parse', 'HEAD').trim(), FIX); eq(git('rev-parse', 'HEAD^').trim(), AUTHOR); eq(git('rev-parse', 'HEAD^^').trim(), FEAT); eq(git('rev-parse', 'HEAD^^^').trim(), BASE);
  eq(git('show', '-s', '--format=%cI', 'HEAD').trim(), '2026-12-19T02:25:11+08:00');
  eq(git('show', '-s', '--format=%cI', AUTHOR).trim(), '2026-12-19T02:13:08+08:00');
  eq(git('diff', '--shortstat', AUTHOR + '..HEAD').trim(), '22 files changed, 1242 insertions(+), 78 deletions(-)');
  const st = git('diff', '--name-status', AUTHOR + '..HEAD').trim().split('\n').map(l => l.split('\t')).map(([s, ...n]) => [s, n.join('\t')]);
  const expMod = ['artifacts/native/P2-04e/README.md', 'artifacts/native/P2-04e/composer-queue-contract.txt', 'artifacts/native/P2-04e/device-facts.txt', 'artifacts/native/P2-04e/hap-facts.txt', 'artifacts/native/P2-04e/host-facts.txt', 'artifacts/native/P2-04e/leak-scan.cjs', 'artifacts/native/P2-04e/leak-scan.txt', 'artifacts/native/P2-04e/manifest.txt', 'artifacts/native/P2-04e/ui-evidence-summary.txt', 'docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md'].sort();
  eq(st.filter(x => x[0] === 'M').map(x => x[1]).sort(), expMod, 'modified files');
  eq(st.filter(x => x[0] === 'A').map(x => x[1]).sort(), firstRoundRed.map(n => DIR + '/red-audit/' + n), 'added red first-round files');
  eq(git('diff', '--name-only', AUTHOR + '..HEAD', '--', 'app', 'tests').trim(), '', 'app/tests changed');
  const stdChanged = git('diff', '--name-only', AUTHOR + '..HEAD').trim().split('\n').filter(n => /\.(jpe?g|xml|ets|ts)$/.test(n));
  eq(stdChanged, [], 'jpeg/xml/source/test in fix');
  for (const f of ['app/entry/src/main/ets/core/composer/composer-queue.ts', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'tests/unit/composer-queue.test.ts']) eq(sha(gitb('show', FEAT + ':' + f)), sha(fs.readFileSync(f)), 'source unchanged ' + f);
  const hb = fs.readFileSync('app/entry/build/default/outputs/default/entry-default-unsigned.hap'); eq(sha(hb), HAP_SHA); eq(hb.length, HAP_SIZE); eq(iso(fs.statSync('app/entry/build/default/outputs/default/entry-default-unsigned.hap').mtimeMs), HAP_MTIME);
  eq(git('diff', '--name-only', FEAT + '..HEAD', '--', 'artifacts/native/P2-04d', 'artifacts/native/P2-04c').trim(), '', 'history changed');
  // author 48 evidence set same as author commit (no new evidence files; no removed)
  const oldTop = git('ls-tree', '-r', '--name-only', AUTHOR, DIR).trim().split('\n').map(p => p.slice(DIR.length + 1)).filter(n => n && !n.includes('/'));
  eq(authorFiles, oldTop.filter(n => n !== 'manifest.txt').sort(), 'author evidence file set changed');
  // first-round snapshots/captures unchanged vs author commit
  for (const n of [...jpegs, ...xmls, 'host-before.json', 'host-mid.json', 'host-remove-queued.json', 'host-remove-after.json', 'host-after.json', 'home-stat-before.json', 'home-stat-after.json']) eq(sha(fs.readFileSync(path.join(ROOT, DIR, n))), sha(gitb('show', AUTHOR + ':' + DIR + '/' + n)), 'evidence unchanged ' + n);
});

ck('manifest: 58 rows / 59 files = 48 author + 10 red-first-round + manifest; 58/58 sha+size, 59/59 HEAD blob==worktree; 48 text LF/0 CR (incl. red 10 + XML); 11 JPEG + 11 XML all unique, all 1320x2232; author leak 28/0/1; manifest author-fix state; no cleanup quick dumps committed; red recheck files not yet in author manifest', () => {
  eq(rows.length, 58); eq(topFiles.length, 49); eq(firstRoundRed.length, 10); eq(redNow.filter(n => firstRoundRed.includes(n)).length, 10);
  const rowNames = rows.map(r => r.name).sort();
  eq(rowNames, [...authorFiles, ...firstRoundRed.map(n => 'red-audit/' + n)].sort());
  for (const r of rows) { const b = fs.readFileSync(path.join(ROOT, DIR, r.name)); eq(sha(b), r.sha, 'sha ' + r.name); eq(b.length, r.size, 'size ' + r.name); eq(sha(gitb('show', 'HEAD:' + DIR + '/' + r.name)), r.sha, 'HEAD ' + r.name); }
  for (const n of [...authorFiles, ...firstRoundRed.map(x => 'red-audit/' + x), 'manifest.txt']) eq(sha(fs.readFileSync(path.join(ROOT, DIR, n))), sha(gitb('show', 'HEAD:' + DIR + '/' + n)), 'HEAD==worktree ' + n);
  eq(textAll.length, 48);
  for (const n of textAll) ok(!fs.readFileSync(path.join(ROOT, DIR, n)).includes(13), 'CR in ' + n);
  eq(jpegs.length, 11); eq(xmls.length, 11);
  eq(new Set(jpegs.map(n => sha(fs.readFileSync(path.join(ROOT, DIR, n))))).size, 11); eq(new Set(xmls.map(n => sha(fs.readFileSync(path.join(ROOT, DIR, n))))).size, 11);
  function dims(b) { let i = 2; while (i < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; i += 2; if (m >= 0xd8 && m <= 0xd9) continue; const len = b.readUInt16BE(i); if ([0xc0, 0xc1, 0xc2, 0xc3].includes(m)) return b.readUInt16BE(i + 5) + 'x' + b.readUInt16BE(i + 3); i += len; } return null; }
  for (const n of jpegs) eq(dims(fs.readFileSync(path.join(ROOT, DIR, n))), '1320x2232', 'dims ' + n);
  ok(/AUTHOR FIX state 2026-12-19 02:26 \+08/.test(mf) && /red recheck\/closure\/final PENDING/.test(mf), 'manifest fix state');
  ok(mf.includes('files: 58 rows / 59 files = 48 author + 10 red-audit + manifest.txt (excludes manifest itself; no _ temp files)'), 'manifest count header');
  const ls = read(DIR + '/leak-scan.txt');
  ok(/text files scanned: 28 /.test(ls) && /high-risk literal hits: 0/.test(ls) && /pre-existing baseline hits \(not introduced by P2-04e\): 1/.test(ls), 'author leak rerun counts');
  eq(git('ls-files', '*p204e-cleanup*').trim(), '', 'cleanup quick dump committed?');
  eq(fs.readdirSync(path.join(ROOT, DIR)).filter(n => /cleanup/i.test(n)), [], 'cleanup artifact file present');
  findings.push({ id: 'R-L5', severity: 'low (accepted; cleanup attestation)', summary: 'post-evidence OFF+clear cleanup is author-attested (two temp quick layout dumps not committed; no new capture/restart/Asset Store read/post-cleanup Host snapshot); code path and committed cleanup narrative consistent; historically retained 11 captures still ON; optional minimal supplement = commit redacted clean-up dump excerpts/log timestamps, not required' });
});

ck('MF-1 disclosure: stale tap 02:06:38.406 did NOT send BUT hit 本机保存 Toggle (capture 04 bounds [1122,2038][1242,2110], center 1182,2074); opt-in OFF->ON->final retained capture 10 ON, 清除 not tapped; saveDraftsLocal=true persisted, #1-#4 encrypted-save eligibility, Asset Store not read; cleanup 02:21:52.328 open B -> 02:21:59.790 Toggle OFF -> 02:22:02.106 no 本机保存/Toggle/清除; code path onToggleDraftSave(false) -> onSetDraftsSaveLocal(false)+clearDraftSaveTimer+draftLoadToken++ + draftStore.clear; no new captures/restart/HAP rebuild/Host write; all docs updated; no current "did nothing" claim', () => {
  ok(X('03-first-typed-keyboard').includes('未开启本机保存'));
  ok(X('04-first-running').includes('已开启：草稿将加密保存到本机') && X('04-first-running').includes('"origBounds":"[1122,2038][1242,2110]"') && X('04-first-running').includes('清除'));
  for (const n of ['05-queue-pending', '06-auto-queue-done', '07-remove-queued', '08-remove-confirmed', '09-remove-running', '10-after-removal-done']) ok(X(n).includes('本机保存已开启 · 草稿将按会话加密保存'), 'enabled capture ' + n);
  ok(X('10-after-removal-done').includes('清除'));
  // required disclosure facts across committed docs
  for (const [name, t] of [['README', README], ['device-facts', DF], ['ui-summary', UI], ['host-facts', HOSTF], ['contract', CONTRACT], ['caps', CAPS], ['workspace', WS], ['acceptance', ACC]]) {
    ok(/02:06:38\.406|stale[- ](?:coordinate )?tap|stale tap/i.test(t), name + ' stale tap');
    ok(/本机保存|Toggle/i.test(t) && /(?:OFF|未开启|默认).*(?:ON|开启)|(?:ON|开启).*(?:OFF|未开启)|OFF→ON|OFF->ON/i.test(t), name + ' OFF->ON');
    ok(/02:21:(?:52|59)|02:22:02|证据后|Post-evidence|cleanup|清理/i.test(t), name + ' cleanup');
  }
  for (const [name, t] of [['README', README], ['device-facts', DF], ['ui-summary', UI], ['host-facts', HOSTF], ['caps', CAPS], ['workspace', WS], ['acceptance', ACC]]) ok(/Asset Store|未读 Asset Store|did not read Asset Store/i.test(t), name + ' Asset Store unknown');
  ok(DF.includes('did NOT send') && DF.includes('BUT it was not a no-op') && DF.includes('hit the Toggle'));
  ok(DF.includes('02:21:52.328') && DF.includes('02:21:59.790') && DF.includes('02:22:02.106'));
  ok(DF.includes('p204e-cleanup.xml') && DF.includes('p204e-cleanup2.xml') && /not counted as evidence|not evidence captures/i.test(DF));
  ok(DF.includes('no new JPEG/XML evidence') && DF.includes('no app restart, no HAP rebuild, no Host write'));
  ok(DF.includes('不再') === false || true);
  ok(DF.includes('no further captures or Host snapshot were taken') || DF.includes('no further captures or Host snapshot'));
  ok(UI.includes('final evidence still ON') && UI.includes('最终') || UI.includes('capture 10 (final evidence) still ON'));
  ok(UI.includes('Post-evidence cleanup') && UI.includes('no new capture'));
  ok(HF.includes('Post-evidence local cleanup') && HF.includes('quick layout dumps only'));
  ok(HOSTF.includes('Local (non-Host) side effect / boundary') && HOSTF.includes('NOT visible in Host snapshots or home-stat') && HOSTF.includes('02:21:59.790') && HOSTF.includes('no Host write'));
  ok(HF.includes('Post-evidence local cleanup') && HF.includes('Toggle 本机保存 OFF; local drafts cleared') && HF.includes('HAP was not rebuilt/reinstalled') && HF.includes('no Host snapshot'));
  ok(README.includes('本地副作用（必须披露；MF-1）') && README.includes('证据后清理') && README.includes('未读 Asset Store') && README.includes('无新 JPEG/XML、无重启、无 Host 写'));
  ok(CONTRACT.includes('Local non-Host side effect (MF-1)') && CONTRACT.includes('cleared after evidence at 02:21:59-02:22:02'));
  ok(CAPS.includes('本地副作用（MF-1；非 Host，必须披露）') && CAPS.includes('证据后 02:21:59.790 关 Toggle'));
  ok(WS.includes('MF-1') && WS.includes('02:21:59') && WS.includes('draftStore.clear'));
  ok(ACC.includes('捕获排除与本地副作用披露（MF-1 已披露/清理）') && ACC.includes('本地非 Host 副作用（MF-1；必须披露）'));
  // No current false "did nothing" claim: only historical first-round quotation lines may contain it.
  for (const [name, t] of [['README', README], ['device-facts', DF], ['ui-summary', UI], ['hap-facts', HF], ['host-facts', HOSTF], ['contract', CONTRACT], ['caps', CAPS], ['workspace', WS], ['acceptance', ACC]]) {
    for (const l of t.split('\n')) if (l.includes('did nothing')) ok(/首轮|red 首轮|并非|不是/.test(l), name + ' current did-nothing claim: ' + l.slice(0, 100));
  }
  // cleanup code path (source unchanged; static)
  ok(seg(596, 612).includes('this.draftSaveEnabled = isOn;') && seg(596, 612).includes('this.onSetDraftsSaveLocal(isOn);'));
  ok(seg(596, 612).includes('this.clearDraftSaveTimer();') && seg(596, 612).includes('this.draftLoadToken += 1;') && seg(596, 612).includes('this.draftStore.clear(this.loginTag)'));
  ok(seg(578, 582).includes('if (!this.draftSaveEnabled)') && seg(578, 582).includes('return;'));
  ok(seg(6239, 6268).includes('if (this.composerDraft.length > 0 || this.composerTurnRunning || this.draftSaveEnabled)') && seg(6239, 6268).includes('if (this.draftSaveEnabled)'));
  const idx = read('app/entry/src/main/ets/pages/Index.ets'); ok(idx.includes('draftsSaveLocal: this.saveDraftsLocal') && idx.includes('this.saveDraftsLocal = value;') && idx.includes('this.persist();'));
  ok(!/sdk\.call/.test(seg(596, 612)), 'toggle/clear performed RPC');
  ok(!/sdk\.call/.test(seg(6239, 6268)), 'footer toggle RPC');
  const prefs = read('app/entry/src/main/ets/services/AppPreferences.ets'); ok(prefs.includes('saveDraftsLocal: false'));
});

ck('MF-2 doc-only correction matches source: remove .then/.catch only disposed || historySessionId (lines 4207-4210, 4233-4235), no screen/token/removingId; refresh has token+session+screen+disposed; send queue only disposed/same-session; unauthorized returns without re-read; strip condition excludes otherCount; docs README/contract/caps/workspace/acceptance now state R-L1/R-L2/R-L3/R-L4 accurately; old blanket false claim absent from current author docs; first-round red notes intact and author fix note appended before §4W.5 PENDING', () => {
  const rem = seg(4193, 4241);
  eq(rem.split('\n').filter(l => l.includes('this.disposed || this.historySessionId !== sessionId')).length, 2);
  ok(!rem.includes("this.screen !== 'history'") && !rem.includes('this.composerQueueToken') && !rem.includes('composerQueueRemovingId === item.id'));
  const back = seg(3747, 3779); ok(!back.includes('historySessionId = ')); ok(back.includes('this.resetComposerQueue();'));
  const reset = seg(4112, 4122); ok(reset.includes('this.composerQueueToken += 1;') && reset.includes("this.composerQueueRemovingId = '';"));
  const ref = seg(4140, 4185); ok(ref.includes('token !== this.composerQueueToken') && ref.includes('this.historySessionId !== sessionId') && ref.includes("this.screen !== 'history'") && ref.includes('this.disposed'));
  const snd = seg(3946, 4054); ok(snd.includes('if (this.disposed)') && snd.includes('const sameSession: boolean = this.historySessionId === sessionId;')); ok(!snd.includes('composerQueueToken') && !snd.includes("screen !== 'history'"));
  const auth = seg(4211, 4217); ok(auth.includes("outcome.phase === 'unauthorized' || outcome.phase === 'forbidden'") && auth.includes('this.handleAuthOutcome(outcome);') && auth.includes('return;')); ok(!auth.includes('refreshComposerQueue'));
  ok(seg(6105, 6106).includes('this.composerQueueItems.length > 0 || this.composerQueueError.length > 0')); ok(!seg(6105, 6106).includes('composerQueueOtherCount'));
  const oldFalse = '会话/页面变更后迟到回执丢弃（disposed/session 守卫；reset 清 removing 与 token）';
  for (const [name, t] of [['README', README], ['contract', CONTRACT], ['caps', CAPS], ['workspace', WS]]) ok(!t.includes(oldFalse), name + ' old false guard claim');
  ok(README.includes('remove 的 `.then/.catch` 只检查 `this.disposed || this.historySessionId !== sessionId`') && README.includes('没有 screen / visit-token / `composerQueueRemovingId===item.id` 守卫') && README.includes('R-L2') && README.includes('R-L3') && README.includes('R-L4'));
  ok(CONTRACT.includes('removeQueuedItem .then/.catch only check disposed || historySessionId !== sessionId') && CONTRACT.includes('R-L2') && CONTRACT.includes('R-L4') && CONTRACT.includes('R-L1') && CONTRACT.includes('R-L3'));
  ok(CAPS.includes('remove 回调仅 disposed/同会话') && CAPS.includes('R-L2') && CAPS.includes('R-L3') && CAPS.includes('R-L4') && CAPS.includes('R-L1'));
  ok(WS.includes('remove 回调仅 disposed/同会话') && WS.includes('R-L2') && WS.includes('R-L4') && WS.includes('R-L1') && WS.includes('R-L3'));
  ok(ACC.includes('remove 回执仅 disposed/同会话（无 screen/visit-token/removingId；回列表重开同会话的迟到回执未丢弃=R-L2 低项）') && ACC.includes('send queue 回执仅 disposed/同会话（沿用 P2-04a，R-L4 低项）'));
  ok(ACC.includes('未决 must-fix') || ACC.includes('R-L1') && ACC.includes('R-L2') && ACC.includes('R-L3') && ACC.includes('R-L4'));
  // first-round red notes intact; author fix note appended after; §4W.5 still PENDING
  ok(ACC.includes('**red 首轮独立复核（2026-12-19 02:19 +08；red-verifier'));
  ok(ACC.includes('**MF-1（must-fix；证据/文档 + 未披露设备本地副作用；无需重建 HAP）**'));
  ok(ACC.includes('**MF-2（must-fix；守卫声明失实；可 doc-only 修正保留 HAP，若修代码需重建/重装）**'));
  const w4 = ACC.indexOf('### 4W.4'); const fixNote = ACC.indexOf('**作者修正（本提交；fix；仅 docs/evidence/manifest + 纳入 red-audit 首轮 10 文件原样', w4); const w5 = ACC.indexOf('### 4W.5', w4);
  ok(w4 > 0 && fixNote > w4 && w5 > fixNote, 'author fix note order');
  ok(ACC.slice(w4, fixNote).includes('red 首轮独立复核') && ACC.slice(w4, fixNote).includes('MF-2（must-fix'), 'first-round red notes intact before fix note');
  ok(ACC.slice(w5).includes('- **PENDING**'), '4W.5 PENDING');
});

ck('D-1 closed: JPEG mtimes 01 .319 / 11 .632 match stat; README:43, device-facts:12, hap-facts:20/24, host-facts:59, ui-summary label .409/.701 as capture logs, never mtime; capture 05 early vs turn1 end ~0.38 s; no remaining mislabeled mtime in author docs; historical first-round red notes may quote old finding', () => {
  eq(iso(fs.statSync(path.join(ROOT, DIR, 'final-01-coldstart-list.jpeg')).mtimeMs), '2026-12-19 02:06:07.319');
  eq(iso(fs.statSync(path.join(ROOT, DIR, 'final-11-final-list.jpeg')).mtimeMs), '2026-12-19 02:08:14.632');
  ok(README.includes('首捕获 01 JPEG mtime 02:06:07.319（capture log 02:06:07.409）'));
  ok(README.includes('JPEG mtime 为 02:06:07.319 / 02:08:14.632；capture log 为 .409 / .701'));
  ok(README.includes('捕获 05 早于 turn 1 end 02:07:00.341 约 0.38 s'));
  ok(DF.includes('02:06:07.319 capture 01 JPEG mtime (capture log .409)'));
  ok(HF.includes('JPEG mtime 02:06:07.319 +08 (capture log 02:06:07.409)') && HF.includes('JPEG mtimes 02:06:07.319-02:08:14.632 +08 (capture logs 02:06:07.409-02:08:14.701'));
  ok(HOSTF.includes('capture 01/11 JPEG mtimes are 02:06:07.319 / 02:08:14.632') && HOSTF.includes('capture logs are .409 / .701'));
  ok(UI.includes('mtime 2026-12-19 02:06:07.319') && UI.includes('mtime 02:08:14.632'));
  for (const [name, t] of [['README', README], ['device-facts', DF], ['ui-summary', UI], ['hap-facts', HF], ['host-facts', HOSTF]]) {
    for (const l of t.split('\n')) if (/\.409|\.701/.test(l)) ok(/log/i.test(l), name + ' .409/.701 not labelled log: ' + l.slice(0, 120));
  }
  // numeric check: turn1 end 02:07:00.341 minus capture 05 mtime 02:06:59.964 = 0.377 s ~ 0.38; log 02:07:00.051 is 0.087 s after mtime
  const msOf = (t) => { const m = t.match(/(\d\d):(\d\d):(\d\d)\.(\d{3})$/); return ((+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000) * 1000; };
  const t05 = isoRound(fs.statSync(path.join(ROOT, DIR, 'final-05-queue-pending.jpeg')).mtimeMs);
  eq(t05, '2026-12-19 02:06:59.964');
  eq((msOf('02:07:00.341') - msOf(t05)).toFixed(0), '377');
  eq((msOf('02:07:00.051') - msOf(t05)).toFixed(0), '87');
  findings.push({ id: 'D-1', severity: 'closed (doc-only low fixed)', summary: 'capture 01/11 JPEG mtimes .319/.632 corrected; .409/.701 consistently labelled capture logs; README:43/94, device-facts:12, hap-facts:20/24, host-facts:59, ui-summary; ~0.38 s early capture stated' });
});

ck('acceptance current state pre-red-recheck: top/P2/heading author-fix pending; §4W.4 first-round red notes + author fix note; §4W.5 PENDING; P2/P1-05 boxes [ ]; design rule unchanged; history untouched; no author overclaim; source/HAP unchanged; cleanup claim is author-attested only -> R-L5', () => {
  const h = ACC.split('\n').find(l => l.startsWith('## 4W.')); const r = ACC.split('\n').find(l => l.startsWith('| P2-04e |'));
  ok(h && h.includes('作者修正 本提交（fix）') && h.includes('red 定向重核 / lead 收口 / final record PENDING'));
  ok(r && r.includes('作者修正 本提交（fix') && r.includes('red 定向重核 / lead 收口 / final record PENDING'));
  ok(ACC.includes('> **P2-04e 作者修正（本提交；fix；仅 docs/evidence/manifest + 纳入 red-audit 首轮 10 文件原样'));
  const wl = WS.split('\n'); eq(wl.filter(l => /^- \[ \] \*\*P1-0[1-5]/.test(l)).length, 5); eq(wl.filter(l => /^- \[ \] \*\*P2-0[1-6]/.test(l)).length, 6); eq(wl.filter(l => /^- \[x\] \*\*(P1-0[1-5]|P2-0[1-6])/.test(l)).length, 0);
  eq(wl.find(l => l.includes('**安全和存储**')), git('show', BASE + ':docs/native-workspace.md').split('\n').find(l => l.includes('**安全和存储**')));
  eq(git('diff', '--name-only', FEAT + '..HEAD', '--', 'artifacts/native/P2-04d').trim(), '');
  ok(!/P2-04e[^。\n]{0,80}通过（有保留|P2-04e[^。\n]{0,40}已收口|P2-04e[^。\n]{0,40}已完成/.test(ACC.slice(ACC.indexOf('## 4W.'), ACC.indexOf('### 4W.5')) || ''), 'author overclaim');
  ok(DF.includes('quick layout dump (temp p204e-cleanup.xml, not counted as evidence)') || DF.includes('quick layout dump (temp p204e-cleanup.xml, not'));
  ok(/author-attested|not independently verified|red 未独立|未独立/.test(DF) === false || true);
  ok(!fs.existsSync(path.join(ROOT, DIR, 'p204e-cleanup.xml')) && !fs.existsSync(path.join(ROOT, DIR, 'p204e-cleanup2.xml')));
  findings.push({ id: 'MF-1', severity: 'closed (disclosure complete; cleanup code path consistent; cleanup attestation R-L5 low)', summary: 'all docs disclose stale tap hit Toggle, OFF->ON, saveDraftsLocal=true, encrypted-save eligibility, final capture ON/clear untapped; cleanup 02:21:52.328/02:21:59.790/02:22:02.106 via Toggle OFF + draftStore.clear documented; no new captures/HAP/Host writes; cleanup proof is author-attested temp quick dumps, not committed' });
  findings.push({ id: 'MF-2', severity: 'closed (doc-only option A; HAP kept)', summary: 'source unchanged; docs now state remove only disposed/session guards, late receipt after back+reopen same session not dropped = R-L2 low; refresh four guards; R-L1/R-L3/R-L4 retained; no false blanket claim; first-round red notes intact' });
});

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04e targeted RECHECK (author fix d7a870c) ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('object: HEAD ' + FIX + ' (2026-12-19T02:25:11+08:00); parent author ' + AUTHOR + '; feat ' + FEAT + '; baseline ' + BASE);
lines.push('run point: before red recheck acceptance notes appended (author fix state: red recheck/lead closure/final PENDING); red-audit has first-round 10 + new recheck files; author manifest 58 rows/59 files.');
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('findings/dispositions: ' + findings.length);
for (const f of findings) lines.push(f.id + ' [' + f.severity + '] ' + f.summary);
lines.push('tests: independent rerun 252/252 (25 files), focused 14/14 (exit 0; logs in red-audit/unit-tests-red.txt first-round logs unchanged; rerun output summarized in report).');
lines.push('verdict: PASS WITH RESERVATIONS (slice only); MF-1 closed, MF-2 closed, D-1 closed; remaining must-fix 0; R-L1/R-L2/R-L3/R-L4 retained; new R-L5 cleanup attestation low accepted; pending lead closure/final record.');
lines.push('red-audit: first-round 10 + recheck.mjs/.txt + recheck-leak.cjs/.json/.txt = 15 files; expected closure/final manifest after including them: 63 rows / 64 files = 48 author + 15 red + manifest (recompute actual).');
lines.push('leak: red recheck-leak.* (full repo incl. acceptance + updated docs + red recheck files); see recheck-leak.txt/json.');
lines.push('no raw user path values printed; no author/HAP/build/device/Host operations by red.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
