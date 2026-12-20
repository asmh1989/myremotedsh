/**
 * Pure UI-state helpers for the P2-04 native image attachment tray.
 *
 * This module deliberately has no runtime imports so Node's type-stripping
 * tests can load it directly (the ArkTS page imports it without an extension).
 * Draft/receipt/limits protocol decisions stay in composer-attachments.ts.
 */
import type {
  AttachmentDraft,
  AttachmentDraftKind,
  AttachmentDraftState,
  ImageLimitsView,
} from './composer-attachments';

export type ImageLimitsPhase = 'unknown' | 'loading' | 'ready' | 'unavailable' | 'failed';

/**
 * Per-session Host imageLimits state. Limits are only ever consulted for the
 * same sessionId; a read failure never silently falls back to Host defaults.
 */
export interface SessionImageLimits {
  readonly sessionId: string;
  readonly phase: ImageLimitsPhase;
  readonly limits: ImageLimitsView | null;
  readonly note: string;
}

export const IMAGE_LIMITS_UNKNOWN_NOTE: string =
  '尚未读到 Host 的图片限额：未读到限额前不能添加或发送图片；可重试读取，或去电脑端发送。';

export const IMAGE_LIMITS_UNREADABLE_NOTE: string =
  'Host 的 imageLimits 未声明或不可用：为安全不启用图片选择，可在电脑端发送图片。';

/**
 * Pending sends require non-blank text (`canSendForSession`). An
 * attachment-only message therefore passes this non-whitespace sentinel to the
 * pending state machine while the actual prompt content has no text part. The
 * leading U+0001 makes collision with plausible user text negligible.
 */
export const ATTACHMENT_ONLY_SENT_TEXT: string = '\u0001attachments-only\u0001';

export function emptySessionImageLimits(): SessionImageLimits {
  return { sessionId: '', phase: 'unknown', limits: null, note: '' };
}

export function imageLimitsEntryFor(entries: SessionImageLimits[], sessionId: string): SessionImageLimits {
  for (let index: number = 0; index < entries.length; index++) {
    if (entries[index].sessionId === sessionId) {
      return entries[index];
    }
  }
  return { sessionId: sessionId, phase: 'unknown', limits: null, note: '' };
}

function withImageLimitsEntry(entries: SessionImageLimits[], next: SessionImageLimits): SessionImageLimits[] {
  const result: SessionImageLimits[] = [];
  let replaced: boolean = false;
  for (let index: number = 0; index < entries.length; index++) {
    if (entries[index].sessionId === next.sessionId) {
      result.push(next);
      replaced = true;
    } else {
      result.push(entries[index]);
    }
  }
  if (!replaced) {
    result.push(next);
  }
  return result;
}

/**
 * Mark a read for this session. If this same session already has limits from
 * an earlier read, keep them (stale-while-refresh, never another session's).
 * Only when nothing usable is cached does the state become loading.
 */
export function imageLimitsReadStarted(entries: SessionImageLimits[], sessionId: string): SessionImageLimits[] {
  if (sessionId.length === 0) {
    return entries;
  }
  const current: SessionImageLimits = imageLimitsEntryFor(entries, sessionId);
  if (current.limits !== null || current.phase === 'loading') {
    return entries;
  }
  return withImageLimitsEntry(entries, {
    sessionId: sessionId,
    phase: 'loading',
    limits: null,
    note: '正在读取 Host 图片限额…未读到前暂不能添加或发送图片；也可去电脑端发送。',
  });
}

export function imageLimitsReadApplied(
  entries: SessionImageLimits[],
  sessionId: string,
  limits: ImageLimitsView | null,
): SessionImageLimits[] {
  if (sessionId.length === 0) {
    return entries;
  }
  if (limits !== null) {
    return withImageLimitsEntry(entries, {
      sessionId: sessionId,
      phase: 'ready',
      limits: limits,
      note: '',
    });
  }
  return withImageLimitsEntry(entries, {
    sessionId: sessionId,
    phase: 'unavailable',
    limits: null,
    note: IMAGE_LIMITS_UNREADABLE_NOTE,
  });
}

/**
 * A failed projection read keeps earlier limits for that same session (they
 * came from the Host's own projection); without any earlier limits it stays
 * unusable and says why. No Host defaults are substituted for validation.
 */
