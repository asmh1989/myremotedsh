import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseComposerJournal,
  serializeComposerJournal,
  setComposerJournalDraft,
  clearComposerJournalDraftIfVersion,
  composerJournalDraftFor,
  mergeComposerJournalDrafts,
} from '../../app/entry/src/main/ets/core/composer/composer-journal.ts';
import type {
  ComposerJournalDraft,
  ComposerJournalSend,
  ComposerJournalState,
} from '../../app/entry/src/main/ets/core/composer/composer-journal.ts';
import {
  beginSend,
  beginStop,
  canSendForSession,
  composerSaveAllowsDispatch,
  composerStateFor,
  emptyComposerPendingMap,
  failUndispatchedPostingSends,
  hasDurableComposerSend,
  isConsumedJournalSendInMemory,
  isDurableSendPhase,
  isSupersededJournalSendInMemory,
  markDraftEdited,
  markSendOutcome,
  reconcileSentRpcId,
  rehydrateComposerPendingForMount,
  releaseQueuedSend,
  restoreUnconfirmedSend,
} from '../../app/entry/src/main/ets/core/composer/composer-pending.ts';
import type {
  ComposerPendingMap,
  ComposerSessionPending,
} from '../../app/entry/src/main/ets/core/composer/composer-pending.ts';
import {
  forgetAllComposerMemory,
  forgetComposerMemory,
  recallComposerMemory,
  rememberComposerMemory,
} from '../../app/entry/src/main/ets/core/composer/composer-memory.ts';
import { userMessageHasRpcId } from '../../app/entry/src/main/ets/core/composer/composer.ts';
import type { SessionEventRecord } from '../../app/entry/src/main/ets/core/protocol/history.ts';
import {
  beginComposerSendSave,
  deferComposerDraftFlush,
  emptyComposerDraftFlushBarrier,
  endComposerSendSave,
} from '../../app/entry/src/main/ets/core/composer/composer-draft-save.ts';
import type { ComposerDraftFlushBarrier } from '../../app/entry/src/main/ets/core/composer/composer-draft-save.ts';

const UNSAFE: string = '发送结果待确认：未确认前不会重发。';

function draft(sessionId: string, text: string, version: string): ComposerJournalDraft {
  return { sessionId, text, version, legacy: false };
}

function persistedSends(pending: ComposerPendingMap): ComposerJournalSend[] {
  const sends: ComposerJournalSend[] = [];
  for (const entry of pending) {
    if (!isDurableSendPhase(entry.phase) || entry.requestId.length === 0
      || entry.draftVersion.length === 0) {
      continue;
    }
    sends.push({
      sessionId: entry.sessionId,
      requestId: entry.requestId,
      attempt: entry.attempt,
      draftVersion: entry.draftVersion,
      queued: entry.queued,
      hadAttachments: entry.hadAttachments,
    });
  }
  return sends;
}

/** Mirrors the page's disk snapshot: current drafts + durable markers only. */
function diskSnapshot(drafts: ComposerJournalDraft[], pending: ComposerPendingMap): string {
  return serializeComposerJournal({ drafts, sends: persistedSends(pending) });
}

/** Simulates a cold page rebuild: parse -> drafts -> unconfirmed send guards. */
function rebuildPage(payload: string): {
  drafts: ComposerJournalDraft[];
  pending: ComposerPendingMap;
  legacy: boolean;
} {
  const parsed = parseComposerJournal(payload);
  assert.equal(parsed.ok, true);
  let pending: ComposerPendingMap = emptyComposerPendingMap();
  for (const send of parsed.state.sends) {
    let sentText: string = '';
    const restored = composerJournalDraftFor(parsed.state.drafts, send.sessionId);
    if (restored !== null && restored.version === send.draftVersion) {
      sentText = restored.text;
    }
    pending = restoreUnconfirmedSend(pending, send, sentText, UNSAFE);
  }
  return { drafts: parsed.state.drafts, pending, legacy: parsed.state.drafts.some((d) => d.legacy) };
}

function userRecord(seq: number, rpcId: string): SessionEventRecord {
  return {
    type: 'user/message',
    seq,
    time: seq,
    ignorable: false,
    isAppendSurface: true,
    isReplacementSurface: false,
    data: { source: { kind: 'user', rpcId: rpcId }, content: [] },
  };
}

