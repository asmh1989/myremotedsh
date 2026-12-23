/**
 * DSH rc4 "edited N files" conversation cards: the `workspace/changes` Session
 * event, the Host's per-turn change summary and per-file comparison, and the
 * pure helpers the native conversation reader uses to place one card per turn
 * in the transcript.
 *
 * Contract (rc4, verified against the unpacked packages):
 *  - `dsh-client-ui-deliverables/src/changes.ts`: route paths, strict
 *    `isChangedFile` / `isChangesSummary` / `isHunk` / `isChangesDiff` /
 *    `isChangesEvent`, and the URLSearchParams coordinates.
 *  - `dsh-client-ui-deliverables/src/client/Deliverables.tsx`: a card is shown
 *    only while the Host serves a summary that lists at least one file; a
 *    missing summary leaves no card.
 *  - `dsh-client-ui-deliverables/src/client/ChangedFiles.tsx`: title
 *    `已编辑 N 个文件` (single file: `已编辑 <basename>`), rows folded after 4
 *    files behind `全部 N 个文件`, binary/oversized rows carry a label instead
 *    of line counts.
 *  - `dsh-client-ui-deliverables/src/client/turn-deliverables.ts`: the latest
 *    `workspace/changes` announcement of a turn replaces earlier ones.
 *  - `dsh-workspace-changes/src/types.ts` + `recorder.ts`: durable shapes.
 *
 * This module is pure TS (no credentials, no Web/DOM/Node dependency) and also
 * runs under ArkTS: no `any`, no index signatures and no enums. The validators
 * fail closed: malformed values are rejected rather than guessed. They are
 * intentionally a little stricter than the browser's type guards where the
 * Host's own invariants make a value impossible (`added`/`deleted`/`total`
 * are non-negative, `files` is a capped prefix of `total`), so the UI can
 * never render a negative count or list more files than its title counts.
 */
import type { ConversationItem } from './conversation';
import type { SessionEventRecord } from './history';

/** One file changed during a turn, with line counts from git or whole-file captures. */
export interface WorkspaceChangedFile {
  /** Path relative to the Session working directory, or an absolute Host path outside it. */
  readonly path: string;
  /** Sort key and label: relative path, `../` path, `~` path or absolute; slash-separated. */
  readonly display: string;
  /** Lines added; zero for a binary or oversized file. */
  readonly added: number;
  /** Lines deleted; zero for a binary or oversized file. */
  readonly deleted: number;
  /** True when git reported the file as binary, or a captured side holds a NUL byte. */
  readonly binary?: boolean;
  /** True when a captured side exceeded the plugin's byte cap. */
  readonly oversized?: boolean;
}

/** Files changed during one top-level turn, as served by `/api/changes.summary`. */
export interface WorkspaceChangesSummary {
  /** The turn whose file changes this summary describes. */
  readonly turn: number;
  /** The Session working directory `path` values are relative to, as of turn start. */
  readonly cwd: string;
  /** Changed files in `display` order, capped at the plugin's `maxFiles`. */
  readonly files: WorkspaceChangedFile[];
  /** Complete changed-file count, including files omitted by the cap. */
  readonly total: number;
  /** Lines added over every changed file, including files omitted by the cap. */
  readonly added: number;
  /** Lines deleted over every changed file, including files omitted by the cap. */
  readonly deleted: number;
}

/** One unified-diff hunk; every line keeps its `+`, `-` or space prefix. */
export interface WorkspaceDiffHunk {
  /** First line of the hunk in the turn-start content, 1-based; zero-length sides start at 1. */
  readonly oldStart: number;
  /** Lines of the hunk taken from the turn-start content. */
  readonly oldLines: number;
  /** First line of the hunk in the turn-end content, 1-based; zero-length sides start at 1. */
  readonly newStart: number;
  /** Lines of the hunk taken from the turn-end content. */
  readonly newLines: number;
  /** Hunk body in order, each line prefixed with `+`, `-` or a space. */
  readonly lines: string[];
}

export type WorkspaceFileDiffKind = 'text' | 'binary' | 'oversized';

/**
 * The comparison of one listed file's turn-start and turn-end contents, as
 * served by `/api/changes.diff`. `binary`/`oversized` carry no lines; a `text`
 * comparison always carries `before`, `after`, `hunks` and `coarse`.
 */
