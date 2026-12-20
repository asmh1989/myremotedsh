/**
 * P2-04: pure per-session send/stop pending state for the native composer.
 *
 * The page used to keep one set of `composerPhase` / `composerRequestId` /
 * `composerSentText` / `composerStopping` / `composerCancelAccepted` fields and
 * reset them in `openHistory`, `stopConversationFollow` and `loadHistory`.
 * Switching away from a session, or any read-only refresh, therefore erased
 * the duplicate-send guard and the accepted-stop wait. This module keeps that
 * state per session instead, independent of the currently visible screen.
 *
 * Nothing here touches transport, timers, storage, UI, drafts or credentials.
 * Every function returns a new map (or the same map when the call is a no-op)
 * and never mutates its input. `ComposerPendingMap` is an array of unique
 * per-session entries, matching the page's existing SessionDraft[] convention
 * so it can live in @State and be replaced wholesale on every transition.
 *
 * Invariants the page can rely on:
 * - Switching sessions, loading history, reconnecting a follow or refreshing a
 *   session/list NEVER mutates this map: only the RPC outcome, an explicit
 *   user edit/retry, a reconciled user/message rpcId, or a real Host turn/end
 *   may move a state. `composerStateFor` never adds entries.
 * - Sends are single-flight per session: while `phase` is `posting` or
 *   `accepted`, and while an `uncertain` send still carries exactly the same
 *   text, `canSendForSession` is false and `beginSend` is a no-op. `accepted`
 *   stays locked until `reconcileSentRpcId` observes the Host-persisted
 *   user/message for that rpcId; editing a draft does NOT unlock it. The one
 *   deliberate exception is a `queued=true` attempt that the Host strictly
 *   accepted into its runtime queue: `releaseQueuedSend` releases only that
 *   queue-mode attempt so several prompts can be queued (it never pretends a
 *   user/message was persisted; see the queued bullet below).
 * - `markSendOutcome` applies only to the current `requestId` + `attempt` of a
 *   still-`posting` send. A late receipt from an older attempt (or another
 *   session) is ignored, and once `accepted` a send can never be downgraded to
 *   `failed` / `uncertain`.
 * - `failed` and `uncertain` keep `requestId` / `sentText` / `error` for the
 *   page's draft handling. `failed` is explicitly retryable with the same or
 *   edited text. `uncertain` blocks EVERY text until a matching persisted
 *   user/message rpcId is reconciled: an edit, clearing text, revisiting the
 *   page or time passing is not evidence that the Host rejected the prompt.
 *   `unconfirmed` is the cold-start/remount form of a durable send marker; it
 *   likewise blocks every text, even after edits, until rpcId reconciliation.
 * - `queued` records that the current attempt was submitted as mode=queue
 *   while a turn was running. After a strict accepted receipt for such an
 *   attempt the page calls `releaseQueuedSend` (queue-accepted, not a
 *   persisted user/message) so several prompts can still be queued. Normal
 *   (non-queue) accepted sends must never use that escape hatch.
 * - Stop state: `idle` -> `requesting` (cancel RPC in flight) -> `wait-end`
 *   (cancel RPC accepted:true, waiting for a real turn/end). `cancelAccepted`
 *   is true exactly in `wait-end`. A cancel failure or unsure receipt is kept
 *   as `failed` / `uncertain` with a stopError; it is never optimistically
 *   cleared and the accepted receipt is never downgraded. `failed` /
 *   `uncertain` may be retried by an explicit user tap (`canBeginStop` is true
 *   while the turn is known running); a retry gets a new `stopAttempt`, so an
 *   older cancel callback can never touch the new attempt.
 * - Only `onTurnEnded` clears stop state. It requires a turn/end seq greater
 *   than the `stopBaselineSeq` captured by `beginStop`, so re-reading an old
 *   history snapshot (with an older turn/end) can never confirm the stop. It
 *   records `stopNote` from the real turn/end reason and leaves the send state
 *   untouched (`accepted` still waits for rpcId reconciliation). A turn/end for
 *   session B only ever touches B's entry.
 *
 * Page integration checklist:
 * - Never drop a send/cancel callback just because the user switched sessions:
 *   apply it to the originating sessionId/requestId/attempt/stopAttempt.
 * - Do not reset `composerPending` in openHistory / backToList /
 *   stopConversationFollow / loadHistory / reconnect. Only `emptyComposerPendingMap`
 *   on logout or session deletion may drop entries.
 * - `markDraftEdited` is for real TextArea onChange input only, never for a
 *   programmatic draft restore while opening a session.
 * - Pass the highest already-observed event seq to `beginStop`, and the seq of
 *   the latest turn/end record to `onTurnEnded`; the helper rejects stale ones.
 */
