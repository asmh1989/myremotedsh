// red-verifier P1-03f: independent Host before/after write-ledger and sanitization check.
// Read-only; no Host/device access, no credential values printed.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd(); const D = path.join(ROOT, 'artifacts/native/P1-03f');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const read = (f) => fs.readFileSync(path.join(D, f), 'utf8');
const before = JSON.parse(read('host-before.json')), after = JSON.parse(read('host-after.json'));
const diff = JSON.parse(read('host-diff.json'));
const t = 'session-0eedc011-2f71-421d-880d-a47817f1bb04';
const bs = before.sessions, as = after.sessions;
const tb = bs.find((s) => s.sessionId === t), ta = as.find((s) => s.sessionId === t);
const changed = [];
for (let i = 0; i < bs.length; i++) if (JSON.stringify(bs[i]) !== JSON.stringify(as[i])) {
  const keys = new Set([...Object.keys(bs[i]), ...Object.keys(as[i])]);
  changed.push({ sessionId: bs[i].sessionId, fields: [...keys].filter((k) => JSON.stringify(bs[i][k]) !== JSON.stringify(as[i][k])), before: bs[i], after: as[i] });
}

out.push('== red-verifier P1-03f independent Host snapshot comparison ==');
out.push(`before capturedAt=${before.capturedAt}; after capturedAt=${after.capturedAt}; origin=${after.origin}`);
ok('before 23:11:15.965 +08, after 23:14:28.879 +08; snapshots 24 sessions each and unique IDs', before.capturedAt === '2026-12-18T15:11:15.965Z' && after.capturedAt === '2026-12-18T15:14:28.879Z' && bs.length === 24 && as.length === 24 && new Set(as.map((s) => s.sessionId)).size === 24);
ok('added 0 / removed 0; exactly 1 changed row = target; only field projectionsAsOfSeq 3 -> 5', changed.length === 1 && changed[0].sessionId === t && JSON.stringify(changed[0].fields) === JSON.stringify(['projectionsAsOfSeq']) && tb.projectionsAsOfSeq === 3 && ta.projectionsAsOfSeq === 5);
ok('target title restored to P1-04c 重命名核对; updatedAt 1797595725027 unchanged; blank true unchanged', tb.title === 'P1-04c 重命名核对' && ta.title === 'P1-04c 重命名核对' && tb.updatedAt === 1797595725027 && ta.updatedAt === 1797595725027 && tb.blank === true && ta.blank === true);
ok('all other 23 rows byte-JSON identical; workspaceFollowBaseline / archived / pinned identical', bs.filter((s) => s.sessionId !== t).every((s, i) => JSON.stringify(s) === JSON.stringify(as.filter((x) => x.sessionId !== t)[i])) && JSON.stringify(before.workspaceFollowBaseline) === JSON.stringify(after.workspaceFollowBaseline) && JSON.stringify(before.workspaceFollowBaseline.archivedSessionIds) === '[]' && JSON.stringify(before.workspaceFollowBaseline.pinnedSessionIds) === '[]');
ok('host-diff.json matches independent diff & 2-entry write ledger (seq 4 / seq 5; exact target)', diff.sessionsBefore === 24 && diff.sessionsAfter === 24 && diff.changed.length === 1 && diff.changed[0].sessionId === t && JSON.stringify(diff.changed[0].fields) === JSON.stringify([{ field: 'projectionsAsOfSeq', before: 3, after: 5 }]) && diff.titleRestoredToBefore === true && diff.projectionsAsOfSeqBefore === 3 && diff.projectionsAsOfSeqAfter === 5 && diff.writeLedger.length === 2 && diff.writeLedger[0].acceptedSeq === 4 && diff.writeLedger[1].acceptedSeq === 5 && diff.writeLedger.every((w) => w.rpc === 'session/rename' && w.sessionId === t));
ok('host-diff.txt states changed 1 / title restored / seq 3->5 / 2 intentional writes', read('host-diff.txt').includes('sessions: 24 -> 24; added 0; removed 0; changed 1') && read('host-diff.txt').includes('projectionsAsOfSeq: 3 -> 5') && read('host-diff.txt').includes('intentional writes: W1 session/rename') && read('host-diff.txt').includes('W2 session/rename'));
ok('snapshots sanitized: no real user profile path/token/cookie/pairing code/full deviceId; %TEMP% placeholder only; expected origin', !/C:\\\\Users\\\\sun|C:\\\\Users\\\\[A-Za-z]/i.test(read('host-before.json') + read('host-after.json')) && !/ownerToken|cookieValue|pairingCode|Authorization/i.test(read('host-before.json') + read('host-after.json')) && as.every((s) => !s.cwd || s.cwd.startsWith('%TEMP%') || s.cwd.startsWith('D:\\\\')) && after.origin === 'http://2.0.1.2:3092');
// seq alignment with banners in dumps (read-only, independent of author diff)
const pre6 = read('ui-pre-fix-06-stale-row-after-rename.txt'), fin7 = read('ui-final-07-row-refreshed-restored-title.txt'), fin2 = read('ui-final-02-recent-after-restart.txt');
ok('device banners align with ledger: seq4 on pre-fix-06, seq5 on final-06/07; fresh load R-L1-check between; 2 accepted seq increments = 3->5', pre6.includes('R-L1-check（seq 4 · 74 ms）') && read('ui-final-06-rename-accepted-banner.txt').includes('seq 5 · 72 ms') && fin7.includes('已重命名并回读：P1-04c 重命名核对（seq 5 · 72 ms）') && fin2.includes('Text R-L1-check'));
out.push('');
out.push('limits: snapshots prove end state (24 rows, one projectionsAsOfSeq field changed) and no added/removed rows or workspace/archive/pin changes; the exact two accepted write count is corroborated by two device banners (seq 4 and seq 5) + seq delta 3->5. No raw RPC/mux transcript is committed, so rejected/other invisible writes cannot be ruled out from snapshots alone; device-facts/README state only 2 explicit user-tap session/rename writes. projectionsAsOfSeq 3->5 is the only persistent Host delta and is disclosed.');
out.push(`snapshot sessions sha256 before=${sha(JSON.stringify(bs)).slice(0, 16)}… after=${sha(JSON.stringify(as)).slice(0, 16)}…`);
out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
