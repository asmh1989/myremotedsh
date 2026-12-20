import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ATTACHMENT_ONLY_SENT_TEXT,
  IMAGE_LIMITS_UNKNOWN_NOTE,
  LOCAL_FILE_MAX_BYTES,
  LOCAL_FILE_MAX_DRAFTS,
  LOCAL_FILE_READ_CHUNK_BYTES,
  LOCAL_FILE_TOTAL_MAX_BYTES,
  attachmentAddBlockReason,
  attachmentDraftCanRetry,
  attachmentDraftKindLabel,
  attachmentDraftRenderKey,
  attachmentDraftSizeText,
  attachmentDraftStatusLabel,
  attachmentDraftsForSession,
  attachmentDraftsOfKind,
  attachmentReadyIds,
  attachmentSendBlockReason,
  attachmentUploadRemoveNotice,
  composerDraftMatchesReconciledSend,
  emptySessionImageLimits,
  imageLimitsEntryFor,
  imageLimitsReadApplied,
  imageLimitsReadFailed,
  imageLimitsReadStarted,
  localFileAddBlockReason,
  localFileDraftUsage,
} from '../../app/entry/src/main/ets/core/composer/composer-attachment-ui.ts';
import type { SessionImageLimits } from '../../app/entry/src/main/ets/core/composer/composer-attachment-ui.ts';
import {
  addUploadingDraft,
  beginSendingDrafts,
  buildPromptContentParts,
  buildReceiptContentParts,
  emptyAttachmentDraftState,
  markDraftUploadFailed,
  markDraftUploadReady,
  parseImageLimitsProjection,
  settleDraftsRejected,
  settleDraftsUncertain,
} from '../../app/entry/src/main/ets/core/composer/composer-attachments.ts';
import type {
  AttachmentDraft,
  AttachmentDraftState,
  ImageLimitsView,
} from '../../app/entry/src/main/ets/core/composer/composer-attachments.ts';
import {
  beginSend,
  canSendForSession,
  composerStateFor,
  emptyComposerPendingMap,
  markDraftEdited,
  markSendOutcome,
  reconcileSentRpcId,
} from '../../app/entry/src/main/ets/core/composer/composer-pending.ts';

const LIMITS: ImageLimitsView = {
  maxImageBytes: 50 * 1024 * 1024,
  maxImagesPerMessage: 2,
  maxMessageImageBytes: 60 * 1024 * 1024,
  maxImagePixels: 64000000,
  maxImageDimension: 65535,
  mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
};

function readyEntry(sessionId: string = 'session-a'): SessionImageLimits {
  return { sessionId, phase: 'ready', limits: LIMITS, note: '' };
}

function unknownEntry(sessionId: string = 'session-a'): SessionImageLimits {
  return { sessionId, phase: 'unknown', limits: null, note: '' };
}

function readyDraft(id: string, sessionId: string = 'session-a', bytes: number = 12): AttachmentDraft {
  let state: AttachmentDraftState = addUploadingDraft(emptyAttachmentDraftState(), {
    id, sessionId, kind: 'image', name: id + '.png', mediaType: 'image/png', bytes,
  });
  state = markDraftUploadReady(state, id, { receiptId: 'receipt-' + id, storedBytes: bytes });
  const draft = state.drafts[0];
  assert.equal(draft.status, 'ready');
  return draft;
}

function readyFileDraft(id: string, sessionId: string = 'session-a', bytes: number = 12): AttachmentDraft {
  let state: AttachmentDraftState = addUploadingDraft(emptyAttachmentDraftState(), {
    id, sessionId, kind: 'file', name: id + '.txt', mediaType: '', bytes,
  });
  state = markDraftUploadReady(state, id, { receiptId: 'receipt-' + id, storedBytes: bytes });
  const draft = state.drafts[0];
  assert.equal(draft.status, 'ready');
  assert.equal(draft.kind, 'file');
  assert.equal(draft.mediaType, '');
  return draft;
}

