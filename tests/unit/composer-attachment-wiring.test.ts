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
  assert.ok(page.includes("Text('普通文件请用“添加文件”；图片遵守 Host 限额')"));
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
  const dispatch: string = methodBody(page, 'private dispatchComposerPrompt(');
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
  assert.ok(dispatch.includes('settleDraftsAccepted(this.attachmentDrafts, attachmentIds)'));
  assert.ok(dispatch.includes('settleDraftsRejected('));
  assert.ok(dispatch.includes('settleDraftsUncertain('));
  assert.ok(dispatch.includes('clearComposerJournalDraftIfVersion('));
  assert.ok(!send.includes('getSessionDraft(this.composerDrafts, sessionId) === uiText'));
  assert.ok(dispatch.includes('describeAttachmentRpcFailure('));
  assert.ok(dispatch.includes('attachmentInvalidReasonFromDetails(outcome.businessError.details)'));
  assert.equal((dispatch.match(/sdk\.call\('session\/prompt'/g) || []).length, 1, 'exactly one prompt POST per attempt');
  assert.ok(!send.includes('setTimeout'), 'no automatic attachment resend timer');
  assert.ok(!dispatch.includes('setTimeout'), 'no automatic attachment resend timer');
  assert.ok(!dispatch.includes('historySessionId !== sessionId'), 'late receipts still settle their origin session');

  const catchPart: string = dispatch.slice(dispatch.lastIndexOf('}).catch(() => {'));
  assert.ok(catchPart.includes("'uncertain', errorText"));
  assert.ok(catchPart.includes('settleDraftsUncertain('));

  const reconcile: string = methodBody(page, 'private refreshComposerAfterRecords(): void {');
  assert.ok(reconcile.includes('const attemptIds: string[] = this.takeAttachmentAttempt(sessionId, entry.requestId);'));
  assert.ok(reconcile.includes('settleDraftsAccepted(this.attachmentDrafts, attemptIds)'));
  assert.ok(reconcile.includes('currentDraft.version === entry.draftVersion'));
  const clearAt: number = reconcile.indexOf('if (draftStillMatches) {');
  const failedNoteAt: number = reconcile.indexOf("if (phaseBefore === 'failed' || phaseBefore === 'uncertain' || phaseBefore === 'unconfirmed') {");
  assert.ok(clearAt >= 0 && failedNoteAt > clearAt,
    'rpcId reconciliation must clear a matching draft before the phase-specific note');
  const clearBlock: string = reconcile.slice(clearAt, failedNoteAt);
  assert.ok(clearBlock.includes('this.composerDraft = \'\''));
  assert.ok(clearBlock.includes('clearComposerJournalDraftIfVersion('));
  assert.ok(reconcile.includes('if (reconciledAny) {'));
  assert.ok(reconcile.includes('this.flushPersistedDrafts();'));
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
  assert.ok(!uploadStart.includes('点“重试”重新上传'),
    'image upload-failed copy must match the 重新上传 button');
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
  assert.ok(remove.includes('attachmentUploadRemoveNotice(draft)'));
  assert.ok(remove.includes('this.attachmentNotice = attachmentUploadRemoveNotice(draft)'));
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
  assert.ok(auth.includes('this.attachmentDrafts = markAllUploadingDraftsFailed('));
  assert.ok(auth.includes("'auth-cancelled'"));
  assert.ok(auth.indexOf('markAllUploadingDraftsFailed(') > auth.indexOf('this.cancelAllAttachmentUploads()'),
    'cancel the transport handles before putting every uploading draft into its retryable failed state');
  assert.ok(auth.includes('this.attachmentPickToken += 1'));
});

