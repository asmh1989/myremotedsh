/**
 * P1-03d: pure helpers for Host project administration.
 *
 * Covers the workspace registry mutations exposed by rc.3:
 * `workspace/create` (register an existing directory), `workspace/rename`,
 * `workspace/delete` (registration only) and `workspace/insertBefore`
 * (durable project order). `insertBefore` backs both the single-step
 * up/down moves and the drag-reorder planner (`workspace-reorder.ts`); the
 * `'reorder'` op reads back exactly like `move-up`/`move-down`: the complete
 * fresh project id order must equal `expectedOrder`. Each explicit action
 * sends exactly one write RPC; success is verified only by a fresh
 * `workspace/follow` baseline. No optimistic mutation and no automatic retry
 * on rejection/uncertainty.
 */
import type { WorkspaceProjectSummary } from '../sessions/session-archive';

export type WorkspaceAdminOp = 'create' | 'rename' | 'move-up' | 'move-down' | 'reorder' | 'delete';

/**
 * P1-03h: the official Host project tree is authoritative as soon as the
 * `workspace/follow` baseline is ready — a ready baseline with ZERO projects
 * is a real tree state (all sessions ungrouped), not a reason to fall back to
 * cwd grouping. This also lets the first `workspace/create` entry stay
 * reachable when Host currently has no registered project.
 */
export function workspaceTreeIsOfficial(wsFollowState: string): boolean {
  return wsFollowState === 'ready';
}

/**
 * Inputs copied from the page when deciding whether the Host project create
 * dialog may open. Keeping the rule pure makes the zero-project case (and the
 * existing busy/archived guards) directly testable without a device.
 */
export interface WorkspaceCreateEntryState {
  readonly disposed: boolean;
  readonly wsFollowState: string;
  readonly showArchived: boolean;
  readonly createBusy: boolean;
  readonly renameBusy: boolean;
  readonly renameOpen: boolean;
  readonly sessionMenuOpen: boolean;
  readonly archiveBusy: boolean;
  readonly archiveOpen: boolean;
  readonly projectMenuOpen: boolean;
  readonly projectAdminBusy: boolean;
  readonly projectAdminOpen: boolean;
}

/**
 * P1-03h / P1-03d MF-1: allow `新项目` whenever the official baseline is
 * ready — including 0 Host projects — and no other dialog/mutation is open.
 * No project count is accepted as a gate: 0 is the exact case this entry
 * exists to recover from.
 */
export function canOpenWorkspaceCreate(state: WorkspaceCreateEntryState): boolean {
  return workspaceTreeIsOfficial(state.wsFollowState) && !state.disposed && !state.showArchived
    && !state.createBusy && !state.renameBusy && !state.renameOpen
    && !state.sessionMenuOpen && !state.archiveBusy && !state.archiveOpen
    && !state.projectMenuOpen && !state.projectAdminBusy && !state.projectAdminOpen;
}

export interface WorkspaceCreateArgs {
  readonly request: {
    readonly path: string;
  };
}

export interface WorkspaceRenameArgs {
  readonly request: {
    readonly workspaceId: string;
    readonly title: string;
  };
}

export interface WorkspaceDeleteArgs {
  readonly request: {
    readonly workspaceId: string;
  };
}

export interface WorkspaceInsertBeforeArgs {
  readonly request: {
    readonly workspaceId: string;
    readonly beforeWorkspaceId?: string;
  };
}

export interface WorkspaceCreateParsed {
  readonly workspace: WorkspaceProjectSummary;
  readonly created: boolean;
}

export interface WorkspaceMovePlan {
  readonly args: WorkspaceInsertBeforeArgs;
  readonly expectedOrder: string[];
  readonly beforeWorkspaceId: string;
  readonly direction: string;
}

export interface WorkspaceRenameCheck {
  readonly title: string;
  readonly error: string;
  readonly unchanged: boolean;
}

