import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RECENT_PAGE_SIZE,
  buildRecentBrowser,
  clampRecentVisibleLimit,
  filterSidebarSessions,
  isSidebarHiddenOrigin,
  normalizeRecentPageSize,
  recentRowRenderKey,
} from '../../app/entry/src/main/ets/core/sessions/session-recent.ts';
import type { SessionSummary } from '../../app/entry/src/main/ets/core/protocol/session.ts';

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

function many(count: number): SessionSummary[] {
  const rows: SessionSummary[] = [];
  for (let index = 0; index < count; index++) {
    rows.push(summary({
      sessionId: `session-${String(index).padStart(2, '0')}`,
      updatedAt: 100000 + index * 1000,
      title: `Row ${index}`,
    }));
  }
  return rows;
}

test('recent: sorts updatedAt descending with sessionId ascending tie-break', () => {
  const rows = [
    summary({ sessionId: 'b', updatedAt: 500, title: 'B' }),
    summary({ sessionId: 'a', updatedAt: 500, title: 'A' }),
    summary({ sessionId: 'new', updatedAt: 900, title: 'New' }),
    summary({ sessionId: 'old', updatedAt: 100, title: 'Old' }),
  ];
  const view = buildRecentBrowser(rows, '', 'all', [], 10, 10);
  assert.deepEqual(view.rows.map((row) => row.sessionId), ['new', 'a', 'b', 'old']);
  // Input order is never mutated.
  assert.deepEqual(rows.map((row) => row.sessionId), ['b', 'a', 'new', 'old']);
  assert.equal(view.matched, 4);
  assert.equal(view.total, 4);
});

test('recent: Host pinned sessions lead in pin order and are not duplicated', () => {
  const rows = [
    summary({ sessionId: 'p1', updatedAt: 100 }),
    summary({ sessionId: 'p2', updatedAt: 200 }),
    summary({ sessionId: 'n1', updatedAt: 900 }),
    summary({ sessionId: 'n2', updatedAt: 800 }),
  ];
  const view = buildRecentBrowser(rows, '', 'all', ['p2', 'missing', 'p1', 'p2'], 10, 10);
  assert.deepEqual(view.rows.map((row) => row.sessionId), ['p2', 'p1', 'n1', 'n2']);
  assert.equal(view.pinnedCount, 2);
});

test('recent: pinned rows follow the current search/filter match set', () => {
  const rows = [
    summary({ sessionId: 'p-run', updatedAt: 100, running: true }),
    summary({ sessionId: 'p-idle', updatedAt: 200 }),
    summary({ sessionId: 'n-run', updatedAt: 900, running: true }),
    summary({ sessionId: 'n-idle', updatedAt: 800 }),
  ];
  const view = buildRecentBrowser(rows, '', 'running', ['p-idle', 'p-run'], 10, 10);
  assert.deepEqual(view.rows.map((row) => row.sessionId), ['p-run', 'n-run']);
  assert.equal(view.pinnedCount, 1);
  assert.equal(view.running, 2);
});

test('recent: excludes subagent and side origins from totals and rows', () => {
  const rows = [
    summary({ sessionId: 'normal', updatedAt: 500, origin: '' }),
    summary({ sessionId: 'sub', updatedAt: 900, origin: 'subagent' }),
    summary({ sessionId: 'side', updatedAt: 800, origin: 'side' }),
    summary({ sessionId: 'forked', updatedAt: 400, origin: 'fork' }),
    summary({ sessionId: 'upper', updatedAt: 300, origin: ' SUBAGENT ' }),
  ];
  const view = buildRecentBrowser(rows, '', 'all', ['sub', 'normal'], 10, 10);
  assert.equal(view.total, 2);
  assert.equal(view.matched, 2);
  assert.equal(view.excludedOriginCount, 3);
  assert.deepEqual(view.rows.map((row) => row.sessionId), ['normal', 'forked']);
  assert.deepEqual(filterSidebarSessions(rows).map((row) => row.sessionId), ['normal', 'forked']);
  assert.equal(isSidebarHiddenOrigin('side'), true);
  assert.equal(isSidebarHiddenOrigin('SUBAGENT'), true);
  assert.equal(isSidebarHiddenOrigin('fork'), false);
});

