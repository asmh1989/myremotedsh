// P2-04c host diff: before/after snapshots (author capture, read-only) + runtime data vs
// the P2-04b final-state home backup. The committed snapshots contain only sanitized
// session/list rows and the workspace/follow baseline. They never contain cookies,
// tokens, API keys or Host config content. Home file inventory was computed by the
// author's TEMP script: it read+hashed every home file (sha256+size), including
// .credentials.yaml, in-process for change detection. Content was never printed,
// parsed or copied into the repo and no hash was committed (temp inventory only in
// %TEMP%, not retained in repo). The app itself never reads .credentials.yaml.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const dir = __dirname;
const a = JSON.parse(fs.readFileSync(path.join(dir, 'host-before.json'), 'utf8'));
const b = JSON.parse(fs.readFileSync(path.join(dir, 'host-after.json'), 'utf8'));
const am = new Map(a.sessions.map((s) => [s.sessionId, s]));
const bm = new Map(b.sessions.map((s) => [s.sessionId, s]));
const keys = [...new Set([...am.keys(), ...bm.keys()])].sort();
const changed = [];
for (const id of keys) {
  const x = am.get(id);
  const y = bm.get(id);
  if (!x || !y) { changed.push({ sessionId: id, added: !x, removed: !y }); continue; }
  const fields = {};
  for (const k of Object.keys({ ...x, ...y })) {
    if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) fields[k] = { before: x[k], after: y[k] };
  }
  if (Object.keys(fields).length) changed.push({ sessionId: id, fields });
}
const out = {
  schema: 'dsh-native-p2-04c/host-diff@1',
  beforeCapturedAt: a.capturedAt,
  afterCapturedAt: b.capturedAt,
  sessionsBefore: a.sessions.length,
  sessionsAfter: b.sessions.length,
  workspacesBefore: a.workspaceFollowBaseline.items.length,
  workspacesAfter: b.workspaceFollowBaseline.items.length,
  archivedBefore: a.workspaceFollowBaseline.archivedSessionIds,
  archivedAfter: b.workspaceFollowBaseline.archivedSessionIds,
  pinnedBefore: a.workspaceFollowBaseline.pinnedSessionIds,
  pinnedAfter: b.workspaceFollowBaseline.pinnedSessionIds,
  workspaceEqual: JSON.stringify(a.workspaceFollowBaseline) === JSON.stringify(b.workspaceFollowBaseline),
  sessionsEqual: JSON.stringify(a.sessions) === JSON.stringify(b.sessions),
  changedSessions: changed,
  changedSessionCount: changed.length,
  notes: [
    'Only A (session-814ba92c...) and B (session-a2962f22...) changed; 22 other session rows are identical.',
    'A: title null -> P2-04C 模型选择通过; blank true -> false; projectionsAsOfSeq 3 -> 22; updatedAt 1797600761919 -> 1797613269095.',
    'B: only projectionsAsOfSeq 3 -> 4; title/blank/updatedAt unchanged.',
    'workspace/follow baseline is identical (24 sessions, 2 workspaces, archived=[] pinned=[]).',
    'No session create/delete, no archive/pin/rename RPC, no workspace write.',
    'A model/selection event + prompt/reply and B model/selection event were caused by the app UI on the original Host runtime.',
    'Build2 intermediate HAP (ad11931b..., installed 00:58:09-00:59:38) caused the first A High selection and default High (Host model/selection seq4 event time 00:58:35.276 +08; capture final-04 00:58:38); build3 final HAP (bc15422a..., installed 00:59:38) caused the B Low selection (Host event 00:59:55.679 +08; capture final-04 00:59:59; default High -> Low restored), the A prompt/reply under High and all final-01..20 captures.',
    'Home files changed during the slice: A session log 431 -> 26435 B, A projcache 3550 -> 28798 B, B session log 431 -> 556 B, B projcache 3550 -> 3614 B; Host config/credential store also changed in size (app never reads it; author TEMP home inventory read+hashed it in-process [sha256+size] for change detection; content never printed/parsed/copied into repo and no hash committed; temp inventory only in %TEMP%, not retained in repo). profiles/web/cordis.patch.yml returned to its pre-test bytes after Low restored the default.',
  ],
};
console.log(JSON.stringify(out, null, 2));