export interface WorkspaceAdminTarget {
  readonly op: WorkspaceAdminOp;
  readonly workspaceId: string;
  readonly expectedTitle: string;
  readonly expectedPath: string;
  readonly created: boolean;
  readonly expectedOrder: string[];
}

export type WorkspaceReadbackKind = 'verified' | 'missing' | 'mismatch';

export interface WorkspaceAdminReadback {
  readonly kind: WorkspaceReadbackKind;
  readonly workspaceIndex: number;
  readonly workspaceCount: number;
  readonly detail: string;
}

interface WorkspaceViewDto {
  workspaceId?: string;
  path?: string;
  title?: string;
  sessionIds?: Object[];
  createdAt?: string;
  updatedAt?: string;
}

interface WorkspaceCreateValueDto {
  workspace?: Object;
  created?: boolean;
}

interface WorkspaceValueDto {
  workspace?: Object;
}

interface WorkspaceDeleteValueDto {
  deleted?: boolean;
}

interface WorkspaceOrderValueDto {
  workspaceIds?: Object[];
}

function isRecord(value: Object | null | undefined): boolean {
  return value !== undefined && value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Array of non-empty strings (fresh copy); null for anything malformed. */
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

function viewFromDto(raw: Object | null | undefined): WorkspaceProjectSummary | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: WorkspaceViewDto = raw as WorkspaceViewDto;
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

/** User input is trimmed; Host validates path existence/absoluteness and rejects. */
export function buildWorkspaceCreateArgs(path: string): WorkspaceCreateArgs {
  return { request: { path: path.trim() } };
}

/** Rename trims like the Host command; rejects blank before calling. */
export function buildWorkspaceRenameArgs(workspaceId: string, title: string): WorkspaceRenameArgs {
  return { request: { workspaceId: workspaceId, title: title.trim() } };
}

export function buildWorkspaceDeleteArgs(workspaceId: string): WorkspaceDeleteArgs {
  return { request: { workspaceId: workspaceId } };
}

/** Omitted/empty anchor appends; a non-empty anchor lands before that project. */
export function buildWorkspaceInsertBeforeArgs(workspaceId: string, beforeWorkspaceId?: string): WorkspaceInsertBeforeArgs {
  if (beforeWorkspaceId !== undefined && beforeWorkspaceId.length > 0) {
    return { request: { workspaceId: workspaceId, beforeWorkspaceId: beforeWorkspaceId } };
  }
  return { request: { workspaceId: workspaceId } };
}

export function workspaceCreatePathInputError(raw: string): string {
  if (raw.trim().length === 0) {
    return '请输入 Host 上已存在目录的绝对路径；不能为空。';
  }
  return '';
}

/**
 * Front-end pre-check mirroring the Host rename semantics: non-blank after
 * trim; unchanged title is a no-op (disabled in the UI); exact duplicate of
 * another project's title is rejected by Host `workspace/name-conflict`.
 */
export function workspaceRenameInputCheck(
  raw: string,
  currentTitle: string,
  otherTitles: readonly string[],
): WorkspaceRenameCheck {
  const title: string = raw.trim();
  if (title.length === 0) {
    return { title: title, error: '项目名不能为空（只有空白也不行）。', unchanged: false };
  }
  if (title === currentTitle) {
    return { title: title, error: '', unchanged: true };
  }
  if (otherTitles.includes(title)) {
    return { title: title, error: '项目名已被其他 Host 项目使用（Host 会拒绝 workspace/name-conflict）；请换一个名称。', unchanged: false };
  }
  return { title: title, error: '', unchanged: false };
}

/**
 * Plan one move within the reported Host project order. Missing/duplicate ids
 * and end moves return null. The expected order mirrors the registry's
 * DOM-insertBefore semantics: with an anchor, land before it; without one,
 * append.
 */
export function planWorkspaceMove(
  items: readonly WorkspaceProjectSummary[],
  workspaceId: string,
  direction: string,
): WorkspaceMovePlan | null {
  if (direction !== 'up' && direction !== 'down') {
    return null;
  }
  const ids: string[] = [];
  let matches: number = 0;
  let index: number = -1;
  for (let i = 0; i < items.length; i++) {
    ids.push(items[i].workspaceId);
    if (items[i].workspaceId === workspaceId) {
      matches += 1;
      index = i;
    }
  }
  if (matches !== 1 || index < 0) {
    return null;
  }
  if (direction === 'up' && index === 0) {
    return null;
  }
  if (direction === 'down' && index === ids.length - 1) {
    return null;
  }
  let beforeId: string = '';
  if (direction === 'up') {
    beforeId = ids[index - 1];
  } else if (index + 2 < ids.length) {
    beforeId = ids[index + 2];
  }
  const targetIndex: number = direction === 'up' ? index - 1 : index + 1;
  const without: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (i !== index) {
      without.push(ids[i]);
    }
  }
  const expected: string[] = [];
  for (let i = 0; i < targetIndex; i++) {
    expected.push(without[i]);
  }
  expected.push(workspaceId);
  for (let i = targetIndex; i < without.length; i++) {
    expected.push(without[i]);
  }
  return {
    args: buildWorkspaceInsertBeforeArgs(workspaceId, beforeId.length > 0 ? beforeId : undefined),
    expectedOrder: expected,
    beforeWorkspaceId: beforeId,
    direction: direction,
  };
}

