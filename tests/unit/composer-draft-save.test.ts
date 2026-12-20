import test from 'node:test';
import assert from 'node:assert/strict';

import {
  beginComposerSendSave,
  beginDraftClear,
  beginDraftSave,
  composerDraftSaveFooterText,
  deferComposerDraftFlush,
  disableDraftSave,
  emptyComposerDraftFlushBarrier,
  emptyComposerDraftSaveState,
  enableDraftSave,
  endComposerSendSave,
  markDraftClearFailed,
  markDraftClearSucceeded,
  markDraftLoadFailed,
  markDraftLoadSucceeded,
  markDraftSaveEdited,
  markDraftSaveFailed,
  markDraftSaved,
} from '../../app/entry/src/main/ets/core/composer/composer-draft-save.ts';
import type {
  ComposerDraftFlushBarrier,
  ComposerDraftSaveState,
} from '../../app/entry/src/main/ets/core/composer/composer-draft-save.ts';

const SAVED_PHRASE = '已加密保存本机';

function loadedPending(): ComposerDraftSaveState {
  return markDraftLoadSucceeded(enableDraftSave(emptyComposerDraftSaveState()));
}

/** enabled + load done + one acknowledged save for that revision. */
function savedState(): ComposerDraftSaveState {
  const started: ComposerDraftSaveState = beginDraftSave(loadedPending());
  return markDraftSaved(started, started.revision, started.saveToken);
}

test('P2-04 draft-save truth: initial and disabled footer never claim a local save', () => {
  const empty: ComposerDraftSaveState = emptyComposerDraftSaveState();
  assert.equal(empty.enabled, false);
  assert.equal(empty.savePhase, 'off');
  assert.equal(empty.loadPhase, 'idle');
  assert.equal(empty.clearPhase, 'idle');
  assert.equal(composerDraftSaveFooterText(empty, 0), '可用输入法换行；运行中可“排队”或停止本轮');
  const withDraft: string = composerDraftSaveFooterText(empty, 3);
  assert.ok(withDraft.includes('草稿仅本次运行（未开启本机保存）'));
  assert.ok(!withDraft.includes(SAVED_PHRASE));

  const loading: ComposerDraftSaveState = enableDraftSave(empty);
  assert.equal(loading.enabled, true);
  assert.equal(loading.loadPhase, 'loading');
  assert.equal(loading.savePhase, 'pending');
  const loadingText: string = composerDraftSaveFooterText(loading, 3);
  assert.ok(loadingText.includes('正在读取本机草稿'));
  assert.ok(loadingText.includes('尚未写入本机'));
  assert.ok(!loadingText.includes(SAVED_PHRASE));
  assert.ok(!composerDraftSaveFooterText(loading, 0).includes(SAVED_PHRASE));
});

test('P2-04 draft-save truth: load success leaves pending; only a matching acknowledged save is saved', () => {
  const enabled: ComposerDraftSaveState = enableDraftSave(emptyComposerDraftSaveState());
  const afterLoad: ComposerDraftSaveState = markDraftLoadSucceeded(enabled);
  assert.equal(afterLoad.loadPhase, 'done');
  assert.equal(afterLoad.savePhase, 'pending');
  assert.ok(afterLoad.revision > enabled.revision);
  const pendingText: string = composerDraftSaveFooterText(afterLoad, 4);
  assert.ok(pendingText.includes('保存中…（尚未写入本机）'));
  assert.ok(!pendingText.includes(SAVED_PHRASE));

  const started: ComposerDraftSaveState = beginDraftSave(afterLoad);
  assert.equal(started.savePhase, 'pending');
  assert.ok(started.saveToken > afterLoad.saveToken);
  // Wrong token / wrong revision never mark saved.
  assert.equal(markDraftSaved(started, started.revision, started.saveToken - 1), started);
  assert.equal(markDraftSaved(started, started.revision - 1, started.saveToken), started);
  assert.equal(markDraftSaved(afterLoad, started.revision, started.saveToken), afterLoad);
  assert.ok(!composerDraftSaveFooterText(started, 4).includes(SAVED_PHRASE));

  const done: ComposerDraftSaveState = markDraftSaved(started, started.revision, started.saveToken);
  assert.equal(done.savePhase, 'saved');
  assert.ok(composerDraftSaveFooterText(done, 4).includes(SAVED_PHRASE));
  // Duplicate/extra success for the already-saved attempt is a no-op.
  assert.equal(markDraftSaved(done, done.revision, done.saveToken), done);
  // A saved empty draft uses the old neutral enabled copy, never "已加密保存本机".
  const emptySaved: string = composerDraftSaveFooterText(done, 0);
  assert.ok(!emptySaved.includes(SAVED_PHRASE));
  assert.ok(emptySaved.includes('本机保存已开启'));
});