test('recent: all hidden origins yields an empty view, not a no-match', () => {
  const rows = [
    summary({ sessionId: 'sub', origin: 'subagent' }),
    summary({ sessionId: 'side', origin: 'side' }),
  ];
  const view = buildRecentBrowser(rows, '', 'all', [], 10, 10);
  assert.equal(view.total, 0);
  assert.equal(view.matched, 0);
  assert.equal(view.excludedOriginCount, 2);
  assert.equal(view.emptyAll, true);
  assert.equal(view.hasNoMatch, false);
  assert.equal(view.hasMore, false);
  assert.equal(view.visibleRows.length, 0);
});

test('recent: query matches title, cwd and session id locally', () => {
  const rows = [
    summary({ sessionId: 'alpha-id', updatedAt: 500, title: 'Reader notes', cwd: 'D:\\work\\alpha' }),
    summary({ sessionId: 'beta-id', updatedAt: 600, title: 'Other', cwd: 'D:\\work\\beta' }),
    summary({ sessionId: 'gamma', updatedAt: 700, title: 'Alpha reader', cwd: 'D:\\work\\gamma' }),
  ];
  const byTitle = buildRecentBrowser(rows, '  ALPHA ', 'all', [], 10, 10);
  assert.equal(byTitle.query, 'alpha');
  assert.deepEqual(byTitle.rows.map((row) => row.sessionId), ['gamma', 'alpha-id']);
  assert.equal(byTitle.hasSearchOrFilter, true);
  const byId = buildRecentBrowser(rows, 'beta-id', 'all', [], 10, 10);
  assert.deepEqual(byId.rows.map((row) => row.sessionId), ['beta-id']);
  assert.equal(byId.matched, 1);
  assert.equal(byId.total, 3);
});

test('recent: status filter and counts apply after origin exclusion', () => {
  const rows = [
    summary({ sessionId: 'run', updatedAt: 400, running: true }),
    summary({ sessionId: 'blank', updatedAt: 300, blank: true }),
    summary({ sessionId: 'both', updatedAt: 200, running: true, blank: true }),
    summary({ sessionId: 'hidden-run', updatedAt: 900, running: true, origin: 'subagent' }),
  ];
  const all = buildRecentBrowser(rows, '', 'all', [], 10, 10);
  assert.equal(all.total, 3);
  assert.equal(all.running, 2);
  assert.equal(all.blank, 2);
  const running = buildRecentBrowser(rows, '', 'running', [], 10, 10);
  assert.deepEqual(running.rows.map((row) => row.sessionId), ['run', 'both']);
  assert.equal(running.running, 2);
  const blank = buildRecentBrowser(rows, '', 'blank', [], 10, 10);
  assert.deepEqual(blank.rows.map((row) => row.sessionId), ['blank', 'both']);
  assert.equal(blank.blank, 2);
});

test('recent: 24 rows load 10 then 20 then all with stable page prefixes', () => {
  const rows = many(24);
  const first = buildRecentBrowser(rows, '', 'all', [], RECENT_PAGE_SIZE, RECENT_PAGE_SIZE);
  assert.equal(first.visibleLimit, 10);
  assert.equal(first.visibleRows.length, 10);
  assert.equal(first.matched, 24);
  assert.equal(first.remaining, 14);
  assert.equal(first.hasMore, true);
  assert.equal(first.visibleRows[0].sessionId, 'session-23');
  assert.equal(first.visibleRows[9].sessionId, 'session-14');

  const second = buildRecentBrowser(rows, '', 'all', [], RECENT_PAGE_SIZE, 20);
  assert.equal(second.visibleRows.length, 20);
  assert.equal(second.remaining, 4);
  assert.deepEqual(
    second.visibleRows.slice(0, 10).map((row) => row.sessionId),
    first.visibleRows.map((row) => row.sessionId),
  );
  assert.deepEqual(second.rows.slice(0, 10).map((row) => row.sessionId),
    first.visibleRows.map((row) => row.sessionId));

  const third = buildRecentBrowser(rows, '', 'all', [], RECENT_PAGE_SIZE, 30);
  assert.equal(third.visibleRows.length, 24);
  assert.equal(third.remaining, 0);
  assert.equal(third.hasMore, false);
  assert.equal(new Set(third.visibleRows.map((row) => row.sessionId)).size, 24);
});

