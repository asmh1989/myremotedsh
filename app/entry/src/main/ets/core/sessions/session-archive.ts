/**
 * P1-04d: pure helpers for session archive / restore.
 *
 * Archive state is NOT part of `session/list`. It comes from the Host's
 * `workspace/follow` stream (`archivedSessionIds` / `pinnedSessionIds`) and is
 * written by `workspace/archiveSession` / `workspace/unarchiveSession`.
 *
 * This slice only uses the archived-id set (still a cwd-fallback list; official
 * workspace membership / project tree remains P1-03). One explicit action sends
 * exactly one write RPC; success requires a fresh `workspace/follow` baseline to
 * show the expected archived membership. No auto retry and no optimistic hide.
 */
import type { SessionSummary } from '../protocol/session';

export interface ArchiveSessionArgs {
  readonly request: {
    readonly sessionId: string;
  };
}

export interface WorkspaceProjectSummary {
  readonly workspaceId: string;
  readonly path: string;
  readonly title: string;
  readonly sessionIds: string[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Only the archived/pinned sets are consumed by this slice; items are validated. */
export interface WorkspaceFollowState {
  readonly items: WorkspaceProjectSummary[];
  readonly archivedSessionIds: string[];
  readonly pinnedSessionIds: string[];
}

export type WorkspaceFollowKind = 'baseline' | 'replace' | 'upsert' | 'remove' | 'order' | 'archived' | 'pinned' | 'ignored' | 'invalid';

export interface WorkspaceFollowApply {
  readonly ok: boolean;
  readonly kind: WorkspaceFollowKind;
  readonly state: WorkspaceFollowState;
  readonly error: string;
}

export type ArchiveReadbackKind = 'verified' | 'still-archived' | 'not-archived' | 'missing';

export interface ArchiveReadback {
  readonly kind: ArchiveReadbackKind;
  readonly actualArchived: boolean;
  readonly archivedCount: number;
}

export interface ArchivedPartition {
  readonly active: SessionSummary[];
  readonly archived: SessionSummary[];
  readonly archivedCount: number;
}

interface WorkspaceItemDto {
  workspaceId?: string;
  path?: string;
  title?: string;
  sessionIds?: Object[];
  createdAt?: string;
  updatedAt?: string;
}

interface WorkspaceBaselineDto {
  items?: Object[];
  archivedSessionIds?: Object[];
  pinnedSessionIds?: Object[];
}

interface WorkspaceFrameDto {
  type?: string;
  value?: Object;
  workspace?: Object;
  workspaceId?: string;
  workspaceIds?: Object[];
  archivedSessionIds?: Object[];
  pinnedSessionIds?: Object[];
}

interface ArchiveValueDto {
  archivedSessionIds?: Object[];
}

export function emptyWorkspaceFollowState(): WorkspaceFollowState {
  return { items: [], archivedSessionIds: [], pinnedSessionIds: [] };
}

/** Exact controller request shape for archive and unarchive: one sessionId. */
export function buildArchiveSessionArgs(sessionId: string): ArchiveSessionArgs {
  return { request: { sessionId: sessionId.trim() } };
}

export function archiveEndpointFor(desiredArchived: boolean): string {
  return desiredArchived ? 'workspace/archiveSession' : 'workspace/unarchiveSession';
}

function isRecord(value: Object | null | undefined): boolean {
  return value !== undefined && value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Array of non-empty strings (a fresh copy); null for anything malformed. */
function idArray(raw: Object | null | undefined): string[] | null {
  if (!Array.isArray(raw)) {
    return null;
  }
  const rows: Object[] = raw as Object[];
  const out: string[] = [];
  for (let index = 0; index < rows.length; index++) {
    const item: Object = rows[index];
    if (typeof item !== 'string' || item.length === 0) {
      return null;
    }
    out.push(item);
  }
  return out;
}

function workspaceFromDto(raw: Object | null | undefined): WorkspaceProjectSummary | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: WorkspaceItemDto = raw as WorkspaceItemDto;
  if (typeof dto.workspaceId !== 'string' || dto.workspaceId.length === 0) {
    return null;
  }
  if (typeof dto.path !== 'string' || dto.path.length === 0 || typeof dto.title !== 'string' || dto.title.length === 0) {
    return null;
  }
  const ids: string[] | null = idArray(dto.sessionIds);
  if (ids === null) {
    return null;
  }
  return {
    workspaceId: dto.workspaceId,
    path: dto.path,
    title: dto.title,
    sessionIds: ids,
    createdAt: typeof dto.createdAt === 'string' ? dto.createdAt : '',
    updatedAt: typeof dto.updatedAt === 'string' ? dto.updatedAt : '',
  };
}

function parseBaseline(raw: Object | null | undefined): WorkspaceFollowState | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: WorkspaceBaselineDto = raw as WorkspaceBaselineDto;
  if (!Array.isArray(dto.items)) {
    return null;
  }
  const archived: string[] | null = idArray(dto.archivedSessionIds);
  const pinned: string[] | null = idArray(dto.pinnedSessionIds);
  if (archived === null || pinned === null) {
    return null;
  }
  const rows: Object[] = dto.items as Object[];
  const items: WorkspaceProjectSummary[] = [];
  for (let index = 0; index < rows.length; index++) {
    const item: WorkspaceProjectSummary | null = workspaceFromDto(rows[index]);
    if (item === null) {
      return null;
    }
    items.push(item);
  }
  return { items: items, archivedSessionIds: archived, pinnedSessionIds: pinned };
}

/**
 * Apply one `workspace/follow` item value to the previous state.
 * baseline/replace carry `value:{items,archivedSessionIds,pinnedSessionIds}`;
 * incremental frames carry their fields directly (we also tolerate `value` for
 * archived/pinned). Unknown future frame types are ignored without failing.
 */
export function applyWorkspaceFollowFrame(raw: Object | null | undefined, prev: WorkspaceFollowState): WorkspaceFollowApply {
  if (!isRecord(raw)) {
    return { ok: false, kind: 'invalid', state: prev, error: 'workspace/follow 帧不是对象。' };
  }
  const dto: WorkspaceFrameDto = raw as WorkspaceFrameDto;
  if (typeof dto.type !== 'string' || dto.type.length === 0) {
    return { ok: false, kind: 'invalid', state: prev, error: 'workspace/follow 帧缺少 type。' };
  }
  if (dto.type === 'baseline' || dto.type === 'replace') {
    const next: WorkspaceFollowState | null = parseBaseline(dto.value);
    if (next === null) {
      return { ok: false, kind: 'invalid', state: prev, error: 'workspace/follow baseline 结构无效。' };
    }
    return { ok: true, kind: dto.type, state: next, error: '' };
  }
  if (dto.type === 'upsert') {
    const ws: WorkspaceProjectSummary | null = workspaceFromDto(dto.workspace);
    if (ws === null) {
      return { ok: false, kind: 'invalid', state: prev, error: 'workspace/follow upsert 结构无效。' };
    }
    const items: WorkspaceProjectSummary[] = [];
    let replaced: boolean = false;
    for (let index = 0; index < prev.items.length; index++) {
      if (prev.items[index].workspaceId === ws.workspaceId) {
        items.push(ws);
        replaced = true;
      } else {
        items.push(prev.items[index]);
      }
    }
    if (!replaced) {
      items.push(ws);
    }
    return { ok: true, kind: 'upsert', state: { items: items, archivedSessionIds: prev.archivedSessionIds, pinnedSessionIds: prev.pinnedSessionIds }, error: '' };
  }
  if (dto.type === 'remove') {
    if (typeof dto.workspaceId !== 'string' || dto.workspaceId.length === 0) {
      return { ok: false, kind: 'invalid', state: prev, error: 'workspace/follow remove 缺少 workspaceId。' };
    }
    const items: WorkspaceProjectSummary[] = prev.items.filter((it: WorkspaceProjectSummary) => it.workspaceId !== dto.workspaceId);
    return { ok: true, kind: 'remove', state: { items: items, archivedSessionIds: prev.archivedSessionIds, pinnedSessionIds: prev.pinnedSessionIds }, error: '' };
  }
  if (dto.type === 'order') {
    const ids: string[] | null = idArray(dto.workspaceIds);
    if (ids === null) {
      return { ok: false, kind: 'invalid', state: prev, error: 'workspace/follow order 结构无效。' };
    }
    const byId: Map<string, WorkspaceProjectSummary> = new Map();
    for (let index = 0; index < prev.items.length; index++) {
      byId.set(prev.items[index].workspaceId, prev.items[index]);
    }
    const items: WorkspaceProjectSummary[] = [];
    for (let index = 0; index < ids.length; index++) {
      const item: WorkspaceProjectSummary | undefined = byId.get(ids[index]);
      if (item !== undefined) {
        items.push(item);
        byId.delete(ids[index]);
      }
    }
    prev.items.forEach((it: WorkspaceProjectSummary) => {
      if (byId.has(it.workspaceId)) {
        items.push(it);
      }
    });
    return { ok: true, kind: 'order', state: { items: items, archivedSessionIds: prev.archivedSessionIds, pinnedSessionIds: prev.pinnedSessionIds }, error: '' };
  }
  if (dto.type === 'archived' || dto.type === 'pinned') {
    const direct: Object | undefined = dto.type === 'archived' ? dto.archivedSessionIds : dto.pinnedSessionIds;
    let rawIds: Object | undefined = direct;
    if (rawIds === undefined && isRecord(dto.value)) {
      const inner: WorkspaceFrameDto = dto.value as WorkspaceFrameDto;
      rawIds = dto.type === 'archived' ? inner.archivedSessionIds : inner.pinnedSessionIds;
    }
    const ids: string[] | null = idArray(rawIds);
    if (ids === null) {
      return { ok: false, kind: 'invalid', state: prev, error: 'workspace/follow archived/pinned 结构无效。' };
    }
    if (dto.type === 'archived') {
      return { ok: true, kind: 'archived', state: { items: prev.items, archivedSessionIds: ids, pinnedSessionIds: prev.pinnedSessionIds }, error: '' };
    }
    return { ok: true, kind: 'pinned', state: { items: prev.items, archivedSessionIds: prev.archivedSessionIds, pinnedSessionIds: ids }, error: '' };
  }
  return { ok: true, kind: 'ignored', state: prev, error: '' };
}

/** Accepted archive/unarchive snapshot: `{ archivedSessionIds: string[] }`. */
export function parseArchiveValue(raw: Object | null | undefined): string[] | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: ArchiveValueDto = raw as ArchiveValueDto;
  return idArray(dto.archivedSessionIds);
}

