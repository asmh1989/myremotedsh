/**
 * MF-2: process-only handoff for composer guard/drafts across page remounts.
 *
 * Switching native -> Web/back (or any component remount in the same process)
 * must not lose a send guard merely because the "本机保存" opt-in is off. This
 * module keeps a copy in JS memory only. It NEVER writes storage, and it is not
 * a substitute for the opt-in encrypted journal across a process restart.
 * Snapshots are scoped by the existing random login isolation tag (a re-pair
 * gets a new tag, which is never reused). Logout clears its tag explicitly.
 *
 * A cold process has an empty map, so with local saving off there is no old
 * body or guard to restore; manual retyping cannot be proven to be the same
 * attempt and is deliberately not claimed as deduplicated.
 */
import type { ComposerJournalDraft } from './composer-journal';
import type { ComposerPendingMap, ComposerSessionPending } from './composer-pending.ts';
import {
  composerStateFor,
  isDurableSendPhase,
  releaseQueuedSend,
} from './composer-pending.ts';

export interface ComposerMemorySnapshot {
  readonly drafts: ComposerJournalDraft[];
  readonly pending: ComposerPendingMap;
  /**
   * MF-2 F3: sessions whose text was explicitly edited to empty while an
   * opt-in journal load was still pending. The empty edit removes the draft
   * record, so these tombstones must survive a same-process page remount and
   * suppress the old loaded record in the new page's load merge.
   */
  readonly clearedSessions: string[];
}

export interface ComposerQueueRemoval {
  readonly sessionId: string;
  readonly rpcId: string;
}

export interface ComposerQueueRemovalApplication {
  readonly pending: ComposerPendingMap;
  readonly remaining: ComposerQueueRemoval[];
  readonly applied: ComposerQueueRemoval[];
}

/**
 * A page listener returns true only when it actually changed its own pending
 * map (released the exact guard, settled its attachment attempt, remembered
 * and flushed that state). False keeps the ledger entry for another active
 * page or a later page restore.
 */
export type ComposerQueueRemovalListener = (sessionId: string, rpcId: string) => boolean;

interface ComposerQueueRemovalListenerEntry {
  readonly id: number;
  readonly listener: ComposerQueueRemovalListener;
}

const snapshots: Map<string, ComposerMemorySnapshot> = new Map<string, ComposerMemorySnapshot>();
// MF-2 D2: Host-confirmed queue removals recorded while the page that received
// the accepted receipt is disposed (or before any page listens). Entries are
// login-scoped process memory only and are consumed after an active page
// actually released its exact guard.
const confirmedQueueRemovals: Map<string, ComposerQueueRemoval[]> =
  new Map<string, ComposerQueueRemoval[]>();
const queueRemovalListeners: Map<string, ComposerQueueRemovalListenerEntry[]> =
  new Map<string, ComposerQueueRemovalListenerEntry[]>();
let nextQueueRemovalListenerId: number = 1;
// A logout/unpair forgets a tag permanently (the login tag is never reused).
// Keep it tombstoned so a late aboutToDisappear/flush from the old page cannot
// repopulate plaintext drafts or guards after the explicit logout clear.
const forgottenTags: Set<string> = new Set<string>();

function cloneDrafts(drafts: ComposerJournalDraft[]): ComposerJournalDraft[] {
  const copy: ComposerJournalDraft[] = [];
  for (let i: number = 0; i < drafts.length; i++) {
    copy.push({
      sessionId: drafts[i].sessionId,
      text: drafts[i].text,
      version: drafts[i].version,
      legacy: drafts[i].legacy,
    });
  }
  return copy;
}

function clonePending(pending: ComposerPendingMap): ComposerPendingMap {
  const copy: ComposerPendingMap = [];
  for (let i: number = 0; i < pending.length; i++) {
    const entry: ComposerSessionPending = pending[i];
    copy.push({
      sessionId: entry.sessionId,
      phase: entry.phase,
      requestId: entry.requestId,
      sentText: entry.sentText,
      attempt: entry.attempt,
      draftVersion: entry.draftVersion,
      hadAttachments: entry.hadAttachments,
      queued: entry.queued,
      error: entry.error,
      stopState: entry.stopState,
      stopAttempt: entry.stopAttempt,
      cancelAccepted: entry.cancelAccepted,
      stopNote: entry.stopNote,
      stopError: entry.stopError,
      stopBaselineSeq: entry.stopBaselineSeq,
    });
  }
  return copy;
}

function cloneSessionIds(ids: string[]): string[] {
  const copy: string[] = [];
  for (let i: number = 0; i < ids.length; i++) {
    copy.push(ids[i]);
  }
  return copy;
}

/**
 * Pure ledger transition: add one validated (sessionId, rpcId) confirmation.
 * Empty identity is rejected (returns the input list unchanged); an exact
 * duplicate is idempotent. The caller must have checked outcome.ok and
 * queueRemoveReceiptConfirmsAccepted before calling this helper.
 */
