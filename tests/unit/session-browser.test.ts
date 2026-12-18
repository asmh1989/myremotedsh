import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NO_PROJECT_KEY,
  NO_PROJECT_NAME,
  NO_PROJECT_PATH,
  SESSION_FILTER_ALL,
  SESSION_FILTER_BLANK,
  SESSION_FILTER_RUNNING,
  buildSessionBrowser,
  normalizeSessionQuery,
  normalizeStatusFilter,
  projectKeyOf,
  projectNameOf,
  sessionDisplayPath,
  sessionMatchesQuery,
  sessionMatchesStatus,
  sessionStatusFilterLabel,
  sessionTitleOf,
  toggleKey,
} from '../../app/entry/src/main/ets/core/sessions/session-browser.ts';
import type { SessionSummary } from '../../app/entry/src/main/ets/core/protocol/session.ts';

const CWD_A: string = 'C:\\fixtures\\AppData\\Local\\Temp\\dsh-p0-test\\native-p04\\a\\same-name';
const CWD_B: string = 'C:\\fixtures\\AppData\\Local\\Temp\\dsh-p0-test\\native-p04\\b\\same-name';
const CWD_OTHER: string = 'C:\\fixtures\\AppData\\Local\\Temp\\dsh-p0-test\\native-p04\\other-project';
const CWD_NONE: string = '';

function summary(partial: Partial<SessionSummary> & { sessionId: string }): SessionSummary {
  return {
    updatedAt: 100,
    running: false,
    blank: false,
    agentAvailable: true,
    cwd: CWD_A,
    parentSessionId: '',
    origin: '',
    title: '',
    lastPromptAt: null,
    projectionsKind: 'sequenced',
    formatStatus: 'current',
    ...partial,
  };
}

test('project keys/names and display path normalize Windows/POSIX and empty cwd', () => {
  assert.equal(projectNameOf(CWD_A), 'same-name');
  assert.equal(projectNameOf(CWD_A + '\\'), 'same-name');
  assert.equal(projectNameOf(CWD_A.split('\\').join('/')), 'same-name');
  assert.equal(projectNameOf(CWD_OTHER), 'other-project');
  assert.equal(projectNameOf(CWD_NONE), NO_PROJECT_NAME);
  assert.equal(projectKeyOf(CWD_NONE), NO_PROJECT_KEY);
  assert.equal(projectKeyOf(CWD_A), projectKeyOf(CWD_A.toUpperCase()));
  assert.equal(projectKeyOf(CWD_A), projectKeyOf(CWD_A.split('\\').join('/') + '/'));
  assert.equal(projectKeyOf('C:\\'), 'c:');
  assert.equal(projectKeyOf('/'), '/');
  assert.equal(projectNameOf('/'), '/');
  assert.equal(sessionDisplayPath(CWD_A), '%TEMP%\\dsh-p0-test\\native-p04\\a\\same-name');
  assert.equal(sessionDisplayPath(CWD_NONE), NO_PROJECT_PATH);
  assert.equal(sessionDisplayPath('D:\\work\\repo'), 'D:\\work\\repo');
});

test('groups by cwd, orders sessions and projects by recency, puts no-project last', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 's-a-old', cwd: CWD_A, updatedAt: 100 }),
    summary({ sessionId: 's-b', cwd: CWD_B, updatedAt: 200 }),
    summary({ sessionId: 's-none', cwd: CWD_NONE, updatedAt: 400 }),
    summary({ sessionId: 's-a-new', cwd: CWD_A, updatedAt: 300 }),
  ];
  const view = buildSessionBrowser(sessions, '', 'all', [], []);
  assert.equal(view.total, 4);
  assert.equal(view.matched, 4);
  assert.equal(view.groupCount, 3);
  assert.deepEqual(view.groups.map((g) => g.key), [projectKeyOf(CWD_A), projectKeyOf(CWD_B), NO_PROJECT_KEY]);
  assert.deepEqual(view.groups[0].sessions.map((s) => s.sessionId), ['s-a-new', 's-a-old']);
  assert.equal(view.groups[0].matchedCount, 2);
  assert.equal(view.groups[0].updatedAt, 300);
  assert.equal(view.groups[2].isNoProject, true);
  assert.equal(view.groups[2].name, NO_PROJECT_NAME);
  assert.equal(view.groups[2].displayPath, NO_PROJECT_PATH);
  assert.equal(view.hasNoMatch, false);
  assert.equal(view.emptyAll, false);
  assert.equal(view.hasSearchOrFilter, false);
});