test('imageLimits cache is per-session and never substitutes Host defaults', () => {
  let entries: SessionImageLimits[] = [];
  entries = imageLimitsReadStarted(entries, 'session-a');
  assert.equal(imageLimitsEntryFor(entries, 'session-a').phase, 'loading');
  assert.equal(imageLimitsEntryFor(entries, 'session-a').limits, null);
  assert.equal(imageLimitsEntryFor(entries, 'session-b').phase, 'unknown');

  entries = imageLimitsReadApplied(entries, 'session-a', LIMITS);
  assert.equal(imageLimitsEntryFor(entries, 'session-a').phase, 'ready');
  assert.equal(imageLimitsEntryFor(entries, 'session-a').limits?.maxImagesPerMessage, 2);
  // Session B did not inherit A's limits.
  assert.equal(imageLimitsEntryFor(entries, 'session-b').limits, null);
  assert.equal(attachmentAddBlockReason(imageLimitsEntryFor(entries, 'session-b'), []), IMAGE_LIMITS_UNKNOWN_NOTE);
  assert.ok(attachmentSendBlockReason(imageLimitsEntryFor(entries, 'session-b'), [readyDraft('d1')]).length > 0);

  // A refresh keeps the same session's last Host-read limits.
  entries = imageLimitsReadStarted(entries, 'session-a');
  assert.equal(imageLimitsEntryFor(entries, 'session-a').phase, 'ready');
  entries = imageLimitsReadFailed(entries, 'session-a');
  assert.equal(imageLimitsEntryFor(entries, 'session-a').phase, 'ready');
  assert.equal(imageLimitsEntryFor(entries, 'session-a').limits?.maxImagesPerMessage, 2);

  // A session with no prior limits stays unusable after a failed read.
  entries = imageLimitsReadFailed(entries, 'session-b');
  assert.equal(imageLimitsEntryFor(entries, 'session-b').phase, 'failed');
  assert.equal(imageLimitsEntryFor(entries, 'session-b').limits, null);

  // A projection that declares no imageLimits explicitly refuses selection.
  entries = imageLimitsReadApplied(entries, 'session-c', null);
  assert.equal(imageLimitsEntryFor(entries, 'session-c').phase, 'unavailable');
  assert.ok(imageLimitsReadApplied(entries, 'session-c', parseImageLimitsProjection({ values: {} })).length > 0);
  assert.equal(emptySessionImageLimits().limits, null);
});

test('draft tray helpers filter by session and keys include mutable fields', () => {
  let state: AttachmentDraftState = addUploadingDraft(emptyAttachmentDraftState(), {
    id: 'a1', sessionId: 'session-a', kind: 'image', name: 'a1.png', mediaType: 'image/png', bytes: 20,
  });
  state = addUploadingDraft(state, {
    id: 'b1', sessionId: 'session-b', kind: 'image', name: 'b1.png', mediaType: 'image/png', bytes: 30,
  });
  assert.deepEqual(attachmentDraftsForSession(state, 'session-a').map(d => d.id), ['a1']);
  assert.deepEqual(attachmentDraftsForSession(state, 'session-b').map(d => d.id), ['b1']);
  assert.deepEqual(attachmentDraftsForSession(state, 'session-c'), []);

  const uploading = state.drafts[0];
  const keyUploading: string = attachmentDraftRenderKey(uploading);
  const failedState: AttachmentDraftState = markDraftUploadFailed(state, 'a1', 'upload', '网络失败');
  const failed: AttachmentDraft = failedState.drafts[0];
  assert.notEqual(attachmentDraftRenderKey(failed), keyUploading);
  assert.ok(attachmentDraftRenderKey(failed).includes('upload-failed'));
  assert.ok(attachmentDraftRenderKey(failed).includes('网络失败'));
  assert.equal(attachmentDraftStatusLabel(uploading), '上传中…');
  assert.equal(attachmentDraftStatusLabel(failed), '上传失败');
  assert.equal(attachmentDraftCanRetry(failed), true);
  assert.equal(attachmentDraftCanRetry(uploading), false);
  assert.equal(attachmentDraftStatusLabel(readyDraft('a2')), '已就绪');
  assert.equal(attachmentDraftSizeText(0), '0 B');
  assert.equal(attachmentDraftSizeText(1024), '1.0 KB');
  assert.equal(attachmentDraftSizeText(2 * 1024 * 1024), '2.0 MB');
});

test('picker is refused while limits are unknown; max count is enforced from Host limits', () => {
  assert.ok(attachmentAddBlockReason(unknownEntry(), []).length > 0);
  assert.equal(attachmentAddBlockReason(readyEntry(), []), '');
  assert.equal(attachmentAddBlockReason(readyEntry(), [readyDraft('d1'), readyDraft('d2')]).length > 0, true);
  assert.equal(attachmentAddBlockReason(readyEntry(), [readyDraft('d1')]), '');
});