/** Strict parser for `workspace/create` -> `{workspace, created}`. */
export function parseWorkspaceCreateValue(raw: Object | null | undefined): WorkspaceCreateParsed | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: WorkspaceCreateValueDto = raw as WorkspaceCreateValueDto;
  if (typeof dto.created !== 'boolean') {
    return null;
  }
  const workspace: WorkspaceProjectSummary | null = viewFromDto(dto.workspace);
  if (workspace === null) {
    return null;
  }
  return { workspace: workspace, created: dto.created };
}

/** Strict parser for `workspace/rename` -> `{workspace}`. */
export function parseWorkspaceValue(raw: Object | null | undefined): WorkspaceProjectSummary | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: WorkspaceValueDto = raw as WorkspaceValueDto;
  return viewFromDto(dto.workspace);
}

/** Strict parser for `workspace/delete` -> `{deleted:true}`. */
export function parseWorkspaceDeleteValue(raw: Object | null | undefined): boolean {
  if (!isRecord(raw)) {
    return false;
  }
  const dto: WorkspaceDeleteValueDto = raw as WorkspaceDeleteValueDto;
  return dto.deleted === true;
}

/**
 * Strict parser for `workspace/insertBefore` -> complete order. Requires a
 * non-empty array of unique non-empty ids (the registry returns all ids).
 */
export function parseWorkspaceOrderValue(raw: Object | null | undefined): string[] | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: WorkspaceOrderValueDto = raw as WorkspaceOrderValueDto;
  const ids: string[] | null = idArray(dto.workspaceIds);
  if (ids === null || ids.length === 0) {
    return null;
  }
  const seen: Set<string> = new Set();
  for (let i = 0; i < ids.length; i++) {
    if (seen.has(ids[i])) {
      return null;
    }
    seen.add(ids[i]);
  }
  return ids;
}

/**
 * Classify the fresh workspace/follow baseline against the pending mutation.
 * Only a matching fresh baseline count/title/path/order yields `verified`.
 */