test('MF-2 A2: Host persisted once but HTTP was lost; remount/cold start blocks button and shortcut retries', () => {
  const sessionId: string = 'session-mf2-a2';
  const text: string = 'MF2-A2 unique message';
  const drafts: ComposerJournalDraft[] = [draft(sessionId, text, 'draft-v1')];
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-a2-first', text, false, 'draft-v1');
  assert.equal(composerStateFor(pending, sessionId).phase, 'posting');
  // Local marker was saved before the request; the Host accepted exactly one.
  const savedPayload: string = diskSnapshot(drafts, pending);
  let requestCount: number = 1;
  const hostHumanMessages: number = 1;

  // B. Leave the native page and re-enter within the same process.
  rememberComposerMemory('login-a2', drafts, pending);
  const memory = recallComposerMemory('login-a2');
  assert.ok(memory !== null);
  let pagePending: ComposerPendingMap = rehydrateComposerPendingForMount(memory.pending, UNSAFE);
  let pageDrafts: ComposerJournalDraft[] = memory.drafts;
  assert.equal(composerStateFor(pagePending, sessionId).phase, 'unconfirmed');

  // Button path and Ctrl+Enter shortcut both call this same reducer guard.
  const attemptSend = (requestId: string, nextText: string): void => {
    const before = pagePending;
    pagePending = beginSend(pagePending, sessionId, requestId, nextText, false, 'draft-other');
    if (pagePending !== before) {
      requestCount += 1;
    }
  };
  attemptSend('rpc-a2-button-retry', text);
  attemptSend('rpc-a2-shortcut-retry', text);
  attemptSend('rpc-a2-edited', text + ' edited');
  assert.equal(requestCount, 1, 'neither the button nor the shortcut path may issue a second request');
  assert.equal(canSendForSession(composerStateFor(pagePending, sessionId), text), false);
  assert.equal(canSendForSession(composerStateFor(pagePending, sessionId), text + ' edited'), false);

  // C. Cold restart: text and the unconfirmed guard return from the journal.
  const rebuilt = rebuildPage(savedPayload);
  pageDrafts = rebuilt.drafts;
  pagePending = rebuilt.pending;
  assert.equal(composerStateFor(pagePending, sessionId).phase, 'unconfirmed');
  assert.equal(composerStateFor(pagePending, sessionId).requestId, 'rpc-a2-first');
  assert.equal(composerStateFor(pagePending, sessionId).attempt, 1);
  attemptSend('rpc-a2-cold-retry', text);
  attemptSend('rpc-a2-cold-retry-2', 'different text');
  assert.equal(requestCount, 1, 'cold start never auto-sends and no manual retry can get past the guard');
  // History that has not yet loaded the message is not a failure and does not unlock.
  assert.equal(userMessageHasRpcId([], 'rpc-a2-first'), false);
  assert.equal(composerStateFor(pagePending, sessionId).phase, 'unconfirmed');

  // D. Positive read-only evidence for the exact session+rpcId resolves the guard.
  const records: SessionEventRecord[] = [userRecord(10, 'rpc-a2-first')];
  assert.equal(userMessageHasRpcId(records, 'rpc-a2-first'), true);
  assert.equal(userMessageHasRpcId(records, 'rpc-a2-other'), false);
  assert.equal(reconcileSentRpcId(pagePending, 'session-other', 'rpc-a2-first'), pagePending);
  pagePending = reconcileSentRpcId(pagePending, sessionId, 'rpc-a2-first');
  assert.equal(composerStateFor(pagePending, sessionId).phase, 'idle');
  assert.equal(composerStateFor(pagePending, sessionId).requestId, '');
  assert.ok(composerJournalDraftFor(pageDrafts, sessionId) !== null);
  pageDrafts = clearComposerJournalDraftIfVersion(pageDrafts, sessionId, 'draft-v1');
  assert.equal(composerJournalDraftFor(pageDrafts, sessionId), null);
  const afterReconcile: string = diskSnapshot(pageDrafts, pagePending);
  assert.equal(afterReconcile.includes('rpc-a2-first'), false, 'consumed marker is gone from the next snapshot');
  assert.equal(rebuildPage(afterReconcile).drafts.some((d) => d.sessionId === sessionId), false,
    'the old draft cannot revive after reconciliation');
  assert.equal(hostHumanMessages, 1);
  assert.equal(requestCount, 1);

  // A late HTTP receipt is inert after reconciliation.
  assert.equal(markSendOutcome(pagePending, sessionId, 'rpc-a2-first', 1, 'accepted'), pagePending);
});

test('MF-2 A1: marker persisted then exit before request leaves an explicit unconfirmed guard, never auto-send', () => {
  const sessionId: string = 'session-mf2-a1';
  const text: string = 'MF2-A1 marker before request';
  const drafts: ComposerJournalDraft[] = [draft(sessionId, text, 'v-a1')];
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-a1', text, false, 'v-a1');
  const savedPayload: string = diskSnapshot(drafts, pending);
  // This is the interruption window: marker is durable, request count is still 0.
  const hostHumanMessages: number = 0;
  let requestCount: number = 0;
  const rebuilt = rebuildPage(savedPayload);
  assert.equal(rebuilt.pending.length, 1);
  const state: ComposerSessionPending = composerStateFor(rebuilt.pending, sessionId);
  assert.equal(state.phase, 'unconfirmed');
  assert.equal(state.error, UNSAFE);
  assert.equal(canSendForSession(state, text), false);
  const before = rebuilt.pending;
  rebuilt.pending = beginSend(rebuilt.pending, sessionId, 'rpc-a1-new', text, false, 'v-new');
  assert.equal(rebuilt.pending, before);
  assert.equal(requestCount, 0);
  assert.equal(hostHumanMessages, 0);
  // No evidence exists yet; the only safe outcome is to keep the guard.
  assert.equal(composerStateFor(rebuilt.pending, sessionId).phase, 'unconfirmed');
});

test('MF-2 A1 gate: every failed save/identity/state/attachment/link check independently vetoes the RPC', () => {
  assert.equal(composerSaveAllowsDispatch(true, true, true, true, true, true), true);
  const vetoes: boolean[][] = [
    [false, true, true, true, true, true],
    [true, false, true, true, true, true],
    [true, true, false, true, true, true],
    [true, true, true, false, true, true],
    [true, true, true, true, false, true],
    [true, true, true, true, true, false],
  ];
  for (const gates of vetoes) {
    assert.equal(
      composerSaveAllowsDispatch(
        gates[0], gates[1], gates[2], gates[3], gates[4], gates[5]),
      false,
      JSON.stringify(gates),
    );
  }
});

test('MF-2 clear text: durable send guards force a marker-only save; only definite failed is not durable', () => {
  const sessionId: string = 'session-mf2-clear';
  const version: string = 'v-clear';
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-clear', 'draft text', false, version);
  assert.equal(hasDurableComposerSend(pending), true);
  // This is the only safe shape after "清除草稿": drafts gone, marker retained.
  const markerOnly: string = serializeComposerJournal({
    drafts: [],
    sends: persistedSends(pending),
  });
  assert.ok(markerOnly.includes('rpc-clear'));
  const rebuilt = rebuildPage(markerOnly);
  assert.equal(composerStateFor(rebuilt.pending, sessionId).phase, 'unconfirmed');
  assert.equal(canSendForSession(composerStateFor(rebuilt.pending, sessionId), 'draft text'), false);

  const failed: ComposerPendingMap = markSendOutcome(
    pending, sessionId, 'rpc-clear', 1, 'failed', 'explicit reject');
  assert.equal(hasDurableComposerSend(failed), false,
    'a definite failed attempt may be cleared/unlocked; unresolved phases may not');
  assert.equal(hasDurableComposerSend(emptyComposerPendingMap()), false);
});

