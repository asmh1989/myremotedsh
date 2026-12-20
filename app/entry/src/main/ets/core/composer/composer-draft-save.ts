/**
 * P2-04 draft-save truth: pure state for the native composer's "本机保存" footer.
 *
 * The page used to keep only a boolean + a free-form note. It claimed
 * "已加密保存本机" as soon as the draft was non-empty and saving was enabled,
 * even before any save had run, after a failed save, and after an edit that
 * was not saved yet. Late save/load/clear callbacks could also overwrite a
 * newer draft's state because nothing identified the revision they were for.
 *
 * This state machine keeps the footer truthful:
 * - Every edit/load merge/clear/toggle bumps `revision`; every save attempt
 *   bumps `saveToken`. Save callbacks apply only with the exact
 *   (revision, saveToken) they were started for. Late success/failure and
 *   stale clear/load results return the same state object (no-op).
 * - `savePhase === 'saved'` means "the bounded snapshot produced for this
 *   revision was acknowledged by ComposerDraftStore.save()". It does not mean
 *   every draft fits the bound: the page checks whether the acknowledged
 *   payload still contains the currently visible draft and passes a non-empty
 *   `currentDraftUnsavedReason` to composerDraftSaveFooterText() when it does
 *   not (oversized/blank/over-budget entries are dropped by serialization).
 * - `loadPhase` covers opt-in load success/failure; `clearPhase` covers an
 *   in-page clear / toggle-off clear until storage reports success or failure.
 * - Nothing here reads or writes storage, timers, transport or UI.
 */

/** Result of the most recent bounded snapshot save attempt. */
export type ComposerDraftSavePhase = 'off' | 'pending' | 'saved' | 'failed';

/** State of the opt-in load of stored drafts. */
export type ComposerDraftLoadPhase = 'idle' | 'loading' | 'done' | 'failed';

/** State of an explicit clear / toggle-off clear request. */
export type ComposerDraftClearPhase = 'idle' | 'clearing' | 'cleared' | 'failed';

export interface ComposerDraftSaveState {
  readonly enabled: boolean;
  /** Bumped by every edit/load merge/clear/toggle; guards stale save results. */
  readonly revision: number;
  /** Bumped by every save start; distinguishes same-revision save attempts. */
  readonly saveToken: number;
  readonly savePhase: ComposerDraftSavePhase;
  readonly saveError: string;
  readonly loadPhase: ComposerDraftLoadPhase;
  readonly loadError: string;
  readonly clearPhase: ComposerDraftClearPhase;
  readonly clearError: string;
}

interface ComposerDraftSavePatch {
  readonly enabled?: boolean;
  readonly revision?: number;
  readonly saveToken?: number;
  readonly savePhase?: ComposerDraftSavePhase;
  readonly saveError?: string;
  readonly loadPhase?: ComposerDraftLoadPhase;
  readonly loadError?: string;
  readonly clearPhase?: ComposerDraftClearPhase;
  readonly clearError?: string;
}

function patchDraftSaveState(
  state: ComposerDraftSaveState,
  patch: ComposerDraftSavePatch,
): ComposerDraftSaveState {
  return {
    enabled: patch.enabled !== undefined ? patch.enabled : state.enabled,
    revision: patch.revision !== undefined ? patch.revision : state.revision,
    saveToken: patch.saveToken !== undefined ? patch.saveToken : state.saveToken,
    savePhase: patch.savePhase !== undefined ? patch.savePhase : state.savePhase,
    saveError: patch.saveError !== undefined ? patch.saveError : state.saveError,
    loadPhase: patch.loadPhase !== undefined ? patch.loadPhase : state.loadPhase,
    loadError: patch.loadError !== undefined ? patch.loadError : state.loadError,
    clearPhase: patch.clearPhase !== undefined ? patch.clearPhase : state.clearPhase,
    clearError: patch.clearError !== undefined ? patch.clearError : state.clearError,
  };
}

/** State for a page whose "本机保存" opt-in is off and nothing was loaded yet. */
export function emptyComposerDraftSaveState(): ComposerDraftSaveState {
  return {
    enabled: false,
    revision: 0,
    saveToken: 0,
    savePhase: 'off',
    saveError: '',
    loadPhase: 'idle',
    loadError: '',
    clearPhase: 'idle',
    clearError: '',
  };
}