import type { ComposerSendPhase } from './composer';

/** `requesting`: cancel RPC in flight. `wait-end`: accepted, waiting a real turn/end. */
export type ComposerStopState = 'idle' | 'requesting' | 'wait-end' | 'failed' | 'uncertain';

/** Terminal prompt-RPC outcomes accepted by `markSendOutcome`. */
export type ComposerSendOutcome = 'accepted' | 'failed' | 'uncertain';

/** Non-accepted session/cancel outcomes accepted by `markCancelFailure`. */
export type ComposerCancelOutcome = 'failed' | 'uncertain';

/** Pending state of one session; entries are immutable and never shared across sessions. */
export interface ComposerSessionPending {
  readonly sessionId: string;

  // --- send pending (mirrors composerPhase/composerRequestId/composerSentText/composerError) ---
  readonly phase: ComposerSendPhase;
  readonly requestId: string;
  readonly sentText: string;
  /** Per-session monotonic send sequence; guards against late receipts of older attempts. */
  readonly attempt: number;
  /**
   * Opaque version of the draft revision bound to this attempt (MF-2). Empty
   * only for legacy in-memory callers/tests that did not pass one.
   */
  readonly draftVersion: string;
  /** Whether this attempt carried any attachment; never persisted bytes/ids. */
  readonly hadAttachments: boolean;
  /**
   * True when this attempt was submitted as mode=queue while a turn was
   * running. Meaningful for posting/accepted/failed/uncertain; false in idle.
   */
  readonly queued: boolean;
  readonly error: string;

  // --- stop pending (mirrors composerStopping/composerCancelAccepted/composerStopNote/composerStopError) ---
  readonly stopState: ComposerStopState;
  /** Per-session monotonic cancel sequence; guards against late receipts of older stop taps. */
  readonly stopAttempt: number;
  /** True exactly while stopState === 'wait-end' (cancel RPC accepted; turn/end pending). */
  readonly cancelAccepted: boolean;
  readonly stopNote: string;
  readonly stopError: string;
  /**
   * Highest session event seq already observed when the active stop attempt
   * was requested (or -1 when none). A turn/end at seq <= this is a stale
   * snapshot/target of an earlier turn and cannot confirm/clear the stop.
   */
  readonly stopBaselineSeq: number;
}

/** Immutable lookup table: at most one entry per sessionId (oldest kept first). */
export type ComposerPendingMap = ComposerSessionPending[];

function idleState(sessionId: string): ComposerSessionPending {
  return {
    sessionId: sessionId,
    phase: 'idle',
    requestId: '',
    sentText: '',
    attempt: 0,
    draftVersion: '',
    hadAttachments: false,
    queued: false,
    error: '',
    stopState: 'idle',
    stopAttempt: 0,
    cancelAccepted: false,
    stopNote: '',
    stopError: '',
    stopBaselineSeq: -1,
  };
}

/** Empty immutable pending map (safe to use as an @State initial value). */
export function emptyComposerPendingMap(): ComposerPendingMap {
  return [];
}

/**
 * Pending state for one session. Unknown sessions read as a fresh idle state
 * with zero attempt counters; this lookup never inserts into the map.
 */
export function composerStateFor(map: ComposerPendingMap, sessionId: string): ComposerSessionPending {
  for (let index: number = 0; index < map.length; index++) {
    if (map[index].sessionId === sessionId) {
      return map[index];
    }
  }
  return idleState(sessionId);
}

/** Return a new map with this session's entry replaced (or appended). Input is untouched. */
function replaceState(
  map: ComposerPendingMap,
  sessionId: string,
  next: ComposerSessionPending,
): ComposerPendingMap {
  const copy: ComposerPendingMap = [];
  let replaced: boolean = false;
  for (let index: number = 0; index < map.length; index++) {
    if (map[index].sessionId === sessionId) {
      copy.push(next);
      replaced = true;
    } else {
      copy.push(map[index]);
    }
  }
  if (!replaced) {
    copy.push(next);
  }
  return copy;
}

