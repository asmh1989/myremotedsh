/**
 * Pure wire helpers for DSH's typed terminal Remote (DSH 0.4.0-rc.4
 * `dsh-api-terminal-controller`).
 *
 * This module validates and normalizes the terminal attach stream's `value`
 * frames and builds the exact argument objects for the terminal RPCs. It has
 * no transport or UI dependency and never throws: malformed data is reported
 * as `null` so the caller can ignore the frame / show a protocol error.
 *
 * Wire reference (rc4 `dsh-api-terminal-controller`):
 *
 *   terminal/environment        args {agentId}                 -> TerminalEnvironment
 *   terminal/shells             args {agentId}                 -> TerminalShell[]
 *   terminal/list               args {sessionId}               -> TerminalInfo[]
 *   terminal/watch (stream)     args {sessionId}               -> TerminalInfo[]
 *   terminal/create             args {agentId, request:{id,cols,rows,shellPath?}} -> TerminalInfo
 *   terminal/attach (stream)    args {agentId, id}             -> TerminalFrame values
 *   terminal/retain (stream)    args {sessionId, id}           -> {type:'retained'}
 *   terminal/rename             args {agentId, id, title}      -> void
 *   terminal/inspectActivity    args {agentId, id}             -> 'idle'|'busy'|'unknown'
 *   terminal/handBack           args {agentId, id, confirmed}  -> outcome
 *   terminal/close              args {agentId, id}             -> void
 *   terminal/readScreen         args {agentId, id, request:{offset,count,maxBytes}} -> TerminalScreenPage
 *
 * Attach uplink values (what the client sends on the mux stream):
 *   {type:'write', sequence, data, typed?}
 *   {type:'resize', sequence, cols, rows}
 *
 * Every attach begins with a `snapshot` frame; `output` frames follow with
 * consecutive sequence numbers; `state` and `ack` frames are interleaved:
 *   {type:'snapshot', sequence, screen, info, writable, inputWindow?}
 *   {type:'output', sequence, data}
 *   {type:'state', info, writable}
 *   {type:'ack', sequence, refusal?: 'read-only' | 'not-running'}
 *
 * `snapshot.inputWindow` is the mux carrier's complete-frame inbox capacity
 * (`{maxBytes, frameOverheadBytes}`); it is absent on carriers without an
 * inbox limit and is normalized to `null` here.
 */

/** Host-side lifecycle state of one terminal. */
export type TerminalLifecycleState = 'running' | 'exited' | 'failed';

/** Party that created a terminal or currently owns its input. */
export type TerminalParty = 'user' | 'agent';

/** Sandbox mode recorded on agent terminals (user terminals omit it). */
export type TerminalSandboxMode = 'read-only' | 'workspace-write' | 'danger-full-access';

/** Why the Host refused an input/resize command (`ack.refusal`). */
export type TerminalRefusal = 'read-only' | 'not-running';

/** Executable shell verified by the Host's execution provider. */
export interface TerminalShell {
  readonly path: string;
  readonly name: string;
  readonly args: string[];
}

/** Normalized `WebTerminalInfo`; optional wire fields become ''/false. */
export interface TerminalInfo {
  readonly id: string;
  readonly title: string;
  readonly shell: TerminalShell;
  readonly cwd: string;
  readonly cols: number;
  readonly rows: number;
  readonly state: TerminalLifecycleState;
  readonly exitCode: number | null;
  /** Empty string when the Host did not include an error message. */
  readonly error: string;
  readonly origin: TerminalParty;
  readonly control: TerminalParty;
  /** True only when the Host marks the terminal released by its Agent. */
  readonly agentReleased: boolean;
  /** Empty string when absent (user terminals). */
  readonly sandboxMode: string;
}

/** Normalized `TerminalEnvironment` value for the current Session directory. */
export interface TerminalEnvironment {
  readonly cwd: string;
  readonly maxInputBytes: number;
  readonly maxBufferedBytes: number;
  readonly maxCols: number;
  readonly maxRows: number;
  readonly scrollback: number;
}

