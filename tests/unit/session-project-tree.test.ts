import test from 'node:test';
import assert from 'node:assert/strict';

import {
  HOST_PROJECT_NAME_FALLBACK,
  HOST_UNGROUPED_KEY,
  HOST_UNGROUPED_NAME,
  HOST_UNGROUPED_PATH,
  buildOfficialProjectBrowser,
  isHostProjectGroupKey,
  officialProjectKey,
} from '../../app/entry/src/main/ets/core/sessions/session-project-tree.ts';
import type { SessionSummary } from '../../app/entry/src/main/ets/core/protocol/session.ts';
import type { WorkspaceProjectSummary } from '../../app/entry/src/main/ets/core/sessions/session-archive.ts';

function summary(overrides: Partial<SessionSummary> & { sessionId: string }): SessionSummary {
  return {
    updatedAt: 1000,
    running: false,
    blank: false,
    agentAvailable: true,
    cwd: 'C:\\fixtures\\project-a',
    parentSessionId: '',
    origin: '',
    title: '',
    lastPromptAt: null,
    projectionsKind: '',
    formatStatus: '',
    ...overrides,
  };
}

function project(
  workspaceId: string,
  title: string,
  path: string,
  sessionIds: string[],
): WorkspaceProjectSummary {
  return {
    workspaceId,
    title,
    path,
    sessionIds,
    createdAt: '2026-12-17T00:00:00.000Z',
    updatedAt: '2026-12-17T00:00:00.000Z',
  };
}

function fixture(): { sessions: SessionSummary[]; items: WorkspaceProjectSummary[] } {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 'a1', title: 'A newest', cwd: 'C:\\fixtures\\a', updatedAt: 9000, blank: true }),
    summary({ sessionId: 'a2', title: 'A second', cwd: 'C:\\fixtures\\a', updatedAt: 1000 }),
    summary({ sessionId: 'a3', title: 'A third', cwd: 'C:\\fixtures\\a', updatedAt: 5000, running: true }),
    summary({ sessionId: 'b1', title: 'B newest', cwd: 'C:\\fixtures\\b', updatedAt: 8000, blank: true }),
    summary({ sessionId: 'b2', title: 'B second', cwd: 'C:\\fixtures\\b', updatedAt: 2000 }),
    summary({ sessionId: 'u1', title: 'U newest', cwd: 'C:\\fixtures\\a', updatedAt: 7000, blank: true }),
    summary({ sessionId: 'u2', title: 'U second', cwd: 'C:\\fixtures\\b', updatedAt: 6000 }),
    summary({ sessionId: 'u3', title: 'U oldest', cwd: 'C:\\fixtures\\c', updatedAt: 3000 }),
  ];
  const items: WorkspaceProjectSummary[] = [
    project('ws-b', 'same-name', 'C:\\fixtures\\b', ['b2', 'b1']),
    project('ws-a', 'same-name', 'C:\\fixtures\\a', ['a3', 'a1', 'a2']),
  ];
  return { sessions, items };
}

test('official project key helpers identify Host project groups', () => {
  assert.equal(officialProjectKey('ws-a'), 'ws:ws-a');
  assert.equal(isHostProjectGroupKey('ws:ws-a'), true);
  assert.equal(isHostProjectGroupKey(HOST_UNGROUPED_KEY), false);
  assert.equal(isHostProjectGroupKey('C:\\fixtures\\a'), false);
});

test('groups follow Host project order, then ungrouped; duplicate project names are flagged', () => {
  const { sessions, items } = fixture();
  const view = buildOfficialProjectBrowser(sessions, '', 'all', [], [], items, []);
  assert.equal(view.total, 8);
  assert.equal(view.matched, 8);
  assert.equal(view.groupCount, 3);
  assert.deepEqual(view.groups.map((group) => group.key), ['ws:ws-b', 'ws:ws-a', HOST_UNGROUPED_KEY]);
  assert.equal(view.groups[0].name, 'same-name');
  assert.equal(view.groups[0].displayPath, 'C:\\fixtures\\b');
  assert.equal(view.groups[0].workspaceId, 'ws-b');
  assert.equal(view.groups[0].duplicateName, true);
  assert.equal(view.groups[1].duplicateName, true);
  assert.equal(view.groups[2].name, HOST_UNGROUPED_NAME);
  assert.equal(view.groups[2].displayPath, HOST_UNGROUPED_PATH);
  assert.equal(view.groups[2].isNoProject, true);
  assert.equal(view.groups[2].workspaceId, '');
  assert.equal(view.groups[0].matchedCount, 2);
  assert.equal(view.groups[1].matchedCount, 3);
  assert.equal(view.groups[2].matchedCount, 3);
});

