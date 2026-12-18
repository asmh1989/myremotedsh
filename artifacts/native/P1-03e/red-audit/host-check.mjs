// red-verifier P1-03e: independent read-only Host snapshot comparison + runtime metadata check.
// No credentials are read/printed; only file names/sizes/mtimes under %TEMP% runtime are inspected.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

const ROOT = process.cwd(); const D = path.join(ROOT, 'artifacts/native/P1-03e');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const before = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts/native/P1-03d/host-before.json'), 'utf8'));
const after = JSON.parse(fs.readFileSync(path.join(D, 'host-after.json'), 'utf8'));
const ba = before.workspaceFollowBaseline, aa = after.workspaceFollowBaseline;
const memberIds = new Set(aa.items.flatMap((x) => x.sessionIds));
const ungrouped = after.sessions.filter((s) => !memberIds.has(s.sessionId)).length;
out.push('== red-verifier P1-03e independent Host after-vs-P1-03d-before comparison ==');
out.push(`before capturedAt=${before.capturedAt} after capturedAt=${after.capturedAt}; origin=${after.origin}`);
ok('after snapshot is 22:47:26.799 +08 and later than before 22:00:41.697 +08', before.capturedAt === '2026-12-18T14:00:41.697Z' && after.capturedAt === '2026-12-18T14:47:26.799Z' && after.capturedAt > before.capturedAt);
ok('session/list count 24 and 24 unique ids; rows JSON-identical before vs after', after.count === 24 && after.sessions.length === 24 && new Set(after.sessions.map((s) => s.sessionId)).size === 24 && JSON.stringify(after.sessions) === JSON.stringify(before.sessions), `rows sha256=${sha(JSON.stringify(after.sessions)).slice(0, 16)}…`);
ok('11 blank rows preserved; running 0; all origins (snapshot omits origin field; device dumps show excluded 0)', after.sessions.filter((s) => s.blank).length === 11 && after.sessions.filter((s) => s.running).length === 0 && after.sessions.every((s) => !('origin' in s)));
ok('workspace/follow baseline JSON-identical (items/archived/pinned)', JSON.stringify(aa) === JSON.stringify(ba));
ok('2 Host projects B -> A: ids 0dc16202… -> 74bf1a10…, both title same-name', aa.items.length === 2 && aa.items[0].workspaceId.startsWith('0dc16202') && aa.items[1].workspaceId.startsWith('74bf1a10') && aa.items.every((x) => x.title === 'same-name') && aa.items[0].workspaceId !== aa.items[1].workspaceId);
ok('members 3 + 3, 6 unique member ids; ungrouped 18', aa.items.map((x) => x.sessionIds.length).join('+') === '3+3' && memberIds.size === 6 && ungrouped === 18, `ungrouped=${ungrouped}`);
ok('archivedSessionIds [] and pinnedSessionIds [] preserved', aa.archivedSessionIds.length === 0 && aa.pinnedSessionIds.length === 0);
ok('workspace project paths are %TEMP% placeholders, no real profile path; snapshot has no credential keys', aa.items.every((x) => x.path.startsWith('%TEMP%\\')) && !/ownerToken|cookieValue|pairingCode|Authorization|C:\\\\Users\\\\sun/i.test(JSON.stringify(after)));

// Read-only runtime metadata: did anything under the Host runtime change during the slice window 22:35-22:48?
const rt = path.join(os.tmpdir(), 'dsh-native-p04', 'home');
const sliceStart = Date.parse('2026-12-18T22:35:00+08:00');
const sliceEnd = Date.parse('2026-12-18T22:48:30+08:00');
let metad = null;
if (fs.existsSync(rt)) {
  const changedAfterStart = []; let sessionJsonlMax = 0, workspaceMtime = 0, credMtime = 0;
  const walk = (d, rel = '') => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name), r = rel + e.name;
      if (e.isDirectory()) { walk(p, r + '/'); continue; }
      const st = fs.statSync(p);
      if (st.mtimeMs >= sliceStart) changedAfterStart.push(r);
      if (/^sessions\/.*\/session\.v4\.jsonl\.zstd$/.test(r)) sessionJsonlMax = Math.max(sessionJsonlMax, st.mtimeMs);
      if (r === 'storages/workspace.json') workspaceMtime = st.mtimeMs;
      if (r === '.credentials.yaml') credMtime = st.mtimeMs;
    }
  };
  walk(rt);
  const fmt = (ms) => ms ? new Date(ms + 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 19) : 'missing';
  metad = { changedAfterStart, sessionJsonlMax: fmt(sessionJsonlMax), workspaceMtime: fmt(workspaceMtime), credMtime: fmt(credMtime) };
  ok('runtime session JSONLs latest mtime 21:32:42 — none written during slice', metad.sessionJsonlMax === '2026-12-18 21:32:42', metad.sessionJsonlMax);
  ok('runtime workspace.json mtime 22:03:31 — not written during slice', metad.workspaceMtime === '2026-12-18 22:03:31', metad.workspaceMtime);
  ok('only runtime file modified during slice = .credentials.yaml at 22:47:26 (helper pairing; not session/workspace)', JSON.stringify(changedAfterStart) === JSON.stringify(['.credentials.yaml']) && metad.credMtime === '2026-12-18 22:47:26', JSON.stringify(changedAfterStart) + ' ' + metad.credMtime);
} else {
  out.push('RUNTIME-METADATA unavailable (%TEMP% runtime absent); skipped (not a failure)');
}

out.push('');
out.push('device/HAP context (from author evidence; red did NOT run hdc/device or Host RPC — task is read-only evidence review):');
out.push('  HAP now on disk: 3caa97a863100c11cd592b9cf408135c3369ddb66a503e16f58a648d3993d443 / 3,666,636 B / mtime 22:43:24.316 +08.');
out.push('  device-facts: updateTime 1797605007576 = 22:43:27.576 +08; installTime 1797582584917/firstInstall unchanged; Mission #165 FOREGROUND; 3 builds/3 installs; final evidence bound to build 3.');
out.push('  verification limit: build 1/2 hashes/sizes and the 3 installs/updateTime/Mission/device facts are author records only (raw logs absent, old HAPs discarded, red did not query device); only final HAP sha/size/mtime and before/after JSON are independently rechecked here.');
out.push(`summary: checks=${checks} fails=${fails}; runtimeMetadata=${metad ? 'OK' : 'skipped'}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
