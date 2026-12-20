import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const PAGE = 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets';
const STORE = 'app/entry/src/main/ets/services/ComposerDraftStore.ets';

function read(relative: string): string {
  return readFileSync(new URL(relative, ROOT), 'utf8');
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

function methodBody(source: string, signature: string): string {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, 'missing method: ' + signature);
  const brace = source.indexOf('{', start);
  assert.ok(brace >= 0, 'missing body: ' + signature);
  let depth: number = 0;
  let quote: string = '';
  let i: number = brace;
  while (i < source.length) {
    const ch: string = source.charAt(i);
    if (quote.length > 0) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = '';
      }
    } else if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(brace + 1, i);
      }
    }
    i += 1;
  }
  throw new Error('unterminated method: ' + signature);
}

test('MF-2 page: memory guard restores before opt-in load; disappear remembers before flush', () => {
  const page: string = read(PAGE);
  const appear: string = methodBody(page, 'aboutToAppear(): void {');
  assert.ok(appear.includes('this.restoreRememberedComposerState();'));
  assert.ok(appear.indexOf('this.restoreRememberedComposerState();')
    < appear.indexOf('this.draftSaveState = enableDraftSave(this.draftSaveState);'));
  assert.ok(appear.includes('this.loadPersistedComposerDrafts();'));
  const disappear: string = methodBody(page, 'aboutToDisappear(): void {');
  assert.ok(disappear.includes('this.rememberComposerState();'));
  assert.ok(disappear.indexOf('this.rememberComposerState();')
    < disappear.indexOf('this.flushPersistedDrafts();'));
  const remember: string = methodBody(page, 'private rememberComposerState(): void {');
  assert.ok(remember.includes('rememberComposerMemory('));
  assert.ok(remember.includes('this.composerDrafts, this.composerPending, this.draftLoadClearedSessions)'),
    'the process memory handoff must carry the edit-to-empty tombstones across remount');
  const restore: string = methodBody(page, 'private restoreRememberedComposerState(): void {');
  assert.ok(restore.includes('recallComposerMemory(this.loginTag)'));
  assert.ok(restore.includes('rehydrateComposerPendingForMount('));
  assert.ok(restore.includes('this.draftLoadClearedSessions = snapshot.clearedSessions;'),
    'the new page must recall the tombstones with drafts/pending');
  assert.ok(restore.includes('this.unconfirmedSendError(true)'),
    'per-entry attachment wording must be chosen during rehydrate, not via the not-yet-open visible session');
  assert.equal(restore.includes('composerPendingForCurrent'), false,
    'at aboutToAppear historySessionId is not set yet; the visible-session lookup cannot apply the wording');
});

test('MF-2 page: opt-in load restores guards before enabling sends and merges draft versions by overlay', () => {
  const page: string = read(PAGE);
  const load: string = methodBody(page, 'private loadPersistedComposerDrafts(): void {');
  assert.ok(load.includes('this.draftStore.loadJournalResult(this.loginTag)'));
  assert.ok(load.includes('this.composerDrafts = mergeComposerJournalDrafts('));
  assert.ok(load.includes('this.dropConsumedPersistedDrafts(result.state.drafts, result.state.sends)'));
  assert.ok(load.indexOf('dropConsumedPersistedDrafts(') < load.indexOf('mergeComposerJournalDrafts('),
    'a memory-reconciled draft version must be dropped before old-vault merge');
  assert.ok(load.indexOf('mergeComposerJournalDrafts(') < load.indexOf('restorePersistedSendGuards('));
  assert.ok(load.indexOf('this.restorePersistedSendGuards(result.state.sends);')
    < load.indexOf('this.draftSaveState = markDraftLoadSucceeded(this.draftSaveState);'));
  assert.ok(load.includes('if (this.historyLoaded) {'));
  assert.ok(load.includes('this.refreshComposerAfterRecords();'));
  assert.ok(load.includes('this.draftLoadUnsafe = true;'));
  assert.ok(load.includes('this.draftLoadUnsafe = false;'));
  assert.ok(load.includes("if (this.composerNotice === '本机草稿仍在读取，请等待读取完成后再清除。')"));
  assert.ok(load.includes('this.composerNotice = \'\';'),
    'the loading-time clear refusal banner is removed when the load succeeds');
  assert.ok(load.includes('if (this.historyLoaded) {'), 'restored guard is reconciled against loaded history');
  // Both failure paths keep the unsafe block and show its reason.
  assert.ok((load.match(/this\.composerNotice = this\.draftJournalSendBlockText\(\);/g) || []).length >= 2);
  const direct: string = methodBody(page, 'private restorePersistedSendGuards(sends: ComposerJournalSend[]): void {');
  assert.ok(direct.includes('restoreUnconfirmedSend('));
  assert.ok(direct.includes('this.unconfirmedSendError(send.hadAttachments)'));
});

