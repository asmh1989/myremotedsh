import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const PAGE = 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets';
const STORE = 'app/entry/src/main/ets/services/ComposerDraftStore.ets';
const STATE = 'app/entry/src/main/ets/core/composer/composer-draft-save.ts';

function read(relative: string): string {
  return readFileSync(new URL(relative, ROOT), 'utf8');
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

/** Extract a method's body using balanced braces (fixtures here have no unbalanced brace literals). */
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

test('P2-04 draft-save wiring: one state + pure footer helper; the page never writes a saved claim itself', () => {
  const page: string = read(PAGE);
  assert.match(page, /@State draftSaveState: ComposerDraftSaveState = emptyComposerDraftSaveState\(\);/);
  assert.equal(page.match(/emptyComposerDraftSaveState\(\)/g)?.length, 1,
    'draft save state must have exactly one initializer');
  assert.ok(!/draftSaveEnabled/.test(page), 'legacy draftSaveEnabled flag must be gone');
  assert.ok(!/\bdraftSaveNote\b/.test(page), 'legacy free-form draftSaveNote must be gone');

  // The phrase is generated only by the pure helper's saved branch.
  const pageCode: string = stripComments(page);
  assert.equal(pageCode.includes('已加密保存本机'), false,
    'page must not hard-code the saved claim outside the pure footer helper');
  assert.ok(pageCode.includes('composerDraftSaveFooterText(this.draftSaveState, this.composerDraft.length, unsavedReason)'));
  assert.ok(pageCode.includes('this.draftSaveState.enabled'));
  assert.ok(pageCode.includes("this.draftSaveState.clearPhase !== 'idle'"),
    'clear status must keep the footer row visible even when saving is off and the draft is empty');

  const stateCode: string = stripComments(read(STATE));
  assert.equal(stateCode.split('已加密保存本机').length - 1, 1,
    'the saved phrase must exist in exactly one branch of composerDraftSaveFooterText');
  assert.ok(stateCode.indexOf('已加密保存本机') > stateCode.indexOf("if (state.savePhase === 'saved') {"));
});

test('P2-04 draft-save wiring: flush is revision/token guarded and honest about failures', () => {
  const page: string = read(PAGE);
  const flush: string = methodBody(page, 'private flushPersistedDrafts(): void {');
  assert.ok(flush.includes('const journal: ComposerJournalState = this.persistedComposerJournal();'));
  assert.ok(flush.includes('const serialized: string = serializeComposerJournal(journal);'));
  assert.ok(flush.includes('this.draftStore.saveJournal(this.loginTag, journal)'));
  assert.ok(flush.includes('this.rememberComposerState();'));
  assert.ok(flush.includes('const before: ComposerDraftSaveState = this.draftSaveState;'));
  assert.ok(flush.includes('this.draftSaveState = beginDraftSave(before);'));
  assert.ok(flush.includes('if (this.draftSaveState === before)'),
    'must not write a snapshot while a clear is in flight');
  assert.ok(flush.includes('const revision: number = this.draftSaveState.revision;'));
  assert.ok(flush.includes('const saveToken: number = this.draftSaveState.saveToken;'));
  assert.ok(flush.includes("this.draftSavedPayload = '';"));
  assert.ok(flush.includes('markDraftSaved(beforeApply, revision, saveToken)'));
  assert.ok(flush.includes('if (applied !== beforeApply)'));
  assert.ok(flush.includes('this.draftSavedPayload = serialized;'));
  assert.ok(flush.includes("if (serialized.length === 0)"),
    'an unpersistable journal must fail without overwriting the vault');
  assert.ok(flush.includes('未决发送记录无法安全保存'));
  assert.ok(flush.includes('markDraftSaveFailed(this.draftSaveState, revision, saveToken, reason)'));
  assert.ok(flush.includes("'本机草稿保存异常'"));
  assert.ok((flush.match(/if \(this\.disposed\)/g) || []).length >= 2,
    'both save callbacks must ignore a disposed page');
  assert.ok(!flush.includes('draftSaveNote'));
  // Save callbacks write by revision/token, not by visible session identity.
  assert.equal(/historySessionId\s*!==\s*sessionId/.test(flush), false);

  const reason: string = methodBody(page,
    'private draftSaveFailureReason(serialized: string, sessionId: string, text: string): string {');
  assert.ok(reason.includes('this.draftSaveSnapshotUnsavedReason(serialized, sessionId, text)'));
  assert.ok(reason.includes("'本机草稿未能写入（存储不可用）'"));

  // An edit bumps the state synchronously, before the 250ms debounce save.
  const edit: string = methodBody(page, 'private onComposerChange(value: string): void {');
  assert.ok(edit.includes('this.draftSaveState = markDraftSaveEdited(this.draftSaveState);'));
  assert.ok(edit.includes("this.draftSavedPayload = '';"));
  assert.ok(edit.indexOf('this.draftSaveState = markDraftSaveEdited') > edit.indexOf('this.composerDraft = value;'));
  assert.ok(edit.includes('this.schedulePersistedDrafts();'));
  assert.ok(!edit.includes('draftSaveNote'));

  // Changing the visible session must not reset the page-level save revision.
  const open: string = methodBody(page, 'private openHistory(item: SessionSummary): void {');
  assert.ok(!open.includes('draftSaveState'));
  assert.ok(!open.includes('draftSavedPayload'));
});

test('P2-04 draft-save wiring: saved claim is coverage-checked for the visible draft (oversized/blank overrides)', () => {
  const page: string = read(PAGE);
  const footer: string = methodBody(page, 'private draftFooterText(): string {');
  assert.ok(footer.includes("this.draftSaveState.enabled && this.draftSaveState.savePhase === 'saved'"));
  assert.ok(footer.includes('this.draftSaveSnapshotUnsavedReason('));
  assert.ok(footer.includes('composerDraftSaveFooterText(this.draftSaveState, this.composerDraft.length, unsavedReason)'));

  const coverage: string = methodBody(page,
    'private draftSaveSnapshotUnsavedReason(serialized: string, sessionId: string, text: string): string {');
  assert.ok(coverage.includes('composerJournalDraftFor(this.composerDrafts, sessionId)'));
  assert.ok(coverage.includes('composerJournalPayloadContainsDraft(serialized, sessionId, text, current.version)'));
  assert.ok(coverage.includes("'超过本机保存上限'"));
  assert.ok(coverage.includes("'空白草稿不写入本机'"));
  assert.ok(coverage.includes('composerJournalPayloadContainsDraft'));
});

test('P2-04 draft-save wiring: load result, in-memory overlay and stale-load guard are wired', () => {
  const page: string = read(PAGE);
  const load: string = methodBody(page, 'private loadPersistedComposerDrafts(): void {');
  assert.ok(load.includes('this.draftStore.loadJournalResult(this.loginTag)'));
  assert.ok(load.includes('if (!this.draftSaveState.enabled)'));
  assert.ok(load.includes('token !== this.draftLoadToken'));
  assert.equal((load.match(/token !== this\.draftLoadToken/g) || []).length, 2,
    'both load callbacks must still check the load token');
  assert.ok(load.includes('if (!result.ok)'));
  assert.ok(load.includes('markDraftLoadFailed(this.draftSaveState'));
  assert.equal((load.match(/markDraftLoadFailed\(/g) || []).length, 2,
    'both failure paths (result.ok false and promise catch) must surface a status');
  assert.ok(load.includes('this.draftSaveState = markDraftLoadSucceeded(this.draftSaveState);'));
  assert.ok(load.includes('this.composerDrafts = mergeComposerJournalDrafts('),
    'in-memory overlay must remain');
  assert.ok(load.includes('result.state.drafts, this.composerDrafts'),
    'versioned in-memory drafts must overlay loaded drafts');
  assert.ok(load.includes('this.restorePersistedSendGuards(result.state.sends);'),
    'guards must be restored before the load finishes');
  assert.ok(load.indexOf('this.restorePersistedSendGuards(result.state.sends);')
    < load.indexOf('this.draftSaveState = markDraftLoadSucceeded(this.draftSaveState);'),
  'restore guard before enabling submissions');
  assert.ok(load.includes('if (this.historyLoaded) {'), 're-read loaded history after restoring a guard');
  assert.ok(load.includes('this.schedulePersistedDrafts();'), 'merged snapshot still has to be saved');
  assert.ok(load.indexOf('this.draftSaveState = markDraftLoadSucceeded') < load.indexOf('this.schedulePersistedDrafts();'));

  const appear: string = methodBody(page, 'aboutToAppear(): void {');
  assert.ok(appear.includes('if (this.draftsSaveLocal) {'));
  assert.ok(appear.includes('this.draftSaveState = enableDraftSave(this.draftSaveState);'));
  assert.ok(appear.indexOf('enableDraftSave') < appear.indexOf('this.loadPersistedComposerDrafts();'));
});

test('P2-04 draft-save wiring: toggle/clear wait for storage confirmation and clear invalidates in-flight saves', () => {
  const page: string = read(PAGE);
  const toggle: string = methodBody(page, 'private onToggleDraftSave(isOn: boolean): void {');
  assert.ok(toggle.includes('if (isOn === this.draftSaveState.enabled)'));
  assert.ok(toggle.includes('this.draftSafetyEpoch += 1;'),
    'toggle must invalidate a marker-save send awaiting storage');
  assert.ok(toggle.includes('this.onSetDraftsSaveLocal(isOn);'));
  assert.ok(toggle.includes('this.draftSaveState = enableDraftSave(this.draftSaveState);'));
  assert.ok(toggle.includes('this.draftSaveState = disableDraftSave(this.draftSaveState);'));
  assert.ok(toggle.includes('this.clearDraftSaveTimer();'));
  assert.ok(toggle.includes('this.draftLoadToken += 1;'));
  assert.ok(toggle.includes('this.clearStoredDrafts(this.draftSaveState.revision);'));
  assert.ok(!toggle.includes('已关闭并清除'), 'must not claim cleared before storage confirms');
  assert.ok(!toggle.includes('已开启'), 'must not claim saved before a save returns true');

  const clearStore: string = methodBody(page, 'private clearStoredDrafts(revision: number): void {');
  assert.ok(clearStore.includes('this.draftStore.clearResult(this.loginTag).then((cleared: boolean)'));
  assert.ok(clearStore.includes('markDraftClearSucceeded(this.draftSaveState, revision)'));
  assert.ok(clearStore.includes('markDraftClearFailed(this.draftSaveState, revision'));
  assert.ok(clearStore.includes("'本机存储删除失败'"));
  assert.ok(clearStore.includes("'本机存储删除异常'"));
  assert.ok((clearStore.match(/if \(this\.disposed\)/g) || []).length >= 2);

  const clear: string = methodBody(page, 'private clearSavedDrafts(): void {');
  assert.ok(clear.includes('this.draftSafetyEpoch += 1;'));
  assert.ok(clear.includes('this.draftSaveState = beginDraftClear(this.draftSaveState);'));
  assert.ok(clear.includes('const revision: number = this.draftSaveState.revision;'));
  assert.ok(clear.includes('this.clearStoredDrafts(revision);'));
  assert.ok(clear.includes('this.draftLoadToken += 1;'));
  assert.ok(!clear.includes('已清除'), 'must not claim cleared before storage confirms');
  assert.ok(!clear.includes('this.draftStore.clear('), 'must use the boolean-result clear');
});

test('P2-04 draft-save wiring: store exposes result-bearing load/clear while keeping the T10 logout contract', () => {
  const store: string = read(STORE);
  assert.ok(store.includes('export interface ComposerDraftLoadResult {'));
  assert.ok(store.includes('readonly ok: boolean;'));
  assert.ok(store.includes('readonly state: ComposerJournalState;'));
  assert.ok(store.includes('readonly migratedLegacy: boolean;'));
  assert.ok(store.includes('async saveJournal(loginTag: string, state: ComposerJournalState): Promise<boolean> {'));
  assert.ok(store.includes('private async writeJournal(secretBytes: Uint8Array, aliasBytes: Uint8Array): Promise<boolean> {'));
  assert.ok(store.includes('async loadJournalResult(loginTag: string): Promise<ComposerDraftLoadResult> {'));
  assert.ok(store.includes('private async readJournal(aliasBytes: Uint8Array): Promise<ComposerDraftLoadResult | null> {'));
  assert.ok(store.includes('async clear(loginTag: string): Promise<void> {'));
  assert.ok(store.includes('await this.clearResult(loginTag);'));
  assert.ok(store.includes('async clearResult(loginTag: string): Promise<boolean> {'));
  assert.ok(store.includes('private async removeJournal(aliasBytes: Uint8Array): Promise<boolean> {'));
  assert.ok(store.includes('clearForLogout(loginTag: string): Promise<void> {'));
  assert.ok(store.includes('revokedLoginTags.add(loginTag);'));
  assert.ok(store.includes('return this.clear(loginTag);'));
  assert.ok(store.includes('forgetComposerMemory(loginTag);'));

  const loadResult: string = methodBody(store, 'async loadJournalResult(loginTag: string): Promise<ComposerDraftLoadResult> {');
  assert.ok(loadResult.includes('revokedLoginTags.has(loginTag)'));
  assert.ok(loadResult.includes('await enqueueLoginWork(loginTag'));
  assert.ok(loadResult.includes('ok: false'), 'load failures must be signalled, not reported as empty');
  const readJournal: string = methodBody(store,
    'private async readJournal(aliasBytes: Uint8Array): Promise<ComposerDraftLoadResult | null> {');
  assert.ok(readJournal.includes('parsed.ok'), 'corrupt journals must be ok:false, not empty');

  const clearResult: string = methodBody(store, 'async clearResult(loginTag: string): Promise<boolean> {');
  assert.ok(clearResult.includes('await enqueueLoginWork(loginTag'));
  assert.equal(clearResult.includes('revokedLoginTags.add'), false,
    'ordinary in-page clear must not revoke the login tag');
  assert.ok(clearResult.includes('return removed;'));

  const removeJournal: string = methodBody(store, 'private async removeJournal(aliasBytes: Uint8Array): Promise<boolean> {');
  assert.ok(removeJournal.includes('return true;'));
  assert.ok(removeJournal.includes('return false;'));

  const logoutClear: string = methodBody(store, 'clearForLogout(loginTag: string): Promise<void> {');
  assert.ok(logoutClear.indexOf('revokedLoginTags.add(loginTag)') >= 0);
  assert.ok(logoutClear.indexOf('revokedLoginTags.add(loginTag)') < logoutClear.indexOf('return this.clear(loginTag)'));
});