test('ready attachments with no text are submittable; blocked states never are', () => {
  // An empty text draft normally cannot send through the pending guard.
  const emptyPending = emptyComposerPendingMap();
  assert.equal(canSendForSession(composerStateFor(emptyPending, 'session-a'), ''), false);
  assert.equal(canSendForSession(composerStateFor(emptyPending, 'session-a'), ATTACHMENT_ONLY_SENT_TEXT), true);
  assert.ok(ATTACHMENT_ONLY_SENT_TEXT.trim().length > 0);

  const readyIds: string[] | null = attachmentReadyIds([readyDraft('d1'), readyDraft('d2')]);
  assert.deepEqual(readyIds, ['d1', 'd2']);
  // Build the real attachment-only content through the public helpers.
  let state: AttachmentDraftState = addUploadingDraft(emptyAttachmentDraftState(), {
    id: 'd1', sessionId: 'session-a', kind: 'image', name: 'd1.png', mediaType: 'image/png', bytes: 12,
  });
  state = markDraftUploadReady(state, 'd1', { receiptId: 'receipt-d1', storedBytes: 12 });
  const sending = beginSendingDrafts(state, 'session-a', ['d1']);
  const receiptParts = buildReceiptContentParts(sending, 'session-a', ['d1']);
  assert.ok(receiptParts !== null);
  const content = buildPromptContentParts('', receiptParts || []);
  assert.equal(content.length, 1);
  assert.equal(content[0].type, 'file');

  const pendingSending = beginSend(emptyPending, 'session-a', 'request-1', ATTACHMENT_ONLY_SENT_TEXT, false);
  assert.equal(canSendForSession(composerStateFor(pendingSending, 'session-a'), ATTACHMENT_ONLY_SENT_TEXT), false);
  const uncertain = markSendOutcome(pendingSending, 'session-a', 'request-1', 1, 'uncertain', 'unknown');
  assert.equal(canSendForSession(composerStateFor(uncertain, 'session-a'), ATTACHMENT_ONLY_SENT_TEXT), false);
  const edited = markDraftEdited(uncertain, 'session-a', 'new text');
  assert.equal(edited, uncertain, 'editing cannot release an uncertain attachment attempt');
  assert.equal(canSendForSession(composerStateFor(edited, 'session-a'), 'new text'), false);

  const uploading = addUploadingDraft(emptyAttachmentDraftState(), {
    id: 'u1', sessionId: 'session-a', kind: 'image', name: 'u1.png', mediaType: 'image/png', bytes: 1,
  }).drafts[0];
  const failed = markDraftUploadFailed(addUploadingDraft(emptyAttachmentDraftState(), {
    id: 'f1', sessionId: 'session-a', kind: 'image', name: 'f1.png', mediaType: 'image/png', bytes: 1,
  }), 'f1', 'upload', 'x').drafts[0];
  assert.deepEqual(attachmentReadyIds([uploading]), null);
  assert.deepEqual(attachmentReadyIds([failed]), null);
  assert.ok(attachmentSendBlockReason(readyEntry(), [uploading]).length > 0);
  assert.ok(attachmentSendBlockReason(readyEntry(), [failed]).length > 0);
  const imageUploadFailed: string = attachmentSendBlockReason(readyEntry(), [failed]);
  assert.ok(imageUploadFailed.includes('请点“重新上传”'));
  assert.ok(!imageUploadFailed.includes('“重试”'), 'image upload-failed copy matches the 重新上传 button');
  assert.ok(attachmentSendBlockReason(readyEntry(), readyDrafts()).length === 0);
  assert.ok(attachmentSendBlockReason(unknownEntry(), readyDrafts()).length > 0);
  assert.ok(attachmentSendBlockReason(unknownEntry(), []).length === 0);
});

function readyDrafts(): AttachmentDraft[] {
  let state: AttachmentDraftState = addUploadingDraft(emptyAttachmentDraftState(), {
    id: 's1', sessionId: 'session-a', kind: 'image', name: 's1.png', mediaType: 'image/png', bytes: 1,
  });
  state = markDraftUploadReady(state, 's1', { receiptId: 'receipt-s1', storedBytes: 1 });
  return state.drafts;
}