export function imageLimitsReadFailed(entries: SessionImageLimits[], sessionId: string): SessionImageLimits[] {
  if (sessionId.length === 0) {
    return entries;
  }
  const current: SessionImageLimits = imageLimitsEntryFor(entries, sessionId);
  if (current.limits !== null) {
    return entries;
  }
  if (current.phase === 'failed') {
    return entries;
  }
  return withImageLimitsEntry(entries, {
    sessionId: sessionId,
    phase: 'failed',
    limits: null,
    note: '读取 Host 图片限额失败：未读到限额前不能添加或发送图片；可重试读取，或去电脑端发送。',
  });
}

/** Only the visible session's drafts go into the tray and the prompt. */
export function attachmentDraftsForSession(state: AttachmentDraftState, sessionId: string): AttachmentDraft[] {
  const result: AttachmentDraft[] = [];
  for (let index: number = 0; index < state.drafts.length; index++) {
    if (state.drafts[index].sessionId === sessionId) {
      result.push(state.drafts[index]);
    }
  }
  return result;
}

/** Drafts of one kind: image limits must not count ordinary files. */
export function attachmentDraftsOfKind(drafts: AttachmentDraft[], kind: AttachmentDraftKind): AttachmentDraft[] {
  const result: AttachmentDraft[] = [];
  for (let index: number = 0; index < drafts.length; index++) {
    if (drafts[index].kind === kind) {
      result.push(drafts[index]);
    }
  }
  return result;
}

/** Tray/accessibility noun; image copy stays exactly as before. */
export function attachmentDraftKindLabel(draft: AttachmentDraft): string {
  return draft.kind === 'file' ? '文件' : '图片';
}

// ---------------------------------------------------------------------------
// Ordinary-file local memory-safety budget.
//
// These caps are a CLIENT-side memory bound, NOT Host admission limits:
// ordinary files have no Host byte/count limit. They exist so a picked file
// (and failed drafts that keep their retry bytes across sessions) cannot hold
// unbounded bytes in memory. Host-authoritative imageLimits stay unchanged.
// ---------------------------------------------------------------------------

/** One ordinary file read: local memory-safety cap (50 MiB), NOT a Host limit. */
export const LOCAL_FILE_MAX_BYTES: number = 50 * 1024 * 1024;
/** All kind:'file' drafts in the whole state (all sessions): local cap (50 MiB), NOT a Host limit. */
export const LOCAL_FILE_TOTAL_MAX_BYTES: number = 50 * 1024 * 1024;
/** All kind:'file' drafts in the whole state: local cap (20), NOT a Host limit. */
export const LOCAL_FILE_MAX_DRAFTS: number = 20;
/** One reused read buffer for ordinary files; never allocate per remaining chunk. */
export const LOCAL_FILE_READ_CHUNK_BYTES: number = 1024 * 1024;

export interface LocalFileDraftUsage {
  readonly count: number;
  readonly bytes: number;
}

/**
 * Count every kind:'file' draft in the whole state, across all sessions and
 * all statuses (uploading, failed, ready, ...). Failed drafts keep their
 * local retry bytes, so excluding failed drafts or other sessions would let
 * memory grow past the local cap. Image drafts never count against this
 * ordinary-file budget.
 */
export function localFileDraftUsage(state: AttachmentDraftState): LocalFileDraftUsage {
  let count: number = 0;
  let bytes: number = 0;
  for (let index: number = 0; index < state.drafts.length; index++) {
    const draft: AttachmentDraft = state.drafts[index];
    if (draft.kind !== 'file') {
      continue;
    }
    count += 1;
    if (typeof draft.bytes === 'number' && Number.isFinite(draft.bytes) && draft.bytes > 0) {
      bytes += draft.bytes;
    }
  }
  return { count: count, bytes: bytes };
}

/**
 * Empty when one new ordinary file of `size` bytes fits the local memory
 * budget; otherwise explicit Chinese copy. Call after stat and before
 * allocating the file's ArrayBuffer (and before adding the draft/upload).
 * These limits are local memory-safety caps, never Host admission limits.
 */