test('MF-2 memory tombstone: an idle attempt rejects stale persisted draft+marker after a failed cleanup save', () => {
  const sessionId: string = 'session-mf2-stale-disk';
  const text: string = 'already reconciled host text';
  const version: string = 'v-consumed';
  const sent: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-consumed', text, false, version);
  const oldVault: string = diskSnapshot([draft(sessionId, text, version)], sent);
  let memory: ComposerPendingMap = markSendOutcome(
    sent, sessionId, 'rpc-consumed', 1, 'accepted');
  memory = reconcileSentRpcId(memory, sessionId, 'rpc-consumed');
  assert.equal(composerStateFor(memory, sessionId).phase, 'idle');
  assert.equal(composerStateFor(memory, sessionId).attempt, 1);
  assert.equal(isConsumedJournalSendInMemory(memory, sessionId, 1), true);

  const parsed = parseComposerJournal(oldVault);
  assert.equal(parsed.ok, true);
  let loadedDrafts: ComposerJournalDraft[] = parsed.state.drafts;
  for (const send of parsed.state.sends) {
    if (isConsumedJournalSendInMemory(memory, send.sessionId, send.attempt)) {
      loadedDrafts = clearComposerJournalDraftIfVersion(
        loadedDrafts, send.sessionId, send.draftVersion);
    }
  }
  assert.equal(composerJournalDraftFor(loadedDrafts, sessionId), null,
    'the old version must not be revived beside an idle attempt in this process');
  assert.equal(canSendForSession(composerStateFor(memory, sessionId), ''), false,
    'there is no old text left to resend');

  // A user edit with the same characters is a NEW version and is not dropped.
  const edited: ComposerJournalDraft[] = [draft(sessionId, text, 'v-new-edit')];
  assert.equal(clearComposerJournalDraftIfVersion(edited, sessionId, version), edited);
  // Cold memory has no tombstone: the old vault is conservative unconfirmed.
  assert.equal(isConsumedJournalSendInMemory(emptyComposerPendingMap(), sessionId, 1), false);
  const cold = rebuildPage(oldVault);
  assert.equal(composerStateFor(cold.pending, sessionId).phase, 'unconfirmed');
  assert.equal(composerJournalDraftFor(cold.drafts, sessionId)?.version, version);
});

test('MF-2 A3: history-first, HTTP-first and late old receipts converge without clearing a new version', () => {
  const sessionId: string = 'session-mf2-a3';
  const text: string = 'MF2-A3 original';
  const version: string = 'v1';

  // HTTP accepted first. Draft clears by version, marker stays until history.
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-a3', text, false, version);
  pending = markSendOutcome(pending, sessionId, 'rpc-a3', 1, 'accepted');
  let drafts = clearComposerJournalDraftIfVersion([draft(sessionId, text, version)], sessionId, version);
  assert.equal(composerJournalDraftFor(drafts, sessionId), null);
  assert.equal(composerStateFor(pending, sessionId).phase, 'accepted');
  pending = reconcileSentRpcId(pending, sessionId, 'rpc-a3');
  assert.equal(composerStateFor(pending, sessionId).phase, 'idle');
  assert.equal(markSendOutcome(pending, sessionId, 'rpc-a3', 1, 'failed', 'late'), pending);
  assert.equal(markSendOutcome(pending, sessionId, 'rpc-a3', 1, 'accepted'), pending);

  // History first, then the HTTP receipt arrives late.
  let historyFirst: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-a3b', text, false, version);
  historyFirst = reconcileSentRpcId(historyFirst, sessionId, 'rpc-a3b');
  assert.equal(composerStateFor(historyFirst, sessionId).phase, 'idle');
  assert.equal(markSendOutcome(historyFirst, sessionId, 'rpc-a3b', 1, 'accepted'), historyFirst);

  // Edit -> revert changes the version. A reconciliation for v1 must keep v3.
  let edited: ComposerJournalDraft[] = [draft(sessionId, text, version)];
  edited = setComposerJournalDraft(edited, sessionId, 'MF2-A3 temporary edit', 'v2');
  edited = setComposerJournalDraft(edited, sessionId, text, 'v3');
  let editPending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-a3c', text, false, version);
  editPending = markSendOutcome(editPending, sessionId, 'rpc-a3c', 1, 'accepted');
  const beforeClear = edited;
  edited = clearComposerJournalDraftIfVersion(edited, sessionId, version);
  assert.equal(edited, beforeClear, 'stale version must not clear the newer draft');
  assert.equal(composerJournalDraftFor(edited, sessionId)?.version, 'v3');
  editPending = reconcileSentRpcId(editPending, sessionId, 'rpc-a3c');
  assert.equal(composerStateFor(editPending, sessionId).phase, 'idle');
  assert.equal(composerJournalDraftFor(edited, sessionId)?.text, text);
  assert.equal(composerJournalDraftFor(edited, sessionId)?.version, 'v3');
  const snapshot: string = diskSnapshot(edited, editPending);
  const rebuilt = rebuildPage(snapshot);
  assert.equal(composerJournalDraftFor(rebuilt.drafts, sessionId)?.version, 'v3');
  assert.equal(rebuilt.pending.length, 0, 'the resolved attempt does not remain pending');

  // New attempt after explicit failure gets attempt 2; attempt 1 receipts are inert.
  let failed: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'old-rpc', 'old', false, 'v-old');
  failed = markSendOutcome(failed, sessionId, 'old-rpc', 1, 'failed', 'explicit reject');
  const second: ComposerPendingMap = beginSend(
    failed, sessionId, 'new-rpc', 'new', false, 'v-new');
  assert.equal(composerStateFor(second, sessionId).attempt, 2);
  assert.equal(markSendOutcome(second, sessionId, 'old-rpc', 1, 'accepted'), second);
  assert.equal(markSendOutcome(second, sessionId, 'new-rpc', 1, 'accepted'), second);
  assert.equal(composerStateFor(second, sessionId).phase, 'posting');
});