/** Mux carrier frame capacity advertised on the opening snapshot. */
export interface TerminalInputWindow {
  readonly maxBytes: number;
  readonly frameOverheadBytes: number;
}

/** Opening screen baseline: always the first value of an attachment. */
export interface TerminalSnapshotFrame {
  readonly type: 'snapshot';
  readonly sequence: number;
  readonly screen: string;
  readonly info: TerminalInfo;
  readonly writable: boolean;
  /** Null when the Host omitted the carrier's `inputWindow`. */
  readonly inputWindow: TerminalInputWindow | null;
}

/** Incremental terminal output; `sequence` is the previous frame + 1. */
export interface TerminalOutputFrame {
  readonly type: 'output';
  readonly sequence: number;
  readonly data: string;
}

/** Published metadata or writability change; carries no sequence. */
export interface TerminalStateFrame {
  readonly type: 'state';
  readonly info: TerminalInfo;
  readonly writable: boolean;
}

/** Provider acceptance (or refusal) for one numbered input command. */
export interface TerminalAckFrame {
  readonly type: 'ack';
  readonly sequence: number;
  /** Null when the command was accepted; otherwise the refusal reason. */
  readonly refusal: TerminalRefusal | null;
}

/** One validated value from the terminal attach stream. */
export type TerminalFrame =
  | TerminalSnapshotFrame
  | TerminalOutputFrame
  | TerminalStateFrame
  | TerminalAckFrame;

/** `terminal/create` request payload (Host wire shape). */
export interface TerminalCreateRequest {
  readonly id: string;
  readonly cols: number;
  readonly rows: number;
  /** Omitted when the caller does not select a discovered shell. */
  readonly shellPath?: string;
}

/** `terminal/create` wire args. */
export interface TerminalCreateArgs {
  readonly agentId: string;
  readonly request: TerminalCreateRequest;
}

/** Args for Session-scoped terminal reads (`environment`, `shells`). */
export interface TerminalSessionArgs {
  readonly agentId: string;
}

/** `terminal/attach`, `terminal/close` and `terminal/inspectActivity` args. */
export interface TerminalAttachArgs {
  readonly agentId: string;
  readonly id: string;
}

/** `terminal/list`, `terminal/watch` args (exact wire key is `sessionId`). */
export interface TerminalListArgs {
  readonly sessionId: string;
}

/** `terminal/retain` args. */
export interface TerminalRetainArgs {
  readonly sessionId: string;
  readonly id: string;
}

/** `terminal/rename` args. */
export interface TerminalRenameArgs {
  readonly agentId: string;
  readonly id: string;
  readonly title: string;
}

/** `terminal/handBack` args. */
export interface TerminalHandBackArgs {
  readonly agentId: string;
  readonly id: string;
  readonly confirmed: boolean;
}

/** `terminal/readScreen` request payload. */
export interface TerminalScreenRequest {
  readonly offset: number;
  readonly count: number;
  readonly maxBytes: number;
}

/** `terminal/readScreen` args. */
export interface TerminalReadScreenArgs {
  readonly agentId: string;
  readonly id: string;
  readonly request: TerminalScreenRequest;
}

/** Client -> Host `write` uplink command. `sequence` starts at 1. */
export interface TerminalInputWrite {
  readonly type: 'write';
  readonly sequence: number;
  readonly data: string;
  /** True only for a person's keyboard/paste/IME input; omitted otherwise. */
  readonly typed?: boolean;
}

/** Client -> Host `resize` uplink command. `sequence` shares the write counter. */
export interface TerminalInputResize {
  readonly type: 'resize';
  readonly sequence: number;
  readonly cols: number;
  readonly rows: number;
}

/** One client input command carried by a mux `item` value. */
export type TerminalInput = TerminalInputWrite | TerminalInputResize;

