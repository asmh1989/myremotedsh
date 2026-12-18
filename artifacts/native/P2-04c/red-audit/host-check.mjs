// red-verifier P2-04c independent Host snapshot / zstd log / projcache / home-inventory check.
// Read-only. Never reads .credentials.yaml content; only metadata/size (and author temp
// inventory metadata). Does not print full user paths or credential hash values.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const DIR = 'artifacts/native/P2-04c';
const OUT = path.join(DIR, 'red-audit/host-check.txt');
const tmp = os.tmpdir();
const runtime = path.join(tmp, 'dsh-native-p04');
const home = path.join(runtime, 'home');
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
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const findings = [];

const a = JSON.parse(fs.readFileSync(path.join(DIR, 'host-before.json'), 'utf8'));
const b = JSON.parse(fs.readFileSync(path.join(DIR, 'host-after.json'), 'utf8'));
const hd = JSON.parse(fs.readFileSync(path.join(DIR, 'host-diff.json'), 'utf8'));
const readme = fs.readFileSync(path.join(DIR, 'README.md'), 'utf8');
const hf = fs.readFileSync(path.join(DIR, 'host-facts.txt'), 'utf8');
const diffCjs = fs.readFileSync(path.join(DIR, 'host-diff.cjs'), 'utf8');

function zstdFrames(buf) {
  const M = 0xfd2fb528;
  const frames = [];
  let o = 0;
  while (o < buf.length) {
    const start = o;
    if (buf.readUInt32LE(o) !== M) throw new Error('bad zstd magic at ' + o);
    o += 4;
    const d = buf.readUInt8(o++);
    const fcsFlag = d >>> 6;
    const singleSegment = (d & 0x20) !== 0;
    const checksum = (d & 0x04) !== 0;
    const dictFlag = d & 0x03;
    const dictBytes = dictFlag === 3 ? 4 : dictFlag;
    const fcsBytes = fcsFlag === 0 ? (singleSegment ? 1 : 0) : 1 << fcsFlag;
    o += (singleSegment ? 0 : 1) + dictBytes + fcsBytes;
    for (;;) {
      const h = buf.readUIntLE(o, 3); o += 3;
      const last = (h & 1) !== 0;
      const blockType = (h >>> 1) & 3;
      const blockSize = h >>> 3;
      o += blockType === 1 ? 1 : blockSize;
      if (last) break;
    }
    if (checksum) o += 4;
    frames.push([start, o]);
  }
  return frames;
}
function decodeZstd(p) {
  const buf = fs.readFileSync(p);
  let txt = '';
  for (const [s, e] of zstdFrames(buf)) txt += zlib.zstdDecompressSync(buf.subarray(s, e)).toString('utf8');
  return { bytes: buf.length, mtime: fs.statSync(p).mtime.toISOString(), records: txt.split('\n').filter(Boolean).map(l => JSON.parse(l)), sha: sha(buf) };
}

// ---------------- snapshots ----------------
ck('host-before/after: capturedAt, count/sessions, workspace baseline 2 projects; archived/pinned []; workspace byte-identical', () => {
  eq(a.capturedAt, '2026-12-18T16:58:09.319Z');
  eq(b.capturedAt, '2026-12-18T17:01:50.511Z');
  eq(a.count, 24); eq(b.count, 24); eq(a.sessions.length, 24); eq(b.sessions.length, 24);
  eq(a.schema, b.schema); eq(a.sanitized, true); eq(b.sanitized, true);
  ok(a.workspaceFollowBaseline.items.length === 2 && b.workspaceFollowBaseline.items.length === 2);
  eq(a.workspaceFollowBaseline.archivedSessionIds, []); eq(b.workspaceFollowBaseline.archivedSessionIds, []);
  eq(a.workspaceFollowBaseline.pinnedSessionIds, []); eq(b.workspaceFollowBaseline.pinnedSessionIds, []);
  eq(JSON.stringify(a.workspaceFollowBaseline), JSON.stringify(b.workspaceFollowBaseline), 'workspaceEqual');
  ok(!JSON.stringify(a).includes('C:\\\\Users'), 'before snapshot must be sanitized');
  ok(!JSON.stringify(b).includes('C:\\\\Users'), 'after snapshot must be sanitized');
});

