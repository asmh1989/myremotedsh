// P2-04e Host snapshot facts: before / after auto-queue / queue pending /
// after removal / final. Read-only snapshots, sanitized (%TEMP%, %USERPROFILE%).
const fs = require('fs');
const path = require('path');
const dir = process.argv[2] || 'artifacts/native/P2-04e';
const load = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const before = load('host-before.json');
const mid = load('host-mid.json');
const rq = load('host-remove-queued.json');
const ra = load('host-remove-after.json');
const after = load('host-after.json');
const out = [];
const p = (s) => out.push(s);
const iso = (ms) => new Date(ms).toISOString();
const plus8 = (ms) => new Date(ms + 8 * 3600 * 1000).toISOString().replace('Z', '+08:00');
const A = '814ba92c-3295-46fd-9962-ac26d6ae1fa3';
const B = 'a2962f22-26a1-48ed-9564-266919f1d270';
const snapshots = [
  ['before', before],
  ['mid', mid],
  ['remove-queued', rq],
  ['remove-after', ra],
  ['after', after],
];

p('P2-04e Host snapshot diff (before / mid / remove-queued / remove-after / after)');
p('schema: ' + before.schema);
p('capturedAt (UTC): ' + snapshots.map(([name, d]) => name + ' ' + d.capturedAt).join(' | '));
p('capturedAt (+08): ' + snapshots.map(([name, d]) => name + ' ' + plus8(Date.parse(d.capturedAt))).join(' | '));
p('');
p('Session count: ' + snapshots.map(([name, d]) => name + '=' + d.count).join(' -> ') + '; workspace/follow items: '
  + snapshots.map(([name, d]) => name + '=' + d.workspaceFollowBaseline.items.length).join(' -> '));
p('workspaceFollowBaseline equal before/after: ' + (JSON.stringify(before.workspaceFollowBaseline) === JSON.stringify(after.workspaceFollowBaseline)));
p('presetRoster equal before/after: ' + (JSON.stringify(before.presetRoster) === JSON.stringify(after.presetRoster)));
p('catalogDefault equal before/after: ' + (JSON.stringify(before.catalogDefault) === JSON.stringify(after.catalogDefault))
  + '; catalogFailures ' + JSON.stringify(before.catalogFailures) + ' -> ' + JSON.stringify(after.catalogFailures));
p('');

p('Session row diffs before->after (24 rows; changed rows only):');
let changed = 0;
for (const row of before.sessions) {
  const next = after.sessions.find((s) => s.sessionId === row.sessionId);
  if (JSON.stringify(row) !== JSON.stringify(next)) {
    changed += 1;
    p('  CHANGED ' + row.sessionId);
    for (const key of Object.keys(row)) {
      if (row[key] !== next[key]) {
        p('    ' + key + ': ' + JSON.stringify(row[key]) + ' -> ' + JSON.stringify(next[key]));
      }
    }
  }
}
p('changed rows: ' + changed + '; rows added/removed: ' + (after.sessions.length - before.sessions.length));
p('');

p('Invariants across all snapshots:');
for (const [name, d] of snapshots) {
  const a = d.sessionDetails.A;
  const b = d.sessionDetails.B;
  p('  ' + name + ': A eventCount=' + a.eventCount + ' cursor=' + a.queueState.cursor + ' running=' + a.queueState.running
    + ' queue=' + JSON.stringify(a.queueState.queue) + ' pending=' + JSON.stringify(a.queueState.pendingInput)
    + '; A details identical to before=' + (JSON.stringify(a) === JSON.stringify(before.sessionDetails.A))
    + '; A row identical=' + (JSON.stringify(d.sessions.find((s) => s.sessionId.includes(A))) === JSON.stringify(before.sessions.find((s) => s.sessionId.includes(A))))
    + '; B events=' + b.eventCount + ' cursor=' + b.queueState.cursor + ' running=' + b.queueState.running
    + ' queue=' + JSON.stringify(b.queueState.queue) + ' pending=' + JSON.stringify(b.queueState.pendingInput));
}
p('');

p('B projections before -> after:');
for (const key of ['asOfSeq', 'agentPreset', 'agentPresetSelectable', 'modelSelection', 'sessionListMetadata']) {
  p('  ' + key + ': ' + JSON.stringify(before.sessionDetails.B.projections[key]) + ' -> ' + JSON.stringify(after.sessionDetails.B.projections[key]));
}
p('  valueKeys unchanged: ' + (JSON.stringify(before.sessionDetails.B.projections.valueKeys) === JSON.stringify(after.sessionDetails.B.projections.valueKeys)));
p('  note: agentPresetSelectable true->false is the Host locking the preset after the first turn started;');
p('        modelSelection lastUsed null->Low is the Host recording the already-selected Low model for the turn;');
p('        title null->"撰写《排队》中文文章" comes from Host automatic session-title events seq19/21 (fallback then provider);');
p('        no model/selection, agentPresets/select, rename, archive, pin or workspace write RPC was sent by the app.');
p('');