test('send-failed can reset to ready; uncertain must not be auto-retried', () => {
  let state: AttachmentDraftState = addUploadingDraft(emptyAttachmentDraftState(), {
    id: 'x1', sessionId: 'session-a', kind: 'image', name: 'x1.png', mediaType: 'image/png', bytes: 4,
  });
  state = markDraftUploadReady(state, 'x1', { receiptId: 'receipt-x1', storedBytes: 4 });
  const sending = beginSendingDrafts(state, 'session-a', ['x1']);
  const rejected = settleDraftsRejected(sending, ['x1'], 'MODEL_DOES_NOT_SUPPORT_IMAGES', 'model');
  assert.equal(rejected.drafts[0].status, 'send-failed');
  assert.equal(rejected.drafts[0].receiptId, 'receipt-x1');
  assert.ok(attachmentSendBlockReason(readyEntry(), rejected.drafts).length > 0);
  const dead = settleDraftsRejected(sending, ['x1'], 'FILE_NOT_STAGED', 'staged');
  assert.equal(dead.drafts[0].status, 'send-failed');
  assert.equal(dead.drafts[0].receiptId, '');
  assert.ok(attachmentSendBlockReason(readyEntry(), dead.drafts).includes('凭据已失效'));

  const uncertain = settleDraftsUncertain(sending, ['x1'], '结果未知');
  assert.equal(uncertain.drafts[0].status, 'uncertain');
  assert.equal(attachmentDraftCanRetry(uncertain.drafts[0]), false);
  assert.ok(attachmentSendBlockReason(readyEntry(), uncertain.drafts).length > 0);
});

test('ordinary files send without imageLimits; images still need Host limits and count only images', () => {
  const file: AttachmentDraft = readyFileDraft('f1');
  assert.equal(attachmentDraftKindLabel(file), '文件');
  assert.equal(attachmentDraftKindLabel(readyDraft('i1')), '图片');
  assert.deepEqual(attachmentDraftsOfKind([file, readyDraft('i1')], 'file').map(d => d.id), ['f1']);
  assert.deepEqual(attachmentDraftsOfKind([file, readyDraft('i1')], 'image').map(d => d.id), ['i1']);

  // File-only: unknown Host image limits neither block sending nor make the draft unready.
  assert.equal(attachmentSendBlockReason(unknownEntry(), [file]), '');
  assert.equal(attachmentSendBlockReason(readyEntry(), [file]), '');
  assert.deepEqual(attachmentReadyIds([file]), ['f1']);

  // The image picker still refuses unknown limits, and files do not consume the image quota.
  assert.ok(attachmentAddBlockReason(unknownEntry(), [file]).length > 0);
  assert.equal(attachmentAddBlockReason(readyEntry(), [readyDraft('i1'), file]), '');
  assert.ok(attachmentAddBlockReason(readyEntry(), [readyDraft('i1'), readyDraft('i2'), file]).length > 0);

  // A mixed set still needs imageLimits because of its image.
  assert.ok(attachmentSendBlockReason(unknownEntry(), [readyDraft('i1'), file]).length > 0);

  // File-only status copy is file-specific and still blocks until ready.
  const uploading: AttachmentDraft = addUploadingDraft(emptyAttachmentDraftState(), {
    id: 'fu', sessionId: 'session-a', kind: 'file', name: 'fu.txt', mediaType: '', bytes: 3,
  }).drafts[0];
  const failed: AttachmentDraft = markDraftUploadFailed(addUploadingDraft(emptyAttachmentDraftState(), {
    id: 'ff', sessionId: 'session-a', kind: 'file', name: 'ff.txt', mediaType: '', bytes: 3,
  }), 'ff', 'upload', 'x').drafts[0];
  assert.ok(attachmentSendBlockReason(unknownEntry(), [uploading]).includes('文件正在上传'));
  assert.ok(attachmentSendBlockReason(unknownEntry(), [failed]).includes('重新上传'));
  assert.deepEqual(attachmentReadyIds([uploading]), null);

  // File-only attachment content is still an ordinary {type:'file',receiptId} part.
  let state: AttachmentDraftState = addUploadingDraft(emptyAttachmentDraftState(), {
    id: 'f2', sessionId: 'session-a', kind: 'file', name: 'f2.txt', mediaType: '', bytes: 5,
  });
  state = markDraftUploadReady(state, 'f2', { receiptId: 'receipt-f2', storedBytes: 5 });
  const sending: AttachmentDraftState = beginSendingDrafts(state, 'session-a', ['f2']);
  const parts = buildReceiptContentParts(sending, 'session-a', ['f2']);
  assert.deepEqual(parts, [{ type: 'file', receiptId: 'receipt-f2' }]);
  const content = buildPromptContentParts('', parts || []);
  assert.equal(content.length, 1);
  assert.equal(content[0].type, 'file');
});