/**
 * Turn the opt-in on (or start the initial load when the saved setting is on).
 * The previous saved/error/clear truth is invalidated; `savePhase` becomes
 * pending so nothing claims "已加密保存本机" until a fresh save for the new
 * revision returns true.
 */
export function enableDraftSave(state: ComposerDraftSaveState): ComposerDraftSaveState {
  return patchDraftSaveState(state, {
    enabled: true,
    revision: state.revision + 1,
    saveToken: state.saveToken + 1,
    savePhase: 'pending',
    saveError: '',
    loadPhase: 'loading',
    loadError: '',
    clearPhase: 'idle',
    clearError: '',
  });
}

/**
 * Turn the opt-in off. Any save already in flight is invalidated by the new
 * revision/saveToken. The caller must then issue the storage clear and report
 * its real result with markDraftClearSucceeded / markDraftClearFailed.
 */
export function disableDraftSave(state: ComposerDraftSaveState): ComposerDraftSaveState {
  return patchDraftSaveState(state, {
    enabled: false,
    revision: state.revision + 1,
    saveToken: state.saveToken + 1,
    savePhase: 'off',
    saveError: '',
    loadPhase: 'idle',
    loadError: '',
    clearPhase: 'clearing',
    clearError: '',
  });
}

/**
 * A real user edit of the visible draft. With saving on, the new revision is
 * immediately pending (no "saved" claim until a save for it returns true), and
 * every in-flight save/clear result keyed to an older revision is ignored.
 * While saving is off only the stale "cleared/clear failed" message is retired
 * (matching the old note clearing on edit); an in-flight clear keeps running.
 */
export function markDraftSaveEdited(state: ComposerDraftSaveState): ComposerDraftSaveState {
  if (!state.enabled) {
    if (state.clearPhase === 'cleared' || state.clearPhase === 'failed') {
      return patchDraftSaveState(state, { clearPhase: 'idle', clearError: '' });
    }
    return state;
  }
  return patchDraftSaveState(state, {
    revision: state.revision + 1,
    saveToken: state.saveToken + 1,
    savePhase: 'pending',
    saveError: '',
    // Keep a running load so its result can still merge (the page overlays
    // in-memory drafts on top of it and then saves the merged map). A failed
    // load is replaced by this newer pending save truth.
    loadPhase: state.loadPhase === 'failed' ? 'idle' : state.loadPhase,
    loadError: state.loadPhase === 'failed' ? '' : state.loadError,
    clearPhase: 'idle',
    clearError: '',
  });
}

/**
 * Start one save attempt for the current revision. Returns the same state
 * when saving is off, a clear request is in flight (no save should race the
 * removal), or the opt-in load is still running: saving the pre-merge map
 * before the stored drafts were read/overlaid could overwrite them, and the
 * load result bumps the revision and asks the page to save the merged map.
 * The caller must not issue a save when this returns the same state.
 */
export function beginDraftSave(state: ComposerDraftSaveState): ComposerDraftSaveState {
  if (!state.enabled || state.clearPhase === 'clearing' || state.loadPhase === 'loading') {
    return state;
  }
  return patchDraftSaveState(state, {
    saveToken: state.saveToken + 1,
    savePhase: 'pending',
    saveError: '',
    clearPhase: 'idle',
    clearError: '',
  });
}

/**
 * Apply a save success only when it belongs to the revision and attempt that
 * is still current. Duplicate/stale/disabled successes are no-ops, so an old
 * slow save can never mark newer text (or a toggled-off page) as saved.
 */
export function markDraftSaved(
  state: ComposerDraftSaveState,
  revision: number,
  saveToken: number,
): ComposerDraftSaveState {
  if (!state.enabled) {
    return state;
  }
  if (state.revision !== revision || state.saveToken !== saveToken) {
    return state;
  }
  if (state.savePhase !== 'pending') {
    return state;
  }
  return patchDraftSaveState(state, {
    savePhase: 'saved',
    saveError: '',
    loadPhase: state.loadPhase === 'failed' ? 'done' : state.loadPhase,
    loadError: state.loadPhase === 'failed' ? '' : state.loadError,
  });
}

/**
 * Apply a save failure only to the still-current attempt. A late failure from
 * older text never paints the new draft as failed, and a success already
 * recorded for this attempt is never downgraded.
 */