test('duplicate project names are flagged from all loaded sessions and keep distinct paths', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 'a1', cwd: CWD_A, updatedAt: 100 }),
    summary({ sessionId: 'a2', cwd: CWD_A, updatedAt: 150 }),
    summary({ sessionId: 'a3', cwd: CWD_A, updatedAt: 90 }),
    summary({ sessionId: 'b1', cwd: CWD_B, updatedAt: 200 }),
    summary({ sessionId: 'o1', cwd: CWD_OTHER, updatedAt: 300 }),
  ];
  const all = buildSessionBrowser(sessions, '', 'all', [], []);
  const byKey = new Map(all.groups.map((g) => [g.key, g]));
  assert.equal(byKey.get(projectKeyOf(CWD_A))!.duplicateName, true);
  assert.equal(byKey.get(projectKeyOf(CWD_B))!.duplicateName, true);
  assert.equal(byKey.get(projectKeyOf(CWD_OTHER))!.duplicateName, false);
  assert.notEqual(byKey.get(projectKeyOf(CWD_A))!.displayPath, byKey.get(projectKeyOf(CWD_B))!.displayPath);
  assert.match(byKey.get(projectKeyOf(CWD_A))!.displayPath, /\\a\\same-name$/);
  assert.match(byKey.get(projectKeyOf(CWD_B))!.displayPath, /\\b\\same-name$/);

  // A search that leaves only project B must not make it look unique.
  const onlyB = buildSessionBrowser(sessions, 'b1', 'all', [], []);
  assert.equal(onlyB.groups.length, 1);
  assert.equal(onlyB.groups[0].key, projectKeyOf(CWD_B));
  assert.equal(onlyB.groups[0].duplicateName, true);
});

test('a single project with several sessions is not a duplicate project name', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 'one-1', cwd: CWD_A, updatedAt: 100 }),
    summary({ sessionId: 'one-2', cwd: CWD_A, updatedAt: 200 }),
    summary({ sessionId: 'one-3', cwd: CWD_A, updatedAt: 300 }),
  ];
  const view = buildSessionBrowser(sessions, '', 'all', [], []);
  assert.equal(view.groups.length, 1);
  assert.equal(view.groups[0].matchedCount, 3);
  assert.equal(view.groups[0].duplicateName, false);
  // Two distinct cwds with the same basename are duplicates regardless of how
  // many sessions each project holds (3 in A, 1 in B).
  const both = buildSessionBrowser([
    ...sessions,
    summary({ sessionId: 'two-1', cwd: CWD_B, updatedAt: 50 }),
  ], '', 'all', [], []);
  assert.equal(both.groups.length, 2);
  assert.equal(both.groups.find((g) => g.key === projectKeyOf(CWD_A))!.duplicateName, true);
  assert.equal(both.groups.find((g) => g.key === projectKeyOf(CWD_B))!.duplicateName, true);
  // Sessions in one project must not make another unique project a duplicate.
  const mixed = buildSessionBrowser([
    summary({ sessionId: 'o-1', cwd: CWD_OTHER, updatedAt: 10 }),
    summary({ sessionId: 'o-2', cwd: CWD_OTHER, updatedAt: 20 }),
    summary({ sessionId: 'b-1', cwd: CWD_B, updatedAt: 30 }),
  ], '', 'all', [], []);
  assert.equal(mixed.groups.find((g) => g.key === projectKeyOf(CWD_OTHER))!.duplicateName, false);
  assert.equal(mixed.groups.find((g) => g.key === projectKeyOf(CWD_B))!.duplicateName, false);
});