test('MF-2 A4: attachment attempts persist only a boolean; rejected vs lost-receipt paths stay distinct', () => {
  const sessionId: string = 'session-mf2-a4';
  const text: string = '\u0001attachments-only\u0001';
  const version: string = 'v-att';
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-att', text, false, version, true);
  let drafts: ComposerJournalDraft[] = [draft(sessionId, '', version)];
  const payload: string = diskSnapshot(drafts, pending);
  assert.equal(payload.includes('rpc-att'), true);
  assert.equal(payload.includes('receipt'), false, 'no attachment receipt id is persisted');
  assert.equal(payload.includes('image/png'), false, 'no attachment payload/metadata is persisted');
  const restored = rebuildPage(payload);
  const restoredA = composerStateFor(restored.pending, sessionId);
  assert.equal(restoredA.phase, 'unconfirmed');
  assert.equal(restoredA.hadAttachments, true);
  assert.equal(canSendForSession(restoredA, text), false);
  assert.equal(canSendForSession(restoredA, 'a plain text retry'), false,
    'an unrecoverable attachment attempt must not silently turn into a plain-text send');

  // Explicit rejection: no acceptance, guard may release for a deliberate retry.
  let rejected: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-att-reject', text, false, version, true);
  rejected = markSendOutcome(rejected, sessionId, 'rpc-att-reject', 1, 'failed', 'rejected');
  assert.equal(isDurableSendPhase(composerStateFor(rejected, sessionId).phase), false);
  const rejectedEdited: ComposerPendingMap = markDraftEdited(rejected, sessionId, text);
  assert.equal(composerStateFor(rejectedEdited, sessionId).phase, 'failed');
  assert.equal(persistedSends(rejected).length, 0, 'definite rejection removes the durable marker');
  const retry = beginSend(rejected, sessionId, 'rpc-att-retry', text, false, 'v-att-2', true);
  assert.equal(composerStateFor(retry, sessionId).attempt, 2);
  assert.equal(composerStateFor(retry, sessionId).phase, 'posting');

  // Lost receipt: uncertain is durable, edits cannot unlock, and no auto retry exists.
  let lost: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-att-lost', text, false, version, true);
  lost = markSendOutcome(lost, sessionId, 'rpc-att-lost', 1, 'uncertain', 'lost receipt');
  assert.equal(isDurableSendPhase('uncertain'), true);
  assert.equal(persistedSends(lost).length, 1);
  const edited: ComposerPendingMap = markDraftEdited(lost, sessionId, 'edited after uncertain');
  assert.equal(edited, lost, 'editing does not release an uncertain attempt');
  assert.equal(beginSend(lost, sessionId, 'rpc-att-new', 'anything', false, 'v-other'), lost);
  const afterLost = rebuildPage(diskSnapshot(drafts, lost));
  assert.equal(composerStateFor(afterLost.pending, sessionId).phase, 'unconfirmed');
  assert.equal(composerStateFor(afterLost.pending, sessionId).hadAttachments, true);
});

test('MF-2 A5: save-off memory handoff is login-scoped, copy-safe, and never a disk claim', () => {
  forgetAllComposerMemory();
  const sessionId: string = 'session-mf2-a5';
  const drafts: ComposerJournalDraft[] = [draft(sessionId, 'memory only', 'v-mem')];
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-mem', 'memory only', false, 'v-mem');
  pending = markSendOutcome(pending, sessionId, 'rpc-mem', 1, 'uncertain', 'timeout');
  rememberComposerMemory('login-a', drafts, pending);
  assert.equal(recallComposerMemory('login-b'), null, 'another pairing/login must not see this guard');
  const recalled = recallComposerMemory('login-a');
  assert.ok(recalled !== null);
  assert.equal(recalled.drafts[0].version, 'v-mem');
  assert.equal(composerStateFor(recalled.pending, sessionId).phase, 'uncertain');
  // Editing the recalled copy cannot mutate the process-only snapshot.
  recalled.drafts[0] = draft(sessionId, 'mutated copy', 'v-mutated');
  const again = recallComposerMemory('login-a');
  assert.equal(again?.drafts[0].text, 'memory only');
  // A remounted page turns posting/accepted/uncertain into unconfirmed and
  // drops transient stop truth, but explicit failure stays retryable.
  let withStop: ComposerPendingMap = beginStopForTest(pending);
  const remounted = rehydrateComposerPendingForMount(withStop, UNSAFE);
  const remountedA = composerStateFor(remounted, sessionId);
  assert.equal(remountedA.phase, 'unconfirmed');
  assert.equal(remountedA.requestId, 'rpc-mem');
  assert.equal(remountedA.draftVersion, 'v-mem');
  assert.equal(remountedA.stopState, 'idle');
  assert.equal(remountedA.stopAttempt, 0);
  assert.equal(remountedA.cancelAccepted, false);

  let failed: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-mem-f', 'failed text', false, 'v-f');
  failed = markSendOutcome(failed, sessionId, 'rpc-mem-f', 1, 'failed', 'bad');
  const remountedFailed = rehydrateComposerPendingForMount(failed, UNSAFE);
  assert.equal(composerStateFor(remountedFailed, sessionId).phase, 'failed');
  assert.equal(composerStateFor(remountedFailed, sessionId).error, 'bad');

  // Clear/logout boundaries: the memory tag is cleared explicitly; ordinary
  // draft clear (markDraftEdited with empty text) does not unlock unconfirmed.
  forgetComposerMemory('login-a');
  assert.equal(recallComposerMemory('login-a'), null);
  rememberComposerMemory('login-a', drafts, pending);
  assert.equal(recallComposerMemory('login-a'), null,
    'a late aboutToDisappear from the logged-out page must not repopulate memory');
  const unconfirmed: ComposerPendingMap = restoreUnconfirmedSend(
    emptyComposerPendingMap(), persistedSends(pending)[0], 'memory only', UNSAFE);
  assert.equal(markDraftEdited(unconfirmed, sessionId, ''), unconfirmed);
  let cleared = clearComposerJournalDraftIfVersion(drafts, sessionId, 'v-mem');
  assert.equal(composerJournalDraftFor(cleared, sessionId), null);
  assert.equal(composerStateFor(unconfirmed, sessionId).phase, 'unconfirmed');
  forgetAllComposerMemory();
});

function beginStopForTest(map: ComposerPendingMap): ComposerPendingMap {
  // A running turn only needs stop truth to prove it is reset by rehydrate.
  return beginStop(map, 'session-mf2-a5', 9, true);
}