export interface WorkspaceFileDiff {
  readonly kind: WorkspaceFileDiffKind;
  /** The listed file's `path`. */
  readonly path: string;
  /** The listed file's `display`. */
  readonly display: string;
  /** Whether the file existed at turn start (text comparisons only). */
  readonly before?: boolean;
  /** Whether the file existed at turn end (text comparisons only). */
  readonly after?: boolean;
  /** Hunks in file order; empty when both sides hold the same lines (text only). */
  readonly hunks?: WorkspaceDiffHunk[];
  /** True when line comparison timed out and every line is shown as replaced (text only). */
  readonly coarse?: boolean;
}

/**
 * One `workspace/changes` event of a turn. `seq` is the announcing event's
 * sequence (the Host serves the summary by it); `turn` is the summarized turn.
 */
export interface WorkspaceChangeEvent {
  readonly seq: number;
  readonly turn: number;
}

/** Lifecycle of one turn's card. `missing` cards are never rendered. */
export type WorkspaceChangeCardStatus = 'loading' | 'ready' | 'error' | 'missing';

/**
 * One conversation card for a turn's changed files.
 *  - `loading`: summary request in flight;
 *  - `ready`: `summary` was validated from `/api/changes.summary`;
 *  - `error`: a retryable read failed (`error` is a short safe message);
 *  - `missing`: the Host no longer serves the summary (404 / invalid) — hidden.
 */
export interface WorkspaceChangeCard {
  readonly sessionId: string;
  /** Sequence of the announcing `workspace/changes` event. */
  readonly seq: number;
  /** The summarized turn. */
  readonly turn: number;
  readonly status: WorkspaceChangeCardStatus;
  readonly summary?: WorkspaceChangesSummary;
  readonly error?: string;
}

/** Files beyond this many are folded behind `全部 N 个文件` (rc4's COLLAPSED_ROWS). */
export const WORKSPACE_CHANGES_COLLAPSED_ROWS: number = 4;

/** Maximum safe integer accepted for a numeric coordinate or count. */
const MAX_SAFE_INT: number = 9007199254740991;

interface WorkspaceChangedFileDto {
  path?: string;
  display?: string;
  added?: number;
  deleted?: number;
  binary?: boolean;
  oversized?: boolean;
}

interface WorkspaceChangesSummaryDto {
  turn?: number;
  cwd?: string;
  files?: WorkspaceChangedFileDto[];
  total?: number;
  added?: number;
  deleted?: number;
}

interface WorkspaceDiffHunkDto {
  oldStart?: number;
  oldLines?: number;
  newStart?: number;
  newLines?: number;
  lines?: string[];
}

interface WorkspaceFileDiffDto {
  kind?: string;
  path?: string;
  display?: string;
  before?: boolean;
  after?: boolean;
  hunks?: WorkspaceDiffHunkDto[];
  coarse?: boolean;
}

interface WorkspaceChangeEventDto {
  turn?: number;
}

function isRecord(value: Object | null | undefined): boolean {
  return value !== null && value !== undefined && typeof value === 'object' && !Array.isArray(value);
}

function isSafeInteger(value: number | undefined): boolean {
  return typeof value === 'number' && Number.isFinite(value) && Math.floor(value) === value
    && value >= -MAX_SAFE_INT && value <= MAX_SAFE_INT;
}

/** Non-negative safe integer: every count the Host serves is a line or file total. */
function isCount(value: number | undefined): boolean {
  return isSafeInteger(value) && (value as number) >= 0;
}

/** A turn number is a 1-based safe integer. */
function isTurn(value: number | undefined): boolean {
  return isSafeInteger(value) && (value as number) >= 1;
}

/** A sequence / file index is a 0-based safe integer. */
function isCoordinate(value: number | undefined): boolean {
  return isSafeInteger(value) && (value as number) >= 0;
}

/**
 * Strictly validate one changed-file record read from the summary route.
 * Matches rc4 `isChangedFile`, plus: line counts must be non-negative and the
 * optional `binary`/`oversized` flags may only be absent or exactly `true`
 * (`false` is rejected, as the Host omits them instead of sending false).
 */
