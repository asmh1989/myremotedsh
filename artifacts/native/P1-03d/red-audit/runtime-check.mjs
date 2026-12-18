// red-verifier P1-03d: read-only fresh Host / workspace / JSONL / fixture runtime check.
// Never prints cwd paths, credentials, owner URL, tokens, cookies, or full device id.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const D = path.join(ROOT, 'artifacts/native/P1-03d');
const OUT = path.join(D, 'red-audit/runtime-check.txt');
const RT = path.join(os.tmpdir(), 'dsh-native-p04');
const L = [];
const ok = (label, cond, extra = '') => { L.push((cond ? 'ok   ' : 'FAIL ') + label + (extra ? ' :: ' + extra : '')); if (!cond) process.exitCode = 1; };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const B = '0dc16202-9c2b-4968-8b92-f829ab296e62';
const A = '74bf1a10-0c11-4a26-9ed1-4f6b95305bac';
const ALPHA = '0e71a541-f01e-4e3a-96a3-6522a429ab83';
const TARGET = 'session-0eedc011-2f71-421d-880d-a47817f1bb04';
const NEWID = 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3';
const MAIN = 'session-cd93f221-697e-4115-b83d-986506a8bf80';
const short = (s) => s.slice(0, 8);
const ref = process.env.TEMP || '';

const r = spawnSync(process.execPath, ['tools/native-p05/reference.mjs', '--list', '--runtime', RT], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 30000 });
let fresh = null; try { fresh = JSON.parse(r.stdout); } catch {}
ok('fresh reference.mjs --list exit0 / 24 rows / 24 unique / blank 11 / running 0', r.status === 0 && fresh && fresh.count === 24 && fresh.sessions.length === 24 && new Set(fresh.sessions.map((s) => s.sessionId)).size === 24 && fresh.sessions.filter((s) => s.blank).length === 11 && fresh.sessions.filter((s) => s.running).length === 0, `exit=${r.status} count=${fresh?.count} blank=${fresh?.sessions?.filter((s) => s.blank).length} running=${fresh?.sessions?.filter((s) => s.running).length}`);

const before = JSON.parse(fs.readFileSync(path.join(D, 'host-before.json'), 'utf8'));
const afterDelete = JSON.parse(fs.readFileSync(path.join(D, 'host-after-delete.json'), 'utf8'));
const afterRestart = JSON.parse(fs.readFileSync(path.join(D, 'host-after-restart.json'), 'utf8'));
const afterInvalid = JSON.parse(fs.readFileSync(path.join(D, 'host-after-invalid.json'), 'utf8'));
const snapIds = afterDelete.sessions.map((s) => s.sessionId).sort();
ok('fresh session ID set == after-delete/restart/invalid snapshot ID set', fresh && fresh.sessions.length === 24 && JSON.stringify(fresh.sessions.map((s) => s.sessionId).sort()) === JSON.stringify(snapIds) && JSON.stringify(afterRestart.sessions.map((s) => s.sessionId).sort()) === JSON.stringify(snapIds) && JSON.stringify(afterInvalid.sessions.map((s) => s.sessionId).sort()) === JSON.stringify(snapIds));
ok('fresh has no alpha session / unchanged 24 rows titles+blank+running', fresh && afterDelete.sessions.every((s) => { const f = fresh.sessions.find((x) => x.sessionId === s.sessionId); return f && f.blank === s.blank && f.running === s.running && (f.title ?? null) === (s.title ?? null); }));