test('membership uses workspace.sessionIds, not cwd equality; ungrouped is recency-ordered', () => {
  const { sessions, items } = fixture();
  const view = buildOfficialProjectBrowser(sessions, '', 'all', [], [], items, []);
  // u1 has cwd C:\fixtures\a and u2 has C:\fixtures\b, but neither is in a project sessionIds.
  assert.deepEqual(view.groups[0].sessions.map((row) => row.sessionId), ['b2', 'b1']);
  assert.deepEqual(view.groups[1].sessions.map((row) => row.sessionId), ['a3', 'a1', 'a2']);
  assert.deepEqual(view.groups[2].sessions.map((row) => row.sessionId), ['u1', 'u2', 'u3']);
});

test('local project pin/collapse preferences and unknown keys', () => {
  const { sessions, items } = fixture();
  const pinnedA = buildOfficialProjectBrowser(
    sessions, '', 'all', [HOST_UNGROUPED_KEY], [officialProjectKey('ws-a'), 'missing'], items, [],
  );
  assert.deepEqual(pinnedA.groups.map((group) => group.key), ['ws:ws-a', 'ws:ws-b', HOST_UNGROUPED_KEY]);
  assert.equal(pinnedA.groups[0].pinned, true);
  assert.equal(pinnedA.groups[2].collapsed, true);
  const pinnedUngrouped = buildOfficialProjectBrowser(
    sessions, '', 'all', [], [HOST_UNGROUPED_KEY], items, [],
  );
  assert.deepEqual(
    pinnedUngrouped.groups.map((group) => group.key),
    [HOST_UNGROUPED_KEY, 'ws:ws-b', 'ws:ws-a'],
  );
});

test('pinned sessions sort first in Host pin order inside each group and in ungrouped', () => {
  const { sessions, items } = fixture();
  const view = buildOfficialProjectBrowser(
    sessions, '', 'all', [], [], items, ['a2', 'u3', 'b1', 'a2', 'missing'],
  );
  assert.deepEqual(view.groups[0].sessions.map((row) => row.sessionId), ['b1', 'b2']);
  assert.deepEqual(view.groups[1].sessions.map((row) => row.sessionId), ['a2', 'a3', 'a1']);
  assert.deepEqual(view.groups[2].sessions.map((row) => row.sessionId), ['u3', 'u1', 'u2']);
});

test('search is local over title/cwd/session id and keeps only matching rows/groups', () => {
  const { sessions, items } = fixture();
  const hit = buildOfficialProjectBrowser(sessions, 'U second', 'all', [], [], items, []);
  assert.equal(hit.hasSearchOrFilter, true);
  assert.equal(hit.matched, 1);
  assert.deepEqual(hit.groups.map((group) => group.key), [HOST_UNGROUPED_KEY]);
  assert.deepEqual(hit.groups[0].sessions.map((row) => row.sessionId), ['u2']);
  const noMatch = buildOfficialProjectBrowser(sessions, 'zzz-nothing', 'all', [], [], items, []);
  assert.equal(noMatch.matched, 0);
  assert.equal(noMatch.hasNoMatch, true);
  assert.equal(noMatch.groups.length, 0);
  const byCwd = buildOfficialProjectBrowser(sessions, 'fixtures\\a', 'all', [], [], items, []);
  assert.equal(byCwd.matched, 4);
});

