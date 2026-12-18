// red-verifier P1-03c: independent logic checks (helper + real Host snapshot replay + args/parser).
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  HOST_UNGROUPED_KEY,
  buildOfficialProjectBrowser,
  isHostProjectGroupKey,
  officialProjectKey,
} from '../../../../app/entry/src/main/ets/core/sessions/session-project-tree.ts';
import {
  buildSessionCreateArgs,
  buildWorkspaceSessionCreateArgs,
} from '../../../../app/entry/src/main/ets/core/sessions/session-create.ts';
import {
  applyWorkspaceFollowFrame,
  emptyWorkspaceFollowState,
} from '../../../../app/entry/src/main/ets/core/sessions/session-archive.ts';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'artifacts/native/P1-03c/red-audit/logic-check.txt');
const D = path.join(ROOT, 'artifacts/native/P1-03c');
const L = [];
const ok = (label, fn) => { try { fn(); L.push('ok   ' + label); } catch (e) { L.push('FAIL ' + label + ' :: ' + e.message); process.exitCode = 1; } };
const S = (o) => ({ updatedAt: 1000, running: false, blank: false, agentAvailable: true, cwd: 'C:\\fixtures\\a', parentSessionId: '', origin: '', title: '', lastPromptAt: null, projectionsKind: '', formatStatus: '', ...o });
const P = (workspaceId, title, p, sessionIds) => ({ workspaceId, title, path: p, sessionIds, createdAt: '', updatedAt: '' });

// synthetic fixture: Host project order B -> A, sessionIds order authoritative, same name.
const fxSessions = [
  S({ sessionId: 'a1', title: 'A newest', cwd: 'C:\\fx\\a', updatedAt: 9000, blank: true }),
  S({ sessionId: 'a2', title: 'A second', cwd: 'C:\\fx\\a', updatedAt: 1000 }),
  S({ sessionId: 'a3', title: 'A third', cwd: 'C:\\fx\\a', updatedAt: 5000, running: true }),
  S({ sessionId: 'b1', title: 'B newest', cwd: 'C:\\fx\\b', updatedAt: 8000, blank: true }),
  S({ sessionId: 'b2', title: 'B second', cwd: 'C:\\fx\\b', updatedAt: 2000 }),
  S({ sessionId: 'u1', title: 'U newest', cwd: 'C:\\fx\\a', updatedAt: 7000, blank: true }),
  S({ sessionId: 'u2', title: 'U second', cwd: 'C:\\fx\\b', updatedAt: 6000 }),
  S({ sessionId: 'u3', title: 'U oldest', cwd: 'C:\\fx\\c', updatedAt: 3000 }),
];
const fxItems = [
  P('ws-b', 'same-name', 'C:\\fx\\b', ['b2', 'b1']),
  P('ws-a', 'same-name', 'C:\\fx\\a', ['a3', 'a1', 'a2']),
];