export function markDraftSaveFailed(
  state: ComposerDraftSaveState,
  revision: number,
  saveToken: number,
  error: string,
): ComposerDraftSaveState {
  if (!state.enabled) {
    return state;
  }
  if (state.revision !== revision || state.saveToken !== saveToken) {
    return state;
  }
  if (state.savePhase !== 'pending') {
    return state;
  }
  return patchDraftSaveState(state, {
    savePhase: 'failed',
    saveError: error.length > 0 ? error : '本机草稿未能写入',
  });
}

/**
 * The opt-in load returned a readable payload. The merge changes the draft
 * map, so bump the revision and require a fresh save of the merged snapshot;
 * the old "pending" (or an in-flight save of pre-merge text) must not be
 * mistaken for saved.
 */
export function markDraftLoadSucceeded(state: ComposerDraftSaveState): ComposerDraftSaveState {
  if (!state.enabled || state.loadPhase !== 'loading') {
    return state;
  }
  return patchDraftSaveState(state, {
    revision: state.revision + 1,
    saveToken: state.saveToken + 1,
    savePhase: 'pending',
    saveError: '',
    loadPhase: 'done',
    loadError: '',
    clearPhase: 'idle',
    clearError: '',
  });
}

/** The opt-in load failed. Kept visible until a newer action/save resolves it. */
export function markDraftLoadFailed(
  state: ComposerDraftSaveState,
  error: string,
): ComposerDraftSaveState {
  if (!state.enabled || state.loadPhase !== 'loading') {
    return state;
  }
  return patchDraftSaveState(state, {
    loadPhase: 'failed',
    loadError: error.length > 0 ? error : '本机草稿读取失败',
  });
}

/**
 * Begin an explicit clear (or the clear after switching the opt-in off).
 * Every in-flight save is invalidated; a load still running is retired
 * because the caller also invalidates its token. `enabled` is retained: a
 * plain "清除" keeps saving on, a toggle-off already set it false.
 */
export function beginDraftClear(state: ComposerDraftSaveState): ComposerDraftSaveState {
  return patchDraftSaveState(state, {
    revision: state.revision + 1,
    saveToken: state.saveToken + 1,
    savePhase: 'pending',
    saveError: '',
    loadPhase: 'idle',
    loadError: '',
    clearPhase: 'clearing',
    clearError: '',
  });
}

/** Storage confirmed the stored drafts are gone (and was not superseded). */
export function markDraftClearSucceeded(
  state: ComposerDraftSaveState,
  revision: number,
): ComposerDraftSaveState {
  if (state.clearPhase !== 'clearing' || state.revision !== revision) {
    return state;
  }
  return patchDraftSaveState(state, {
    clearPhase: 'cleared',
    clearError: '',
  });
}

/** Storage could not confirm the clear; the old stored drafts may still exist. */
export function markDraftClearFailed(
  state: ComposerDraftSaveState,
  revision: number,
  error: string,
): ComposerDraftSaveState {
  if (state.clearPhase !== 'clearing' || state.revision !== revision) {
    return state;
  }
  return patchDraftSaveState(state, {
    clearPhase: 'failed',
    clearError: error.length > 0 ? error : '本机草稿清除失败',
  });
}

/**
 * Footer copy for the composer's "本机保存" line. The only place that says
 * "已加密保存本机" is the saved branch, and even there it is overridden when
 * `currentDraftUnsavedReason` says the acknowledged bounded snapshot dropped
 * the currently visible draft. Other branches state pending/failure honestly.
 */
