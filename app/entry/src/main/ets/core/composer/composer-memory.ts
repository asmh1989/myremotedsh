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
import type { ComposerPendingMap, ComposerSessionPending } from './composer-pending';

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

const snapshots: Map<string, ComposerMemorySnapshot> = new Map<string, ComposerMemorySnapshot>();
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

/** Logout/unpair: that login tag can never be reused, but clear memory too. */
export function forgetComposerMemory(loginTag: string): void {
  snapshots.delete(loginTag);
  if (loginTag.length > 0) {
    forgottenTags.add(loginTag);
  }
}

/** Test/diagnostic helper: only memory, never any persistent store. */
export function forgetAllComposerMemory(): void {
  snapshots.clear();
  forgottenTags.clear();
}
