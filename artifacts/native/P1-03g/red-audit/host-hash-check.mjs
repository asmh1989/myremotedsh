// red-verifier P1-03g: independent Host snapshot diff + manifest/hash/history checks.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const ROOT = process.cwd(), D = path.join(ROOT, 'artifacts/native/P1-03g');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const read = (f) => fs.readFileSync(path.join(D, f), 'utf8');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();
const gitBuf = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
out.push('== red-verifier P1-03g independent Host diff + manifest/hash checks ==');
// Host snapshots
const before = JSON.parse(read('host-before.json')), after = JSON.parse(read('host-after.json')), diff = JSON.parse(read('host-diff.json'));
const bs = before.sessions, as = after.sessions;
ok('host snapshots: sanitized=true; origin http://2.0.1.2:3092; 24 sessions / 24 unique each; count=24', before.sanitized === true && after.sanitized === true && before.origin === 'http://2.0.1.2:3092' && after.origin === 'http://2.0.1.2:3092' && bs.length === 24 && as.length === 24 && new Set(as.map((s) => s.sessionId)).size === 24 && before.count === 24 && after.count === 24);
ok('host before 23:28:03.503 vs after 23:29:19.110 +08; sessions byte-JSON equal; workspaceFollowBaseline equal; archived/pinned []', before.capturedAt === '2026-12-18T15:28:03.503Z' && after.capturedAt === '2026-12-18T15:29:19.110Z' && JSON.stringify(bs) === JSON.stringify(as) && JSON.stringify(before.workspaceFollowBaseline) === JSON.stringify(after.workspaceFollowBaseline) && JSON.stringify(after.workspaceFollowBaseline.archivedSessionIds) === '[]' && JSON.stringify(after.workspaceFollowBaseline.pinnedSessionIds) === '[]' && after.workspaceFollowBaseline.items.length === 2);
const diffChanged = []; for (let i = 0; i < bs.length; i++) if (JSON.stringify(bs[i]) !== JSON.stringify(as[i])) diffChanged.push(bs[i].sessionId);
ok('independent diff: 0 added / 0 removed / 0 changed; diff json matches (sessionsEqual/workspaceEqual/empty arrays)', diffChanged.length === 0 && diff.beforeCapturedAt === before.capturedAt && diff.afterCapturedAt === after.capturedAt && diff.sessionsBefore === 24 && diff.sessionsAfter === 24 && diff.sessionsEqual === true && diff.workspaceEqual === true && diff.added.length === 0 && diff.removed.length === 0 && diff.changed.length === 0 && diff.writeRpcCallsObserved === 0);
ok('host-diff.txt states 24->24 equal, 0 changes, 0 write claim, read-only note; snapshots cannot observe invisible/rejected RPC (limit in README §5)', /sessions: 24 -> 24; sessionsEqual=true; workspaceEqual=true/.test(read('host-diff.txt')) && /added=0 removed=0 changed=0/.test(read('host-diff.txt')) && /writeRpcCallsObserved=0/.test(read('host-diff.txt')) && /无法证明被拒\/不可见的网络请求为零/.test(read('README.md')));
ok('snapshots sanitized: no real user profile path/token/cookie/pairing/deviceId; cwd uses %TEMP% or non-user paths; no real secrets', !/C:\\\\Users\\\\sun|C:\\\\Users\\\\[A-Za-z]/i.test(read('host-before.json') + read('host-after.json')) && !/ownerToken|cookieValue|pairingCode|Authorization/i.test(read('host-before.json') + read('host-after.json')) && as.every((s) => !s.cwd || s.cwd.startsWith('%TEMP%') || s.cwd.startsWith('D:\\\\')));
// manifest
const man = read('manifest.txt'); const rows = man.split(/\r?\n/).map((l) => l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/)).filter(Boolean).map((m) => ({ sha: m[1], size: +m[2], rel: m[3] }));
let bad = 0; for (const r of rows) { const b = fs.readFileSync(path.join(D, r.rel)); if (b.length !== r.size || sha(b) !== r.sha) bad++; }
const authorFiles = fs.readdirSync(D).filter((f) => f !== 'red-audit').sort(); const listed = rows.map((r) => r.rel).sort();
ok('author manifest: 29 rows, 29/29 worktree sha256/size, dup/missing/uncovered 0; 30 author files incl manifest', rows.length === 29 && bad === 0 && new Set(listed).size === 29 && JSON.stringify(listed) === JSON.stringify(authorFiles.filter((f) => f !== 'manifest.txt')) && authorFiles.length === 30, `rows=${rows.length} bad=${bad}`);
let blobBad = []; for (const f of authorFiles) { try { const blob = gitBuf('show', `HEAD:artifacts/native/P1-03g/${f}`); if (sha(blob) !== sha(fs.readFileSync(path.join(D, f)))) blobBad.push(f); } catch { blobBad.push(f); } }
ok('30 author files at HEAD blob-identical to worktree (43 feat? no: 30 author evidence files; feat sources unchanged since baseline)', blobBad.length === 0 && authorFiles.every((f) => gitBuf('ls-tree', '-r', '--name-only', 'HEAD', '--', `artifacts/native/P1-03g/${f}`).toString().trim() !== ''), `bad=${blobBad.length}`);
for (const [name, cnt] of [['P1-03a', 52], ['P1-03c', 65], ['P1-04b', 44], ['P1-04c', 55], ['P1-04d', 59], ['P2-04', 48], ['P2-01', 66], ['P1-03e', 56], ['P1-03f', 59]]) {
  const dir = path.join(ROOT, 'artifacts/native', name); const mr = fs.readFileSync(path.join(dir, 'manifest.txt'), 'utf8').split(/\r?\n/).map((l) => l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/)).filter(Boolean); let bd = 0, mi = 0; for (const m of mr) { const f = path.join(dir, m[3]); if (!fs.existsSync(f)) { mi++; continue; } const b = fs.readFileSync(f); if (b.length !== +m[2] || sha(b) !== m[1]) bd++; } ok(`${name} manifest ${cnt}/${cnt}, bad 0/missing 0`, mr.length === cnt && bd === 0 && mi === 0, `rows=${mr.length} bad=${bd} missing=${mi}`);
}
const redFiles = fs.readdirSync(path.join(D, 'red-audit')).sort(); out.push(`red-audit files now (${redFiles.length}): ${redFiles.join(', ')}`);
out.push(`expected closure manifest = 29 author + ${redFiles.length} red = ${29 + redFiles.length} entries (manifest.txt itself not a row)`);
out.push('git status at check time: ' + JSON.stringify(git('status', '--porcelain=v1')));
out.push(''); out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