export function parseWorkspaceChangedFile(raw: Object | null): WorkspaceChangedFile | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: WorkspaceChangedFileDto = raw as WorkspaceChangedFileDto;
  if (typeof dto.path !== 'string' || dto.path.length === 0
    || typeof dto.display !== 'string' || dto.display.length === 0
    || !isCount(dto.added) || !isCount(dto.deleted)) {
    return null;
  }
  if (dto.binary !== undefined && dto.binary !== true) {
    return null;
  }
  if (dto.oversized !== undefined && dto.oversized !== true) {
    return null;
  }
  const added: number = dto.added as number;
  const deleted: number = dto.deleted as number;
  if (dto.binary === true) {
    return { path: dto.path, display: dto.display, added: added, deleted: deleted, binary: true };
  }
  if (dto.oversized === true) {
    return { path: dto.path, display: dto.display, added: added, deleted: deleted, oversized: true };
  }
  return { path: dto.path, display: dto.display, added: added, deleted: deleted };
}

/**
 * Strictly validate one `workspace/changes` summary read from
 * `/api/changes.summary` (the route omits the Host's snapshot ids, and any
 * extra field is ignored). Returns null for any malformed value so the caller
 * treats the summary as unavailable instead of rendering a partial list.
 */
export function parseWorkspaceChangesSummary(raw: Object | null): WorkspaceChangesSummary | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: WorkspaceChangesSummaryDto = raw as WorkspaceChangesSummaryDto;
  if (!isTurn(dto.turn) || typeof dto.cwd !== 'string'
    || !isCount(dto.total) || !isCount(dto.added) || !isCount(dto.deleted)) {
    return null;
  }
  if (!Array.isArray(dto.files)) {
    return null;
  }
  const rawFiles: WorkspaceChangedFileDto[] = dto.files;
  const files: WorkspaceChangedFile[] = [];
  for (let index = 0; index < rawFiles.length; index++) {
    const file: WorkspaceChangedFile | null = parseWorkspaceChangedFile(rawFiles[index] as Object | null);
    if (file === null) {
      return null;
    }
    files.push(file);
  }
  const total: number = dto.total as number;
  // `files` is a capped prefix of the complete list; it can never outnumber `total`.
  if (files.length > total) {
    return null;
  }
  return {
    turn: dto.turn as number,
    cwd: dto.cwd,
    files: files,
    total: total,
    added: dto.added as number,
    deleted: dto.deleted as number,
  };
}

/**
 * Strictly validate one unified-diff hunk: all four coordinates are
 * non-negative safe integers and every body line is a string starting with
 * `+`, `-` or a space. The line prefix is the only marker of a line's tone, so
 * a line without one means the comparison is not a well-formed unified diff.
 */
export function parseWorkspaceDiffHunk(raw: Object | null): WorkspaceDiffHunk | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: WorkspaceDiffHunkDto = raw as WorkspaceDiffHunkDto;
  if (!isCount(dto.oldStart) || !isCount(dto.oldLines)
    || !isCount(dto.newStart) || !isCount(dto.newLines) || !Array.isArray(dto.lines)) {
    return null;
  }
  const rawLines: string[] = dto.lines;
  const lines: string[] = [];
  for (let index = 0; index < rawLines.length; index++) {
    const line: string = rawLines[index];
    if (typeof line !== 'string' || !/^[+ -]/.test(line)) {
      return null;
    }
    lines.push(line);
  }
  return {
    oldStart: dto.oldStart as number,
    oldLines: dto.oldLines as number,
    newStart: dto.newStart as number,
    newLines: dto.newLines as number,
    lines: lines,
  };
}

/**
 * Strictly validate one file comparison read from `/api/changes.diff`.
 * Matches rc4 `isChangesDiff`: `binary`/`oversized` need only a path and
 * display; `text` requires boolean `before`/`after`/`coarse` plus valid hunks.
 * Unknown extra fields are dropped from the normalized result.
 */
