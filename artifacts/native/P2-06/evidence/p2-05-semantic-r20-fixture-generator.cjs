// Round47b P2-05 valid open-tail fixture for Host crash/interruption repair.
// Writes ONLY into the disposable %TEMP%\dsh-native-p205-r42 runtime.
// The stored log is a committed prefix ending at an advertised, started tool/call
// with no step/end or turn/end. Host openRead must synthesize the closer result.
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
const callId = 'call_r48_repair_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
const toolArgs = JSON.stringify({ command: 'Start-Sleep -Seconds 30; Write-Output R48-REPAIR-DONE', description: 'R48 synthetic started call with no stored result' });
push({ type: 'turn/start', seq: seq++, time: now + 1000, data: { turn: 1 } });
push({ type: 'step/start', seq: seq++, time: now + 1050, data: { turn: 1, step: 1 } });
push({ type: 'user/message', seq: seq++, time: now + 1100, data: { content: [{ type: 'text', text: 'R48 UNKNOWN RECOVERY PROBE: valid open-tail fixture. A tool call was recorded before interruption; Host recovery must synthesize TOOL_OUTCOME_UNKNOWN.' }], source: { kind: 'user', rpcId: 'r48-repair-user', clientTimeZone: 'Asia/Shanghai' }, role: 'user', id: 'r48-repair-user' }, surfaceOp: 'append' });
push({ type: 'assistant/message', seq: seq++, time: now + 1200, data: { turn: 1, step: 1, stream: [], message: { id: 'r48-repair-assistant', role: 'assistant', source: { kind: 'model', provider: 'p206-synthetic', model: 'p206-synthetic' }, content: [{ type: 'text', text: 'R48 UNKNOWN STATE RECOVERY FIXTURE: a started tool call has no durably recorded result.' }, { type: 'tool-call', id: callId, name: 'pwsh', arguments: toolArgs }] } }, surfaceOp: 'append' });
push({ type: 'tool/call', seq: seq++, time: now + 1300, data: { turn: 1, step: 1, callId, name: 'pwsh', arguments: toolArgs } });
// Deliberately no tool/result, no step/end and no turn/end: Host openRead repairs this open tail.
const dir = path.join(root, id);
fs.mkdirSync(dir, { recursive: true });
const buf = Buffer.concat(lines.map((l) => z.zstdCompressSync(Buffer.from(l + '\n'))));
fs.writeFileSync(path.join(dir, 'session.v4.jsonl.zstd'), buf);
const out = { id, dir, lines: lines.length, seqTail: seq - 1, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), callId, turns: 1, ended: false, toolCalls: 1, toolResults: 0 };
fs.writeFileSync(path.join(process.env.TEMP, 'r48-repair-fixture.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));
