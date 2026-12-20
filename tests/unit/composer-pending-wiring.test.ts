import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const PAGE_RELATIVE = 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets';

function readPage(): string {
  return readFileSync(new URL(PAGE_RELATIVE, ROOT), 'utf8');
}

/** Extract a method's body using balanced braces (fixtures used here have no unbalanced brace literals). */
function methodBody(source: string, signature: string): string {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, 'missing method: ' + signature);
  const brace = source.indexOf('{', start);
  assert.ok(brace >= 0, 'missing body: ' + signature);
  let depth: number = 0;
  for (let i = brace; i < source.length; i++) {
    const ch: string = source.charAt(i);
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(brace + 1, i);
      }
    }
  }
  throw new Error('unterminated method: ' + signature);
}

test('P2-04 pending wiring: single per-session map replaces the legacy single-session fields', () => {
  const page: string = readPage();
  assert.ok(page.includes("} from '../core/composer/composer-pending';"));
  assert.match(page, /@State composerPending: ComposerPendingMap = emptyComposerPendingMap\(\);/);
  assert.match(page, /@State composerNotice: string = '';/);
  // Exactly one initializer: the pending map is never re-created/reset elsewhere.
  assert.equal(page.match(/emptyComposerPendingMap\(\)/g)?.length, 1,
    'pending map must only be initialized once');

  const legacyFields: string[] = [
    'composerPhase',
    'composerError',
    'composerSentText',
    'composerRequestId',
    'composerStopping',
    'composerCancelAccepted',
    'composerStopNote',
    'composerStopError',
    'composerQueuePosting',
  ];
  for (const legacy of legacyFields) {
    assert.ok(!new RegExp('\\b' + legacy + '\\b').test(page),
      'legacy single-session field must be gone: ' + legacy);
  }
  // Derived reads exist instead of duplicate writable state.
  assert.ok(page.includes('private composerPendingForCurrent(): ComposerSessionPending'));
  assert.ok(page.includes('return composerStateFor(this.composerPending, this.historySessionId);'));
  assert.ok(page.includes('private composerPhaseNow(): string'));
  assert.ok(page.includes('private composerStoppingNow(): boolean'));
  assert.ok(page.includes('private composerQueuePostingNow(): boolean'));
});

test('P2-04 pending wiring: navigation / follow stop / load / foreground resync never reset pending state', () => {
  const page: string = readPage();
  const bodies: Array<[string, string]> = [
    ['openHistory', methodBody(page, 'private openHistory(item: SessionSummary): void {')],
    ['backToList', methodBody(page, 'private backToList(): void {')],
    ['loadHistory', methodBody(page, 'private loadHistory(): void {')],
    ['loadOlderHistory', methodBody(page, 'private loadOlderHistory(): void {')],
    ['stopConversationFollow', methodBody(page, 'private stopConversationFollow(): void {')],
    ['startConversationFollow', methodBody(page, 'private startConversationFollow(sessionId: string): void {')],
    ['onAppForegroundTick', methodBody(page, 'private onAppForegroundTick(propName: string): void {')],
  ];
  for (const [name, body] of bodies) {
    assert.ok(!body.includes('composerPending'), name + ' must not write/reset composerPending');
    assert.ok(!body.includes('emptyComposerPendingMap'), name + ' must not recreate the pending map');
    assert.ok(!body.includes('composerStopping'), name + ' must not clear the old stop flags');
    assert.ok(!body.includes('composerCancelAccepted'), name + ' must not clear accepted stop flags');
  }
  // The follow stop resets only the transient, records-derived running flag.
  const followStop: string = methodBody(page, 'private stopConversationFollow(): void {');
  assert.ok(followStop.includes('this.composerTurnRunning = false;'));
});