ok('synthetic: group order B->A->ungrouped; sessionIds member order (not recency); duplicate names flagged', () => {
  const v = buildOfficialProjectBrowser(fxSessions, '', 'all', [], [], fxItems, []);
  assert.deepEqual(v.groups.map((g) => g.key), ['ws:ws-b', 'ws:ws-a', HOST_UNGROUPED_KEY]);
  assert.deepEqual(v.groups[0].sessions.map((r) => r.sessionId), ['b2', 'b1']);
  assert.deepEqual(v.groups[1].sessions.map((r) => r.sessionId), ['a3', 'a1', 'a2']);
  assert.deepEqual(v.groups[2].sessions.map((r) => r.sessionId), ['u1', 'u2', 'u3']);
  assert.equal(v.groups[0].duplicateName, true); assert.equal(v.groups[1].duplicateName, true);
  assert.equal(v.total, 8); assert.equal(v.matched, 8); assert.equal(v.groupCount, 3);
  assert.equal(v.groups[0].workspaceId, 'ws-b'); assert.equal(v.groups[2].workspaceId, '');
  assert.equal(isHostProjectGroupKey('ws:ws-b'), true); assert.equal(isHostProjectGroupKey(HOST_UNGROUPED_KEY), false);
  assert.equal(officialProjectKey('ws-b'), 'ws:ws-b');
});
ok('synthetic: pinned-session order first in project and ungrouped; duplicates/unknown ignored', () => {
  const v = buildOfficialProjectBrowser(fxSessions, '', 'all', [], [], fxItems, ['a2', 'u3', 'b1', 'a2', 'missing']);
  assert.deepEqual(v.groups[0].sessions.map((r) => r.sessionId), ['b1', 'b2']);
  assert.deepEqual(v.groups[1].sessions.map((r) => r.sessionId), ['a2', 'a3', 'a1']);
  assert.deepEqual(v.groups[2].sessions.map((r) => r.sessionId), ['u3', 'u1', 'u2']);
});
ok('synthetic: local project pin/collapse (incl. ungrouped pin) and unknown keys', () => {
  const v = buildOfficialProjectBrowser(fxSessions, '', 'all', [HOST_UNGROUPED_KEY], [officialProjectKey('ws-a'), 'missing'], fxItems, []);
  assert.deepEqual(v.groups.map((g) => g.key), ['ws:ws-a', 'ws:ws-b', HOST_UNGROUPED_KEY]);
  assert.equal(v.groups[0].pinned, true); assert.equal(v.groups[2].collapsed, true);
  const u = buildOfficialProjectBrowser(fxSessions, '', 'all', [], [HOST_UNGROUPED_KEY], fxItems, []);
  assert.deepEqual(u.groups.map((g) => g.key), [HOST_UNGROUPED_KEY, 'ws:ws-b', 'ws:ws-a']);
});
ok('synthetic: search & status filter apply before ordering; counts correct', () => {
  const blank = buildOfficialProjectBrowser(fxSessions, '', 'blank', [], [], fxItems, []);
  assert.equal(blank.matched, 3); assert.equal(blank.blank, 3); assert.deepEqual(blank.groups.map((g) => g.matchedCount), [1, 1, 1]);
  const running = buildOfficialProjectBrowser(fxSessions, '', 'running', [], [], fxItems, []);
  assert.equal(running.matched, 1); assert.deepEqual(running.groups.map((g) => g.key), ['ws:ws-a']);
  const hit = buildOfficialProjectBrowser(fxSessions, 'U second', 'all', [], [], fxItems, []);
  assert.equal(hit.matched, 1); assert.deepEqual(hit.groups.map((g) => g.key), [HOST_UNGROUPED_KEY]);
  const no = buildOfficialProjectBrowser(fxSessions, 'zzz', 'all', [], [], fxItems, []);
  assert.equal(no.matched, 0); assert.equal(no.hasNoMatch, true); assert.equal(no.groups.length, 0);
  const byCwd = buildOfficialProjectBrowser(fxSessions, 'fx\\a', 'all', [], [], fxItems, []);
  assert.equal(byCwd.matched, 4); // a1,a2,a3 + u1 (u1 cwd fx\a; membership is sessionIds, not cwd)
});
ok('synthetic: cross-project duplicate -> first project only; unknown member ignored', () => {
  const ss = [S({ sessionId: 's1', updatedAt: 100 }), S({ sessionId: 's2', updatedAt: 200 })];
  const it = [P('ws-1', 'First', 'C:\\p1', ['missing', 's1']), P('ws-2', 'Second', 'C:\\p2', ['s1', 's2'])];
  const v = buildOfficialProjectBrowser(ss, '', 'all', [], [], it, []);
  assert.deepEqual(v.groups.map((g) => g.key), ['ws:ws-1', 'ws:ws-2']);
  assert.deepEqual(v.groups[0].sessions.map((r) => r.sessionId), ['s1']);
  assert.deepEqual(v.groups[1].sessions.map((r) => r.sessionId), ['s2']);
  assert.equal(v.matched, 2);
});
ok('synthetic: archived pool keeps member in project, nonmember ungrouped; empty/no-items cases', () => {
  const ss = [S({ sessionId: 'a1', updatedAt: 100 }), S({ sessionId: 'u1', updatedAt: 200 })];
  const it = [P('ws-a', 'A', 'C:\\a', ['a1'])];
  const v = buildOfficialProjectBrowser(ss, '', 'all', [], [], it, []);
  assert.deepEqual(v.groups.map((g) => g.key), ['ws:ws-a', HOST_UNGROUPED_KEY]);
  const empty = buildOfficialProjectBrowser([], '', 'all', [], [], it, []);
  assert.equal(empty.emptyAll, true); assert.equal(empty.groupCount, 0);
  const noItems = buildOfficialProjectBrowser(fxSessions, '', 'all', [], [], [], []);
  assert.deepEqual(noItems.groups.map((g) => g.key), [HOST_UNGROUPED_KEY]); assert.equal(noItems.groups[0].matchedCount, 8);
  const noMatch = buildOfficialProjectBrowser([S({ sessionId: 'only', cwd: 'C:\\z' })], '', 'all', [], [], fxItems, []);
  assert.deepEqual(noMatch.groups.map((g) => g.key), [HOST_UNGROUPED_KEY]);
});
ok('synthetic: empty-title helper fallback (path basename; pure helper only); title counted for duplicates', () => {
  const ss = [S({ sessionId: 's1', cwd: 'C:\\x\\one' }), S({ sessionId: 's2', cwd: 'C:\\x\\two' })];
  const it = [P('ws-1', '', 'C:\\x\\one', ['s1']), P('ws-2', '', 'C:\\x\\two', ['s2'])];
  const v = buildOfficialProjectBrowser(ss, '', 'all', [], [], it, []);
  assert.equal(v.groups[0].name, 'one'); assert.equal(v.groups[1].name, 'two'); assert.equal(v.groups[0].duplicateName, false);
});
ok('synthetic: inputs are not mutated and returned arrays are fresh', () => {
  const before = JSON.stringify(fxSessions) + JSON.stringify(fxItems);
  const v = buildOfficialProjectBrowser(fxSessions, '', 'all', [], [], fxItems, []);
  assert.equal(JSON.stringify(fxSessions) + JSON.stringify(fxItems), before);
  v.groups[0].sessions.reverse();
  const rebuilt = buildOfficialProjectBrowser(fxSessions, '', 'all', [], [], fxItems, []);
  assert.deepEqual(rebuilt.groups[0].sessions.map((r) => r.sessionId), ['b2', 'b1']);
});
ok('create args: exact workspaceId-only and cwd-only shapes', () => {
  const workspaceId = '0dc16202-9c2b-4968-8b92-f829ab296e62';
  const wa = buildWorkspaceSessionCreateArgs(workspaceId);
  assert.deepEqual(wa, { request: { workspaceId } });
  assert.equal(JSON.stringify(wa), '{"request":{"workspaceId":"0dc16202-9c2b-4968-8b92-f829ab296e62"}}');
  assert.deepEqual(Object.keys(wa.request), ['workspaceId']); assert.equal('cwd' in wa.request, false);
  const ca = buildSessionCreateArgs('C:\\fx\\a');
  assert.deepEqual(ca, { request: { cwd: 'C:\\fx\\a' } });
  assert.deepEqual(Object.keys(ca.request), ['cwd']); assert.equal('workspaceId' in ca.request, false);
});

