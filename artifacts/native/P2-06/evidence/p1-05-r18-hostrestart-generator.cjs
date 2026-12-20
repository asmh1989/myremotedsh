// Round42 P1-05 actual-Host stop/restart anchor-resync fixture.
// Writes ONLY into the fresh, disposable %TEMP%\dsh-native-p205-r42 runtime.
// Creates a 24-turn synthetic session (149 events); answer18 carries the
// visible INTERIOR ANCHOR ROW text. No model, tool, or network call is used.
const fs = require('fs');
const path = require('path');
const z = require('zlib');
const crypto = require('crypto');
const rt = path.join(process.env.TEMP, 'dsh-native-p205-r42');
const root0 = path.join(rt, 'home', 'sessions');
const root = path.join(root0, fs.readdirSync(root0).find((n) => fs.statSync(path.join(root0, n)).isDirectory()));
const id = 'session-' + crypto.randomUUID();
const now = Date.now();
let seq = 0;
const lines = [];
const push = (o) => lines.push(JSON.stringify(o));
push({ type: 'session', version: 4, id, createdAt: now - 60000, cwd: path.join(rt, 'workspace'), isSeeded: false, delegationDepth: 0, agentPreset: 'standard' });
push({ type: 'permission/preset', seq: seq++, time: now, data: { preset: 'workspace-write' } });
push({ type: 'sandbox/mode', seq: seq++, time: now, data: { mode: 'workspace-write' } });
push({ type: 'approval/policy', seq: seq++, time: now, data: { policy: 'ask' } });
const N = 24;
const base = now + 1000;
for (let i = 1; i <= N; i++) {
  push({ type: 'turn/start', seq: seq++, time: base + i * 1000, data: { turn: i } });
  push({ type: 'step/start', seq: seq++, time: base + i * 1000 + 50, data: { turn: i, step: 1 } });
  push({ type: 'user/message', seq: seq++, time: base + i * 1000 + 100, data: { content: [{ type: 'text', text: 'R42 anchor probe question ' + i + ': synthetic one-turn fixture for actual Host stop/restart resync.' }], source: { kind: 'user', rpcId: 'p42-anchor-user-' + i, clientTimeZone: 'Asia/Shanghai' }, role: 'user', id: 'r42-user-' + i }, surfaceOp: 'append' });
  push({ type: 'assistant/message', seq: seq++, time: base + i * 1000 + 200, data: { turn: i, step: 1, stream: [], message: { id: 'r42-assistant-' + i, role: 'assistant', source: { kind: 'model', provider: 'p206-synthetic', model: 'p206-synthetic' }, content: [{ type: 'text', text: 'R42 anchor probe answer ' + i + ': ' + (i === 18 ? 'INTERIOR ANCHOR ROW for stop/restart test. ' : '') + 'stored synthetic text, no model or tool run for this fixture.' }] } }, surfaceOp: 'append' });
  push({ type: 'step/end', seq: seq++, time: base + i * 1000 + 300, data: { turn: i, step: 1 } });
  push({ type: 'turn/end', seq: seq++, time: base + i * 1000 + 350, data: { turn: i, reason: { kind: 'completed' } } });
}
const titleSeq = seq;
push({ type: 'session/title', seq: seq++, time: now + 60000, data: { title: 'R42 Host restart anchored probe', messageSeqs: [5], source: { kind: 'fallback' } } });
const dir = path.join(root, id);
fs.mkdirSync(dir, { recursive: true });
const buf = Buffer.concat(lines.map((l) => z.zstdCompressSync(Buffer.from(l + '\n'))));
fs.writeFileSync(path.join(dir, 'session.v4.jsonl.zstd'), buf);
const out = { id, dir, lines: lines.length, seqTail: seq - 1, bytes: buf.length, titleSeq, turns: N, anchorTurn: 18 };
fs.writeFileSync(path.join(process.env.TEMP, 'r42-anchor-session.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));