export function composerDraftSaveFooterText(
  state: ComposerDraftSaveState,
  draftLength: number,
  currentDraftUnsavedReason: string = '',
): string {
  if (!state.enabled) {
    if (state.clearPhase === 'clearing') {
      return '本机保存已关闭 · 正在清除本机保存的草稿…';
    }
    if (state.clearPhase === 'failed') {
      return '本机保存已关闭，但清除本机草稿失败：' + state.clearError + '；本机可能仍保留旧草稿';
    }
    if (state.clearPhase === 'cleared') {
      return '已关闭并清除本机保存的草稿';
    }
    if (draftLength > 0) {
      return draftLength + ' 字 · 草稿仅本次运行（未开启本机保存）';
    }
    return '可用输入法换行；运行中可“排队”或停止本轮';
  }
  if (state.clearPhase === 'clearing') {
    return '正在清除本机保存的草稿…（尚未确认）';
  }
  if (state.clearPhase === 'failed') {
    return '清除本机保存的草稿失败：' + state.clearError + '；本机可能仍保留旧草稿';
  }
  if (state.clearPhase === 'cleared') {
    return '已清除本机保存的草稿';
  }
  if (state.savePhase === 'failed') {
    return '未保存：' + state.saveError + '；当前文字仅本次运行保留（可减少文字或清除）';
  }
  if (state.savePhase === 'saved') {
    if (currentDraftUnsavedReason.length > 0) {
      return '未保存：' + currentDraftUnsavedReason + '；当前文字仅本次运行保留（可减少文字或清除）';
    }
    return draftLength > 0
      ? draftLength + ' 字 · 已加密保存本机（超长/超量仅本次运行）'
      : '本机保存已开启 · 草稿将按会话加密保存';
  }
  if (state.loadPhase === 'loading') {
    return '本机保存已开启 · 正在读取本机草稿…（当前文字尚未写入本机）';
  }
  if (state.loadPhase === 'failed') {
    return '读取本机草稿失败：' + state.loadError + '；本机保存仍开启，当前文字尚未确认写入本机';
  }
  if (draftLength > 0) {
    return draftLength + ' 字 · 保存中…（尚未写入本机）';
  }
  return '本机保存已开启 · 正在保存本机草稿…（尚未写入本机）';
}

/**
 * MF-2 D1: page-level barrier for journal snapshots while a send's marker
 * save is unresolved.
 *
 * The marker save is the save-before-send barrier. A draft flush started
 * while that save is in flight would capture the still-posting pending map
 * and be queued behind it in the store's FIFO. If the first save resolves
 * false/rejects, that queued snapshot could still write the marker for a
 * request that was never dispatched. Therefore any ordinary flush requested
 * while one or more send-marker saves are unresolved is remembered, not
 * queued. When the last send save settles, the page rebuilds the snapshot
 * from the current (already-failed/no-marker) state and flushes once.
 *
 * Pure and tiny so the interleaving (including two sessions' sends, Back or
 * unmount flushes) is unit-testable without a page or storage.
 */
export interface ComposerDraftFlushBarrier {
  readonly sendSavesInFlight: number;
  readonly flushPending: boolean;
}

export interface ComposerDraftFlushEnd {
  readonly barrier: ComposerDraftFlushBarrier;
  /** True when the page should flush a fresh snapshot now. */
  readonly flush: boolean;
}

export function emptyComposerDraftFlushBarrier(): ComposerDraftFlushBarrier {
  return { sendSavesInFlight: 0, flushPending: false };
}

/** A send's saveJournal(marker snapshot) is about to be queued. */
export function beginComposerSendSave(barrier: ComposerDraftFlushBarrier): ComposerDraftFlushBarrier {
  return { sendSavesInFlight: barrier.sendSavesInFlight + 1, flushPending: barrier.flushPending };
}

/** An ordinary flush was requested while a send-marker save is unresolved. */
export function deferComposerDraftFlush(barrier: ComposerDraftFlushBarrier): ComposerDraftFlushBarrier {
  if (barrier.sendSavesInFlight === 0 || barrier.flushPending) {
    return barrier;
  }
  return { sendSavesInFlight: barrier.sendSavesInFlight, flushPending: true };
}

/**
 * One send-marker save settled (resolved true/false or rejected). `requestFlush`
 * is true when the caller knows the captured state may still be on disk or a
 * queued snapshot captured while posting may have written. The flush is
 * released only after every in-flight send save has settled, and only once.
 */
export function endComposerSendSave(
  barrier: ComposerDraftFlushBarrier,
  requestFlush: boolean,
): ComposerDraftFlushEnd {
  const inFlight: number = barrier.sendSavesInFlight > 0 ? barrier.sendSavesInFlight - 1 : 0;
  const pending: boolean = barrier.flushPending || requestFlush;
  if (inFlight > 0) {
    return { barrier: { sendSavesInFlight: inFlight, flushPending: pending }, flush: false };
  }
  return { barrier: { sendSavesInFlight: 0, flushPending: false }, flush: pending };
}