/**
 * Send guard for one session's state. Mirrors `canSendDraft` in composer.ts
 * (duplicated here as a few lines so this module has no runtime import and the
 * Node unit tests can load it directly):
 * - non-blank text only;
 * - `posting` / `accepted` block every text (`accepted` waits for rpcId reconcile);
 * - `uncertain` and `unconfirmed` block every text until rpcId reconciliation;
 * - `failed` keeps the draft but allows an explicit retry (same or edited text);
 * - `idle` allows any non-blank draft.
 * Stop state is orthogonal: queueing a prompt while a stop is pending is still
 * governed by the page's own turn/queue rules.
 */
export function canSendForSession(state: ComposerSessionPending, text: string): boolean {
  if (text.trim().length === 0) {
    return false;
  }
  if (state.phase === 'posting' || state.phase === 'accepted') {
    return false;
  }
  if (state.phase === 'uncertain' || state.phase === 'unconfirmed') {
    return false;
  }
  return true;
}

/**
 * Phases whose attempt can still reach (or already reached) the Host and
 * therefore need a durable marker + bound draft version while local saving is
 * enabled. `failed` is an explicit non-acceptance contract; idle has no
 * attempt. posting/accepted/uncertain/unconfirmed survive page or process
 * rebuilds as unconfirmed until exact rpcId reconciliation.
 */
export function isDurableSendPhase(phase: ComposerSendPhase): boolean {
  return phase === 'posting' || phase === 'accepted'
    || phase === 'uncertain' || phase === 'unconfirmed';
}

/**
 * True when the map contains at least one send whose guard still needs the
 * protected journal. "清除本机草稿" may erase ordinary drafts, but while this is
 * true it must not erase the vault: that would silently unlock the attempt on
 * the next cold start.
 */
export function hasDurableComposerSend(map: ComposerPendingMap): boolean {
  for (let i: number = 0; i < map.length; i++) {
    const entry: ComposerSessionPending = map[i];
    if (isDurableSendPhase(entry.phase) && entry.requestId.length > 0
      && entry.draftVersion.length > 0) {
      return true;
    }
  }
  return false;
}

/**
 * A persisted send with this attempt is stale for a session that the current
 * process already reconciled to idle at the same or a newer attempt. This lets
 * the page drop a draft version bound to the consumed send when a cleanup save
 * failed and a later remount reads the old vault, instead of reviving the text
 * beside an idle (apparently sendable) guard with no pending marker.
 */
export function isConsumedJournalSendInMemory(
  map: ComposerPendingMap,
  sessionId: string,
  attempt: number,
): boolean {
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  return current.phase === 'idle' && attempt > 0 && attempt <= current.attempt;
}

/**
 * MF-2 F3 version variant: a persisted send marker that is superseded by the
 * live non-idle in-memory attempt for the same session. This is either a
 * strictly older attempt or the same attempt carrying a different bound draft
 * version (the live pending entry is authoritative). The draft record bound
 * to that stale marker must not be revived by a load beside the newer
 * attempt: after the newer attempt reconciles to idle, the old text would
 * otherwise become sendable again.
 *
 * The current attempt's own bound draft version is NOT superseded (the
 * unconfirmed guard still needs that text for display/versioned clearing).
 * Idle memory is covered by isConsumedJournalSendInMemory instead.
 */
export function isSupersededJournalSendInMemory(
  map: ComposerPendingMap,
  sessionId: string,
  attempt: number,
  draftVersion: string,
): boolean {
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (current.phase === 'idle' || attempt <= 0) {
    return false;
  }
  if (attempt < current.attempt) {
    return true;
  }
  return attempt === current.attempt && draftVersion !== current.draftVersion;
}

/**
 * MF-2 save-before-send gate. The page calls this only after awaiting the
 * protected journal write and re-checking all identities. Every term is an
 * independent veto: a failed save, different login/origin/generation, a guard
 * that is no longer the captured posting attempt, local save state changed
 * while waiting, or an attachment removed/changed mid-wait means NO RPC.
 */
export function composerSaveAllowsDispatch(
  saveOk: boolean,
  identitySame: boolean,
  stillPosting: boolean,
  writeStateCurrent: boolean,
  attachmentsStillSending: boolean,
  readLinkWritable: boolean,
): boolean {
  return saveOk && identitySame && stillPosting && writeStateCurrent
    && attachmentsStillSending && readLinkWritable;
}