/** Host `terminal/readScreen` page (text with control sequences applied). */
export interface TerminalScreenPage {
  readonly text: string;
  readonly totalLines: number;
  readonly lineBegin: number;
  readonly lineEnd: number;
  readonly truncated: boolean;
}

/** Host id rule from `terminal/create`: 1-128 word characters or hyphens. */
const TERMINAL_ID_PATTERN: RegExp = /^[A-Za-z0-9_-]{1,128}$/;

/** Whether `id` is an id the Host accepts for `terminal/create`. */
export function isValidTerminalId(id: string): boolean {
  return typeof id === 'string' && TERMINAL_ID_PATTERN.test(id);
}

function isRecord(value: Object | null | undefined): boolean {
  return value !== undefined && value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: string | undefined | null): boolean {
  return typeof value === 'string' && value.length > 0;
}

function isSafeInteger(value: number | undefined | null): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function isPositiveInteger(value: number | undefined | null): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeInteger(value: number | undefined | null): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isLifecycleState(value: string | undefined): boolean {
  return value === 'running' || value === 'exited' || value === 'failed';
}

function isParty(value: string | undefined): boolean {
  return value === 'user' || value === 'agent';
}

function isSandboxMode(value: string | undefined): boolean {
  return value === 'read-only' || value === 'workspace-write' || value === 'danger-full-access';
}

function isRefusal(value: string | undefined): boolean {
  return value === 'read-only' || value === 'not-running';
}

// ---------------------------------------------------------------------------
// DTO shapes. Every field is optional because they come from JSON.parse.
// Parsers check each required field explicitly; unknown extra fields are
// ignored, and malformed values are rejected instead of guessed.
// ---------------------------------------------------------------------------

interface TerminalShellDto {
  path?: string;
  name?: string;
  args?: Object[];
}

interface TerminalInfoDto {
  id?: string;
  title?: string;
  shell?: Object | null;
  cwd?: string;
  cols?: number;
  rows?: number;
  state?: string;
  exitCode?: number | null;
  error?: string;
  origin?: string;
  control?: string;
  agentReleased?: boolean;
  sandboxMode?: string;
}

interface TerminalEnvironmentDto {
  cwd?: string;
  maxInputBytes?: number;
  maxBufferedBytes?: number;
  maxCols?: number;
  maxRows?: number;
  scrollback?: number;
}

interface TerminalInputWindowDto {
  maxBytes?: number;
  frameOverheadBytes?: number;
}

interface TerminalFrameDto {
  type?: string;
  sequence?: number;
  screen?: string;
  info?: Object | null;
  writable?: boolean;
  inputWindow?: Object | null;
  data?: string;
  refusal?: string | null;
}

interface TerminalScreenPageDto {
  text?: string;
  totalLines?: number;
  lineBegin?: number;
  lineEnd?: number;
  truncated?: boolean;
}

// ---------------------------------------------------------------------------
// Parsers
// ---------------------------------------------------------------------------

/** Validate one `TerminalShell` object. Returns null for anything malformed. */
export function parseTerminalShell(raw: Object | null): TerminalShell | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: TerminalShellDto = raw as TerminalShellDto;
  if (!isNonEmptyString(dto.path) || typeof dto.name !== 'string' || !Array.isArray(dto.args)) {
    return null;
  }
  const rows: Object[] = dto.args as Object[];
  const args: string[] = [];
  for (let index = 0; index < rows.length; index++) {
    const item: Object = rows[index];
    if (typeof item !== 'string') {
      return null;
    }
    args.push(item);
  }
  return { path: dto.path as string, name: dto.name, args: args };
}

/**
 * Validate and normalize one `WebTerminalInfo` (from `terminal/create`,
 * `terminal/list`, or a snapshot/state frame). Returns null when a required
 * field is missing or mistyped, or when an optional field has the wrong type.
 */
