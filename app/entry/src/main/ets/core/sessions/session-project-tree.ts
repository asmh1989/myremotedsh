/**
 * P1-03c: pure helpers for the official workspace project tree.
 *
 * Projects come from the real `workspace/follow` baseline/increments
 * (`items[].title/path/sessionIds`, `pinnedSessionIds`). A project's session
 * rows use its `sessionIds` order (authoritative membership), with pinned
 * sessions first in Host pin order; sessions that belong to no project are
 * listed in one "未分组会话" group by recency, also pin-first.
 *
 * This is a READ-ONLY grouping over an already-loaded `session/list` snapshot:
 * no RPC, transport, persistence or credentials live here. Search/filter are
 * local; the page falls back to cwd grouping when workspace/follow is not
 * ready. Project expand/pin remain local preferences (not Host writes).
 */
import type { SessionSummary } from '../protocol/session';
import type { WorkspaceProjectSummary } from './session-archive';
import type {
  SessionBrowserGroup,
  SessionBrowserView,
  SessionStatusFilter,
} from './session-browser.ts';
import {
  normalizeSessionQuery,
  normalizeStatusFilter,
  projectNameOf,
  sessionDisplayPath,
  sessionMatchesQuery,
  sessionMatchesStatus,
} from './session-browser.ts';

export const HOST_PROJECT_KEY_PREFIX: string = 'ws:';
export const HOST_UNGROUPED_KEY: string = '__host_ungrouped__';
export const HOST_UNGROUPED_NAME: string = '未分组会话';
export const HOST_UNGROUPED_PATH: string = '未加入任何 Host 项目 · 按最近更新';
export const HOST_PROJECT_NAME_FALLBACK: string = '未命名项目';

export function officialProjectKey(workspaceId: string): string {
  return HOST_PROJECT_KEY_PREFIX + workspaceId;
}

export function isHostProjectGroupKey(key: string): boolean {
  return key.startsWith(HOST_PROJECT_KEY_PREFIX);
}

function containsKey(keys: readonly string[], key: string): boolean {
  for (let index = 0; index < keys.length; index++) {
    if (keys[index] === key) {
      return true;
    }
  }
  return false;
}

function sortByUpdatedDesc(items: SessionSummary[]): SessionSummary[] {
  const copy: SessionSummary[] = items.slice();
  copy.sort((left: SessionSummary, right: SessionSummary) => {
    if (right.updatedAt !== left.updatedAt) {
      return right.updatedAt - left.updatedAt;
    }
    if (left.sessionId < right.sessionId) {
      return -1;
    }
    if (left.sessionId > right.sessionId) {
      return 1;
    }
    return 0;
  });
  return copy;
}

/** Pinned rows first (Host order, most recently pinned first), then the rest. */
function orderPinnedFirst(
  members: SessionSummary[],
  memberIds: readonly string[],
  pinnedSessionIds: readonly string[],
): SessionSummary[] {
  const byId: Map<string, SessionSummary> = new Map();
  for (let index = 0; index < members.length; index++) {
    byId.set(members[index].sessionId, members[index]);
  }
  const included: Set<string> = new Set();
  const ordered: SessionSummary[] = [];
  for (let index = 0; index < pinnedSessionIds.length; index++) {
    const id: string = pinnedSessionIds[index];
    const row: SessionSummary | undefined = byId.get(id);
    if (row !== undefined && !included.has(id)) {
      ordered.push(row);
      included.add(id);
    }
  }
  for (let index = 0; index < memberIds.length; index++) {
    const id: string = memberIds[index];
    if (included.has(id)) {
      continue;
    }
    const row: SessionSummary | undefined = byId.get(id);
    if (row !== undefined) {
      ordered.push(row);
      included.add(id);
    }
  }
  return ordered;
}

