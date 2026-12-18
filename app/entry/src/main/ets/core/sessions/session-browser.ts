/**
 * P1-03a/04a/05a: pure helpers for the native session-list workbench slice.
 *
 * This slice intentionally works on the already-loaded `session/list` rows.
 * It groups sessions by their recorded cwd (a LOCAL fallback; it does not open
 * `workspace/follow`), searches titles / directories / session ids locally,
 * filters by `running` / `blank`, and keeps expand + pin as in-memory local
 * preferences. No RPC, transport, timers, persistence or credentials live here.
 */
import type { SessionSummary } from '../protocol/session';

export type SessionStatusFilter = 'all' | 'running' | 'blank';

export const SESSION_FILTER_ALL: SessionStatusFilter = 'all';
export const SESSION_FILTER_RUNNING: SessionStatusFilter = 'running';
export const SESSION_FILTER_BLANK: SessionStatusFilter = 'blank';

export const NO_PROJECT_KEY: string = '__no_project__';
export const NO_PROJECT_NAME: string = '未记录目录';
export const NO_PROJECT_PATH: string = '（无项目目录）';
export const NO_TITLE_FALLBACK: string = '（无标题）';
export const NEW_SESSION_TITLE: string = '新会话';

/** One project group rendered by the session list. */
export interface SessionBrowserGroup {
  readonly key: string;
  readonly name: string;
  readonly cwd: string;
  /** Official Host workspace id for P1-03c groups; '' for cwd fallback/un-grouped. */
  readonly workspaceId: string;
  readonly displayPath: string;
  readonly duplicateName: boolean;
  readonly isNoProject: boolean;
  readonly sessions: SessionSummary[];
  readonly matchedCount: number;
  readonly runningCount: number;
  readonly blankCount: number;
  readonly updatedAt: number;
  readonly collapsed: boolean;
  readonly pinned: boolean;
}

/** Complete derived view for one search/filter/preference snapshot. */
export interface SessionBrowserView {
  readonly query: string;
  readonly filter: SessionStatusFilter;
  readonly total: number;
  readonly matched: number;
  readonly running: number;
  readonly blank: number;
  readonly groupCount: number;
  readonly groups: SessionBrowserGroup[];
  readonly hasSearchOrFilter: boolean;
  readonly hasNoMatch: boolean;
  readonly emptyAll: boolean;
}