test('recent: visible limit is page-minimum and matched-ceiling clamped', () => {
  assert.equal(clampRecentVisibleLimit(1, 24, 10), 10);
  assert.equal(clampRecentVisibleLimit(0, 24, 10), 10);
  assert.equal(clampRecentVisibleLimit(20, 24, 10), 20);
  assert.equal(clampRecentVisibleLimit(99, 24, 10), 24);
  assert.equal(clampRecentVisibleLimit(20, 5, 10), 10);
  assert.equal(clampRecentVisibleLimit(20, 0, 10), 10);
  assert.equal(clampRecentVisibleLimit(7, 5, 3), 5);

  const small = buildRecentBrowser(many(5), '', 'all', [], 10, 20);
  assert.equal(small.visibleRows.length, 5);
  assert.equal(small.visibleLimit, 10);
  assert.equal(small.hasMore, false);

  const bad = buildRecentBrowser(many(12), '', 'all', [], 0, -3);
  assert.equal(bad.pageSize, 10);
  assert.equal(bad.visibleLimit, 10);
  assert.equal(bad.visibleRows.length, 10);
  assert.equal(bad.hasMore, true);
  assert.equal(normalizeRecentPageSize(Number.NaN), 10);
  assert.equal(normalizeRecentPageSize(3.9), 3);
  assert.equal(normalizeRecentPageSize(0), 10);
});

test('recent: query that matches nothing reports no-match while keeping totals', () => {
  const rows = many(6);
  const view = buildRecentBrowser(rows, 'no-such-session', 'all', [], 10, 10);
  assert.equal(view.total, 6);
  assert.equal(view.matched, 0);
  assert.equal(view.hasNoMatch, true);
  assert.equal(view.emptyAll, false);
  assert.equal(view.hasSearchOrFilter, true);
  assert.equal(view.visibleRows.length, 0);
  assert.equal(view.hasMore, false);
  assert.equal(view.remaining, 0);
});

test('recent: empty snapshot is emptyAll and has no visible rows', () => {
  const view = buildRecentBrowser([], '', 'all', ['anything'], 10, 10);
  assert.equal(view.total, 0);
  assert.equal(view.matched, 0);
  assert.equal(view.emptyAll, true);
  assert.equal(view.hasNoMatch, false);
  assert.equal(view.hasMore, false);
  assert.equal(view.rows.length, 0);
  assert.equal(view.visibleRows.length, 0);
});

test('recent: blank rows remain visible and searchable by cwd/id like the tree', () => {
  const rows = [
    summary({ sessionId: 'blank-a', updatedAt: 500, blank: true, title: '', cwd: 'D:\\work\\alpha' }),
    summary({ sessionId: 'normal-b', updatedAt: 400, title: 'Real title', cwd: 'D:\\work\\beta' }),
  ];
  const view = buildRecentBrowser(rows, 'alpha', 'blank', [], 10, 10);
  assert.deepEqual(view.rows.map((row) => row.sessionId), ['blank-a']);
  assert.equal(view.blank, 1);
  assert.equal(view.hasNoMatch, false);
});

test('recent: repeated calls are deterministic and independent of input order', () => {
  const rows = many(12);
  const reversed = rows.slice().reverse();
  const a = buildRecentBrowser(rows, '', 'all', ['session-03'], 10, 10);
  const b = buildRecentBrowser(rows, '', 'all', ['session-03'], 10, 10);
  const c = buildRecentBrowser(reversed, '', 'all', ['session-03'], 10, 10);
  assert.deepEqual(a.rows.map((row) => row.sessionId), b.rows.map((row) => row.sessionId));
  assert.deepEqual(a.rows.map((row) => row.sessionId), c.rows.map((row) => row.sessionId));
  assert.deepEqual(a.rows.map((row) => row.sessionId),
    ['session-03', 'session-11', 'session-10', 'session-09', 'session-08', 'session-07',
      'session-06', 'session-05', 'session-04', 'session-02', 'session-01', 'session-00']);
});