export function localFileAddBlockReason(state: AttachmentDraftState, size: number): string {
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0) {
    return '无法确认文件大小，请重新选择文件。';
  }
  if (size > LOCAL_FILE_MAX_BYTES) {
    return '单个文件超过本机 ' + (LOCAL_FILE_MAX_BYTES / (1024 * 1024))
      + ' MiB 内存安全上限（不是 Host 限制），已跳过；请分拆文件或改用电脑端上传。';
  }
  const usage: LocalFileDraftUsage = localFileDraftUsage(state);
  if (usage.count >= LOCAL_FILE_MAX_DRAFTS) {
    return '本机最多保留 ' + LOCAL_FILE_MAX_DRAFTS
      + ' 个文件草稿（所有会话合计；本机内存安全上限，不是 Host 限制），请先移除部分文件。';
  }
  if (usage.bytes > LOCAL_FILE_TOTAL_MAX_BYTES - size) {
    return '所有会话的文件草稿合计不能超过本机 ' + (LOCAL_FILE_TOTAL_MAX_BYTES / (1024 * 1024))
      + ' MiB 内存安全上限（不是 Host 限制），请先移除部分文件或分拆后再选。';
  }
  return '';
}

/**
 * ForEach item identity: mutable status/receipt/message fields are part of
 * the key so ArkUI does not reuse a row's stale label/action after an async
 * upload or send transition (the reducer always creates new draft objects).
 */
export function attachmentDraftRenderKey(draft: AttachmentDraft): string {
  return draft.id + '|' + draft.status + '|' + draft.reason + '|' + draft.message
    + '|' + draft.receiptId + '|' + draft.bytes + '|' + draft.storedBytes
    + '|' + draft.name + '|' + draft.mediaType + '|' + draft.sessionId;
}

export function attachmentDraftStatusLabel(draft: AttachmentDraft): string {
  if (draft.status === 'uploading') {
    return '上传中…';
  }
  if (draft.status === 'ready') {
    return '已就绪';
  }
  if (draft.status === 'sending') {
    return '发送中…';
  }
  if (draft.status === 'upload-failed') {
    return '上传失败';
  }
  if (draft.status === 'send-failed') {
    return '发送失败';
  }
  return '结果未知（已锁定）';
}

/** One-decimal human size for a tray row; never a path or MIME payload. */
export function attachmentDraftSizeText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return Math.floor(bytes) + ' B';
  }
  if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(1) + ' KB';
  }
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

export function attachmentDraftCanRetry(draft: AttachmentDraft): boolean {
  return draft.status === 'upload-failed' || draft.status === 'send-failed';
}

/**
 * Whether the visible draft is still exactly what a now-reconciled prompt
 * attempt carried. The pending machine stores a non-blank sentinel for an
 * attachment-only prompt; any whitespace-only visible draft is that message's
 * text. For ordinary text the match must be literal: a user edit must never
 * be erased by an older rpcId confirmation. Callers use this before clearing
 * the visible/stored text after positive user/message reconciliation,
 * including when that reconciliation beats the HTTP accepted receipt.
 */
export function composerDraftMatchesReconciledSend(sentText: string, currentDraft: string): boolean {
  if (sentText === ATTACHMENT_ONLY_SENT_TEXT) {
    return currentDraft.trim().length === 0;
  }
  return sentText.length > 0 && currentDraft === sentText;
}

/**
 * Removing an uploading draft stops the local request and invalidates every
 * late result, but the Host may already have received enough bytes to store
 * the object before its response arrives. Say that explicitly: local removal
 * is not a Host delete, and it must not imply that the message was sent.
 * Removing any other status keeps the existing quiet tray behavior.
 */
export function attachmentUploadRemoveNotice(draft: AttachmentDraft): string {
  if (draft.status !== 'uploading') {
    return '';
  }
  const noun: string = attachmentDraftKindLabel(draft);
  return '已停止该' + noun + '的本地上传并移除草稿；Host 可能已保存该' + noun
    + '的副本，但不会自动发送。移除只清理本地草稿，不等于删除 Host 文件。';
}

/**
 * Explicit refusal for opening the image picker. Missing/unavailable limits
 * is a hard stop, not a fallback to HOST_DEFAULT_IMAGE_LIMITS.
 */
export function attachmentAddBlockReason(entry: SessionImageLimits, drafts: AttachmentDraft[]): string {
  if (entry.phase !== 'ready' || entry.limits === null) {
    return entry.note.length > 0 ? entry.note : IMAGE_LIMITS_UNKNOWN_NOTE;
  }
  const imageDrafts: AttachmentDraft[] = attachmentDraftsOfKind(drafts, 'image');
  if (imageDrafts.length >= entry.limits.maxImagesPerMessage) {
    return '一条消息最多 ' + entry.limits.maxImagesPerMessage + ' 张图片，请先移除部分图片。';
  }
  return '';
}

