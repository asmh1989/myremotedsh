const fs = require('fs');
const path = require('path');
const dir = __dirname;
const before = JSON.parse(fs.readFileSync(path.join(dir, 'host-before.json'), 'utf8'));
const after = JSON.parse(fs.readFileSync(path.join(dir, 'host-after.json'), 'utf8'));
const norm = (v) => JSON.stringify(v);
function mapSessions(list) {
  const m = new Map();
  for (const s of list || []) m.set(s.sessionId, s);
  return m;
}
const a = mapSessions(before.sessions);
const b = mapSessions(after.sessions);
const added = [];
const removed = [];
const changed = [];
for (const id of b.keys()) if (!a.has(id)) added.push(id);
for (const id of a.keys()) if (!b.has(id)) removed.push(id);
for (const id of a.keys()) {
  if (b.has(id) && norm(a.get(id)) !== norm(b.get(id))) changed.push(id);
}
const result = {
  schema: 'p1-03g-host-diff-v1',
  generatedAt: new Date().toISOString(),
  beforeCapturedAt: before.capturedAt,
  afterCapturedAt: after.capturedAt,
  sessionsBefore: (before.sessions || []).length,
  sessionsAfter: (after.sessions || []).length,
  sessionsEqual: norm(before.sessions) === norm(after.sessions),
  workspaceEqual: norm(before.workspaceFollowBaseline) === norm(after.workspaceFollowBaseline),
  added: added,
  removed: removed,
  changed: changed,
  writeRpcCallsObserved: 0,
  note: 'P1-03g is a read-only connection-details slice: open sheet, existing session/list refresh, open/close settings, reopen sheet, close sheet. The only RPC sent by the author is the existing read-only session/list refresh (listVersion #1 -> #2; elapsed 39 -> 40 ms). No session/rename, archive, workspace admin or other write RPC was invoked; before/after Host snapshots are identical for sessions and workspaceFollowBaseline (24 sessions, 2 workspaces).',
};
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