test('P2-04 file attachment UI: DocumentViewPicker + verbatim raw upload, manual retry, no auto resend', () => {
  const page: string = read(PAGE_RELATIVE);
  const sdk: string = read(SDK_RELATIVE);

  assert.ok(page.includes("import { fileIo, picker } from '@kit.CoreFileKit';"));
  assert.ok(page.includes('@State attachmentFilePicking: boolean = false;'));
  assert.ok(page.includes("Text(this.attachmentFilePicking ? '正在选择文件…' : '添加文件')"));
  assert.ok(page.includes(".id('composer-add-file')"));
  const tray: string = methodBody(page, '  ComposerAttachmentTray() {');
  assert.ok(tray.includes('this.attachmentFilePicking'));
  assert.ok(tray.includes('this.pickFiles();'));
  assert.ok(tray.includes('attachmentDraftKindLabel(draft)'));
  // Existing image button/text/id/limits stay exactly as before.
  assert.ok(tray.includes("Text(this.attachmentPicking ? '正在选择图片…' : '添加图片')"));
  assert.ok(tray.includes(".id('composer-add-image')"));
  assert.ok(page.includes("Text('普通文件请用“添加文件”；图片遵守 Host 限额')"));

  const pick: string = methodBody(page, 'private pickFiles(): void {');
  assert.ok(pick.includes('picker.DocumentViewPicker'));
  assert.ok(pick.includes('picker.DocumentSelectOptions'));
  assert.ok(pick.includes('pickerInstance.select(options)'));
  assert.ok(pick.includes('token !== this.attachmentPickToken'));
  assert.ok(pick.includes('this.historySessionId !== sessionId'));
  assert.ok(pick.includes('uris.length === 0'));
  assert.ok(!pick.includes('addUploadingDraft'), 'picker cancellation creates no draft');
  assert.ok(!pick.includes('startFileUpload'), 'nothing uploads until the result is accepted');
  assert.ok(!pick.includes('hilog.'));
  assert.ok(!pick.includes('mediaType'), 'file picker never opens the image path');

  const acceptFile: string = methodBody(page,
    'private async acceptPickedFileUris(sessionId: string, token: number, uris: string[]): Promise<void> {');
  assert.ok(acceptFile.includes('token !== this.attachmentPickToken'));
  assert.ok(acceptFile.includes('fileIo.openSync(uri, fileIo.OpenMode.READ_ONLY)'));
  assert.ok(!acceptFile.includes('readSync'), 'ordinary files must not use blocking readSync');
  assert.ok(acceptFile.includes('await fileIo.read(file.fd, chunk, { length: want })'),
    'ordinary files use the Promise fileIo.read');
  assert.ok(!acceptFile.includes('offset: total'),
    'ReadOptions.offset is relative to the advancing filePointer; chunks must continue sequentially');
  assert.ok(acceptFile.includes('const chunk: ArrayBuffer = new ArrayBuffer(LOCAL_FILE_READ_CHUNK_BYTES)'),
    'one fixed-size small chunk buffer is reused for every read');
  assert.ok(!acceptFile.includes('new ArrayBuffer(size - total)'),
    'never allocate a remaining-size chunk per read');
  assert.ok(acceptFile.includes('fileIo.closeSync(file)'));
  assert.ok(acceptFile.includes('validateFileCandidate(size)'));
  assert.ok(acceptFile.includes('localFileAddBlockReason(this.attachmentDrafts, size)'));
  const statAt: number = acceptFile.indexOf('fileIo.statSync(file.fd)');
  const validateAt: number = acceptFile.indexOf('validateFileCandidate(size)');
  const budgetAt: number = acceptFile.indexOf('localFileAddBlockReason(this.attachmentDrafts, size)');
  const allocationAt: number = acceptFile.indexOf('new ArrayBuffer(size)');
  assert.ok(statAt >= 0 && validateAt > statAt && budgetAt > validateAt && allocationAt > budgetAt,
    'stat -> local validation -> local memory budget -> ONE stat.size allocation');
  assert.ok(acceptFile.indexOf('addUploadingDraft(this.attachmentDrafts') > allocationAt);
  assert.equal((acceptFile.match(/new ArrayBuffer\(/g) || []).length, 2,
    'only the single stat.size target buffer and one fixed small chunk buffer are allocated');
  const awaitAt: number = acceptFile.indexOf('await fileIo.read(');
  assert.ok(awaitAt >= 0);
  const copyAt: number = acceptFile.indexOf('target.set(', awaitAt);
  assert.ok(copyAt > awaitAt);
  const afterAwait: string = acceptFile.slice(awaitAt, copyAt);
  assert.ok(afterAwait.includes('this.disposed'));
  assert.ok(afterAwait.includes('token !== this.attachmentPickToken'));
  assert.ok(afterAwait.includes('this.historySessionId !== sessionId'));
  assert.ok(afterAwait.includes("this.screen !== 'history'"));
  assert.ok(afterAwait.includes('return;'),
    'a stale pick returns before copying/writing state after the awaited read');
  assert.ok(acceptFile.includes('size === 0'), 'zero-byte files are handled explicitly');
  assert.ok(acceptFile.includes('got <= 0'));
  assert.ok(acceptFile.includes('total !== size'));
  assert.ok(acceptFile.includes("this.historySessionId === sessionId && this.screen === 'history'"),
    'the finally resets picking/notice only for the still-current pick');
  assert.ok(acceptFile.includes("attachmentNameFromUri(uri, '文件')"));
  assert.ok(acceptFile.includes('attachmentDisplayName(leafName)'));
  assert.ok(acceptFile.includes('addUploadingDraft(this.attachmentDrafts'));
  assert.ok(acceptFile.includes("kind: 'file'"));
  assert.ok(acceptFile.includes("mediaType: ''"));
  assert.ok(acceptFile.includes('this.attachmentSources.push({ draftId: draftId, bytes: bytes })'));
  assert.ok(acceptFile.includes('this.startFileUpload(draftId, sessionId, bytes, safeName)'));
  assert.ok(!acceptFile.includes('sniffImageMediaType'));
  assert.ok(!acceptFile.includes('validateImageBatch'));
  assert.ok(!acceptFile.includes('validateImageCandidate'));
  assert.ok(!acceptFile.includes('hilog.'));
  assert.ok(page.includes('LOCAL_FILE_READ_CHUNK_BYTES'));
  assert.ok(page.includes('localFileAddBlockReason,'));

  const uploadFileStart: string = methodBody(page, 'private startFileUpload(');
  assert.ok(uploadFileStart.includes('this.disposed || !handle.active'));
  assert.ok(uploadFileStart.includes('sdk.uploadFileBinary(sessionId, name, bytes, token)'));
  assert.ok(uploadFileStart.includes('parseBinaryUploadResponse('));
  assert.ok(uploadFileStart.includes("result.status, result.body, 'file'"));
  assert.ok(uploadFileStart.includes('const uploaded = outcome.file;'));
  assert.ok(uploadFileStart.includes('this.attachmentDrafts = markDraftUploadReady(this.attachmentDrafts, draftId, {'));
  assert.ok(uploadFileStart.includes('receiptId: uploaded.receiptId'));
  assert.ok(uploadFileStart.includes('storedBytes: uploaded.file.bytes'));
  assert.ok(uploadFileStart.includes('name: uploaded.file.name'));
  assert.ok(uploadFileStart.includes('markDraftUploadFailed('));
  assert.ok(uploadFileStart.includes('this.removeAttachmentSource(draftId)'));
  assert.ok(uploadFileStart.includes('this.removeAttachmentUploadHandle(handle)'));
  assert.ok(!uploadFileStart.includes('setTimeout'), 'file uploads never auto-retry');
  assert.ok(!uploadFileStart.includes('点“重试”重新上传'),
    'file upload-failed copy must match the 重新上传 button');
  assert.ok(!uploadFileStart.includes('hilog.'));
  assert.equal((page.match(/sdk\.uploadFileBinary\(/g) || []).length, 1, 'one raw file upload call site');
  assert.equal((page.match(/sdk\.uploadImageBinary\(/g) || []).length, 1, 'image flow call site is unchanged');

  const retry: string = methodBody(page, 'private retryAttachmentDraft(draftId: string): void {');
  assert.ok(retry.includes('resetUploadFailedDraft(this.attachmentDrafts, draftId)'));
  assert.ok(retry.includes('attachmentSourceBytes(draftId)'));
  assert.ok(retry.includes("if (draft.kind === 'file')"));
  assert.ok(retry.includes('this.startFileUpload(draftId, draft.sessionId, source, draft.name)'));
  assert.ok(retry.includes('this.startImageUpload(draftId, draft.sessionId, source, draft.mediaType, draft.name)'));
  assert.ok(!retry.includes('markDraftUploadReady'));
  assert.ok(!retry.includes('setTimeout'), 'retry is user-initiated only');

  const block: string = methodBody(page, 'private attachmentBlockText(): string {');
  assert.ok(block.includes("attachmentDraftsOfKind(drafts, 'image')"));
  assert.ok(block.includes("if (imageDrafts.length === 0)"));
  assert.ok(!block.includes('for (let index: number = 0; index < drafts.length; index++)'),
    'image byte validation must exclude file drafts');
  const candidates: string = methodBody(page, 'private attachmentCandidatesWith(');
  assert.ok(candidates.includes("drafts[index].kind === 'image'"));
  const acceptImage: string = methodBody(page,
    'private async acceptPickedImageUris(sessionId: string, token: number, uris: string[]): Promise<void> {');
  assert.ok(acceptImage.includes('validateImageBatch('));
  assert.ok(acceptImage.includes('this.attachmentCandidatesWith(this.visibleAttachmentDrafts()'));

  const uploadFile: string = methodBody(sdk, '  async uploadFileBinary(');
  assert.ok(uploadFile.includes('buildBinaryUploadPath({'));
  assert.ok(uploadFile.includes('sessionId: sessionId, name: name,'));
  assert.ok(!uploadFile.includes('mediaType'), 'ordinary file raw route omits mediaType');
  assert.ok(uploadFile.includes('credential.cookie.pair'));
  assert.ok(uploadFile.includes('NativeHttp.postBinaryUpload('));
  assert.ok(uploadFile.includes('bytes.buffer as ArrayBuffer'));
  assert.ok(uploadFile.includes('fileUploadTimeoutMs(bytes.byteLength)'));
  assert.ok(!uploadFile.includes('NATIVE_UPLOAD_TIMEOUT_MS'),
    'file upload does not reuse the fixed 60 s image timeout');
  assert.ok(uploadFile.includes('cancelToken'));
  assert.ok(!uploadFile.includes('hilog.'));
  assert.ok(!uploadFile.includes('setTimeout'), 'no automatic file upload retry');

  const uploadImage: string = methodBody(sdk, '  async uploadImageBinary(');
  assert.ok(uploadImage.includes('mediaType: mediaType'));
  assert.ok(uploadImage.includes("'image'") || uploadImage.includes('图片'));
  assert.ok(uploadImage.includes('NATIVE_UPLOAD_TIMEOUT_MS'),
    'the image upload timeout/behavior stays unchanged');
  assert.ok(!uploadImage.includes('fileUploadTimeoutMs'));

  const fileLimits: string = methodBody(page, 'private attachmentFileLimitsText(): string {');
  assert.ok(fileLimits.includes('不是 Host 准入限制'));
  assert.ok(fileLimits.includes('LOCAL_FILE_MAX_BYTES'));
  assert.ok(fileLimits.includes('LOCAL_FILE_TOTAL_MAX_BYTES'));
  assert.ok(fileLimits.includes('LOCAL_FILE_MAX_DRAFTS'));
  assert.ok(page.includes(".id('composer-attachment-file-limits')"));
  assert.ok(page.includes('this.attachmentFileLimitsText()'));
  const limitsText: string = methodBody(page, 'private attachmentLimitsText(): string {');
  assert.ok(limitsText.includes('Host 图片限额'), 'image Host limits copy is unchanged');

  const disappear: string = methodBody(page, 'aboutToDisappear(): void {');
  assert.ok(disappear.includes('this.attachmentFilePicking = false'));
  const auth: string = methodBody(page, 'private handleAuthOutcome(outcome: RpcCallOutcome): void {');
  assert.ok(auth.includes('this.attachmentFilePicking = false'));
});
