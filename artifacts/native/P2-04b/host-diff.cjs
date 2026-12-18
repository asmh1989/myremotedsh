#!/usr/bin/env node
// P2-04b host diff: before/after snapshots (author capture, read-only) + runtime data vs
// the pre-P1-03h 61-file backup + decoded session log append. Prints a summary and rewrites
// host-diff.json next to this script. No secrets, tokens or full user paths are printed.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('node:zlib');
const here = __dirname;
const tmp = os.tmpdir();
const runtime = path.join(tmp, 'dsh-native-p04');
const backup = path.join(tmp, 'dsh-native-p04-backup-p103h');
const a = JSON.parse(fs.readFileSync(path.join(here, 'host-original-before.json'), 'utf8'));
const b = JSON.parse(fs.readFileSync(path.join(here, 'host-original-after.json'), 'utf8'));
const runtimeFields = ['agentAvailable', 'projectionsKind', 'projectionsAsOfSeq'];
const am = new Map(a.sessions.map((s) => [s.sessionId, s]));
const bm = new Map(b.sessions.map((s) => [s.sessionId, s]));
const details = [];
const strip = (o) => { const c = { ...o }; for (const f of runtimeFields) delete c[f]; return c; };
const stableA = [];
const stableB = [];
let added = 0;
let removed = 0;
for (const [k, s] of bm) {
  const o = am.get(k);
  if (!o) { added += 1; continue; }
  if (JSON.stringify(o) !== JSON.stringify(s)) {
    const fields = [];
    for (const f of new Set([...Object.keys(o), ...Object.keys(s)])) {
      if (JSON.stringify(o[f]) !== JSON.stringify(s[f])) fields.push({ field: f, before: o[f], after: s[f] });
    }
    details.push({ sessionId: k, fields });
  }
  stableA.push(strip(o)); stableB.push(strip(s));
}
for (const k of am.keys()) if (!bm.has(k)) removed += 1;
const wa = a.workspaceFollowBaseline;
const wb = b.workspaceFollowBaseline;
const out = {
  schema: 'dsh-native-p2-04b/host-diff@1',
  before: { capturedAt: a.capturedAt, count: a.count, projects: wa.items.length, archived: wa.archivedSessionIds.length, pinned: wa.pinnedSessionIds.length },
  after: { capturedAt: b.capturedAt, count: b.count, projects: wb.items.length, archived: wb.archivedSessionIds.length, pinned: wb.pinnedSessionIds.length },
  sessionsEqual: JSON.stringify(a.sessions) === JSON.stringify(b.sessions),
  stableSessionsEqualIgnoringRuntimeProjections: JSON.stringify(stableA) === JSON.stringify(stableB),
  sessionDiff: { added, removed, changed: details.length, details },
  workspaceEqual: JSON.stringify(wa) === JSON.stringify(wb),
  authorReportedWriteRpcCalls: 0,
  authorLedgerNote: 'No app-issued write RPC was performed by the app (no send/stop/create/rename/archive/workspace write). Author ledger is not a snapshot field. Final build4 drafts lived only in memory and (after explicit opt-in) Asset Store Kit; the discarded build3 intermediate experiment (plain Preferences defaults-on, never committed) briefly stored ASCII test drafts in ordinary Preferences. ALL Host-side lifecycle writes and runtime summary warm changes shown here occurred during build3 open/follow of the two empty sessions (00:21:14-00:21:42): session/end-seed meta append + projection cache refresh for session A, runtime summary projection refresh for A and B. Final build4 opens/clear/cold starts added no Host file changes. Do not attribute these to final build4 or to draft persistence.',
};
fs.writeFileSync(path.join(here, 'host-diff.json'), JSON.stringify(out, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ before: out.before, after: out.after, sessionsEqual: out.sessionsEqual, stableEqual: out.stableSessionsEqualIgnoringRuntimeProjections, sessionDiff: { added, removed, changed: details.length }, workspaceEqual: out.workspaceEqual, details }, null, 1));

// data tree vs backup (content hashes; mtimes ignored)
function tree(root, sub) {
  const res = {};
  const d = path.join(root, sub);
  if (!fs.existsSync(d)) return res;
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(p, r);
      else res[r] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    }
  })(d, '');
  return res;
}
for (const sub of ['home/sessions', 'home/storages', 'home/profiles']) {
  const x = tree(backup, sub); const y = tree(runtime, sub);
  const keys = [...new Set([...Object.keys(x), ...Object.keys(y)])].sort();
  const diff = keys.filter((k) => x[k] !== y[k]);
  console.log(sub, 'backup', Object.keys(x).length, 'runtime', Object.keys(y).length, 'diff', diff.length, diff.map((k) => k.split('/').slice(-2).join('/')));
}

// decode session A log (append only; no human/assistant text is printed)
const ZSTD_MAGIC = 0xfd2fb528;
function scanFrames(buf) {
  const frames = []; let o = 0;
  while (o < buf.length) {
    const s = o;
    if (buf.readUInt32LE(o) !== ZSTD_MAGIC) throw new Error('bad zstd magic at ' + o);
    o += 4;
    const d = buf.readUInt8(o); o += 1;
    const csf = d >>> 6; const ss = (d & 0x20) !== 0; const ck = (d & 0x04) !== 0; const df = d & 0x03;
    const db = df === 3 ? 4 : df; const csb = csf === 0 ? (ss ? 1 : 0) : 1 << csf;
    o += (ss ? 0 : 1) + db + csb;
    for (;;) {
      const h = buf.readUIntLE(o, 3); o += 3;
      const last = (h & 1) !== 0; const bt = (h >>> 1) & 3; const bs = h >>> 3;
      o += bt === 1 ? 1 : bs;
      if (last) break;
    }
    if (ck) o += 4;
    frames.push({ s, e: o });
  }
  return frames;
}
function decode(abs) {
  const buf = fs.readFileSync(abs);
  let text = '';
  for (const f of scanFrames(buf)) text += zlib.zstdDecompressSync(buf.subarray(f.s, f.e)).toString('utf8');
  const lines = text.split('\n'); if (lines.at(-1) === '') lines.pop();
  return { bytes: buf.length, records: lines.map((l) => JSON.parse(l)) };
}
function findSessionLog(root, sessionId) {
  const base = path.join(root, 'home', 'sessions');
  for (const d of fs.readdirSync(base)) {
    const p = path.join(base, d, sessionId, 'session.v4.jsonl.zstd');
    if (fs.existsSync(p)) return p;
  }
  throw new Error('session log not found for ' + sessionId);
}
const oldLog = decode(findSessionLog(backup, 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3'));
const newLog = decode(findSessionLog(runtime, 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3'));
const newRecords = newLog.records.slice(oldLog.records.length).map((r) => ({ type: r.type, seq: r.seq, time: r.time, dataKeys: Object.keys(r.data || {}) }));
console.log('sessionA log backup', oldLog.bytes, 'B', oldLog.records.length, 'records -> now', newLog.bytes, 'B', newLog.records.length, 'records; appended', JSON.stringify(newRecords));
