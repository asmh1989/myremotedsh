/**
 * Pure wire model for DSH 0.3.0-rc.3 live streams (P0-05).
 *
 * Sources:
 *  - docs/native-contracts.md §3 (remote.mux frames), §4.4 (session/follow),
 *    §4.6 (session/observeState), §4.7 (session/control), §4.9 (session/cancel)
 *  - dsh-api-session-controller/src/types.ts (SessionFollowFrame / SessionControlFrame)
 *  - dsh-api-gateway/src/stream-protocol.ts (mux frames; see core/protocol/mux.ts)
 *
 * This module validates `item` values for the two logical streams used by the
 * native P0-05 self-check and reduces them without any Web/DOM dependency:
 *   - session/follow:  snapshot -> event* (strict seq continuation) -> assistant-stream*
 *   - session/control: baseline -> projection*
 *
 * It is intentionally tolerant of unknown value types (counted, never guessed)
 * and rejects malformed known values without mutating the previous state.
 */

// Type-only import: erased at runtime, so the Node unit tests can load this
// module directly (ArkTS resolves extensionless imports; Node does not).
// The record-envelope validation below mirrors
// history.ts#validateSessionEventRecord (kept local for the same reason).
import type { SessionEventRecord } from './history';

const STREAMED_TEXT_KEEP: number = 200000;

// ---------------------------------------------------------------------------
// session/follow value parsing
// ---------------------------------------------------------------------------

export interface FollowHeader {
  readonly version: number;
  readonly id: string;
  readonly createdAt: number;
  readonly cwd: string;
  readonly isSeeded: boolean;
  readonly agentPreset: string;
}

export interface FollowSnapshot {
  readonly cursor: number;
  readonly records: SessionEventRecord[];
  readonly hasMore: boolean;
  readonly header: FollowHeader;
  readonly asOfSeq: number;
  readonly title: string;
  readonly assistantRevision: number;
  readonly hasAssistantStream: boolean;
}

export interface AssistantStreamInfo {
  /** `start` | `chunk` | `end` | `unknown`. */
  readonly kind: string;
  readonly attemptId: string;
  readonly revision: number;
  readonly chunkType: string;
  readonly textDelta: string;
  readonly index: number;
  readonly endOutcome: string;
  readonly endSeq: number;
}

export interface FollowValueParsed {
  /** True when the value is structurally valid (an unknown kind is ok). */
  readonly ok: boolean;
  /** `snapshot` | `event` | `assistant-stream` | `unknown`. */
  readonly kind: string;
  readonly snapshot: FollowSnapshot | null;
  readonly event: SessionEventRecord | null;
  readonly assistant: AssistantStreamInfo | null;
  readonly problem: string;
}

interface FollowValueDto {
  type?: string;
  event?: Object | null;
  frame?: Object | null;
  header?: Object | null;
  projections?: Object | null;
  assistantStream?: Object | null;
}

interface SnapshotHeaderDto {
  version?: number;
  id?: string;
  createdAt?: number;
  cwd?: string;
  isSeeded?: boolean;
  agentPreset?: string;
}

interface SnapshotProjectionsDto {
  asOfSeq?: number;
  values?: Object | null;
}

interface SnapshotTitleDto {
  title?: string;
}

interface SnapshotAssistantBaselineDto {
  revision?: number;
}

interface AssistantFrameDto {
  type?: string;
  attemptId?: string;
  revision?: number;
  index?: number;
  chunk?: Object | null;
  outcome?: Object | null;
}

interface StreamChunkDto {
  type?: string;
  text?: string;
}

interface AssistantOutcomeDto {
  kind?: string;
  seq?: number;
}