function orderUngroupedPinnedFirst(
  members: SessionSummary[],
  pinnedSessionIds: readonly string[],
): SessionSummary[] {
  const byId: Map<string, SessionSummary> = new Map();
  for (let index = 0; index < members.length; index++) {
    byId.set(members[index].sessionId, members[index]);
  }
  const included: Set<string> = new Set();
  const ordered: SessionSummary[] = [];
  for (let index = 0; index < pinnedSessionIds.length; index++) {
    const id: string = pinnedSessionIds[index];
    const row: SessionSummary | undefined = byId.get(id);
    if (row !== undefined && !included.has(id)) {
      ordered.push(row);
      included.add(id);
    }
  }
  const rest: SessionSummary[] = sortByUpdatedDesc(members);
  for (let index = 0; index < rest.length; index++) {
    const row: SessionSummary = rest[index];
    if (!included.has(row.sessionId)) {
      ordered.push(row);
      included.add(row.sessionId);
    }
  }
  return ordered;
}

function countMatches(rows: SessionSummary[]): number[] {
  // [running, blank, latestUpdatedAt]
  let running: number = 0;
  let blank: number = 0;
  let latest: number = 0;
  for (let index = 0; index < rows.length; index++) {
    const row: SessionSummary = rows[index];
    if (row.running) {
      running += 1;
    }
    if (row.blank) {
      blank += 1;
    }
    if (row.updatedAt > latest) {
      latest = row.updatedAt;
    }
  }
  return [running, blank, latest];
}

function makeGroup(
  key: string,
  name: string,
  cwd: string,
  displayPath: string,
  workspaceId: string,
  duplicateName: boolean,
  isNoProject: boolean,
  rows: SessionSummary[],
  collapsedKeys: readonly string[],
  pinnedKeys: readonly string[],
): SessionBrowserGroup {
  const counts: number[] = countMatches(rows);
  return {
    key: key,
    name: name,
    cwd: cwd,
    displayPath: displayPath,
    duplicateName: duplicateName,
    isNoProject: isNoProject,
    workspaceId: workspaceId,
    sessions: rows,
    matchedCount: rows.length,
    runningCount: counts[0],
    blankCount: counts[1],
    updatedAt: counts[2],
    collapsed: containsKey(collapsedKeys, key),
    pinned: containsKey(pinnedKeys, key),
  };
}

/**
 * Derive official Host project groups + one ungrouped group from the loaded
 * session rows and `workspace/follow` state. `sessions` is already the pool
 * for the current view (active or archived); archived filtering is upstream.
 */