test('MF-2 A5: stale markers cannot override a newer attempt; queue acceptance stays guarded until explicit removal', () => {
  let map: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's', 'r-old', 'old', false, 'v-old');
  map = markSendOutcome(map, 's', 'r-old', 1, 'failed', 'reject');
  map = beginSend(map, 's', 'r-new', 'new', false, 'v-new');
  assert.equal(composerStateFor(map, 's').attempt, 2);
  const stale: ComposerJournalSend = {
    sessionId: 's', requestId: 'r-old', attempt: 1, draftVersion: 'v-old',
    queued: false, hadAttachments: false,
  };
  assert.equal(restoreUnconfirmedSend(map, stale, 'old', UNSAFE), map,
    'old snapshot marker must not block/overwrite a newer live attempt');

  // A stale marker restored on an idle page with attempt <= retained counter
  // (already reconciled/released here) is ignored.
  let idle: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's', 'r-1', 'text', false, 'v1');
  idle = reconcileSentRpcId(idle, 's', 'r-1');
  assert.equal(restoreUnconfirmedSend(idle, {
    sessionId: 's', requestId: 'r-1', attempt: 1, draftVersion: 'v1',
    queued: false, hadAttachments: false,
  }, 'text', UNSAFE), idle);

  let queued: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's', 'r-q', 'queued', true, 'vq');
  queued = markSendOutcome(queued, 's', 'r-q', 1, 'accepted');
  assert.equal(isDurableSendPhase(composerStateFor(queued, 's').phase), true);
  assert.equal(hasDurableComposerSend(queued), true);
  assert.equal(canSendForSession(composerStateFor(queued, 's'), 'queued'), false,
    'queue accepted:true has not produced a Host user/message yet');
  const queuedVault: string = diskSnapshot([draft('s', 'queued', 'vq')], queued);
  assert.equal(composerStateFor(rebuildPage(queuedVault).pending, 's').phase, 'unconfirmed',
    'a rebuilt page keeps queue acceptance unconfirmed until rpcId is seen');
  const coldQueued: ComposerPendingMap = rebuildPage(queuedVault).pending;
  assert.equal(composerStateFor(releaseQueuedSend(
    coldQueued, 's', 'r-q', 1), 's').phase, 'idle',
  'a Host-confirmed removal of this queue item also releases a rehydrated unconfirmed guard');
  assert.equal(releaseQueuedSend(queued, 's', 'wrong', 1), queued);
  assert.equal(releaseQueuedSend(queued, 's', 'r-q', 2), queued);

  // This reducer is now reachable only after the Host confirms explicit
  // removal of this exact queued item (asserted by the page wiring test).
  const released: ComposerPendingMap = releaseQueuedSend(queued, 's', 'r-q', 1);
  assert.equal(composerStateFor(released, 's').phase, 'idle');
  assert.equal(persistedSends(released).length, 0);
  assert.equal(releaseQueuedSend(released, 's', 'r-q', 1), released);
});

test('MF-2 D1 regression: a flush deferred during a failed marker save persists the post-failure state, never the marker', () => {
  const sessionId: string = 'session-mf2-d1';
  const text: string = 'MF-2 D1 marker must not outlive its failed save';
  const version: string = 'v-d1';
  const drafts: ComposerJournalDraft[] = [draft(sessionId, text, version)];
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-d1', text, false, version);
  const markerSnapshot: string = diskSnapshot(drafts, pending);
  assert.ok(markerSnapshot.includes('rpc-d1'));

  // Send starts: its marker save is the barrier. While it is unresolved,
  // Back / aboutToDisappear / a timer flush only marks the flush pending; no
  // second snapshot captured from posting state is queued.
  let barrier: ComposerDraftFlushBarrier = beginComposerSendSave(emptyComposerDraftFlushBarrier());
  barrier = deferComposerDraftFlush(barrier);
  assert.equal(barrier.sendSavesInFlight, 1);
  assert.equal(barrier.flushPending, true);

  // The save resolves false: the page marks this exact attempt failed (not a
  // durable phase), asks the barrier for the cleanup flush, and the fresh
  // snapshot is rebuilt from current state -> no marker.
  pending = markSendOutcome(pending, sessionId, 'rpc-d1', 1, 'failed', 'save false');
  const failed: ComposerDraftFlushBarrier = deferComposerDraftFlush(barrier);
  const ended = endComposerSendSave(failed, true);
  assert.equal(ended.flush, true);
  const cleanup: string = diskSnapshot(drafts, pending);
  assert.equal(cleanup.includes('rpc-d1'), false);
  assert.equal(composerJournalDraftFor(rebuildPage(cleanup).drafts, sessionId)?.version, version,
    'the draft survives as an ordinary, retryable draft');
  assert.equal(rebuildPage(cleanup).pending.length, 0,
    'cold start must not restore an unconfirmed guard for a request that never left the device');
  // Control: writing the captured posting snapshot would have left the false guard.
  assert.equal(rebuildPage(markerSnapshot).pending.length, 1);

  // Same conclusion for a rejected save (also handled as failed + cleanup).
  const rejected = endComposerSendSave(deferComposerDraftFlush(beginComposerSendSave(emptyComposerDraftFlushBarrier())), true);
  assert.equal(rejected.flush, true);
});

test('MF-2 D1 regression: another session\'s successful snapshot that captured A posting is cleaned once A failed', () => {
  const sessionA: string = 'session-mf2-d1-a';
  const sessionB: string = 'session-mf2-d1-b';
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionA, 'rpc-d1-a', 'A text', false, 'v-a');
  let barrier: ComposerDraftFlushBarrier = beginComposerSendSave(emptyComposerDraftFlushBarrier());
  // B sends while A's marker save is unresolved; B's snapshot is captured from
  // the map where BOTH sessions are posting.
  pending = beginSend(pending, sessionB, 'rpc-d1-b', 'B text', true, 'v-b');
  const bothPostingSnapshot: string = diskSnapshot(
    [draft(sessionA, 'A text', 'v-a'), draft(sessionB, 'B text', 'v-b')], pending);
  assert.ok(bothPostingSnapshot.includes('rpc-d1-a'));
  barrier = beginComposerSendSave(barrier);

  // A's save returns false -> A becomes failed; B's save is still unresolved.
  pending = markSendOutcome(pending, sessionA, 'rpc-d1-a', 1, 'failed', 'save false');
  const first = endComposerSendSave(barrier, true);
  assert.equal(first.flush, false, 'must not write while B still holds the captured A marker snapshot');
  assert.equal(first.barrier.flushPending, true);
  // B's save succeeded and wrote bothPostingSnapshot (including A's marker).
  // The barrier now drains and the page flushes current state once.
  const second = endComposerSendSave(first.barrier, false);
  assert.equal(second.flush, true);
  const cleanup: string = diskSnapshot(
    [draft(sessionA, 'A text', 'v-a'), draft(sessionB, 'B text', 'v-b')], pending);
  assert.equal(cleanup.includes('rpc-d1-a'), false, 'the failed A marker is cleaned');
  assert.ok(cleanup.includes('rpc-d1-b'), 'B still posting keeps its marker');
  const rebuilt = rebuildPage(cleanup);
  assert.equal(composerStateFor(rebuilt.pending, sessionA).phase, 'idle');
  assert.equal(composerStateFor(rebuilt.pending, sessionB).phase, 'unconfirmed');
});