test('status filter and counts apply before ordering; running/blank totals stay accurate', () => {
  const { sessions, items } = fixture();
  const blank = buildOfficialProjectBrowser(sessions, '', 'blank', [], [], items, []);
  assert.equal(blank.filter, 'blank');
  assert.equal(blank.matched, 3);
  assert.equal(blank.blank, 3);
  assert.equal(blank.running, 0);
  assert.deepEqual(blank.groups.map((group) => group.key), ['ws:ws-b', 'ws:ws-a', HOST_UNGROUPED_KEY]);
  assert.deepEqual(blank.groups.map((group) => group.matchedCount), [1, 1, 1]);
  const running = buildOfficialProjectBrowser(sessions, '', 'running', [], [], items, []);
  assert.equal(running.matched, 1);
  assert.equal(running.running, 1);
  assert.deepEqual(running.groups.map((group) => group.key), ['ws:ws-a']);
  assert.deepEqual(running.groups[0].sessions.map((row) => row.sessionId), ['a3']);
});

test('empty inputs: no sessions -> emptyAll; items without matches -> only ungrouped; no items -> all ungrouped', () => {
  const { sessions, items } = fixture();
  const empty = buildOfficialProjectBrowser([], '', 'all', [], [], items, []);
  assert.equal(empty.emptyAll, true);
  assert.equal(empty.groupCount, 0);
  const noItems = buildOfficialProjectBrowser(sessions, '', 'all', [], [], [], []);
  assert.deepEqual(noItems.groups.map((group) => group.key), [HOST_UNGROUPED_KEY]);
  assert.equal(noItems.groups[0].matchedCount, 8);
  const noMatches = buildOfficialProjectBrowser(
    [summary({ sessionId: 'only', cwd: 'C:\\fixtures\\z' })], '', 'all', [], [], items, [],
  );
  assert.deepEqual(noMatches.groups.map((group) => group.key), [HOST_UNGROUPED_KEY]);
});

test('unknown member ids are ignored; a session in two projects appears only in the first', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 's1', title: 'One', updatedAt: 100 }),
    summary({ sessionId: 's2', title: 'Two', updatedAt: 200 }),
  ];
  const items: WorkspaceProjectSummary[] = [
    project('ws-1', 'First', 'C:\\p1', ['missing', 's1']),
    project('ws-2', 'Second', 'C:\\p2', ['s1', 's2']),
  ];
  const view = buildOfficialProjectBrowser(sessions, '', 'all', [], [], items, []);
  assert.deepEqual(view.groups.map((group) => group.key), ['ws:ws-1', 'ws:ws-2']);
  assert.deepEqual(view.groups[0].sessions.map((row) => row.sessionId), ['s1']);
  assert.deepEqual(view.groups[1].sessions.map((row) => row.sessionId), ['s2']);
  assert.equal(view.matched, 2);
});

test('archived/member edge: archived pool shows only archived members; nonmembers stay ungrouped', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 'a1', title: 'A archived', updatedAt: 100 }),
    summary({ sessionId: 'u1', title: 'U archived', updatedAt: 200 }),
  ];
  const items: WorkspaceProjectSummary[] = [project('ws-a', 'A', 'C:\\a', ['a1'])];
  const view = buildOfficialProjectBrowser(sessions, '', 'all', [], [], items, []);
  assert.deepEqual(view.groups.map((group) => group.key), ['ws:ws-a', HOST_UNGROUPED_KEY]);
  assert.deepEqual(view.groups[0].sessions.map((row) => row.sessionId), ['a1']);
  assert.deepEqual(view.groups[1].sessions.map((row) => row.sessionId), ['u1']);
});

test('project titles are used for duplicate detection; empty title falls back to path basename', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 's1', cwd: 'C:\\x\\one' }),
    summary({ sessionId: 's2', cwd: 'C:\\x\\two' }),
  ];
  const items: WorkspaceProjectSummary[] = [
    project('ws-1', '', 'C:\\x\\one', ['s1']),
    project('ws-2', '', 'C:\\x\\two', ['s2']),
  ];
  const view = buildOfficialProjectBrowser(sessions, '', 'all', [], [], items, []);
  assert.equal(view.groups[0].name, 'one');
  assert.equal(view.groups[1].name, 'two');
  assert.equal(view.groups[0].duplicateName, false);
  assert.equal(HOST_PROJECT_NAME_FALLBACK.length > 0, true);
});