/**
 * Start one prompt RPC attempt for `sessionId`. The caller generates a fresh
 * requestId (as today via util.generateRandomUUID) and owns the one POST.
 * Blocked (returns the same map) for blank text, empty sessionId/requestId, or
 * whenever `canSendForSession` is false. A successful call sets `posting`,
 * stores the exact sent text, bumps `attempt`, clears the previous send
 * `error`, records `queued` (true only for a mode=queue prompt sent while a
 * turn was running), and leaves the stop fields untouched.
 */
export function beginSend(
  map: ComposerPendingMap,
  sessionId: string,
  requestId: string,
  text: string,
  queued: boolean = false,
  draftVersion: string = '',
  hadAttachments: boolean = false,
): ComposerPendingMap {
  if (sessionId.length === 0 || requestId.length === 0) {
    return map;
  }
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (!canSendForSession(current, text)) {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: sessionId,
    phase: 'posting',
    requestId: requestId,
    sentText: text,
    attempt: current.attempt + 1,
    draftVersion: draftVersion,
    hadAttachments: hadAttachments,
    queued: queued,
    error: '',
    stopState: current.stopState,
    stopAttempt: current.stopAttempt,
    cancelAccepted: current.cancelAccepted,
    stopNote: current.stopNote,
    stopError: current.stopError,
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, sessionId, next);
}

/**
 * Apply a classified prompt-RPC outcome to the current send attempt.
 * Only a `posting` send with exactly this requestId + attempt changes; a late
 * receipt for an old attempt, another session, or an already-resolved send is
 * ignored and returns the same map. `accepted` clears `error`; `failed` /
 * `uncertain` store the caller's message. Draft clearing is NOT done here: the
 * phase alone decides it (`accepted` -> page clears the matching draft after
 * rpcId reconciliation confirms persistence; failed/uncertain keep the text).
 * An `accepted` send is terminal until `reconcileSentRpcId` (an edit does NOT
 * unlock it; failed/uncertain are the only edit-unlockable phases). A queued
 * accepted send may additionally be released via `releaseQueuedSend`.
 */
export function markSendOutcome(
  map: ComposerPendingMap,
  sessionId: string,
  requestId: string,
  attempt: number,
  outcome: ComposerSendOutcome,
  error: string = '',
): ComposerPendingMap {
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (current.phase !== 'posting' || current.requestId.length === 0
    || current.requestId !== requestId || current.attempt !== attempt) {
    return map;
  }
  if (outcome !== 'accepted' && outcome !== 'failed' && outcome !== 'uncertain') {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: current.sessionId,
    phase: outcome,
    requestId: current.requestId,
    sentText: current.sentText,
    attempt: current.attempt,
    draftVersion: current.draftVersion,
    hadAttachments: current.hadAttachments,
    queued: current.queued,
    error: outcome === 'accepted' ? '' : error,
    stopState: current.stopState,
    stopAttempt: current.stopAttempt,
    cancelAccepted: current.cancelAccepted,
    stopNote: current.stopNote,
    stopError: current.stopError,
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, sessionId, next);
}

/**
 * MF-2 D1 disposed residual: at page teardown a still-posting attempt is
 * definitely unsent only when its requestId was never handed to the prompt
 * dispatch. A posting entry that was already dispatched may have an RPC in
 * flight and must remain conservative. Mark only the undispatched posting
 * entries failed (retryable, preserving text/attempt/draftVersion/flags) so a
 * same-process remount cannot turn them into permanent unconfirmed guards.
 * Accepted/uncertain/unconfirmed/failed/idle entries and dispatched posting
 * entries stay unchanged.
 */
export function failUndispatchedPostingSends(
  map: ComposerPendingMap,
  dispatchedRequestIds: string[],
  error: string,
): ComposerPendingMap {
  let next: ComposerPendingMap = map;
  for (let i: number = 0; i < map.length; i++) {
    const current: ComposerSessionPending = map[i];
    if (current.phase !== 'posting' || current.requestId.length === 0
      || dispatchedRequestIds.indexOf(current.requestId) >= 0) {
      continue;
    }
    next = markSendOutcome(
      next, current.sessionId, current.requestId, current.attempt, 'failed', error);
  }
  return next;
}