test('local search matches title, full cwd, shortened path and session id (case-insensitive)', () => {
  const item = summary({
    sessionId: 'session-cd93f221-697e-4115-b83d-986506a8bf80',
    title: '对话阅读器就绪 P2-04C',
    cwd: CWD_A,
  });
  assert.equal(sessionMatchesQuery(item, ''), true);
  assert.equal(sessionMatchesQuery(item, 'p2-04c'), true);
  assert.equal(sessionMatchesQuery(item, 'p2-04c '.trim()), true);
  assert.equal(sessionMatchesQuery(item, 'native-p04\\A\\same-name'.toLowerCase()), true);
  assert.equal(sessionMatchesQuery(item, '%temp%\\dsh-p0-test'), true);
  assert.equal(sessionMatchesQuery(item, 'cd93f221'), true);
  assert.equal(sessionMatchesQuery(item, 'no-such-term'), false);
  assert.equal(normalizeSessionQuery('  P0-05 实时流  '), 'p0-05 实时流');
  assert.equal(sessionMatchesQuery(item, normalizeSessionQuery('   ')), true);
});

test('status filters running/blank/all and per-group counts', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 'run-1', cwd: CWD_A, running: true, updatedAt: 300 }),
    summary({ sessionId: 'blank-1', cwd: CWD_A, blank: true, updatedAt: 200 }),
    summary({ sessionId: 'idle-1', cwd: CWD_B, updatedAt: 100 }),
  ];
  const all = buildSessionBrowser(sessions, '', 'all', [], []);
  assert.equal(all.matched, 3);
  assert.equal(all.running, 1);
  assert.equal(all.blank, 1);
  assert.equal(all.groups[0].runningCount, 1);
  assert.equal(all.groups[0].blankCount, 1);

  const running = buildSessionBrowser(sessions, '', 'running', [], []);
  assert.equal(running.matched, 1);
  assert.equal(running.running, 1);
  assert.equal(running.blank, 0);
  assert.equal(running.groups.length, 1);
  assert.equal(running.groups[0].sessions[0].sessionId, 'run-1');
  assert.equal(running.groups[0].runningCount, 1);
  assert.equal(running.hasSearchOrFilter, true);

  const blank = buildSessionBrowser(sessions, '', 'blank', [], []);
  assert.equal(blank.matched, 1);
  assert.equal(blank.running, 0);
  assert.equal(blank.blank, 1);
  assert.equal(blank.groups[0].sessions[0].sessionId, 'blank-1');
  assert.equal(blank.groups[0].runningCount, 0);
  assert.equal(blank.groups[0].blankCount, 1);

  assert.equal(sessionMatchesStatus(sessions[0], SESSION_FILTER_RUNNING), true);
  assert.equal(sessionMatchesStatus(sessions[1], SESSION_FILTER_RUNNING), false);
  assert.equal(sessionMatchesStatus(sessions[1], SESSION_FILTER_BLANK), true);
  assert.equal(sessionMatchesStatus(sessions[2], SESSION_FILTER_ALL), true);
});

test('combined query + filter yields matched counts and no-match state without clearing input', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 'p05-a', title: 'P0-05 实时流会话', cwd: CWD_A, updatedAt: 200 }),
    summary({ sessionId: 'p05-b', title: 'P0-05 参考流会话', cwd: CWD_A, updatedAt: 100 }),
    summary({ sessionId: 'other', title: '线性一致性定义与示例', cwd: CWD_B, updatedAt: 300 }),
  ];
  const view = buildSessionBrowser(sessions, 'P0-05', 'all', [], []);
  assert.equal(view.matched, 2);
  assert.equal(view.total, 3);
  assert.equal(view.groupCount, 1);
  assert.equal(view.groups[0].key, projectKeyOf(CWD_A));
  assert.deepEqual(view.groups[0].sessions.map((s) => s.sessionId), ['p05-a', 'p05-b']);
  assert.equal(view.hasNoMatch, false);
  assert.equal(view.hasSearchOrFilter, true);

  const none = buildSessionBrowser(sessions, 'zzz-no-such', 'all', [], []);
  assert.equal(none.matched, 0);
  assert.equal(none.groups.length, 0);
  assert.equal(none.hasNoMatch, true);
  assert.equal(none.emptyAll, false);
  assert.equal(none.query, 'zzz-no-such');
  assert.equal(none.hasSearchOrFilter, true);

  const noneByFilter = buildSessionBrowser(sessions, '', 'running', [], []);
  assert.equal(noneByFilter.matched, 0);
  assert.equal(noneByFilter.hasNoMatch, true);
  assert.equal(noneByFilter.emptyAll, false);

  const empty = buildSessionBrowser([], '', 'all', [], []);
  assert.equal(empty.emptyAll, true);
  assert.equal(empty.hasNoMatch, false);
  assert.equal(empty.groups.length, 0);
  assert.equal(empty.matched, 0);
  const emptyQuery = buildSessionBrowser([], 'x', 'all', [], []);
  assert.equal(emptyQuery.emptyAll, true);
  assert.equal(emptyQuery.hasNoMatch, false);
});