test('inputs are not mutated and returned arrays are fresh', () => {
  const { sessions, items } = fixture();
  const sessionsBefore = JSON.stringify(sessions);
  const itemsBefore = JSON.stringify(items);
  const pinned: string[] = [];
  const view = buildOfficialProjectBrowser(sessions, '', 'all', [], [], items, pinned);
  assert.equal(JSON.stringify(sessions), sessionsBefore);
  assert.equal(JSON.stringify(items), itemsBefore);
  view.groups[0].sessions.reverse();
  assert.deepEqual(view.groups[0].sessions.map((row) => row.sessionId), ['b1', 'b2']);
  const rebuilt = buildOfficialProjectBrowser(sessions, '', 'all', [], [], items, pinned);
  assert.deepEqual(rebuilt.groups[0].sessions.map((row) => row.sessionId), ['b2', 'b1']);
});

test('P1-03d: includeEmptyProjects keeps empty Host projects in default order without changing session counts', () => {
  const { sessions, items } = fixture();
  const withEmpty: WorkspaceProjectSummary[] = [
    project('ws-alpha', 'alpha', 'D:\\dsh-fixtures\\p1-03d\\alpha', []),
    ...items,
  ];
  const defaultView = buildOfficialProjectBrowser(sessions, '', 'all', [], [], withEmpty, [], true);
  assert.deepEqual(defaultView.groups.map((group) => group.key), ['ws:ws-alpha', 'ws:ws-b', 'ws:ws-a', HOST_UNGROUPED_KEY]);
  assert.equal(defaultView.groups[0].matchedCount, 0);
  assert.equal(defaultView.groups[0].sessions.length, 0);
  assert.equal(defaultView.groups[0].name, 'alpha');
  assert.equal(defaultView.groups[0].duplicateName, false);
  assert.equal(defaultView.matched, sessions.length);
  assert.equal(defaultView.total, sessions.length);
  assert.equal(defaultView.blank, 3);
  assert.equal(defaultView.running, 1);

  // Explicit opt-in is required: the legacy 7-arg call keeps empty groups hidden.
  const legacy = buildOfficialProjectBrowser(sessions, '', 'all', [], [], withEmpty, []);
  assert.deepEqual(legacy.groups.map((group) => group.key), ['ws:ws-b', 'ws:ws-a', HOST_UNGROUPED_KEY]);

  // Search / status filter / archived views opt out and hide zero-match groups.
  const searched = buildOfficialProjectBrowser(sessions, 'alpha', 'all', [], [], withEmpty, [], false);
  assert.equal(searched.groups.length, 0);
  assert.equal(searched.hasNoMatch, true);
  const filtered = buildOfficialProjectBrowser(sessions, '', 'blank', [], [], withEmpty, [], false);
  assert.deepEqual(filtered.groups.map((group) => group.key), ['ws:ws-b', 'ws:ws-a', HOST_UNGROUPED_KEY]);
  const archived = buildOfficialProjectBrowser([], '', 'all', [], [], withEmpty, [], false);
  assert.equal(archived.groups.length, 0);
  assert.equal(archived.emptyAll, true);
});

test('P1-03d: empty project pinned locally leads the Host groups; duplicate names still flag across all projects', () => {
  const { sessions, items } = fixture();
  const withEmpty: WorkspaceProjectSummary[] = [
    ...items,
    project('ws-alpha', 'alpha', 'D:\\dsh-fixtures\\p1-03d\\alpha', []),
  ];
  const pinned = buildOfficialProjectBrowser(sessions, '', 'all', [], ['ws:ws-alpha'], withEmpty, [], true);
  assert.equal(pinned.groups[0].key, 'ws:ws-alpha');
  assert.equal(pinned.groups[0].pinned, true);
  assert.equal(pinned.groups[0].sessions.length, 0);

  const duplicateEmpty: WorkspaceProjectSummary[] = [
    ...items,
    project('ws-alpha', 'same-name', 'D:\\dsh-fixtures\\p1-03d\\alpha', []),
  ];
  const dup = buildOfficialProjectBrowser(sessions, '', 'all', [], [], duplicateEmpty, [], true);
  assert.equal(dup.groups[0].name, 'same-name');
  assert.equal(dup.groups[0].duplicateName, true);
  assert.equal(dup.groups[1].duplicateName, true);
  assert.equal(dup.groups[2].duplicateName, true);
});