/**
 * The live/history window now contains the human `user/message` carrying this
 * prompt rpcId, so the Host demonstrably persisted the prompt. This is the only
 * way an `accepted` send is released (and it also resolves an in-flight or
 * failed/uncertain send with that same rpcId): the send fields become idle and
 * the requestId/sentText/error are cleared. `attempt` is kept monotonic, so a
 * still-late receipt for that attempt can never match a later send. Stop state
 * and its notes are left completely untouched. `rpcId` must be non-empty; a
 * mismatch returns the same map.
 */
export function reconcileSentRpcId(
  map: ComposerPendingMap,
  sessionId: string,
  rpcId: string,
): ComposerPendingMap {
  if (rpcId.length === 0) {
    return map;
  }
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (current.phase === 'idle' || current.requestId.length === 0 || current.requestId !== rpcId) {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: current.sessionId,
    phase: 'idle',
    requestId: '',
    sentText: '',
    attempt: current.attempt,
    draftVersion: '',
    hadAttachments: false,
    queued: false,
    error: '',
    stopState: current.stopState,
    stopAttempt: current.stopAttempt,
    cancelAccepted: current.cancelAccepted,
    stopNote: current.stopNote,
    stopError: current.stopError,
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, sessionId, next);
}

/**
 * The user explicitly edited the draft (TextArea onChange only!). ONLY a
 * definitely `failed` send (explicit Host/business rejection, no acceptance
 * evidence) may be turned into a new idle draft so edited text can be sent as
 * a new attempt. The same text is a no-op. `posting` / `accepted` /
 * `uncertain` / `unconfirmed` are NEVER unlocked by an edit: changing or
 * clearing text does not prove the old request was not accepted. `requestId`,
 * `sentText`, `draftVersion` and `hadAttachments` are cleared only for
 * `failed`; `attempt` stays monotonic. Never call this for a programmatic
 * draft restore.
 */
export function markDraftEdited(
  map: ComposerPendingMap,
  sessionId: string,
  text: string,
): ComposerPendingMap {
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (current.phase !== 'failed') {
    return map;
  }
  if (text === current.sentText) {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: current.sessionId,
    phase: 'idle',
    requestId: '',
    sentText: '',
    attempt: current.attempt,
    draftVersion: '',
    hadAttachments: false,
    queued: false,
    error: '',
    stopState: current.stopState,
    stopAttempt: current.stopAttempt,
    cancelAccepted: current.cancelAccepted,
    stopNote: current.stopNote,
    stopError: current.stopError,
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, sessionId, next);
}

/** True when the stop button for this session may start a new cancel RPC. */
export function canBeginStop(state: ComposerSessionPending, turnRunning: boolean): boolean {
  if (!turnRunning) {
    return false;
  }
  return state.stopState === 'idle' || state.stopState === 'failed' || state.stopState === 'uncertain';
}

/**
 * Start one `session/cancel` attempt. Only allowed while the turn is running
 * and no cancel is in flight / waiting for turn/end (`canBeginStop`); a
 * definite cancel failure or an unsure cancel receipt may be retried by a new
 * explicit user tap. `observedSeq` is the highest session event seq already
 * observed (or -1) and becomes the stop baseline. Bumps `stopAttempt`, sets
 * `requesting`, clears `cancelAccepted` / `stopError` and sets the waiting
 * note. No send fields are touched. Repeated calls while `requesting` or
 * `wait-end` are no-ops, so a double tap cannot issue a second cancel.
 */
export function beginStop(
  map: ComposerPendingMap,
  sessionId: string,
  observedSeq: number,
  turnRunning: boolean,
): ComposerPendingMap {
  if (sessionId.length === 0) {
    return map;
  }
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (!canBeginStop(current, turnRunning)) {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: sessionId,
    phase: current.phase,
    requestId: current.requestId,
    sentText: current.sentText,
    attempt: current.attempt,
    draftVersion: current.draftVersion,
    hadAttachments: current.hadAttachments,
    queued: current.queued,
    error: current.error,
    stopState: 'requesting',
    stopAttempt: current.stopAttempt + 1,
    cancelAccepted: false,
    stopNote: '正在请求停止本轮…',
    stopError: '',
    stopBaselineSeq: observedSeq,
  };
  return replaceState(map, sessionId, next);
}

/**
 * The cancel RPC returned accepted:true for the current `stopAttempt`. This is
 * only a receipt: move `requesting` -> `wait-end`, keep `cancelAccepted` true
 * and the wait note, until a real Host turn/end arrives (`onTurnEnded`). A
 * duplicate acceptance, an older stopAttempt, a different session or a state
 * that already ended is ignored and returns the same map. Accepted is never
 * downgraded by a later failure callback.
 */