// replay real Host after snapshot through the helper
const after = JSON.parse(fs.readFileSync(path.join(D, 'host-list-after.json'), 'utf8'));
const items = after.workspaceFollowBaseline.items;
const hostRows = after.sessions.map((r) => S({ sessionId: r.sessionId, title: r.title ?? '', cwd: r.cwd, updatedAt: r.updatedAt, running: r.running, blank: r.blank, agentAvailable: r.agentAvailable, origin: r.origin ?? '' }));
const target = 'session-0eedc011-2f71-421d-880d-a47817f1bb04';
const newId = 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3';
ok('Host-after replay: 24 rows -> B(3)->A(3)->ungrouped(18), member order, blank 11, Host project count 2', () => {
  const v = buildOfficialProjectBrowser(hostRows, '', 'all', [], [], items, []);
  assert.deepEqual(v.groups.map((g) => g.key), [officialProjectKey('0dc16202-9c2b-4968-8b92-f829ab296e62'), officialProjectKey('74bf1a10-0c11-4a26-9ed1-4f6b95305bac'), HOST_UNGROUPED_KEY]);
  assert.deepEqual(v.groups[0].sessions.map((r) => r.sessionId), [newId, 'session-a2962f22-26a1-48ed-9564-266919f1d270', 'session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6']);
  assert.deepEqual(v.groups[1].sessions.map((r) => r.sessionId), ['session-95f8fb94-6cb6-4481-9474-9761e75eac2e', 'session-26d59014-0e2b-4762-b20a-7cff453f774e', 'session-f7ef31a0-fd60-4921-a804-143f96f95688']);
  assert.equal(v.groups[2].sessions.length, 18); assert.equal(v.groups[2].matchedCount, 18);
  assert.equal(v.total, 24); assert.equal(v.matched, 24); assert.equal(v.blank, 11); assert.equal(v.running, 0); assert.equal(v.groupCount, 3);
  assert.equal(v.groups.filter((g) => isHostProjectGroupKey(g.key)).length, 2);
  assert.deepEqual(v.groups.map((g) => g.matchedCount), [3, 3, 18]);
  assert.deepEqual(v.groups.map((g) => g.blankCount), [2, 1, 8]);
});
ok('Host-after replay: blank filter -> 11/24, groups B(2)->A(1)->ungrouped(8), Host 2', () => {
  const v = buildOfficialProjectBrowser(hostRows, '', 'blank', [], [], items, []);
  assert.equal(v.matched, 11); assert.equal(v.blank, 11); assert.equal(v.running, 0); assert.equal(v.total, 24);
  assert.deepEqual(v.groups.map((g) => g.matchedCount), [2, 1, 8]); assert.equal(v.groups.length, 3);
});
ok('Host-after replay: query 重命名核对 -> 1/24, only ungrouped, Host project groups 0', () => {
  const v = buildOfficialProjectBrowser(hostRows, '重命名核对', 'all', [], [], items, []);
  assert.equal(v.matched, 1); assert.deepEqual(v.groups.map((g) => g.key), [HOST_UNGROUPED_KEY]);
  assert.equal(v.groups[0].sessions[0].sessionId, target); assert.equal(v.groups.filter((g) => isHostProjectGroupKey(g.key)).length, 0);
});
ok('Host-after replay: archived pool [target] -> only ungrouped(1), Host project groups 0', () => {
  const pool = hostRows.filter((r) => r.sessionId === target);
  const v = buildOfficialProjectBrowser(pool, '', 'all', [], [], items, []);
  assert.equal(v.total, 1); assert.equal(v.matched, 1); assert.deepEqual(v.groups.map((g) => g.key), [HOST_UNGROUPED_KEY]);
  assert.equal(v.groups.filter((g) => isHostProjectGroupKey(g.key)).length, 0);
});
ok('Host-after replay: local pin A -> A first; unpin -> B->A->ungrouped', () => {
  const a = buildOfficialProjectBrowser(hostRows, '', 'all', [], [officialProjectKey('74bf1a10-0c11-4a26-9ed1-4f6b95305bac')], items, []);
  assert.equal(a.groups[0].workspaceId, '74bf1a10-0c11-4a26-9ed1-4f6b95305bac'); assert.equal(a.groups[0].pinned, true);
  const b = buildOfficialProjectBrowser(hostRows, '', 'all', [], [], items, []);
  assert.deepEqual(b.groups.slice(0, 2).map((g) => g.workspaceId), ['0dc16202-9c2b-4968-8b92-f829ab296e62', '74bf1a10-0c11-4a26-9ed1-4f6b95305bac']);
});
const wb = after.workspaceFollowBaseline;
const goodItem = (id, title, p, ids) => ({ workspaceId: id, title, path: p, sessionIds: ids, createdAt: '2026-12-17T00:00:00.000Z', updatedAt: '2026-12-17T00:00:00.000Z' });
const bPath = wb.items[0].path, aPath = wb.items[1].path;
const bId = wb.items[0].workspaceId, aId = wb.items[1].workspaceId;
const goodBaseline = { type: 'baseline', value: { items: [goodItem(bId, 'same-name', bPath, wb.items[0].sessionIds), goodItem(aId, 'same-name', aPath, wb.items[1].sessionIds)], archivedSessionIds: [], pinnedSessionIds: [] } };
ok('applyWorkspaceFollowFrame valid baseline -> ok, items order B->A, archived/pinned []', () => {
  const r = applyWorkspaceFollowFrame(goodBaseline, emptyWorkspaceFollowState());
  assert.equal(r.ok, true); assert.equal(r.kind, 'baseline'); assert.equal(r.state.items.length, 2);
  assert.equal(r.state.items[0].workspaceId, bId); assert.equal(r.state.items[1].workspaceId, aId);
  assert.deepEqual(r.state.items[0].sessionIds, wb.items[0].sessionIds); assert.deepEqual(r.state.archivedSessionIds, []); assert.deepEqual(r.state.pinnedSessionIds, []);
});
ok('applyWorkspaceFollowFrame empty-title baseline -> ok=false invalid (page fallback; R-L5)', () => {
  const bad = { type: 'baseline', value: { items: [goodItem('w1', '', 'C:\\x\\one', ['s1'])], archivedSessionIds: [], pinnedSessionIds: [] } };
  const r = applyWorkspaceFollowFrame(bad, emptyWorkspaceFollowState());
  assert.equal(r.ok, false); assert.equal(r.kind, 'invalid'); assert.equal(r.state.items.length, 0);
});
ok('applyWorkspaceFollowFrame upsert valid prepends new member; empty-title upsert invalid', () => {
  const prev = applyWorkspaceFollowFrame(goodBaseline, emptyWorkspaceFollowState()).state;
  const up = { type: 'upsert', workspace: goodItem(bId, 'same-name', bPath, [newId, ...wb.items[0].sessionIds]) };
  const r = applyWorkspaceFollowFrame(up, prev);
  assert.equal(r.ok, true); assert.equal(r.kind, 'upsert'); assert.equal(r.state.items.length, 2);
  assert.equal(r.state.items[0].sessionIds[0], newId); assert.deepEqual(r.state.items[0].sessionIds.slice(1), wb.items[0].sessionIds);
  assert.deepEqual(r.state.items[1].sessionIds, wb.items[1].sessionIds);
  const bad = applyWorkspaceFollowFrame({ type: 'upsert', workspace: goodItem(bId, '', bPath, [newId]) }, prev);
  assert.equal(bad.ok, false); assert.equal(bad.kind, 'invalid');
});
L.unshift('== red-verifier P1-03c independent logic checks (synthetic + Host-after replay + parser/args) ==');
L.splice(1, 0, 'capturedAt: ' + new Date().toISOString());
L.push('FAIL count=' + L.filter((x) => x.startsWith('FAIL ')).length);
fs.writeFileSync(OUT, L.join('\n') + '\n');
console.log(L.join('\n'));