test('recent: row render key is deterministic and includes the session id', () => {
  const row = summary({ sessionId: 'session-a', title: 'Alpha', updatedAt: 1234, blank: true });
  const owner = 'same-name\u0002D:\\work\\a\\same-name';
  const a = recentRowRenderKey(row, 3, 2, owner, false, false);
  const b = recentRowRenderKey(row, 3, 2, owner, false, false);
  assert.equal(a, b);
  assert.ok(a.includes('session-a'));
  assert.notEqual(a, recentRowRenderKey(summary({ sessionId: 'session-b', title: 'Alpha', updatedAt: 1234, blank: true }), 3, 2, owner, false, false));
});

test('recent: row render key changes with list/tree revisions for the same session', () => {
  const row = summary({ sessionId: 'session-a', title: 'Alpha', updatedAt: 1234 });
  const owner = 'same-name\u0002D:\\work\\a\\same-name';
  const base = recentRowRenderKey(row, 3, 2, owner, false, false);
  // A session/list refresh (listVersion) or workspace/follow baseline (wsTreeRev)
  // must rebuild the row even though sessionId is unchanged (R-L1).
  assert.notEqual(base, recentRowRenderKey(row, 4, 2, owner, false, false));
  assert.notEqual(base, recentRowRenderKey(row, 3, 3, owner, false, false));
  assert.notEqual(recentRowRenderKey(row, 4, 3, owner, false, false), recentRowRenderKey(row, 4, 2, owner, false, false));
});

test('recent: row render key covers every rendered content field', () => {
  const baseRow = summary({ sessionId: 'session-a', title: 'Alpha', updatedAt: 1234, cwd: 'D:\\work\\a', blank: true });
  const owner = 'same-name\u0002D:\\work\\a\\same-name';
  const base = recentRowRenderKey(baseRow, 3, 2, owner, false, false);
  const changed: SessionSummary[] = [
    summary({ ...baseRow, title: 'Renamed' }),
    summary({ ...baseRow, updatedAt: 1235 }),
    summary({ ...baseRow, lastPromptAt: 1200 }),
    summary({ ...baseRow, cwd: 'D:\\work\\b' }),
    summary({ ...baseRow, blank: false }),
    summary({ ...baseRow, running: true }),
    summary({ ...baseRow, agentAvailable: false }),
    summary({ ...baseRow, origin: 'fork' }),
    summary({ ...baseRow, parentSessionId: 'session-parent' }),
  ];
  for (const row of changed) {
    assert.notEqual(base, recentRowRenderKey(row, 3, 2, owner, false, false));
  }
  assert.notEqual(base, recentRowRenderKey(baseRow, 3, 2, 'same-name\u0002D:\\work\\b\\same-name', false, false));
  assert.notEqual(base, recentRowRenderKey(baseRow, 3, 2, owner, true, false));
  assert.notEqual(base, recentRowRenderKey(baseRow, 3, 2, owner, false, true));
  assert.notEqual(recentRowRenderKey(baseRow, 3, 2, owner, true, false), recentRowRenderKey(baseRow, 3, 2, owner, false, true));
});

test('recent: row render key distinguishes same-session rename and owner rename scenarios', () => {
  const before = summary({ sessionId: 'session-0eedc011', title: 'P1-04c 重命名核对', updatedAt: 2000, blank: true });
  const afterRename = summary({ ...before, title: 'R-L1-check' });
  const ownerA = 'same-name\u0002%TEMP%\\dsh-p0-test\\native-p04\\a\\same-name';
  const ownerRenamed = 'P1-03f 项目核对\u0002%TEMP%\\dsh-p0-test\\native-p04\\a\\same-name';
  assert.notEqual(
    recentRowRenderKey(before, 7, 2, ownerA, false, false),
    recentRowRenderKey(afterRename, 7, 2, ownerA, false, false),
  );
  assert.notEqual(
    recentRowRenderKey(before, 7, 2, ownerA, false, false),
    recentRowRenderKey(before, 7, 3, ownerRenamed, false, false),
  );
});