export function markCancelAccepted(
  map: ComposerPendingMap,
  sessionId: string,
  stopAttempt: number,
): ComposerPendingMap {
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (current.stopState !== 'requesting' || current.stopAttempt !== stopAttempt) {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: current.sessionId,
    phase: current.phase,
    requestId: current.requestId,
    sentText: current.sentText,
    attempt: current.attempt,
    draftVersion: current.draftVersion,
    hadAttachments: current.hadAttachments,
    queued: current.queued,
    error: current.error,
    stopState: 'wait-end',
    stopAttempt: current.stopAttempt,
    cancelAccepted: true,
    stopNote: '停止已受理，等待本轮结束…',
    stopError: '',
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, sessionId, next);
}

function cancelFailureMessage(outcome: ComposerCancelOutcome, detail: string): string {
  const clean: string = detail.trim();
  if (outcome === 'failed') {
    return '停止失败：' + (clean.length > 0 ? clean : '未知错误')
      + '。本轮可能仍在运行，可稍后重试。';
  }
  return '停止结果未知：' + (clean.length > 0 ? clean : 'RPC 异常（回执不确定）')
    + '。停止未确认，本轮可能仍在运行，可查看实时流确认或稍后重试。';
}

/**
 * The current cancel RPC definitively failed (`failed`) or its receipt is
 * missing/uncertain (`uncertain`). Only a `requesting` attempt with this exact
 * stopAttempt changes; accepted wait-end is never downgraded and a late
 * callback for an older attempt/session is ignored. The state is NOT cleared
 * to idle: a failed/uncertain stop keeps its conservative status and generated
 * stopError, and the page may re-enable the stop button via `canBeginStop`
 * for an explicit retry (which bumps stopAttempt and supersedes this one).
 * `detail` is the caller's short failure detail (e.g. composerFailureDetail).
 */
export function markCancelFailure(
  map: ComposerPendingMap,
  sessionId: string,
  stopAttempt: number,
  outcome: ComposerCancelOutcome,
  detail: string = '',
): ComposerPendingMap {
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (current.stopState !== 'requesting' || current.stopAttempt !== stopAttempt) {
    return map;
  }
  if (outcome !== 'failed' && outcome !== 'uncertain') {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: current.sessionId,
    phase: current.phase,
    requestId: current.requestId,
    sentText: current.sentText,
    attempt: current.attempt,
    draftVersion: current.draftVersion,
    hadAttachments: current.hadAttachments,
    queued: current.queued,
    error: current.error,
    stopState: outcome,
    stopAttempt: current.stopAttempt,
    cancelAccepted: false,
    stopNote: '',
    stopError: cancelFailureMessage(outcome, detail),
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, sessionId, next);
}

/**
 * A real Host turn/end for `sessionId` arrived at `turnEndSeq` with `kind`
 * (`latestTurnEndKind(records)`, e.g. `aborted`, `completed`, `error` or '').
 * This is the ONLY confirmation that clears a stop: when the session has any
 * non-idle stop state and `turnEndSeq > stopBaselineSeq`, stopState becomes
 * idle, cancelAccepted false, stopError '', and stopNote is regenerated from
 * the real reason ("本轮已停止（Host turn/end: aborted）。" or
 * "本轮已结束（Host turn/end: <kind|未知原因>）。"). A stale turn/end from an old
 * history snapshot (seq <= baseline) is a no-op, so reloading/reconnecting
 * cannot confirm a stop. A session with no stop pending (idle) is untouched,
 * which makes this idempotent for duplicate events. Send pending state
 * (including `accepted`, which waits for sent-message rpcId reconciliation) is
 * never changed here. Turn/end for session B only touches B's entry.
 */
export function onTurnEnded(
  map: ComposerPendingMap,
  sessionId: string,
  turnEndSeq: number,
  kind: string = '',
): ComposerPendingMap {
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (current.stopState === 'idle') {
    return map;
  }
  if (!(turnEndSeq > current.stopBaselineSeq)) {
    return map;
  }
  const note: string = kind === 'aborted'
    ? '本轮已停止（Host turn/end: aborted）。'
    : '本轮已结束（Host turn/end: ' + (kind.length > 0 ? kind : '未知原因') + '）。';
  const next: ComposerSessionPending = {
    sessionId: current.sessionId,
    phase: current.phase,
    requestId: current.requestId,
    sentText: current.sentText,
    attempt: current.attempt,
    draftVersion: current.draftVersion,
    hadAttachments: current.hadAttachments,
    queued: current.queued,
    error: current.error,
    stopState: 'idle',
    stopAttempt: current.stopAttempt,
    cancelAccepted: false,
    stopNote: note,
    stopError: '',
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, sessionId, next);
}