test('P2-04 draft-save truth: an edit becomes pending and late save callbacks for the old revision are ignored', () => {
  const done: ComposerDraftSaveState = savedState();
  const edited: ComposerDraftSaveState = markDraftSaveEdited(done);
  assert.equal(edited.savePhase, 'pending');
  assert.equal(edited.revision, done.revision + 1);
  assert.ok(edited.saveToken > done.saveToken);
  assert.ok(composerDraftSaveFooterText(edited, 4).includes('保存中…（尚未写入本机）'));
  assert.ok(!composerDraftSaveFooterText(edited, 4).includes(SAVED_PHRASE));

  // Slow success/failure for the previous text cannot mark the new text.
  assert.equal(markDraftSaved(edited, done.revision, done.saveToken), edited);
  assert.equal(markDraftSaveFailed(edited, done.revision, done.saveToken, '超过本机保存上限'), edited);
  assert.ok(!composerDraftSaveFooterText(edited, 4).includes(SAVED_PHRASE));

  const started: ComposerDraftSaveState = beginDraftSave(edited);
  const next: ComposerDraftSaveState = markDraftSaved(started, started.revision, started.saveToken);
  assert.ok(composerDraftSaveFooterText(next, 4).includes(SAVED_PHRASE));
});

test('P2-04 draft-save truth: failed save says unsaved/limit honestly and can be resolved by a newer save', () => {
  const pending: ComposerDraftSaveState = beginDraftSave(loadedPending());
  const limit: ComposerDraftSaveState = markDraftSaveFailed(
    pending, pending.revision, pending.saveToken, '超过本机保存上限');
  assert.equal(limit.savePhase, 'failed');
  const limitText: string = composerDraftSaveFooterText(limit, 4);
  assert.equal(limitText, '未保存：超过本机保存上限；当前文字仅本次运行保留（可减少文字或清除）');
  assert.ok(!limitText.includes(SAVED_PHRASE));
  // A failed attempt cannot be turned into saved after the fact.
  assert.equal(markDraftSaved(limit, limit.revision, limit.saveToken), limit);
  // Editing clears the failure and becomes pending again.
  const edited: ComposerDraftSaveState = markDraftSaveEdited(limit);
  assert.equal(edited.savePhase, 'pending');
  assert.equal(edited.saveError, '');
  assert.ok(!composerDraftSaveFooterText(edited, 4).includes('未保存：'));

  const pending2: ComposerDraftSaveState = beginDraftSave(edited);
  const generic: ComposerDraftSaveState = markDraftSaveFailed(
    pending2, pending2.revision, pending2.saveToken, '本机草稿未能写入（存储不可用）');
  assert.ok(composerDraftSaveFooterText(generic, 4).includes('未保存：本机草稿未能写入（存储不可用）'));
  assert.ok(composerDraftSaveFooterText(generic, 4).includes('当前文字仅本次运行保留'));

  // A successful save whose bounded payload dropped the visible draft must
  // not show "已加密保存本机" either (oversized/over-budget coverage check).
  const coverageText: string = composerDraftSaveFooterText(savedState(), 4, '超过本机保存上限');
  assert.equal(coverageText, '未保存：超过本机保存上限；当前文字仅本次运行保留（可减少文字或清除）');
  assert.ok(!coverageText.includes(SAVED_PHRASE));
});