export function classifyWorkspaceReadback(
  items: readonly WorkspaceProjectSummary[],
  target: WorkspaceAdminTarget,
): WorkspaceAdminReadback {
  const count: number = items.length;
  let index: number = -1;
  for (let i = 0; i < items.length; i++) {
    if (items[i].workspaceId === target.workspaceId) {
      index = i;
      break;
    }
  }
  if (target.op === 'delete') {
    if (index >= 0) {
      return { kind: 'mismatch', workspaceIndex: index, workspaceCount: count, detail: 'still-present' };
    }
    return { kind: 'verified', workspaceIndex: -1, workspaceCount: count, detail: '' };
  }
  if (index < 0) {
    return { kind: 'missing', workspaceIndex: -1, workspaceCount: count, detail: '' };
  }
  const item: WorkspaceProjectSummary = items[index];
  if (target.op === 'create') {
    if (item.path !== target.expectedPath) {
      return { kind: 'mismatch', workspaceIndex: index, workspaceCount: count, detail: 'path' };
    }
    if (item.title !== target.expectedTitle) {
      return { kind: 'mismatch', workspaceIndex: index, workspaceCount: count, detail: 'title' };
    }
    if (target.created && index !== 0) {
      return { kind: 'mismatch', workspaceIndex: index, workspaceCount: count, detail: 'order' };
    }
    return { kind: 'verified', workspaceIndex: index, workspaceCount: count, detail: '' };
  }
  if (target.op === 'rename') {
    if (item.title !== target.expectedTitle) {
      return { kind: 'mismatch', workspaceIndex: index, workspaceCount: count, detail: 'title' };
    }
    if (item.path !== target.expectedPath) {
      return { kind: 'mismatch', workspaceIndex: index, workspaceCount: count, detail: 'path' };
    }
    return { kind: 'verified', workspaceIndex: index, workspaceCount: count, detail: '' };
  }
  if (target.op === 'move-up' || target.op === 'move-down' || target.op === 'reorder') {
    if (target.expectedOrder.length !== count) {
      return { kind: 'mismatch', workspaceIndex: index, workspaceCount: count, detail: 'order' };
    }
    for (let i = 0; i < count; i++) {
      if (items[i].workspaceId !== target.expectedOrder[i]) {
        return { kind: 'mismatch', workspaceIndex: index, workspaceCount: count, detail: 'order' };
      }
    }
    return { kind: 'verified', workspaceIndex: index, workspaceCount: count, detail: '' };
  }
  return { kind: 'mismatch', workspaceIndex: index, workspaceCount: count, detail: 'unknown-op' };
}

function adminActionLabel(op: WorkspaceAdminOp): string {
  if (op === 'create') {
    return '注册项目';
  }
  if (op === 'rename') {
    return '重命名项目';
  }
  if (op === 'delete') {
    return '删除项目注册';
  }
  // 'move-up' | 'move-down' | 'reorder' all use one durable
  // workspace/insertBefore write and share the same operator-facing label.
  return '调整项目顺序';
}

/** Operator-facing message for a business rejection. Never auto-retries. */
export function describeWorkspaceAdminFailure(op: WorkspaceAdminOp, code: string, detail: string): string {
  const action: string = adminActionLabel(op);
  if (code === 'workspace/name-conflict') {
    return '项目名已被其他 Host 项目使用（workspace/name-conflict）；未更改项目，未自动重试。';
  }
  if (code === 'workspace/invalid-path') {
    return 'Host 拒绝该目录路径（workspace/invalid-path）；请确认输入的是 Host 上已存在的目录绝对路径；未注册项目，未自动重试。';
  }
  if (code === 'workspace/not-found') {
    return `Host 未找到该项目（workspace/not-found）；可能已被其他客户端删除或变更；未${action}，未自动重试。请关闭后重新打开项目状态。`;
  }
  const cleaned: string = detail.trim().slice(0, 120);
  if (code === 'gateway/bad-request' || code === 'gateway/arguments-invalid') {
    return `${action}请求被拒绝（${code}）；未自动重试。`;
  }
  if (code === 'gateway/internal') {
    return `Host ${action}服务异常${cleaned.length > 0 ? '：' + cleaned : ''}；未自动重试。`;
  }
  if (code.length > 0) {
    return `${action}被拒绝（${code}）${cleaned.length > 0 ? '：' + cleaned : ''}；未自动重试。`;
  }
  return `${action}失败${cleaned.length > 0 ? '：' + cleaned : ''}；未自动重试。`;
}