let ws = null; try { ws = JSON.parse(fs.readFileSync(path.join(RT, 'home', 'storages', 'workspace.json'), 'utf8')); } catch {}
const ids = ws?.global?.workspaceIds || [];
const tbl = ws?.tables?.workspaces || {};
const rowB = tbl[ids[0]], rowA = tbl[ids[1]];
ok('fresh workspace.json: workspaceIds B->A only; archived/pinned []', ws && ids.length === 2 && ids[0] === B && ids[1] === A && Array.isArray(ws.global.archivedSessionIds) && ws.global.archivedSessionIds.length === 0 && Array.isArray(ws.global.pinnedSessionIds) && ws.global.pinnedSessionIds.length === 0, JSON.stringify(ids.map(short)));
ok('fresh workspace: alpha id absent from global ids and tables', ws && !ids.includes(ALPHA) && !Object.keys(tbl).includes(ALPHA) && Object.keys(tbl).length === 2);
ok('fresh workspace tables: B title/sessionIds == snapshot; A title/sessionIds == snapshot', rowB && rowA && rowB.title === 'same-name' && rowA.title === 'same-name' && JSON.stringify(rowB.sessionIds) === JSON.stringify(afterDelete.workspaceFollowBaseline.items[0].sessionIds) && JSON.stringify(rowA.sessionIds) === JSON.stringify(afterDelete.workspaceFollowBaseline.items[1].sessionIds) && rowB.sessionIds.length === 3 && rowA.sessionIds.length === 3);
const sanitize = (p) => { const n = String(p).split('/').join('\\'); const m = '\\AppData\\Local\\Temp\\'; const at = n.toLowerCase().indexOf(m.toLowerCase()); return at >= 0 ? '%TEMP%\\' + n.substring(at + m.length) : n; };
ok('fresh workspace raw cwd sanitizes to snapshot %TEMP% paths (booleans only)', ws && sanitize(rowB.path) === before.workspaceFollowBaseline.items[0].path && sanitize(rowA.path) === before.workspaceFollowBaseline.items[1].path && rowB.path !== rowA.path);
ok('fresh workspace row titles/paths/membership equal after-restart baseline', ws && [rowB, rowA].every((r, i) => { const s = afterRestart.workspaceFollowBaseline.items[i]; return ids[i] === s.workspaceId && r.title === s.title && sanitize(r.path) === s.path && JSON.stringify(r.sessionIds) === JSON.stringify(s.sessionIds); }));
ok('fresh workspace B->A order matches after-invalid snapshot baseline', JSON.stringify(ids) === JSON.stringify(afterInvalid.workspaceFollowBaseline.items.map((x) => x.workspaceId)));

// JSONL untouched in this slice (same checksums/sizes as P1-03c review; no content printed)
const home = path.join(RT, 'home');
function findSessionFile(id) { for (const proj of fs.readdirSync(path.join(home, 'sessions'))) { const f = path.join(home, 'sessions', proj, id, 'session.v4.jsonl.zstd'); if (fs.existsSync(f)) return f; } return null; }
const fT = findSessionFile(TARGET), fN = findSessionFile(NEWID), fM = findSessionFile(MAIN);
let jl = null;
if (fT && fN && fM) { const bT = fs.readFileSync(fT), bN = fs.readFileSync(fN), bM = fs.readFileSync(fM); jl = { t: [bT.length, sha(bT)], n: [bN.length, sha(bN)], m: [bM.length, sha(bM)] }; }
ok('target/new/main JSONL unchanged vs P1-03c review (490B 4997bb46 / 351B 87de3b6b / 92673B e7356a75)', jl && jl.t[0] === 490 && jl.t[1].startsWith('4997bb46c79af24d') && jl.n[0] === 351 && jl.n[1].startsWith('87de3b6b0e2d53b9') && jl.m[0] === 92673 && jl.m[1].startsWith('e7356a75f1802077'), jl ? `${jl.t[0]}/${jl.t[1].slice(0, 8)} ${jl.n[0]}/${jl.n[1].slice(0, 8)} ${jl.m[0]}/${jl.m[1].slice(0, 8)}` : 'missing');

// Fixture directory outside the repo: exists, empty (read-only check; no removal).
const fixture = 'D:\\dsh-fixtures\\p1-03d\\alpha';
let fixtureOk = false, fixtureEmpty = false, fixtureErr = '';
try { fixtureOk = fs.existsSync(fixture) && fs.statSync(fixture).isDirectory(); fixtureEmpty = fixtureOk && fs.readdirSync(fixture).length === 0; } catch (e) { fixtureErr = e.code || 'error'; }
ok('fixture path D:\\dsh-fixtures\\p1-03d\\alpha remains an empty directory after delete (not deleted by app)', fixtureOk && fixtureEmpty, fixtureErr);

L.unshift('== red-verifier P1-03d independent fresh Host / workspace / JSONL / fixture runtime check ==', 'capturedAt: ' + new Date().toISOString());
L.push('FAIL count=' + L.filter((x) => x.startsWith('FAIL ')).length);
fs.writeFileSync(OUT, L.join('\n') + '\n');
console.log(L.filter((x) => x.startsWith('FAIL ') || x.startsWith('FAIL count')).join('\n') || 'ALL OK ' + (L.length - 3));
