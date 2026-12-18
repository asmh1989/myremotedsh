/**
 * P1-03e/04e: pure helpers for the local "最近" (recent) session view.
 *
 * The recent view is a flat, browser-local view over the already-loaded
 * `session/list` snapshot: ordinary sessions only (Web hides `subagent` and
 * `side` rows from the sidebar), newest `updatedAt` first with a deterministic
 * sessionId tie-break, and Host-pinned sessions fronted in Host pin order.
 * Search, status filter and paging are local; no RPC, transport, persistence or
 * credentials live here. There is no server-side pagination or `session/search`
 * call. Blank rows stay visible exactly like the existing project tree (the
 * list does not know which blank row is the current conversation).
 */
import type { SessionSummary } from '../protocol/session';
import type { SessionStatusFilter } from './session-browser.ts';
import {
  SESSION_FILTER_ALL,
  normalizeSessionQuery,
  normalizeStatusFilter,
  sessionMatchesQuery,
  sessionMatchesStatus,
} from './session-browser.ts';

/** Number of recent rows revealed per local page. */
export const RECENT_PAGE_SIZE: number = 10;

/**
 * Origin values Web's sidebar `sessionVisible` hides: subagent children live
 * under their parent session and side conversations live in the right sidebar.
 */
export function isSidebarHiddenOrigin(origin: string): boolean {
  const normalized: string = origin.trim().toLowerCase();
  return normalized === 'subagent' || normalized === 'side';
}

/** Drop rows Web keeps out of the sidebar; returns a fresh array. */
export function filterSidebarSessions(sessions: readonly SessionSummary[]): SessionSummary[] {
  const visible: SessionSummary[] = [];
  for (let index = 0; index < sessions.length; index++) {
    const item: SessionSummary = sessions[index];
    if (!isSidebarHiddenOrigin(item.origin)) {
      visible.push(item);
    }
  }
  return visible;
}

export interface RecentBrowserView {
  readonly query: string;
  readonly filter: SessionStatusFilter;
  readonly pageSize: number;
  readonly visibleLimit: number;
  readonly total: number;
  readonly matched: number;
  readonly running: number;
  readonly blank: number;
  readonly pinnedCount: number;
  readonly excludedOriginCount: number;
  readonly hasSearchOrFilter: boolean;
  /** Every matched row in final recent order (stable, deterministic). */
  readonly rows: SessionSummary[];
  /** Local page slice: rows[0..effectiveLimit). */
  readonly visibleRows: SessionSummary[];
  readonly hasMore: boolean;
  readonly remaining: number;
  readonly hasNoMatch: boolean;
  readonly emptyAll: boolean;
}

/** Coerce a page size to a positive integer; bad input falls back to 10. */
export function normalizeRecentPageSize(raw: number): number {
  if (!Number.isFinite(raw)) {
    return RECENT_PAGE_SIZE;
  }
  const value: number = Math.floor(raw);
  return value >= 1 ? value : RECENT_PAGE_SIZE;
}

/**
 * Normalize the local reveal limit: never below one page, never above the
 * matched count once at least one page is available. A page-sized minimum is
 * kept even when fewer than a page matched so the label stays predictable.
 */
export function clampRecentVisibleLimit(limit: number, matched: number, pageSize: number): number {
  const page: number = normalizeRecentPageSize(pageSize);
  const safeMatched: number = matched > 0 ? Math.floor(matched) : 0;
  const requested: number = Number.isFinite(limit) ? Math.floor(limit) : page;
  const atLeastPage: number = requested < page ? page : requested;
  const ceiling: number = safeMatched > page ? safeMatched : page;
  return atLeastPage > ceiling ? ceiling : atLeastPage;
}

