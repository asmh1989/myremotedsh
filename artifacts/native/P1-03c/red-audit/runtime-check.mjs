// red-verifier P1-03c: read-only fresh Host / workspace / JSONL runtime check.
// Never prints cwd paths, credentials, owner URL, tokens, cookies, or full device id.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'artifacts/native/P1-03c/red-audit/runtime-check.txt');
const D = path.join(ROOT, 'artifacts/native/P1-03c');
const RT = path.join(os.tmpdir(), 'dsh-native-p04');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const L = [];
const ok = (label, cond, extra = '') => { L.push((cond ? 'ok   ' : 'FAIL ') + label + (extra ? ' :: ' + extra : '')); if (!cond) process.exitCode = 1; };
const TARGET = 'session-0eedc011-2f71-421d-880d-a47817f1bb04';
const NEWID = 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3';
const MAIN = 'session-cd93f221-697e-4115-b83d-986506a8bf80';
const short = (s) => s.slice(8, 12);

// fresh read-only session/list
const r = spawnSync(process.execPath, ['tools/native-p05/reference.mjs', '--list', '--runtime', RT], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 30000 });
let fresh = null;
try { fresh = JSON.parse(r.stdout); } catch {}
ok('fresh reference.mjs --list exit0 / 24 rows / 24 unique / blank 11 / running 0', r.status === 0 && fresh && fresh.count === 24 && fresh.sessions.length === 24 && new Set(fresh.sessions.map((s) => s.sessionId)).size === 24 && fresh.sessions.filter((s) => s.blank).length === 11 && fresh.sessions.filter((s) => s.running).length === 0, `exit=${r.status} count=${fresh?.count} blank=${fresh?.sessions?.filter((s) => s.blank).length} running=${fresh?.sessions?.filter((s) => s.running).length}`);

const before = JSON.parse(fs.readFileSync(path.join(D, 'host-list-before.json'), 'utf8'));
const after = JSON.parse(fs.readFileSync(path.join(D, 'host-list-after.json'), 'utf8'));
ok('host before 23 / after 24; added 1 / removed 0 / changed existing 0', before.count === 23 && after.count === 24 && before.sessions.length === 23 && after.sessions.length === 24);
const bm = new Map(before.sessions.map((s) => [s.sessionId, s]));
const am = new Map(after.sessions.map((s) => [s.sessionId, s]));
const added = [...am.keys()].filter((k) => !bm.has(k));
const removed = [...bm.keys()].filter((k) => !am.has(k));
const changed = [...bm.keys()].filter((k) => am.has(k) && JSON.stringify(bm.get(k)) !== JSON.stringify(am.get(k)));
ok('snapshot diff: added=[814b], removed=[], existing changed=0', added.length === 1 && added[0] === NEWID && removed.length === 0 && changed.length === 0, `added=${added.map(short)} removed=${removed.length} changed=${changed.length}`);
const ns = am.get(NEWID);
ok('new row: title null, blank true, running false, updatedAt 1797600761919, cwd B path', ns && ns.title === null && ns.blank === true && ns.running === false && ns.updatedAt === 1797600761919 && typeof ns.cwd === 'string' && ns.cwd.includes('native-p04') && ns.cwd.includes('b') && ns.cwd.includes('same-name'));
ok('fresh ID set == host-after ID set; target & new present', fresh && fresh.sessions.length === after.sessions.length && after.sessions.every((s) => fresh.sessions.some((f) => f.sessionId === s.sessionId)) && fresh.sessions.some((s) => s.sessionId === TARGET) && fresh.sessions.some((s) => s.sessionId === NEWID));

const wb = before.workspaceFollowBaseline, wa = after.workspaceFollowBaseline;
ok('before baseline: 2 items B(2)->A(3), archived [], pinned []', wb.items.length === 2 && wb.items[0].workspaceId === '0dc16202-9c2b-4968-8b92-f829ab296e62' && wb.items[0].sessionIds.length === 2 && wb.items[1].workspaceId === '74bf1a10-0c11-4a26-9ed1-4f6b95305bac' && wb.items[1].sessionIds.length === 3 && wb.archivedSessionIds.length === 0 && wb.pinnedSessionIds.length === 0);
ok('after baseline: 2 items B(3)->A(3), archived [], pinned [], B prepended [814b,a296,9046], A unchanged', wa.items.length === 2 && JSON.stringify(wa.items[0].sessionIds) === JSON.stringify([NEWID, 'session-a2962f22-26a1-48ed-9564-266919f1d270', 'session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6']) && JSON.stringify(wa.items[1].sessionIds) === JSON.stringify(wb.items[1].sessionIds) && wa.archivedSessionIds.length === 0 && wa.pinnedSessionIds.length === 0);
const allIds = new Set([...wb.items.flatMap((x) => x.sessionIds), ...wa.items.flatMap((x) => x.sessionIds)]);
const ungB = before.sessions.filter((s) => !allIds.has(s.sessionId)).map((s) => s.sessionId).sort();
const ungA = after.sessions.filter((s) => !wa.items.flatMap((x) => x.sessionIds).includes(s.sessionId)).map((s) => s.sessionId).sort();
ok('ungrouped set before/after = 18 identical ids; new session not ungrouped', ungB.length === 18 && ungA.length === 18 && JSON.stringify(ungB) === JSON.stringify(ungA) && !ungA.includes(NEWID));

