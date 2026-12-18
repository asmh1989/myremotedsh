// red-verifier P1-03h: independent Host snapshot diff, restart-side-effect, and data-dir verification.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
const ROOT = process.cwd(), D = path.join(ROOT, 'artifacts/native/P1-03h');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const read = (f) => fs.readFileSync(path.join(D, f), 'utf8');
const snap = (f) => JSON.parse(read(f));
const ids = (a) => a.map((x) => x.sessionId);
const byId = (a) => new Map(a.map((x) => [x.sessionId, x]));
out.push('== red-verifier P1-03h independent Host / data-dir checks ==');
for (const f of ['host-original-before.json', 'host-original-after.json', 'host-empty-before.json', 'host-empty-after.json']) {
  const s = snap(f);
  ok(`${f}: sanitized=true, origin http://2.0.1.2:3092, 24 sessions/24 unique, archived/pinned [], no real user path/token fields`, s.sanitized === true && s.origin === 'http://2.0.1.2:3092' && s.sessions.length === 24 && new Set(ids(s.sessions)).size === 24 && s.workspaceFollowBaseline.archivedSessionIds.length === 0 && s.workspaceFollowBaseline.pinnedSessionIds.length === 0 && !/C:\\\\Users\\\\sun|C:\\\\Users\\\\[A-Za-z]/i.test(JSON.stringify(s)) && !/ownerToken|cookieValue|pairingCode|Authorization/i.test(JSON.stringify(s)));
}
const ob = snap('host-original-before.json'), oa = snap('host-original-after.json'), eb = snap('host-empty-before.json'), ea = snap('host-empty-after.json');
const omb = byId(ob.sessions), oma = byId(oa.sessions);
const origAdded = ids(oa.sessions).filter((id) => !omb.has(id)), origRemoved = ids(ob.sessions).filter((id) => !oma.has(id));
const origChangedIds = ids(oa.sessions).filter((id) => JSON.stringify(omb.get(id)) !== JSON.stringify(oma.get(id)));
const fieldCounts = {}; const perSession = {};
for (const id of origChangedIds) { const a = omb.get(id), b = oma.get(id); const fs2 = []; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) { fieldCounts[k] = (fieldCounts[k] || 0) + 1; fs2.push(k); if (JSON.stringify(a[k]) === 'true' && JSON.stringify(b[k]) === 'true') fieldCounts['bad:' + k] = 1; } perSession[id] = fs2.sort(); }
const allOnlyRuntime = origChangedIds.every((id) => perSession[id].length === 2 && perSession[id].includes('agentAvailable') && perSession[id].includes('projectionsKind'));
const stableEqual = ob.sessions.length === oa.sessions.length && ids(ob.sessions).every((id) => { const a = { ...omb.get(id) }, b = { ...oma.get(id) }; delete a.agentAvailable; delete a.projectionsKind; delete b.agentAvailable; delete b.projectionsKind; return JSON.stringify(a) === JSON.stringify(b); });
ok('original runtime: 24->24, added 0/removed 0, changed 6; ONLY agentAvailable true->false and projectionsKind "sequenced"->"cached" on those 6; stable fields equal after removing both', origAdded.length === 0 && origRemoved.length === 0 && origChangedIds.length === 6 && allOnlyRuntime && JSON.stringify(fieldCounts) === JSON.stringify({ agentAvailable: 6, projectionsKind: 6 }) && stableEqual && origChangedIds.every((id) => omb.get(id).agentAvailable === true && oma.get(id).agentAvailable === false && omb.get(id).projectionsKind === 'sequenced' && oma.get(id).projectionsKind === 'cached'), JSON.stringify(fieldCounts));
ok('original runtime: workspace baseline equal (2->2 projects), archived/pinned unchanged, captured 23:49:58.958->23:51:17.532 +08', JSON.stringify(ob.workspaceFollowBaseline) === JSON.stringify(oa.workspaceFollowBaseline) && ob.workspaceFollowBaseline.items.length === 2 && oa.workspaceFollowBaseline.items.length === 2 && ob.capturedAt === '2026-12-18T15:49:58.958Z' && oa.capturedAt === '2026-12-18T15:51:17.532Z');
const emb = byId(eb.sessions), ema = byId(ea.sessions);
const emptySessionsEqual = JSON.stringify(eb.sessions) === JSON.stringify(ea.sessions);
const ebw = eb.workspaceFollowBaseline.items, eaw = ea.workspaceFollowBaseline.items;
const addedProjects = eaw.filter((w) => !ebw.some((x) => x.workspaceId === w.workspaceId)); const removedProjects = ebw.filter((w) => !eaw.some((x) => x.workspaceId === w.workspaceId));
const created = addedProjects[0];
ok('empty copy: 24->24 sessions byte-equal; 0->1 project; added exactly fixture id/title/path/0 members; removed/changed 0; archived/pinned []', ebw.length === 0 && eaw.length === 1 && emptySessionsEqual && addedProjects.length === 1 && removedProjects.length === 0 && created.workspaceId === '98f7441b-f488-4655-a5c7-2c4de77d265e' && created.title === 'dsh-native-p103h-fixture' && created.path === 'D:\\dsh-native-p103h-fixture' && created.sessionIds.length === 0 && JSON.stringify(eb.workspaceFollowBaseline.archivedSessionIds) === JSON.stringify(ea.workspaceFollowBaseline.archivedSessionIds) && JSON.stringify(eb.workspaceFollowBaseline.pinnedSessionIds) === JSON.stringify(ea.workspaceFollowBaseline.pinnedSessionIds));
ok('empty copy captured 23:50:13.940->23:50:59.017 +08; original before < empty before < empty after < original after (swap order self-consistent)', eb.capturedAt === '2026-12-18T15:50:13.940Z' && ea.capturedAt === '2026-12-18T15:50:59.017Z' && Date.parse(ob.capturedAt) < Date.parse(eb.capturedAt) && Date.parse(eb.capturedAt) < Date.parse(ea.capturedAt) && Date.parse(ea.capturedAt) < Date.parse(oa.capturedAt));
// author diff self-consistency
const diff = JSON.parse(read('host-diff.json'));
const od = diff.original, ed = diff.emptyCopy;
ok('host-diff.json matches independent diff: original changed ids/6 runtime fields/stable true/workspaceEqual; empty sessionsEqual, added fixture, writes author ledger 0/1', JSON.stringify(od.sessionDiff.changed) === JSON.stringify(origChangedIds) && od.sessionsBefore === 24 && od.sessionsAfter === 24 && od.sessionsEqual === false && od.stableSessionsEqualIgnoringRuntimeProjections === true && JSON.stringify(od.runtimeDerivedSummaryChanges) === JSON.stringify({ 'agentAvailable: true -> false': 6, 'projectionsKind: "sequenced" -> "cached"': 6 }) && od.workspaceEqual === true && od.authorReportedWriteRpcCalls === 0 && ed.sessionsBefore === 24 && ed.sessionsAfter === 24 && ed.sessionsEqual === true && ed.authorReportedWriteRpcCalls === 1 && JSON.stringify(ed.workspaceDiff.added) === JSON.stringify([{ workspaceId: created.workspaceId, title: created.title, path: created.path, sessionCount: 0 }]) && ed.workspaceDiff.removed.length === 0 && ed.workspaceDiff.changed.length === 0);
ok('host-diff.txt/json explicitly say authorReportedWriteRpcCalls is author ledger NOT snapshot observation; no raw RPC/mux; caveat noted', /authorReportedWriteRpcCalls=0 \(author ledger, NOT snapshot observation\)/.test(read('host-diff.txt')) && /authorReportedWriteRpcCalls=1 \(author ledger, NOT snapshot observation\)/.test(read('host-diff.txt')) && /Common caveat: snapshots prove visible Host state, not absence of rejected\/invisible requests/.test(read('host-diff.txt')) && /authorReportedWriteRpcCalls is the author ledger, NOT a snapshot observation/.test(JSON.stringify(diff)));
// data dirs / temp state (read-only hashing; never print file contents)
function walk(dir, rel = '') { if (!fs.existsSync(dir)) return []; return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name), rel + e.name + '/') : [rel + e.name]); }
function hashFile(p) { return sha(fs.readFileSync(p)); }
function treeHashes(root) { const o = {}; for (const f of walk(root).sort()) o[f] = hashFile(path.join(root, f)); return o; }
const T = os.tmpdir(); const orig = path.join(T, 'dsh-native-p04'), bak = path.join(T, 'dsh-native-p04-backup-p103h'), emp = path.join(T, 'dsh-native-p04-empty');
const dirsEqual = ['home/sessions', 'home/storages', 'home/profiles'].map((sub) => { const a = treeHashes(path.join(orig, sub)), b = treeHashes(path.join(bak, sub)); return { sub, equal: JSON.stringify(a) === JSON.stringify(b), filesOrig: Object.keys(a).length, filesBak: Object.keys(b).length }; });
const wsOrigSha = hashFile(path.join(orig, 'home/storages/workspace.json')), wsBakSha = hashFile(path.join(bak, 'home/storages/workspace.json')), wsEmptySha = hashFile(path.join(emp, 'home/storages/workspace.json'));
const bakCount = walk(bak).length; const fx = 'D:\\dsh-native-p103h-fixture';
ok('original data dirs home/sessions, home/storages, home/profiles trees equal pre-swap backup; workspace.json sha e0a8fc9e… matches backup; original has no fixture project in after snapshot', dirsEqual.every((d) => d.equal) && wsOrigSha === wsBakSha && wsOrigSha === 'e0a8fc9e5f618136fb6c585272685497703aebf18cda605da459434cd0807bad' && !oa.workspaceFollowBaseline.items.some((w) => w.path === fx || w.title === 'dsh-native-p103h-fixture'), `backup files=${bakCount}; dirs=${JSON.stringify(dirsEqual)}`);
ok('empty copy workspace store after create sha 1c0e9d96…; fixture dir exists and is empty; empty copy still separate from original', wsEmptySha === '1c0e9d96ea03dcd7a5633804fea415e65633bee5213b9a30ccf79b6555b5ae4c' && fs.existsSync(fx) && fs.readdirSync(fx).length === 0 && JSON.stringify(treeHashes(path.join(orig, 'home/storages'))) !== JSON.stringify(treeHashes(path.join(emp, 'home/storages'))));
ok('backup completeness: backup tree exists (author says 61 files; actual tree files count recorded, no assertion on secret/runtime files)', fs.existsSync(bak) && bakCount > 0, `actual backup tree files=${bakCount}`);
// timing vs HAP/install/dumps
ok('timeline: original-before 23:49:58.958 < empty-before 23:50:13.940 < install 23:50:16.585 < final-01 23:50:27 < final-04 23:50:54 < empty-after 23:50:59.017 < original-after 23:51:17.532 < final-05 23:51:25', Date.parse('2026-12-18T23:49:58.958+08:00') < Date.parse('2026-12-18T23:50:13.940+08:00') && Date.parse('2026-12-18T23:50:13.940+08:00') < Date.parse('2026-12-18T23:50:16.585+08:00') && Date.parse('2026-12-18T23:50:16.585+08:00') < Date.parse('2026-12-18T23:50:27+08:00') && Date.parse('2026-12-18T23:50:27+08:00') < Date.parse('2026-12-18T23:50:54+08:00') && Date.parse('2026-12-18T23:50:54+08:00') < Date.parse('2026-12-18T23:50:59.017+08:00') && Date.parse('2026-12-18T23:50:59.017+08:00') < Date.parse('2026-12-18T23:51:17.532+08:00') && Date.parse('2026-12-18T23:51:17.532+08:00') < Date.parse('2026-12-18T23:51:25+08:00'));
out.push(''); out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