function sortRecentRest(rows: SessionSummary[]): SessionSummary[] {
  const copy: SessionSummary[] = rows.slice();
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
 * Build the local recent view for one loaded snapshot/search/filter/page state.
 * All inputs are read-only; returned arrays are fresh copies.
 */
export function buildRecentBrowser(
  sessions: readonly SessionSummary[],
  rawQuery: string,
  rawFilter: string,
  pinnedSessionIds: readonly string[],
  rawPageSize: number,
  rawVisibleLimit: number,
): RecentBrowserView {
  const query: string = normalizeSessionQuery(rawQuery);
  const filter: SessionStatusFilter = normalizeStatusFilter(rawFilter);
  const pageSize: number = normalizeRecentPageSize(rawPageSize);

  const eligible: SessionSummary[] = [];
  let excludedOriginCount: number = 0;
  for (let index = 0; index < sessions.length; index++) {
    const item: SessionSummary = sessions[index];
    if (isSidebarHiddenOrigin(item.origin)) {
      excludedOriginCount += 1;
    } else {
      eligible.push(item);
    }
  }

  const matchedRows: SessionSummary[] = [];
  for (let index = 0; index < eligible.length; index++) {
    const item: SessionSummary = eligible[index];
    if (sessionMatchesStatus(item, filter) && sessionMatchesQuery(item, query)) {
      matchedRows.push(item);
    }
  }

  const byId: Map<string, SessionSummary> = new Map();
  for (let index = 0; index < matchedRows.length; index++) {
    byId.set(matchedRows[index].sessionId, matchedRows[index]);
  }
  const included: Set<string> = new Set();
  const pinnedRows: SessionSummary[] = [];
  for (let index = 0; index < pinnedSessionIds.length; index++) {
    const id: string = pinnedSessionIds[index];
    const row: SessionSummary | undefined = byId.get(id);
    if (row !== undefined && !included.has(id)) {
      pinnedRows.push(row);
      included.add(id);
    }
  }
  const rest: SessionSummary[] = [];
  for (let index = 0; index < matchedRows.length; index++) {
    const row: SessionSummary = matchedRows[index];
    if (!included.has(row.sessionId)) {
      rest.push(row);
    }
  }
  const rows: SessionSummary[] = pinnedRows.concat(sortRecentRest(rest));
  const visibleLimit: number = clampRecentVisibleLimit(rawVisibleLimit, rows.length, pageSize);
  const visibleRows: SessionSummary[] = rows.slice(0, visibleLimit);
  let running: number = 0;
  let blank: number = 0;
  for (let index = 0; index < rows.length; index++) {
    if (rows[index].running) {
      running += 1;
    }
    if (rows[index].blank) {
      blank += 1;
    }
  }
  const remaining: number = rows.length - visibleRows.length;
  const hasSearchOrFilter: boolean = query.length > 0 || filter !== SESSION_FILTER_ALL;
  return {
    query: query,
    filter: filter,
    pageSize: pageSize,
    visibleLimit: visibleLimit,
    total: eligible.length,
    matched: rows.length,
    running: running,
    blank: blank,
    pinnedCount: pinnedRows.length,
    excludedOriginCount: excludedOriginCount,
    hasSearchOrFilter: hasSearchOrFilter,
    rows: rows,
    visibleRows: visibleRows,
    hasMore: remaining > 0,
    remaining: remaining,
    hasNoMatch: rows.length === 0 && eligible.length > 0,
    emptyAll: eligible.length === 0,
  };
}

/**
 * P1-03f (R-L1): ArkUI ForEach diffs only by key. The recent list is flat and
 * previously keyed by sessionId alone, so a same-id content change (rename
 * from a recent row, a refresh changing title/updatedAt/blank/running, or a
 * project rename changing the owner label) could keep stale row children.
 * Include both view revisions and every rendered row input in the key. Pure
 * and deterministic; no RPC, Host write or persistence happens here.
 */
export function recentRowRenderKey(
  item: SessionSummary,
  listVersion: number,
  wsTreeRev: number,
  ownerLabel: string,
  archived: boolean,
  pinned: boolean,
): string {
  const fields: string[] = [
    item.sessionId,
    String(listVersion),
    String(wsTreeRev),
    item.title,
    item.cwd,
    String(item.updatedAt),
    item.lastPromptAt === null ? '' : String(item.lastPromptAt),
    item.origin,
    item.parentSessionId,
    item.running ? 'running' : 'idle',
    item.blank ? 'blank' : 'content',
    item.agentAvailable ? 'agent' : 'cold',
    archived ? 'archived' : 'active',
    pinned ? 'pinned' : 'unpinned',
    ownerLabel,
  ];
  return 'recent-row:' + fields.join('\u001f');
}