test('P2-04 draft-save truth: load failure is visible, stale load results are ignored, later save recovers', () => {
  const enabled: ComposerDraftSaveState = enableDraftSave(emptyComposerDraftSaveState());
  const failed: ComposerDraftSaveState = markDraftLoadFailed(enabled, '本机草稿读取失败');
  assert.equal(failed.loadPhase, 'failed');
  const failedText: string = composerDraftSaveFooterText(failed, 3);
  assert.ok(failedText.includes('读取本机草稿失败：本机草稿读取失败'));
  assert.ok(failedText.includes('尚未确认写入本机'));
  assert.ok(!failedText.includes(SAVED_PHRASE));

  // Stale load result after toggle-off / revoke is a no-op.
  const off: ComposerDraftSaveState = disableDraftSave(enabled);
  assert.equal(markDraftLoadFailed(off, 'late failure'), off);
  assert.equal(markDraftLoadSucceeded(off), off);
  const emptyState: ComposerDraftSaveState = emptyComposerDraftSaveState();
  assert.equal(markDraftLoadSucceeded(emptyState), emptyState);
  const failedOnce: ComposerDraftSaveState = markDraftLoadFailed(enabled, 'x');
  assert.equal(markDraftLoadSucceeded(failedOnce), failedOnce);

  // An edit after a failed load moves to pending (new save truth).
  const edited: ComposerDraftSaveState = markDraftSaveEdited(failed);
  assert.equal(edited.loadPhase, 'idle');
  assert.equal(edited.savePhase, 'pending');
  assert.ok(composerDraftSaveFooterText(edited, 3).includes('保存中…（尚未写入本机）'));

  // A later acknowledged save shows saved and retires the load failure.
  const started: ComposerDraftSaveState = beginDraftSave(failed);
  const done: ComposerDraftSaveState = markDraftSaved(started, started.revision, started.saveToken);
  assert.equal(done.savePhase, 'saved');
  assert.ok(composerDraftSaveFooterText(done, 3).includes(SAVED_PHRASE));
});

test('P2-04 draft-save truth: toggle-off shows clearing until storage confirms and stale saves never report saved', () => {
  const done: ComposerDraftSaveState = savedState();
  const off: ComposerDraftSaveState = disableDraftSave(done);
  assert.equal(off.enabled, false);
  assert.equal(off.clearPhase, 'clearing');
  assert.equal(off.savePhase, 'off');
  assert.ok(off.revision > done.revision);
  assert.ok(off.saveToken > done.saveToken);
  assert.equal(composerDraftSaveFooterText(off, 3), '本机保存已关闭 · 正在清除本机保存的草稿…');
  assert.ok(!composerDraftSaveFooterText(off, 3).includes(SAVED_PHRASE));

  // Late save success for the pre-toggle snapshot: ignored, no saved claim.
  assert.equal(markDraftSaved(off, done.revision, done.saveToken), off);
  assert.equal(markDraftSaved(off, off.revision, off.saveToken), off);
  assert.ok(!composerDraftSaveFooterText(off, 3).includes(SAVED_PHRASE));

  const clearFailed: ComposerDraftSaveState = markDraftClearFailed(off, off.revision, '本机存储删除失败');
  const failedText: string = composerDraftSaveFooterText(clearFailed, 3);
  assert.ok(failedText.includes('清除本机草稿失败：本机存储删除失败'));
  assert.ok(failedText.includes('本机可能仍保留旧草稿'));
  assert.ok(!failedText.includes(SAVED_PHRASE));
  // A success for an already failed clear (or wrong revision) is a no-op.
  assert.equal(markDraftClearSucceeded(clearFailed, off.revision), clearFailed);
  assert.equal(markDraftClearSucceeded(off, off.revision - 1), off);

  const cleared: ComposerDraftSaveState = markDraftClearSucceeded(off, off.revision);
  assert.equal(cleared.clearPhase, 'cleared');
  assert.equal(composerDraftSaveFooterText(cleared, 0), '已关闭并清除本机保存的草稿');
  // Editing while disabled retires the old clear message back to the neutral hint.
  assert.equal(composerDraftSaveFooterText(markDraftSaveEdited(cleared), 0),
    '可用输入法换行；运行中可“排队”或停止本轮');
});