export function parseWorkspaceFileDiff(raw: Object | null): WorkspaceFileDiff | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: WorkspaceFileDiffDto = raw as WorkspaceFileDiffDto;
  if (typeof dto.path !== 'string' || dto.path.length === 0
    || typeof dto.display !== 'string' || dto.display.length === 0) {
    return null;
  }
  if (dto.kind === 'binary' || dto.kind === 'oversized') {
    return { kind: dto.kind, path: dto.path, display: dto.display };
  }
  if (dto.kind !== 'text') {
    return null;
  }
  if (typeof dto.before !== 'boolean' || typeof dto.after !== 'boolean'
    || typeof dto.coarse !== 'boolean' || !Array.isArray(dto.hunks)) {
    return null;
  }
  const rawHunks: WorkspaceDiffHunkDto[] = dto.hunks;
  const hunks: WorkspaceDiffHunk[] = [];
  for (let index = 0; index < rawHunks.length; index++) {
    const hunk: WorkspaceDiffHunk | null = parseWorkspaceDiffHunk(rawHunks[index] as Object | null);
    if (hunk === null) {
      return null;
    }
    hunks.push(hunk);
  }
  return {
    kind: 'text',
    path: dto.path,
    display: dto.display,
    before: dto.before,
    after: dto.after,
    hunks: hunks,
    coarse: dto.coarse,
  };
}

/**
 * Extract the `workspace/changes` announcements from a seq-ordered event
 * window. Only a well-formed `{turn}` payload is accepted. Following the rc4
 * turn data, the latest valid announcement of a turn replaces earlier in-turn
 * records (a recorder may announce an interim list and then a final one, or an
 * empty final list that supersedes it); the result is one entry per turn,
 * ordered by `seq` ascending. A malformed event is ignored, never guessed.
 */
export function extractWorkspaceChangeEvents(records: SessionEventRecord[]): WorkspaceChangeEvent[] {
  const latestByTurn: Map<number, WorkspaceChangeEvent> = new Map<number, WorkspaceChangeEvent>();
  if (!Array.isArray(records)) {
    return [];
  }
  for (let index = 0; index < records.length; index++) {
    const record: SessionEventRecord | null = records[index];
    if (record === null || record === undefined || record.type !== 'workspace/changes') {
      continue;
    }
    if (!isRecord(record.data)) {
      continue;
    }
    const data: WorkspaceChangeEventDto = record.data as WorkspaceChangeEventDto;
    if (!isTurn(data.turn) || !isCoordinate(record.seq)) {
      continue;
    }
    const turn: number = data.turn as number;
    const existing: WorkspaceChangeEvent | undefined = latestByTurn.get(turn);
    if (existing === undefined || record.seq >= existing.seq) {
      latestByTurn.set(turn, { seq: record.seq, turn: turn });
    }
  }
  const events: WorkspaceChangeEvent[] = [];
  latestByTurn.forEach((event: WorkspaceChangeEvent) => {
    events.push(event);
  });
  events.sort((left: WorkspaceChangeEvent, right: WorkspaceChangeEvent): number => left.seq - right.seq);
  return events;
}

/**
 * Initial cards for a conversation window: one `loading` card per turn whose
 * latest `workspace/changes` announcement is present. The caller fetches the
 * summary by `(sessionId, seq)` and replaces the card's status/summary.
 */
export function buildWorkspaceChangeCards(sessionId: string, records: SessionEventRecord[]): WorkspaceChangeCard[] {
  const events: WorkspaceChangeEvent[] = extractWorkspaceChangeEvents(records);
  const cards: WorkspaceChangeCard[] = [];
  for (let index = 0; index < events.length; index++) {
    cards.push({
      sessionId: sessionId,
      seq: events[index].seq,
      turn: events[index].turn,
      status: 'loading',
    });
  }
  return cards;
}

/**
 * Summary route coordinates: `/api/changes.summary?sessionId=...&seq=...`.
 * `encodeURIComponent` encodes every query delimiter (`&`, `=`, `?`, `#`, `+`,
 * `/`, `%`, spaces) so a Session id carrying special characters round-trips
 * through `URLSearchParams`. Returns '' for an empty Session id or a sequence
 * that is not a non-negative safe integer; callers must not fetch that path.
 */
export function workspaceChangesSummaryPath(sessionId: string, seq: number): string {
  if (typeof sessionId !== 'string' || sessionId.length === 0 || !isCoordinate(seq)) {
    return '';
  }
  return '/api/changes.summary?sessionId=' + encodeURIComponent(sessionId) + '&seq=' + String(seq);
}