test('MF-2 F3 page: empty edits during a pending load are tombstoned; superseded old-bound drafts are dropped before merge', () => {
  const page: string = read(PAGE);
  const change: string = methodBody(page, 'private onComposerChange(value: string): void {');
  assert.ok(change.includes('value.length === 0'), 'only an edit-to-empty needs a tombstone');
  assert.ok(change.includes("this.draftSaveState.loadPhase === 'loading'"),
    'the tombstone is only needed while the opt-in load is pending');
  assert.ok(change.includes('this.draftSaveState.enabled'));
  const tombstoneAt: number = change.indexOf('this.draftLoadClearedSessions =');
  assert.ok(tombstoneAt > change.indexOf('setComposerJournalDraft('),
    'the tombstone is recorded with the same edit that removed the draft record');
  assert.ok(change.indexOf('this.historySessionId]', tombstoneAt) > tombstoneAt);
  assert.ok(change.includes('this.draftLoadClearedSessions.concat([this.historySessionId])'));

  const load: string = methodBody(page, 'private loadPersistedComposerDrafts(): void {');
  const mergeCallAt: number = load.indexOf('this.composerDrafts = mergeComposerJournalDrafts(');
  const tombstoneArgAt: number = load.indexOf('this.draftLoadClearedSessions);', mergeCallAt);
  assert.ok(mergeCallAt >= 0 && tombstoneArgAt > mergeCallAt,
    'the load merge must receive the pending empty-edit tombstones');
  const clearAt: number = load.indexOf('this.draftLoadClearedSessions = [];', tombstoneArgAt);
  assert.ok(clearAt > tombstoneArgAt, 'tombstones are consumed after a successful merge');
  assert.ok(clearAt < load.indexOf('this.restorePersistedSendGuards('));
  assert.ok(clearAt < load.indexOf('this.schedulePersistedDrafts();'));
  assert.ok(clearAt > load.indexOf('if (!result.ok) {'));
  assert.ok(clearAt < load.lastIndexOf('this.rememberComposerState();'),
    'the post-merge remember must persist the consumed tombstone list');
  assert.ok((load.match(/this\.rememberComposerState\(\);/g) || []).length >= 3,
    'failed, retried and successful loads remember the retained/consumed tombstones');

  const drop: string = methodBody(page, 'private dropConsumedPersistedDrafts(');
  assert.ok(drop.includes('isSupersededJournalSendInMemory('));
  assert.ok(drop.includes('sends[i].attempt, sends[i].draftVersion'));
  assert.ok(page.includes('isSupersededJournalSendInMemory,'));
});