ck('snapshot diff: 24->24, no add/remove, exactly 2 changed rows; A/B fields exactly as documented; other 22 identical', () => {
  eq(a.sessions.filter(x => !b.sessions.some(y => y.sessionId === x.sessionId)).length, 0);
  eq(b.sessions.filter(x => !a.sessions.some(y => y.sessionId === x.sessionId)).length, 0);
  const changed = [];
  for (const x of a.sessions) {
    const y = b.sessions.find(s => s.sessionId === x.sessionId);
    const field = {};
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) field[k] = [x[k], y[k]];
    if (Object.keys(field).length) changed.push({ id: x.sessionId, field });
  }
  eq(changed.length, 2);
  const A = 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3';
  const B = 'session-a2962f22-26a1-48ed-9564-266919f1d270';
  eq(changed.find(c => c.id === A).field, {
    title: [null, 'P2-04C 模型选择通过'],
    blank: [true, false],
    projectionsAsOfSeq: [3, 22],
    updatedAt: [1797600761919, 1797613269095],
    updatedAtIso: ['2026-12-18T13:32:41.919Z', '2026-12-18T17:01:09.095Z'],
  });
  eq(changed.find(c => c.id === B).field, { projectionsAsOfSeq: [3, 4] });
  const strip = (o) => { const c = { ...o }; delete c.title; delete c.blank; delete c.projectionsAsOfSeq; delete c.updatedAt; delete c.updatedAtIso; return c; };
  for (const id of [A, B]) eq(strip(a.sessions.find(s => s.sessionId === id)), strip(b.sessions.find(s => s.sessionId === id)), id + ' invariant fields');
});