test('MF-2 D1 disposed: only posting attempts never dispatched become failed; dispatched and settled phases stay untouched', () => {
  const ERROR: string = '未发送：页面在保存完成前已离开，本次没有发出请求。原文已保留，请重新发送。';
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's-unsent', 'rpc-unsent', 'unsent text', true, 'v-unsent', true);
  pending = beginSend(pending, 's-sent', 'rpc-sent', 'sent text', false, 'v-sent');
  let accepted: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's-accepted', 'rpc-accepted', 'accepted text', false, 'v-accepted');
  accepted = markSendOutcome(accepted, 's-accepted', 'rpc-accepted', 1, 'accepted');
  let uncertain: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's-uncertain', 'rpc-uncertain', 'uncertain text', false, 'v-uncertain');
  uncertain = markSendOutcome(
    uncertain, 's-uncertain', 'rpc-uncertain', 1, 'uncertain', 'lost');
  let unconfirmed: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's-unconfirmed', 'rpc-unconfirmed', 'maybe text', false, 'v-unconfirmed');
  unconfirmed = markSendOutcome(unconfirmed, 's-unconfirmed', 'rpc-unconfirmed', 1, 'accepted');
  unconfirmed = rehydrateComposerPendingForMount(unconfirmed, UNSAFE);
  let failed: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's-failed', 'rpc-failed', 'failed text', false, 'v-failed');
  failed = markSendOutcome(failed, 's-failed', 'rpc-failed', 1, 'failed', 'previous failure');
  pending = pending.concat(accepted, uncertain, unconfirmed, failed);

  const beforeUnsent: ComposerSessionPending = composerStateFor(pending, 's-unsent');
  const next: ComposerPendingMap = failUndispatchedPostingSends(pending, ['rpc-sent'], ERROR);
  assert.notEqual(next, pending, 'the undispatched posting entry was changed');
  const unsent: ComposerSessionPending = composerStateFor(next, 's-unsent');
  assert.equal(unsent.phase, 'failed');
  assert.equal(unsent.requestId, beforeUnsent.requestId);
  assert.equal(unsent.sentText, beforeUnsent.sentText, 'original text is preserved');
  assert.equal(unsent.attempt, beforeUnsent.attempt);
  assert.equal(unsent.draftVersion, beforeUnsent.draftVersion);
  assert.equal(unsent.hadAttachments, true);
  assert.equal(unsent.queued, true);
  assert.equal(unsent.error, ERROR);
  assert.equal(canSendForSession(unsent, 'unsent text'), true,
    'a definitely unsent failed attempt is explicitly retryable');
  assert.equal(composerStateFor(next, 's-sent').phase, 'posting',
    'a dispatched posting attempt may have an RPC in flight and stays conservative');
  for (const sessionId of ['s-accepted', 's-uncertain', 's-unconfirmed', 's-failed']) {
    assert.equal(composerStateFor(next, sessionId), composerStateFor(pending, sessionId),
      sessionId + ' must be untouched');
  }
  assert.equal(composerStateFor(pending, 's-unsent').phase, 'posting', 'input map is not mutated');
  assert.equal(failUndispatchedPostingSends(next, ['rpc-sent'], ERROR), next,
    'a second call is idempotent');
  const remounted: ComposerPendingMap = rehydrateComposerPendingForMount(next, UNSAFE);
  assert.equal(composerStateFor(remounted, 's-unsent').phase, 'failed',
    'same-process remount keeps the definitely unsent attempt failed, not unconfirmed');
  assert.equal(composerStateFor(remounted, 's-unsent').error, ERROR);
  assert.equal(composerStateFor(remounted, 's-sent').phase, 'unconfirmed',
    'a dispatched-in-flight posting attempt still rehydrates conservatively');
  const cleanup: string = diskSnapshot(
    [draft('s-unsent', 'unsent text', 'v-unsent')], next);
  assert.equal(cleanup.includes('rpc-unsent'), false,
    'a failed undispatched attempt has no durable marker');
});

test('MF-2 D1 disposed: failed memory is not overridden by a stale vault marker on the next page load', () => {
  const ERROR: string = '未发送：页面在保存完成前已离开，本次没有发出请求。原文已保留，请重新发送。';
  const sessionA: string = 'session-mf2-d1-dispose-a';
  const sessionB: string = 'session-mf2-d1-dispose-b';
  const drafts: ComposerJournalDraft[] = [
    draft(sessionA, 'A text', 'v-dispose-a'),
    draft(sessionB, 'B text', 'v-dispose-b'),
  ];
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionA, 'rpc-dispose-a', 'A text', false, 'v-dispose-a');
  let barrier: ComposerDraftFlushBarrier = beginComposerSendSave(emptyComposerDraftFlushBarrier());
  // B's journal snapshot is captured while A is still posting.
  pending = beginSend(pending, sessionB, 'rpc-dispose-b', 'B text', true, 'v-dispose-b');
  barrier = beginComposerSendSave(barrier);
  assert.equal(barrier.sendSavesInFlight, 2);
  const staleVault: string = diskSnapshot(drafts, pending);
  assert.ok(staleVault.includes('rpc-dispose-a'));
  assert.ok(staleVault.includes('rpc-dispose-b'));

  // aboutToDisappear before either save settles and before either prompt was
  // dispatched: both IDs are absent from the dispatched list. The memory
  // remember that follows stores failed, not posting.
  const failedAtDispose: ComposerPendingMap = failUndispatchedPostingSends(pending, [], ERROR);
  assert.equal(composerStateFor(failedAtDispose, sessionA).phase, 'failed');
  assert.equal(composerStateFor(failedAtDispose, sessionB).phase, 'failed');
  const remounted: ComposerPendingMap = rehydrateComposerPendingForMount(failedAtDispose, UNSAFE);
  assert.equal(composerStateFor(remounted, sessionA).phase, 'failed');
  assert.equal(composerStateFor(remounted, sessionB).phase, 'failed');

  // Vault load later returns the stale posting snapshot (B save wrote it).
  // Mirror restorePersistedSendGuards: a non-idle current entry is never
  // overwritten by a loaded send guard.
  const parsed = parseComposerJournal(staleVault);
  assert.equal(parsed.ok, true);
  let afterLoad: ComposerPendingMap = remounted;
  for (const send of parsed.state.sends) {
    if (composerStateFor(afterLoad, send.sessionId).phase !== 'idle') {
      continue;
    }
    let sentText: string = '';
    const loadedDraft = composerJournalDraftFor(parsed.state.drafts, send.sessionId);
    if (loadedDraft !== null && loadedDraft.version === send.draftVersion) {
      sentText = loadedDraft.text;
    }
    afterLoad = restoreUnconfirmedSend(afterLoad, send, sentText, UNSAFE);
  }
  assert.equal(afterLoad, remounted, 'no stale vault guard overrides the failed memory entries');
  assert.equal(composerStateFor(afterLoad, sessionA).phase, 'failed');
  const cleanup: string = diskSnapshot(drafts, afterLoad);
  assert.equal(cleanup.includes('rpc-dispose-a'), false,
    'the next post-load schedule writes a marker-free journal for the unsent attempt');
  assert.equal(cleanup.includes('rpc-dispose-b'), false);

  // Control and remaining boundary: a fresh process (no process memory) that
  // reads only the stale vault snapshot still rehydrates unconfirmed.
  const trueColdVault = rebuildPage(staleVault);
  assert.equal(composerStateFor(trueColdVault.pending, sessionA).phase, 'unconfirmed');
  assert.equal(composerStateFor(trueColdVault.pending, sessionB).phase, 'unconfirmed');
});