/**
 * Comparison route coordinates:
 * `/api/changes.diff?sessionId=...&seq=...&index=...`. `index` is the file's
 * original index in the summary's `files` array. Returns '' for an empty
 * Session id or non-coordinate `seq`/`index`; callers must not fetch that path.
 */
export function workspaceChangesDiffPath(sessionId: string, seq: number, index: number): string {
  if (typeof sessionId !== 'string' || sessionId.length === 0 || !isCoordinate(seq) || !isCoordinate(index)) {
    return '';
  }
  return '/api/changes.diff?sessionId=' + encodeURIComponent(sessionId) + '&seq=' + String(seq)
    + '&index=' + String(index);
}

/** Whether a card produces a visible conversation row. */
export function isWorkspaceChangeCardVisible(card: WorkspaceChangeCard | null | undefined): boolean {
  if (card === null || card === undefined) {
    return false;
  }
  if (card.status === 'loading' || card.status === 'error') {
    return true;
  }
  if (card.status !== 'ready') {
    return false;
  }
  // rc4 Deliverables.tsx: the card renders only while the summary lists a file.
  return card.summary !== undefined && card.summary !== null && card.summary.files.length > 0;
}

/** Basename of a slash- or backslash-separated path. */
export function workspaceFileBasename(path: string): string {
  let cut: number = -1;
  for (let index = path.length - 1; index >= 0; index--) {
    const ch: string = path.charAt(index);
    if (ch === '/' || ch === '\\') {
      cut = index;
      break;
    }
  }
  return cut >= 0 ? path.substring(cut + 1) : path;
}

/**
 * The single file a summary describes when it is exactly one file (`total === 1`
 * and one listed file), matching rc4's `total === 1 ? files[0] : undefined`.
 */
export function workspaceChangeSingleFile(summary: WorkspaceChangesSummary | null | undefined): WorkspaceChangedFile | null {
  if (summary === null || summary === undefined) {
    return null;
  }
  if (summary.total === 1 && summary.files.length === 1) {
    return summary.files[0];
  }
  return null;
}

/** Complete changed-file count (`total`, including files omitted by the cap). */
export function workspaceChangedFileCount(summary: WorkspaceChangesSummary): number {
  return summary.total;
}

/**
 * Group thousands in a line count the way the rc4 card does (`1,234`). Pure
 * string formatting (no `Intl`), so it behaves identically under ArkTS and
 * Node. Non-finite values read as `0`; display-only negatives keep their sign.
 */
export function formatChangeCount(value: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '0';
  }
  const negative: boolean = value < 0;
  const digits: string = String(Math.abs(Math.trunc(value)));
  let grouped: string = '';
  for (let index = 0; index < digits.length; index++) {
    if (index > 0 && (digits.length - index) % 3 === 0) {
      grouped += ',';
    }
    grouped += digits.charAt(index);
  }
  return negative ? '-' + grouped : grouped;
}

/** `+{count}` with grouped thousands, e.g. `+1,234`. */
export function addedCountLabel(count: number): string {
  return '+' + formatChangeCount(count);
}

/** `-{count}` with grouped thousands, e.g. `-12`. */
export function deletedCountLabel(count: number): string {
  return '-' + formatChangeCount(count);
}

/**
 * Card headline: `已编辑 N 个文件`, or `已编辑 <basename>` when the summary is
 * exactly one file; loading and error states carry their own copy; `missing`
 * has no title because it never renders.
 */
export function workspaceChangeTitle(card: WorkspaceChangeCard | null | undefined): string {
  if (card === null || card === undefined) {
    return '';
  }
  if (card.status === 'loading') {
    return '正在读取本轮改动…';
  }
  if (card.status === 'error') {
    return '无法读取本轮改动';
  }
  if (card.status !== 'ready' || card.summary === undefined || card.summary === null) {
    return '';
  }
  const single: WorkspaceChangedFile | null = workspaceChangeSingleFile(card.summary);
  if (single !== null) {
    return '已编辑 ' + workspaceFileBasename(single.path);
  }
  return '已编辑 ' + String(card.summary.total) + ' 个文件';
}