test('P2-04 draft-save truth: clear-while-enabled invalidates in-flight saves and late clear results', () => {
  const done: ComposerDraftSaveState = savedState();
  const clearing: ComposerDraftSaveState = beginDraftClear(done);
  assert.equal(clearing.enabled, true);
  assert.equal(clearing.clearPhase, 'clearing');
  assert.equal(clearing.savePhase, 'pending');
  assert.ok(composerDraftSaveFooterText(clearing, 3).includes('正在清除本机保存的草稿'));
  assert.equal(markDraftSaved(clearing, done.revision, done.saveToken), clearing);

  const cleared: ComposerDraftSaveState = markDraftClearSucceeded(clearing, clearing.revision);
  assert.equal(composerDraftSaveFooterText(cleared, 0), '已清除本机保存的草稿');
  const failed: ComposerDraftSaveState = markDraftClearFailed(clearing, clearing.revision, '本机存储删除失败');
  const failedText: string = composerDraftSaveFooterText(failed, 0);
  assert.ok(failedText.includes('清除本机保存的草稿失败：本机存储删除失败'));
  assert.ok(failedText.includes('本机可能仍保留旧草稿'));
  assert.ok(!failedText.includes(SAVED_PHRASE));

  // Edit while clearing: new revision pending; the old clear result must not win.
  const edited: ComposerDraftSaveState = markDraftSaveEdited(clearing);
  assert.equal(edited.clearPhase, 'idle');
  assert.equal(edited.savePhase, 'pending');
  assert.equal(markDraftClearSucceeded(edited, clearing.revision), edited);
  assert.equal(markDraftClearFailed(edited, clearing.revision, 'late failure'), edited);
  assert.ok(composerDraftSaveFooterText(edited, 3).includes('保存中…（尚未写入本机）'));
  assert.ok(!composerDraftSaveFooterText(edited, 3).includes(SAVED_PHRASE));

  // No save may start while a clear is in flight; a disabled state never starts one.
  assert.equal(beginDraftSave(clearing), clearing);
  const emptyState: ComposerDraftSaveState = emptyComposerDraftSaveState();
  assert.equal(beginDraftSave(emptyState), emptyState);
});

test('P2-04 draft-save truth: toggling back on during a pending clear ignores the old clear result', () => {
  const off: ComposerDraftSaveState = disableDraftSave(savedState());
  const on: ComposerDraftSaveState = enableDraftSave(off);
  assert.equal(on.enabled, true);
  assert.equal(on.loadPhase, 'loading');
  assert.equal(on.clearPhase, 'idle');
  assert.equal(markDraftClearSucceeded(on, off.revision), on);
  assert.equal(markDraftClearFailed(on, off.revision, 'late failure'), on);
  assert.ok(composerDraftSaveFooterText(on, 0).includes('正在读取本机草稿'));
  assert.ok(!composerDraftSaveFooterText(on, 0).includes(SAVED_PHRASE));
  assert.equal(markDraftLoadSucceeded(on).savePhase, 'pending');
});

test('P2-04 draft-save truth: a second save attempt for the same revision supersedes the first callback', () => {
  const pending: ComposerDraftSaveState = loadedPending();
  const first: ComposerDraftSaveState = beginDraftSave(pending);
  const second: ComposerDraftSaveState = beginDraftSave(first);
  assert.equal(second.revision, first.revision);
  assert.ok(second.saveToken > first.saveToken);
  assert.equal(markDraftSaved(second, first.revision, first.saveToken), second);
  assert.equal(markDraftSaveFailed(second, first.revision, first.saveToken, 'late'), second);
  assert.equal(markDraftSaved(second, second.revision, second.saveToken).savePhase, 'saved');
});