test('collapse state hides nothing from counts and is an immutable local preference', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 'a1', cwd: CWD_A, updatedAt: 200 }),
    summary({ sessionId: 'b1', cwd: CWD_B, updatedAt: 100 }),
  ];
  const keyA = projectKeyOf(CWD_A);
  const collapsed = toggleKey([], keyA);
  assert.deepEqual(collapsed, [keyA]);
  const view = buildSessionBrowser(sessions, '', 'all', collapsed, []);
  assert.equal(view.matched, 2);
  assert.equal(view.groups.length, 2);
  assert.equal(view.groups.find((g) => g.key === keyA)!.collapsed, true);
  assert.equal(view.groups.find((g) => g.key === projectKeyOf(CWD_B))!.collapsed, false);
  assert.equal(view.groups.find((g) => g.key === keyA)!.matchedCount, 1);
  assert.deepEqual(toggleKey(collapsed, keyA), []);
  assert.deepEqual(collapsed, [keyA]);
  const unknown = buildSessionBrowser(sessions, '', 'all', ['missing-key'], []);
  assert.equal(unknown.groups.some((g) => g.collapsed), false);
  assert.equal(unknown.matched, 2);
});

test('local pin moves a project first without changing matches; toggle is immutable', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 'a1', cwd: CWD_A, updatedAt: 300 }),
    summary({ sessionId: 'b1', cwd: CWD_B, updatedAt: 100 }),
    summary({ sessionId: 'n1', cwd: CWD_NONE, updatedAt: 400 }),
  ];
  const keyB = projectKeyOf(CWD_B);
  const pinned = toggleKey([], keyB);
  assert.deepEqual(pinned, [keyB]);
  const view = buildSessionBrowser(sessions, '', 'all', [], pinned);
  assert.deepEqual(view.groups.map((g) => g.key), [keyB, projectKeyOf(CWD_A), NO_PROJECT_KEY]);
  assert.equal(view.groups[0].pinned, true);
  assert.equal(view.groups[1].pinned, false);
  assert.equal(view.matched, 3);
  // Pinning is applied after filtering, so an unmatched pinned project stays hidden.
  const filtered = buildSessionBrowser(sessions, 'a1', 'all', [], pinned);
  assert.deepEqual(filtered.groups.map((g) => g.key), [projectKeyOf(CWD_A)]);
  assert.equal(filtered.groups[0].pinned, false);
  assert.deepEqual(toggleKey(pinned, keyB), []);
});

test('stable project keys and deterministic inner order survive input reordering; inputs are not mutated', () => {
  const a1 = summary({ sessionId: 'a1', cwd: CWD_A, updatedAt: 100 });
  const a2 = summary({ sessionId: 'a2', cwd: CWD_A, updatedAt: 200 });
  const b1 = summary({ sessionId: 'b1', cwd: CWD_B, updatedAt: 50 });
  const original: SessionSummary[] = [a1, b1, a2];
  const snapshot = original.slice();
  const view = buildSessionBrowser(original, '', 'all', [], []);
  assert.deepEqual(original, snapshot);
  assert.equal(original[0], a1);
  assert.equal(original[2], a2);
  assert.equal(view.groups[0].key, projectKeyOf(CWD_A));
  assert.deepEqual(view.groups[0].sessions.map((s) => s.sessionId), ['a2', 'a1']);
  assert.equal(view.groups[0].sessions[0], a2);
  const reversed = buildSessionBrowser([a2, b1, a1], '', 'all', [], []);
  assert.deepEqual(reversed.groups.map((g) => g.key), view.groups.map((g) => g.key));
  assert.deepEqual(reversed.groups[0].sessions.map((s) => s.sessionId), ['a2', 'a1']);
  // Ties in updatedAt fall back to lexical sessionId so keys/order stay deterministic.
  const tie = buildSessionBrowser([
    summary({ sessionId: 'z', cwd: CWD_A, updatedAt: 7 }),
    summary({ sessionId: 'a', cwd: CWD_A, updatedAt: 7 }),
  ], '', 'all', [], []);
  assert.deepEqual(tie.groups[0].sessions.map((s) => s.sessionId), ['a', 'z']);
});

