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
  assert.ok(remember.includes('rememberComposerMemory(this.loginTag, this.composerDrafts, this.composerPending)'));
  const restore: string = methodBody(page, 'private restoreRememberedComposerState(): void {');
  assert.ok(restore.includes('recallComposerMemory(this.loginTag)'));
  assert.ok(restore.includes('rehydrateComposerPendingForMount('));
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