export function parseTerminalInfo(raw: Object | null): TerminalInfo | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: TerminalInfoDto = raw as TerminalInfoDto;
  if (!isNonEmptyString(dto.id) || typeof dto.title !== 'string' || typeof dto.cwd !== 'string') {
    return null;
  }
  const shell: TerminalShell | null = parseTerminalShell(dto.shell === undefined ? null : dto.shell as Object);
  if (shell === null) {
    return null;
  }
  if (!isPositiveInteger(dto.cols) || !isPositiveInteger(dto.rows)) {
    return null;
  }
  if (typeof dto.state !== 'string' || !isLifecycleState(dto.state)) {
    return null;
  }
  if (dto.exitCode !== undefined && dto.exitCode !== null && !isSafeInteger(dto.exitCode)) {
    return null;
  }
  if (dto.error !== undefined && typeof dto.error !== 'string') {
    return null;
  }
  if (typeof dto.origin !== 'string' || !isParty(dto.origin)) {
    return null;
  }
  if (typeof dto.control !== 'string' || !isParty(dto.control)) {
    return null;
  }
  if (dto.agentReleased !== undefined && typeof dto.agentReleased !== 'boolean') {
    return null;
  }
  if (dto.sandboxMode !== undefined && (typeof dto.sandboxMode !== 'string' || !isSandboxMode(dto.sandboxMode))) {
    return null;
  }
  return {
    id: dto.id as string,
    title: dto.title,
    shell: shell,
    cwd: dto.cwd,
    cols: dto.cols as number,
    rows: dto.rows as number,
    state: dto.state as TerminalLifecycleState,
    exitCode: dto.exitCode === undefined ? null : dto.exitCode,
    error: typeof dto.error === 'string' ? dto.error : '',
    origin: dto.origin as TerminalParty,
    control: dto.control as TerminalParty,
    agentReleased: dto.agentReleased === true,
    sandboxMode: typeof dto.sandboxMode === 'string' ? dto.sandboxMode : '',
  };
}

/** Validate the `terminal/environment` value; null when any field is invalid. */
export function parseTerminalEnvironment(raw: Object | null): TerminalEnvironment | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: TerminalEnvironmentDto = raw as TerminalEnvironmentDto;
  if (typeof dto.cwd !== 'string') {
    return null;
  }
  if (!isPositiveInteger(dto.maxInputBytes) || !isNonNegativeInteger(dto.maxBufferedBytes)) {
    return null;
  }
  if (!isPositiveInteger(dto.maxCols) || !isPositiveInteger(dto.maxRows)) {
    return null;
  }
  if (dto.maxCols as number < 2) {
    return null;
  }
  if (!isNonNegativeInteger(dto.scrollback)) {
    return null;
  }
  return {
    cwd: dto.cwd,
    maxInputBytes: dto.maxInputBytes as number,
    maxBufferedBytes: dto.maxBufferedBytes as number,
    maxCols: dto.maxCols as number,
    maxRows: dto.maxRows as number,
    scrollback: dto.scrollback as number,
  };
}

/** Validate the `terminal/shells` list; null when the array or any row is bad. */
export function parseTerminalShells(raw: Object | null): TerminalShell[] | null {
  if (raw === null || raw === undefined || !Array.isArray(raw)) {
    return null;
  }
  const rows: Object[] = raw as Object[];
  const out: TerminalShell[] = [];
  for (let index = 0; index < rows.length; index++) {
    const shell: TerminalShell | null = parseTerminalShell(rows[index]);
    if (shell === null) {
      return null;
    }
    out.push(shell);
  }
  return out;
}

/** Validate the `terminal/list` value; null when the array or any row is bad. */
export function parseTerminalList(raw: Object | null): TerminalInfo[] | null {
  if (raw === null || raw === undefined || !Array.isArray(raw)) {
    return null;
  }
  const rows: Object[] = raw as Object[];
  const out: TerminalInfo[] = [];
  for (let index = 0; index < rows.length; index++) {
    const info: TerminalInfo | null = parseTerminalInfo(rows[index]);
    if (info === null) {
      return null;
    }
    out.push(info);
  }
  return out;
}