ck('host-diff.json matches independent recomputation (2 changed rows; changedSessionCount=2; notes carry build2/build3 + no-zero-write + credential caveat)', () => {
  eq(hd.changedSessionCount, 2);
  eq(hd.changedSessions.map(x => x.sessionId).sort(), ['session-814ba92c-3295-46fd-9962-ac26d6ae1fa3', 'session-a2962f22-26a1-48ed-9564-266919f1d270'].sort());
  const notes = (hd.notes || []).join(' ');
  ok(/build\s*2/i.test(notes) && /build\s*3/i.test(notes), 'build attribution notes');
  ok(/Do not write "zero Host writes/i.test(hf) || /不得写/.test(readme), 'no-zero-write caveat in host-facts/README');
  ok(/content not read\/copied\/hashed/i.test(notes), 'author note currently claims not hashed (see finding F-2)');
  ok(diffCjs.includes('content not read/copied/hashed'), 'host-diff.cjs note also claims not hashed');
});

// ---------------- zstd session logs ----------------
const sessRoot = path.join(home, 'sessions');
const cwdDir = fs.readdirSync(sessRoot).find(n => /native-p04-b-same-name--$/.test(n));
ok(cwdDir, 'A/B session cwd dir');
const A = 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3';
const B = 'session-a2962f22-26a1-48ed-9564-266919f1d270';
const aLog = decodeZstd(path.join(sessRoot, cwdDir, A, 'session.v4.jsonl.zstd'));
const bLog = decodeZstd(path.join(sessRoot, cwdDir, B, 'session.v4.jsonl.zstd'));

ck('A log: 26435 B, 24 records = header + 23 events seq0..22; mtime 17:01:11.387Z; B log 556 B, 6 records = header + 5 events seq0..4; mtime 16:59:55.882Z', () => {
  eq(aLog.bytes, 26435); eq(aLog.records.length, 24); eq(bLog.bytes, 556); eq(bLog.records.length, 6);
  eq(aLog.mtime, '2026-12-18T17:01:11.387Z'); eq(bLog.mtime, '2026-12-18T16:59:55.882Z');
  eq(aLog.records[0].type, 'session'); eq(bLog.records[0].type, 'session');
  eq(aLog.records.slice(1).map(x => x.seq), Array.from({ length: 23 }, (_, i) => i));
  eq(bLog.records.slice(1).map(x => x.seq), [0, 1, 2, 3, 4]);
});

ck('A event types: expected 23-event sequence (seq4 model/selection; seq10 user/message; seq15 request/header; seq19 assistant/message; seq21 turn/end; seq22 title)', () => {
  eq(aLog.records.slice(1).map(x => x.type), [
    'permission/preset', 'sandbox/mode', 'approval/policy', 'session/end-seed', 'model/selection',
    'agent/inbox/spliced', 'turn/start', 'agent/inbox/spliced', 'step/start', 'system/message',
    'user/message', 'user/message', 'user/message', 'user/message', 'user/message',
    'request/header', 'request/context', 'session/title', 'session/title-llm-request', 'assistant/message',
    'step/end', 'turn/end', 'session/title',
  ]);
  const ev = Object.fromEntries(aLog.records.slice(1).map(x => [x.seq, x]));
  eq(ev[4].data, { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' });
  eq(ev[10].data.source.kind, 'user');
  ok(/^[0-9a-f-]{36}$/.test(ev[10].data.source.rpcId));
  eq(ev[10].data.source.clientTimeZone, 'Asia/Shanghai');
  eq(ev[10].data.content, [{ type: 'text', text: '请只回复：P2-04C 模型选择通过。' }]);
  eq(ev[10].data.role, 'user');
  eq(ev[11].data.source.kind, 'runtime-context'); eq(ev[12].data.source.kind, 'ptc-mode'); eq(ev[13].data.source.kind, 'skill-catalog'); eq(ev[14].data.source.kind, 'time-context');
  eq(ev[15].data.header.config.provider, 'np');
  eq(ev[15].data.header.config.model, 'vigo-dsv41-flash');
  eq(ev[15].data.header.config.reasoningEffort, 'high');
  eq(ev[15].data.header.adapterDefaults, { maxTokens: true });
  eq(ev[19].data.message.content[0].type, 'reasoning');
  eq(ev[19].data.message.content[0].text.length, 105);
  eq(ev[19].data.message.content[1], { type: 'text', text: 'P2-04C 模型选择通过。' });
  eq(ev[19].data.message.source.provider, 'np'); eq(ev[19].data.message.source.model, 'vigo-dsv41-flash');
  eq(ev[21].data.reason, { kind: 'completed' });
  eq(ev[22].data.title, 'P2-04C 模型选择通过');
  // counts for device header: 23 events / 1 user / 1 assistant / 0 tools / 21 hidden.
  eq(aLog.records.slice(1).filter(x => x.type === 'user/message' && x.data.source.kind === 'user').length, 1);
  eq(aLog.records.slice(1).filter(x => x.type === 'assistant/message').length, 1);
  eq(aLog.records.slice(1).filter(x => x.type === 'tool/call' || x.type === 'tool/result').length, 0);
});

ck('B events are NOT only model/selection: seq0 permission/preset, seq1 sandbox/mode, seq2 approval/policy, seq3 session/end-seed, seq4 model/selection low; 0 user / 0 assistant', () => {
  const evs = bLog.records.slice(1);
  eq(evs.map(x => x.type), ['permission/preset', 'sandbox/mode', 'approval/policy', 'session/end-seed', 'model/selection']);
  eq(evs[4].data, { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' });
  eq(evs.filter(x => x.type === 'user/message').length, 0);
  eq(evs.filter(x => x.type === 'assistant/message').length, 0);
});

ck('event timestamps: A seq4 00:58:35.276+08, B seq4 00:59:55.679+08, A seq10 01:01:09.095+08; seq19 01:01:11.006; turn/end 01:01:11.009; title 01:01:11.178', () => {
  const ev = Object.fromEntries(aLog.records.slice(1).map(x => [x.seq, x]));
  eq(new Date(ev[4].time).toISOString(), '2026-12-18T16:58:35.276Z');
  eq(new Date(bLog.records[5].time).toISOString(), '2026-12-18T16:59:55.679Z');
  eq(new Date(ev[10].time).toISOString(), '2026-12-18T17:01:09.095Z');
  eq(new Date(ev[19].time).toISOString(), '2026-12-18T17:01:11.006Z');
  eq(new Date(ev[21].time).toISOString(), '2026-12-18T17:01:11.009Z');
  eq(new Date(ev[22].time).toISOString(), '2026-12-18T17:01:11.178Z');
});

ck('build attribution holds: A High event (00:58:35.276) precedes build3 install (00:59:38.192) -> build2 intermediate; B Low (00:59:55.679) + prompt (01:01:09.095) follow build3 install -> build3 final', () => {
  const evA = Object.fromEntries(aLog.records.slice(1).map(x => [x.seq, x]));
  const build3InstallEnd = Date.parse('2026-12-18T16:59:38.714Z');
  const build2InstallStart = Date.parse('2026-12-18T16:58:09.524Z');
  ok(evA[4].time >= build2InstallStart && evA[4].time < build3InstallEnd);
  ok(bLog.records[5].time >= build3InstallEnd);
  ok(evA[10].time > bLog.records[5].time);
  // A log mtime after prompt; B log mtime right after B selection
  ok(Date.parse(aLog.mtime) > evA[22].time);
  ok(Math.abs(Date.parse(bLog.mtime) - bLog.records[5].time) < 1000);
});

// ---------------- projcache ----------------
const projDir = path.join(home, 'storages/session_projcache/sessions');
const aProj = JSON.parse(fs.readFileSync(path.join(projDir, A + '.json'), 'utf8'));
const bProj = JSON.parse(fs.readFileSync(path.join(projDir, B + '.json'), 'utf8'));

ck('projcache A/B: ms rows + expected projection view; file sizes/mtimes 28798/3614 and 17:01:16.185Z/17:00:00.687Z; view next=pending??lastUsed -> A High/High, B Low', () => {
  const ap = fs.statSync(path.join(projDir, A + '.json'));
  const bp = fs.statSync(path.join(projDir, B + '.json'));
  eq(ap.size, 28798); eq(bp.size, 3614);
  eq(ap.mtime.toISOString(), '2026-12-18T17:01:16.185Z');
  eq(bp.mtime.toISOString(), '2026-12-18T17:00:00.687Z');
  const am = aProj.record.rows.modelSelection;
  const bm = bProj.record.rows.modelSelection;
  eq(am.val, { lastUsed: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'high' }, pending: null });
  eq(bm.val, { lastUsed: null, pending: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' } });
  const view = (m) => ({ lastUsed: m.val.lastUsed, next: m.val.pending ?? m.val.lastUsed });
  eq(view(am), { lastUsed: am.val.lastUsed, next: am.val.lastUsed });
  eq(view(bm), { lastUsed: null, next: bm.val.pending });
  eq(am.seq, 22); eq(bm.seq, 4);
});

// ---------------- author home inventory metadata (no credential content) ----------------
const inv = {};
for (const f of ['p204c-home-before.json', 'p204c-home-now.json', 'p204c-home-mid-build2-sanitized.json', 'p204c-home-after.json']) {
  const p = path.join(tmp, f);
  if (fs.existsSync(p)) inv[f] = { mtime: fs.statSync(p).mtime.toISOString(), data: JSON.parse(fs.readFileSync(p, 'utf8')), script: null };
}
const hometreePath = path.join(tmp, 'p204c-hometree.cjs');
const hometree = fs.existsSync(hometreePath) ? fs.readFileSync(hometreePath, 'utf8') : '';

ck('author home inventory metadata: before/after 57 entries; only 5 differ (A/B logs + projcache + .credentials.yaml); profile patch & workspace unchanged; build2-mid state 56 entries (sanitized) has A 557/proj 3615/patch 1463', () => {
  const before = inv['p204c-home-before.json'].data, after = inv['p204c-home-after.json'].data, mid = inv['p204c-home-mid-build2-sanitized.json'].data;
  eq(Object.keys(before).length, 57); eq(Object.keys(after).length, 57); eq(Object.keys(mid).length, 56);
  const changed = Object.keys(before).filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k])).sort();
  eq(changed.length, 5);
  ok(changed.some(k => /session-814ba92c.*session\.v4\.jsonl\.zstd$/.test(k)));
  ok(changed.some(k => /session-a2962f22.*session\.v4\.jsonl\.zstd$/.test(k)));
  ok(changed.some(k => /projcache\/sessions\/session-814ba92c/.test(k)));
  ok(changed.some(k => /projcache\/sessions\/session-a2962f22/.test(k)));
  ok(changed.some(k => k === '.credentials.yaml'));
  eq(before['profiles/web/cordis.patch.yml'], after['profiles/web/cordis.patch.yml']);
  eq(before['storages/workspace.json'], after['storages/workspace.json']);
  const findKey = (d, re) => Object.keys(d).find(k => re.test(k));
  const aKey = findKey(before, /session-814ba92c.*session\.v4\.jsonl\.zstd$/);
  const bKey = findKey(before, /session-a2962f22.*session\.v4\.jsonl\.zstd$/);
  const apKey = findKey(before, /projcache\/sessions\/session-814ba92c/);
  const bpKey = findKey(before, /projcache\/sessions\/session-a2962f22/);
  eq([before[aKey].size, after[aKey].size], [431, 26435]);
  eq([before[bKey].size, after[bKey].size], [431, 556]);
  eq([before[apKey].size, after[apKey].size], [3550, 28798]);
  eq([before[bpKey].size, after[bpKey].size], [3550, 3614]);
  eq([before['.credentials.yaml'].size, after['.credentials.yaml'].size], [56641, 58249]);
  eq([before['profiles/web/cordis.patch.yml'].size, after['profiles/web/cordis.patch.yml'].size], [1462, 1462]);
  // build2 intermediate state (sanitized inventory; no credential entry)
  eq([mid[aKey].size, mid[bKey].size, mid[apKey].size, mid[bpKey].size, mid['profiles/web/cordis.patch.yml'].size], [557, 431, 3615, 3550, 1463]);
  ok(!('.credentials.yaml' in mid), 'mid sanitized omits credentials');
  ok(/readFileSync\(p\)/.test(hometree) && /createHash\('sha256'\)/.test(hometree), 'hometree reads all files + hashes');
});

ck('F-1 evidence: temp before/now/after inventories contain .credentials.yaml sha256+size; raw now/mid still include it; sanitized mid drops it; contradicts "content never read/copied/hashed" claims', () => {
  const before = inv['p204c-home-before.json'].data, after = inv['p204c-home-after.json'].data, now = inv['p204c-home-now.json'].data, mid = inv['p204c-home-mid-build2-sanitized.json'].data;
  ok(before['.credentials.yaml'] && typeof before['.credentials.yaml'].sha256 === 'string' && before['.credentials.yaml'].sha256.length === 64);
  ok(after['.credentials.yaml'] && typeof after['.credentials.yaml'].sha256 === 'string' && after['.credentials.yaml'].sha256.length === 64);
  ok(now['.credentials.yaml'] && typeof now['.credentials.yaml'].sha256 === 'string' && now['.credentials.yaml'].size === 57043);
  ok(!('.credentials.yaml' in mid));
  ok(inv['p204c-home-before.json'].mtime === '2026-12-18T16:58:09.510Z');
  ok(inv['p204c-home-after.json'].mtime === '2026-12-18T17:01:50.680Z');
  findings.push({
    id: 'F-2',
    severity: 'doc/evidence must-fix (MF-2, no code/HAP change)',
    title: 'Author claims .credentials.yaml was never read/copied/hashed, but temp home inventory hashed it (and hometree reads every file).',
    detail: 'p204c-hometree.cjs does fs.readFileSync(p) on all home files and stores sha256+size; p204c-home-before/now/after.json include a .credentials.yaml entry with a 64-hex sha256 + size (values not printed; before 56641 -> now 57043 -> after 58249); p204c-home-mid-build2-sanitized.json drops that entry. Content is not in repo and hash is not committed, but the words "未读取/未复制/未哈希", "never read, copied or hashed", "not read/copied/hashed" in README/host-facts/host-diff.json/cjs/manifest/leak-scan/acceptance/caps are factually wrong. Correct wording: app never reads it; author temp inventory read bytes in-process to compute sha256+size for change detection; content never printed/copied into repo; no credential hash committed; temp inventory only in %TEMP%.',
  });
});

ck('current runtime read-only stat: home 57 files; A/B log+projcache, profile patch 1462, workspace hash & cordis.patch content low intact; .credentials.yaml size now 58651 @ 01:08:00.578+08 (post-evidence drift; content NOT read)', () => {
  const files = [];
  (function walk(d, rel) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name), r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(p, r); else files.push(r); } })(home, '');
  eq(files.length, 57);
  const aKey = files.find(k => /session-814ba92c.*session\.v4\.jsonl\.zstd$/.test(k));
  const bKey = files.find(k => /session-a2962f22.*session\.v4\.jsonl\.zstd$/.test(k));
  eq(fs.statSync(path.join(home, aKey)).size, 26435); eq(fs.statSync(path.join(home, bKey)).size, 556);
  eq(sha(fs.readFileSync(path.join(home, aKey))), aLog.sha); eq(sha(fs.readFileSync(path.join(home, bKey))), bLog.sha);
  eq(fs.statSync(path.join(home, 'profiles/web/cordis.patch.yml')).size, 1462);
  const patch = fs.readFileSync(path.join(home, 'profiles/web/cordis.patch.yml'), 'utf8');
  ok(/reasoningEffort:\s*low/.test(patch));
  eq(sha(fs.readFileSync(path.join(home, 'storages/workspace.json'))), inv['p204c-home-after.json'].data['storages/workspace.json'].sha256);
  const cs = fs.statSync(path.join(home, '.credentials.yaml'));
  eq(cs.size, 58651, 'current credential-store size (post-evidence drift)');
  ok(cs.mtime.toISOString().startsWith('2026-12-18T17:08:00'), 'current mtime 17:08Z');
  findings.push({
    id: 'F-3',
    severity: 'low / informational (post-evidence runtime drift; not a P2-04c defect)',
    title: '.credentials.yaml current stat differs from author after-snapshot (58249 -> 58651, mtime 17:08:00.578Z), after evidence window.',
    detail: 'Read-only stat at review time: home still 57 files; A/B logs (26435/556), profile patch 1462, workspace hash equal; only credential store size/mtime drifted after author after-snapshot (17:01:50Z). Content was NOT read. Do not attribute this drift to P2-04c or treat author 01:01:50 58249 B as false.',
  });
});