function isObject(value: Object | null | undefined): boolean {
  return value !== undefined && value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSafeInt(value: number | undefined): boolean {
  return typeof value === 'number' && Number.isFinite(value) && Math.floor(value) === value
    && value >= -9007199254740991 && value <= 9007199254740991;
}

function invalidFollow(kind: string, problem: string): FollowValueParsed {
  return {
    ok: false,
    kind: kind,
    snapshot: null,
    event: null,
    assistant: null,
    problem: problem,
  };
}

interface RawStreamEventDto {
  type?: string;
  seq?: number;
  time?: number;
  data?: Object | null;
  ignorable?: boolean;
  surfaceOp?: Object | string;
  sourceEventSeqs?: number[];
}

interface RawEventRecordDto {
  type?: string;
  event?: RawStreamEventDto | undefined;
}

interface RawReplaceDto {
  op?: string;
  startSeq?: number;
  endSeq?: number;
}

/**
 * Validate one `{type:'event', event:{...}}` record with the same strict rules
 * as `session/events` (§5.1). Mirrors history.ts so the Node tests can import
 * this module without an extension resolver in the toolchain.
 */
function validateStreamEventRecord(raw: Object | null): SessionEventRecord | null {
  if (!isObject(raw)) {
    return null;
  }
  const row: RawEventRecordDto = raw as RawEventRecordDto;
  if (row.type !== 'event' || !isObject(row.event)) {
    return null;
  }
  const ev: RawStreamEventDto = row.event as RawStreamEventDto;
  if (typeof ev.type !== 'string' || ev.type.length === 0) {
    return null;
  }
  if (!isSafeInt(ev.seq) || (ev.seq as number) < 0) {
    return null;
  }
  if (!isSafeInt(ev.time)) {
    return null;
  }
  if (ev.data === undefined) {
    return null;
  }
  if (ev.ignorable !== undefined && ev.ignorable !== true) {
    return null;
  }
  let isAppend: boolean = false;
  let isReplace: boolean = false;
  if (ev.surfaceOp !== undefined) {
    if (ev.surfaceOp === 'append') {
      isAppend = true;
    } else if (isObject(ev.surfaceOp as Object)) {
      const replace: RawReplaceDto = ev.surfaceOp as RawReplaceDto;
      if (replace.op !== 'replace' || !isSafeInt(replace.startSeq) || !isSafeInt(replace.endSeq)) {
        return null;
      }
      isReplace = true;
    } else {
      return null;
    }
  }
  if (ev.sourceEventSeqs !== undefined) {
    if (!Array.isArray(ev.sourceEventSeqs)) {
      return null;
    }
    for (let s = 0; s < ev.sourceEventSeqs.length; s++) {
      if (!isSafeInt(ev.sourceEventSeqs[s])) {
        return null;
      }
    }
  }
  return {
    type: ev.type,
    seq: ev.seq as number,
    time: ev.time as number,
    ignorable: ev.ignorable === true,
    isAppendSurface: isAppend,
    isReplacementSurface: isReplace,
    data: ev.data === undefined ? null : (ev.data as Object | null),
  };
}

interface RawSnapshotPageDto {
  cursor?: number;
  records?: Object[];
  hasMore?: boolean;
}

/**
 * Validate the `cursor/records/hasMore` part of a follow snapshot: same
 * strictness as a session/events page (ascending seqs, valid record envelopes).
 */
function parseSnapshotPage(raw: Object): Object[] | null {
  const dto: RawSnapshotPageDto = raw as RawSnapshotPageDto;
  if (!isSafeInt(dto.cursor) || (dto.cursor as number) < -1) {
    return null;
  }
  if (typeof dto.hasMore !== 'boolean' || !Array.isArray(dto.records)) {
    return null;
  }
  const rows: Object[] = dto.records as Object[];
  const out: Object[] = [];
  let previousSeq: number = -1;
  for (let index = 0; index < rows.length; index++) {
    const record: SessionEventRecord | null = validateStreamEventRecord(rows[index]);
    if (record === null || record.seq <= previousSeq) {
      return null;
    }
    previousSeq = record.seq;
    out.push(record);
  }
  return out;
}

function parseSnapshotValue(raw: Object): FollowValueParsed {
  // A follow snapshot has the same cursor/records/hasMore shape as a
  // session/events page; the shared strict parser validates all records.
  const rawPage: Object[] | null = parseSnapshotPage(raw);
  if (rawPage === null) {
    return invalidFollow('snapshot', 'snapshot-page-invalid');
  }
  const records: SessionEventRecord[] = rawPage as SessionEventRecord[];
  const pageCursor: number = (raw as RawSnapshotPageDto).cursor as number;
  const pageHasMore: boolean = (raw as RawSnapshotPageDto).hasMore as boolean;
  const dto: FollowValueDto = raw as FollowValueDto;
  if (!isObject(dto.header)) {
    return invalidFollow('snapshot', 'snapshot-header-missing');
  }
  const header: SnapshotHeaderDto = dto.header as SnapshotHeaderDto;
  if (typeof header.id !== 'string' || header.id.length === 0
    || !isSafeInt(header.version) || !isSafeInt(header.createdAt)) {
    return invalidFollow('snapshot', 'snapshot-header-invalid');
  }
  const cwd: string = typeof header.cwd === 'string' ? header.cwd : '';
  const isSeeded: boolean = header.isSeeded === true;
  const agentPreset: string = typeof header.agentPreset === 'string' ? header.agentPreset : '';
  let asOfSeq: number = -1;
  let title: string = '';
  if (dto.projections !== undefined && dto.projections !== null) {
    if (!isObject(dto.projections)) {
      return invalidFollow('snapshot', 'snapshot-projections-invalid');
    }
    const projections: SnapshotProjectionsDto = dto.projections as SnapshotProjectionsDto;
    if (isSafeInt(projections.asOfSeq)) {
      asOfSeq = projections.asOfSeq as number;
    }
    if (isObject(projections.values)) {
      const values: SnapshotTitleDto = projections.values as SnapshotTitleDto;
      if (typeof values.title === 'string') {
        title = values.title;
      }
    }
  }
  let hasAssistantStream: boolean = false;
  let assistantRevision: number = 0;
  if (dto.assistantStream !== undefined && dto.assistantStream !== null) {
    if (!isObject(dto.assistantStream)) {
      return invalidFollow('snapshot', 'snapshot-assistant-stream-invalid');
    }
    const baseline: SnapshotAssistantBaselineDto =
      dto.assistantStream as SnapshotAssistantBaselineDto;
    if (!isSafeInt(baseline.revision)) {
      return invalidFollow('snapshot', 'snapshot-assistant-stream-invalid');
    }
    hasAssistantStream = true;
    assistantRevision = baseline.revision as number;
  }
  return {
    ok: true,
    kind: 'snapshot',
    snapshot: {
      cursor: pageCursor,
      records: records,
      hasMore: pageHasMore,
      header: {
        version: header.version as number,
        id: header.id,
        createdAt: header.createdAt as number,
        cwd: cwd,
        isSeeded: isSeeded,
        agentPreset: agentPreset,
      },
      asOfSeq: asOfSeq,
      title: title,
      assistantRevision: assistantRevision,
      hasAssistantStream: hasAssistantStream,
    },
    event: null,
    assistant: null,
    problem: '',
  };
}

function parseAssistantStreamValue(raw: Object): FollowValueParsed {
  const dto: FollowValueDto = raw as FollowValueDto;
  if (!isObject(dto.frame)) {
    return invalidFollow('assistant-stream', 'assistant-stream-frame-missing');
  }
  const frame: AssistantFrameDto = dto.frame as AssistantFrameDto;
  if (typeof frame.type !== 'string' || frame.type.length === 0) {
    return invalidFollow('assistant-stream', 'assistant-stream-frame-type-missing');
  }
  if (!isSafeInt(frame.revision)) {
    return invalidFollow('assistant-stream', 'assistant-stream-revision-invalid');
  }
  let kind: string = 'unknown';
  if (frame.type === 'start' || frame.type === 'chunk' || frame.type === 'end') {
    kind = frame.type;
  }
  let chunkType: string = '';
  let textDelta: string = '';
  if (isObject(frame.chunk)) {
    const chunk: StreamChunkDto = frame.chunk as StreamChunkDto;
    if (typeof chunk.type === 'string') {
      chunkType = chunk.type;
    }
    if (typeof chunk.text === 'string') {
      textDelta = chunk.text;
    }
  }
  let endOutcome: string = '';
  let endSeq: number = -1;
  if (isObject(frame.outcome)) {
    const outcome: AssistantOutcomeDto = frame.outcome as AssistantOutcomeDto;
    if (typeof outcome.kind === 'string') {
      endOutcome = outcome.kind;
    }
    if (isSafeInt(outcome.seq)) {
      endSeq = outcome.seq as number;
    }
  }
  return {
    ok: true,
    kind: 'assistant-stream',
    snapshot: null,
    event: null,
    assistant: {
      kind: kind,
      attemptId: typeof frame.attemptId === 'string' ? frame.attemptId : '',
      revision: frame.revision as number,
      chunkType: chunkType,
      textDelta: textDelta,
      index: isSafeInt(frame.index) ? frame.index as number : -1,
      endOutcome: endOutcome,
      endSeq: endSeq,
    },
    problem: '',
  };
}

/** Validate one `session/follow` item value. */
export function parseFollowValue(raw: Object | null): FollowValueParsed {
  if (!isObject(raw)) {
    return invalidFollow('unknown', 'follow-value-not-object');
  }
  const dto: FollowValueDto = raw as FollowValueDto;
  if (dto.type === 'snapshot') {
    return parseSnapshotValue(raw as Object);
  }
  if (dto.type === 'event') {
    // The event envelope is identical to one session/events record.
    const record: SessionEventRecord | null = validateStreamEventRecord(raw as Object);
    if (record === null) {
      return invalidFollow('event', 'follow-event-invalid');
    }
    return {
      ok: true,
      kind: 'event',
      snapshot: null,
      event: record,
      assistant: null,
      problem: '',
    };
  }
  if (dto.type === 'assistant-stream') {
    return parseAssistantStreamValue(raw as Object);
  }
  return {
    ok: true,
    kind: 'unknown',
    snapshot: null,
    event: null,
    assistant: null,
    problem: '',
  };
}

// ---------------------------------------------------------------------------
// session/follow stream reducer
// ---------------------------------------------------------------------------

export interface FollowStreamState {
  /** `opening` | `live` | `ended` | `error` | `cancelled` | `socket-lost`. */
  phase: string;
  cursor: number;
  hasMore: boolean;
  records: SessionEventRecord[];
  snapshotCursor: number;
  snapshotRecords: number;
  snapshotCount: number;
  headerId: string;
  headerCwd: string;
  title: string;
  eventFrames: number;
  appendedEvents: number;
  duplicateEvents: number;
  gapEvents: number;
  assistantFrames: number;
  assistantRevision: number;
  assistantRevisionGaps: number;
  assistantStartFrames: number;
  assistantChunkFrames: number;
  assistantEndFrames: number;
  assistantOutcome: string;
  textDeltaChars: number;
  streamedText: string;
  /** Reasoning-delta tail, kept separate so it never looks like answer text. */
  streamedReasoning: string;
  unknownValues: number;
  malformedValues: number;
  lastValueKind: string;
  lastSeq: number;
  lastTime: number;
  errorCode: string;
  errorMessage: string;
  errorDetails: string;
  endedBy: string;
  updatedAt: number;
}

export interface FollowApplyResult {
  readonly state: FollowStreamState;
  readonly ok: boolean;
  readonly problem: string;
}

export function createFollowState(): FollowStreamState {
  return {
    phase: 'opening',
    cursor: -1,
    hasMore: false,
    records: [],
    snapshotCursor: -1,
    snapshotRecords: 0,
    snapshotCount: 0,
    headerId: '',
    headerCwd: '',
    title: '',
    eventFrames: 0,
    appendedEvents: 0,
    duplicateEvents: 0,
    gapEvents: 0,
    assistantFrames: 0,
    assistantRevision: 0,
    assistantRevisionGaps: 0,
    assistantStartFrames: 0,
    assistantChunkFrames: 0,
    assistantEndFrames: 0,
    assistantOutcome: '',
    textDeltaChars: 0,
    streamedText: '',
    streamedReasoning: '',
    unknownValues: 0,
    malformedValues: 0,
    lastValueKind: '',
    lastSeq: -1,
    lastTime: 0,
    errorCode: '',
    errorMessage: '',
    errorDetails: '',
    endedBy: '',
    updatedAt: 0,
  };
}

function copyFollowState(state: FollowStreamState): FollowStreamState {
  return {
    phase: state.phase,
    cursor: state.cursor,
    hasMore: state.hasMore,
    records: state.records,
    snapshotCursor: state.snapshotCursor,
    snapshotRecords: state.snapshotRecords,
    snapshotCount: state.snapshotCount,
    headerId: state.headerId,
    headerCwd: state.headerCwd,
    title: state.title,
    eventFrames: state.eventFrames,
    appendedEvents: state.appendedEvents,
    duplicateEvents: state.duplicateEvents,
    gapEvents: state.gapEvents,
    assistantFrames: state.assistantFrames,
    assistantRevision: state.assistantRevision,
    assistantRevisionGaps: state.assistantRevisionGaps,
    assistantStartFrames: state.assistantStartFrames,
    assistantChunkFrames: state.assistantChunkFrames,
    assistantEndFrames: state.assistantEndFrames,
    assistantOutcome: state.assistantOutcome,
    textDeltaChars: state.textDeltaChars,
    streamedText: state.streamedText,
    streamedReasoning: state.streamedReasoning,
    unknownValues: state.unknownValues,
    malformedValues: state.malformedValues,
    lastValueKind: state.lastValueKind,
    lastSeq: state.lastSeq,
    lastTime: state.lastTime,
    errorCode: state.errorCode,
    errorMessage: state.errorMessage,
    errorDetails: state.errorDetails,
    endedBy: state.endedBy,
    updatedAt: state.updatedAt,
  };
}

/**
 * Apply one follow item value to the state. A snapshot replaces the window
 * (used on first open and after a reconnect); events continue strictly after
 * `cursor`; duplicates are ignored and counted; a gap is counted but the event
 * is kept so a later snapshot can heal the window without losing data.
 */
export function applyFollowValue(
  state: FollowStreamState,
  raw: Object | null,
  now: number,
): FollowApplyResult {
  const parsed: FollowValueParsed = parseFollowValue(raw);
  const next: FollowStreamState = copyFollowState(state);
  next.updatedAt = now;
  if (!parsed.ok) {
    next.malformedValues += 1;
    next.lastValueKind = 'malformed';
    return { state: next, ok: false, problem: parsed.problem };
  }
  if (parsed.kind === 'snapshot' && parsed.snapshot !== null) {
    const snapshot: FollowSnapshot = parsed.snapshot;
    next.phase = state.phase === 'opening' ? 'live' : state.phase;
    next.cursor = snapshot.cursor;
    next.hasMore = snapshot.hasMore;
    next.records = snapshot.records;
    next.snapshotCursor = snapshot.cursor;
    next.snapshotRecords = snapshot.records.length;
    next.snapshotCount = state.snapshotCount + 1;
    next.headerId = snapshot.header.id;
    next.headerCwd = snapshot.header.cwd;
    next.title = snapshot.title;
    next.assistantRevision = snapshot.assistantRevision;
    next.streamedText = '';
    next.streamedReasoning = '';
    next.lastValueKind = 'snapshot';
    next.lastSeq = snapshot.cursor;
    return { state: next, ok: true, problem: '' };
  }
  if (parsed.kind === 'event' && parsed.event !== null) {
    const record: SessionEventRecord = parsed.event;
    next.eventFrames += 1;
    next.lastValueKind = 'event';
    if (record.seq <= state.cursor) {
      next.duplicateEvents += 1;
      next.lastSeq = record.seq;
      return { state: next, ok: true, problem: '' };
    }
    if (record.seq !== state.cursor + 1) {
      next.gapEvents += 1;
    }
    const appended: SessionEventRecord[] = [];
    for (let index = 0; index < state.records.length; index++) {
      appended.push(state.records[index]);
    }
    appended.push(record);
    next.records = appended;
    next.cursor = record.seq;
    next.appendedEvents += 1;
    next.lastSeq = record.seq;
    next.lastTime = record.time;
    if (state.phase === 'opening' || state.phase === 'live') {
      next.phase = 'live';
    }
    return { state: next, ok: true, problem: '' };
  }
  if (parsed.kind === 'assistant-stream' && parsed.assistant !== null) {
    const frame: AssistantStreamInfo = parsed.assistant;
    next.assistantFrames += 1;
    next.lastValueKind = 'assistant-stream';
    if (frame.revision === state.assistantRevision + 1) {
      next.assistantRevision = frame.revision;
    } else if (frame.revision > state.assistantRevision) {
      next.assistantRevisionGaps += 1;
      next.assistantRevision = frame.revision;
    }
    if (frame.kind === 'start') {
      next.assistantStartFrames += 1;
      // A new attempt starts a new assistant tail. Without clearing the old
      // tail, a second turn on the same follow connection would concatenate
      // the new answer onto the committed text of the previous turn.
      next.streamedText = '';
      next.streamedReasoning = '';
      next.assistantOutcome = '';
    } else if (frame.kind === 'chunk') {
      next.assistantChunkFrames += 1;
      if (frame.textDelta.length > 0) {
        next.textDeltaChars += frame.textDelta.length;
        if (frame.chunkType === 'reasoning-delta') {
          let reasoning: string = state.streamedReasoning + frame.textDelta;
          if (reasoning.length > STREAMED_TEXT_KEEP) {
            reasoning = reasoning.substring(reasoning.length - STREAMED_TEXT_KEEP);
          }
          next.streamedReasoning = reasoning;
        } else {
          let joined: string = state.streamedText + frame.textDelta;
          if (joined.length > STREAMED_TEXT_KEEP) {
            joined = joined.substring(joined.length - STREAMED_TEXT_KEEP);
          }
          next.streamedText = joined;
        }
      }
    } else if (frame.kind === 'end') {
      next.assistantEndFrames += 1;
      next.assistantOutcome = frame.endOutcome + (frame.endSeq >= 0 ? `@${frame.endSeq}` : '');
      next.lastSeq = frame.endSeq;
    }
    return { state: next, ok: true, problem: '' };
  }
  next.unknownValues += 1;
  next.lastValueKind = 'unknown';
  return { state: next, ok: true, problem: '' };
}

export function markFollowError(
  state: FollowStreamState,
  code: string,
  message: string,
  details: string,
  now: number,
): FollowStreamState {
  const next: FollowStreamState = copyFollowState(state);
  next.phase = 'error';
  next.errorCode = code;
  next.errorMessage = message;
  next.errorDetails = details;
  next.endedBy = 'error';
  next.updatedAt = now;
  return next;
}

export function markFollowEnded(state: FollowStreamState, now: number): FollowStreamState {
  if (state.phase === 'error' || state.phase === 'ended' || state.phase === 'cancelled') {
    return state;
  }
  const next: FollowStreamState = copyFollowState(state);
  next.phase = 'ended';
  next.endedBy = 'end';
  next.updatedAt = now;
  return next;
}

export function markFollowCancelled(state: FollowStreamState, now: number): FollowStreamState {
  const next: FollowStreamState = copyFollowState(state);
  next.phase = 'cancelled';
  next.endedBy = 'cancelled';
  next.updatedAt = now;
  return next;
}

export function markFollowSocketLost(state: FollowStreamState, now: number): FollowStreamState {
  if (state.phase !== 'opening' && state.phase !== 'live') {
    return state;
  }
  const next: FollowStreamState = copyFollowState(state);
  next.phase = 'socket-lost';
  next.endedBy = 'socket';
  next.updatedAt = now;
  return next;
}

// ---------------------------------------------------------------------------
// session/control value parsing + reducer
// ---------------------------------------------------------------------------

export interface ControlStreamState {
  /** `opening` | `live` | `ended` | `error` | `cancelled` | `socket-lost`. */
  phase: string;
  baselineFrames: number;
  baselineProjects: number;
  projectionFrames: number;
  projectionChanges: number;
  lastKeys: string;
  lastSeq: number;
  lastSessionId: string;
  unknownValues: number;
  malformedValues: number;
  errorCode: string;
  errorMessage: string;
  endedBy: string;
  updatedAt: number;
}

export interface ControlApplyResult {
  readonly state: ControlStreamState;
  readonly ok: boolean;
  readonly problem: string;
}

interface ControlValueDto {
  type?: string;
  value?: Object | null;
  sessionId?: string;
  seq?: number;
  changes?: Object[];
}

interface ControlBaselineDto {
  projections?: Object | null;
}

interface ControlChangeDto {
  key?: string;
  val?: Object | null;
}

export function createControlState(): ControlStreamState {
  return {
    phase: 'opening',
    baselineFrames: 0,
    baselineProjects: 0,
    projectionFrames: 0,
    projectionChanges: 0,
    lastKeys: '',
    lastSeq: -1,
    lastSessionId: '',
    unknownValues: 0,
    malformedValues: 0,
    errorCode: '',
    errorMessage: '',
    endedBy: '',
    updatedAt: 0,
  };
}

function copyControlState(state: ControlStreamState): ControlStreamState {
  return {
    phase: state.phase,
    baselineFrames: state.baselineFrames,
    baselineProjects: state.baselineProjects,
    projectionFrames: state.projectionFrames,
    projectionChanges: state.projectionChanges,
    lastKeys: state.lastKeys,
    lastSeq: state.lastSeq,
    lastSessionId: state.lastSessionId,
    unknownValues: state.unknownValues,
    malformedValues: state.malformedValues,
    errorCode: state.errorCode,
    errorMessage: state.errorMessage,
    endedBy: state.endedBy,
    updatedAt: state.updatedAt,
  };
}

/** Apply one `session/control` item value (baseline or projection). */
export function applyControlValue(
  state: ControlStreamState,
  raw: Object | null,
  now: number,
): ControlApplyResult {
  const next: ControlStreamState = copyControlState(state);
  next.updatedAt = now;
  if (!isObject(raw)) {
    next.malformedValues += 1;
    return { state: next, ok: false, problem: 'control-value-not-object' };
  }
  const dto: ControlValueDto = raw as ControlValueDto;
  if (dto.type === 'baseline') {
    if (!isObject(dto.value)) {
      next.malformedValues += 1;
      return { state: next, ok: false, problem: 'control-baseline-value-missing' };
    }
    const baseline: ControlBaselineDto = dto.value as ControlBaselineDto;
    if (!isObject(baseline.projections)) {
      next.malformedValues += 1;
      return { state: next, ok: false, problem: 'control-baseline-projections-missing' };
    }
    next.baselineFrames += 1;
    next.baselineProjects = Object.keys(baseline.projections as Object).length;
    if (state.phase === 'opening' || state.phase === 'live') {
      next.phase = 'live';
    }
    return { state: next, ok: true, problem: '' };
  }
  if (dto.type === 'projection') {
    if (typeof dto.sessionId !== 'string' || !isSafeInt(dto.seq) || !Array.isArray(dto.changes)) {
      next.malformedValues += 1;
      return { state: next, ok: false, problem: 'control-projection-invalid' };
    }
    const changes: Object[] = dto.changes as Object[];
    const keys: string[] = [];
    for (let index = 0; index < changes.length; index++) {
      const change: ControlChangeDto = changes[index] as ControlChangeDto;
      if (typeof change.key === 'string') {
        keys.push(change.key);
      }
    }
    next.projectionFrames += 1;
    next.projectionChanges += changes.length;
    next.lastKeys = keys.join(',');
    next.lastSeq = dto.seq as number;
    next.lastSessionId = dto.sessionId;
    if (state.phase === 'opening' || state.phase === 'live') {
      next.phase = 'live';
    }
    return { state: next, ok: true, problem: '' };
  }
  next.unknownValues += 1;
  return { state: next, ok: true, problem: '' };
}

export function markControlError(
  state: ControlStreamState,
  code: string,
  message: string,
  now: number,
): ControlStreamState {
  const next: ControlStreamState = copyControlState(state);
  next.phase = 'error';
  next.errorCode = code;
  next.errorMessage = message;
  next.endedBy = 'error';
  next.updatedAt = now;
  return next;
}

export function markControlEnded(state: ControlStreamState, now: number): ControlStreamState {
  if (state.phase === 'error' || state.phase === 'ended' || state.phase === 'cancelled') {
    return state;
  }
  const next: ControlStreamState = copyControlState(state);
  next.phase = 'ended';
  next.endedBy = 'end';
  next.updatedAt = now;
  return next;
}

export function markControlCancelled(state: ControlStreamState, now: number): ControlStreamState {
  const next: ControlStreamState = copyControlState(state);
  next.phase = 'cancelled';
  next.endedBy = 'cancelled';
  next.updatedAt = now;
  return next;
}

export function markControlSocketLost(state: ControlStreamState, now: number): ControlStreamState {
  if (state.phase !== 'opening' && state.phase !== 'live') {
    return state;
  }
  const next: ControlStreamState = copyControlState(state);
  next.phase = 'socket-lost';
  next.endedBy = 'socket';
  next.updatedAt = now;
  return next;
}

/** Byte length of a UTF-8 string as seen by the wire (diagnostic counter). */
export function utf8ByteLength(text: string): number {
  let bytes: number = 0;
  for (let index = 0; index < text.length; index++) {
    const code: number = text.charCodeAt(index);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
      bytes += 4;
      index += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}