/**
 * Plain-text body of a card (also used by copy-all / accessibility): one
 * `display  +added -deleted` line per listed file, with a binary/oversized
 * label in place of the counts and a trailing note when the Host capped the
 * list. Loading/error/missing states carry their own copy; nothing is invented
 * for a missing summary.
 */
export function workspaceChangeText(card: WorkspaceChangeCard | null | undefined): string {
  if (card === null || card === undefined) {
    return '';
  }
  if (card.status === 'loading') {
    return '正在读取本轮改动…';
  }
  if (card.status === 'error') {
    const detail: string = card.error === undefined || card.error === null ? '' : card.error.trim();
    return detail.length > 0 ? '无法读取本轮改动：' + detail : '无法读取本轮改动';
  }
  if (card.status !== 'ready' || card.summary === undefined || card.summary === null) {
    return '';
  }
  const summary: WorkspaceChangesSummary = card.summary;
  const lines: string[] = [];
  for (let index = 0; index < summary.files.length; index++) {
    const file: WorkspaceChangedFile = summary.files[index];
    let counts: string = '';
    if (file.binary === true) {
      counts = '（二进制）';
    } else if (file.oversized === true) {
      counts = '（过大）';
    } else {
      counts = addedCountLabel(file.added) + ' ' + deletedCountLabel(file.deleted);
    }
    lines.push(file.display + '  ' + counts);
  }
  if (summary.total > summary.files.length) {
    lines.push('… 另有 ' + String(summary.total - summary.files.length) + ' 个文件');
  }
  return lines.join('\n');
}

/** Build the `kind: 'changes'` conversation row that carries one card. */
function makeChangeItem(card: WorkspaceChangeCard): ConversationItem {
  return {
    key: 'changes-' + String(card.seq) + '-' + card.status,
    kind: 'changes',
    seq: card.seq,
    endSeq: card.seq,
    title: workspaceChangeTitle(card),
    text: workspaceChangeText(card),
    detail: card.status === 'error' && card.error !== undefined ? card.error : '',
    tone: 'changes',
    streaming: false,
    tool: null,
    changes: card,
  };
}

/** Session + turn identity used to keep only the latest card of each turn. */
function changeCardTurnKey(card: WorkspaceChangeCard): string {
  return card.sessionId + '\u0000' + String(card.turn);
}

/**
 * Place the changed-files cards into the conversation items in seq order.
 *
 * The input items are not mutated: any previous `kind: 'changes'` rows are
 * stripped first (so re-merging after a card state change is idempotent), then
 * each visible card becomes one row immediately before the first item whose
 * `seq` is greater, or is appended when its event is newer than every item.
 *
 * Selection mirrors the rc4 turn-tail model:
 *  - `missing` cards and `ready` cards without a listed file render nothing;
 *  - a later card for the same Session + turn replaces an earlier one (highest
 *    `seq` wins; for the same `seq` the last entry in `cards` wins, so a caller
 *    may pass a stale `loading` card followed by its `ready`/`error` update);
 *  - `loading` and `error` cards do render, in place of the turn they belong to.
 *
 * The new row's key is `changes-<seq>-<status>`, so a status transition
 * produces a new ForEach row (the card receives the fresh state) while a
 * settled card keeps a stable key. Counts on ConversationModel are untouched;
 * the row is an ordinary non-process row for both grouping functions.
 */