const b = after.sessionDetails.B.events;
const bySeq = (seq) => b.find((e) => e.seq === seq);
const line = (seq) => {
  const e = bySeq(seq);
  if (!e) return '  MISSING seq ' + seq;
  const d = e.data || {};
  let extra = '';
  if (e.type === 'agent/inbox/spliced') {
    const ins = (d.inserted || []).map((m) => ({ id: m.id, rpcId: m.source && m.source.rpcId, text: (m.content || []).map((x) => x.text || '').join('') }));
    extra = JSON.stringify({ target: d.target, start: d.start, removedCount: d.removedCount, inserted: ins, outcome: d.outcome });
  } else if (e.type === 'user/message') {
    extra = JSON.stringify({ id: d.id, rpcId: d.source && d.source.rpcId, text: (d.content || []).filter((x) => x.type === 'text').map((x) => x.text).join('').slice(0, 160) });
  } else if (e.type === 'assistant/message') {
    const text = (d.message && d.message.content ? d.message.content : []).filter((x) => x.type === 'text').map((x) => x.text).join('');
    extra = 'text="' + text.slice(0, 120) + '"' + (text.length > 120 ? '… (len ' + text.length + ')' : '');
  } else if (e.type === 'turn/start' || e.type === 'turn/end') {
    extra = JSON.stringify({ turn: d.turn, reason: d.reason });
  } else if (e.type === 'session/title') {
    extra = JSON.stringify({ title: d.title, messageSeqs: d.messageSeqs, source: d.source && d.source.kind });
  }
  return '  seq ' + e.seq + ' ' + e.type + ' time=' + e.time + ' (' + iso(e.time) + ' / ' + plus8(e.time) + ') ' + extra;
};

p('B event timeline (key events; B 7 -> 40 -> 53 -> 54 -> 64 events):');
p('-- auto-queue test (turn 1 + queued turn 2) --');
for (const seq of [7, 8, 12, 19, 21, 29, 32, 33, 34, 36, 37, 39]) p(line(seq));
p('-- removal test (turn 3; queued message inserted then removed; no turn 4) --');
for (const seq of [40, 41, 44, 45, 53, 63]) p(line(seq));
p('');

const autoText = '请只回复：P2-04E 排队成功。';
const removedText = '请只回复：这条消息应被移除。';
const autoUser = b.filter((e) => e.type === 'user/message' && JSON.stringify(e.data).includes(autoText));
const removedUser = b.filter((e) => e.type === 'user/message' && JSON.stringify(e.data).includes(removedText));
p('Checks:');
p('  auto queue user/message seqs: ' + JSON.stringify(autoUser.map((e) => e.seq)) + ' (expected [36], rpcId 04a43e74-8935-44a9-aacc-ba8d2863a782)');
p('  auto queued prompt inbox insert seq: 29 (rpcId 04a43e74-8935-44a9-aacc-ba8d2863a782, target next-turn)');
p('  discarded queue user/message seqs: ' + JSON.stringify(removedUser.map((e) => e.seq)) + ' (expected []; text never became a user/message)');
p('  discarded queue inbox insert seq 45 (id 5c723f9d-a153-42c5-9713-1d9c09123956, rpcId c71adb47-5819-4e59-b38b-b22b2b55fea4) removed at seq 53 outcome=canceled');
p('  turn/end events: ' + JSON.stringify(b.filter((e) => e.type === 'turn/end').map((e) => ({ seq: e.seq, turn: e.data.turn, reason: e.data.reason }))));
p('  B eventTypes: ' + b.map((e) => e.type).join(','));
p('');

p('Removal-state snapshots:');
p('  host-remove-queued capturedAt ' + rq.capturedAt + ' = ' + plus8(Date.parse(rq.capturedAt)) + ': B running=' + rq.sessionDetails.B.queueState.running
  + ' queue=' + JSON.stringify(rq.sessionDetails.B.queueState.queue) + ' cursor=' + rq.sessionDetails.B.queueState.cursor);
p('  host-remove-after capturedAt ' + ra.capturedAt + ' = ' + plus8(Date.parse(ra.capturedAt)) + ': B running=' + ra.sessionDetails.B.queueState.running
  + ' queue=' + JSON.stringify(ra.sessionDetails.B.queueState.queue) + ' cursor=' + ra.sessionDetails.B.queueState.cursor
  + '; new events vs remove-queued: ' + JSON.stringify(ra.sessionDetails.B.events.slice(rq.sessionDetails.B.events.length).map((e) => ({ seq: e.seq, type: e.type }))));
p('');

p('Ledger (app UI writes only, observed from device actions + effects):');
p('  session/prompt x3, all mode=queue: turn 1 long prompt (seq7/12 rpc df0c4daf-0c2d-4233-a6a9-7f0eb6905ac7),');
p('    queued short prompt during turn 1 (seq29/36 rpc 04a43e74-8935-44a9-aacc-ba8d2863a782; auto-run as turn 2),');
p('    turn 3 long prompt (seq40/44 rpc a3496f5d-7187-4265-8c19-a514e4f119ee).');
p('  session/updateQueue x1: remove item 5c723f9d-a153-42c5-9713-1d9c09123956 (seq45 insert -> seq53 removed canceled).');
p('  0 session/cancel / stop taps (all three turns ended by Host with reason completed); no steer/edit; no model/selection, agentPresets/select,');
p('    create/rename/archive/pin/workspace writes. Host auto queue consumed the queued prompt and generated the title; not app RPCs.');
p('  Read-only calls: session/state (queue strip refresh), session/events, session/projections, session/list, workspace/follow, agentPresets/list, models/catalog.');
p('  B log/projcache growth and .credentials.yaml stat-only change are reported in home-stat-diff.txt (credentials never read/hashed/attributed).');

const text = out.join('\n') + '\n';
fs.writeFileSync(path.join(dir, 'host-diff.txt'), text, 'utf8');
console.log(text);