test('P2-04 draft-save truth: no save starts over an in-flight load; the merged snapshot is saved afterwards', () => {
  const enabled: ComposerDraftSaveState = enableDraftSave(emptyComposerDraftSaveState());
  const editedWhileLoading: ComposerDraftSaveState = markDraftSaveEdited(enabled);
  assert.equal(editedWhileLoading.loadPhase, 'loading');
  assert.equal(editedWhileLoading.savePhase, 'pending');
  // Pre-merge text must not overwrite stored drafts that have not been read/merged yet.
  assert.equal(beginDraftSave(editedWhileLoading), editedWhileLoading);
  assert.ok(!composerDraftSaveFooterText(editedWhileLoading, 3).includes(SAVED_PHRASE));

  // The load result bumps revision/token: a callback keyed to the old edit is
  // stale and cannot mark the merged snapshot as saved.
  const merged: ComposerDraftSaveState = markDraftLoadSucceeded(editedWhileLoading);
  assert.equal(merged.savePhase, 'pending');
  assert.equal(merged.loadPhase, 'done');
  assert.equal(markDraftSaved(merged, editedWhileLoading.revision, editedWhileLoading.saveToken), merged);
  assert.ok(!composerDraftSaveFooterText(merged, 3).includes(SAVED_PHRASE));

  // Only after the load resolves can a save for the merged revision start.
  const started: ComposerDraftSaveState = beginDraftSave(merged);
  assert.notEqual(started, merged);
  const done: ComposerDraftSaveState = markDraftSaved(started, started.revision, started.saveToken);
  assert.ok(composerDraftSaveFooterText(done, 3).includes(SAVED_PHRASE));
});

test('MF-2 D1: a flush requested while a send-marker save is unresolved is deferred, not queued', () => {
  const idle: ComposerDraftFlushBarrier = emptyComposerDraftFlushBarrier();
  assert.equal(deferComposerDraftFlush(idle), idle, 'nothing is deferred without an in-flight send save');

  let barrier: ComposerDraftFlushBarrier = beginComposerSendSave(idle);
  assert.equal(barrier.sendSavesInFlight, 1);
  const deferred: ComposerDraftFlushBarrier = deferComposerDraftFlush(barrier);
  assert.equal(deferred.sendSavesInFlight, 1);
  assert.equal(deferred.flushPending, true);
  assert.equal(deferComposerDraftFlush(deferred), deferred, 'a pending flush is idempotent');

  // The save resolved false (or rejected): the page asks for the cleanup flush
  // and the barrier releases it exactly once after draining.
  const failed = endComposerSendSave(deferred, true);
  assert.equal(failed.flush, true);
  assert.equal(failed.barrier.sendSavesInFlight, 0);
  assert.equal(failed.barrier.flushPending, false);
  assert.equal(endComposerSendSave(failed.barrier, false).flush, false);

  // A successful send save with no deferred/cleanup request does not write.
  assert.equal(endComposerSendSave(beginComposerSendSave(idle), false).flush, false);
  // Back/unmount deferred a flush; even a successful save must still release it.
  const deferredSuccess = endComposerSendSave(deferComposerDraftFlush(beginComposerSendSave(idle)), false);
  assert.equal(deferredSuccess.flush, true);
  assert.equal(deferredSuccess.barrier.flushPending, false);
});

test('MF-2 D1: the barrier waits for every in-flight send save before flushing once', () => {
  let barrier: ComposerDraftFlushBarrier = beginComposerSendSave(emptyComposerDraftFlushBarrier());
  barrier = beginComposerSendSave(barrier); // another session's marker save
  const first = endComposerSendSave(barrier, true); // first marker save failed
  assert.equal(first.flush, false, 'the second send save still holds a snapshot captured while posting');
  assert.equal(first.barrier.sendSavesInFlight, 1);
  assert.equal(first.barrier.flushPending, true);
  // The second save succeeds; the deferred flush is released only now, once.
  const second = endComposerSendSave(first.barrier, false);
  assert.equal(second.flush, true);
  assert.equal(second.barrier.sendSavesInFlight, 0);
  assert.equal(second.barrier.flushPending, false);
  assert.equal(endComposerSendSave(second.barrier, false).flush, false);
});