export function buildOfficialProjectBrowser(
  sessions: readonly SessionSummary[],
  rawQuery: string,
  rawFilter: string,
  collapsedKeys: readonly string[],
  pinnedKeys: readonly string[],
  items: readonly WorkspaceProjectSummary[],
  pinnedSessionIds: readonly string[],
  includeEmptyProjects: boolean = false,
): SessionBrowserView {
  const query: string = normalizeSessionQuery(rawQuery);
  const filter: SessionStatusFilter = normalizeStatusFilter(rawFilter);

  const byId: Map<string, SessionSummary> = new Map();
  for (let index = 0; index < sessions.length; index++) {
    byId.set(sessions[index].sessionId, sessions[index]);
  }

  // Registry-global project name counts (duplicate project names are flagged
  // across ALL Host projects, not only currently matched rows).
  const nameCounts: Map<string, number> = new Map();
  for (let index = 0; index < items.length; index++) {
    const rawName: string = items[index].title.length > 0 ? items[index].title : projectNameOf(items[index].path);
    const name: string = rawName.length > 0 ? rawName : HOST_PROJECT_NAME_FALLBACK;
    nameCounts.set(name.toLowerCase(), (nameCounts.get(name.toLowerCase()) ?? 0) + 1);
  }

  const allMemberIds: Set<string> = new Set();
  const assigned: Set<string> = new Set();
  const groups: SessionBrowserGroup[] = [];
  const itemOrder: Map<string, number> = new Map();
  for (let index = 0; index < items.length; index++) {
    const item: WorkspaceProjectSummary = items[index];
    for (let memberIndex = 0; memberIndex < item.sessionIds.length; memberIndex++) {
      allMemberIds.add(item.sessionIds[memberIndex]);
    }
    const key: string = officialProjectKey(item.workspaceId);
    if (itemOrder.has(key)) {
      continue;
    }
    itemOrder.set(key, index);

    const matched: SessionSummary[] = [];
    for (let memberIndex = 0; memberIndex < item.sessionIds.length; memberIndex++) {
      const row: SessionSummary | undefined = byId.get(item.sessionIds[memberIndex]);
      if (row === undefined) {
        continue;
      }
      if (!sessionMatchesStatus(row, filter) || !sessionMatchesQuery(row, query)) {
        continue;
      }
      if (assigned.has(row.sessionId)) {
        continue;
      }
      matched.push(row);
    }
    // P1-03d: the default unfiltered Host tree mirrors Web's deriveGroups by
    // keeping empty Workspace groups visible (so a newly registered empty
    // project can be managed). Search/filter/archived views pass false and
    // continue to hide groups without matched rows.
    if (matched.length === 0 && !includeEmptyProjects) {
      continue;
    }
    const ordered: SessionSummary[] = orderPinnedFirst(matched, item.sessionIds, pinnedSessionIds);
    for (let orderedIndex = 0; orderedIndex < ordered.length; orderedIndex++) {
      assigned.add(ordered[orderedIndex].sessionId);
    }
    const rawName: string = item.title.length > 0 ? item.title : projectNameOf(item.path);
    const name: string = rawName.length > 0 ? rawName : HOST_PROJECT_NAME_FALLBACK;
    groups.push(makeGroup(
      key,
      name,
      item.path,
      sessionDisplayPath(item.path),
      item.workspaceId,
      (nameCounts.get(name.toLowerCase()) ?? 0) > 1,
      false,
      ordered,
      collapsedKeys,
      pinnedKeys,
    ));
  }

  // Sessions not listed in ANY project's sessionIds are ungrouped ("最近" by
  // recency, pin-first). A session id in several projects is kept in the first
  // project only (its second occurrence is skipped by orderPinnedFirst).
  const ungrouped: SessionSummary[] = [];
  for (let index = 0; index < sessions.length; index++) {
    const row: SessionSummary = sessions[index];
    if (allMemberIds.has(row.sessionId)) {
      continue;
    }
    if (!sessionMatchesStatus(row, filter) || !sessionMatchesQuery(row, query)) {
      continue;
    }
    ungrouped.push(row);
  }
  if (ungrouped.length > 0) {
    const orderedUngrouped: SessionSummary[] = orderUngroupedPinnedFirst(ungrouped, pinnedSessionIds);
    groups.push(makeGroup(
      HOST_UNGROUPED_KEY,
      HOST_UNGROUPED_NAME,
      '',
      HOST_UNGROUPED_PATH,
      '',
      false,
      true,
      orderedUngrouped,
      collapsedKeys,
      pinnedKeys,
    ));
  }

  groups.sort((left: SessionBrowserGroup, right: SessionBrowserGroup) => {
    if (left.pinned !== right.pinned) {
      return left.pinned ? -1 : 1;
    }
    const leftOrder: number = left.isNoProject ? items.length : (itemOrder.get(left.key) ?? items.length);
    const rightOrder: number = right.isNoProject ? items.length : (itemOrder.get(right.key) ?? items.length);
    if (leftOrder !== rightOrder) {
      return leftOrder - rightOrder;
    }
    return left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
  });

  let matchedCount: number = 0;
  let running: number = 0;
  let blank: number = 0;
  for (let index = 0; index < groups.length; index++) {
    matchedCount += groups[index].matchedCount;
    running += groups[index].runningCount;
    blank += groups[index].blankCount;
  }
  const total: number = sessions.length;
  const hasSearchOrFilter: boolean = query.length > 0 || filter !== 'all';
  return {
    query: query,
    filter: filter,
    total: total,
    matched: matchedCount,
    running: running,
    blank: blank,
    groupCount: groups.length,
    groups: groups,
    hasSearchOrFilter: hasSearchOrFilter,
    hasNoMatch: matchedCount === 0 && total > 0,
    emptyAll: total === 0,
  };
}