/**
 * Why the visible attachment set cannot be sent right now. Empty means every
 * visible draft is ready and (only when images exist) the Host limits are
 * known. Ordinary files have no Host admission limit and do not need
 * imageLimits; a mixed set still requires them because of its images.
 * Byte-size and pixel checks stay authoritative in validateImageBatch.
 */
export function attachmentSendBlockReason(entry: SessionImageLimits, drafts: AttachmentDraft[]): string {
  if (drafts.length === 0) {
    return '';
  }
  let hasImage: boolean = false;
  let hasFile: boolean = false;
  for (let index: number = 0; index < drafts.length; index++) {
    if (drafts[index].kind === 'image') {
      hasImage = true;
    } else if (drafts[index].kind === 'file') {
      hasFile = true;
    }
  }
  if (hasImage && (entry.phase !== 'ready' || entry.limits === null)) {
    return '未读到 Host 的图片限额，不能发送图片。请先重试读取限额；也可移除图片后只发送文字，或去电脑端发送。';
  }
  let uploading: number = 0;
  let uploadFailed: number = 0;
  let sendFailed: number = 0;
  let sendFailedDead: number = 0;
  let uncertain: number = 0;
  let notReady: number = 0;
  for (let index: number = 0; index < drafts.length; index++) {
    const status: string = drafts[index].status;
    if (status === 'ready') {
      continue;
    }
    if (status === 'uploading') {
      uploading += 1;
    } else if (status === 'upload-failed') {
      uploadFailed += 1;
    } else if (status === 'send-failed') {
      sendFailed += 1;
      if (drafts[index].receiptId.length === 0) {
        sendFailedDead += 1;
      }
    } else if (status === 'uncertain') {
      uncertain += 1;
    } else {
      notReady += 1;
    }
  }
  if (hasFile) {
    const word: string = hasImage ? '附件' : '文件';
    if (uploading > 0) {
      return '仍有 ' + uploading + ' 个' + word + '正在上传，请等待上传完成后再发送。';
    }
    if (uploadFailed > 0) {
      return '有' + word + '上传失败：请点“重新上传”重新上传，或移除后再发送。';
    }
    if (sendFailedDead > 0) {
      return '有' + word + '上次发送失败且上传凭据已失效：请移除后重新选择' + word + '。';
    }
    if (sendFailed > 0) {
      return '有' + word + '上次发送失败：请点“重试”恢复后再发送，或移除。';
    }
    if (uncertain > 0) {
      return '上次发送结果未知：相关' + word + '已锁定，确认前不会自动重发；可移除后重新添加。';
    }
    if (notReady > 0) {
      return '有' + word + '尚未就绪，请稍后重试或移除。';
    }
    return '';
  }
  if (uploading > 0) {
    return '仍有 ' + uploading + ' 张图片正在上传，请等待上传完成后再发送。';
  }
  if (uploadFailed > 0) {
    return '有图片上传失败：请点“重新上传”重新上传，或移除后再发送。';
  }
  if (sendFailedDead > 0) {
    return '有图片上次发送失败且上传凭据已失效：请移除后重新选择图片。';
  }
  if (sendFailed > 0) {
    return '有图片上次发送失败：请点“重试”恢复后再发送，或移除。';
  }
  if (uncertain > 0) {
    return '上次发送结果未知：相关图片已锁定，确认前不会自动重发；可移除后重新添加。';
  }
  if (notReady > 0) {
    return '有图片尚未就绪，请稍后重试或移除。';
  }
  return '';
}

/**
 * Ids of the visible drafts when (and only when) all are ready and receipts
 * are usable; null otherwise. The page snapshots this once per send attempt.
 */
export function attachmentReadyIds(drafts: AttachmentDraft[]): string[] | null {
  const ids: string[] = [];
  for (let index: number = 0; index < drafts.length; index++) {
    const draft: AttachmentDraft = drafts[index];
    if (draft.status !== 'ready' || draft.receiptId.length === 0) {
      return null;
    }
    if (ids.indexOf(draft.id) >= 0) {
      return null;
    }
    ids.push(draft.id);
  }
  return ids;
}
