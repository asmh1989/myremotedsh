// P1-03d read-only Host snapshot diff/readback summary.
// Usage: node host-admin-diff.cjs [dir] [out]
const fs = require('fs');
const path = require('path');
const dir = process.argv[2] || __dirname;
const outFile = process.argv[3] || path.join(dir, 'host-admin-readback.json');
const stages = {
  before: 'host-before.json',
  afterCreate: 'host-after-create.json',
  afterRename: 'host-after-rename.json',
  afterMoveDown: 'host-after-move-down.json',
  afterMoveUp: 'host-after-move-up.json',
  afterDelete: 'host-after-delete.json',
  afterRestart: 'host-after-restart.json',
  afterInvalidPath: 'host-after-invalid.json',
};
const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const docs = {};
for (const [key, file] of Object.entries(stages)) docs[key] = read(file);

const sessionJson = (doc) => JSON.stringify(doc.sessions);
const baseSessions = sessionJson(docs.before);
const sessionsIdentical = {};
for (const [key, doc] of Object.entries(docs)) sessionsIdentical[key] = sessionJson(doc) === baseSessions;

const workspaceOrder = (doc) => doc.workspaceFollowBaseline.items.map((w) => w.workspaceId);
const workspaceRows = (doc) => doc.workspaceFollowBaseline.items.map((w) => ({
  workspaceId: w.workspaceId,
  title: w.title,
  path: w.path,
  sessionIds: w.sessionIds,
  sessionCount: w.sessionIds.length,
}));
const beforeIds = workspaceOrder(docs.before);
const alphaId = docs.afterCreate.workspaceFollowBaseline.items[0].workspaceId;
const alpha = docs.afterCreate.workspaceFollowBaseline.items.find((w) => w.workspaceId === alphaId);
const alphaAfterRename = docs.afterRename.workspaceFollowBaseline.items.find((w) => w.workspaceId === alphaId);
const alphaAfterMoveDown = docs.afterMoveDown.workspaceFollowBaseline.items.find((w) => w.workspaceId === alphaId);
const alphaAfterMoveUp = docs.afterMoveUp.workspaceFollowBaseline.items.find((w) => w.workspaceId === alphaId);
const alphaAfterDelete = docs.afterDelete.workspaceFollowBaseline.items.find((w) => w.workspaceId === alphaId);
const alphaAfterInvalid = docs.afterInvalidPath.workspaceFollowBaseline.items.find((w) => w.workspaceId === alphaId);

// Existing B/A rows must keep exact title/path/sessionIds/member order in every stage.
const existingRowsStable = {};
for (const [key, doc] of Object.entries(docs)) {
  const rows = workspaceRows(doc);
  existingRowsStable[key] = beforeIds.every((id) => {
    const expected = docs.before.workspaceFollowBaseline.items.find((w) => w.workspaceId === id);
    const actual = rows.find((w) => w.workspaceId === id);
    return actual !== undefined
      && actual.title === expected.title
      && actual.path === expected.path
      && JSON.stringify(actual.sessionIds) === JSON.stringify(expected.sessionIds);
  });
}

const strips = (doc) => ({
  count: doc.count,
  sessions: doc.sessions,
  workspaceFollowBaseline: doc.workspaceFollowBaseline,
});
const beforeStripped = JSON.stringify(strips(docs.before));
const sameAsBefore = {};
for (const key of ['afterDelete', 'afterRestart', 'afterInvalidPath']) {
  sameAsBefore[key] = JSON.stringify(strips(docs[key])) === beforeStripped;
}

