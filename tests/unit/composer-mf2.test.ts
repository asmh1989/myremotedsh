import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseComposerJournal,
  serializeComposerJournal,
  setComposerJournalDraft,
  clearComposerJournalDraftIfVersion,
  composerJournalDraftFor,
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
  hasDurableComposerSend,
  isConsumedJournalSendInMemory,
  isDurableSendPhase,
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
