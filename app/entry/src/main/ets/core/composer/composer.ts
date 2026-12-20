/**
 * P2-04a: pure helpers for the native text composer. They cover draft sizing
 * and per-session draft storage, the session/prompt + session/cancel request
 * shapes, conservative outcome classification (never auto-resend), turn
 * activity derived from the real event window, and rpcId reconciliation
 * against the user/message that the Host actually persisted.
 *
 * No transport, UI, timers or credentials live here; the ArkUI page owns the
 * RPC calls and the session/follow subscription.
 */
import type { SessionEventRecord } from '../protocol/history';

export const COMPOSER_MIN_HEIGHT_VP: number = 48;
export const COMPOSER_MAX_HEIGHT_VP: number = 132;
const COMPOSER_UNITS_PER_LINE: number = 42;
const COMPOSER_LINE_STEP_VP: number = 20;

/** A draft kept in memory per session id (the page owns the array). */
export interface SessionDraft {
  readonly sessionId: string;
  readonly text: string;
}

export interface ComposerTextPart {
  readonly type: string;
  readonly text: string;
}

export interface ComposerPromptRequest {
  readonly requestId: string;
  readonly sessionId: string;
  readonly mode: string;
  readonly content: ComposerTextPart[];
  readonly clientTimeZone: string;
}

export interface ComposerPromptArgs {
  readonly request: ComposerPromptRequest;
}

export interface ComposerCancelArgs {
  readonly request: { readonly sessionId: string };
}

export type ComposerSendPhase =
  'idle' | 'posting' | 'accepted' | 'failed' | 'uncertain' | 'unconfirmed';

export interface PromptOutcomeDecision {
  /** `accepted` clears the draft; `failed` / `uncertain` keep it. */
  readonly phase: 'accepted' | 'failed' | 'uncertain';
  readonly clearDraft: boolean;
}

interface AcceptedShape {
  readonly accepted?: boolean;
}

interface UserSourceShape {
  readonly kind?: string;
  readonly rpcId?: string;
}

interface UserDataShape {
  readonly source?: UserSourceShape;
}

interface TurnEndReasonShape {
  readonly kind?: string;
}

interface TurnEndDataShape {
  readonly reason?: TurnEndReasonShape;
}

export function getSessionDraft(drafts: SessionDraft[], sessionId: string): string {
  for (let index = 0; index < drafts.length; index++) {
    if (drafts[index].sessionId === sessionId) {
      return drafts[index].text;
    }
  }
  return '';
}

/**
 * Immutable per-session draft update. Empty text removes the entry so a
 * cleared/sent draft never flashes back when the session is reopened.
 */
export function setSessionDraft(drafts: SessionDraft[], sessionId: string, text: string): SessionDraft[] {
  const next: SessionDraft[] = [];
  for (let index = 0; index < drafts.length; index++) {
    if (drafts[index].sessionId !== sessionId) {
      next.push(drafts[index]);
    }
  }
  if (text.length > 0) {
    next.push({ sessionId: sessionId, text: text });
  }
  return next;
}

export function isBlankDraft(text: string): boolean {
  return text.trim().length === 0;
}

function isWideCodeUnit(code: number): boolean {
  return (code >= 0x1100 && code <= 0x115F)
    || (code >= 0x2E80 && code <= 0xA4CF)
    || (code >= 0xAC00 && code <= 0xD7A3)
    || (code >= 0xF900 && code <= 0xFAFF)
    || (code >= 0xFE30 && code <= 0xFE6F)
    || (code >= 0xFF00 && code <= 0xFF60)
    || (code >= 0xFFE0 && code <= 0xFFE6);
}

/**
 * Height estimate for a 15fp TextArea inside the phone composer. Wide
 * (CJK/emoji) code units count as 2, Latin as 1, newlines restart the line;
 * the result grows by one 20vp line per wrapped/explicit line and caps at
 * COMPOSER_MAX_HEIGHT_VP. ArkUI still owns the actual text layout.
 */
export function composerHeightVp(text: string): number {
  let lines: number = 1;
  let units: number = 0;
  for (let index = 0; index < text.length; index++) {
    const code: number = text.charCodeAt(index);
    if (code === 10) {
      lines += 1;
      units = 0;
      continue;
    }
    if (code === 13) {
      continue;
    }
    let width: number = 1;
    if (code === 9) {
      width = 4;
    } else if (code >= 0xD800 && code <= 0xDFFF) {
      width = 2;
      if (index + 1 < text.length) {
        const nextCode: number = text.charCodeAt(index + 1);
        if (nextCode >= 0xDC00 && nextCode <= 0xDFFF) {
          index += 1;
        }
      }
    } else if (isWideCodeUnit(code)) {
      width = 2;
    }
    if (units + width > COMPOSER_UNITS_PER_LINE) {
      lines += 1;
      units = width;
    } else {
      units += width;
    }
  }
  const height: number = COMPOSER_MIN_HEIGHT_VP + (lines - 1) * COMPOSER_LINE_STEP_VP;
  return height > COMPOSER_MAX_HEIGHT_VP ? COMPOSER_MAX_HEIGHT_VP : height;
}