test('P2-04 pending wiring: send / stop callbacks write the origin session and never drop by visible session', () => {
  const page: string = readPage();
  const send: string = methodBody(page, 'private sendComposer(): void {');
  const dispatch: string = methodBody(page, 'private dispatchComposerPrompt(');
  const stop: string = methodBody(page, 'private stopComposerTurn(): void {');
  const callbacks: string = send + '\n' + dispatch + '\n' + stop;

  assert.ok(!callbacks.includes('historySessionId !== sessionId'), 'must not discard a late receipt by visible session');
  assert.ok(!callbacks.includes('sameSession'), 'must not use the old sameSession drop guard');
  assert.ok(!callbacks.includes('historySessionId !== sid'), 'must not discard a late receipt by visible session');
  // Only disposed is allowed to stop the callback before the reducer writes back.
  assert.match(send, /if \(this\.disposed\) \{\s*return;\s*\}/);
  assert.match(dispatch, /if \(this\.disposed\) \{\s*return;\s*\}/);
  assert.match(stop, /if \(this\.disposed\) \{\s*return;\s*\}/);
  assert.ok(send.includes('beginSend('));
  assert.ok(send.includes('this.composerPending, sessionId, requestId, text, queueMode,'));
  assert.ok(send.includes('draftVersion, attachmentIds.length > 0);'));
  assert.match(dispatch, /markSendOutcome\(\s*this\.composerPending, sessionId, requestId, attempt, decision\.phase, errorText\)/);
  assert.match(dispatch, /markSendOutcome\(\s*this\.composerPending, sessionId, requestId, attempt, 'uncertain', errorText\)/);
  assert.equal(dispatch.includes('releaseQueuedSend('), false,
    'accepted:true in a queue-mode send still waits for user/message or confirmed queue removal');
  assert.ok(send.includes('composerStateFor(nextPending, sessionId).attempt'));

  assert.ok(stop.includes('canBeginStop(composerStateFor(this.composerPending, sessionId), this.composerTurnRunning)'));
  assert.ok(stop.includes('beginStop(this.composerPending, sessionId, observedSeq, this.composerTurnRunning)'));
  assert.ok(stop.includes('composerStateFor(this.composerPending, sessionId).stopAttempt'));
  assert.match(stop, /markCancelAccepted\(this\.composerPending, sessionId, stopAttempt\)/);
  assert.match(stop, /markCancelFailure\(\s*this\.composerPending, sessionId, stopAttempt, 'failed'/);
  assert.match(stop, /markCancelFailure\(\s*this\.composerPending, sessionId, stopAttempt, 'uncertain'/);
  assert.ok(stop.includes('this.composerLatestObservedSeq()'));
  // A late stale outcome must not run draft/queue side effects.
  assert.match(dispatch, /if \(this\.composerPending === beforeOutcome\) \{\s*return;\s*\}/);
});

test('P2-04 pending wiring: refresh reconciles persisted rpcIds and confirms stop only from fresh turn/end seq', () => {
  const page: string = readPage();
  const refresh: string = methodBody(page, 'private refreshComposerAfterRecords(): void {');
  assert.ok(refresh.includes('const entries: ComposerSessionPending[] = this.composerPending;'),
    'refresh must scan the pending entries');
  assert.ok(refresh.includes('userMessageHasRpcId(this.historyRecords, entry.requestId)'));
  assert.ok(refresh.includes('reconcileSentRpcId(this.composerPending, sessionId, entry.requestId)'));
  assert.ok(refresh.includes('latestTurnEndSeq(this.historyRecords)'));
  assert.ok(refresh.includes('latestTurnEndKind(this.historyRecords)'));
  assert.ok(refresh.includes('onTurnEnded('));
  assert.ok(refresh.includes('currentDraft.version === entry.draftVersion'),
    'reconciliation must use the bound draft version, not text equality');
  assert.ok(refresh.includes('clearComposerJournalDraftIfVersion('));
  assert.ok(refresh.includes('this.setComposerUnconfirmedCheck(sessionId, Date.now());'),
    'unconfirmed must show a last checked time, not imply Host failure');
  assert.ok(refresh.includes('entry.sessionId !== sessionId'), 'only this history window\'s session may be reconciled');
  assert.ok(!refresh.includes('emptyComposerPendingMap'));
  assert.ok(!refresh.includes('this.composerPending = [];'));
  assert.ok(!refresh.includes('settleComposerStopIfTurnEnded'));
  assert.ok(!refresh.includes('reconcileComposerFromRecords'));

  // Both history load/older-merge and follow merges call the same refresh path.
  const applyHistoryView: string = methodBody(page, 'private applyHistoryView(view: HistoryView): void {');
  assert.ok(applyHistoryView.includes('this.refreshComposerAfterRecords();'));
  // Stop baseline comes from observed records (not a reset) and disposed-only callbacks call refresh.
  const stop: string = methodBody(page, 'private stopComposerTurn(): void {');
  assert.ok(stop.includes('this.composerLatestObservedSeq()'));
  assert.ok(stop.includes('this.refreshComposerAfterRecords();'));
});

test('P2-04 pending wiring: UI derives send/stop/queue labels from the per-session state', () => {
  const page: string = readPage();
  assert.ok(page.includes('.enabled(this.composerPhaseNow() !== \'posting\')'));
  assert.ok(page.includes("Text(this.composerStoppingNow() ? '停止中…' : '停止')"));
  assert.ok(page.includes('.enabled(this.composerCanStopNow())'));
  assert.ok(page.includes("this.composerStoppingNow() ? '正在停止本轮' : '停止本轮'"));
  assert.ok(page.includes("Text(this.composerQueuePostingNow() ? '排队中' : '排队')"));
  assert.ok(page.includes('.enabled(this.canSendComposer() && !this.composerQueuePostingNow())'));
  assert.ok(page.includes("? '发送中' : (this.composerPhaseNow() === 'unconfirmed' ? '待确认' : '发送')"));
  assert.ok(page.includes("this.composerPhaseNow() === 'unconfirmed' ? '发送结果待确认，未确认前不能重发' : '发送消息'"));
  assert.ok(page.includes('return canSendForSession(this.composerPendingForCurrent(), this.composerDraft);'));
  assert.ok(page.includes('return canBeginStop(this.composerPendingForCurrent(), this.composerTurnRunning);'));

  // queueMode is recorded per attempt; queue acceptance remains guarded and
  // its note is shown. Only the confirmed queue-removal path may release it.
  const send: string = methodBody(page, 'private sendComposer(): void {');
  const dispatch: string = methodBody(page, 'private dispatchComposerPrompt(');
  assert.ok(send.includes('const queueMode: boolean = this.composerTurnRunning;'));
  assert.ok(!dispatch.includes('releaseQueuedSend('));
  assert.ok(dispatch.includes('if (queueMode) {'));
  assert.ok(dispatch.includes("this.composerQueueNote = '已加入排队（Host 已受理；待当前轮结束后按序发送）。';"));
  const remove: string = methodBody(page, 'private removeQueuedItem(');
  assert.ok(remove.includes('this.releaseQueueGuardAfterConfirmedRemoval(sessionId, item.rpcId);'));
  const helper: string = methodBody(page, 'private releaseQueueGuardAfterConfirmedRemoval(');
  assert.ok(helper.includes('!isDurableSendPhase(pending.phase) || pending.requestId.length === 0'));
  assert.equal(helper.includes('!pending.queued'), false,
    'the local queued guess is not the identity; a Host-confirmed removal uses the exact rpcId');
  assert.ok(helper.includes('pending.requestId !== rpcId'));
  assert.ok(helper.includes('applyComposerQueueRemovals('));
  assert.ok(helper.includes('application.applied.length === 0'));
  assert.ok(helper.includes('this.flushPersistedDrafts()'));
  assert.ok(helper.includes('const ids: string[] = this.takeAttachmentAttempt(sessionId, pending.requestId);'));
  assert.ok(helper.includes('this.attachmentDrafts = settleDraftsAccepted(this.attachmentDrafts, ids);'));
});

test('P2-04 pending wiring: only real TextArea changes call markDraftEdited (never session open/restore)', () => {
  const page: string = readPage();
  const occurrences: string[] = page.split('markDraftEdited(').slice(1);
  // import line does not contain '(', call sites are onComposerChange + clearSavedDrafts.
  assert.ok(page.includes('this.composerPending = markDraftEdited(this.composerPending, this.historySessionId, value);'));
  assert.ok(page.includes("this.composerPending = markDraftEdited(this.composerPending, this.historySessionId, '');"));
  const open: string = methodBody(page, 'private openHistory(item: SessionSummary): void {');
  assert.ok(!open.includes('markDraftEdited'));
  const followStop: string = methodBody(page, 'private stopConversationFollow(): void {');
  assert.ok(!followStop.includes('markDraftEdited'));
  const onComposerChange: string = methodBody(page, 'private onComposerChange(value: string): void {');
  assert.ok(onComposerChange.includes('markDraftEdited'));
  assert.ok(occurrences.length >= 2);
});
