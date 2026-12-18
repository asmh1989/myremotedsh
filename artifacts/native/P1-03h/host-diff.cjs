const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const dir = __dirname;
const tmp = os.tmpdir();
const norm = (v) => JSON.stringify(v);
function readJson(name) { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); }
function mapById(list) { const m = new Map(); for (const row of list || []) m.set(row.sessionId || row.workspaceId, row); return m; }
function sessionDiff(before, after) {
  const a = mapById(before.sessions), b = mapById(after.sessions);
  const added = [], removed = [], changed = [];
  for (const id of b.keys()) if (!a.has(id)) added.push(id);
  for (const id of a.keys()) if (!b.has(id)) removed.push(id);
  for (const id of a.keys()) if (b.has(id) && norm(a.get(id)) !== norm(b.get(id))) changed.push(id);
  return { added, removed, changed };
}
function wsSummary(snapshot) {
  const base = snapshot.workspaceFollowBaseline || {};
  const items = base.items || [];
  return {
    projects: items.map((w) => ({ workspaceId: w.workspaceId, title: w.title, path: w.path, sessionCount: (w.sessionIds || []).length })),
    archivedCount: (base.archivedSessionIds || []).length,
    pinnedCount: (base.pinnedSessionIds || []).length,
  };
}
function workspaceDiff(before, after) {
  const a = mapById(before.workspaceFollowBaseline.items), b = mapById(after.workspaceFollowBaseline.items);
  const added = [], removed = [], changed = [];
  for (const id of b.keys()) if (!a.has(id)) added.push(b.get(id));
  for (const id of a.keys()) if (!b.has(id)) removed.push(a.get(id));
  for (const id of a.keys()) if (b.has(id) && norm(a.get(id)) !== norm(b.get(id))) changed.push(b.get(id));
  return {
    added: added.map((w) => ({ workspaceId: w.workspaceId, title: w.title, path: w.path, sessionCount: (w.sessionIds || []).length })),
    removed: removed.map((w) => w.workspaceId),
    changed: changed.map((w) => w.workspaceId),
  };
}
function hashTree(root) {
  const out = {};
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out[path.relative(root, full).replace(/\\/g, '/')] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    }
  }
  walk(root);
  return out;
}
function treesEqual(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) if (a[key] !== b[key]) return false;
  return true;
}
/** Fields that are runtime-derived summary projections, not persisted session content. */
function stableSessionRow(row) {
  const copy = { ...row };
  delete copy.agentAvailable;
  delete copy.projectionsKind;
  return copy;
}
function volatileFieldChanges(before, after) {
  const a = mapById(before.sessions), b = mapById(after.sessions);
  const counts = {};
  for (const id of a.keys()) {
    if (!b.has(id)) continue;
    const pa = a.get(id), pb = b.get(id);
    for (const key of new Set([...Object.keys(pa), ...Object.keys(pb)])) {
      if (norm(pa[key]) !== norm(pb[key])) {
        const label = key + ': ' + norm(pa[key]) + ' -> ' + norm(pb[key]);
        counts[label] = (counts[label] || 0) + 1;
      }
    }
  }
  return counts;
}
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const origStore = path.join(tmp, 'dsh-native-p04', 'home', 'storages', 'workspace.json');
const origBackupStore = path.join(tmp, 'dsh-native-p04-backup-p103h', 'home', 'storages', 'workspace.json');
const emptyStore = path.join(tmp, 'dsh-native-p04-empty', 'home', 'storages', 'workspace.json');
const origBefore = readJson('host-original-before.json');
const origAfter = readJson('host-original-after.json');
const emptyBefore = readJson('host-empty-before.json');
const emptyAfter = readJson('host-empty-after.json');
const origDataEqualFromBackup = {
  homeSessions: treesEqual(hashTree(path.join(tmp, 'dsh-native-p04-backup-p103h', 'home', 'sessions')), hashTree(path.join(tmp, 'dsh-native-p04', 'home', 'sessions'))),
  homeStorages: treesEqual(hashTree(path.join(tmp, 'dsh-native-p04-backup-p103h', 'home', 'storages')), hashTree(path.join(tmp, 'dsh-native-p04', 'home', 'storages'))),
  homeProfiles: treesEqual(hashTree(path.join(tmp, 'dsh-native-p04-backup-p103h', 'home', 'profiles')), hashTree(path.join(tmp, 'dsh-native-p04', 'home', 'profiles'))),
};