export function buildPromptArgs(
  requestId: string,
  sessionId: string,
  text: string,
  clientTimeZone: string = 'Asia/Shanghai',
): ComposerPromptArgs {
  return {
    request: {
      requestId: requestId,
      sessionId: sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: text }],
      clientTimeZone: clientTimeZone,
    },
  };
}

export function buildCancelArgs(sessionId: string): ComposerCancelArgs {
  return { request: { sessionId: sessionId } };
}

export function isAcceptedValue(value: Object | null): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  const shape: AcceptedShape = value as AcceptedShape;
  return shape.accepted === true;
}

/**
 * Conservative classification of one prompt RPC outcome:
 * - accepted: only a parsed business `accepted:true`; draft may be cleared.
 * - failed:  a business error or a pre-execution HTTP denial; the request was
 *            not accepted, keep the draft and let the user retry explicitly.
 * - uncertain: transport/timeout/protocol failures (including HTTP 200 without
 *            accepted:true). The Host may have accepted it: keep the draft,
 *            never auto-resend, and reconcile against user/message.source.rpcId.
 */
export function classifyPromptOutcome(
  ok: boolean,
  hasBusinessError: boolean,
  phase: string,
  accepted: boolean,
): PromptOutcomeDecision {
  if (ok) {
    if (accepted) {
      return { phase: 'accepted', clearDraft: true };
    }
    return { phase: 'uncertain', clearDraft: false };
  }
  if (hasBusinessError || phase === 'unauthorized' || phase === 'forbidden'
    || phase === 'not-found' || phase === 'bad-media' || phase === 'rate-limited') {
    return { phase: 'failed', clearDraft: false };
  }
  return { phase: 'uncertain', clearDraft: false };
}

/**
 * Legacy send guard retained for older callers/tests. The page uses
 * `canSendForSession` in composer-pending.ts, which MF-2 makes stricter:
 * `uncertain` and `unconfirmed` block every text until positive rpcId
 * reconciliation, while only an explicit `failed` outcome may be retried.
 * Editing/overwriting an uncertain attempt's text is NOT proof that it was
 * not accepted, so text equality cannot release it.
 */
export function canSendDraft(text: string, phase: ComposerSendPhase, sentText: string): boolean {
  if (isBlankDraft(text)) {
    return false;
  }
  if (phase === 'posting' || phase === 'accepted') {
    return false;
  }
  if (phase === 'uncertain' || phase === 'unconfirmed') {
    return false;
  }
  return true;
}

function isHumanUserRecord(record: SessionEventRecord): boolean {
  if (record.type !== 'user/message' || record.data === null || record.data === undefined) {
    return false;
  }
  const data: UserDataShape = record.data as UserDataShape;
  return data.source !== undefined && data.source !== null && data.source.kind === 'user';
}

/**
 * True when the newest turn-relevant event is an open user turn (user/message
 * or turn/start without a following turn/end). Hidden control events after a
 * completed turn/end are ignored, so a finished snapshot reads idle.
 */
export function isTurnRunningFromRecords(records: SessionEventRecord[]): boolean {
  for (let index = records.length - 1; index >= 0; index--) {
    const record: SessionEventRecord = records[index];
    if (record.type === 'turn/end') {
      return false;
    }
    if (record.type === 'turn/start') {
      return true;
    }
    if (record.type === 'user/message') {
      if (isHumanUserRecord(record)) {
        return true;
      }
      continue;
    }
    if (record.type === 'assistant/message' || record.type === 'tool/call' || record.type === 'tool/result') {
      return true;
    }
  }
  return false;
}

/** Kind of the newest turn/end reason (`completed`, `aborted`, `error`, ...), or ''. */
export function latestTurnEndKind(records: SessionEventRecord[]): string {
  for (let index = records.length - 1; index >= 0; index--) {
    const record: SessionEventRecord = records[index];
    if (record.type === 'turn/end' && record.data !== null && record.data !== undefined) {
      const data: TurnEndDataShape = record.data as TurnEndDataShape;
      if (data.reason !== undefined && data.reason !== null && typeof data.reason.kind === 'string') {
        return data.reason.kind;
      }
      return '';
    }
  }
  return '';
}

/** Seq of the newest `turn/end` record, or -1 when the window has no turn/end. */
export function latestTurnEndSeq(records: SessionEventRecord[]): number {
  for (let index = records.length - 1; index >= 0; index--) {
    if (records[index].type === 'turn/end') {
      return records[index].seq;
    }
  }
  return -1;
}

/** Did the Host persist a human user/message carrying this prompt rpcId? */
export function userMessageHasRpcId(records: SessionEventRecord[], rpcId: string): boolean {
  if (rpcId.length === 0) {
    return false;
  }
  for (let index = records.length - 1; index >= 0; index--) {
    const record: SessionEventRecord = records[index];
    if (record.type !== 'user/message' || record.data === null || record.data === undefined) {
      continue;
    }
    const data: UserDataShape = record.data as UserDataShape;
    const source: UserSourceShape | undefined = data.source;
    if (source !== undefined && source !== null && source.kind === 'user' && source.rpcId === rpcId) {
      return true;
    }
  }
  return false;
}