test('filters labels normalize unknown values to all and title fallback is explicit', () => {
  assert.equal(normalizeStatusFilter('running'), 'running');
  assert.equal(normalizeStatusFilter('blank'), 'blank');
  assert.equal(normalizeStatusFilter('pending'), 'all');
  assert.equal(normalizeStatusFilter(''), 'all');
  assert.equal(sessionStatusFilterLabel(SESSION_FILTER_ALL), '全部');
  assert.equal(sessionStatusFilterLabel(SESSION_FILTER_RUNNING), '运行中');
  assert.equal(sessionStatusFilterLabel(SESSION_FILTER_BLANK), '空对话');
  assert.equal(sessionTitleOf(summary({ sessionId: 'x', title: '标题' })), '标题');
  assert.equal(sessionTitleOf(summary({ sessionId: 'x', title: '', blank: true })), '新会话');
  assert.equal(sessionTitleOf(summary({ sessionId: 'x', title: '', blank: false })), '（无标题）');
});

test('local search can find rows by their rendered fallback title labels', () => {
  const blank = summary({ sessionId: 'blank-1', title: '', blank: true, cwd: CWD_A });
  const untitled = summary({ sessionId: 'untitled-1', title: '', blank: false, cwd: CWD_B });
  const titled = summary({ sessionId: 'titled-1', title: '新会话设计讨论', blank: false, cwd: CWD_OTHER });
  assert.equal(sessionMatchesQuery(blank, '新会话'), true);
  assert.equal(sessionMatchesQuery(untitled, '新会话'), false);
  assert.equal(sessionMatchesQuery(titled, '新会话'), true);
  assert.equal(sessionMatchesQuery(untitled, '（无标题）'), true);
  assert.equal(sessionMatchesQuery(blank, '（无标题）'), false);
  assert.equal(sessionMatchesQuery(titled, '（无标题）'), false);
  const view = buildSessionBrowser([blank, untitled, titled], '新会话', 'all', [], []);
  assert.equal(view.matched, 2);
  assert.deepEqual(view.groups.flatMap((g) => g.sessions.map((s) => s.sessionId)).sort(), ['blank-1', 'titled-1']);
  const untitledView = buildSessionBrowser([blank, untitled, titled], '无标题', 'all', [], []);
  assert.equal(untitledView.matched, 1);
  assert.equal(untitledView.groups[0].sessions[0].sessionId, 'untitled-1');
});

test('all untitled/empty-cwd sessions share one no-project group and remain filterable', () => {
  const sessions: SessionSummary[] = [
    summary({ sessionId: 'n1', cwd: '', blank: true, updatedAt: 10 }),
    summary({ sessionId: 'n2', cwd: '', title: '无目录历史', updatedAt: 20 }),
    summary({ sessionId: 'a1', cwd: CWD_A, updatedAt: 30 }),
  ];
  const view = buildSessionBrowser(sessions, '', 'all', [], []);
  assert.equal(view.groupCount, 2);
  const noProject = view.groups[view.groups.length - 1];
  assert.equal(noProject.key, NO_PROJECT_KEY);
  assert.equal(noProject.isNoProject, true);
  assert.equal(noProject.name, NO_PROJECT_NAME);
  assert.equal(noProject.matchedCount, 2);
  assert.equal(noProject.blankCount, 1);
  assert.deepEqual(noProject.sessions.map((s) => s.sessionId), ['n2', 'n1']);
  const blankOnly = buildSessionBrowser(sessions, '', 'blank', [], []);
  assert.equal(blankOnly.matched, 1);
  assert.equal(blankOnly.groups.length, 1);
  assert.equal(blankOnly.groups[0].key, NO_PROJECT_KEY);
  assert.equal(blankOnly.groups[0].sessions[0].sessionId, 'n1');
});