/** Validate the optional `snapshot.inputWindow`; null when absent or invalid. */
export function parseTerminalInputWindow(raw: Object | null | undefined): TerminalInputWindow | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (!isRecord(raw)) {
    return null;
  }
  const dto: TerminalInputWindowDto = raw as TerminalInputWindowDto;
  if (!isPositiveInteger(dto.maxBytes) || !isNonNegativeInteger(dto.frameOverheadBytes)) {
    return null;
  }
  return {
    maxBytes: dto.maxBytes as number,
    frameOverheadBytes: dto.frameOverheadBytes as number,
  };
}

/**
 * Validate one value from the terminal attach stream and normalize it.
 *
 * - `snapshot`: `sequence` (safe integer >= 0), `screen` (string), `writable`
 *   (boolean), `info` (valid TerminalInfo) and, when present, `inputWindow`
 *   (`{maxBytes, frameOverheadBytes}`) are required/checked.
 * - `output`: `sequence` (positive safe integer) and `data` (string) are
 *   required. Output sequences start after the snapshot's sequence, so the
 *   first output is at least 1.
 * - `state`: `info` (valid TerminalInfo) and `writable` (boolean) are required.
 * - `ack`: `sequence` (positive safe integer; commands start at 1) is
 *   required; `refusal` may be absent or null (accepted) or exactly
 *   `'read-only'` / `'not-running'`.
 *
 * Returns null for any other type or malformed frame. Sequence continuity and
 * acknowledgement ordering are attachment state, not frame validity: the
 * caller tracks those against its own attach generation.
 */
export function parseTerminalFrame(raw: Object | null): TerminalFrame | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: TerminalFrameDto = raw as TerminalFrameDto;
  if (typeof dto.type !== 'string') {
    return null;
  }
  if (dto.type === 'snapshot') {
    if (!isNonNegativeInteger(dto.sequence) || typeof dto.screen !== 'string'
      || typeof dto.writable !== 'boolean' || !isRecord(dto.info)) {
      return null;
    }
    const info: TerminalInfo | null = parseTerminalInfo(dto.info as Object);
    if (info === null) {
      return null;
    }
    let inputWindow: TerminalInputWindow | null = null;
    if (dto.inputWindow !== undefined && dto.inputWindow !== null) {
      inputWindow = parseTerminalInputWindow(dto.inputWindow as Object);
      if (inputWindow === null) {
        return null;
      }
    }
    return {
      type: 'snapshot',
      sequence: dto.sequence as number,
      screen: dto.screen,
      info: info,
      writable: dto.writable,
      inputWindow: inputWindow,
    };
  }
  if (dto.type === 'output') {
    if (!isPositiveInteger(dto.sequence) || typeof dto.data !== 'string') {
      return null;
    }
    return { type: 'output', sequence: dto.sequence as number, data: dto.data };
  }
  if (dto.type === 'state') {
    if (!isRecord(dto.info) || typeof dto.writable !== 'boolean') {
      return null;
    }
    const info: TerminalInfo | null = parseTerminalInfo(dto.info as Object);
    if (info === null) {
      return null;
    }
    return { type: 'state', info: info, writable: dto.writable };
  }
  if (dto.type === 'ack') {
    if (!isPositiveInteger(dto.sequence)) {
      return null;
    }
    if (dto.refusal === undefined || dto.refusal === null) {
      return { type: 'ack', sequence: dto.sequence as number, refusal: null };
    }
    if (typeof dto.refusal !== 'string' || !isRefusal(dto.refusal)) {
      return null;
    }
    return { type: 'ack', sequence: dto.sequence as number, refusal: dto.refusal as TerminalRefusal };
  }
  return null;
}