/**
 * Success is verified only by the fresh workspace/follow baseline:
 * target membership must equal the desired state, and the row must still be
 * present in session/list (an archive must never delete the session).
 */
export function classifyArchiveReadback(
  state: WorkspaceFollowState,
  sessionId: string,
  desiredArchived: boolean,
  sessionPresent: boolean = true,
): ArchiveReadback {
  const actual: boolean = state.archivedSessionIds.includes(sessionId);
  const count: number = state.archivedSessionIds.length;
  if (sessionId.length === 0 || !sessionPresent) {
    return { kind: 'missing', actualArchived: actual, archivedCount: count };
  }
  if (actual === desiredArchived) {
    return { kind: 'verified', actualArchived: actual, archivedCount: count };
  }
  return { kind: actual ? 'still-archived' : 'not-archived', actualArchived: actual, archivedCount: count };
}

/** Operator-facing message for a business rejection. Never auto-retries. */
export function describeArchiveFailure(code: string, detail: string, desiredArchived: boolean): string {
  const action: string = desiredArchived ? '归档' : '恢复';
  if (code === 'session/not-found' || code === 'workspace/session-not-found') {
    return `会话不存在或已不可见，无法${action}；请关闭后刷新会话列表。未自动重试。`;
  }
  if (code === 'gateway/bad-request' || code === 'gateway/arguments-invalid') {
    return `${action}请求被拒绝（${code}）；请检查会话后重试。未自动重试。`;
  }
  const cleaned: string = detail.trim().slice(0, 120);
  if (code === 'gateway/internal') {
    return `Host ${action}服务异常${cleaned.length > 0 ? '：' + cleaned : ''}；未自动重试。`;
  }
  if (code.length > 0) {
    return `${action}被拒绝（${code}）${cleaned.length > 0 ? '：' + cleaned : ''}；未自动重试。`;
  }
  return `${action}失败${cleaned.length > 0 ? '：' + cleaned : ''}；未自动重试。`;
}

/**
 * Split a session/list snapshot by the archived-id set. Rows absent from the
 * set are active. `archivedCount` counts visible archived rows (intersection).
 */
export function partitionSessionsByArchived(
  sessions: SessionSummary[],
  archivedIds: string[],
): ArchivedPartition {
  const archivedSet: Set<string> = new Set(archivedIds);
  const active: SessionSummary[] = [];
  const archived: SessionSummary[] = [];
  for (let index = 0; index < sessions.length; index++) {
    if (archivedSet.has(sessions[index].sessionId)) {
      archived.push(sessions[index]);
    } else {
      active.push(sessions[index]);
    }
  }
  return { active: active, archived: archived, archivedCount: archived.length };
}