// fresh workspace.json (raw local state; never print raw path)
const wsPath = path.join(RT, 'home', 'storages', 'workspace.json');
const ws = JSON.parse(fs.readFileSync(wsPath, 'utf8'));
const ids = ws.global.workspaceIds;
const tbl = ws.tables.workspaces;
const rowB = tbl[ids[0]], rowA = tbl[ids[1]];
ok('fresh workspace: workspaceIds B->A, archived [], pinned []', ids[0] === wa.items[0].workspaceId && ids[1] === wa.items[1].workspaceId && Array.isArray(ws.global.archivedSessionIds) && ws.global.archivedSessionIds.length === 0 && ws.global.pinnedSessionIds.length === 0, JSON.stringify(ids.map(short)));
ok('fresh workspace tables: B 3 [814b,a296,9046], A 3 unchanged; title both same-name', rowB.sessionIds.length === 3 && JSON.stringify(rowB.sessionIds) === JSON.stringify(wa.items[0].sessionIds) && rowA.sessionIds.length === 3 && JSON.stringify(rowA.sessionIds) === JSON.stringify(wa.items[1].sessionIds) && rowB.title === 'same-name' && rowA.title === 'same-name');
const sanitizePath = (p) => {
  const n = String(p).split('/').join('\\');
  const marker = '\\AppData\\Local\\Temp\\';
  const at = n.toLowerCase().indexOf(marker.toLowerCase());
  return at >= 0 ? '%TEMP%\\' + n.substring(at + marker.length) : n;
};
ok('fresh workspace: new session cwd matches B project path, target cwd matches A project path (booleans only)', ns.cwd === sanitizePath(rowB.path) && am.get(TARGET).cwd === sanitizePath(rowA.path) && rowB.path !== rowA.path);
ok('fresh workspace matches host-after baseline item ids/order/membership', ids.length === 2 && wa.items.every((it, i) => it.workspaceId === ids[i] && JSON.stringify(it.sessionIds) === JSON.stringify(i === 0 ? rowB.sessionIds : rowA.sessionIds)));

// JSONL read-only (concatenated zstd frames; per-frame decode; no content printed)
const home = path.join(RT, 'home');
function findSessionFile(id) {
  for (const proj of fs.readdirSync(path.join(home, 'sessions'))) {
    const f = path.join(home, 'sessions', proj, id, 'session.v4.jsonl.zstd');
    if (fs.existsSync(f)) return f;
  }
  return null;
}
const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
function decodeFrames(buf) {
  const pos = []; for (let i = 0; i < buf.length - 3; i++) if (buf[i] === 0x28 && buf[i + 1] === 0xb5 && buf[i + 2] === 0x2f && buf[i + 3] === 0xfd) pos.push(i);
  const out = [];
  for (let k = 0; k < pos.length; k++) { const t = zlib.zstdDecompressSync(buf.subarray(pos[k], pos[k + 1] ?? buf.length)).toString('utf8'); out.push(...t.split('\n').filter(Boolean).map((s) => JSON.parse(s))); }
  return { frames: pos.length, events: out };
}
const fTarget = findSessionFile(TARGET), fNew = findSessionFile(NEWID), fMain = findSessionFile(MAIN);
const bT = fs.readFileSync(fTarget), bN = fs.readFileSync(fNew), bM = fs.readFileSync(fMain);
const stT = fs.statSync(fTarget), stN = fs.statSync(fNew);
ok('target JSONL unchanged: 490 B / 4997bb46... / mtime 20:33:06.128', bT.length === 490 && sha(bT).startsWith('4997bb46c79af24d') && stT.mtime.toISOString() === '2026-12-18T12:33:06.128Z', `${bT.length} ${sha(bT).slice(0, 16)} ${stT.mtime.toISOString()}`);
ok('new JSONL: 351 B / 87de3b6b... / mtime 21:32:42.138', bN.length === 351 && sha(bN).startsWith('87de3b6b0e2d53b9') && stN.mtime.toISOString() === '2026-12-18T13:32:42.138Z', `${bN.length} ${sha(bN).slice(0, 16)} ${stN.mtime.toISOString()}`);
const dT = decodeFrames(bT), dN = decodeFrames(bN);
const typeOf = (e) => e.type;
ok('target JSONL 3 frames / 5 lines / 4 events = header + 3 init + session/title (unchanged)', dT.frames === 3 && dT.events.length === 5 && JSON.stringify(dT.events.map(typeOf)) === JSON.stringify(['session', 'permission/preset', 'sandbox/mode', 'approval/policy', 'session/title']), `frames=${dT.frames} lines=${dT.events.length}`);
ok('new JSONL 2 frames / 4 lines / 3 hidden init events = header + permission/preset + sandbox/mode + approval/policy; no user/assistant/title', dN.frames === 2 && dN.events.length === 4 && JSON.stringify(dN.events.map(typeOf)) === JSON.stringify(['session', 'permission/preset', 'sandbox/mode', 'approval/policy']), `frames=${dN.frames} lines=${dN.events.length}`);
ok('new JSONL header cwd == B project path; target header cwd == A project path; blank (no messages)', dN.events[0].cwd === rowB.path && dT.events[0].cwd === rowA.path && !dN.events.some((e) => /user\/message|assistant\/message|session\/title/.test(typeOf(e))));
ok('P2-04a main JSONL unchanged: 92673 B / e7356a75...', bM.length === 92673 && sha(bM).startsWith('e7356a75f1802077'), `${bM.length} ${sha(bM).slice(0, 16)}`);
L.unshift('== red-verifier P1-03c independent read-only fresh Host / workspace / JSONL runtime check ==');
L.splice(1, 0, 'capturedAt: ' + new Date().toISOString());
L.push('fresh list count=' + (fresh?.count ?? 'ERR') + ' blank=' + (fresh?.sessions?.filter((s) => s.blank).length ?? '?') + ' running=' + (fresh?.sessions?.filter((s) => s.running).length ?? '?'));
L.push('FAIL count=' + L.filter((x) => x.startsWith('FAIL ')).length);
fs.writeFileSync(OUT, L.join('\n') + '\n');
console.log(L.join('\n'));