/** Case-insensitive, trimmed local search query. */
export function normalizeSessionQuery(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Display a cwd without exposing the local Windows user-profile path. The
 * Host's recorded cwd is still searched in full locally; only the rendered
 * label is shortened. Empty cwd gets the no-project label.
 */
export function sessionDisplayPath(cwd: string): string {
  if (cwd.length === 0) {
    return NO_PROJECT_PATH;
  }
  const normalized: string = cwd.split('/').join('\\');
  const marker: string = '\\AppData\\Local\\Temp\\';
  const at: number = normalized.toLowerCase().indexOf(marker.toLowerCase());
  if (at >= 0) {
    return '%TEMP%\\' + normalized.substring(at + marker.length);
  }
  return cwd;
}

/** Stable, case-normalized key for grouping a cwd (empty -> no-project). */
export function projectKeyOf(cwd: string): string {
  const trimmed: string = cwd.trim();
  if (trimmed.length === 0) {
    return NO_PROJECT_KEY;
  }
  let normalized: string = trimmed.split('\\').join('/');
  while (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.substring(0, normalized.length - 1);
  }
  return normalized.toLowerCase();
}

/** Human project label: the last path segment (duplicate names are flagged by the view). */
export function projectNameOf(cwd: string): string {
  const trimmed: string = cwd.trim();
  if (trimmed.length === 0) {
    return NO_PROJECT_NAME;
  }
  const normalized: string = trimmed.split('\\').join('/');
  const parts: string[] = normalized.split('/');
  for (let index = parts.length - 1; index >= 0; index--) {
    if (parts[index].length > 0) {
      return parts[index];
    }
  }
  return trimmed;
}

export function sessionTitleOf(item: SessionSummary): string {
  if (item.title.length > 0) {
    return item.title;
  }
  if (item.blank) {
    return NEW_SESSION_TITLE;
  }
  return NO_TITLE_FALLBACK;
}

export function normalizeStatusFilter(value: string): SessionStatusFilter {
  if (value === SESSION_FILTER_RUNNING) {
    return SESSION_FILTER_RUNNING;
  }
  if (value === SESSION_FILTER_BLANK) {
    return SESSION_FILTER_BLANK;
  }
  return SESSION_FILTER_ALL;
}

export function sessionStatusFilterLabel(value: SessionStatusFilter): string {
  if (value === SESSION_FILTER_RUNNING) {
    return '运行中';
  }
  if (value === SESSION_FILTER_BLANK) {
    return '空对话';
  }
  return '全部';
}

/** Local text search over title, recorded cwd, shortened path and stable session id. */
export function sessionMatchesQuery(item: SessionSummary, normalizedQuery: string): boolean {
  if (normalizedQuery.length === 0) {
    return true;
  }
  const needle: string = normalizedQuery.trim().toLowerCase();
  if (needle.length === 0) {
    return true;
  }
  // Search the rendered title too: blank/untitled rows show the explicit
  // fallback labels "新会话" / "（无标题）", so those labels must be findable.
  if (sessionTitleOf(item).toLowerCase().indexOf(needle) >= 0) {
    return true;
  }
  if (item.cwd.toLowerCase().indexOf(needle) >= 0) {
    return true;
  }
  if (sessionDisplayPath(item.cwd).toLowerCase().indexOf(needle) >= 0) {
    return true;
  }
  return item.sessionId.toLowerCase().indexOf(needle) >= 0;
}

export function sessionMatchesStatus(item: SessionSummary, filter: SessionStatusFilter): boolean {
  if (filter === SESSION_FILTER_RUNNING) {
    return item.running;
  }
  if (filter === SESSION_FILTER_BLANK) {
    return item.blank;
  }
  return true;
}

/** Immutable add/remove toggle used for local collapse and pin arrays. */
export function toggleKey(keys: readonly string[], key: string): string[] {
  const out: string[] = [];
  let found: boolean = false;
  for (let index = 0; index < keys.length; index++) {
    if (keys[index] === key) {
      found = true;
    } else {
      out.push(keys[index]);
    }
  }
  if (!found) {
    out.push(key);
  }
  return out;
}

function containsKey(keys: readonly string[], key: string): boolean {
  for (let index = 0; index < keys.length; index++) {
    if (keys[index] === key) {
      return true;
    }
  }
  return false;
}

interface MutableGroup {
  key: string;
  cwd: string;
  sessions: SessionSummary[];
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

/**
 * Derive project groups + visible rows from a session/list snapshot. All
 * inputs are read-only; arrays returned are fresh copies.
 */
export function buildSessionBrowser(
  sessions: readonly SessionSummary[],
  rawQuery: string,
  rawFilter: string,
  collapsedKeys: readonly string[],
  pinnedKeys: readonly string[],
): SessionBrowserView {
  const query: string = normalizeSessionQuery(rawQuery);
  const filter: SessionStatusFilter = normalizeStatusFilter(rawFilter);

  // Duplicate names are determined from ALL loaded sessions, not only matches,
  // so applying a search/filter does not change how a project is identified.
  const nameCounts: Map<string, number> = new Map();
  const groupIndex: Map<string, number> = new Map();
  const rawGroups: MutableGroup[] = [];
  for (let index = 0; index < sessions.length; index++) {
    const item: SessionSummary = sessions[index];
    const key: string = projectKeyOf(item.cwd);
    const at: number | undefined = groupIndex.get(key);
    if (at === undefined) {
      groupIndex.set(key, rawGroups.length);
      rawGroups.push({ key: key, cwd: item.cwd, sessions: [item] });
    } else {
      rawGroups[at].sessions.push(item);
    }
  }
  // Count DISTINCT cwd groups per project name, never sessions: a single
  // project that happens to hold several sessions is not a duplicate name.
  for (let index = 0; index < rawGroups.length; index++) {
    const nameKey: string = projectNameOf(rawGroups[index].cwd).toLowerCase();
    nameCounts.set(nameKey, (nameCounts.get(nameKey) ?? 0) + 1);
  }

  const groups: SessionBrowserGroup[] = [];
  let matched: number = 0;
  let running: number = 0;
  let blank: number = 0;
  for (let index = 0; index < rawGroups.length; index++) {
    const raw: MutableGroup = rawGroups[index];
    const matchedSessions: SessionSummary[] = [];
    let groupRunning: number = 0;
    let groupBlank: number = 0;
    let latest: number = 0;
    for (let rowIndex = 0; rowIndex < raw.sessions.length; rowIndex++) {
      const item: SessionSummary = raw.sessions[rowIndex];
      if (!sessionMatchesStatus(item, filter) || !sessionMatchesQuery(item, query)) {
        continue;
      }
      matchedSessions.push(item);
      if (item.running) {
        groupRunning += 1;
      }
      if (item.blank) {
        groupBlank += 1;
      }
      if (item.updatedAt > latest) {
        latest = item.updatedAt;
      }
    }
    if (matchedSessions.length === 0) {
      continue;
    }
    const sorted: SessionSummary[] = sortByUpdatedDesc(matchedSessions);
    const name: string = projectNameOf(raw.cwd);
    const duplicate: boolean = (nameCounts.get(name.toLowerCase()) ?? 0) > 1;
    const key: string = raw.key;
    const isNoProject: boolean = key === NO_PROJECT_KEY;
    const pinned: boolean = containsKey(pinnedKeys, key);
    groups.push({
      key: key,
      name: name,
      cwd: raw.cwd,
      workspaceId: '',
      displayPath: sessionDisplayPath(raw.cwd),
      duplicateName: duplicate,
      isNoProject: isNoProject,
      sessions: sorted,
      matchedCount: sorted.length,
      runningCount: groupRunning,
      blankCount: groupBlank,
      updatedAt: latest,
      collapsed: containsKey(collapsedKeys, key),
      pinned: pinned,
    });
    matched += sorted.length;
    running += groupRunning;
    blank += groupBlank;
  }

  groups.sort((left: SessionBrowserGroup, right: SessionBrowserGroup) => {
    if (left.pinned !== right.pinned) {
      return left.pinned ? -1 : 1;
    }
    if (left.isNoProject !== right.isNoProject) {
      return left.isNoProject ? 1 : -1;
    }
    if (right.updatedAt !== left.updatedAt) {
      return right.updatedAt - left.updatedAt;
    }
    if (left.key < right.key) {
      return -1;
    }
    if (left.key > right.key) {
      return 1;
    }
    return 0;
  });

  const total: number = sessions.length;
  const hasSearchOrFilter: boolean = query.length > 0 || filter !== SESSION_FILTER_ALL;
  return {
    query: query,
    filter: filter,
    total: total,
    matched: matched,
    running: running,
    blank: blank,
    groupCount: groups.length,
    groups: groups,
    hasSearchOrFilter: hasSearchOrFilter,
    hasNoMatch: matched === 0 && total > 0,
    emptyAll: total === 0,
  };
}