/**
 * Clear only the stop banner (stopNote / stopError) for this session, keeping
 * the stop truth (stopState / cancelAccepted / stopAttempt / baseline) and all
 * send fields. Useful for onComposerChange or starting a new send, where the
 * old page cleared composerStopNote/composerStopError but must not clear an
 * accepted/waiting stop. Returns the same map when there is nothing to clear.
 */
export function clearStopFeedback(map: ComposerPendingMap, sessionId: string): ComposerPendingMap {
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (current.stopNote.length === 0 && current.stopError.length === 0) {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: current.sessionId,
    phase: current.phase,
    requestId: current.requestId,
    sentText: current.sentText,
    attempt: current.attempt,
    draftVersion: current.draftVersion,
    hadAttachments: current.hadAttachments,
    queued: current.queued,
    error: current.error,
    stopState: current.stopState,
    stopAttempt: current.stopAttempt,
    cancelAccepted: current.cancelAccepted,
    stopNote: '',
    stopError: '',
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, sessionId, next);
}

/**
 * Release a queue-mode attempt only after the Host confirms explicit removal
 * of that exact queued item (`session/updateQueue {kind:'remove'}` accepted).
 * Merely accepting it into the turn queue is NOT enough: it has not produced a
 * user/message yet, so it is still a durable unconfirmed intent and the page
 * keeps it blocked. A confirmed removal may arrive after a remount/cold start
 * has conservatively rehydrated the attempt to `unconfirmed`, or while the
 * original HTTP receipt is still unknown. Therefore every durable queued
 * phase (posting/accepted/uncertain/unconfirmed) with this exact requestId +
 * attempt can be released to idle (queued=false, send fields cleared, attempt
 * kept monotonic); anything else is a no-op. `queued` is only the page's local
 * `composerTurnRunning` guess at send time; prompt args always use
 * mode:'queue', so the Host may enqueue while that guess was false. The
 * non-empty requestId is the identity, not the local queued flag. The page
 * invokes this only after a matching `{accepted:true}` removal receipt; a
 * failed/uncertain/malformed receipt never calls it, and a queue row without
 * rpcId cannot match (no text/position guessing -> guard stays). Stop fields
 * are untouched.
 */
export function releaseQueuedSend(
  map: ComposerPendingMap,
  sessionId: string,
  requestId: string,
  attempt: number,
): ComposerPendingMap {
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (!isDurableSendPhase(current.phase) || current.requestId.length === 0
    || current.requestId !== requestId || current.attempt !== attempt) {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: current.sessionId,
    phase: 'idle',
    requestId: '',
    sentText: '',
    attempt: current.attempt,
    draftVersion: '',
    hadAttachments: false,
    queued: false,
    error: '',
    stopState: current.stopState,
    stopAttempt: current.stopAttempt,
    cancelAccepted: current.cancelAccepted,
    stopNote: current.stopNote,
    stopError: current.stopError,
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, sessionId, next);
}

/**
 * Minimal durable send shape (matches composer-journal's send record without
 * importing it, keeping this reducer module dependency-free for Node tests).
 */
export interface ComposerRestorableSend {
  readonly sessionId: string;
  readonly requestId: string;
  readonly attempt: number;
  readonly draftVersion: string;
  readonly queued: boolean;
  readonly hadAttachments: boolean;
}

/**
 * Restore one persisted/remembered send guard for a rebuilt page. It is
 * intentionally conservative: a non-idle live entry is never downgraded and a
 * marker whose attempt is not newer than the page's retained monotonic
 * counter is stale (already reconciled/released in this page) and is ignored.
 * The phase becomes `unconfirmed`, which blocks every new send (button,
 * shortcut, queue) until the exact session+rpcId is seen in Host history.
 */