test('local file memory-safety constants are bounded and separate from Host image limits', () => {
  assert.equal(LOCAL_FILE_MAX_BYTES, 50 * 1024 * 1024);
  assert.equal(LOCAL_FILE_TOTAL_MAX_BYTES, 50 * 1024 * 1024);
  assert.equal(LOCAL_FILE_MAX_DRAFTS, 20);
  assert.equal(LOCAL_FILE_READ_CHUNK_BYTES, 1024 * 1024);
  assert.ok(LOCAL_FILE_READ_CHUNK_BYTES < LOCAL_FILE_MAX_BYTES);
  // Existing Host image limits are not changed by the local ordinary-file caps.
  assert.equal(LIMITS.maxImagesPerMessage, 2);
  assert.equal(LIMITS.maxImageBytes, 50 * 1024 * 1024);
  assert.equal(LIMITS.maxMessageImageBytes, 60 * 1024 * 1024);
});

test('removing an uploading draft states that Host may still have saved the object', () => {
  const uploadingFile: AttachmentDraft = addUploadingDraft(emptyAttachmentDraftState(), {
    id: 'uploading-file', sessionId: 'session-a', kind: 'file', name: 'notes.txt', mediaType: '', bytes: 10,
  }).drafts[0];
  const uploadingImage: AttachmentDraft = addUploadingDraft(emptyAttachmentDraftState(), {
    id: 'uploading-image', sessionId: 'session-a', kind: 'image', name: 'shot.png',
    mediaType: 'image/png', bytes: 10,
  }).drafts[0];
  const fileCopy: string = attachmentUploadRemoveNotice(uploadingFile);
  assert.ok(fileCopy.includes('已停止该文件的本地上传并移除草稿'));
  assert.ok(fileCopy.includes('Host 可能已保存该文件的副本'));
  assert.ok(fileCopy.includes('不会自动发送'));
  assert.ok(fileCopy.includes('不等于删除 Host 文件'));
  const imageCopy: string = attachmentUploadRemoveNotice(uploadingImage);
  assert.ok(imageCopy.includes('已停止该图片的本地上传并移除草稿'));
  assert.ok(imageCopy.includes('Host 可能已保存该图片的副本'));
  // Only an in-flight upload needs the warning; a settled draft removal stays quiet.
  assert.equal(attachmentUploadRemoveNotice(readyDraft('ready-image')), '');
  assert.equal(attachmentUploadRemoveNotice(readyFileDraft('ready-file')), '');
  const failedState: AttachmentDraftState = markDraftUploadFailed(
    addUploadingDraft(emptyAttachmentDraftState(), {
      id: 'failed-file', sessionId: 'session-a', kind: 'file', name: 'failed.txt', mediaType: '', bytes: 10,
    }), 'failed-file', 'upload', '上传失败',
  );
  assert.equal(attachmentUploadRemoveNotice(failedState.drafts[0]), '');
});

test('rpcId reconciliation can clear the draft before its late accepted callback arrives', () => {
  assert.equal(composerDraftMatchesReconciledSend('same text', 'same text'), true);
  assert.equal(composerDraftMatchesReconciledSend('same text', 'same text '), false);
  assert.equal(composerDraftMatchesReconciledSend('same text', 'edited'), false);
  assert.equal(composerDraftMatchesReconciledSend('', ''), false);
  assert.equal(composerDraftMatchesReconciledSend(ATTACHMENT_ONLY_SENT_TEXT, ''), true);
  assert.equal(composerDraftMatchesReconciledSend(ATTACHMENT_ONLY_SENT_TEXT, '  \n'), true);
  assert.equal(composerDraftMatchesReconciledSend(ATTACHMENT_ONLY_SENT_TEXT, 'new text'), false);

  // The pure pending machine releases on the persisted rpcId and then ignores
  // the late HTTP accepted receipt. The page must clear the matching visible
  // draft in the same reconciliation step or it would become sendable again.
  let pending = beginSend(emptyComposerPendingMap(), 'session-a', 'request-race', 'same text', false);
  pending = reconcileSentRpcId(pending, 'session-a', 'request-race');
  assert.equal(composerStateFor(pending, 'session-a').phase, 'idle');
  assert.equal(canSendForSession(composerStateFor(pending, 'session-a'), 'same text'), true);
  assert.equal(markSendOutcome(pending, 'session-a', 'request-race', 1, 'accepted'), pending,
    'late accepted cannot find the already-reconciled posting attempt');
  assert.equal(composerDraftMatchesReconciledSend('same text', 'same text'), true,
    'the page has the match it needs to clear the draft before the late callback');
});