/** Validate the `terminal/readScreen` result page. */
export function parseTerminalScreenPage(raw: Object | null): TerminalScreenPage | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: TerminalScreenPageDto = raw as TerminalScreenPageDto;
  if (typeof dto.text !== 'string' || !isNonNegativeInteger(dto.totalLines)
    || !isNonNegativeInteger(dto.lineBegin) || !isNonNegativeInteger(dto.lineEnd)
    || typeof dto.truncated !== 'boolean') {
    return null;
  }
  if ((dto.lineBegin as number) > (dto.lineEnd as number) || (dto.lineEnd as number) > (dto.totalLines as number)) {
    return null;
  }
  return {
    text: dto.text,
    totalLines: dto.totalLines as number,
    lineBegin: dto.lineBegin as number,
    lineEnd: dto.lineEnd as number,
    truncated: dto.truncated,
  };
}

/** Whether a parsed info value can accept input right now. */
export function terminalInfoWritable(info: TerminalInfo, writable: boolean): boolean {
  return writable && info.state === 'running';
}

/** Whether an `ack` refusal permanently disables input for the attachment. */
export function terminalRefusalDisablesInput(refusal: TerminalRefusal | null): boolean {
  return refusal === 'read-only' || refusal === 'not-running';
}

// ---------------------------------------------------------------------------
// Argument builders
// ---------------------------------------------------------------------------

/** Floor a finite number to an integer >= minimum, else return fallback. */
function floorAtLeast(value: number, fallback: number, minimum: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const floored: number = Math.floor(value);
  return floored < minimum ? fallback : floored;
}

/** Result shape of `normalizeTerminalDimensions`. */
export interface TerminalSizeLike {
  readonly cols: number;
  readonly rows: number;
}

/**
 * Clamp requested terminal dimensions to the minimum the Host accepts for
 * `terminal/create` and `terminal/resize`: cols >= 2, rows >= 1. Non-finite
 * values fall back to `fallback`. The Host still enforces its configured
 * maximums; callers should clamp to `TerminalEnvironment.maxCols/maxRows`.
 */
export function normalizeTerminalDimensions(cols: number, rows: number, fallbackCols: number = 80, fallbackRows: number = 24): TerminalSizeLike {
  let nextCols: number = fallbackCols;
  if (typeof cols === 'number' && Number.isFinite(cols)) {
    nextCols = Math.floor(cols);
  }
  let nextRows: number = fallbackRows;
  if (typeof rows === 'number' && Number.isFinite(rows)) {
    nextRows = Math.floor(rows);
  }
  if (nextCols < 2) {
    nextCols = 2;
  }
  if (nextRows < 1) {
    nextRows = 1;
  }
  return { cols: nextCols, rows: nextRows };
}

/**
 * Build exact `terminal/create` wire args:
 * `{agentId, request:{id, cols, rows, shellPath?}}`.
 *
 * Dimensions are clamped to cols >= 2 / rows >= 1. `shellPath` is trimmed and
 * omitted when empty/undefined; an explicit discovered path is kept verbatim
 * after trimming (inner spaces are preserved). `id` is not rewritten; use
 * `isValidTerminalId(id)` (or a UUID, which satisfies the Host rule) to
 * generate a valid identity.
 */
export function buildTerminalCreateArgs(
  sessionId: string,
  id: string,
  cols: number,
  rows: number,
  shellPath?: string,
): TerminalCreateArgs {
  const size: TerminalSizeLike = normalizeTerminalDimensions(cols, rows);
  let request: TerminalCreateRequest;
  if (typeof shellPath === 'string' && shellPath.trim().length > 0) {
    request = { id: id, cols: size.cols, rows: size.rows, shellPath: shellPath.trim() };
  } else {
    request = { id: id, cols: size.cols, rows: size.rows };
  }
  return { agentId: sessionId, request: request };
}

/** Build exact `terminal/attach` wire args: `{agentId, id}`. */
export function buildTerminalAttachArgs(sessionId: string, id: string): TerminalAttachArgs {
  return { agentId: sessionId, id: id };
}

/** Build `terminal/environment` / `terminal/shells` wire args `{agentId}`. */
export function buildTerminalSessionArgs(sessionId: string): TerminalSessionArgs {
  return { agentId: sessionId };
}