test('MF-2 D2 regression: a confirmed removal releases only the exact durable queued attempt; late outcomes are inert', () => {
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's', 'rpc-q', 'queued', true, 'vq', true);
  pending = markSendOutcome(pending, 's', 'rpc-q', 1, 'uncertain', 'lost receipt');
  assert.equal(releaseQueuedSend(pending, 'other-session', 'rpc-q', 1), pending);
  assert.equal(releaseQueuedSend(pending, 's', 'rpc-other', 1), pending);
  assert.equal(releaseQueuedSend(pending, 's', '', 1), pending,
    'a queue row without rpcId cannot be matched safely (no text/position guessing)');
  assert.equal(releaseQueuedSend(pending, 's', 'rpc-q', 2), pending);
  const released: ComposerPendingMap = releaseQueuedSend(pending, 's', 'rpc-q', 1);
  assert.equal(composerStateFor(released, 's').phase, 'idle');
  assert.equal(hasDurableComposerSend(released), false);
  // The original HTTP outcome may still arrive after the Host-confirmed
  // removal already released the attempt; none of it may resurrect the guard.
  assert.equal(markSendOutcome(released, 's', 'rpc-q', 1, 'accepted'), released);
  assert.equal(markSendOutcome(released, 's', 'rpc-q', 1, 'failed', 'late failure'), released);
  assert.equal(markSendOutcome(released, 's', 'rpc-q', 1, 'uncertain', 'late unknown'), released);

  // MF-2 F2: the local queued flag is only a composerTurnRunning guess. A
  // Host-confirmed removal of this exact rpcId may release a durable attempt
  // whose queued flag was false, but never another rpcId/attempt/session.
  let nonQueued: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's', 'rpc-nq', 'normal', false, 'vn');
  nonQueued = markSendOutcome(nonQueued, 's', 'rpc-nq', 1, 'uncertain', 'lost receipt');
  assert.equal(releaseQueuedSend(nonQueued, 's', 'rpc-other', 1), nonQueued);
  assert.equal(releaseQueuedSend(nonQueued, 's', 'rpc-nq', 2), nonQueued);
  assert.equal(composerStateFor(releaseQueuedSend(nonQueued, 's', 'rpc-nq', 1), 's').phase, 'idle');
  let queued: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's', 'rpc-new', 'newer queued', true, 'vnq');
  queued = markSendOutcome(queued, 's', 'rpc-new', 1, 'accepted');
  assert.equal(releaseQueuedSend(queued, 's', 'rpc-q', 1), queued,
    'a late removal for an older rpcId must not release the newer attempt');
});

test('MF-2 F3 version helper: a live non-idle attempt supersedes older or other-version persisted sends', () => {
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's', 'rpc-old', 'old text', false, 'v1');
  pending = reconcileSentRpcId(pending, 's', 'rpc-old');
  pending = beginSend(pending, 's', 'rpc-new', 'new text', false, 'v2');
  pending = markSendOutcome(pending, 's', 'rpc-new', 2, 'accepted');
  pending = rehydrateComposerPendingForMount(pending, UNSAFE);
  assert.equal(composerStateFor(pending, 's').attempt, 2);
  assert.equal(composerStateFor(pending, 's').draftVersion, 'v2');
  assert.equal(isSupersededJournalSendInMemory(pending, 's', 1, 'v1'), true,
    'a strictly older attempt is superseded');
  assert.equal(isSupersededJournalSendInMemory(pending, 's', 2, 'v2'), false,
    'the current attempt and its own bound version keep their draft');
  assert.equal(isSupersededJournalSendInMemory(pending, 's', 2, 'v1'), true,
    'the same attempt with another bound version is superseded by the live pending entry');
  assert.equal(isSupersededJournalSendInMemory(pending, 'other', 1, 'v1'), false);
  assert.equal(isSupersededJournalSendInMemory(emptyComposerPendingMap(), 's', 1, 'v1'), false,
    'idle memory is handled by isConsumedJournalSendInMemory');
  assert.equal(isSupersededJournalSendInMemory(pending, 's', 0, 'v1'), false);
});