// ---------------- Host source contract (DSH rc.3 snapshot, read-only) ----------------
const srcRoot = path.join(tmp, 'dsh-src-rc3');
if (fs.existsSync(srcRoot)) {
  ck('DSH rc.3 source contract: selectModel preserves omitted effort and returns {selected}; modelSelection view next=pending??lastUsed; ModelCatalog.failures is ModelCatalogFailure[]', () => {
    const cmd = fs.readFileSync(path.join(srcRoot, 'dsh-api-session-controller/src/commands.ts'), 'utf8');
    ok(cmd.includes('...(request.reasoningEffort === undefined') && cmd.includes('return { selected: { ...selected } }'));
    ok(cmd.includes('void this.ctx.agentDefaultModel.saveSelection(selected)'));
    const ms = fs.readFileSync(path.join(srcRoot, 'dsh-agent/src/model-selection.ts'), 'utf8');
    ok(ms.includes('next: state.pending ?? state.lastUsed'));
    const st = fs.readFileSync(path.join(srcRoot, 'dsh-api-settings-controller/src/types.ts'), 'utf8');
    ok(st.includes('readonly failures: readonly ModelCatalogFailure[]'));
    ok(st.includes('readonly failures: readonly ModelCatalogFailure[]') && /interface ModelCatalogFailure/.test(st));
    const mt = fs.readFileSync(path.join(srcRoot, 'dsh-api-settings-controller/src/models.ts'), 'utf8');
    ok(mt.includes('failures: catalog.flatMap(item => item.kind === \'failure\' ? [item.failure] : [])'));
  });
} else {
  findings.push({ id: 'F-4', severity: 'info', title: 'DSH rc.3 source snapshot not present in TEMP at review time; source-contract assertion skipped (not used as repo evidence).', detail: 'Host shape check relies on author observations + source snapshot noted in review.' });
}

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04c independent Host snapshot / zstd log / projcache / home-inventory check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('scope: host-before/after.json + author temp home-inventory metadata (no credential content) + original runtime (read-only) + DSH rc.3 source snapshot (read-only). Full user paths and credential hash values are not printed.');
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('findings: ' + findings.length);
for (const f of findings) {
  lines.push('FINDING ' + f.id + ' [' + f.severity + '] - ' + f.title);
  lines.push('  ' + f.detail);
}
lines.push('notes:');
lines.push('- Host event truth for B: 5 records = 3 setup + session/end-seed + model/selection (low); 0 user/0 assistant. README §5 "仅 model/selection" and host-facts line 25 are false -> MF-1 doc-only (author accepted; see static-check).');
lines.push('- "tap" times 00:58:38 / 00:59:59 in host-facts/README/hap-facts are actually capture times; Host event times are 00:58:35.276 / 00:59:55.679 +08. Build2/build3 attribution still holds (A High event precedes build3 install 00:59:38.192; B Low/prompt follow).');
lines.push('- A/B projcache mtime B 17:00:00.687Z is after final-04 capture 16:59:58.999Z; chip/note came from selectModel response; final-06/07 subsequently show recorded Low. Not a contradiction.');
lines.push('- No stop/cancel/rename/archive/create/attachment events in A/B logs; B has no messages; A has 1 human user/message + 1 assistant/message + runtime-context records; total B 空对话 count 2->1.');
lines.push('- `.credentials.yaml` content was not read by red; only stat + author temp inventory metadata. Current size/mtime drift is recorded as F-3, not an MF.');
lines.push('- Author after-inventory hash/file equality: before/after only five entries differ (A log, B log, A projcache, B projcache, .credentials.yaml); profile patch returns to same sha; workspace sha e0a8...; 57-file inventory.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