export function restoreUnconfirmedSend(
  map: ComposerPendingMap,
  send: ComposerRestorableSend,
  sentText: string,
  error: string,
): ComposerPendingMap {
  if (send.sessionId.length === 0 || send.requestId.length === 0 || send.attempt < 1
    || send.draftVersion.length === 0) {
    return map;
  }
  const current: ComposerSessionPending = composerStateFor(map, send.sessionId);
  if (current.phase !== 'idle') {
    return map;
  }
  if (send.attempt <= current.attempt) {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: send.sessionId,
    phase: 'unconfirmed',
    requestId: send.requestId,
    sentText: sentText,
    attempt: send.attempt,
    draftVersion: send.draftVersion,
    hadAttachments: send.hadAttachments,
    queued: send.queued,
    error: error,
    stopState: current.stopState,
    stopAttempt: current.stopAttempt,
    cancelAccepted: current.cancelAccepted,
    stopNote: current.stopNote,
    stopError: current.stopError,
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, send.sessionId, next);
}

/** Update only the explanatory error for a still-unconfirmed entry. */
export function updateUnconfirmedSendError(
  map: ComposerPendingMap,
  sessionId: string,
  error: string,
): ComposerPendingMap {
  const current: ComposerSessionPending = composerStateFor(map, sessionId);
  if (current.phase !== 'unconfirmed' || current.error === error) {
    return map;
  }
  const next: ComposerSessionPending = {
    sessionId: current.sessionId,
    phase: current.phase,
    requestId: current.requestId,
    sentText: current.sentText,
    attempt: current.attempt,
    draftVersion: current.draftVersion,
    hadAttachments: current.hadAttachments,
    queued: current.queued,
    error: error,
    stopState: current.stopState,
    stopAttempt: current.stopAttempt,
    cancelAccepted: current.cancelAccepted,
    stopNote: current.stopNote,
    stopError: current.stopError,
    stopBaselineSeq: current.stopBaselineSeq,
  };
  return replaceState(map, sessionId, next);
}

/**
 * Rehydrate a previous page's in-memory pending map for a NEW page/component
 * instance in the same process. No old HTTP/stop callbacks can survive that
 * remount, so every in-flight/accepted/uncertain/unconfirmed send becomes
 * `unconfirmed` (never a directly sendable ordinary draft). A definite
 * `failed` outcome remains retryable because its contract already proved no
 * acceptance. Stop RPC truth is transient and reset; history-derived turn
 * state is recomputed by the new page. Idle entries are retained only so
 * their monotonic attempt counters continue to reject stale markers.
 * `attachmentError` (when non-empty) is used for unconfirmed entries that
 * carried attachments, so the restored error text does not depend on which
 * session happens to be visible when the page is still mounting.
 */
export function rehydrateComposerPendingForMount(
  map: ComposerPendingMap,
  error: string,
  attachmentError: string = '',
): ComposerPendingMap {
  const nextMap: ComposerPendingMap = [];
  for (let i: number = 0; i < map.length; i++) {
    const current: ComposerSessionPending = map[i];
    let phase: ComposerSendPhase = current.phase;
    let requestId: string = current.requestId;
    let sentText: string = current.sentText;
    let draftVersion: string = current.draftVersion;
    let hadAttachments: boolean = current.hadAttachments;
    let queued: boolean = current.queued;
    let sendError: string = current.error;
    if (current.phase === 'posting' || current.phase === 'accepted'
      || current.phase === 'uncertain' || current.phase === 'unconfirmed') {
      phase = 'unconfirmed';
      sendError = current.hadAttachments && attachmentError.length > 0 ? attachmentError : error;
    } else if (current.phase === 'idle' || current.phase === 'failed') {
      phase = current.phase;
    } else {
      continue;
    }
    if (phase === 'idle' || phase === 'failed') {
      requestId = phase === 'idle' ? '' : requestId;
      sentText = phase === 'idle' ? '' : sentText;
      draftVersion = phase === 'idle' ? '' : draftVersion;
      hadAttachments = phase === 'idle' ? false : hadAttachments;
      queued = phase === 'idle' ? false : queued;
      sendError = phase === 'idle' ? '' : sendError;
    }
    nextMap.push({
      sessionId: current.sessionId,
      phase: phase,
      requestId: requestId,
      sentText: sentText,
      attempt: current.attempt,
      draftVersion: draftVersion,
      hadAttachments: hadAttachments,
      queued: queued,
      error: sendError,
      stopState: 'idle',
      stopAttempt: 0,
      cancelAccepted: false,
      stopNote: '',
      stopError: '',
      stopBaselineSeq: -1,
    });
  }
  return nextMap;
}