test('MF-2 F3 version regression: a superseded vault draft is not revived beside a newer unconfirmed attempt', () => {
  const sessionId: string = 'session-f3-version';
  const oldText: string = 'MF-2 F3 text already accepted under the old request';
  const staleVault: string = serializeComposerJournal({
    drafts: [draft(sessionId, oldText, 'v1')],
    sends: [{
      sessionId, requestId: 'rpc-f3-old', attempt: 1, draftVersion: 'v1',
      queued: false, hadAttachments: false,
    }],
  });
  const parsed = parseComposerJournal(staleVault);
  assert.equal(parsed.ok, true);

  // Memory advanced past attempt 1: it was reconciled, then attempt 2 was
  // sent bound to v2 and accepted (its draft v2 was cleared). After remount
  // the pending is unconfirmed bound to v2 while the vault still holds the
  // old attempt-1 marker + draft v1 because cleanup/edit saves never landed.
  let memory: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, 'rpc-f3-old', oldText, false, 'v1');
  memory = reconcileSentRpcId(memory, sessionId, 'rpc-f3-old');
  memory = beginSend(memory, sessionId, 'rpc-f3-new', oldText, false, 'v2');
  assert.equal(composerStateFor(memory, sessionId).attempt, 2);
  memory = markSendOutcome(memory, sessionId, 'rpc-f3-new', 2, 'accepted');
  memory = rehydrateComposerPendingForMount(memory, UNSAFE);
  assert.equal(composerStateFor(memory, sessionId).phase, 'unconfirmed');
  assert.equal(composerStateFor(memory, sessionId).draftVersion, 'v2');

  // Control (reported bug): without the superseded-send filter the loaded v1
  // draft survives the empty memory overlay; reconciliation of the v2 pending
  // keeps it by version mismatch and old text is sendable from idle state.
  const naiveDraft = composerJournalDraftFor(parsed.state.drafts, sessionId);
  assert.equal(naiveDraft?.version, 'v1');
  const naiveIdle: ComposerPendingMap = reconcileSentRpcId(memory, sessionId, 'rpc-f3-new');
  assert.equal(composerStateFor(naiveIdle, sessionId).phase, 'idle');
  assert.equal(canSendForSession(composerStateFor(naiveIdle, sessionId), oldText), true);

  // Fixed load path: drop drafts bound to persisted sends that memory already
  // consumed or superseded, merge with the empty memory overlay, then reconcile.
  let loadedDrafts: ComposerJournalDraft[] = parsed.state.drafts;
  for (const send of parsed.state.sends) {
    if (isConsumedJournalSendInMemory(memory, send.sessionId, send.attempt)
      || isSupersededJournalSendInMemory(memory, send.sessionId, send.attempt, send.draftVersion)) {
      loadedDrafts = clearComposerJournalDraftIfVersion(
        loadedDrafts, send.sessionId, send.draftVersion);
    }
  }
  const merged: ComposerJournalDraft[] = mergeComposerJournalDrafts(loadedDrafts, []);
  assert.equal(composerJournalDraftFor(merged, sessionId), null);
  // Restoring the stale vault marker must not downgrade the newer unconfirmed attempt.
  let afterRestore: ComposerPendingMap = memory;
  for (const send of parsed.state.sends) {
    afterRestore = restoreUnconfirmedSend(afterRestore, send, '', UNSAFE);
  }
  assert.equal(composerStateFor(afterRestore, sessionId).requestId, 'rpc-f3-new');
  assert.equal(composerStateFor(afterRestore, sessionId).draftVersion, 'v2');
  const reconciled: ComposerPendingMap = reconcileSentRpcId(
    afterRestore, sessionId, 'rpc-f3-new');
  assert.equal(composerStateFor(reconciled, sessionId).phase, 'idle');
  assert.equal(composerJournalDraftFor(merged, sessionId), null,
    'the old accepted text is not left as a sendable draft');
});

test('MF-2 F5: remount rehydrate applies attachment wording per unconfirmed entry without a visible session', () => {
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), 's-att', 'rpc-att', 'with attachment', false, 'v-att', true);
  pending = markSendOutcome(pending, 's-att', 'rpc-att', 1, 'accepted');
  pending = beginSend(pending, 's-plain', 'rpc-plain', 'plain', false, 'v-plain', false);
  pending = markSendOutcome(pending, 's-plain', 'rpc-plain', 1, 'accepted');
  const restored: ComposerPendingMap = rehydrateComposerPendingForMount(
    pending, 'generic wording', 'attachment wording');
  assert.equal(composerStateFor(restored, 's-att').phase, 'unconfirmed');
  assert.equal(composerStateFor(restored, 's-att').hadAttachments, true);
  assert.equal(composerStateFor(restored, 's-att').error, 'attachment wording');
  assert.equal(composerStateFor(restored, 's-plain').error, 'generic wording');
  // The existing two-argument API keeps its previous behavior.
  const legacy: ComposerPendingMap = rehydrateComposerPendingForMount(pending, 'only generic');
  assert.equal(composerStateFor(legacy, 's-att').error, 'only generic');
});

test('MF-2 F3 R1: edit-to-empty tombstones survive process-memory remount and merge consumes them', () => {
  forgetAllComposerMemory();
  const loginTag: string = 'login-f3-r1';
  const clearedSession: string = 'session-f3-r1-cleared';
  const otherSession: string = 'session-f3-r1-other';
  const loaded: ComposerJournalDraft[] = [
    draft(clearedSession, 'old accepted text', 'old-v1'),
    draft(otherSession, 'other loaded text', 'o1'),
  ];
  // The pending load had an edit-to-empty (record removed); the page
  // remembered empty drafts/pending plus the cleared session id.
  rememberComposerMemory(loginTag, [], emptyComposerPendingMap(), [clearedSession]);
  const snapshot = recallComposerMemory(loginTag);
  assert.ok(snapshot !== null);
  assert.deepEqual(snapshot!.clearedSessions, [clearedSession]);
  assert.deepEqual(snapshot!.drafts, []);
  // Copy safety: mutating the recalled list must not mutate the stored snapshot.
  snapshot!.clearedSessions.push('intruder');
  snapshot!.clearedSessions[0] = 'mutated';
  const recalled = recallComposerMemory(loginTag);
  assert.deepEqual(recalled!.clearedSessions, [clearedSession]);
  // A new page after remount starts a new load and merges with the recalled
  // tombstones: the old loaded text stays deleted; other sessions still load.
  const merged: ComposerJournalDraft[] = mergeComposerJournalDrafts(
    loaded, recalled!.drafts, recalled!.clearedSessions);
  assert.equal(composerJournalDraftFor(merged, clearedSession), null,
    'old loaded text stays deleted after unmount/remount');
  assert.equal(composerJournalDraftFor(merged, otherSession)?.text, 'other loaded text');
  // A newer non-empty overlay text still wins for the tombstoned session.
  const typedAgain: ComposerJournalDraft[] = [draft(clearedSession, 'typed again', 'new-v2')];
  assert.equal(composerJournalDraftFor(
    mergeComposerJournalDrafts(loaded, typedAgain, recalled!.clearedSessions), clearedSession)?.text,
    'typed again');
  // A successful merge consumes the list; the later remember stores the empty list.
  rememberComposerMemory(loginTag, merged, emptyComposerPendingMap(), []);
  assert.deepEqual(recallComposerMemory(loginTag)!.clearedSessions, []);
  // A failed/invalidated load retains the tombstones because the page remembers
  // the unchanged list again.
  rememberComposerMemory(loginTag, [], emptyComposerPendingMap(), [clearedSession]);
  assert.deepEqual(recallComposerMemory(loginTag)!.clearedSessions, [clearedSession]);
  // Logout/forget still blocks any late remember, including tombstones.
  forgetComposerMemory(loginTag);
  rememberComposerMemory(loginTag, [], emptyComposerPendingMap(), [clearedSession]);
  assert.equal(recallComposerMemory(loginTag), null);
  forgetAllComposerMemory();
});