export function recordComposerQueueRemoval(
  removals: ComposerQueueRemoval[],
  sessionId: string,
  rpcId: string,
): ComposerQueueRemoval[] {
  if (sessionId.length === 0 || rpcId.length === 0) {
    return removals;
  }
  for (let i: number = 0; i < removals.length; i++) {
    if (removals[i].sessionId === sessionId && removals[i].rpcId === rpcId) {
      return removals;
    }
  }
  const next: ComposerQueueRemoval[] = removals.slice();
  next.push({ sessionId: sessionId, rpcId: rpcId });
  return next;
}

/** Pure ledger transition: drop one exact confirmation (returns same list if absent). */
export function forgetComposerQueueRemoval(
  removals: ComposerQueueRemoval[],
  sessionId: string,
  rpcId: string,
): ComposerQueueRemoval[] {
  let found: boolean = false;
  for (let i: number = 0; i < removals.length; i++) {
    if (removals[i].sessionId === sessionId && removals[i].rpcId === rpcId) {
      found = true;
      break;
    }
  }
  if (!found) {
    return removals;
  }
  const next: ComposerQueueRemoval[] = [];
  for (let i: number = 0; i < removals.length; i++) {
    if (removals[i].sessionId === sessionId && removals[i].rpcId === rpcId) {
      continue;
    }
    next.push({ sessionId: removals[i].sessionId, rpcId: removals[i].rpcId });
  }
  return next;
}

/**
 * Pure ledger transition: apply confirmed removals to one page pending map.
 * A confirmation releases only a durable pending entry in that same session
 * with the exact non-empty rpcId; the local queued guess is ignored. The
 * reduced attempt is taken from that current entry, exactly like the page
 * release helper. Applied entries are consumed; unmatched (wrong session or
 * rpcId, already idle) entries stay in `remaining` for a later page/load.
 */
export function applyComposerQueueRemovals(
  pending: ComposerPendingMap,
  removals: ComposerQueueRemoval[],
): ComposerQueueRemovalApplication {
  let next: ComposerPendingMap = pending;
  const remaining: ComposerQueueRemoval[] = [];
  const applied: ComposerQueueRemoval[] = [];
  for (let i: number = 0; i < removals.length; i++) {
    const removal: ComposerQueueRemoval = removals[i];
    const current: ComposerSessionPending = composerStateFor(next, removal.sessionId);
    if (isDurableSendPhase(current.phase) && current.requestId.length > 0
      && current.requestId === removal.rpcId && removal.rpcId.length > 0) {
      const released: ComposerPendingMap = releaseQueuedSend(
        next, removal.sessionId, removal.rpcId, current.attempt);
      if (released !== next) {
        next = released;
        applied.push({ sessionId: removal.sessionId, rpcId: removal.rpcId });
        continue;
      }
    }
    remaining.push({ sessionId: removal.sessionId, rpcId: removal.rpcId });
  }
  return { pending: next, remaining: remaining, applied: applied };
}

/** Replace this login's memory-only snapshot. An empty loginTag is a no-op. */
export function rememberComposerMemory(
  loginTag: string,
  drafts: ComposerJournalDraft[],
  pending: ComposerPendingMap,
  clearedSessions: string[] = [],
): void {
  if (loginTag.length === 0) {
    return;
  }
  if (forgottenTags.has(loginTag)) {
    return;
  }
  snapshots.set(loginTag, {
    drafts: cloneDrafts(drafts),
    pending: clonePending(pending),
    clearedSessions: cloneSessionIds(clearedSessions),
  });
}

/** Read a copy of this login's memory-only snapshot, or null for a fresh login. */
export function recallComposerMemory(loginTag: string): ComposerMemorySnapshot | null {
  if (loginTag.length === 0) {
    return null;
  }
  const snapshot: ComposerMemorySnapshot | undefined = snapshots.get(loginTag);
  if (snapshot === undefined) {
    return null;
  }
  return {
    drafts: cloneDrafts(snapshot.drafts),
    pending: clonePending(snapshot.pending),
    clearedSessions: cloneSessionIds(snapshot.clearedSessions),
  };
}

/** Diagnostic/test copy of the confirmed-removal ledger for one login. */
export function recallComposerQueueRemovals(loginTag: string): ComposerQueueRemoval[] {
  if (loginTag.length === 0 || forgottenTags.has(loginTag)) {
    return [];
  }
  const entries: ComposerQueueRemoval[] | undefined = confirmedQueueRemovals.get(loginTag);
  if (entries === undefined) {
    return [];
  }
  const copy: ComposerQueueRemoval[] = [];
  for (let i: number = 0; i < entries.length; i++) {
    copy.push({ sessionId: entries[i].sessionId, rpcId: entries[i].rpcId });
  }
  return copy;
}

/**
 * Register one live page listener for Host-confirmed queue removals of this
 * login. Returns 0 when loginTag is empty or already forgotten, so a stale
 * page cannot listen after logout. The page must unregister on dispose; its
 * callback must also re-check disposed/loginTag before doing anything.
 */