const original = {
  runtime: '%TEMP%\\dsh-native-p04',
  origin: origBefore.origin,
  beforeCapturedAt: origBefore.capturedAt,
  afterCapturedAt: origAfter.capturedAt,
  sessionsBefore: (origBefore.sessions || []).length,
  sessionsAfter: (origAfter.sessions || []).length,
  sessionsEqual: norm(origBefore.sessions) === norm(origAfter.sessions),
  sessionDiff: sessionDiff(origBefore, origAfter),
  stableSessionsEqualIgnoringRuntimeProjections: norm((origBefore.sessions || []).map(stableSessionRow)) === norm((origAfter.sessions || []).map(stableSessionRow)),
  runtimeDerivedSummaryChanges: volatileFieldChanges(origBefore, origAfter),
  workspaceBefore: wsSummary(origBefore),
  workspaceAfter: wsSummary(origAfter),
  workspaceEqual: norm(origBefore.workspaceFollowBaseline) === norm(origAfter.workspaceFollowBaseline),
  workspaceDiff: workspaceDiff(origBefore, origAfter),
  authorReportedWriteRpcCalls: 0,
  originalRuntimeWorkspaceStoreUnchangedFromBackup: sha(origStore) === sha(origBackupStore),
  originalRuntimeWorkspaceStoreSha256: sha(origStore),
  persistedDataDirectoriesUnchangedFromBackup: origDataEqualFromBackup,
  note: 'Original runtime was stopped once and restarted unchanged; only the app cold start and refresh ran against it before restore. After the restart 6/24 session summaries report runtime-derived agentAvailable:true->false and projectionsKind:sequenced->cached; all stable row fields, workspace baseline, archived/pinned and persisted home/sessions+storages+profiles files are unchanged. authorReportedWriteRpcCalls is the author ledger, NOT a snapshot observation; no raw RPC/mux frame logs were captured.',
};
const empty = {
  runtime: '%TEMP%\\dsh-native-p04-empty (disposable copy of original runtime; home/storages/workspace.json rewritten to an empty valid workspace store, 0 projects)',
  origin: emptyBefore.origin,
  beforeCapturedAt: emptyBefore.capturedAt,
  afterCapturedAt: emptyAfter.capturedAt,
  sessionsBefore: (emptyBefore.sessions || []).length,
  sessionsAfter: (emptyAfter.sessions || []).length,
  sessionsEqual: norm(emptyBefore.sessions) === norm(emptyAfter.sessions),
  sessionDiff: sessionDiff(emptyBefore, emptyAfter),
  workspaceBefore: wsSummary(emptyBefore),
  workspaceAfter: wsSummary(emptyAfter),
  workspaceEqual: norm(emptyBefore.workspaceFollowBaseline) === norm(emptyAfter.workspaceFollowBaseline),
  workspaceDiff: workspaceDiff(emptyBefore, emptyAfter),
  archivedBefore: (emptyBefore.workspaceFollowBaseline.archivedSessionIds || []).slice(),
  archivedAfter: (emptyAfter.workspaceFollowBaseline.archivedSessionIds || []).slice(),
  pinnedBefore: (emptyBefore.workspaceFollowBaseline.pinnedSessionIds || []).slice(),
  pinnedAfter: (emptyAfter.workspaceFollowBaseline.pinnedSessionIds || []).slice(),
  authorReportedWriteRpcCalls: 1,
  authorReportedWriteRpc: 'workspace/create {request:{path:"D:\\\\dsh-native-p103h-fixture"}} (one explicit tap on 确认注册; then workspace/follow readback)',
  emptyStoreAfterSha256: sha(emptyStore),
  note: 'Temporary empty copy was served on the same origin http://2.0.1.2:3092 while the original runtime was stopped; original runtime store was untouched (backup hash equal). After the 0->1 project test the empty Host was stopped and the original runtime restarted. authorReportedWriteRpcCalls is the author ledger, NOT a snapshot observation; there are no raw RPC/mux logs.',
};
const result = {
  schema: 'p1-03h-host-diff-v1',
  generatedAt: new Date().toISOString(),
  original,
  emptyCopy: empty,
};
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