/** Build `terminal/list` / `terminal/watch` wire args `{sessionId}`. */
export function buildTerminalListArgs(sessionId: string): TerminalListArgs {
  return { sessionId: sessionId };
}

/** Build `terminal/retain` wire args `{sessionId, id}`. */
export function buildTerminalRetainArgs(sessionId: string, id: string): TerminalRetainArgs {
  return { sessionId: sessionId, id: id };
}

/** Build `terminal/close` / `terminal/inspectActivity` args `{agentId, id}`. */
export function buildTerminalCloseArgs(sessionId: string, id: string): TerminalAttachArgs {
  return { agentId: sessionId, id: id };
}

/** Build `terminal/rename` args `{agentId, id, title}` (title trimmed). */
export function buildTerminalRenameArgs(sessionId: string, id: string, title: string): TerminalRenameArgs {
  return { agentId: sessionId, id: id, title: typeof title === 'string' ? title.trim() : '' };
}

/** Build `terminal/handBack` args `{agentId, id, confirmed}`. */
export function buildTerminalHandBackArgs(sessionId: string, id: string, confirmed: boolean): TerminalHandBackArgs {
  return { agentId: sessionId, id: id, confirmed: confirmed === true };
}

/**
 * Build `terminal/readScreen` args
 * `{agentId, id, request:{offset, count, maxBytes}}` with non-negative
 * integers and a positive byte bound (default 64 KiB when invalid).
 */
export function buildTerminalReadScreenArgs(
  sessionId: string,
  id: string,
  offset: number,
  count: number,
  maxBytes: number,
): TerminalReadScreenArgs {
  const safeOffset: number = floorAtLeast(offset, 0, 0);
  const safeCount: number = floorAtLeast(count, 1, 1);
  const safeMaxBytes: number = floorAtLeast(maxBytes, 65536, 1);
  return {
    agentId: sessionId,
    id: id,
    request: { offset: safeOffset, count: safeCount, maxBytes: safeMaxBytes },
  };
}

/**
 * Build one `write` uplink value: `{type:'write', sequence, data}` plus
 * `typed: true` when `typed === true`. `sequence` must be the attachment's
 * next consecutive command number starting at 1; the Host closes the stream
 * on a sequence gap. `data` is sent verbatim (may contain CR/LF/control bytes).
 */
export function buildTerminalInputWrite(sequence: number, data: string, typed?: boolean): TerminalInputWrite {
  if (typed === true) {
    return { type: 'write', sequence: sequence, data: data, typed: true };
  }
  return { type: 'write', sequence: sequence, data: data };
}

/**
 * Build one `resize` uplink value: `{type:'resize', sequence, cols, rows}`.
 * Dimensions are clamped to cols >= 2 / rows >= 1; `sequence` shares the
 * attachment's write counter.
 */
export function buildTerminalInputResize(sequence: number, cols: number, rows: number): TerminalInputResize {
  const size: TerminalSizeLike = normalizeTerminalDimensions(cols, rows);
  return { type: 'resize', sequence: sequence, cols: size.cols, rows: size.rows };
}

/**
 * Validate a locally built terminal uplink value before sending it on the mux
 * `item` frame. Returns '' when valid, otherwise a short diagnostic. This is
 * a client-side guard only: the Host still checks the sequence against the
 * attachment (`sequence` is consecutive from 1) and enforces input limits.
 */
export function terminalInputProblem(input: TerminalInput): string {
  if (input === null || input === undefined || typeof input !== 'object') {
    return 'input is not an object';
  }
  if (!isPositiveInteger(input.sequence)) {
    return 'sequence must be a positive integer';
  }
  if (input.type === 'write') {
    return typeof input.data === 'string' ? '' : 'write data must be a string';
  }
  if (input.type === 'resize') {
    if (!isPositiveInteger(input.cols) || !isPositiveInteger(input.rows)) {
      return 'resize dimensions must be positive integers';
    }
    return '';
  }
  return 'unknown input type';
}