export function registerComposerQueueRemovalListener(
  loginTag: string,
  listener: ComposerQueueRemovalListener,
): number {
  if (loginTag.length === 0 || forgottenTags.has(loginTag)) {
    return 0;
  }
  const id: number = nextQueueRemovalListenerId;
  nextQueueRemovalListenerId += 1;
  const current: ComposerQueueRemovalListenerEntry[] | undefined =
    queueRemovalListeners.get(loginTag);
  const next: ComposerQueueRemovalListenerEntry[] = current === undefined ? [] : current.slice();
  next.push({ id: id, listener: listener });
  queueRemovalListeners.set(loginTag, next);
  return id;
}

/** Remove exactly the listener registered with this login and id (no-op otherwise). */
export function unregisterComposerQueueRemovalListener(loginTag: string, id: number): void {
  if (loginTag.length === 0 || id <= 0) {
    return;
  }
  const current: ComposerQueueRemovalListenerEntry[] | undefined =
    queueRemovalListeners.get(loginTag);
  if (current === undefined) {
    return;
  }
  const next: ComposerQueueRemovalListenerEntry[] = [];
  for (let i: number = 0; i < current.length; i++) {
    if (current[i].id === id) {
      continue;
    }
    next.push(current[i]);
  }
  if (next.length === 0) {
    queueRemovalListeners.delete(loginTag);
  } else {
    queueRemovalListeners.set(loginTag, next);
  }
}

/**
 * Deliver ledger entries to registered listeners, newest registration first.
 * The first listener that reports a real release consumes that exact entry;
 * delivery stops for that entry so two page instances never both run the
 * release side effects. Entries with no matching active page stay pending.
 */
export function drainComposerQueueRemovals(loginTag: string): void {
  if (loginTag.length === 0 || forgottenTags.has(loginTag)) {
    return;
  }
  const entries: ComposerQueueRemoval[] | undefined = confirmedQueueRemovals.get(loginTag);
  if (entries === undefined || entries.length === 0) {
    return;
  }
  const registrations: ComposerQueueRemovalListenerEntry[] | undefined =
    queueRemovalListeners.get(loginTag);
  if (registrations === undefined || registrations.length === 0) {
    return;
  }
  const listeners: ComposerQueueRemovalListenerEntry[] = registrations.slice();
  const snapshot: ComposerQueueRemoval[] = entries.slice();
  for (let i: number = 0; i < snapshot.length; i++) {
    if (forgottenTags.has(loginTag)) {
      return;
    }
    const removal: ComposerQueueRemoval = snapshot[i];
    let applied: boolean = false;
    for (let j: number = listeners.length - 1; j >= 0; j--) {
      let released: boolean = false;
      try {
        released = listeners[j].listener(removal.sessionId, removal.rpcId);
      } catch (error) {
        released = false;
      }
      if (released) {
        applied = true;
        break;
      }
    }
    if (!applied || forgottenTags.has(loginTag)) {
      continue;
    }
    const current: ComposerQueueRemoval[] | undefined = confirmedQueueRemovals.get(loginTag);
    if (current === undefined) {
      continue;
    }
    const remaining: ComposerQueueRemoval[] = forgetComposerQueueRemoval(
      current, removal.sessionId, removal.rpcId);
    if (remaining.length === 0) {
      confirmedQueueRemovals.delete(loginTag);
    } else {
      confirmedQueueRemovals.set(loginTag, remaining);
    }
  }
}

/**
 * Record a Host-confirmed queue removal received by a page (including one
 * that is already disposed and therefore must not touch its dead map or
 * remember/flush it), then reach a live page listener if one is registered.
 * The caller must have proven outcome.ok and explicit accepted:true via
 * queueRemoveReceiptConfirmsAccepted; empty session/rpcId and forgotten logins
 * are rejected here too.
 */
export function reportComposerQueueRemoval(
  loginTag: string,
  sessionId: string,
  rpcId: string,
): void {
  if (loginTag.length === 0 || forgottenTags.has(loginTag)) {
    return;
  }
  if (sessionId.length === 0 || rpcId.length === 0) {
    return;
  }
  const before: ComposerQueueRemoval[] | undefined = confirmedQueueRemovals.get(loginTag);
  const base: ComposerQueueRemoval[] = before === undefined ? [] : before;
  const next: ComposerQueueRemoval[] = recordComposerQueueRemoval(base, sessionId, rpcId);
  if (next !== base) {
    confirmedQueueRemovals.set(loginTag, next);
  }
  drainComposerQueueRemovals(loginTag);
}

/** Logout/unpair: that login tag can never be reused, but clear memory too. */
export function forgetComposerMemory(loginTag: string): void {
  snapshots.delete(loginTag);
  confirmedQueueRemovals.delete(loginTag);
  queueRemovalListeners.delete(loginTag);
  if (loginTag.length > 0) {
    forgottenTags.add(loginTag);
  }
}

/** Test/diagnostic helper: only memory, never any persistent store. */
export function forgetAllComposerMemory(): void {
  snapshots.clear();
  confirmedQueueRemovals.clear();
  queueRemovalListeners.clear();
  forgottenTags.clear();
}