export function mergeChangeCardsIntoItems(
  items: ConversationItem[],
  cards: WorkspaceChangeCard[],
): ConversationItem[] {
  const base: ConversationItem[] = [];
  if (Array.isArray(items)) {
    for (let index = 0; index < items.length; index++) {
      const item: ConversationItem = items[index];
      if (item !== null && item !== undefined && item.kind !== 'changes') {
        base.push(item);
      }
    }
  }
  if (!Array.isArray(cards) || cards.length === 0) {
    return base;
  }
  // Per turn keep the newest seq; equal seq keeps the last entry in `cards`.
  const latestByTurn: Map<string, WorkspaceChangeCard> = new Map<string, WorkspaceChangeCard>();
  for (let index = 0; index < cards.length; index++) {
    const card: WorkspaceChangeCard | null = cards[index];
    if (card === null || card === undefined || !isCoordinate(card.seq) || !isCoordinate(card.turn)) {
      continue;
    }
    const turnKey: string = changeCardTurnKey(card);
    const existing: WorkspaceChangeCard | undefined = latestByTurn.get(turnKey);
    if (existing === undefined || card.seq >= existing.seq) {
      latestByTurn.set(turnKey, card);
    }
  }
  const selected: WorkspaceChangeCard[] = [];
  latestByTurn.forEach((card: WorkspaceChangeCard) => {
    if (isWorkspaceChangeCardVisible(card)) {
      selected.push(card);
    }
  });
  selected.sort((left: WorkspaceChangeCard, right: WorkspaceChangeCard): number => left.seq - right.seq);
  if (selected.length === 0) {
    return base;
  }
  const merged: ConversationItem[] = [];
  let nextCard: number = 0;
  for (let index = 0; index < base.length; index++) {
    const item: ConversationItem = base[index];
    while (nextCard < selected.length && selected[nextCard].seq < item.seq) {
      merged.push(makeChangeItem(selected[nextCard]));
      nextCard += 1;
    }
    merged.push(item);
  }
  while (nextCard < selected.length) {
    merged.push(makeChangeItem(selected[nextCard]));
    nextCard += 1;
  }
  return merged;
}

/** `'add'` for `+`, `'del'` for `-`, `'ctx'` for a context line or anything else. */
export type DiffLineTone = 'add' | 'del' | 'ctx';

/**
 * Tone of one served hunk line. Only the first character matters: `+` is an
 * addition, `-` a deletion, a space (or any unexpected value) is context, so a
 * malformed line is never highlighted as an edit.
 */
export function diffLineTone(line: string): DiffLineTone {
  if (line.length > 0 && line.charAt(0) === '+') {
    return 'add';
  }
  if (line.length > 0 && line.charAt(0) === '-') {
    return 'del';
  }
  return 'ctx';
}

/**
 * Display text of a hunk line: the leading `+`, `-` or space tone marker is
 * stripped (the UI draws its own sign/gutter). Anything without a tone marker
 * is returned unchanged.
 */
export function diffLineText(line: string): string {
  if (line.length > 0 && (line.charAt(0) === '+' || line.charAt(0) === '-' || line.charAt(0) === ' ')) {
    return line.substring(1);
  }
  return line;
}

/** Unified-diff hunk header, e.g. `@@ -12,3 +14,4 @@`. */
export function diffHunkHeader(hunk: WorkspaceDiffHunk): string {
  return '@@ -' + String(hunk.oldStart) + ',' + String(hunk.oldLines)
    + ' +' + String(hunk.newStart) + ',' + String(hunk.newLines) + ' @@';
}

/**
 * Headline for one comparison: the rc4 file-diff status copy. Text
 * comparisons name their lifecycle (created / deleted / unchanged / changed);
 * binary and oversized refusals explain why no lines can be shown.
 */
export function diffTitle(diff: WorkspaceFileDiff): string {
  if (diff.kind === 'binary') {
    return '二进制文件，无法显示改动';
  }
  if (diff.kind === 'oversized') {
    return '文件过大，无法显示改动';
  }
  if (diff.before === false) {
    return '本轮新建的文件';
  }
  if (diff.after === false) {
    return '本轮删除的文件';
  }
  if (diff.hunks !== undefined && diff.hunks.length === 0) {
    return '两侧内容相同';
  }
  return '本轮改动';
}

/**
 * The one-line metadata note rc4 shows above a text comparison: created,
 * deleted, unchanged, or '' when there are hunks to draw. Refusals return ''.
 */
export function diffNote(diff: WorkspaceFileDiff): string {
  if (diff.kind !== 'text') {
    return '';
  }
  if (diff.before === false) {
    return '本轮新建的文件';
  }
  if (diff.after === false) {
    return '本轮删除的文件';
  }
  if (diff.hunks !== undefined && diff.hunks.length === 0) {
    return '两侧内容相同';
  }
  return '';
}

/** Warning shown when a timed-out comparison degraded to whole-file replacement. */
export function diffCoarseNote(diff: WorkspaceFileDiff): string {
  return diff.kind === 'text' && diff.coarse === true ? '逐行对比超时，按整个文件替换显示' : '';
}
