// red-verifier: independent, read-only consistency checks for P0-07 evidence.
// Recomputes from the isolated runtime JSONL (zstd multi-frame), Host truth/compare
// JSONs, device dumps and hilog; writes only sanitized summaries into this red-audit dir.
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const crypto = require('crypto');
const cp = require('child_process');
const R = 'artifacts/native/P0-07/';
const H = R + 'host/';
const D = R + 'device/';
const A = 'session-3357c086-fe03-492c-8405-0a4e006a4ee4';
const B = 'session-bd3e1665-a45f-4645-b8da-e58b54a688d3';
const SESSIONS = path.join(os.tmpdir(), 'dsh-native-p04', 'home', 'sessions', '--C-Users-' + 'sun-AppData-' + 'Local-Temp-' + 'dsh-p0-test-native-p04-a-same-name--');
const hapPath = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const fails = [];
function ok(cond, msg) { if (cond) console.log('ok   ' + msg); else { fails.push(msg); console.log('FAIL ' + msg); } }
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const truth = (label) => JSON.parse(fs.readFileSync(H + 'truth-' + label + '.json', 'utf8'));
const cmp = (name) => JSON.parse(fs.readFileSync(H + name + '.json', 'utf8'));
const dump = (name) => fs.readFileSync(D + name + '.txt', 'utf8');
const shaText = (s) => sha(Buffer.from(s, 'utf8'));
function decodeJsonl(id) {
  const b = fs.readFileSync(path.join(SESSIONS, id, 'session.v4.jsonl.zstd'));
  const offs = [];
  for (let i = 0; i + 4 <= b.length; i++) if (b[i] === 0x28 && b[i + 1] === 0xb5 && b[i + 2] === 0x2f && b[i + 3] === 0xfd) offs.push(i);
  offs.push(b.length);
  const objs = []; const parts = [];
  for (let k = 0; k < offs.length - 1; k++) {
    const s = zlib.zstdDecompressSync(b.subarray(offs[k], offs[k + 1])).toString('utf8');
    parts.push(s);
    for (const l of s.split(/\r?\n/).filter(Boolean)) objs.push(JSON.parse(l));
  }
  return { b, header: objs[0], events: objs.slice(1), sha: sha(b), bytes: b.length, frames: parts.length, lines: objs.length };
}
function assistantText(e) { return (e.data.message.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join(''); }
function summarize(events) {
  const types = {}; for (const e of events) types[e.type] = (types[e.type] || 0) + 1;
  const userMessages = [], assistantMessages = [], turnEnds = [];
  for (const e of events) {
    if (e.type === 'user/message' && e.data && e.data.source && e.data.source.kind === 'user') {
      const text = (e.data.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join('');
      userMessages.push({ seq: e.seq, rpcId: e.data.source.rpcId, sourceKind: e.data.source.kind, textLen: text.length, textSha256: shaText(text), text });
    } else if (e.type === 'assistant/message') {
      const text = assistantText(e);
      assistantMessages.push({ seq: e.seq, turn: e.data.turn, step: e.data.step, textLen: text.length, textSha256: shaText(text), text });
    } else if (e.type === 'turn/end') {
      const r = e.data.reason || {};
      turnEnds.push({ seq: e.seq, turn: e.data.turn, kind: r.kind, abortReason: r.abortReason === undefined ? null : r.abortReason, errorCode: r.errorCode === undefined ? null : r.errorCode });
    }
  }
  return { types, userMessages, injected: events.filter((e) => e.type === 'user/message' && !(e.data.source && e.data.source.kind === 'user')).length, assistantMessages, turnEnds };
}
function stripText(rows) { return rows.map((r) => { const o = { ...r }; delete o.text; delete o.tail; return o; }); }
function rpcCounts(users) { const m = {}; for (const u of users) m[u.rpcId] = (m[u.rpcId] || 0) + 1; return m; }
function dupsOf(arr) { const seen = new Set(), out = []; for (const x of arr) { if (seen.has(x) && !out.includes(x)) out.push(x); seen.add(x); } return out; }

console.log('== red-verifier P0-07 independent consistency checks ==');
console.log('generatedAt: ' + new Date().toISOString() + ' (read-only; runtime JSONL + artifacts)');

// ---------- HAP binding ----------
const hb = fs.readFileSync(hapPath); const hs = fs.statSync(hapPath);
const authorHap = fs.readFileSync(R + 'hap-facts.txt', 'utf8').trim();
ok(sha(hb).toUpperCase() === '85304A11CD0CF683E42491DF61C1B1A4D5330917D512BEA35792825735734B46', 'HAP sha256 == 85304A11...4B46');
ok(hb.length === 2603472, 'HAP size == 2,603,472 B');
ok(Math.abs(hs.mtimeMs - new Date('2026-12-18T00:04:04.947+08:00').getTime()) < 5, 'HAP mtime == 2026-12-18 00:04:04.947 +08');
ok(authorHap === sha(hb).toUpperCase() + ' 2603472 2026-12-18 00:04:04.947', 'author hap-facts.txt == independently computed sha/size/mtime');

// ---------- layout ----------
const texts = fs.readdirSync(D).filter((n) => n.endsWith('.txt') && !n.startsWith('hilog-'));
const jpegs = fs.readdirSync(D).filter((n) => n.endsWith('.jpeg'));
ok(texts.length === 27, 'device: 27 UI/text dumps');
ok(jpegs.length === 2, 'device: 2 jpegs');
ok(fs.readdirSync(D).filter((n) => n.startsWith('hilog-') && n.endsWith('.txt')).length === 3, 'device: 3 hilog text files');
ok(fs.existsSync(H + 'truth-after-revoke.json') && fs.readdirSync(H).filter((n) => /^truth-/.test(n)).length === 7, 'host: 7 truth JSON');
ok(fs.readdirSync(H).filter((n) => /^compare-/.test(n)).length === 6, 'host: 6 compare JSON');
ok(fs.existsSync(R + 'sessions.txt') && fs.existsSync(R + 'unit-tests.txt') && fs.existsSync(R + 'build-log.txt'), 'sessions/unit-tests/build-log present');

// ---------- direct decode of runtime JSONL ----------
const decA = decodeJsonl(A), decB = decodeJsonl(B);
const sumA = summarize(decA.events), sumB = summarize(decB.events);
ok(decA.header.type === 'session' && decA.header.id === A && decA.header.version === 4, 'runtime A JSONL header: session/version4/id A');
ok(decB.header.type === 'session' && decB.header.id === B && decB.header.version === 4, 'runtime B JSONL header: session/version4/id B');
ok(decA.bytes === 43025 && decA.frames === 14 && decA.lines === 38 && decA.events.length === 37, 'runtime A: 43,025 B / 14 frames / 38 lines / 37 events');
ok(decB.bytes === 26137 && decB.frames === 7 && decB.lines === 21 && decB.events.length === 20, 'runtime B: 26,137 B / 7 frames / 21 lines / 20 events');
ok(decA.sha === '3374e71b934b106905e950877db1784f392c62dd10f8ee8c7984303cfd6d21b8', 'runtime A JSONL sha == 3374e71b...21b8');
ok(decB.sha === '641a04ec9142961d06cdf2909365b836b56b965d1b00d910e31534aa3b8d19ef', 'runtime B JSONL sha == 641a04ec...19ef');
ok(eq(decA.events.map((e) => e.seq), Array.from({ length: 37 }, (_, i) => i)), 'A event seqs are contiguous 0..36');
ok(eq(decB.events.map((e) => e.seq), Array.from({ length: 20 }, (_, i) => i)), 'B event seqs are contiguous 0..19');
ok(decA.events[36].type === 'session/end-seed' && decA.events.filter((e) => e.type === 'session/end-seed').length === 1, 'A: exactly one session/end-seed at seq 36');
ok(decB.events.filter((e) => e.type === 'session/end-seed').length === 0, 'B has no session/end-seed');

// A identity/content
ok(eq(sumA.userMessages.map((u) => [u.seq, u.textLen, u.rpcId]), [[8, 105, '28d52f8e-cb82-4a6e-ae1a-d4faa77d392f'], [24, 48, '90b7b9f0-921b-4bc4-8056-a645cd23557d'], [32, 86, '727d4bc9-747a-4396-8ceb-4f760dcbd3ca']]), 'A user/message: 3 user rows (seq8/24/32), lengths 105/48/86, expected rpcIds');
ok(sumA.injected === 3, 'A injected user/message: 3');
ok(eq(sumA.assistantMessages.map((a) => [a.seq, a.textLen, a.textSha256, a.turn]), [[17, 1133, '5d6104e9a81bffe779ba2dc71652ac60a7116191e917865b6377c80b9d1ebffd', 1], [25, 15, '8922628bd18bac1fc662a6b6b25819a8675f9c44236e5dc9a5ff416763b4f2ad', 2], [33, 1077, 'f2b9395d95a6452082430cc23929c798cdf3a84aa3a2a5bcd55d934edf52e857', 3]]), 'A assistant: seq17/25/33 = 1133/15/1077 chars, sha256 equals truth');
ok(eq(sumA.turnEnds.map((t) => [t.seq, t.turn, t.kind]), [[19, 1, 'completed'], [27, 2, 'completed'], [35, 3, 'completed']]), 'A turn/end seq19/27/35 all completed');
ok(sumA.types['tool/call'] === undefined && sumA.types['tool/result'] === undefined, 'A has no tool call/result events (no tool run in P0-07)');
ok(Object.values(rpcCounts(sumA.userMessages)).every((n) => n === 1) && Object.keys(rpcCounts(sumA.userMessages)).length === 3, 'A: every user rpcId occurs exactly once (3 distinct)');
ok(decA.events.filter((e) => e.type === 'session/end-seed').length === 1 && Object.values(rpcCounts(sumA.userMessages)).reduce((a, n) => a + n, 0) === 3, 'A: total user/message rows == 3, no auto-resend duplicate');
// B identity/content
ok(eq(sumB.userMessages.map((u) => [u.seq, u.textLen, u.rpcId]), [[8, 40, 'd925fe45-0388-4738-ae73-31c6c7634d04']]), 'B user/message: 1 user row seq8 len40 rpcId d925fe45...');
ok(sumB.injected === 3, 'B injected user/message: 3');
ok(eq(sumB.assistantMessages.map((a) => [a.seq, a.textLen, a.textSha256]), [[16, 11, 'f88fecdbe654b9279917ea7a190bf5712a5d798c095cce529442d78bc6388331']]), 'B assistant: seq16 11 chars, sha256 equals truth');
ok(eq(sumB.turnEnds.map((t) => [t.seq, t.turn, t.kind]), [[18, 1, 'completed']]), 'B turn/end seq18 completed');

// ---------- truth JSON internal checks ----------
const labels = ['before-rec04', 'before-rec01', 'before-rec02', 'after-rec02', 'before-host-restart', 'after-host-restart', 'after-revoke'];
const T = {}; for (const l of labels) T[l] = truth(l);
for (const l of labels) {
  const t = T[l];
  ok(t.schema === 'dsh-native-p07/truth@1' && t.label === l, 'truth-' + l + ': schema/label');
  ok(t.list.ok === true && t.list.count === 22, 'truth-' + l + ': session/list ok, count=22');
  ok(eq(t.readOnly.rpcs, ['session/list', 'session/state', 'session/events']) && /No prompt\/cancel\/create\/rename\/delete/.test(t.readOnly.note), 'truth-' + l + ': read-only RPC set declared');
  for (const k of ['A', 'B']) {
    const x = t.targets[k];
    ok(x.sessionId === (k === 'A' ? A : B), 'truth-' + l + ' ' + k + ': sessionId');
    ok(x.events.ok === true && x.events.cursor === x.state.cursor && x.events.count === x.events.seqs.length && x.events.count === x.jsonl.eventCount, 'truth-' + l + ' ' + k + ': events.count == cursor seqs == jsonl.eventCount');
    ok(eq(x.events.seqs, Array.from({ length: x.events.count }, (_, i) => i)), 'truth-' + l + ' ' + k + ': seqs contiguous from 0');
    ok(Array.isArray(x.summary.injectedUserMessages) && x.summary.userMessages.length + x.summary.injectedUserMessages.length === (x.summary.types['user/message'] || 0) && x.summary.assistantMessages.length === (x.summary.types['assistant/message'] || 0) && x.summary.turnEnds.length === (x.summary.types['turn/end'] || 0), 'truth-' + l + ' ' + k + ': summary lengths match summary.types (injectedUserMessages is an array)');
  }
}
ok(eq(T['after-rec02'].targets, T['before-host-restart'].targets) && eq(T['after-rec02'].list, T['before-host-restart'].list), 'after-rec02 == before-host-restart (A/B targets + list); no drift between REC-02 and Host stop');
ok(eq(T['after-host-restart'].targets, T['after-revoke'].targets) && eq(T['after-host-restart'].list, T['after-revoke'].list), 'after-host-restart == after-revoke (A/B targets + list); revocation changed no truth');
const bStable = (t) => { const x = t.targets.B; return { user: x.summary.userMessages, injected: x.summary.injectedUserMessages, assistant: x.summary.assistantMessages, turns: x.summary.turnEnds, types: x.events.types, seqs: x.events.seqs, jsonl: x.jsonl.sha256 }; };
for (const l of ['before-rec02', 'after-rec02', 'before-host-restart', 'after-host-restart', 'after-revoke']) ok(eq(bStable(T[l]), bStable(T['before-rec01'])), 'B events/summary/jsonl identical across ' + l + ' (state.active is volatile; excluded)');
// Final truth vs runtime
const fa = T['after-revoke'].targets.A, fb = T['after-revoke'].targets.B;
ok(fa.events.count === decA.events.length && fa.events.cursor === decA.events[decA.events.length - 1].seq, 'final truth A events == runtime (37, cursor36)');
ok(fa.jsonl.sha256 === decA.sha && fa.jsonl.bytes === decA.bytes && fa.jsonl.frameCount === decA.frames && fa.jsonl.lineCount === decA.lines && fa.jsonl.eventCount === decA.events.length, 'final truth A jsonl sha/bytes/frames/lines/events == runtime decode');
ok(fb.jsonl.sha256 === decB.sha && fb.jsonl.bytes === decB.bytes && fb.jsonl.frameCount === decB.frames && fb.jsonl.lineCount === decB.lines && fb.jsonl.eventCount === decB.events.length, 'final truth B jsonl sha/bytes/frames/lines/events == runtime decode');
ok(fa.events.types.join('|') === decA.events.map((e) => e.type).join('|') && fb.events.types.join('|') === decB.events.map((e) => e.type).join('|'), 'final truth event type arrays == runtime');
ok(eq(fa.summary.types, sumA.types) && eq(fb.summary.types, sumB.types), 'final truth summary.types == runtime type counts');
ok(eq(stripText(fa.summary.userMessages), stripText(sumA.userMessages)) || eq(fa.summary.userMessages.map(({ text, ...r }) => r), sumA.userMessages.map(({ text, ...r }) => r)), 'final truth A userMessages == runtime (seq/rpc/len/sha)');
ok(eq(fa.summary.assistantMessages.map(({ tail, ...r }) => r), sumA.assistantMessages.map(({ text, ...r }) => r)), 'final truth A assistantMessages == runtime (seq/turn/step/len/sha)');
ok(eq(fb.summary.userMessages.map(({ text, ...r }) => r), sumB.userMessages.map(({ text, ...r }) => r)), 'final truth B userMessages == runtime (seq/rpc/len/sha)');
ok(eq(fb.summary.assistantMessages.map(({ tail, ...r }) => r), sumB.assistantMessages.map(({ text, ...r }) => r)), 'final truth B assistantMessages == runtime (seq/turn/step/len/sha)');
ok(eq(fa.summary.turnEnds, sumA.turnEnds) && eq(fb.summary.turnEnds, sumB.turnEnds), 'final truth turnEnds == runtime');
ok(fa.jsonl.header.cwd === '<TEST_ROOT>\\a\\same-name' && fb.jsonl.header.cwd === '<TEST_ROOT>\\a\\same-name' && fa.listItem.cwd === '<TEST_ROOT>\\a\\same-name', 'truth path fields are redacted (<TEST_ROOT>\\a\\same-name)');

// ---------- compare JSONs recomputed from truth snapshots ----------
const cmpNames = ['compare-rec04-A', 'compare-rec04-B', 'compare-rec01-A', 'compare-rec02-A', 'compare-host-restart-A', 'compare-revoke-A'];
let cres = [];
for (const name of cmpNames) {
  const c = cmp(name);
  const bt = T[c.beforeLabel], at = T[c.afterLabel];
  if (!bt || !at) { ok(false, name + ': before/after labels resolve to truth files'); continue; }
  const k = c.session; const b = bt.targets[k], a = at.targets[k];
  const bCounts = { cursor: b.events.cursor, records: b.events.count, userMessages: b.summary.userMessages.length, injected: b.summary.injectedUserMessages.length, assistantMessages: b.summary.assistantMessages.length, turnEnds: b.summary.turnEnds.length, jsonlSha256: b.jsonl.sha256, jsonlLineCount: b.jsonl.lineCount };
  const aCounts = { cursor: a.events.cursor, records: a.events.count, userMessages: a.summary.userMessages.length, injected: a.summary.injectedUserMessages.length, assistantMessages: a.summary.assistantMessages.length, turnEnds: a.summary.turnEnds.length, jsonlSha256: a.jsonl.sha256, jsonlLineCount: a.jsonl.lineCount };
  ok(eq(c.counts.before, bCounts), name + ': counts.before recomputed from truth-' + c.beforeLabel);
  ok(eq(c.counts.after, aCounts), name + ': counts.after recomputed from truth-' + c.afterLabel);
  ok(eq(c.counts.delta, { userMessages: aCounts.userMessages - bCounts.userMessages, assistantMessages: aCounts.assistantMessages - bCounts.assistantMessages, turnEnds: aCounts.turnEnds - bCounts.turnEnds }), name + ': counts.delta recomputed');
  const bSeq = b.events.seqs, aSeq = a.events.seqs; const bSet = new Set(bSeq), aSet = new Set(aSeq);
  const newSeqs = aSeq.filter((s) => !bSet.has(s)), goneSeqs = bSeq.filter((s) => !aSet.has(s));
  ok(eq(c.sequences.newSeqs, newSeqs) && eq(c.sequences.goneSeqs, goneSeqs), name + ': sequences.newSeqs/goneSeqs recomputed');
  const newTypes = newSeqs.map((s) => a.events.types[s]);
  ok(eq(c.sequences.newEventTypes, newTypes), name + ': sequences.newEventTypes recomputed');
  const beforeRpcs = rpcCounts(b.summary.userMessages), afterRpcs = rpcCounts(a.summary.userMessages);
  ok(eq(c.rpcMultiplicity.before, beforeRpcs) && eq(c.rpcMultiplicity.after, afterRpcs) && eq(c.rpcMultiplicity.duplicateRpcsAfter, dupsOf(a.summary.userMessages.map((u) => u.rpcId))), name + ': rpcMultiplicity recomputed; duplicateRpcsAfter=' + JSON.stringify(c.rpcMultiplicity.duplicateRpcsAfter));
  ok(c.rpcMultiplicity.duplicateRpcsAfter.length === 0 && Object.values(afterRpcs).every((n) => n === 1), name + ': no duplicate rpcId after');
  const bUsers = new Set(b.summary.userMessages.map((u) => u.seq)), bAss = new Set(b.summary.assistantMessages.map((u) => u.seq)), bTurns = new Set(b.summary.turnEnds.map((u) => u.seq));
  const newUsers = a.summary.userMessages.filter((u) => !bUsers.has(u.seq));
  const newAss = a.summary.assistantMessages.filter((u) => !bAss.has(u.seq));
  const newTurns = a.summary.turnEnds.filter((u) => !bTurns.has(u.seq));
  const field = (rows, ks) => rows.map((r) => Object.fromEntries(ks.map((kk) => [kk, r[kk]])));
  ok(eq(field(c.newUsers || [], ['seq', 'rpcId', 'textLen', 'textSha256']), field(newUsers, ['seq', 'rpcId', 'textLen', 'textSha256'])), name + ': newUsers recomputed');
  ok(eq(field(c.newAssistants || [], ['seq', 'turn', 'step', 'textLen', 'textSha256']), field(newAss, ['seq', 'turn', 'step', 'textLen', 'textSha256'])), name + ': newAssistants recomputed');
  ok(eq(c.newTurnEnds || [], newTurns), name + ': newTurnEnds recomputed');
  ok(c.checks && c.checks.noShrinkingEventSet === true && c.checks.noDuplicateRpcIdsAfter === true && c.checks.jsonlSeqEqual === true && c.checks.jsonlTypesEqual === true, name + ': all 4 checks true');
  ok(a.jsonl.rpcVsJsonlSeqsEqual === true && a.jsonl.rpcVsJsonlTypesEqual === true && b.jsonl.rpcVsJsonlSeqsEqual === true && b.jsonl.rpcVsJsonlTypesEqual === true, name + ': truth rpcVsJsonl seq/type equal on both snapshots');
  cres.push({ name, session: k, before: c.beforeLabel, after: c.afterLabel, newSeqs, delta: c.counts.delta, newAssistants: newAss.map((x) => ({ seq: x.seq, textLen: x.textLen, textSha256: x.textSha256 })) });
  ok(c.sequences.goneSeqs.length === 0, name + ': no seq vanished');
}

// ---------- Host-restart / revoke specific ----------
const bh = T['before-host-restart'].targets.A, ah = T['after-host-restart'].targets.A;
ok(bh.events.cursor === 35 && bh.events.count === 36 && ah.events.cursor === 36 && ah.events.count === 37, 'host restart: A cursor 35/36 -> 36/37');
ok(eq(ah.events.seqs.slice(-1), [36]) && ah.events.types[36] === 'session/end-seed' && eq(ah.events.types.slice(0, 36), bh.events.types), 'host restart: only new event is seq36 session/end-seed');
ok(ah.summary.userMessages.length === bh.summary.userMessages.length && ah.summary.assistantMessages.length === bh.summary.assistantMessages.length && ah.summary.turnEnds.length === bh.summary.turnEnds.length, 'host restart: users/assistants/turnEnds counts unchanged');
ok(eq(bStable(T['after-host-restart']), bStable(T['before-host-restart'])), 'host restart: B events/summary/jsonl unchanged');
ok(eq(T['after-revoke'].targets.A, T['after-host-restart'].targets.A), 'revoke: A unchanged (delta 0)');
ok(eq(T['after-revoke'].targets.B, T['after-host-restart'].targets.B), 'revoke: B unchanged');
ok(eq(T['after-revoke'].list, T['after-host-restart'].list) && T['after-revoke'].list.count === 22, 'revoke: session list unchanged count=22');

// ---------- retry math from hilog ----------
const hilogFull = dump('hilog-full');
const hLines = hilogFull.split(/\r?\n/).filter(Boolean);
function parseSeries(lines, sinceMs, untilMs) {
  const out = [];
  for (const l of lines) {
    const tm = l.match(/^12-18 (\d\d):(\d\d):(\d\d\.\d+)/); if (!tm) continue;
    const ms = ((+tm[1] * 60 + +tm[2]) * 60 + +tm[3]) * 1000;
    if (ms < sinceMs || ms > untilMs) continue;
    let m = l.match(/retry schedule #(\d+) attempt=(\d+) delayMs=(\d+) cap=(\d+)s/);
    if (m) { out.push({ kind: 'schedule', n: +m[1], attempt: +m[2], delayMs: +m[3], capMs: +m[4] * 1000, ms }); continue; }
    m = l.match(/retry fire #(\d+) attempt=(\d+)/);
    if (m) { out.push({ kind: 'fire', n: +m[1], attempt: +m[2], ms }); continue; }
    m = l.match(/connect start epoch=(\d+) reason=(\w+) attempt=(\d+)/);
    if (m) { out.push({ kind: 'connect', epoch: +m[1], reason: m[2], attempt: +m[3], ms }); continue; }
  }
  return out;
}
const hostSeries = parseSeries(hLines, 9 * 60 * 1000 + 22 * 1000, 11 * 60 * 1000 + 30 * 1000);
const hsSched = hostSeries.filter((x) => x.kind === 'schedule'), hsFire = hostSeries.filter((x) => x.kind === 'fire');
const expectedDelays = [804, 1609, 3516, 6533, 13589, 24837, 28835];
const expectedCaps = [1000, 2000, 4000, 8000, 15000, 30000, 30000];
ok(hsSched.length === 7 && hsFire.length === 7, 'Host-stop hilog: 7 retry schedules + 7 retry fires');
ok(eq(hsSched.map((x) => x.delayMs), expectedDelays), 'Host-stop delays == 804/1609/3516/6533/13589/24837/28835 ms');
ok(eq(hsSched.map((x) => x.capMs), expectedCaps) && eq(hsSched.map((x) => x.attempt), [0, 1, 2, 3, 4, 5, 6]), 'Host-stop caps == 1/2/4/8/15/30/30 s, attempts 0..6');
const math = hsSched.map((s, i) => { const f = hsFire[i]; const cap = s.capMs; return { attempt: i, delayMs: s.delayMs, capMs: cap, inCap: s.delayMs <= cap, inBand: s.delayMs >= Math.floor(cap * 0.8), waitedMs: f ? f.ms - s.ms : null, firedAfterDelay: f ? (f.ms - s.ms) >= s.delayMs - 20 : false }; });
ok(math.every((x) => x.inCap && x.inBand), 'Host-stop: every delay within cap and 80-100% band');
ok(math.every((x) => x.firedAfterDelay), 'Host-stop: every fire >= scheduled delay (timer waited)');
// order: schedule n, fire n, then schedule n+1
const orderSeq = hostSeries.map((x) => x.kind === 'schedule' ? 's' + x.n : x.kind === 'fire' ? 'f' + x.n : 'c' + x.epoch);
ok(eq(orderSeq.filter((x) => x[0] === 's' || x[0] === 'f'), ['s1', 'f1', 's2', 'f2', 's3', 'f3', 's4', 'f4', 's5', 'f5', 's6', 'f6', 's7', 'f7']), 'Host-stop: strict s1,f1,s2,f2...s7,f7 single-task ordering (no overlapping schedules)');
// recovery math
ok(new Date('2026-12-18T00:09:22.310+08:00').getTime() > 0, 'sanity');
const tS = new Date('2026-12-18T00:09:22.310+08:00').getTime(), tR = new Date('2026-12-18T00:11:24.878+08:00').getTime();
ok(tR - tS === 122568, 'Host-stop duration 00:09:22.310 -> 00:11:24.878 == 122,568 ms (UI 122,569 ms rounding)');
// REC-02 retry series
const r2 = parseSeries(hLines, 7 * 60 * 1000 + 47 * 1000, 8 * 60 * 1000 + 1 * 1000);
const r2S = r2.filter((x) => x.kind === 'schedule'), r2F = r2.filter((x) => x.kind === 'fire');
ok(eq(r2S.map((x) => x.delayMs), [984, 1886, 3522, 6893]) && eq(r2S.map((x) => x.capMs), [1000, 2000, 4000, 8000]) && r2F.length === 4, 'REC-02 hilog: 4 retries 984/1886/3522/6893 ms, caps 1/2/4/8 s');
ok(r2S.every((x, i) => x.delayMs >= Math.floor(x.capMs * 0.8) && x.delayMs <= x.capMs) && r2F.every((f, i) => f.ms - r2S[i].ms >= r2S[i].delayMs - 20), 'REC-02 retries within 80-100% band and waited >= delay');
// REC-03 foreground
const fgLine = hLines.find((l) => /connect start epoch=15 reason=foreground/.test(l));
const fgBg = hLines.find((l) => /Ability onBackground tick=2/.test(l));
const fgFg = hLines.find((l) => /Ability onForeground tick=3/.test(l));
ok(!!fgLine && !!fgBg && !!fgFg, 'REC-03: hilog has onBackground tick=2, onForeground tick=3, connect start epoch=15 reason=foreground');
if (fgBg && fgFg) { const bg = new Date('2026-12-18T' + fgBg.match(/12-18 (\d\d:\d\d:\d\d\.\d+)/)[1] + '+08:00').getTime(); const fg = new Date('2026-12-18T' + fgFg.match(/12-18 (\d\d:\d\d:\d\d\.\d+)/)[1] + '+08:00').getTime(); ok(Math.abs((fg - bg) / 1000 - 35.547) < 0.01, 'REC-03: background duration 00:08:12.898 -> 00:08:48.445 == 35.547 s (UI 35.4s)'); }
// REC-06 revocation quiet period
const authLine = hLines.find((l) => /auth-expired.*停止重连/.test(l));
const afterAuth = hLines.filter((l) => /^12-18 00:12:15\.79[1-9]|^12-18 00:12:(1[6-9]|[2-5]\d)/.test(l));
ok(!!authLine && /00:12:15\.790/.test(authLine), 'REC-06: hilog auth-expired at 00:12:15.790 (WS 401)');
ok(afterAuth.length === 0, 'REC-06: no retry/connect hilog lines after auth-expired (hilog-full ends at 00:12:15.790)');
ok(hLines.filter((l) => /WS error|retry schedule|retry fire|connect start/.test(l)).length === 50, 'REC-06: hilog-full has 50 WS-error/retry/connect lines total (50 -> 50 snapshot claim; no lines after 00:12:15.790)');
ok(/WS error epoch=23 code=200 data=401/.test(hilogFull) && /WS error epoch=22 code=200 data=0/.test(hilogFull), 'REC-06: hilog has WS error epoch22 code200 data0 then epoch23 data401');

// ---------- device dumps ----------
const d01 = dump('01-list');
ok(/共 20 个会话/.test(d01), 'dump01: session/list shows 20 before A/B creation (README baseline "列表 22" is post-create truth/list)');
const d06 = dump('06-switch-B'), d07 = dump('07-B-short'), d08 = dump('08-back-A');
ok(/当前会话 B/.test(d06) && /快照 @ 00:05:06\.615 · epoch 2 · cursor 2 · records 3 · 会话 B/.test(d06) && /event 帧 0/.test(d06) && /wrongSession 0/.test(d06), 'dump06: switched to B, epoch2 snapshot cursor2/records3, 0 events, wrongSession 0');
ok(d06.includes('00:05:06.606  切到会话 B') && (d06.match(/assistant-stream rev 42/g) || []).length === 1, 'dump06: switch at 00:05:06.606 while A stream had reached rev42 (ongoing)');
ok((d06.match(/A-LONG/g) || []).length === 0 && (d06.match(/B-OK/g) || []).length === 0, 'dump06: no A/B answer text in B view');
ok(/assistant seq 16 · 11 字/.test(d07) && /follow live · cursor 19 · records 20/.test(d07) && /B-OK-4a7d90/.test(d07) && /wrongSession 0/.test(d07), 'dump07: B short reply 11 chars; follow cursor19/20; wrongSession 0');
ok(/epoch 3/.test(d08) && /快照 @ 00:05:27\.038 · epoch 3 · cursor 19 · records 20 · 会话 A/.test(d08) && /assistant seq 17 · 1133 字/.test(d08) && /wrongSession 0/.test(d08), 'dump08: back to A epoch3 snapshot cursor19/20, assistant seq17 1133 chars, wrongSession 0');
ok((d08.match(/B-OK/g) || []).length === 0 && (d08.match(/B 短提示/g) || []).length === 0 && (d08.match(/P0-07-B-4a7d90/g) || []).length === 0 && (d08.match(/P0-07-A-LONG/g) || []).length === 1, 'dump08: B answer/prompt text 0 hits; A prompt 1 hit');
ok((d08.match(/assistant-stream rev/g) || []).length === 10 && /00:05:17\.238  assistant-stream rev 9/.test(d08), 'dump08 observation: global log still shows previous B stream rev-count lines (rev9..18) but no B text');
ok(/快照 @ 00:05:27\.038/.test(d08) && /assistant seq 17 · 1133 字/.test(d08), 'dump08 matches README REC-04 claims');
const d09 = dump('09-rec01-airplane-on'), d10 = dump('10-rec01-recovered');
ok(/send 未确认/.test(d09) && /90b7b9f0-921b-4bc4-8056-a645cd23557d/.test(d09) && /Host 中该 rpcId 的 user\/message 0 条/.test(d09) && /follow event seq 24 · user\/message/.test(d09), 'dump09: send unconfirmed rpc90b7..., Host 0 rows at readback, then follow seq24 user/message');
ok(/00:05:41\.718  send 未确认/.test(d09) && /00:05:41\.739  follow event seq 24 · user\/message/.test(d09) && /00:05:42\.036  follow event seq 27 · turn\/end/.test(d09), 'dump09: send 未确认 00:05:41.718 -> seq24 +21 ms -> seq27 00:05:42.036');
ok(/尚未恢复到新快照：断线中/.test(d09) && /本轮重试 1 次 · tick 校验 1\/1 通过/.test(d09), 'dump09: in outage after real airplane mode; retry #1');
ok(/Host 收到该 rpcId 的 user\/message 恰 1 条/.test(d10) && /最近恢复：断线→新快照 55005 ms/.test(d10) && /本轮重试 6 次 · tick 校验 6\/6 通过/.test(d10) && /Readback cursor 27 · records 28/.test(d10) && /Host user\/message 1 条 · 同文本 1 条/.test(d10), 'dump10: REC-01 recovered 55,005 ms, 6 retries 6/6, rpc 1 row, readback 27/28');
const d13 = dump('13-rec02-cut-streaming'), d14 = dump('14-rec02-outage'), d15 = dump('15-rec02-recovered');
ok(/rev 1047，文本 \+2574 字/.test(d13) && /accepted（44 ms）/.test(d13) && /727d4bc9-747a-4396-8ceb-4f760dcbd3ca/.test(d13), 'dump13: REC-02 accepted 44ms rpc727d..., stream cut at rev1047 +2574 chars');
ok(/retrying · 回退重连中/.test(d14) && /写冻结：当前未就绪（retrying）/.test(d14) && /delayMs=984 cap=1s/.test(d14) && /delayMs=1886 cap=2s/.test(d14) && /delayMs=3522 cap=4s/.test(d14), 'dump14: retrying/write-freeze; REC-02 retry delays 984/1886/3522 with caps');
ok(/outage#3 \/ recover#2/.test(d14) && /本轮重试 3 次 · tick 校验 3\/3/.test(d14), 'dump14: outage#3/recover#2, 3 retries 3/3 at this snapshot');
ok(/最近恢复：断线→新快照 13366 ms/.test(d15) && /Readback cursor 35 · records 36/.test(d15) && /assistant seq 33 · 1077 字/.test(d15) && /lost 0 · contiguous true/.test(d15) && /duplicate 0/.test(d15) && /本轮重试 4 次 · tick 校验 4\/4/.test(d15), 'dump15: recovered 13,366 ms, readback35/36, seq33 1077 chars, lost0/dup0, 4 retries 4/4');
ok(/Host user\/message 1 条 · 同文本 1 条/.test(d15) && /user\/message 3 · 注入 user 3 · assistant\/message 3/.test(d15), 'dump15: rpc727d... 1 row; 3 users/3 assistant');
const d16 = dump('16-rec03-foreground');
ok(/最近恢复：回前台强制核对→新快照 35 ms（epoch 15）/.test(d16) && /后台 35\.4s/.test(d16) && /累计 outage#3 \/ recover#3/.test(d16) && /断线次数 3 · 恢复次数 3/.test(d16) && /快照 @ 00:08:48\.613 · epoch 15 · cursor 35 · records 36/.test(d16), 'dump16: foreground forced recheck epoch15, 35ms snapshot, background 35.4s, outage/recover stays 3/3');
const d18 = dump('18-pre-rec07-ready'), d19 = dump('19-post-rec07');
ok(/旧代次候选：epoch 14 的真实旧快照（当前 epoch 15）/.test(d18) && /注入 0 次 · gate 丢弃 0 次 · 状态写入 0/.test(d18) && /注入上一连接的旧代次快照（合成投递）/.test(d18), 'dump18: old epoch14 snapshot candidate; synthetic injection button; counters 0');
ok(/旧代次候选：epoch 14 的真实旧快照（当前 epoch 15） · 注入 1 次 · gate 丢弃 1 次 · 状态写入 0/.test(d19) && /generation gate 丢弃/.test(d19) && /cursor 35 \/ records 36 保持不变/.test(d19), 'dump19: synthetic injection1/drop1/writes0; cursor35/records36 unchanged');
ok(/REC-07 generation gate 丢弃旧帧 epoch=14 current=15 · 状态未写入 cursor=35 records=36/.test(hilogFull) && /REC-07 开始合成投递旧帧/.test(hilogFull), 'hilog: REC-07 synthetic old frame gate drop epoch14 current15 at 00:09:09.051');
const d20 = dump('20-host-outage-start'), d21 = dump('21-host-outage-writefreeze'), d22 = dump('22-host-outage-full'), d23 = dump('23-host-recovered');
ok(/outage#4 \/ recover#3/.test(d20) && /00:09:22\.310  retry schedule #1 attempt=0 delayMs=804 cap=1s/.test(d20) && /断线前基线（error-200 code=200 @ 00:09:22\.309）/.test(d20), 'dump20: Host-stop outage#4 starts 00:09:22.309/310; retry#1 804ms cap1s');
ok(/retrying · 回退重连中/.test(d21) && /写冻结：当前未就绪（retrying）/.test(d21) && /epoch 17/.test(d21) && /本轮重试 2 次 · tick 校验 2\/2/.test(d21), 'dump21: retrying epoch17 write-freeze; 2 retries 2/2');
ok(/accepted（44 ms）/.test(d21) && !/send begin/.test(d21) && !/send 未确认/.test(d21), 'dump21: last send remains earlier accepted 44ms; no new send begin/unconfirmed (click on disabled send produced no send)');
ok(/retrying · 回退重连中/.test(d22) && /epoch 21/.test(d22) && /本轮重试 7 次 · tick 校验 7\/7 通过/.test(d22) && /delayMs=6533 cap=8s/.test(d22) && /delayMs=13589 cap=15s/.test(d22) && /delayMs=24837 cap=30s/.test(d22) && /delayMs=28835 cap=30s/.test(d22), 'dump22: retrying epoch21; 7 retries 7/7; caps 8/15/30/30 shown');
ok(/最近恢复：断线→新快照 122569 ms/.test(d23) && /epoch 22 · cursor 35 · records 36/.test(d23) && /follow event seq 36 · session\/end-seed/.test(d23) && /Readback cursor 36 · records 37/.test(d23) && /assistant seq 33 · 1077 字/.test(d23) && /本轮重试 7 次 · tick 校验 7\/7/.test(d23) && /断线次数 4 · 恢复次数 4/.test(d23), 'dump23: Host recovered epoch22 122,569ms, end-seed seq36, readback36/37, 1077 chars, 7/7 ticks');
const d24 = dump('24-auth-expired-1'), d25 = dump('25-auth-expired-after11s');
ok(/auth-expired · 登录已失效/.test(d24) && /WS 401，401\/403/.test(d24) && /重试计数冻结在 1/.test(d24) && /已停止自动重连（auth-expired）；不会循环配对/.test(d24), 'dump24: auth-expired WS401, retries frozen at 1, auto reconnect stopped');
ok(/快照 @ 00:11:24\.878 · epoch 22 · cursor 35 · records 36/.test(d24) && /旧数据不可再取/.test(d24) && /follow socket-lost · cursor 36 · records 37/.test(d24), 'dump24: old snapshot/events retained after auth-expired (epoch22); follow socket-lost');
ok(d24.replace(/\d\d:\d\d:\d\d/g, '') === d25.replace(/\d\d:\d\d:\d\d/g, ''), 'dump24 vs dump25: only clock/Generated timestamps differ; otherwise byte-identical state');
const gen = (s) => ((s.match(/\*\*Generated\*\*: ([^\n]+)/) || [])[1] || '').trim();
ok(gen(d24) === '2026-12-18 00:12:21' && gen(d25) === '2026-12-18 00:12:39', 'dump24/25 Generated: 00:12:21 -> 00:12:39 (18 s apart; README says "11 s 后")');
ok((d24.match(/^\d\d:\d\d:\d\d\.\d\d\d/gm) || []).length === (d25.match(/^\d\d:\d\d:\d\d\.\d\d\d/gm) || []).length && (d24.match(/^00:12:15\.790/m) || []).length === 1, 'dump24/25: same embedded log line count (19) and last line 00:12:15.790');
const d21and22send = d21.includes('00:07:40.717') || d22.includes('00:07:40.717');
ok(d21and22send, 'dump21/22: last accepted send time 00:07:40.717 remains visible (no later send)');
// screenshot files + hashes (viewed separately by read_image)
ok(fs.statSync(D + 'shot-outage-writefreeze.jpeg').size === 248189 && fs.statSync(D + 'shot-auth-expired.jpeg').size === 264774, 'screenshots present with stated sizes (248,189 / 264,774 B)');

// ---------- P0-06 carry-over items (lead 23:49 decision: RUN-02 generation + RUN-06 old page -> P0-07; reopen if uncovered) ----------
const allUiDumps = texts.map((n) => dump(n.replace(/\.txt$/, ''))).join('\n');
const probeSrc = fs.readFileSync('app/entry/src/main/ets/views/RecoveryProbeView.ets', 'utf8');
const readmeP07 = fs.readFileSync('artifacts/native/P0-07/README.md', 'utf8');
const hasMoreTrue = (allUiDumps.match(/hasMore true/g) || []).length;
const hasMoreFalse = (allUiDumps.match(/hasMore false/g) || []).length;
ok(hasMoreTrue === 0 && hasMoreFalse >= 20, 'P0-06 carry-over check: every P0-07 readback shows hasMore=false (no multi-page session in P0-07; hasMore true count=0)');
ok(!/加载更早|还有更早|旧页|olderPage|loadOlder/.test(allUiDumps), 'P0-06 carry-over check: P0-07 device dumps contain no old-page ("加载更早"/older page) UI or evidence');
ok(/beforeSeq: null, throughSeq: null, maxMessages: 200/.test(probeSrc) && !/loadOlder|加载更早|olderPage/i.test(probeSrc), 'P0-06 carry-over check: RecoveryProbeView readback is a single page (beforeSeq:null, maxMessages:200); no older-page loader');
ok(/RUN-06/.test(readmeP07) && /RUN-02/.test(readmeP07) && /旧页/.test(readmeP07) && /重开/.test(readmeP07) && /接受例外/.test(readmeP07), 'P0-06 carry-over (post-lead-decision): README now discloses RUN-06 old page NOT covered + lead 00:31 exception/permanent disclosure; does not claim coverage');
const p06Carryover = {
  run02: 'COVERED (as scoped): P0-07 uses epoch/generation gate per connection; old epoch frames rejected; epoch logged on every connect/snapshot; recovery readback reconcile present; original NativeMuxClient.generation field not separately evidenced (disclosed)',
  run06OldPage: 'NOT COVERED in P0-07: all P0-07 sessions fit one page (hasMore false; no 加载更早); RecoveryProbeView single page beforeSeq:null/maxMessages:200; P0-06 historical screen old page (25/41 hasMore=true) not reopened. P0-06 4D.3 says reopen carry-over at P0-07 acceptance if uncovered; lead 00:31 accepted exception + permanent disclosure, no retest; do NOT write "P0-06 carry-over fully closed" (OPEN-38 is 已决定（例外）, not covered/closed as pass)',
  evidence: { hasMoreFalse, hasMoreTrue, oldPageTokensInDumps: (allUiDumps.match(/加载更早|还有更早|旧页|olderPage|loadOlder/g) || []).length, probeSinglePage: /beforeSeq: null, throughSeq: null, maxMessages: 200/.test(probeSrc), readmeMentionsRun0602: /RUN-06|RUN-02|加载更早|旧页/.test(readmeP07), readmeDisclosesException: /接受例外/.test(readmeP07) },
};

// ---------- README / disclosure discrepancies (non-blocking notes, recorded) ----------
const readme = fs.readFileSync(R + 'README.md', 'utf8');
const beforeRevoke = JSON.parse(fs.readFileSync(H + 'devices-before-revoke.json', 'utf8'));
const revoke = JSON.parse(fs.readFileSync(H + 'device-revoke.json', 'utf8'));
const notes = {
  devicesBeforeRevokeActual: { count: beforeRevoke.listBefore.devices.length, ids: beforeRevoke.listBefore.devices.map((d) => d.idPrefix), edgeCount: beforeRevoke.listBefore.devices.filter((d) => d.kind === 'browser').length },
  revokeBeforeCount: revoke.listBefore.devices.length,
  revokeAfterCount: revoke.listAfter.devices.length,
  revokeBeforeIds: revoke.listBefore.devices.map((d) => d.idPrefix),
  revokeAfterIds: revoke.listAfter.devices.map((d) => d.idPrefix),
  revokeValue: revoke.revoke.value,
  authQuietDumpDeltaSeconds: 18,
  hilogFullLastLine: hLines[hLines.length - 1].slice(0, 120),
  hilogMatch50: hLines.filter((l) => /WS error|retry schedule|retry fire|connect start/.test(l)).length,
  d01ListCount: 20,
  truthListCount: T['after-revoke'].list.count,
  rpc01: sumA.userMessages[1].rpcId,
  rpc02: sumA.userMessages[2].rpcId,
  rpc04: sumA.userMessages[0].rpcId,
  nextRetryFrozen: /已停止自动重连（auth-expired）；不会循环配对/.test(d24),
  connectionButtonsEnabledAfterAuth: /Button 连接\/重连 A/.test(d24) && /Button 切到\/连接 B/.test(d24) && /Button 创建 A\/B 测试会话/.test(d24) && /Button session\/events 回读对账（手动）/.test(d24),
  retryTicksHostStop: math,
  retryTicksRec02: r2S,
  dump08LogRetainsPrevSessionRevLines: (d08.match(/assistant-stream rev/g) || []).length,
  readmeSaysBeforeRevoke4: /devices-before-revoke\.json`：4 台设备/.test(readme),
  readmeSaysAfter11s: /11 s 后/.test(readme.split('### 7.9')[0]),
  readmeSaysClock06: /相差 <1 s.*约 0\.6 s/.test(readme),
};
// Independent documentation checks (these are must-fix candidates, not redline failures)
ok(beforeRevoke.listBefore.devices.length === 3 && beforeRevoke.listBefore.devices.filter((d) => d.kind === 'browser').length === 2, 'host/devices-before-revoke.json independently parsed: 3 devices = target 1a702418 + 2 Edge (128a1dd1,b1c38fb9)');
ok(revoke.steps.find((s) => s.name === 'deviceHub/list before').count === 4 && revoke.listBefore.devices.length === 4 && revoke.listAfter.devices.length === 3 && revoke.revoke.ok === true && revoke.revoke.value.status === 'completed' && revoke.revoke.value.deviceId === '<TARGET_DEVICE_ID>' && revoke.revoke.value.issuers[0].issuer === 'client-remote-connection' && revoke.revoke.value.issuers[0].state === 'revoked', 'host/device-revoke.json independently parsed: list 4->3, completed/revoked, target placeholder');
const docFindings = [];
if (readme.includes('devices-before-revoke.json`：4 台设备')) docFindings.push('README §4.6 says devices-before-revoke.json has 4 devices; JSON has 3 (target + 2 Edge).');
if (/11 s 后/.test(readme.split('### 7.9')[0])) docFindings.push('README §4.6 says 11 s later; dump Generated times are 00:12:21 -> 00:12:39 (18 s), hilog file mtime 00:12:56. No state change either way.');
if (/相差 <1 s.*约 0\.6 s/.test(readme)) docFindings.push('README §7.1 says clock delta <1 s / about 0.6 s; measured Host seq24 time minus device receipt is ~0.995 s (see notes).');
notes.docFindings = docFindings;
ok(docFindings.length === 0, 'README first-round doc findings are resolved in post-fix README (devices-before-revoke 3, ~18 s, clock ~1.0 s)');
// ---------- terminal recheck of lead commit 657aaff (docs/tools/README only; evidence untouched) ----------
ok(/### 7\.6/.test(readme) && /24 处/.test(readme) && /json-escaped-x2-nested/.test(readme), 'README §7.6/§8 now discloses MUST-1: 6 truth JSONs, 24 full-path occurrences, 4-backslash nested rule');
ok(!/devices-before-revoke\.json`：4 台设备/.test(readme) && /devices-before-revoke\.json`[^。\n]*3 台/.test(readme) && /listBefore` 为 4 台/.test(readme), 'README §4.6 now separates 3-device list-only snapshot from revoke listBefore=4 (4->3 unchanged)');
ok(/约 18 s 后复查/.test(readme) && /约 \*\*1\.0 s\*\*/.test(readme), 'README now states ~18 s window and ~1.0 s clock delta');
const changedSince = cp.execSync('git diff --name-only d99af62..HEAD', { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
const nonDocChanged = changedSince.filter((p) => !/^(docs\/|artifacts\/native\/P0-07\/README\.md$|artifacts\/native\/P0-07\/leak-scan\.|artifacts\/native\/P0-07\/red-audit\/)/.test(p));
ok(nonDocChanged.length === 0, 'lead commits 6944970 + 657aaff changed only docs/README/leak-scan/red-audit since d99af62; app/device/host/tools/truth/compare/HAP untouched');
const finalRound = { leadFixCommit: '657aafffa77c80eb537209e57ad078c6428f647e', changedSinceD99af62: changedSince.length, nonDocChanged, must1Status: 'closed after rescan (see leak-audit-p07.txt)', residualLowWording: 'README §7.6/leak-scan note say 2 fixture + 2 install per session; actual 1+1 per target, 4 per file (24=12+12) — lead to correct wording', docFindings };
// clock delta measured (Host JSONL event time vs device log)
const hostSeq24 = new Date(decA.events.find((e) => e.seq === 24).time).getTime();
const devSeq24 = new Date('2026-12-18T00:05:41.739+08:00').getTime();
notes.hostMinusDeviceSeq24Ms = hostSeq24 - devSeq24;
ok(true, 'clock note: Host JSONL seq24 time minus device received time = ' + (hostSeq24 - devSeq24) + ' ms (README says <1s / ~0.6s)');

// ---------- write sanitized summary ----------
const out = {
  schema: 'dsh-native-p07/red-independent@1', generatedAt: new Date().toISOString(),
  hap: { sha256: sha(hb).toUpperCase(), bytes: hb.length, mtime: hs.mtime.toISOString() },
  runtimeDecode: { A: { session: A, bytes: decA.bytes, frames: decA.frames, lines: decA.lines, events: decA.events.length, sha256: decA.sha, userSeqs: sumA.userMessages.map((u) => u.seq), assistantSeqs: sumA.assistantMessages.map((a) => a.seq), turnEndSeqs: sumA.turnEnds.map((t) => t.seq), endSeedSeq: 36 }, B: { session: B, bytes: decB.bytes, frames: decB.frames, lines: decB.lines, events: decB.events.length, sha256: decB.sha, userSeqs: sumB.userMessages.map((u) => u.seq), assistantSeqs: sumB.assistantMessages.map((a) => a.seq), turnEndSeqs: sumB.turnEnds.map((t) => t.seq) } },
  finalTruthMatchesRuntime: true,
  truthLabels: labels.map((l) => ({ label: l, list: T[l].list.count, A: { cursor: T[l].targets.A.events.cursor, records: T[l].targets.A.events.count, sha: T[l].targets.A.jsonl.sha256.slice(0, 12) }, B: { cursor: T[l].targets.B.events.cursor, records: T[l].targets.B.events.count } })),
  compareRecompute: cres,
  retryMath: { hostStop: math, rec02: r2S, hostStopTotalMs: tR - tS },
  notes,
  p06Carryover,
  finalRound,
  assertions: { total: undefined, failed: fails },
};
out.assertions.total = 'see consistency-checks.txt ok/FAIL lines';
fs.writeFileSync(R + 'red-audit/independent-truth.json', JSON.stringify(out, null, 2) + '\n');
console.log('---');
console.log('FAILED: ' + fails.length);
if (fails.length) console.log(fails.join('\n'));
process.exitCode = fails.length ? 1 : 0;
