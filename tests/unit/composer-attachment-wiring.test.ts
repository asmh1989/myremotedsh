import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const PAGE_RELATIVE = 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets';
const SDK_RELATIVE = 'app/entry/src/main/ets/services/NativeSessionSdk.ets';
const HTTP_RELATIVE = 'app/entry/src/main/ets/services/NativeHttp.ets';

function read(relative: string): string {
  return readFileSync(new URL(relative, ROOT), 'utf8');
}

/** Extract a method's body using balanced braces (no brace literals in these methods). */
function methodBody(source: string, signature: string): string {
  const start: number = source.indexOf(signature);
  assert.ok(start >= 0, 'missing method: ' + signature);
  const brace: number = source.indexOf('{', start);
  assert.ok(brace >= 0, 'missing body: ' + signature);
  let depth: number = 0;
  for (let i: number = brace; i < source.length; i++) {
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

test('P2-04 attachment UI: image-only tray wired above composer input with status-aware keys', () => {
  const page: string = read(PAGE_RELATIVE);
  assert.ok(page.includes("from '../core/composer/composer-attachment-ui';"));
  assert.ok(page.includes("from '../core/composer/composer-attachments';"));
  assert.ok(page.includes('@State attachmentDrafts: AttachmentDraftState = emptyAttachmentDraftState();'));
  assert.ok(page.includes('@State attachmentLimits: SessionImageLimits[] = [];'));
  assert.ok(page.includes('@State attachmentNotice: string = \'\';'));
  assert.ok(page.includes('@State attachmentPicking: boolean = false;'));
  assert.ok(page.includes('@Builder\n  ComposerAttachmentTray() {'));
  assert.ok(page.includes('this.ComposerAttachmentTray()'));
  assert.ok(page.includes("Text('仅图片；其他文件请在电脑端上传')"));
  assert.ok(page.includes("this.attachmentPicking ? '正在选择图片…' : '添加图片'"));
  assert.ok(page.includes('.id(\'composer-add-image\')'));
  assert.ok(page.includes('(draft: AttachmentDraft) => attachmentDraftRenderKey(draft)'));
  const tray: string = methodBody(page, '  ComposerAttachmentTray() {');
  assert.ok(tray.includes('attachmentDraftStatusLabel(draft)'));
  assert.ok(tray.includes('attachmentDraftSizeText(draft.bytes)'));
  assert.ok(tray.includes('if (draft.message.length > 0)'));
  assert.ok(tray.includes('attachmentDraftCanRetry(draft)'));
  assert.ok(tray.includes('this.retryAttachmentDraft(draft.id)'));
  assert.ok(tray.includes('this.removeAttachmentDraftById(draft.id)'));
  assert.ok(tray.includes('this.attachmentPicking'));
  const composerBar: string = page.slice(page.indexOf('  ComposerBar() {'));
  assert.ok(composerBar.indexOf('ComposerAttachmentTray()') < composerBar.indexOf('TextArea({ text: this.composerDraft'));
});

test('P2-04 attachment UI: limits reuse session/projections and unknown limits refuse selection/sending', () => {
  const page: string = read(PAGE_RELATIVE);
  const model: string = methodBody(page, 'private refreshModelSelection(sessionId: string): void {');
  const preset: string = methodBody(page, 'private refreshPresetState(sessionId: string): void {');
  for (const body of [model, preset]) {
    assert.ok(body.includes('parseImageLimitsProjection(outcome.value)'));
    assert.ok(body.includes('imageLimitsReadApplied('));
    assert.ok(body.includes('imageLimitsReadFailed('));
  }
  const open: string = methodBody(page, 'private openHistory(item: SessionSummary): void {');
  assert.ok(open.includes('imageLimitsReadStarted(this.attachmentLimits, item.sessionId)'));
  assert.ok(!open.includes('attachmentDrafts ='), 'opening a session must not clear other sessions\' drafts');
  const back: string = methodBody(page, 'private backToList(): void {');
  assert.ok(!back.includes('attachmentDrafts ='), 'leaving a session keeps per-session drafts');
  assert.ok(!page.includes('HOST_DEFAULT_IMAGE_LIMITS'), 'validation must never fall back to Host defaults');

  const pick: string = methodBody(page, 'private pickImages(): void {');
  assert.ok(pick.includes('attachmentAddBlockReason(entry, drafts)'));
  assert.ok(pick.indexOf('return;') < pick.indexOf('picker.select(options)'),
    'unknown limits must return before the picker is opened');
  assert.ok(pick.includes('photoAccessHelper.PhotoViewPicker'));
  assert.ok(pick.includes('photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE'));
  const canSend: string = methodBody(page, 'private canSendComposer(): boolean {');
  assert.ok(canSend.includes('this.attachmentBlockText().length > 0'));
  assert.ok(canSend.includes('return canSendForSession(this.composerPendingForCurrent(), this.composerDraft);'));
  const block: string = methodBody(page, 'private attachmentBlockText(): string {');
  assert.ok(block.includes('attachmentSendBlockReason(entry, drafts)'));
  assert.ok(block.includes('validateImageBatch(entry.limits, candidates)'));
  assert.ok(block.includes('entry.phase !== \'ready\' || entry.limits === null'));
  const retryLimits: string = methodBody(page, 'private refreshAttachmentLimits(sessionId: string): void {');
  assert.ok(retryLimits.includes('token !== this.attachmentLimitToken'));
  assert.ok(retryLimits.includes('sessionId'));
});

test('P2-04 attachment UI: send uses receipt content + text builder and settles each outcome once', () => {
  const page: string = read(PAGE_RELATIVE);
  const send: string = methodBody(page, 'private sendComposer(): void {');
  assert.ok(send.includes('attachmentDraftsForSession(this.attachmentDrafts, sessionId)'));
  assert.ok(send.includes('attachmentReadyIds(visibleDrafts)'));
  assert.ok(send.includes('buildReceiptContentParts(this.attachmentDrafts, sessionId, readyIds)'));
  assert.ok(send.includes('buildPromptContentParts(uiText, receiptParts)'));
  assert.ok(send.includes('isPromptContentSubmittable(content)'));
  assert.ok(send.includes('buildPromptArgsWithContent(requestId, sessionId, content)'));
  assert.ok(!send.includes('buildPromptArgs(requestId'));
  assert.ok(send.includes('beginSendingDrafts(this.attachmentDrafts, sessionId, attachmentIds)'));
  assert.ok(send.includes('this.rememberAttachmentAttempt(sessionId, requestId, attachmentIds)'));
  assert.ok(send.includes('const text: string = uiText.trim().length === 0 && attachmentIds.length > 0'));
  assert.ok(send.includes('? ATTACHMENT_ONLY_SENT_TEXT : uiText;'));
  assert.ok(send.includes('settleDraftsAccepted(this.attachmentDrafts, attachmentIds)'));
  assert.ok(send.includes('settleDraftsRejected('));
  assert.ok(send.includes('settleDraftsUncertain('));
  assert.ok(send.includes('getSessionDraft(this.composerDrafts, sessionId) === uiText'));
  assert.ok(send.includes('this.composerDraft === uiText'));
  assert.ok(send.includes('describeAttachmentRpcFailure('));
  assert.ok(send.includes('attachmentInvalidReasonFromDetails(outcome.businessError.details)'));
  assert.equal((send.match(/sdk\.call\('session\/prompt'/g) || []).length, 1, 'exactly one prompt POST per attempt');
  assert.ok(!send.includes('setTimeout'), 'no automatic attachment resend timer');
  assert.ok(!send.includes('historySessionId !== sessionId'), 'late receipts still settle their origin session');

  const catchPart: string = send.slice(send.lastIndexOf('}).catch(() => {'));
  assert.ok(catchPart.includes("'uncertain', errorText"));
  assert.ok(catchPart.includes('settleDraftsUncertain('));

  const reconcile: string = methodBody(page, 'private refreshComposerAfterRecords(): void {');
  assert.ok(reconcile.includes('const attemptIds: string[] = this.takeAttachmentAttempt(sessionId, entry.requestId);'));
  assert.ok(reconcile.includes('settleDraftsAccepted(this.attachmentDrafts, attemptIds)'));
  const attemptStore: string = methodBody(page, 'private takeAttachmentAttempt(sessionId: string, requestId: string): string[] {');
  assert.ok(attemptStore.includes('attempt.sessionId === sessionId && attempt.requestId === requestId'));
});

test('P2-04 attachment UI: raw binary upload path, content type, cancel token and per-draft guards', () => {
  const page: string = read(PAGE_RELATIVE);
  const sdk: string = read(SDK_RELATIVE);
  const http: string = read(HTTP_RELATIVE);

  const uploadCall: string = methodBody(sdk, '  async uploadImageBinary(');
  assert.ok(uploadCall.includes('buildBinaryUploadPath({'));
  assert.ok(uploadCall.includes('sessionId: sessionId, name: name, mediaType: mediaType'));
  assert.ok(uploadCall.includes('credential.cookie.pair'));
  assert.ok(uploadCall.includes('NativeHttp.postBinaryUpload('));
  assert.ok(uploadCall.includes('bytes.buffer as ArrayBuffer'));
  assert.ok(uploadCall.includes('NATIVE_UPLOAD_TIMEOUT_MS'));
  assert.ok(uploadCall.includes('cancelToken'));
  assert.ok(!uploadCall.includes('hilog.'), 'upload SDK must not log path/name/bytes/cookie');

  assert.ok(http.includes('application/octet-stream'));
  const postBinary: string = methodBody(http, '  static async postBinaryUpload(');
  assert.ok(postBinary.includes("'same-origin', bytes, 'application/octet-stream', cancelToken"));
  const send: string = methodBody(http, '  private static async send(');
  assert.ok(send.includes('cancelToken.onCancel(cancelListener)'));
  assert.ok(send.includes('request.destroy()'));
  assert.ok(send.includes('binaryBody !== null ? binaryBody'));
  assert.ok(send.includes("headers['Content-Type'] = contentType"));
  assert.ok(send.includes("binaryBody !== null) ? 'application/json' : 'text/html'"));
  const transportLog: string = send.slice(send.indexOf('hilog.warn('), send.indexOf('return {', send.indexOf('hilog.warn(')));
  assert.ok(transportLog.includes('kind') && transportLog.includes('code'));
  assert.ok(!transportLog.includes('origin') && !transportLog.includes('body') && !transportLog.includes('cookie'));
  assert.ok(send.includes('cancelled ? \'request cancelled\''));

  const pick: string = methodBody(page, 'private pickImages(): void {');
  assert.ok(pick.includes('token !== this.attachmentPickToken'));
  assert.ok(pick.includes('this.historySessionId !== sessionId'));
  const accept: string = methodBody(page, 'private async acceptPickedImageUris(sessionId: string, token: number, uris: string[]): Promise<void> {');
  assert.ok(accept.includes('token !== this.attachmentPickToken'));
  assert.ok(accept.includes("fileIo.openSync(uri, fileIo.OpenMode.READ_ONLY)"));
  assert.ok(accept.includes('fileIo.readSync(file.fd, chunk)'));
  assert.ok(accept.includes('fileIo.closeSync(file)'));
  assert.ok(accept.includes('sniffImageMediaType(bytes)'));
  assert.ok(accept.includes('validateImageBatch('));
  assert.ok(accept.includes('addUploadingDraft(this.attachmentDrafts'));
  assert.ok(accept.includes('attachmentNameFromUri(uri, \'图片\')'));
  assert.ok(accept.includes('attachmentDisplayName(leafName)'));
  assert.ok(!accept.includes('hilog.'), 'picker/file reading must not log URIs/names/bytes');

  const uploadStart: string = methodBody(page, 'private startImageUpload(');
  assert.ok(uploadStart.includes('this.disposed || !handle.active'));
  assert.ok(uploadStart.includes('this.removeAttachmentUploadHandle(handle)'));
  assert.ok(uploadStart.includes('markDraftUploadReady(this.attachmentDrafts, draftId'));
  assert.ok(uploadStart.includes('markDraftUploadFailed('));
  assert.ok(uploadStart.includes('parseBinaryUploadResponse('));
  assert.ok(uploadStart.includes("'image'"));
  assert.ok(!uploadStart.includes('hilog.'), 'upload result handling must not log the raw body/name');
  assert.equal((page.match(/sdk\.uploadImageBinary\(/g) || []).length, 1, 'one raw upload call site');
});

test('P2-04 attachment UI: explicit retry, removal cancel, logout/dispose cleanup', () => {
  const page: string = read(PAGE_RELATIVE);
  const retry: string = methodBody(page, 'private retryAttachmentDraft(draftId: string): void {');
  assert.ok(retry.includes('resetUploadFailedDraft(this.attachmentDrafts, draftId)'));
  assert.ok(retry.includes('resetRejectedDrafts(this.attachmentDrafts, [draftId])'));
  assert.ok(retry.includes('this.startImageUpload(draftId, draft.sessionId, source, draft.mediaType, draft.name)'));
  assert.ok(retry.includes('uncertain is intentionally not retryable'));
  assert.ok(retry.includes('attachmentSourceBytes(draftId)'));
  assert.ok(!retry.includes('markDraftUploadReady'));
  const remove: string = methodBody(page, 'private removeAttachmentDraftById(draftId: string): void {');
  assert.ok(remove.includes('this.deactivateAttachmentUpload(draftId)'));
  assert.ok(remove.includes('this.removeAttachmentSource(draftId)'));
  assert.ok(remove.includes('removeAttachmentDraft(this.attachmentDrafts, draftId)'));
  assert.ok(remove.includes('draft.sessionId !== this.historySessionId'));
  const deactivate: string = methodBody(page, 'private deactivateAttachmentUpload(draftId: string): void {');
  assert.ok(deactivate.includes('handle.active = false'));
  assert.ok(deactivate.includes('handle.token.cancel()'));
  const cancelAll: string = methodBody(page, 'private cancelAllAttachmentUploads(): void {');
  assert.ok(cancelAll.includes('handle.token.cancel()'));

  const disappear: string = methodBody(page, 'aboutToDisappear(): void {');
  assert.ok(disappear.includes('this.cancelAllAttachmentUploads()'));
  assert.ok(disappear.includes('this.attachmentPickToken += 1'));
  assert.ok(disappear.includes('this.attachmentDrafts = emptyAttachmentDraftState()'));
  assert.ok(disappear.includes('this.attachmentLimits = []'));
  const auth: string = methodBody(page, 'private handleAuthOutcome(outcome: RpcCallOutcome): void {');
  assert.ok(auth.includes('this.cancelAllAttachmentUploads()'));
  assert.ok(auth.includes('this.attachmentPickToken += 1'));
});