test('MF-2 page: send locks request+draft version, preflights a bounded marker, then awaits the save barrier', () => {
  const page: string = read(PAGE);
  const send: string = methodBody(page, 'private sendComposer(): void {');
  assert.ok(send.includes('let draftVersion: string = \'\';'));
  assert.ok(send.includes('let nextDrafts: ComposerJournalDraft[] = this.composerDrafts;'));
  assert.ok(send.includes('draftVersion = this.newDraftVersion();'));
  assert.ok(send.includes('setComposerJournalDraft('));
  assert.ok(send.includes('beginSend('));
  assert.ok(send.includes('let nextPending: ComposerPendingMap = beginSend('));
  assert.ok(send.includes('this.composerPending, sessionId, requestId, text, queueMode,'));
  assert.ok(send.includes('draftVersion, attachmentIds.length > 0);'));
  assert.ok(send.includes('this.buildComposerJournal(nextDrafts, nextPending)'));
  assert.ok(send.includes('const candidateSend: ComposerJournalSend = {'));
  assert.ok(send.includes('hadAttachments: attachmentIds.length > 0,'));
  assert.ok(send.includes('composerJournalPayloadContainsSend(candidatePayload, candidateSend, candidateDraft.text)'));
  assert.ok(send.includes('this.composerPending = nextPending;'));
  assert.ok(send.includes('this.composerDrafts = nextDrafts;'));
  // Preflight returns before the in-memory lock or any request.
  const preflight = send.indexOf('composerJournalPayloadContainsSend(candidatePayload, candidateSend, candidateDraft.text)');
  const preflightReturn = send.indexOf('return;', preflight);
  const lockAt = send.indexOf('this.composerPending = nextPending;');
  assert.ok(preflight >= 0 && preflightReturn > preflight && lockAt > preflightReturn,
    'an unfit marker must be refused before committing the posting guard');

  // The RPC lives only in the helper, never directly in sendComposer.
  assert.equal(send.includes("sdk.call('session/prompt'"), false);
  assert.ok(send.includes('this.dispatchComposerPrompt('));

  // Opt-in off: no new disk write; immediate dispatch after the memory handoff.
  const offAt = send.indexOf('if (!this.draftSaveState.enabled) {');
  const offEnd = send.indexOf('return;', offAt);
  const offBranch = send.slice(offAt, offEnd);
  assert.ok(offBranch.includes('this.draftStore.saveJournal') === false,
    'save-off must not call the persistent store');
  assert.ok(offBranch.includes('this.dispatchComposerPrompt('));

  // Opt-in on: saveJournal is the barrier; dispatch happens only after the
  // callback proves ok + identity + still-posting + write-state + attachments.
  const saveAt = send.indexOf('this.draftStore.saveJournal(captureLoginTag, candidateJournal).then((ok: boolean) => {');
  assert.ok(saveAt >= 0);
  const callback: string = send.slice(saveAt);
  assert.ok(callback.includes('if (!identitySame) {'));
  assert.ok(callback.indexOf('if (!identitySame) {') < callback.indexOf('if (!ok) {'));
  assert.ok(callback.includes('if (!ok) {'));
  const notOk = callback.indexOf('if (!ok) {');
  const notOkEnd = callback.indexOf('return;', notOk);
  assert.ok(callback.slice(notOk, notOkEnd).includes('this.abortUnsentComposerSend('));
  assert.ok(callback.includes('composerSaveAllowsDispatch('));
  assert.ok(callback.indexOf('composerSaveAllowsDispatch(') < callback.indexOf('this.dispatchComposerPrompt('));
  assert.equal((callback.match(/this\.dispatchComposerPrompt\(/g) || []).length, 1,
    'only the proven-save path may dispatch after the await');
  assert.ok(send.includes('this.draftSafetyEpoch === sendEpoch'));
  assert.ok(send.includes('this.loginTag === captureLoginTag'));
  assert.ok(send.includes('this.origin === captureOrigin'));
  assert.ok(send.includes('this.generation === captureGeneration'));
  assert.ok(send.includes('this.composerAttachmentAttemptStillSending(attachmentIds)'));
  assert.ok(send.includes('!this.readLinkWriteFrozen()'));
  assert.ok(send.includes('this.abortUnsentComposerSend('));
  assert.equal(send.includes('setTimeout'), false);
  const dispatch: string = methodBody(page, 'private dispatchComposerPrompt(');
  assert.equal((dispatch.match(/sdk\.call\('session\/prompt'/g) || []).length, 1);
  assert.ok(!dispatch.includes('setTimeout'));
  assert.ok(send.includes('this.rememberComposerState();'));
});

test('MF-2 page: pending/uncertain/clear/load-failure cannot bypass the journal-ready guard', () => {
  const page: string = read(PAGE);
  const ready: string = methodBody(page, 'private draftJournalReadyForSend(): boolean {');
  assert.ok(ready.indexOf('if (this.draftLoadUnsafe)') >= 0);
  assert.ok(ready.includes("this.draftSaveState.loadPhase === 'done'"));
  assert.ok(ready.includes("this.draftSaveState.loadPhase === 'idle'"),
    'a storage-confirmed clear after an unsafe load may release the block');
  assert.ok(ready.includes("this.draftSaveState.clearPhase !== 'clearing'"));
  const canSend: string = methodBody(page, 'private canSendComposer(): boolean {');
  assert.ok(canSend.includes('if (!this.draftJournalReadyForSend()) {'));
  assert.ok(canSend.indexOf('draftJournalReadyForSend') < canSend.indexOf('canSendForSession('));
  const flush: string = methodBody(page, 'private flushPersistedDrafts(): void {');
  assert.ok(flush.includes('if (this.draftLoadUnsafe)'));
  assert.ok(flush.indexOf('if (this.draftLoadUnsafe)') < flush.indexOf('this.draftStore.saveJournal'));
  assert.ok(flush.includes('this.persistedComposerJournal()'));
  const clearStore: string = methodBody(page, 'private clearStoredDrafts(revision: number): void {');
  assert.ok(clearStore.includes('this.draftLoadUnsafe = false;'));
  assert.ok(clearStore.includes('this.composerNotice ='));
  const toggle: string = methodBody(page, 'private onToggleDraftSave(isOn: boolean): void {');
  assert.ok(toggle.includes('this.draftSafetyEpoch += 1;'));
  assert.ok(toggle.includes('this.clearStoredDrafts(this.draftSaveState.revision);'));
  const clear: string = methodBody(page, 'private clearSavedDrafts(): void {');
  const loadGuardAt: number = clear.indexOf(
    "this.draftSaveState.enabled && this.draftSaveState.loadPhase === 'loading'");
  assert.ok(loadGuardAt >= 0 && loadGuardAt < clear.indexOf('this.draftSafetyEpoch += 1;'),
    'do not cancel an in-flight load / wedge pending saves when clear is tapped');
  assert.ok(clear.slice(loadGuardAt).includes('请等待读取完成后再清除'));
  assert.ok(clear.includes('this.draftSafetyEpoch += 1;'));
  assert.ok(clear.includes('this.draftStore') === false);
  assert.ok(clear.includes("markDraftEdited(this.composerPending, this.historySessionId, '')"));
  assert.ok(clear.includes('if (!this.draftLoadUnsafe && hasDurableComposerSend(this.composerPending)) {'));
  assert.ok(clear.includes('this.flushPersistedDrafts();'));
  const durableBranchAt: number = clear.indexOf('hasDurableComposerSend(this.composerPending)');
  assert.ok(durableBranchAt >= 0 && durableBranchAt < clear.indexOf('beginDraftClear('),
    'marker-preserving branch must run before whole-vault clear');
  assert.ok(clear.includes('markDraftSaveEdited(this.draftSaveState)'));
  const drop: string = methodBody(page, 'private dropConsumedPersistedDrafts(');
  assert.ok(drop.includes('isConsumedJournalSendInMemory('));
  assert.ok(drop.includes('clearComposerJournalDraftIfVersion('));
});

test('MF-2 page: unconfirmed text exposes reason, last-check, manual path, attachment disclosure and button label', () => {
  const page: string = read(PAGE);
  const status: string = methodBody(page, 'private composerStatusText(): string {');
  assert.ok(status.includes("if (pending.phase === 'unconfirmed')"));
  assert.ok(status.includes('发送结果待确认'));
  assert.ok(status.includes('最后核对'));
  assert.ok(status.includes('仅已加载历史窗口'));
  assert.ok(status.includes('请刷新或查看该会话'));
  assert.ok(status.includes('pending.hadAttachments'));
  assert.ok(status.includes('无法恢复或重发该附件'));
  assert.ok(status.includes("this.composerUnconfirmedCheckAt(pending.sessionId)"));
  assert.ok(page.includes('this.setComposerUnconfirmedCheck(sessionId, Date.now());'),
    'each completed history refresh updates the last-check time');
  assert.ok(page.includes("? '发送中' : (this.composerPhaseNow() === 'unconfirmed' ? '待确认' : '发送')"));
  assert.ok(page.includes("发送结果待确认，未确认前不能重发"));
  assert.ok(page.includes("旧版本机草稿没有发送标记，无法证明尚未发送"));
  const isError: string = methodBody(page, 'private composerStatusIsError(): boolean {');
  assert.ok(isError.includes("pending.phase === 'unconfirmed'"));
  const open: string = methodBody(page, 'private openHistory(item: SessionSummary): void {');
  assert.ok(open.includes('composerJournalDraftText(this.composerDrafts, item.sessionId)'));
  const change: string = methodBody(page, 'private onComposerChange(value: string): void {');
  assert.ok(change.includes('setComposerJournalDraft('));
  assert.ok(change.includes('this.newDraftVersion()'));
  assert.ok(change.includes('this.rememberComposerState();'));
});

test('MF-2 store: journal write is serialized per login and duplicate callbacks use result-bearing API', () => {
  const store: string = read(STORE);
  const save: string = methodBody(store, 'async saveJournal(loginTag: string, state: ComposerJournalState): Promise<boolean> {');
  assert.ok(save.includes('const payload: string = serializeComposerJournal(state);'));
  assert.ok(save.includes('if (payload.length === 0) {'));
  assert.ok(save.indexOf('if (payload.length === 0)') < save.indexOf('await enqueueLoginWork(loginTag'));
  assert.ok((save.match(/revokedLoginTags\.has\(loginTag\)/g) || []).length >= 2);
  assert.ok(save.includes('await this.writeJournal(secretBytes, aliasBytes)'));
  const load: string = methodBody(store, 'async loadJournalResult(loginTag: string): Promise<ComposerDraftLoadResult> {');
  assert.ok(load.includes('await enqueueLoginWork(loginTag'));
  const readJournal: string = methodBody(store,
    'private async readJournal(aliasBytes: Uint8Array): Promise<ComposerDraftLoadResult | null> {');
  assert.ok(readJournal.includes('parseComposerJournal('));
  assert.ok(readJournal.includes('if (!parsed.ok)'));
  assert.ok(readJournal.includes('emptyComposerJournalState()'));
  assert.ok(readJournal.includes('return null;'));
  const logout: string = methodBody(store, 'clearForLogout(loginTag: string): Promise<void> {');
  assert.ok(logout.indexOf('revokedLoginTags.add(loginTag);') >= 0);
  assert.ok(logout.indexOf('forgetComposerMemory(loginTag);') >= 0);
  assert.ok(logout.indexOf('revokedLoginTags.add(loginTag);') < logout.indexOf('return this.clear(loginTag);'));
  assert.equal(logout.includes('await'), false);
  const queue = stripComments(store);
  assert.ok(queue.includes('const previous: Promise<void> | undefined = loginQueues.get(loginTag);'));
  assert.ok(queue.includes('const run: Promise<void> = base.then(work, work);'),
    'per-login writes must stay FIFO so a delayed old snapshot cannot jump the queued marker');
});

test('MF-2 D1 page: the send-marker save barrier defers flushes; both save settlement paths rebuild a fresh snapshot', () => {
  const page: string = read(PAGE);
  const flush: string = methodBody(page, 'private flushPersistedDrafts(): void {');
  const barrierAt: number = flush.indexOf('this.draftFlushBarrier.sendSavesInFlight > 0');
  assert.ok(barrierAt >= 0, 'flushPersistedDrafts must check the send-save barrier');
  assert.ok(barrierAt < flush.indexOf('this.persistedComposerJournal()'),
    'no snapshot may be built/queued from posting state while the send save is unresolved');
  assert.ok(barrierAt < flush.indexOf('beginDraftSave('));
  const barrierReturn: number = flush.indexOf('return;', barrierAt);
  assert.ok(flush.slice(barrierAt, barrierReturn).includes('deferComposerDraftFlush(this.draftFlushBarrier)'),
    'a flush during the barrier is remembered, not discarded');
  assert.equal(flush.slice(0, barrierAt).includes('saveJournal('), false,
    'no save may be queued before the barrier check');

  const send: string = methodBody(page, 'private sendComposer(): void {');
  const beginAt: number = send.indexOf('this.draftFlushBarrier = beginComposerSendSave(this.draftFlushBarrier);');
  const saveAt: number = send.indexOf('this.draftStore.saveJournal(captureLoginTag, candidateJournal)');
  assert.ok(beginAt >= 0 && beginAt < saveAt,
    'the barrier must be active before the marker save is queued');
  assert.ok(send.includes('let sendSaveSettled: boolean = false;'));
  assert.equal((send.match(/if \(!sendSaveSettled\) \{/g) || []).length, 2,
    'resolve and reject paths must settle the barrier exactly once');
  assert.equal((send.match(/endComposerSendSave\(this\.draftFlushBarrier, flushAfter\)/g) || []).length, 2);
  assert.ok(send.includes('this.draftFlushBarrier = ended.barrier;'));
  assert.ok(send.includes('if (ended.flush && identitySame && !this.disposed) {'));
  assert.ok(send.includes('const ended: ComposerDraftFlushEnd = endComposerSendSave(this.draftFlushBarrier, flushAfter);'));

  const notOkAt: number = send.indexOf('if (!ok) {');
  assert.ok(notOkAt > saveAt);
  const notOkBlock: string = send.slice(notOkAt, send.indexOf('return;', notOkAt));
  assert.ok(notOkBlock.includes('flushAfter = true;'),
    'a save resolving false must request the post-barrier cleanup flush even if the page changed');
  assert.ok(notOkBlock.includes('this.abortUnsentComposerSend('));
  assert.equal(notOkBlock.includes('this.flushPersistedDrafts();'), false,
    'the cleanup flush waits for the barrier instead of racing the unresolved save');

  const catchAt: number = send.indexOf('}).catch(() => {');
  assert.ok(catchAt > notOkAt);
  const catchBody: string = send.slice(catchAt);
  assert.ok(catchBody.indexOf('if (sendSaveSettled) {') >= 0,
    'a handler exception after the save settled must not be treated as a save rejection');
  assert.ok(catchBody.includes('flushAfter = true;'), 'a rejected save must also request the cleanup flush');
  assert.ok(catchBody.includes("'未发送：未决发送标记写入异常，本次没有发出请求。原文已保留，请重试。', false);"));
  assert.ok(catchBody.includes('if (!sendSaveSettled) {'));
  assert.equal((send.match(/this\.flushPersistedDrafts\(\);/g) || []).length, 2,
    'only the resolved and rejected finally blocks flush, after the barrier drains');
});

test('MF-2 D2 page: Host-confirmed accepted removal releases the exact queued guard before view-token checks; other receipts stay view-scoped', () => {
  const page: string = read(PAGE);
  const remove: string = methodBody(page, 'private removeQueuedItem(');
  const acceptedAt: number = remove.indexOf('queueRemoveReceiptConfirmsAccepted(outcome.ok, outcome.value)');
  const releaseAt: number = remove.indexOf('this.releaseQueueGuardAfterConfirmedRemoval(sessionId, item.rpcId);');
  const disposedGuardAt: number = remove.indexOf('if (this.disposed) {', acceptedAt);
  const firstViewGuard: number = remove.indexOf(
    "if (this.historySessionId !== sessionId || this.screen !== 'history'", releaseAt);
  assert.ok(acceptedAt >= 0, 'the accepted receipt must be classified through the ok+accepted helper');
  assert.ok(disposedGuardAt > acceptedAt && disposedGuardAt < releaseAt,
    'a disposed page must yield before release/remember/flush (shared memory/vault may belong to a replacement page)');
  const disposedBlock: string = remove.slice(disposedGuardAt, remove.indexOf('}', disposedGuardAt));
  assert.ok(disposedBlock.includes('return;'));
  assert.ok(disposedBlock.includes('reportComposerQueueRemoval(this.loginTag, sessionId, item.rpcId);'),
    'the disposed page records the verified receipt in the login-scoped process bridge');
  assert.equal(disposedBlock.includes('releaseQueueGuardAfterConfirmedRemoval'), false,
    'the disposed branch must not release');
  assert.equal(disposedBlock.includes('rememberComposerState'), false);
  assert.equal(disposedBlock.includes('flushPersistedDrafts'), false);
  assert.equal((remove.match(/reportComposerQueueRemoval\(/g) || []).length, 2,
    'only the accepted disposed branch and the false live-release branch record');
  assert.ok(releaseAt > acceptedAt, 'the accepted branch must release the queued guard');
  const releasedAt: number = remove.indexOf('const released: boolean =', acceptedAt);
  assert.ok(releasedAt > acceptedAt && releasedAt < releaseAt,
    'the live accepted path captures the helper result instead of ignoring it');
  const falseGuardAt: number = remove.indexOf('if (!released) {', releaseAt);
  assert.ok(falseGuardAt > releaseAt);
  const falseBlock: string = remove.slice(falseGuardAt, remove.indexOf('}', falseGuardAt));
  assert.ok(falseBlock.includes('reportComposerQueueRemoval(this.loginTag, sessionId, item.rpcId);'),
    'a false live release records the verified receipt in the process bridge');
  assert.equal(falseBlock.includes('return;'), false,
    'the current view-update flow still runs after the fallback report');
  assert.equal(remove.slice(releaseAt, falseGuardAt).includes('reportComposerQueueRemoval('), false,
    'a true live release does not record an extra ledger entry');
  assert.ok(firstViewGuard > remove.indexOf('}', falseGuardAt),
    'the fallback report happens before the view-token checks and does not bypass them');
  assert.ok(firstViewGuard > releaseAt,
    'a live same-page navigation still releases before the view token/screen check');
  const acceptedBlock: string = remove.slice(releaseAt, remove.indexOf('return;', releaseAt));
  assert.ok(acceptedBlock.includes('historySessionId !== sessionId'));
  assert.ok(acceptedBlock.includes("this.screen !== 'history'"));
  assert.ok(acceptedBlock.includes('removeToken !== this.composerQueueRemoveToken'),
    'view updates after a live accepted removal remain token-scoped');
  assert.ok(remove.slice(firstViewGuard, firstViewGuard + 140).includes('removeToken !== this.composerQueueRemoveToken'));
  assert.equal(remove.slice(acceptedAt, releaseAt).includes('composerQueueNote'), false);
  assert.equal(remove.slice(acceptedAt, releaseAt).includes('composerQueueRemovingId'), false);
  assert.equal((remove.match(/releaseQueueGuardAfterConfirmedRemoval\(/g) || []).length, 1,
    'failed/malformed/non-accepted and rejected receipts must not release guard state');
  const afterFirstGuard: string = remove.slice(firstViewGuard);
  assert.ok(afterFirstGuard.includes('if (!outcome.ok) {'));
  assert.ok(afterFirstGuard.includes("移除回执异常（缺少 accepted:true）"));
  const catchAt: number = remove.indexOf('}).catch(() => {');
  assert.ok(catchAt > firstViewGuard);
  assert.equal(remove.slice(catchAt).includes('releaseQueueGuardAfterConfirmedRemoval('), false);
  assert.equal(remove.slice(catchAt).includes('reportComposerQueueRemoval('), false);
  assert.equal(remove.includes('parseQueueRemoveAccepted'), false,
    'the page must not use the raw parser without the outcome.ok conjunction');

  const helper: string = methodBody(page, 'private releaseQueueGuardAfterConfirmedRemoval(');
  assert.ok(helper.includes('isDurableSendPhase(pending.phase)'));
  assert.equal(helper.includes('!pending.queued'), false,
    'a stale local queued guess must not prevent release on the exact confirmed rpcId');
  assert.ok(helper.includes('pending.requestId !== rpcId'));
  assert.ok(helper.includes('applyComposerQueueRemovals('));
  assert.ok(helper.includes('application.applied.length === 0'));
  assert.ok(helper.indexOf('applyComposerQueueRemovals(') < helper.indexOf('this.takeAttachmentAttempt('),
    'only a reducer-confirmed release settles the attachment attempt');
  assert.ok(helper.includes('this.composerPending = application.pending;'));
  assert.ok(helper.includes('this.rememberComposerState();'));
  assert.ok(helper.includes('this.flushPersistedDrafts();'));
  assert.ok(helper.includes('return true;'));
  assert.ok(helper.includes('return false;'));
});

test('MF-2 D1 disposed wiring: dispatch is recorded before the RPC; disappear settles only undispatched posting before remember', () => {
  const page: string = read(PAGE);
  const dispatch: string = methodBody(page, 'private dispatchComposerPrompt(');
  const recordAt: number = dispatch.indexOf('this.dispatchedComposerRequestIds');
  const callAt: number = dispatch.indexOf("sdk.call('session/prompt'");
  assert.ok(recordAt >= 0 && recordAt < callAt,
    'the requestId must be recorded before the prompt RPC can be in flight');
  assert.ok(dispatch.includes('this.dispatchedComposerRequestIds.indexOf(requestId) < 0'));
  assert.ok(dispatch.includes('this.dispatchedComposerRequestIds.concat([requestId])'));

  const disappear: string = methodBody(page, 'aboutToDisappear(): void {');
  const settleAt: number = disappear.indexOf('this.settleUnsentPostingOnDisappear();');
  const rememberAt: number = disappear.indexOf('this.rememberComposerState();');
  assert.ok(settleAt >= 0 && settleAt < rememberAt,
    'the settled snapshot must be what remember/handoff stores on disappearance');

  const helper: string = methodBody(page, 'private settleUnsentPostingOnDisappear(): void {');
  assert.ok(helper.includes('failUndispatchedPostingSends('));
  assert.ok(helper.includes('this.dispatchedComposerRequestIds'));
  assert.ok(helper.includes("previous.phase !== 'posting'"));
  assert.ok(helper.includes("after.phase !== 'failed'"));
  assert.ok(helper.includes('this.takeAttachmentAttempt(previous.sessionId, previous.requestId)'));
  assert.ok(helper.includes('settleDraftsRejected('));
  assert.ok(helper.includes('this.composerPending = next;'));
  assert.ok(helper.indexOf('failUndispatchedPostingSends(') < helper.indexOf('this.takeAttachmentAttempt('),
    'attachment settlement follows only the pure transition that identified a failed unsent entry');
});

test('MF-2 D2 bridge wiring: listener registers before the first drain, unregisters on dispose and re-drains after vault guards restore', () => {
  const page: string = read(PAGE);
  const appear: string = methodBody(page, 'aboutToAppear(): void {');
  const restoreAt: number = appear.indexOf('this.restoreRememberedComposerState();');
  const attachAt: number = appear.indexOf('this.attachComposerQueueRemovalListener();');
  const drainAt: number = appear.indexOf('drainComposerQueueRemovals(this.loginTag);');
  const enableAt: number = appear.indexOf('this.draftSaveState = enableDraftSave(this.draftSaveState);');
  assert.ok(restoreAt >= 0 && attachAt > restoreAt && drainAt > attachAt && enableAt > drainAt,
    'the listener is registered and remembered removals are applied before the opt-in load starts');

  const disappear: string = methodBody(page, 'aboutToDisappear(): void {');
  const detachAt: number = disappear.indexOf('this.detachComposerQueueRemovalListener();');
  assert.ok(detachAt >= 0 && detachAt < disappear.indexOf('this.rememberComposerState();'),
    'the page stops listening before remembering its state for disappearance');

  const attach: string = methodBody(page, 'private attachComposerQueueRemovalListener(): void {');
  assert.ok(attach.includes('registerComposerQueueRemovalListener('));
  assert.ok(attach.includes('this.disposed || this.loginTag !== listenerLoginTag'),
    'a stale or disposed callback must not release or flush its old state');
  assert.ok(attach.includes('return this.releaseQueueGuardAfterConfirmedRemoval(sessionId, rpcId);'));
  assert.ok(attach.includes("this.queueRemovalListenerLoginTag = listenerId > 0 ? listenerLoginTag : '';"));

  const detach: string = methodBody(page, 'private detachComposerQueueRemovalListener(): void {');
  assert.ok(detach.includes('unregisterComposerQueueRemovalListener('));
  assert.ok(detach.includes('this.queueRemovalListenerLoginTag, this.queueRemovalListenerId'));
  assert.ok(detach.includes('this.queueRemovalListenerId = 0;'));
  assert.ok(detach.includes("this.queueRemovalListenerLoginTag = '';"));

  const load: string = methodBody(page, 'private loadPersistedComposerDrafts(): void {');
  const guardsAt: number = load.indexOf('this.restorePersistedSendGuards(result.state.sends);');
  const loadDrainAt: number = load.indexOf('drainComposerQueueRemovals(this.loginTag);', guardsAt);
  assert.ok(guardsAt >= 0 && loadDrainAt > guardsAt,
    'a guard restored only from the vault is offered to the bridge after restore');
  assert.ok(loadDrainAt < load.indexOf('this.draftSaveState = markDraftLoadSucceeded(this.draftSaveState);'));
  assert.equal(load.indexOf('drainComposerQueueRemovals(this.loginTag);'), loadDrainAt,
    'the load method drains once, after restoring the persisted guards');

  const helper: string = methodBody(page, 'private releaseQueueGuardAfterConfirmedRemoval(');
  assert.ok(helper.includes('applyComposerQueueRemovals(this.composerPending, [removal]);'));
  assert.ok(helper.includes('application.applied.length === 0'));
  assert.ok(helper.includes('this.composerPending = application.pending;'));
  assert.ok(helper.includes('this.takeAttachmentAttempt(sessionId, pending.requestId)'));
  assert.ok(helper.includes('this.attachmentDrafts = settleDraftsAccepted(this.attachmentDrafts, ids);'));
  assert.ok(helper.includes('this.rememberComposerState();'));
  assert.ok(helper.includes('this.flushPersistedDrafts();'));
  assert.ok(helper.includes('return true;'));
  assert.ok(helper.includes('return false;'));
});
