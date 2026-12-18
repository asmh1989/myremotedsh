// P2-04f red-verifier independent read-only checks.
// Point-in-time snapshot of the AUTHOR object (HEAD d79231d; docs/evidence from HEAD);
// writes only artifacts/native/P2-04f/red-audit/checks.txt. No build/install/device/Host writes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const P2REL = 'artifacts/native/P2-04f';
const P2 = path.join(ROOT, P2REL);
const BASE = '71baeeb422e0d1719b0aa31c365876728a51b609';
const FEAT = '3cbd67c6863fa518e049d0a30412dc74b5f4f853';
const AUTHOR = 'd79231d487c63ccc317e438367efeb43fed7cf46';
const HAP_REL = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const HAP_SHA = 'ff12eb36cf68e6ee9da4f22199536b3db36e4d7e5a7af315276665701239f4fc';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const gitText = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const gitBuf = (...args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
const headText = (rel) => gitText('show', 'HEAD:' + rel);
const iso8 = (ms) => new Date(ms + 8 * 3600 * 1000).toISOString().replace('Z', '+08:00');
const last8 = (ms) => iso8(ms);
const lines = [];
const fails = [];
const softs = [];
let checked = 0;
function check(name, cond, detail = '') {
  checked += 1;
  if (!cond) fails.push(name + (detail ? ' :: ' + detail : ''));
  lines.push((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + detail : ''));
}
async function group(title, fn) {
  lines.push('');
  lines.push('== ' + title + ' ==');
  try { await fn(); } catch (e) { checked += 1; fails.push(title + ' THREW :: ' + String(e && e.stack ? e.stack.split('\n')[0] : e)); lines.push('FAIL ' + title + ' THREW'); }
}
function soft(id, text) { softs.push(id + ': ' + text); }
function walkNodes(node, out) {
  if (!node || typeof node !== 'object') return;
  const a = node.attributes || {};
  out.push(a);
  for (const c of node.children || []) walkNodes(c, out);
}
const jpegDims = (b) => {
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i += 1; continue; }
    const m = b[i + 1];
    if ([0xc0, 0xc1, 0xc2, 0xc3].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    if (m === 0xd8 || m === 0xd9 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
};

// ------------------------------------------------------------------ object / chain
await group('object, chain & scope', () => {
  check('HEAD is author docs/evidence commit d79231d', gitText('rev-parse', 'HEAD').trim() === AUTHOR);
  check('HEAD parent is feat 3cbd67c', gitText('rev-parse', 'HEAD^').trim() === FEAT);
  check('feat parent is baseline 71baeeb', gitText('rev-parse', 'HEAD^^').trim() === BASE);
  check('feat diff is 3 files +188/-6', gitText('diff', '--shortstat', BASE, FEAT).trim() === '3 files changed, 188 insertions(+), 6 deletions(-)', gitText('diff', '--shortstat', BASE, FEAT).trim());
  check('author diff is 43 files +63431/-0', gitText('diff', '--shortstat', FEAT, AUTHOR).trim() === '43 files changed, 63431 insertions(+)', gitText('diff', '--shortstat', FEAT, AUTHOR).trim());
  const featNames = gitText('diff', '--name-only', BASE, FEAT).trim().split('\n').sort();
  check('feat scope exact 3 names', JSON.stringify(featNames) === JSON.stringify([
    'app/entry/src/main/ets/core/composer/composer-queue.ts',
    'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
    'tests/unit/composer-queue.test.ts',
  ]));
  const allNames = gitText('diff', '--name-only', BASE, AUTHOR).trim().split('\n');
  check('total diff 46 files (40 P2-04f + 3 docs + 3 app/test)', allNames.length === 46, String(allNames.length));
  check('no P2-04e / earlier evidence or HAP changed in slice', !allNames.some((n) => n.startsWith('artifacts/native/P2-04e/') || n.startsWith('artifacts/native/P2-04d/') || n.endsWith('.hap') || n.startsWith('app/entry/build/')));
  check('author diff has 40 new P2-04f files + 3 docs', allNames.filter((n) => n.startsWith(P2REL + '/')).length === 40 && allNames.filter((n) => n.startsWith('docs/')).length === 3);
  check('P2-04e host-after still exists and is baseline source', fs.existsSync(path.join(ROOT, 'artifacts/native/P2-04e/host-after.json')));
});

// ------------------------------------------------------------------ manifest / hashes / images
let manifestRows = [];
let topFiles = [];
await group('manifest, hashes, LF & images', () => {
  const mf = fs.readFileSync(path.join(P2, 'manifest.txt'), 'utf8');
  manifestRows = [...mf.matchAll(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/gm)].map((m) => ({ sha: m[1], size: Number(m[2]), name: m[3].trim() }));
  topFiles = fs.readdirSync(P2, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort();
  const authorFiles = topFiles.filter((n) => n !== 'manifest.txt');
  check('manifest 39 rows / 40 files incl manifest', manifestRows.length === 39 && topFiles.length === 40, manifestRows.length + '/' + topFiles.length);
  check('manifest names == author files, no dup/missing', new Set(manifestRows.map((r) => r.name)).size === 39 && JSON.stringify(manifestRows.map((r) => r.name).sort()) === JSON.stringify(authorFiles));
  check('manifest header says 39 rows / 40 files', mf.includes('files: 39 rows / 40 files = 39 author + 0 red-audit + manifest.txt'));
  let bad = [];
  for (const r of manifestRows) {
    const b = fs.readFileSync(path.join(P2, r.name));
    if (sha(b) !== r.sha) bad.push('sha:' + r.name);
    if (b.length !== r.size) bad.push('size:' + r.name);
    let hb = null;
    try { hb = gitBuf('show', 'HEAD:' + P2REL + '/' + r.name); } catch { bad.push('noHEAD:' + r.name); }
    if (hb && sha(hb) !== r.sha) bad.push('HEAD:' + r.name);
  }
  check('39/39 sha256 + size, 39/39 HEAD blob == manifest', bad.length === 0, bad.join(','));
  let blobBad = [];
  for (const n of topFiles) {
    const b = fs.readFileSync(path.join(P2, n));
    const hb = gitBuf('show', 'HEAD:' + P2REL + '/' + n);
    if (sha(b) !== sha(hb)) blobBad.push(n);
  }
  check('40/40 worktree == HEAD blob (incl manifest)', blobBad.length === 0, blobBad.join(','));
  const text = topFiles.filter((n) => !/\.jpe?g$/i.test(n));
  const cr = text.filter((n) => fs.readFileSync(path.join(P2, n)).includes(13));
  check('33 text files LF / 0 CR', text.length === 33 && cr.length === 0, text.length + ' CR=' + cr.join(','));
  const jp = topFiles.filter((n) => /\.jpeg$/i.test(n));
  const xml = topFiles.filter((n) => /^ui-final-.*\.xml$/.test(n));
  const jHashes = jp.map((n) => sha(fs.readFileSync(path.join(P2, n))));
  const xHashes = xml.map((n) => sha(fs.readFileSync(path.join(P2, n))));
  check('7 JPEG / 7 XML, each set 7 unique, no cross-set dup', jp.length === 7 && xml.length === 7 && new Set(jHashes).size === 7 && new Set(xHashes).size === 7 && !jHashes.some((h) => xHashes.includes(h)));
  const dims = jp.map((n) => jpegDims(fs.readFileSync(path.join(P2, n))));
  check('all 7 JPEG 1320x2232', dims.every((d) => d && d.w === 1320 && d.h === 2232), JSON.stringify(dims));
  check('no build1 capture / temp / PNG / underscore files in P2-04f', !topFiles.some((n) => /^_|\.png$|build1.*\.(jpe?g|xml)$/i.test(n)));
  check('manifest generatedAt 18:44:54.233Z = 02:44:54 +08, state 02:44', mf.includes('generatedAt: 2026-12-18T18:44:54.233Z (AUTHOR EVIDENCE state 2026-12-19 02:44 +08'));
  check('manifest says author-state / red pending / slice only', mf.includes('AUTHOR EVIDENCE ONLY') && mf.includes('red independent review PENDING') && mf.includes('not passed/not complete'));
});

// ------------------------------------------------------------------ HAP
await group('final HAP build2', () => {
  const hb = fs.readFileSync(path.join(ROOT, HAP_REL));
  check('HAP sha256 ff12eb36...', sha(hb) === HAP_SHA);
  check('HAP 4,035,235 B', hb.length === 4035235, String(hb.length));
  const st = fs.statSync(path.join(ROOT, HAP_REL));
  check('HAP mtime 02:40:08.282 +08', last8(st.mtimeMs) === '2026-12-19T02:40:08.282+08:00', last8(st.mtimeMs));
  check('HAP is zip (PK)', hb.slice(0, 4).toString('hex') === '504b0304');
  const s = hb.toString('utf8');
  const needles = [
    '已提前注入当前轮（Host 已确认）；将在当前轮下一模型步骤生效。',
    '当前轮不再接受提前注入（可能已结束，或该项已变化）；已重读队列。',
    '排队项已不存在（可能已被发送或移除）；已重读队列。',
    '正在提前注入当前轮…（只提交一次，不会自动重发）',
    'composer-queue-steer-', 'session/steer-unavailable', 'session/queue-item-not-found',
  ];
  check('HAP contains all P2-04f strings/error codes', needles.every((x) => s.includes(x)), needles.filter((x) => !s.includes(x)).join('|'));
});

// ------------------------------------------------------------------ Host snapshots & events
let host = {};
function loadHost(name) {
  const j = JSON.parse(fs.readFileSync(path.join(P2, name), 'utf8'));
  host[name] = j; return j;
}
await group('Host snapshots, A/B, queue states & event contract', () => {
  const hb = loadHost('host-before.json'), b1 = loadHost('host-build1-after.json'), q = loadHost('host-queued.json'), ha = loadHost('host-after.json');
  const names = ['host-before.json', 'host-build1-after.json', 'host-queued.json', 'host-after.json'];
  check('capturedAt exact', JSON.stringify(names.map((n) => host[n].capturedAt)) === JSON.stringify(['2026-12-18T18:08:11.239Z', '2026-12-18T18:39:08.926Z', '2026-12-18T18:40:52.383Z', '2026-12-18T18:41:22.298Z']));
  check('host-before byte-identical P2-04e/host-after.json', sha(fs.readFileSync(path.join(P2, 'host-before.json'))) === sha(fs.readFileSync(path.join(ROOT, 'artifacts/native/P2-04e/host-after.json'))));
  check('24 sessions in all four; workspace/roster/catalog equal', names.every((n) => host[n].sessions.length === 24) && names.every((n) => JSON.stringify(host[n].workspaceFollowBaseline) === JSON.stringify(hb.workspaceFollowBaseline) && JSON.stringify(host[n].presetRoster) === JSON.stringify(hb.presetRoster) && JSON.stringify(host[n].catalogDefault) === JSON.stringify(hb.catalogDefault)));
  const aRow = names.map((n) => host[n].sessions.find((r) => r.sessionId.startsWith('session-814ba92c')));
  const aDet = names.map((n) => host[n].sessionDetails.A);
  check('A row identical all four', aRow.every((r) => JSON.stringify(r) === JSON.stringify(aRow[0])));
  check('A detail identical all four', aDet.every((r) => JSON.stringify(r) === JSON.stringify(aDet[0])));
  const bRow = names.map((n) => host[n].sessions.find((r) => r.sessionId.startsWith('session-a2962f22')));
  check('B row: only asOfSeq/updatedAt/updatedAtIso change 63->118, 02:07:18.566->02:41:06.007', bRow[0].projectionsAsOfSeq === 63 && bRow[3].projectionsAsOfSeq === 118 && bRow[0].updatedAt === 1797617238566 && bRow[3].updatedAt === 1797619266007 && ['title', 'cwd', 'blank', 'running', 'agentAvailable', 'formatStatus', 'projectionsKind'].every((k) => bRow[0][k] === bRow[3][k]));
  check('B title/preset/modelSelection unchanged', bRow[3].title === '撰写《排队》中文文章' && JSON.stringify(ha.sessionDetails.B.projections) === JSON.stringify(hb.sessionDetails.B.projections).replace(/"asOfSeq":63/, '"asOfSeq":118').replace(/"lastPromptAt":1797617238566/, '"lastPromptAt":1797619266007'));
  check('B events 64->92->101->119; cursor 63->91->100->118', JSON.stringify(names.map((n) => host[n].sessionDetails.B.eventCount)) === '[64,92,101,119]' && JSON.stringify(names.map((n) => host[n].sessionDetails.B.cursor)) === '[63,91,100,118]');
  check('before/build1/after idle queue []; queued running=true queue 1 exact', hb.sessionDetails.B.queueState.running === false && hb.sessionDetails.B.queueState.queue.length === 0 && b1.sessionDetails.B.queueState.running === false && b1.sessionDetails.B.queueState.queue.length === 0 && ha.sessionDetails.B.queueState.running === false && ha.sessionDetails.B.queueState.queue.length === 0);
  const qq = q.sessionDetails.B.queueState;
  check('queued snapshot has exact item/rpc/text, running true, pendingInput []', qq.running === true && qq.queue.length === 1 && qq.queue[0].id === '7f17b3a7-7535-4a77-8a36-1198d6f16ca0' && qq.queue[0].placement === 'queued' && qq.queue[0].rpcId === '22200dc6-4cc4-4280-991c-9eab7b7a2bd6' && qq.queue[0].content[0].text === '请只回复：P2-04F 最终注入成功。' && qq.pendingInput.length === 0);
  const ev = ha.sessionDetails.B.events;
  const at = (seq) => ev.find((e) => e.seq === seq);
  check('seq105 next-turn canceled removed 1 inserted []', at(105).type === 'agent/inbox/spliced' && at(105).data.target === 'next-turn' && at(105).data.removedCount === 1 && at(105).data.outcome === 'canceled' && at(105).data.inserted.length === 0);
  check('seq106 next-step inserted same id/rpc', at(106).type === 'agent/inbox/spliced' && at(106).data.target === 'next-step' && at(106).data.inserted.length === 1 && at(106).data.inserted[0].id === '7f17b3a7-7535-4a77-8a36-1198d6f16ca0' && at(106).data.inserted[0].source.rpcId === '22200dc6-4cc4-4280-991c-9eab7b7a2bd6' && !('removedCount' in at(106).data && at(106).data.removedCount > 0));
  check('seq113 next-step consumed removed 1 => seq114 step3 => seq115 same rpc user/message once', at(113).data.target === 'next-step' && at(113).data.removedCount === 1 && at(114).type === 'step/start' && at(114).data.turn === 5 && at(114).data.step === 3 && at(115).type === 'user/message' && at(115).data.source.rpcId === '22200dc6-4cc4-4280-991c-9eab7b7a2bd6' && at(115).data.id === '7f17b3a7-7535-4a77-8a36-1198d6f16ca0');
  check('seq116 assistant reply; seq118 turn/end turn 5 completed', at(116).type === 'assistant/message' && JSON.stringify(at(116).data).includes('P2-04F 最终注入成功。') && at(118).type === 'turn/end' && at(118).data.turn === 5 && at(118).data.reason.kind === 'completed');
  check('final rpc 222... occurs only in splice seq97/106 + user/message seq115', JSON.stringify(ev.filter((e) => JSON.stringify(e).includes('22200dc6-4cc4-4280-991c-9eab7b7a2bd6')).map((e) => [e.seq, e.type])) === JSON.stringify([[97, 'agent/inbox/spliced'], [106, 'agent/inbox/spliced'], [115, 'user/message']]));
  check('no turn 6; turns start [1..5], end [1..5] all completed; final turn is 5', JSON.stringify(ev.filter((e) => e.type === 'turn/start').map((e) => e.data.turn)) === '[1,2,3,4,5]' && JSON.stringify(ev.filter((e) => e.type === 'turn/end').map((e) => e.data.turn)) === '[1,2,3,4,5]' && ev.filter((e) => e.type === 'turn/end').every((e) => e.data.reason.kind === 'completed'));
  check('build1: seq78/79 same id/rpc, seq88 once in turn 4 step 3, seq91 completed', at(78).data.target === 'next-turn' && at(78).data.outcome === 'canceled' && at(79).data.target === 'next-step' && at(79).data.inserted[0].id === '31191803-ed53-42f3-9940-3c7e2623a9a3' && at(79).data.inserted[0].source.rpcId === 'c0fe66d6-bb4e-4c41-9957-5b4bad3d7771' && at(86).data.target === 'next-step' && at(87).data.step === 3 && at(88).type === 'user/message' && at(88).data.source.rpcId === 'c0fe66d6-bb4e-4c41-9957-5b4bad3d7771' && at(91).type === 'turn/end' && at(91).data.turn === 4 && at(91).data.reason.kind === 'completed');
  const human = ev.filter((e) => e.type === 'user/message' && e.data.source && e.data.source.kind === 'user');
  check('human user/messages 3->5->6->7; 4 new prompts (rpc list)', JSON.stringify(names.map((n) => host[n].sessionDetails.B.events.filter((e) => e.type === 'user/message' && e.data.source && e.data.source.kind === 'user').length)) === '[3,5,6,7]' && JSON.stringify(human.slice(3).map((e) => e.data.source.rpcId)) === JSON.stringify(['fa577c3e-2159-45ee-84cf-7605724fb8bb', 'c0fe66d6-bb4e-4c41-9957-5b4bad3d7771', 'e8f2b8b2-db06-4ddc-b340-b70cebbcc76d', '22200dc6-4cc4-4280-991c-9eab7b7a2bd6']));
  const splice = ev.filter((e) => e.type === 'agent/inbox/spliced' && e.seq >= 64);
  const nextStepIns = splice.filter((e) => e.data.target === 'next-step' && (e.data.inserted || []).length > 0);
  const canceled = splice.filter((e) => e.data.outcome === 'canceled');
  check('only 2 next-step inserts (both steer same id/rpc), only 2 canceled; no extra user inserts', nextStepIns.length === 2 && nextStepIns.every((e) => e.seq === 79 || e.seq === 106) && canceled.length === 2 && canceled.every((e) => e.seq === 78 || e.seq === 105));
  check('only 4 human-prompt next-turn inserts (64/70/92/97); no post-97 prompt insert', JSON.stringify(splice.filter((e) => e.data.target === 'next-turn' && (e.data.inserted || []).length > 0).map((e) => e.seq)) === '[64,70,92,97]');
  check('7 assistant/message-before? baseline 6; final 12 and +3 build1/+3 final', b1.sessionDetails.B.events.filter((e) => e.type === 'assistant/message').length === 9 && ha.sessionDetails.B.events.filter((e) => e.type === 'assistant/message').length === 12);
  check('host-queued has B events 101 & running true; after idle & 119', q.sessionDetails.B.eventCount === 101 && q.sessionDetails.B.queueState.running === true && ha.sessionDetails.B.eventCount === 119 && ha.sessionDetails.B.queueState.running === false);
});

// ------------------------------------------------------------------ home-stat
await group('home-stat & side effects', () => {
  const a = JSON.parse(fs.readFileSync(path.join(P2, 'home-stat-before.json'), 'utf8'));
  const b = JSON.parse(fs.readFileSync(path.join(P2, 'home-stat-after.json'), 'utf8'));
  const ka = Object.keys(a), kb = Object.keys(b);
  check('57 keys before/after, same key set', ka.length === 57 && kb.length === 57 && JSON.stringify([...ka].sort()) === JSON.stringify([...kb].sort()));
  const changed = ka.filter((k) => a[k].size !== b[k].size || a[k].mtimeMs !== b[k].mtimeMs);
  check('exactly 3 changed keys', changed.length === 3 && JSON.stringify(changed.map((k) => k.split('/').pop()).sort()) === JSON.stringify(['.credentials.yaml', 'session-a2962f22-26a1-48ed-9564-266919f1d270.json', 'session.v4.jsonl.zstd']), changed.map((k) => k.split('/').pop()).join(','));
  check('B log/projcache sizes+mtime; credentials stat 62671->64279 mtime', b['sessions/--%ENC_CWD%--/session-a2962f22-26a1-48ed-9564-266919f1d270/session.v4.jsonl.zstd'].size === 174503 && a['sessions/--%ENC_CWD%--/session-a2962f22-26a1-48ed-9564-266919f1d270/session.v4.jsonl.zstd'].size === 94129 && b['storages/session_projcache/sessions/session-a2962f22-26a1-48ed-9564-266919f1d270.json'].size === 30916 && a['storages/session_projcache/sessions/session-a2962f22-26a1-48ed-9564-266919f1d270.json'].size === 30252 && b['sessions/--%ENC_CWD%--/session-a2962f22-26a1-48ed-9564-266919f1d270/session.v4.jsonl.zstd'].mtimeMs === 1797619266332 && b['storages/session_projcache/sessions/session-a2962f22-26a1-48ed-9564-266919f1d270.json'].mtimeMs === 1797619266335 && a['.credentials.yaml'].size === 62671 && b['.credentials.yaml'].size === 64279 && a['.credentials.yaml'].mtimeMs === 1797617291186 && b['.credentials.yaml'].mtimeMs === 1797619282232);
  check('A log/projcache unchanged', a['sessions/--%ENC_CWD%--/session-814ba92c-3295-46fd-9962-ac26d6ae1fa3/session.v4.jsonl.zstd'].size === b['sessions/--%ENC_CWD%--/session-814ba92c-3295-46fd-9962-ac26d6ae1fa3/session.v4.jsonl.zstd'].size && a['storages/session_projcache/sessions/session-814ba92c-3295-46fd-9962-ac26d6ae1fa3.json'].mtimeMs === b['storages/session_projcache/sessions/session-814ba92c-3295-46fd-9962-ac26d6ae1fa3.json'].mtimeMs);
  check('24 %ENC_CWD% placeholders; no raw dash-encoded cwd key', Object.keys(a).filter((k) => k.startsWith('sessions/--%ENC_CWD%--/')).length === 24 && !JSON.stringify(a).includes('C-Users-') && !JSON.stringify(b).includes('C-Users-'));
  check('home-stat diff text documents 3 changes', (() => { const t = fs.readFileSync(path.join(P2, 'home-stat-diff.txt'), 'utf8'); return t.includes('changed 3') && t.includes('files 57 -> 57') && t.includes('.credentials.yaml size 62671 -> 64279'); })());
  check('credential delta 1608 B = 3 * 536 (3 new snapshots); observed arithmetic only', b['.credentials.yaml'].size - a['.credentials.yaml'].size === 1608 && 3 * 536 === 1608);
});

// ------------------------------------------------------------------ UI captures
const captured = {};
await group('UI captures: counts, steer row semantics, Toggle OFF', () => {
  const exp = {
    'ui-final-02-b-open.xml': { line: '事件 92 · 用户 5 · 助手 4 · 工具 10 · 隐藏 68', toggle: false },
    'ui-final-03-first-running.xml': { line: '事件 97 · 用户 6 · 助手 4 · 工具 10 · 隐藏 72', toggle: true },
    'ui-final-04-queue-pending.xml': { line: '事件 98 · 用户 6 · 助手 4 · 工具 10 · 隐藏 73', toggle: true },
    'ui-final-05-steer-pending.xml': { line: '事件 107 · 用户 6 · 助手 4 · 工具 12 · 隐藏 79', toggle: true },
    'ui-final-06-after-steer-done.xml': { line: '事件 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86', toggle: false },
  };
  for (const [f, ex] of Object.entries(exp)) {
    const attrs = []; walkNodes(JSON.parse(fs.readFileSync(path.join(P2, f), 'utf8')), attrs);
    const texts = attrs.map((a) => String(a.text || ''));
    captured[f] = { attrs, texts };
    check(f + ' event/user/tool/hidden line', texts.includes(ex.line));
    const toggles = attrs.filter((a) => a.type === 'Toggle');
    check(f + ' Toggle presence & OFF state', ex.toggle ? toggles.length === 1 && toggles[0].checked === 'false' && toggles[0].bounds === '[1122,2038][1242,2110]' : toggles.length === 0);
    check(f + ' 本机保存 row presence matches Toggle', texts.includes('本机保存') === ex.toggle);
  }
  const a04 = captured['ui-final-04-queue-pending.xml'];
  check('04: 排队中 + 待处理队列 1 条 + note + exact steer id + 提前注入 + 移除', a04.texts.includes('排队中') && a04.texts.includes('待处理队列 · 1 条') && a04.texts.some((t) => t.startsWith('已加入排队')) && a04.attrs.some((a) => a.id === 'composer-queue-steer-7f17b3a7-7535-4a77-8a36-1198d6f16ca0' && a.text === '提前注入' && a.bounds === '[945,1760][1125,1835]') && a04.texts.includes('移除') && a04.attrs.some((a) => a.id === 'composer-queue-item-7f17b3a7-7535-4a77-8a36-1198d6f16ca0'));
  const a05 = captured['ui-final-05-steer-pending.xml'];
  check('05: row 注入当前轮 + note + only 移除; no steer id/control; standalone 提前注入 absent', a05.texts.includes('注入当前轮') && a05.texts.includes('待处理队列 · 1 条') && a05.texts.some((t) => t.startsWith('已提前注入当前轮')) && a05.texts.includes('移除') && !a05.attrs.some((a) => String(a.id || '').startsWith('composer-queue-steer-')) && !a05.texts.includes('提前注入'));
  check('05 vs 04: same item id/row + preview, placement changed', a05.attrs.some((a) => a.id === 'composer-queue-item-7f17b3a7-7535-4a77-8a36-1198d6f16ca0') && a05.texts.includes('请只回复：P2-04F 最终注入成功。') && a04.texts.includes('请只回复：P2-04F 最终注入成功。'));
  check('06: reply + prompt #2 bubble, no queue/note/toggle, idle 发送', captured['ui-final-06-after-steer-done.xml'].texts.includes('P2-04F 最终注入成功。') && captured['ui-final-06-after-steer-done.xml'].texts.includes('请只回复：P2-04F 最终注入成功。') && captured['ui-final-06-after-steer-done.xml'].texts.includes('发送') && !captured['ui-final-06-after-steer-done.xml'].texts.includes('待处理队列'));
  const a02 = captured['ui-final-02-b-open.xml'];
  check('02: build1 result visible (提前注入成功), idle, no queue/toggle/draft rows', a02.texts.includes('P2-04F 提前注入成功。') && a02.texts.includes('请只回复：P2-04F 提前注入成功。') && a02.texts.includes('实时流 · 可发送') && !a02.texts.includes('待处理队列') && !a02.texts.includes('本机保存'));
  const a01 = fs.readFileSync(path.join(P2, 'ui-final-01-coldstart-list.xml'), 'utf8');
  const a07 = fs.readFileSync(path.join(P2, 'ui-final-07-final-list.xml'), 'utf8');
  check('01/07: 24 sessions, B title, refresh timestamps', a01.includes('共 24 个会话') && a07.includes('共 24 个会话') && a01.includes('撰写《排队》中文文章') && a07.includes('撰写《排队》中文文章') && a01.includes('刷新于 12-19 02:40') && a07.includes('刷新于 12-19 02:41'));
  const times = {
    'final-01-coldstart-list.jpeg': '2026-12-19T02:40:18.666+08:00', 'ui-final-01-coldstart-list.xml': '2026-12-19T02:40:18.177+08:00',
    'final-02-b-open.jpeg': '2026-12-19T02:40:21.995+08:00', 'ui-final-02-b-open.xml': '2026-12-19T02:40:21.462+08:00',
    'final-03-first-running.jpeg': '2026-12-19T02:40:36.684+08:00', 'ui-final-03-first-running.xml': '2026-12-19T02:40:36.194+08:00',
    'final-04-queue-pending.jpeg': '2026-12-19T02:40:47.637+08:00', 'ui-final-04-queue-pending.xml': '2026-12-19T02:40:47.166+08:00',
    'final-05-steer-pending.jpeg': '2026-12-19T02:41:01.269+08:00', 'ui-final-05-steer-pending.xml': '2026-12-19T02:41:00.778+08:00',
    'final-06-after-steer-done.jpeg': '2026-12-19T02:41:19.725+08:00', 'ui-final-06-after-steer-done.xml': '2026-12-19T02:41:19.283+08:00',
    'final-07-final-list.jpeg': '2026-12-19T02:41:25.417+08:00', 'ui-final-07-final-list.xml': '2026-12-19T02:41:24.961+08:00',
  };
  const mtBad = Object.entries(times).filter(([f, t]) => last8(fs.statSync(path.join(P2, f)).mtimeMs) !== t).map(([f]) => f);
  check('14 capture mtimes match README/device-facts table', mtBad.length === 0, mtBad.join(','));
  const tapMs = Date.parse('2026-12-19T02:40:59.313+08:00');
  const x5 = fs.statSync(path.join(P2, 'ui-final-05-steer-pending.xml')).mtimeMs;
  const j5 = fs.statSync(path.join(P2, 'final-05-steer-pending.jpeg')).mtimeMs;
  if (x5 - tapMs > 1000) soft('steer-wait-wording', 'host-facts says "0.45 s after steer tap capture 05 shows ..." and device-facts says "wait 0.45 s"; actual XML mtime is +' + (x5 - tapMs) + ' ms and JPEG +' + (j5 - tapMs) + ' ms after tap log 02:40:59.313. 0.45 s is likely the wait before dump/recv, not capture time; table mtimes (00.778/01.269) are exact; doc wording low only, state/order unaffected.');
});

// ------------------------------------------------------------------ source / tests / helper logic
await group('source static checks & helper probes', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'), 'utf8');
  const mod = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/composer/composer-queue.ts')).href);
  const help = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/composer/composer-queue.ts')).href);
  const ex = (t) => [...t.matchAll(/^export\s+(?:const|function|interface|type|class)\s+(\w+)/gm)].map((m) => m[1]);
  const baseQ = gitText('show', BASE + ':app/entry/src/main/ets/core/composer/composer-queue.ts');
  check('composer-queue exports 16 -> 19 (+3 helpers; 3 constants, 4 interfaces unchanged)', ex(baseQ).length === 16 && ex(fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/core/composer/composer-queue.ts'), 'utf8')).length === 19 && ['buildQueueSteerArgs', 'canSteerQueueItem', 'parseQueueSteerAccepted'].every((n) => ex(fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/core/composer/composer-queue.ts'), 'utf8')).includes(n)));
  const steer = mod.buildQueueSteerArgs(' session-abc ', ' msg-1 ');
  check('buildQueueSteerArgs exact shape + trims', JSON.stringify(steer) === JSON.stringify({ request: { sessionId: 'session-abc', itemId: 'msg-1', action: { kind: 'steer' } } }));
  check('buildQueueSteerArgs rejects empty/blank/overlong ids', mod.buildQueueSteerArgs('', 'x') === null && mod.buildQueueSteerArgs('s', '   ') === null && mod.buildQueueSteerArgs('s', 'x'.repeat(161)) === null && mod.buildQueueSteerArgs('x'.repeat(201), 's') === null);
  check('parseQueueSteerAccepted strict {accepted:true} only', mod.parseQueueSteerAccepted({ accepted: true }) === true && mod.parseQueueSteerAccepted({ accepted: 'true' }) === false && mod.parseQueueSteerAccepted({ accepted: 1 }) === false && mod.parseQueueSteerAccepted({}) === false && mod.parseQueueSteerAccepted(null) === false && mod.parseQueueSteerAccepted([]) === false);
  const item = (placement, id = 'i1') => ({ id, placement, rpcId: 'r1', text: 't' });
  check('canSteer only running && placement queued', mod.canSteerQueueItem(item('queued'), true) === true && mod.canSteerQueueItem(item('queued'), false) === false && mod.canSteerQueueItem(item('steering'), true) === false && mod.canSteerQueueItem(item('context'), true) === false);
  const emptyIdSteer = mod.canSteerQueueItem(item('queued', ''), true);
  if (emptyIdSteer) soft('empty-id-helper', 'canSteerQueueItem(id="", queued, running=true) === true; parser excludes empty ids and page buildQueueSteerArgs rejects them; unit test asserts true; helper-only edge, no page route');
  const start = src.indexOf('private steerQueuedItem');
  const end = src.indexOf('private ', start + 30);
  const block = src.slice(start, end);
  check('steerQueuedItem block found and calls sdk.call exactly once: session/updateQueue', start > 0 && end > start && (block.match(/sdk\.call\(/g) || []).length === 1 && block.includes("sdk.call('session/updateQueue'") && !block.includes("sdk.call('session/prompt'"));
  check('steer token increments at start; all late guards include token+session+screen+disposed (then & catch)', block.includes('composerQueueSteerToken += 1') && (block.match(/steerToken !== this\.composerQueueSteerToken/g) || []).length === 2 && block.includes('this.disposed') && block.includes('this.historySessionId !== sessionId') && block.includes("this.screen !== 'history'"));
  check('steer maps steer-unavailable + queue-item-not-found and no retry loop', block.includes("code === 'session/steer-unavailable'") && block.includes("code === 'session/queue-item-not-found'") && !block.includes('retry') && !block.includes('setTimeout'));
  const resetStart = src.indexOf('private resetComposerQueue');
  const resetBlock = src.slice(resetStart, resetStart + 800);
  check('reset clears steeringId and increments steer token', resetBlock.includes('this.composerQueueSteeringId = \'\'') && resetBlock.includes('this.composerQueueSteerToken += 1'));
  const busyStart = src.indexOf('private composerQueueBusy');
  const busyBlock = src.slice(busyStart, busyStart + 260);
  check('shared busy includes removingId + steeringId; both handlers guard busy', busyBlock.includes('composerQueueRemovingId.length > 0') && busyBlock.includes('composerQueueSteeringId.length > 0') && src.indexOf('composerQueueBusy()', src.indexOf('private removeQueuedItem')) > 0 && block.includes('this.composerQueueBusy()'));
  const keyNeedle = "(item: ComposerQueueItem) => item.id + ':' + item.placement + ':' + item.rpcId + ':' + item.text";
  check('ForEach key includes id:placement:rpcId:text', src.includes(keyNeedle), src.includes(keyNeedle) ? '' : 'key expression not found');
  check('queue row steer gate: placement queued && composerTurnRunning; steering row no steer button', src.includes("item.placement === 'queued' && this.composerTurnRunning") && src.includes("this.composerQueueSteeringId === item.id ? '注入中…' : '提前注入'") && src.includes("if (item.placement === 'queued' && this.composerTurnRunning) {"));
  check('canSteerQueueItem and buildQueueSteerArgs used in handler/UI', /if \(!canSteerQueueItem\(item, this\.composerTurnRunning\)\)/.test(src) && src.includes('buildQueueSteerArgs(sessionId, item.id)'));
  const test = fs.readFileSync(path.join(ROOT, 'tests/unit/composer-queue.test.ts'), 'utf8');
  check('tests include +3 P2-04f cases and 17 total', (test.match(/^test\(/gm) || []).length === 17 && (test.match(/^test\('P2-04f:/gm) || []).length === 3);
  if (src.includes("this.composerQueueError =") && /this\.composerQueueError = '当前轮不再接受提前注入/.test(src) && /this\.composerQueueError = '提前注入回执异常/.test(src)) {
    if (/this\.composerQueueError = '';/.test(src.slice(src.indexOf('private refreshComposerQueue'), src.indexOf('private removeQueuedItem')))) soft('error-cleared-by-refresh', 'steer failures set composerQueueError then immediately call refreshComposerQueue, whose success path sets composerQueueError=""; specific unavailable/not-found text is transient and then cleared. Error paths not device-injected; inherited remove pattern; low UX, not core/device/evidence');
  }
});

// ------------------------------------------------------------------ author docs / checkboxes / whitespace
await group('author docs state (HEAD), checkboxes & hygiene', () => {
  const acc = headText('docs/native-acceptance.md');
  const caps = headText('docs/native-capabilities.md');
  const ws = headText('docs/native-workspace.md');
  const readme = fs.readFileSync(path.join(P2, 'README.md'), 'utf8');
  check('acceptance has P2-04f row + §4X + top note + ledger row (HEAD)', acc.includes('| P2-04f |') && acc.includes('## 4X. P2-04f/P1-05e') && acc.includes('P2-04f/P1-05e Composer 待排队项提前注入当前轮切片') && acc.includes('| 2026-12-19 02:41 +08 | **P2-04f'));
  check('acceptance author state says red pending / not complete (HEAD)', acc.includes('待 red 独立复核') && acc.includes('P2-04f') && acc.includes('red PENDING'));
  check('README has Q-L1..Q-L8, build1/key, Host events, no overclaim pass', ['Q-L1', 'Q-L2', 'Q-L3', 'Q-L4', 'Q-L5', 'Q-L6', 'Q-L7', 'Q-L8'].every((q) => readme.includes('**' + q + '**')) && readme.includes('build1') && readme.includes('ForEach') && readme.includes('PENDING') && !readme.includes('red 独立复核：通过'));
  check('caps §25 + workspace P2-04f note exist (HEAD)', caps.includes('## 25. P2-04f/P1-05e') && caps.includes('待 red 独立复核') && ws.includes('P2-04f/P1-05e Composer 待排队项提前注入当前轮切片'));
  const baseWs = gitText('show', BASE + ':docs/native-workspace.md');
  const wsLines = ws.split('\n'), baseWsLines = baseWs.split('\n');
  const box = (s, re) => s.split('\n').filter((l) => re.test(l));
  const p2base = box(baseWs, /^- \[[ x]\] \*\*P2-0[1-6]/), p2now = box(ws, /^- \[[ x]\] \*\*P2-0[1-6]/);
  const p1base = box(baseWs, /^- \[[ x]\].*\*\*P1-05/), p1now = box(ws, /^- \[[ x]\].*\*\*P1-05/);
  check('P2 six boxes + P1-05 remain [ ] and unchanged from baseline', p2base.length === 6 && JSON.stringify(p2base) === JSON.stringify(p2now) && p2now.every((l) => l.startsWith('- [ ]')) && p1base.length === 1 && JSON.stringify(p1base) === JSON.stringify(p1now) && p1now[0].startsWith('- [ ]'));
  const docsDit = gitText('diff', '--numstat', BASE, AUTHOR, '--', 'docs');
  const docsNum = docsDit.trim().split('\n').map((l) => l.split('\t'));
  check('docs changes are pure additions (0 deletions); 22+11+2 lines', docsNum.length === 3 && docsNum.every((r) => Number(r[1]) === 0) && JSON.stringify(docsNum.map((r) => Number(r[0])).sort((a, b) => a - b)) === '[2,11,22]', docsDit.trim());
  check('author caps §25 ends without trailing newline (hygiene only)', !caps.endsWith('\n'));
  soft('caps-eof-newline', 'docs/native-capabilities.md §25 new final line has no trailing LF (last byte 0x82, UTF-8 "。"); baseline had LF; doc-only hygiene');
  const dc = (() => { try { return gitText('diff', '--check', BASE, AUTHOR); } catch (e) { return String(e.stdout || e.message || e); } })();
  const dcWarn = dc.split('\n').filter((l) => /new blank line at EOF/.test(l));
  check('git diff --check only 3 new blank-line-at-EOF warnings', dcWarn.length === 3, dcWarn.join(' | '));
  if (dcWarn.length) soft('diff-check-eof-blank', 'git diff --check exits 2: new blank line at EOF in capture.ps1, host-capture.mjs, hostdiff.cjs (newline-only, scripts valid; no CR)');
  check('no CR in changed docs (HEAD)', !acc.includes('\r') && !caps.includes('\r') && !ws.includes('\r'));
  check('author state does not check P2/P1-05; all P2-04f author notes are pending', !/^- \[x\].*\*\*P2-0[1-6]/.test(ws) && !/^- \[x\].*\*\*P1-05/.test(ws));
});

// ------------------------------------------------------------------ tests & evidence logs
await group('independent test logs', () => {
  const u = fs.readFileSync(path.join(P2, 'red-audit/unit-tests-red.txt'), 'utf8');
  const f = fs.readFileSync(path.join(P2, 'red-audit/composer-queue-focused-red.txt'), 'utf8');
  check('independent unit log: 255 tests / 255 pass / 0 fail', /^ℹ tests 255$/m.test(u) && /^ℹ pass 255$/m.test(u) && /^ℹ fail 0$/m.test(u));
  check('independent focused log: 17 tests / 17 pass / 0 fail', /^ℹ tests 17$/m.test(f) && /^ℹ pass 17$/m.test(f) && /^ℹ fail 0$/m.test(f));
  check('25 unit test files present', fs.readdirSync(path.join(ROOT, 'tests/unit')).filter((n) => n.endsWith('.test.ts')).length === 25);
  const au = fs.readFileSync(path.join(P2, 'unit-tests.txt'), 'utf8'), af = fs.readFileSync(path.join(P2, 'composer-queue-focused.txt'), 'utf8');
  check('author unit/focused evidence counts match independent run', /^ℹ tests 255$/m.test(au) && /^ℹ pass 255$/m.test(au) && /^ℹ tests 17$/m.test(af) && /^ℹ pass 17$/m.test(af));
  check('author focused log contains 3 P2-04f tests', (af.match(/^✔ P2-04f:/gm) || []).length === 3);
});

// ------------------------------------------------------------------ soft: host-capture pairing disclosure
await group('host snapshot helper disclosure observation', () => {
  const hc = fs.readFileSync(path.join(P2, 'host-capture.mjs'), 'utf8');
  const prompt = fs.readFileSync(path.join(ROOT, 'tools/native-p05/prompt.mjs'), 'utf8');
  const pairing = fs.readFileSync(path.join(ROOT, 'tools/native-probe/lib/pairing.mjs'), 'utf8');
  const callsPair = /import\s*\{[^}]*pairRemote[^}]*\}\s*from/.test(hc) && hc.includes('await pairRemote(');
  const definesOfficialFlow = prompt.includes('export async function pairRemote') && prompt.includes('pairAndApprove({ origin: owner.origin, token: owner.token })') && pairing.includes("pairingPost(origin, 'request'") && pairing.includes("ownerRpc(origin, ownerCookie, 'remoteConnection/decidePairing'") && pairing.includes("pairingPost(origin, 'status'");
  check('host-capture imports/calls pairRemote; pairRemote runs official pairing request/decide/status flow (code facts)', callsPair && definesOfficialFlow);
  check('3 new host snapshots (build1-after/queued/after) each call host-capture => 3 new pairings; host-before copied; credential +1608 = 3x536', fs.readFileSync(path.join(P2, 'host-capture.mjs'), 'utf8').includes('const paired = await pairRemote') && ['host-build1-after.json', 'host-queued.json', 'host-after.json'].every((n) => fs.existsSync(path.join(P2, n))));
  soft('host-capture-pairing-disclosure', 'host-capture.mjs calls pairRemote for each of 3 new snapshots; pairRemote performs official pairing (request/owner approve/status) which issues a new dsh-remote cookie; Host remote-credentials saves it via credentials.modifyRecord -> .credentials.yaml. Credential delta 1608 B = 3x536 B; mtime 02:41:22.232 aligns with host-after 02:41:22.298. Author docs call snapshots read-only and say credentials stat-only/not attributed, without disclosing this helper-caused credential-store write. Recommend doc-only disclosure (likely inherited from P2-04e; does not change queue/Host session events or app write ledger).');
});

// ------------------------------------------------------------------ final
const pass = fails.length === 0;
const out = [];
out.push('== P2-04f red-verifier independent checks (read-only; author HEAD d79231d) ==');
out.push('generatedAt: ' + new Date().toISOString());
out.push('object: HEAD ' + AUTHOR + ' (author docs/evidence) / feat ' + FEAT + ' / baseline ' + BASE);
out.push('scope: chain/scope, manifest 39/40, HAP, 4 Host snapshots/events, home-stat, 7+7 captures, static source/helper probes, author docs/checkboxes, independent test logs.');
out.push('note: docs checks read HEAD blobs (author state); red acceptance notes/red-audit are not part of author manifest yet.');
out.push('');
out.push(...lines);
out.push('');
out.push('== soft observations (not hard failures) ==');
for (const s of softs) out.push('- ' + s);
out.push('');
out.push('CHECKS: ' + checked + ' total, ' + (checked - fails.length) + ' pass, ' + fails.length + ' fail; SOFT: ' + softs.length);
out.push('RESULT: ' + (pass ? 'PASS' : 'FAIL'));
for (const f of fails) out.push('FAILED: ' + f);
fs.writeFileSync(path.join(P2, 'red-audit/checks.txt'), out.join('\n') + '\n');
console.log('checks:', checked, 'pass:', checked - fails.length, 'fail:', fails.length, 'soft:', softs.length, 'RESULT:', pass ? 'PASS' : 'FAIL');
for (const f of fails) console.log('FAIL', f);
for (const s of softs) console.log('SOFT', s);
process.exitCode = pass ? 0 : 1;