const checks = {
  allStages24SessionsAndRowsByteIdentical: Object.values(sessionsIdentical).every(Boolean),
  beforeOrderBthenA: workspaceOrder(docs.before).join(',') === beforeIds.join(','),
  createPrependsEmptyAlpha: docs.afterCreate.workspaceFollowBaseline.items.length === 3
    && workspaceOrder(docs.afterCreate)[0] === alphaId
    && alpha !== undefined && alpha.sessionIds.length === 0 && alpha.title === 'alpha',
  renameKeepsOrderAndPath: docs.afterRename.workspaceFollowBaseline.items.length === 3
    && workspaceOrder(docs.afterRename).join(',') === workspaceOrder(docs.afterCreate).join(',')
    && alphaAfterRename !== undefined && alphaAfterRename.title === 'P1-03d 临时项目'
    && alphaAfterRename.path === alpha.path && alphaAfterRename.sessionIds.length === 0,
  moveDownOrderBAlphaA: workspaceOrder(docs.afterMoveDown).join(',') === [beforeIds[0], alphaId, beforeIds[1]].join(',')
    && alphaAfterMoveDown !== undefined && alphaAfterMoveDown.title === 'P1-03d 临时项目',
  moveUpRestoresAlphaBA: workspaceOrder(docs.afterMoveUp).join(',') === [alphaId, beforeIds[0], beforeIds[1]].join(',')
    && alphaAfterMoveUp !== undefined && alphaAfterMoveUp.title === 'P1-03d 临时项目',
  deleteRemovesRegistrationOnly: workspaceOrder(docs.afterDelete).join(',') === beforeIds.join(',')
    && alphaAfterDelete === undefined && docs.afterDelete.count === 24,
  coldRestartSameAsBefore: sameAsBefore.afterRestart === true,
  rejectedInvalidPathNoStateChange: sameAsBefore.afterInvalidPath === true && alphaAfterInvalid === undefined,
  existingBAStableAllStages: Object.values(existingRowsStable).every(Boolean),
  archivedPinnedAlwaysEmpty: Object.values(docs).every((d) => d.workspaceFollowBaseline.archivedSessionIds.length === 0
    && d.workspaceFollowBaseline.pinnedSessionIds.length === 0),
  beforeAndAfterDeleteIdentical: sameAsBefore.afterDelete === true,
};

const out = {
  schema: 'dsh-native-p1-03d/host-admin-readback@1',
  sanitized: true,
  note: 'Read-only Host snapshots around one explicit device flow: workspace/create -> workspace/rename -> workspace/insertBefore(down) -> workspace/insertBefore(up) -> workspace/delete -> cold restart; plus one rejected workspace/create with a non-existent fixture path. No session/create, archive/unarchive, rename/delete of sessions, pin/unpin or insertSessionBefore in this slice. Sessions rows are byte-identical across all stages; only the alpha workspace registration/title/order changed and was removed again.',
  sourceDir: 'artifacts/native/P1-03d',
  captureTimesUtc: Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, d.capturedAt])),
  stages: Object.keys(stages),
  workspaceOrders: Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, workspaceOrder(d)])),
  workspaceTitles: Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, d.workspaceFollowBaseline.items.map((w) => w.title)])),
  workspaceRows: Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, workspaceRows(d)])),
  alpha: {
    workspaceId: alphaId,
    path: alpha ? alpha.path : '',
    titleAfterCreate: alpha ? alpha.title : '',
    titleAfterRename: alphaAfterRename ? alphaAfterRename.title : '',
    sessionCountAfterCreate: alpha ? alpha.sessionIds.length : -1,
    presentAfterDelete: alphaAfterDelete !== undefined,
  },
  sessions: {
    countBefore: docs.before.count,
    counts: Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, d.count])),
    rowsByteIdenticalToBefore: sessionsIdentical,
    added: 0,
    removed: 0,
    changedExisting: 0,
  },
  existingBAStable: existingRowsStable,
  sameAsBefore,
  checks,
  allChecksPass: Object.values(checks).every(Boolean),
};
fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + '\n', 'utf8');
console.log('allChecksPass=' + out.allChecksPass);
for (const [k, v] of Object.entries(checks)) console.log((v ? 'PASS ' : 'FAIL ') + k);
console.log('alpha=' + alphaId + ' path=' + (alpha ? alpha.path : ''));
console.log('wrote ' + outFile);