test('local file usage counts every kind:file draft across all sessions and statuses, never images', () => {
  let state: AttachmentDraftState = emptyAttachmentDraftState();
  state = addUploadingDraft(state, {
    id: 'fa', sessionId: 'session-a', kind: 'file', name: 'a.bin', mediaType: '', bytes: 10,
  });
  state = addUploadingDraft(state, {
    id: 'fb', sessionId: 'session-b', kind: 'file', name: 'b.bin', mediaType: '', bytes: 20,
  });
  state = markDraftUploadFailed(state, 'fb', 'upload', 'x');
  state = addUploadingDraft(state, {
    id: 'ia', sessionId: 'session-a', kind: 'image', name: 'a.png', mediaType: 'image/png', bytes: 4096,
  });
  state = addUploadingDraft(state, {
    id: 'fc', sessionId: 'session-c', kind: 'file', name: 'c.bin', mediaType: '', bytes: 30,
  });
  state = markDraftUploadReady(state, 'fc', { receiptId: 'receipt-fc', storedBytes: 30 });
  assert.deepEqual(localFileDraftUsage(state), { count: 3, bytes: 60 });
});

test('local file budget rejects oversize/count/all-session total with local-only copy', () => {
  const empty: AttachmentDraftState = emptyAttachmentDraftState();
  // Exactly 50 MiB is allowed; one byte more is a local memory-safety refusal.
  assert.equal(localFileAddBlockReason(empty, LOCAL_FILE_MAX_BYTES), '');
  const singleBlocked: string = localFileAddBlockReason(empty, LOCAL_FILE_MAX_BYTES + 1);
  assert.ok(singleBlocked.includes('本机'));
  assert.ok(singleBlocked.includes('50 MiB'));
  assert.ok(singleBlocked.includes('不是 Host 限制'));
  assert.ok(localFileAddBlockReason(empty, NaN).length > 0);
  assert.ok(localFileAddBlockReason(empty, -1).length > 0);
  assert.ok(localFileAddBlockReason(empty, 1.5).length > 0);

  // A failed file draft in another session still counts toward the 50 MiB total.
  let otherSession: AttachmentDraftState = addUploadingDraft(empty, {
    id: 'other', sessionId: 'session-b', kind: 'file', name: 'b.bin', mediaType: '',
    bytes: 30 * 1024 * 1024,
  });
  otherSession = markDraftUploadFailed(otherSession, 'other', 'upload', 'x');
  assert.equal(localFileAddBlockReason(otherSession, 20 * 1024 * 1024), '');
  const totalBlocked: string = localFileAddBlockReason(otherSession, 20 * 1024 * 1024 + 1);
  assert.ok(totalBlocked.includes('所有会话'));
  assert.ok(totalBlocked.includes('不是 Host 限制'));
  // Image drafts never consume ordinary-file budget.
  const withImage: AttachmentDraftState = addUploadingDraft(otherSession, {
    id: 'img', sessionId: 'session-b', kind: 'image', name: 'b.png', mediaType: 'image/png',
    bytes: 30 * 1024 * 1024,
  });
  assert.equal(localFileAddBlockReason(withImage, 20 * 1024 * 1024), '');

  // 19 file drafts across sessions allow the 20th; at 20 the next one is refused.
  let many: AttachmentDraftState = empty;
  for (let i: number = 0; i < LOCAL_FILE_MAX_DRAFTS - 1; i++) {
    many = addUploadingDraft(many, {
      id: 'f' + i, sessionId: i % 2 === 0 ? 'session-a' : 'session-b', kind: 'file',
      name: 'f' + i + '.bin', mediaType: '', bytes: 0,
    });
  }
  assert.equal(localFileDraftUsage(many).count, LOCAL_FILE_MAX_DRAFTS - 1);
  assert.equal(localFileAddBlockReason(many, 0), '');
  many = addUploadingDraft(many, {
    id: 'f-last', sessionId: 'session-c', kind: 'file', name: 'last.bin', mediaType: '', bytes: 0,
  });
  assert.equal(localFileDraftUsage(many).count, LOCAL_FILE_MAX_DRAFTS);
  const countBlocked: string = localFileAddBlockReason(many, 0);
  assert.ok(countBlocked.includes('20'));
  assert.ok(countBlocked.includes('所有会话'));
  assert.ok(countBlocked.includes('不是 Host 限制'));
});
