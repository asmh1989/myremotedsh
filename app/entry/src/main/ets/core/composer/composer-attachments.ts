/**
 * P2-04: pure image/attachment protocol and validation helpers for the native
 * composer. Nothing here touches transport, storage, timers, preview decoding
 * or UI; the page owns HTTP, cancellation and request ids.
 *
 * Integration outline:
 *   1. parseImageLimitsProjection(session/projections result) -> limits or null.
 *      Null means unknown (never unlimited); the Host always re-checks.
 *   2. Inline small images: buildAttachmentFromBase64 -> buildPromptContentParts
 *      -> buildPromptArgsWithContent. Local checks never inspect pixels.
 *   3. Larger images / any file: upload first. The unary base64 fallback is
 *      buildFileUploadArgs (file only); an image needs the raw binary route
 *      (buildBinaryUploadPath with mediaType), which requires an ArrayBuffer
 *      body transport. parseBinaryUploadResponse / parseFileUploadValue /
 *      parseImageUploadValue validate the receipt.
 *   4. A yielded upload receipt becomes {type:'file',receiptId}; this is true
 *      for an image receipt too (the Host promotes it back to an image part).
 *   5. describeAttachmentRpcFailure / attachmentInvalidReasonView map a
 *      business refusal to safe Chinese copy; never echo error.message.
 *      No helper retries. The optional draft reducer at the bottom keeps
 *      upload-failed/send-failed drafts, and locks uncertain ones until the
 *      caller reconciles the original requestId against user/message.rpcId.
 *
 * RC3 evidence (C:\Users\sun\AppData\Local\Temp\dsh-src-rc3):
 *   - dsh-client-file-upload/src/types.ts:8-58
 *     EncodedFileUploadRequest, FileUploadValue, ImageUploadValue,
 *     StagedAttachment / FileUploadReceiptId.
 *   - dsh-client-file-upload/src/index.ts:117-123,166-205
 *     `fileUploads/upload(agentId, request{data,name?})` returns
 *     `{receiptId,file}`; `uploadImageStream` returns `{receiptId,image}`.
 *   - dsh-client-file-upload/src/http-route.ts:20-64
 *     `POST /api/session/uploadFileBinary` with
 *     `Content-Type: application/octet-stream` and query
 *     `sessionId`, optional `name`, optional `mediaType`; 400 when sessionId
 *     is missing, 415 when the content type is not octet-stream, 405 for a
 *     non-POST; HTTP 200 with `{ok:true,value}|{ok:false,error}`.
 *   - dsh-client-file-upload/src/client/runtime.ts:166-235,353-390
 *     browser upload calls and the strict receipt parsers mirrored here.
 *   - dsh-api-session-controller/src/types.ts:65-79,269-277
 *     PromptContentPart and SessionPromptRequest.
 *   - dsh-api-session-controller/src/commands.ts:346-413,454-466,611-630
 *     prompt admission: encoded images and image receipts both make an image
 *     prompt; a file part carries only a receiptId (also for image receipts);
 *     rejection is `session/attachment-invalid` with `details.reason`.
 *   - dsh-attachment/src/types.ts:23-47,60-80,94-104,127-135
 *     ImageAttachmentRef / FileAttachmentRef / ImageAttachmentLimits.
 *   - dsh-attachment/src/error.ts:5-43 all attachment reason codes.
 *   - dsh-attachment-local/src/index.ts:35-48,163-167,194-201 defaults.
 *   - dsh-api-session-controller/src/list.ts:26-33,65-75 imageLimits view.
 *   - dsh-client-ui-conversation/src/client/image-labels.ts:25-59 copy.
 */

/** Raster image types accepted by the RC3 attachment path. */
export type ImageMediaType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

/** Whitelist in the same order the RC3 Host advertises (index.ts:200). */
export const IMAGE_MEDIA_TYPES: ImageMediaType[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
];

/** Absolute raw-byte upload route (RC3 protocol.ts:2). */
export const FILE_UPLOAD_PATH: string = '/api/session/uploadFileBinary';
/** Browser-relative spelling the Web client puts in fetch(); native HTTP needs the leading slash. */
export const FILE_UPLOAD_ROUTE: string = 'api/session/uploadFileBinary';
export const FILE_UPLOAD_METHOD: string = 'POST';
/** The route requires exactly application/octet-stream (http-route.ts:31-35). */
export const FILE_UPLOAD_CONTENT_TYPE: string = 'application/octet-stream';
/** `fileUploads/upload` is a Typert unary method. */
export const FILE_UPLOAD_RPC_METHOD: string = 'fileUploads/upload';
export const SESSION_PROMPT_RPC_METHOD: string = 'session/prompt';

/** Matches dsh-client-ui-conversation's image-labels.ts:12-15. */
export function imageSizeText(bytes: number): string {
  const mb: number = bytes / (1024 * 1024);
  return `${Number.isInteger(mb) ? String(mb) : mb.toFixed(1)}MB`;
}

/**
 * Strict view of `session/projections` -> `values.imageLimits`
 * (dsh-api-session-controller/src/list.ts:26-33,65-75).
 */
export interface ImageLimitsView {
  readonly maxImageBytes: number;
  readonly maxImagesPerMessage: number;
  readonly maxMessageImageBytes: number;
  readonly maxImagePixels: number;
  readonly maxImageDimension: number;
  /** Only the four locally recognised types, in Host order, without duplicates. */
  readonly mediaTypes: ImageMediaType[];
}

/**
 * RC3 Host defaults (dsh-attachment-local/src/index.ts:35-48,194-201).
 * Use this only as an explicitly labelled display fallback when the
 * projection is missing: the deployment may configure smaller limits and the
 * Host remains the only authority. Never treat a missing projection as
 * "unlimited".
 */
export const HOST_DEFAULT_IMAGE_LIMITS: ImageLimitsView = {
  maxImageBytes: 50 * 1024 * 1024,
  maxImagesPerMessage: 20,
  maxMessageImageBytes: 200 * 1024 * 1024,
  maxImagePixels: 64000000,
  maxImageDimension: 65535,
  mediaTypes: IMAGE_MEDIA_TYPES.slice(),
};

interface RawImageLimits {
  readonly maxImageBytes?: Object;
  readonly maxImagesPerMessage?: Object;
  readonly maxMessageImageBytes?: Object;
  readonly maxImagePixels?: Object;
  readonly maxImageDimension?: Object;
  readonly mediaTypes?: Object;
}

interface RawProjectionValues {
  readonly imageLimits?: Object;
}

interface RawProjectionCarrier {
  readonly values?: Object;
}

interface RawDetailsShape {
  readonly reason?: Object;
}

function isRecord(value: Object | null | undefined): boolean {
  return value !== null && value !== undefined && typeof value === 'object' && !Array.isArray(value);
}

function positiveSafeIntegerOf(value: Object | null | undefined): number {
  if (typeof value !== 'number') {
    return 0;
  }
  const numberValue: number = value as number;
  if (!Number.isSafeInteger(numberValue) || numberValue <= 0) {
    return 0;
  }
  return numberValue;
}

function nonNegativeSafeIntegerOf(value: Object | null | undefined): number {
  if (typeof value !== 'number') {
    return -1;
  }
  const numberValue: number = value as number;
  if (!Number.isSafeInteger(numberValue) || numberValue < 0) {
    return -1;
  }
  return numberValue;
}

export function isImageMediaType(value: string): boolean {
  return value === 'image/png' || value === 'image/jpeg'
    || value === 'image/webp' || value === 'image/gif';
}

export function imageMediaTypeLabel(mediaType: string): string {
  if (mediaType === 'image/png') {
    return 'PNG';
  }
  if (mediaType === 'image/jpeg') {
    return 'JPG';
  }
  if (mediaType === 'image/webp') {
    return 'WebP';
  }
  if (mediaType === 'image/gif') {
    return 'GIF';
  }
  return mediaType;
}

function imageMediaTypesLabel(mediaTypes: ImageMediaType[]): string {
  const labels: string[] = [];
  for (let index: number = 0; index < mediaTypes.length; index++) {
    labels.push(imageMediaTypeLabel(mediaTypes[index]));
  }
  return labels.join('、');
}

/**
 * Parse one `values.imageLimits` value. All six fields must be present and
 * well-formed (positive safe integers, non-empty mediaTypes). Unknown future
 * media types are dropped because this module could not validate them; a value
 * with no recognised type returns null. Any malformed field rejects the whole
 * view: returning a partial/default view would silently widen the limits.
 */
export function parseImageLimits(raw: Object | null | undefined): ImageLimitsView | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: RawImageLimits = raw as RawImageLimits;
  const maxImageBytes: number = positiveSafeIntegerOf(dto.maxImageBytes);
  const maxImagesPerMessage: number = positiveSafeIntegerOf(dto.maxImagesPerMessage);
  const maxMessageImageBytes: number = positiveSafeIntegerOf(dto.maxMessageImageBytes);
  const maxImagePixels: number = positiveSafeIntegerOf(dto.maxImagePixels);
  const maxImageDimension: number = positiveSafeIntegerOf(dto.maxImageDimension);
  if (maxImageBytes === 0 || maxImagesPerMessage === 0 || maxMessageImageBytes === 0
    || maxImagePixels === 0 || maxImageDimension === 0) {
    return null;
  }
  if (!Array.isArray(dto.mediaTypes)) {
    return null;
  }
  const rawTypes: Object[] = dto.mediaTypes as Object[];
  const mediaTypes: ImageMediaType[] = [];
  for (let index: number = 0; index < rawTypes.length; index++) {
    const entry: Object = rawTypes[index];
    if (typeof entry !== 'string') {
      return null;
    }
    const type: string = entry as string;
    if (isImageMediaType(type) && mediaTypes.indexOf(type as ImageMediaType) < 0) {
      mediaTypes.push(type as ImageMediaType);
    }
  }
  if (mediaTypes.length === 0) {
    return null;
  }
  return {
    maxImageBytes: maxImageBytes,
    maxImagesPerMessage: maxImagesPerMessage,
    maxMessageImageBytes: maxMessageImageBytes,
    maxImagePixels: maxImagePixels,
    maxImageDimension: maxImageDimension,
    mediaTypes: mediaTypes,
  };
}

/**
 * Read `values.imageLimits` from a whole `session/projections` result.
 * Returns null for a missing projection, a malformed carrier, or malformed
 * limits; callers must not substitute "no limit" for null.
 */
export function parseImageLimitsProjection(raw: Object | null | undefined): ImageLimitsView | null {
  if (!isRecord(raw)) {
    return null;
  }
  const carrier: RawProjectionCarrier = raw as RawProjectionCarrier;
  if (!isRecord(carrier.values)) {
    return null;
  }
  const values: RawProjectionValues = carrier.values as RawProjectionValues;
  return parseImageLimits(values.imageLimits);
}

/**
 * Human-readable limits summary. Null is reported as unknown, never as an
 * unlimited allowance.
 */
export function imageLimitsSummary(limits: ImageLimitsView | null | undefined): string {
  if (limits === null || limits === undefined) {
    return '图片限制暂不可用（未取到 Host 的 imageLimits），以 Host 上传/发送时的校验为准。';
  }
  return `最多 ${limits.maxImagesPerMessage} 张图片；单张不超过 ${imageSizeText(limits.maxImageBytes)}，`
    + `单条消息合计不超过 ${imageSizeText(limits.maxMessageImageBytes)}；`
    + `单张不超过 ${limits.maxImagePixels} 像素，宽高均不超过 ${limits.maxImageDimension}px；`
    + `支持 ${imageMediaTypesLabel(limits.mediaTypes)}。`;
}

/**
 * One uploaded image reads at most the smaller of the per-image and
 * per-message byte limits before it is stored
 * (dsh-client-file-upload/src/index.ts:175-177).
 */
export function maxUploadImageBytes(limits: ImageLimitsView): number {
  return Math.min(limits.maxImageBytes, limits.maxMessageImageBytes);
}

/**
 * Map a display filename to a media type by extension. Case-insensitive;
 * both path separators are handled. This is a convenience for pickers and
 * never replaces the Host's byte sniffing (IMAGE_TYPE_MISMATCH).
 */
export function imageMediaTypeForName(name: string): ImageMediaType | null {
  if (typeof name !== 'string' || name.length === 0) {
    return null;
  }
  let leaf: string = name;
  const slash: number = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
  if (slash >= 0) {
    leaf = name.substring(slash + 1);
  }
  const dot: number = leaf.lastIndexOf('.');
  if (dot < 0) {
    return null;
  }
  const extension: string = leaf.substring(dot + 1).toLowerCase();
  if (extension === 'png') {
    return 'image/png';
  }
  if (extension === 'jpg' || extension === 'jpeg' || extension === 'jpe' || extension === 'jfif') {
    return 'image/jpeg';
  }
  if (extension === 'webp') {
    return 'image/webp';
  }
  if (extension === 'gif') {
    return 'image/gif';
  }
  return null;
}

function asciiAt(bytes: Uint8Array, at: number, text: string): boolean {
  if (at < 0 || at + text.length > bytes.length) {
    return false;
  }
  for (let index: number = 0; index < text.length; index++) {
    if (bytes[at + index] !== text.charCodeAt(index)) {
      return false;
    }
  }
  return true;
}

/**
 * Detect the four allowed image containers by their magic bytes. This is
 * only a local hint for choosing the upload's mediaType; the Host still
 * sniffs and validates the bytes (IMAGE_TYPE_MISMATCH is authoritative).
 */
export function sniffImageMediaType(bytes: Uint8Array): ImageMediaType | null {
  if (bytes === null || bytes === undefined || bytes.length < 3) {
    return null;
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50
    && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d
    && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return 'image/png';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 6 && (asciiAt(bytes, 0, 'GIF87a') || asciiAt(bytes, 0, 'GIF89a'))) {
    return 'image/gif';
  }
  if (bytes.length >= 12 && asciiAt(bytes, 0, 'RIFF') && asciiAt(bytes, 8, 'WEBP')) {
    return 'image/webp';
  }
  return null;
}

/**
 * Extract a safe display leaf from a picker URI: drop everything before the
 * last path separator, a query/fragment suffix, percent-decode when possible
 * and sanitize through attachmentDisplayName. Never returns the whole URI
 * and never logs it.
 */
export function attachmentNameFromUri(uri: string, fallback: string = ''): string {
  if (typeof uri !== 'string' || uri.length === 0) {
    return attachmentDisplayName(fallback) || '';
  }
  let leaf: string = uri;
  const query: number = leaf.indexOf('?');
  if (query >= 0) {
    leaf = leaf.substring(0, query);
  }
  const hash: number = leaf.indexOf('#');
  if (hash >= 0) {
    leaf = leaf.substring(0, hash);
  }
  const slash: number = Math.max(leaf.lastIndexOf('/'), leaf.lastIndexOf('\\'));
  if (slash >= 0) {
    leaf = leaf.substring(slash + 1);
  }
  try {
    leaf = decodeURIComponent(leaf);
  } catch (error) {
    // Malformed percent escapes: keep the raw leaf, still only a leaf.
  }
  const clean: string | undefined = attachmentDisplayName(leaf);
  if (clean !== undefined) {
    return clean;
  }
  const fallbackClean: string | undefined = attachmentDisplayName(fallback);
  return fallbackClean === undefined ? '' : fallbackClean;
}

/**
 * Conservative client-side display-name cleanup: drop a local path prefix and
 * control characters, trim, cap at 255 UTF-16 code units. The Host sanitizes
 * again (attachment-local/src/store.ts:28-36 for images, file-store.ts:47-58
 * for files); this is only to avoid sending a local path by habit.
 */
export function attachmentDisplayName(name: string | undefined): string | undefined {
  if (typeof name !== 'string') {
    return undefined;
  }
  let leaf: string = name;
  const slash: number = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
  if (slash >= 0) {
    leaf = name.substring(slash + 1);
  }
  let clean: string = '';
  for (let index: number = 0; index < leaf.length; index++) {
    const code: number = leaf.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      continue;
    }
    clean += leaf.charAt(index);
  }
  clean = clean.trim();
  if (clean.length > 255) {
    clean = clean.substring(0, 255);
  }
  return clean.length === 0 ? undefined : clean;
}

const BASE64_ALPHABET: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_CANONICAL_PATTERN: RegExp =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/**
 * True only for canonical base64 the RC3 Host accepts. The Host decodes and
 * re-encodes (`decoded.toString('base64') !== data`, admission.ts:13-25), so
 * whitespace, a data: URL, missing padding and non-zero trailing bits are all
 * invalid here too. An empty string is a valid empty file but not a valid
 * image (the image check reports `empty`).
 */
export function isCanonicalBase64(data: string, allowEmpty: boolean = true): boolean {
  if (typeof data !== 'string') {
    return false;
  }
  if (data.length === 0) {
    return allowEmpty;
  }
  if (data.length % 4 !== 0 || !BASE64_CANONICAL_PATTERN.test(data)) {
    return false;
  }
  const tail: string = data.substring(data.length - 2);
  if (tail === '==') {
    const value: number = BASE64_ALPHABET.indexOf(data.charAt(data.length - 3));
    return value >= 0 && (value & 0x0f) === 0;
  }
  if (data.charAt(data.length - 1) === '=') {
    const value: number = BASE64_ALPHABET.indexOf(data.charAt(data.length - 2));
    return value >= 0 && (value & 0x03) === 0;
  }
  return true;
}

/**
 * Exact decoded byte length of canonical base64, or null when the string is
 * not canonical base64. This never allocates the decoded bytes.
 */
export function base64DecodedBytes(data: string): number | null {
  if (!isCanonicalBase64(data, true)) {
    return null;
  }
  if (data.length === 0) {
    return 0;
  }
  let padding: number = 0;
  if (data.substring(data.length - 2) === '==') {
    padding = 2;
  } else if (data.charAt(data.length - 1) === '=') {
    padding = 1;
  }
  return (data.length / 4) * 3 - padding;
}

/**
 * Local rejection vocabulary. `dimensions-unavailable` is deliberately not a
 * rejection here: without a decoder this module cannot inspect image pixels.
 * Pixel and side caps are checked only by the Host, unless the picker already
 * supplied trustworthy dimensions and the caller uses
 * validateKnownImageDimensions.
 */
export type AttachmentRejectReason =
  | 'unsupported-type'
  | 'empty'
  | 'invalid-base64'
  | 'invalid-size'
  | 'too-large'
  | 'too-many'
  | 'total-too-large'
  | 'too-many-pixels'
  | 'dimension-too-large';

/**
 * Result of a local pre-check. `pixelCheck` says whether decoded pixels were
 * inspected: 'host-only' means a passing check still depends on the Host's
 * IMAGE_TOO_MANY_PIXELS / IMAGE_DIMENSION_TOO_LARGE admission.
 */
export interface AttachmentCheck {
  readonly ok: boolean;
  readonly reason: AttachmentRejectReason | '';
  readonly message: string;
  readonly pixelCheck: 'host-only' | 'checked' | 'not-applicable';
}

export interface ImageBatchCandidate {
  readonly mediaType: string;
  /** Encoded file bytes (after base64 decoding for inline parts). */
  readonly bytes: number;
}

function rejectCheck(
  reason: AttachmentRejectReason,
  message: string,
  pixelCheck: 'host-only' | 'checked' | 'not-applicable',
): AttachmentCheck {
  return { ok: false, reason: reason, message: message, pixelCheck: pixelCheck };
}

function acceptCheck(pixelCheck: 'host-only' | 'checked' | 'not-applicable'): AttachmentCheck {
  return { ok: true, reason: '', message: '', pixelCheck: pixelCheck };
}

/**
 * Check one image's declared type and encoded size against the projected
 * limits. Never decodes pixels: `pixelCheck` stays 'host-only'.
 */
export function validateImageCandidate(
  limits: ImageLimitsView,
  mediaType: string,
  bytes: number,
): AttachmentCheck {
  if (typeof mediaType !== 'string' || !isImageMediaType(mediaType)
    || limits.mediaTypes.indexOf(mediaType as ImageMediaType) < 0) {
    return rejectCheck(
      'unsupported-type',
      `当前 Host 不支持该图片格式，仅支持 ${imageMediaTypesLabel(limits.mediaTypes)} 图片。`,
      'host-only',
    );
  }
  if (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 0) {
    return rejectCheck('invalid-size', '无法确认图片大小，请重新选择图片。', 'host-only');
  }
  if (bytes === 0) {
    return rejectCheck('empty', '图片内容为空，请重新选择图片。', 'host-only');
  }
  if (bytes > limits.maxImageBytes) {
    return rejectCheck(
      'too-large',
      `单张图片不能超过 ${imageSizeText(limits.maxImageBytes)}，请压缩或更换图片。`,
      'host-only',
    );
  }
  return acceptCheck('host-only');
}

/**
 * Check a full ordered image batch for one message: count, aggregate encoded
 * bytes (inline decoded bytes or the uploaded `encodedBytes`), then each
 * member's type and per-image byte limit. This mirrors the order in
 * dsh-attachment/src/index.ts:66-74,101-109,135-157.
 */
export function validateImageBatch(
  limits: ImageLimitsView,
  candidates: ImageBatchCandidate[],
): AttachmentCheck {
  if (candidates.length > limits.maxImagesPerMessage) {
    return rejectCheck(
      'too-many',
      `一条消息最多 ${limits.maxImagesPerMessage} 张图片，请移除部分图片后重试。`,
      'host-only',
    );
  }
  let total: number = 0;
  for (let index: number = 0; index < candidates.length; index++) {
    const bytes: number = candidates[index].bytes;
    if (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 0) {
      return rejectCheck('invalid-size', '无法确认图片大小，请重新选择图片。', 'host-only');
    }
    total += bytes;
    if (!Number.isSafeInteger(total) || total > limits.maxMessageImageBytes) {
      return rejectCheck(
        'total-too-large',
        `一条消息的图片总大小不能超过 ${imageSizeText(limits.maxMessageImageBytes)}，请移除部分图片后重试。`,
        'host-only',
      );
    }
  }
  for (let index: number = 0; index < candidates.length; index++) {
    const check: AttachmentCheck = validateImageCandidate(
      limits, candidates[index].mediaType, candidates[index].bytes,
    );
    if (!check.ok) {
      return check;
    }
  }
  return acceptCheck('host-only');
}

/**
 * Optional check for dimensions an image picker already reported. Do not call
 * this with guessed values. Order matches Host detectImage
 * (dsh-attachment-local/src/image.ts:120-125): pixels first, then each side.
 */
export function validateKnownImageDimensions(
  limits: ImageLimitsView,
  width: number,
  height: number,
): AttachmentCheck {
  if (typeof width !== 'number' || typeof height !== 'number'
    || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) {
    return rejectCheck('invalid-size', '无法确认图片尺寸，请重新选择图片。', 'checked');
  }
  if (width > limits.maxImagePixels / height) {
    return rejectCheck(
      'too-many-pixels',
      `图片像素总数不能超过 ${limits.maxImagePixels}，请压缩图片后重试。`,
      'checked',
    );
  }
  if (width > limits.maxImageDimension || height > limits.maxImageDimension) {
    return rejectCheck(
      'dimension-too-large',
      `图片宽高不能超过 ${limits.maxImageDimension}px，请缩小图片后重试。`,
      'checked',
    );
  }
  return acceptCheck('checked');
}

/**
 * Files have no Host admission limit (dsh-attachment/src/index.ts:208-222).
 * Only sanity-check the local byte count so a bad file-picker value cannot
 * become a negative/NaN wire size. Large files should use the streaming raw
 * route rather than an in-memory base64 body.
 */
export function validateFileCandidate(bytes: number): AttachmentCheck {
  if (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 0) {
    return rejectCheck('invalid-size', '无法确认文件大小，请重新选择文件。', 'not-applicable');
  }
  return acceptCheck('not-applicable');
}

// ---------------------------------------------------------------------------
// Local transport timeout budget for one ordinary-file raw upload.
//
// This is a CLIENT-side request budget, NOT a Host admission limit. The image
// upload path keeps its existing fixed NATIVE_UPLOAD_TIMEOUT_MS (60 s)
// unchanged; only ordinary-file uploads use this wider, bounded budget.
// ---------------------------------------------------------------------------

/** Minimum file-upload budget (2 min), already wider than the 60 s image budget. */
export const FILE_UPLOAD_BASE_TIMEOUT_MS: number = 120000;
/** Extra client budget for each started MiB of ordinary-file bytes. */
export const FILE_UPLOAD_PER_MIB_TIMEOUT_MS: number = 10000;
/** Hard upper bound for one ordinary-file upload attempt (13 min). */
export const FILE_UPLOAD_MAX_TIMEOUT_MS: number = 780000;

/**
 * Size-aware, strictly bounded timeout for one ordinary-file upload:
 * 120 s base + 10 s per started MiB, capped at 780 s. A 50 MiB local file
 * therefore gets 620 s instead of the fixed 60 s image budget. Invalid byte
 * counts fall back to the base. This helper only computes a timeout and never
 * schedules or starts a retry.
 */
export function fileUploadTimeoutMs(bytes: number): number {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return FILE_UPLOAD_BASE_TIMEOUT_MS;
  }
  const mib: number = Math.ceil(bytes / (1024 * 1024));
  const computed: number = FILE_UPLOAD_BASE_TIMEOUT_MS + mib * FILE_UPLOAD_PER_MIB_TIMEOUT_MS;
  return computed > FILE_UPLOAD_MAX_TIMEOUT_MS ? FILE_UPLOAD_MAX_TIMEOUT_MS : computed;
}

/** Browser-submitted prompt content (displayed for both prompt and commands). */
export interface PromptTextPart {
  readonly type: 'text';
  readonly text: string;
}

export interface PromptImagePart {
  readonly type: 'image';
  readonly mediaType: ImageMediaType;
  readonly data: string;
  readonly name?: string;
}

export interface PromptFilePart {
  readonly type: 'file';
  readonly receiptId: string;
}

export type PromptContentPart = PromptTextPart | PromptImagePart | PromptFilePart;

export interface ComposerContentPromptRequest {
  readonly requestId: string;
  readonly sessionId: string;
  readonly mode: string;
  readonly content: PromptContentPart[];
  readonly clientTimeZone: string;
}

export interface ComposerContentPromptArgs {
  readonly request: ComposerContentPromptRequest;
}

export interface BuiltImagePart {
  readonly ok: boolean;
  readonly reason: AttachmentRejectReason | '';
  readonly message: string;
  readonly part: PromptImagePart | null;
  readonly pixelCheck: 'host-only' | 'checked' | 'not-applicable';
}

/**
 * Safely build an inline `{type:'image',mediaType,data,name?}` prompt part
 * from canonical base64. It checks type, canonical base64, decoded byte size,
 * and the per-image byte limit. It does not decode pixels; the Host still
 * verifies the raster, its true media type, pixels and side caps.
 * Returns part:null on refusal; the reason is the local rejection class.
 */
export function buildAttachmentFromBase64(
  limits: ImageLimitsView,
  mediaType: string,
  data: string,
  name?: string,
): BuiltImagePart {
  const bytes: number | null = base64DecodedBytes(data);
  if (bytes === null) {
    return {
      ok: false, reason: 'invalid-base64', message: '图片数据不是有效的 base64 编码，请重新选择图片。',
      part: null, pixelCheck: 'host-only',
    };
  }
  const check: AttachmentCheck = validateImageCandidate(limits, mediaType, bytes);
  if (!check.ok) {
    return {
      ok: false, reason: check.reason, message: check.message, part: null, pixelCheck: check.pixelCheck,
    };
  }
  const cleanName: string | undefined = attachmentDisplayName(name);
  let part: PromptImagePart;
  if (cleanName === undefined) {
    part = { type: 'image', mediaType: mediaType as ImageMediaType, data: data };
  } else {
    part = { type: 'image', mediaType: mediaType as ImageMediaType, data: data, name: cleanName };
  }
  return { ok: true, reason: '', message: '', part: part, pixelCheck: 'host-only' };
}

/** Receipts are opaque non-empty Host tokens; never accept whitespace/control text. */
export function isSafeReceiptId(value: string): boolean {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256) {
    return false;
  }
  for (let index: number = 0; index < value.length; index++) {
    const code: number = value.charCodeAt(index);
    if (code <= 0x20 || code === 0x7f) {
      return false;
    }
  }
  return true;
}

/**
 * Build `{type:'file', receiptId}`. The same part is correct for a file
 * receipt and for an image upload receipt: `resolvePromptFileReceipts`
 * replaces an image receipt with `{type:'image',attachment,encodedBytes}`
 * (commands.ts:366-371,611-630), and the Web client sends image receipts as
 * file parts too (client/service.ts:276-283).
 */
export function buildReceiptContentPart(receiptId: string): PromptFilePart | null {
  if (!isSafeReceiptId(receiptId)) {
    return null;
  }
  return { type: 'file', receiptId: receiptId };
}

/**
 * Content in the Web client's order: uploaded/receipt parts first, then one
 * text part when text is not the empty string. Whitespace is passed through
 * unchanged (only an empty-string test is applied).
 */
export function buildPromptContentParts(
  text: string,
  attachments: PromptContentPart[],
): PromptContentPart[] {
  const content: PromptContentPart[] = attachments.slice();
  if (text !== '') {
    content.push({ type: 'text', text: text });
  }
  return content;
}

/**
 * Mirror `hasPromptContent`: some non-text part, or some text with
 * non-whitespace content. An empty array is allowed by the prompt endpoint
 * only as an eligible-failure continuation and must not be produced by the
 * ordinary send path.
 */
export function isPromptContentSubmittable(content: PromptContentPart[]): boolean {
  for (let index: number = 0; index < content.length; index++) {
    const part: PromptContentPart = content[index];
    if (part.type !== 'text') {
      return true;
    }
    if ((part as PromptTextPart).text.trim().length > 0) {
      return true;
    }
  }
  return false;
}

/**
 * session/prompt args with arbitrary prompt content. Keeps the existing
 * buildPromptArgs(text) untouched and mirrors its request shape exactly
 * (mode 'queue', Asia/Shanghai default, requestId + sessionId). The caller
 * chooses a requestId once per logical submit and must reuse it for an
 * uncertain retry: the Host deduplicates by requestId.
 */
export function buildPromptArgsWithContent(
  requestId: string,
  sessionId: string,
  content: PromptContentPart[],
  clientTimeZone: string = 'Asia/Shanghai',
): ComposerContentPromptArgs {
  return {
    request: {
      requestId: requestId,
      sessionId: sessionId,
      mode: 'queue',
      content: content.slice(),
      clientTimeZone: clientTimeZone,
    },
  };
}

/** Unary `fileUploads/upload` request (types.ts:8-14 and typert.remote-client). */
export interface EncodedFileUploadRequestView {
  /** Canonical base64 of the exact file bytes. */
  readonly data: string;
  /** Optional display name; the Host sanitizes it into the stored leaf name. */
  readonly name?: string;
}

export interface FileUploadArgs {
  /** Receiving Agent scope; the wire field is `agentId`, not sessionId. */
  readonly agentId: string;
  readonly request: EncodedFileUploadRequestView;
}

/**
 * Build `fileUploads/upload` args for the base64 fallback. Returns null for an
 * empty session id, non-canonical base64, or an oversized id. An empty `data`
 * string is a valid empty file. The name is conservatively sanitized.
 */
export function buildFileUploadArgs(
  sessionId: string,
  data: string,
  name?: string,
): FileUploadArgs | null {
  if (typeof sessionId !== 'string' || sessionId.trim().length === 0 || sessionId.length > 400) {
    return null;
  }
  if (!isCanonicalBase64(data, true)) {
    return null;
  }
  const cleanName: string | undefined = attachmentDisplayName(name);
  if (cleanName === undefined) {
    return { agentId: sessionId, request: { data: data } };
  }
  return { agentId: sessionId, request: { data: data, name: cleanName } };
}

/** Durable `FileAttachmentRef` view (dsh-attachment/src/types.ts:35-47). */
export interface FileAttachmentRefView {
  readonly attachmentId: string;
  readonly name: string;
  readonly bytes: number;
}

export interface ImageOriginalDimensionsView {
  readonly width: number;
  readonly height: number;
}

/** Durable `ImageAttachmentRef` view (dsh-attachment/src/types.ts:23-34). */
export interface ImageAttachmentRefView {
  readonly attachmentId: string;
  readonly mediaType: ImageMediaType;
  readonly bytes: number;
  readonly width: number;
  readonly height: number;
  readonly name?: string;
  readonly originalDimensions?: ImageOriginalDimensionsView;
}

export interface FileUploadValueView {
  readonly receiptId: string;
  readonly file: FileAttachmentRefView;
}

export interface ImageUploadValueView {
  readonly receiptId: string;
  readonly image: ImageAttachmentRefView;
}

interface RawFileUploadValue {
  readonly receiptId?: Object;
  readonly file?: Object;
}

interface RawImageUploadValue {
  readonly receiptId?: Object;
  readonly image?: Object;
}

interface RawFileRef {
  readonly attachmentId?: Object;
  readonly name?: Object;
  readonly bytes?: Object;
}

interface RawImageRef {
  readonly attachmentId?: Object;
  readonly mediaType?: Object;
  readonly bytes?: Object;
  readonly width?: Object;
  readonly height?: Object;
  readonly name?: Object;
  readonly originalDimensions?: Object;
}

interface RawDimensions {
  readonly width?: Object;
  readonly height?: Object;
}

function safeOpaqueIdOf(value: Object | null | undefined): string {
  if (typeof value !== 'string') {
    return '';
  }
  const text: string = value as string;
  return isSafeReceiptId(text) ? text : '';
}

/**
 * Strictly parse the unary `fileUploads/upload` value (also the `value` of a
 * raw HTTP file upload). Extra keys are ignored; all required fields must have
 * the exact primitive types. Returns null rather than a partial receipt.
 */
export function parseFileUploadValue(raw: Object | null | undefined): FileUploadValueView | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: RawFileUploadValue = raw as RawFileUploadValue;
  const receiptId: string = safeOpaqueIdOf(dto.receiptId);
  if (receiptId.length === 0 || !isRecord(dto.file)) {
    return null;
  }
  const fileDto: RawFileRef = dto.file as RawFileRef;
  const attachmentId: string = safeOpaqueIdOf(fileDto.attachmentId);
  if (attachmentId.length === 0 || typeof fileDto.name !== 'string') {
    return null;
  }
  const bytes: number = nonNegativeSafeIntegerOf(fileDto.bytes);
  if (bytes < 0) {
    return null;
  }
  return {
    receiptId: receiptId,
    file: { attachmentId: attachmentId, name: fileDto.name as string, bytes: bytes },
  };
}

/**
 * Strictly parse a raw `image` upload value / image receipt. Mirrors the Web
 * client's imageUploadValue (runtime.ts:369-390): mediaType is one of the
 * four, bytes/width/height are non-negative safe integers, optional name and
 * originalDimensions must be well-formed when present.
 */
export function parseImageUploadValue(raw: Object | null | undefined): ImageUploadValueView | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: RawImageUploadValue = raw as RawImageUploadValue;
  const receiptId: string = safeOpaqueIdOf(dto.receiptId);
  if (receiptId.length === 0 || !isRecord(dto.image)) {
    return null;
  }
  const imageDto: RawImageRef = dto.image as RawImageRef;
  const attachmentId: string = safeOpaqueIdOf(imageDto.attachmentId);
  if (attachmentId.length === 0 || typeof imageDto.mediaType !== 'string'
    || !isImageMediaType(imageDto.mediaType as string)) {
    return null;
  }
  const bytes: number = nonNegativeSafeIntegerOf(imageDto.bytes);
  const width: number = nonNegativeSafeIntegerOf(imageDto.width);
  const height: number = nonNegativeSafeIntegerOf(imageDto.height);
  if (bytes < 0 || width < 0 || height < 0) {
    return null;
  }
  if (imageDto.name !== undefined && typeof imageDto.name !== 'string') {
    return null;
  }
  let originalDimensions: ImageOriginalDimensionsView | undefined = undefined;
  if (imageDto.originalDimensions !== undefined) {
    if (!isRecord(imageDto.originalDimensions)) {
      return null;
    }
    const dims: RawDimensions = imageDto.originalDimensions as RawDimensions;
    const ow: number = nonNegativeSafeIntegerOf(dims.width);
    const oh: number = nonNegativeSafeIntegerOf(dims.height);
    if (ow < 0 || oh < 0) {
      return null;
    }
    originalDimensions = { width: ow, height: oh };
  }
  const nameValue: string | undefined = imageDto.name === undefined
    ? undefined : imageDto.name as string;
  if (nameValue !== undefined && originalDimensions !== undefined) {
    return {
      receiptId: receiptId,
      image: {
        attachmentId: attachmentId, mediaType: imageDto.mediaType as ImageMediaType,
        bytes: bytes, width: width, height: height, name: nameValue,
        originalDimensions: originalDimensions,
      },
    };
  }
  if (nameValue !== undefined) {
    return {
      receiptId: receiptId,
      image: {
        attachmentId: attachmentId, mediaType: imageDto.mediaType as ImageMediaType,
        bytes: bytes, width: width, height: height, name: nameValue,
      },
    };
  }
  if (originalDimensions !== undefined) {
    return {
      receiptId: receiptId,
      image: {
        attachmentId: attachmentId, mediaType: imageDto.mediaType as ImageMediaType,
        bytes: bytes, width: width, height: height, originalDimensions: originalDimensions,
      },
    };
  }
  return {
    receiptId: receiptId,
    image: {
      attachmentId: attachmentId, mediaType: imageDto.mediaType as ImageMediaType,
      bytes: bytes, width: width, height: height,
    },
  };
}

export interface BinaryUploadTarget {
  /** Receiving Session identity; required by the route (400 when missing). */
  readonly sessionId: string;
  /** Optional display name; sanitized and URL-encoded when non-empty. */
  readonly name?: string;
  /** Send an image as a normalized prompt image; omit for a verbatim file. */
  readonly mediaType?: string;
}

/**
 * Build the document path plus query for the raw upload:
 * `/api/session/uploadFileBinary?sessionId=...&mediaType=...&name=...`.
 * Pure string only. The caller must POST the raw bytes with
 * `Content-Type: application/octet-stream`; this is NOT a JSON RPC path.
 * Query order is not significant to the Host (URLSearchParams.get).
 * Returns null when the session id is empty or a provided mediaType is not
 * one of the four accepted image types.
 */
export function buildBinaryUploadPath(target: BinaryUploadTarget): string | null {
  if (target === null || target === undefined || typeof target !== 'object') {
    return null;
  }
  if (typeof target.sessionId !== 'string' || target.sessionId.trim().length === 0
    || target.sessionId.length > 400) {
    return null;
  }
  let query: string = 'sessionId=' + encodeURIComponent(target.sessionId);
  if (target.mediaType !== undefined) {
    if (typeof target.mediaType !== 'string') {
      return null;
    }
    const mediaType: string = target.mediaType.toLowerCase();
    if (!isImageMediaType(mediaType)) {
      return null;
    }
    query += '&mediaType=' + encodeURIComponent(mediaType);
  }
  if (target.name !== undefined && typeof target.name === 'string') {
    const cleanName: string | undefined = attachmentDisplayName(target.name);
    if (cleanName !== undefined) {
      query += '&name=' + encodeURIComponent(cleanName);
    }
  }
  return FILE_UPLOAD_PATH + '?' + query;
}

export type UploadKind = 'file' | 'image';

export interface UploadOutcome {
  readonly ok: boolean;
  readonly kind: 'file' | 'image' | 'http-error' | 'business-error' | 'invalid-response';
  readonly status: number;
  /** Parsed `{receiptId,file}` on a successful file upload; otherwise null. */
  readonly file: FileUploadValueView | null;
  /** Parsed `{receiptId,image}` on a successful image upload; otherwise null. */
  readonly image: ImageUploadValueView | null;
  /** Sanitized RPC code or `http/<status>`; '' on success. */
  readonly code: string;
  /** Sanitized `details.reason`; '' when absent/not an attachment refusal. */
  readonly reason: string;
  /** Safe local copy, never the Host's raw error.message or response body. */
  readonly message: string;
}

/**
 * User-facing copy for a non-200 raw upload status. Server body text is never
 * included; these statuses come from http-route.ts / the gateway before the
 * route produces a JSON result. 302 is refused rather than followed.
 */
export function httpUploadStatusMessage(status: number): string {
  if (status === 400) {
    return '上传请求不完整（缺少 sessionId），请重新打开会话后再试。';
  }
  if (status === 401) {
    return '登录状态已失效，请重新连接 Host 后再试。';
  }
  if (status === 403) {
    return '当前连接无权上传附件，请重新配对或检查 Host 权限。';
  }
  if (status === 404) {
    return 'Host 未提供附件上传接口，请确认 Host 版本与文件上传模块已启用。';
  }
  if (status === 405) {
    return '上传接口只接受 POST 请求。';
  }
  if (status === 415) {
    return '上传请求的 Content-Type 必须为 application/octet-stream。';
  }
  if (status === 429) {
    return '操作过于频繁，请稍后再试。';
  }
  if (status >= 300 && status < 400) {
    return '上传被重定向，已拒绝继续（不会向其他地址发送凭据）。';
  }
  if (status >= 500 && status < 600) {
    return 'Host 暂时无法处理上传，请稍后重试。';
  }
  return `上传失败（HTTP ${status}），请稍后重试。`;
}

interface RawUploadEnvelope {
  readonly ok?: Object;
  readonly value?: Object;
  readonly error?: Object;
}

interface RawUploadError {
  readonly code?: Object;
  readonly message?: Object;
  readonly details?: Object;
}

function invalidUploadOutcome(status: number): UploadOutcome {
  return {
    ok: false,
    kind: 'invalid-response',
    status: status,
    file: null,
    image: null,
    code: '',
    reason: '',
    message: '上传响应格式异常，无法确认附件是否已保存，请重新上传。',
  };
}

/**
 * Strictly parse a raw binary upload HTTP response. Only HTTP 200 carries a
 * JSON envelope: `{ok:true,value:{receiptId,file}|{receiptId,image}}` or
 * `{ok:false,error:{code,message,details}}`. The expected kind must match the
 * request (mediaType query present -> image; absent -> file). Any other
 * status maps to safe status copy; `error.message` and the body are never
 * surfaced. Business refusals are mapped through describeAttachmentRpcFailure.
 */
export function parseBinaryUploadResponse(
  status: number,
  body: string,
  expected: UploadKind,
  limits?: ImageLimitsView | null,
): UploadOutcome {
  if (status !== 200) {
    return {
      ok: false,
      kind: 'http-error',
      status: status,
      file: null,
      image: null,
      code: 'http/' + String(status),
      reason: '',
      message: httpUploadStatusMessage(status),
    };
  }
  if (typeof body !== 'string' || body.length === 0) {
    return invalidUploadOutcome(status);
  }
  let decoded: Object | null = null;
  try {
    decoded = JSON.parse(body) as Object;
  } catch (error) {
    return invalidUploadOutcome(status);
  }
  if (!isRecord(decoded)) {
    return invalidUploadOutcome(status);
  }
  const envelope: RawUploadEnvelope = decoded as RawUploadEnvelope;
  if (typeof envelope.ok !== 'boolean') {
    return invalidUploadOutcome(status);
  }
  if (envelope.ok === true) {
    if (!isRecord(envelope.value)) {
      return invalidUploadOutcome(status);
    }
    if (expected === 'image') {
      const imageValue: ImageUploadValueView | null = parseImageUploadValue(envelope.value);
      if (imageValue === null) {
        return invalidUploadOutcome(status);
      }
      return {
        ok: true, kind: 'image', status: status, file: null, image: imageValue,
        code: '', reason: '', message: '',
      };
    }
    const fileValue: FileUploadValueView | null = parseFileUploadValue(envelope.value);
    if (fileValue === null) {
      return invalidUploadOutcome(status);
    }
    return {
      ok: true, kind: 'file', status: status, file: fileValue, image: null,
      code: '', reason: '', message: '',
    };
  }
  if (!isRecord(envelope.error)) {
    return invalidUploadOutcome(status);
  }
  const errorDto: RawUploadError = envelope.error as RawUploadError;
  if (typeof errorDto.code !== 'string' || (errorDto.code as string).length === 0
    || typeof errorDto.message !== 'string' || !isRecord(errorDto.details)) {
    return invalidUploadOutcome(status);
  }
  const failure: AttachmentFailureView = describeAttachmentRpcFailure(
    errorDto.code as string, errorDto.details as Object, limits,
  );
  return {
    ok: false, kind: 'business-error', status: status, file: null, image: null,
    code: failure.code, reason: failure.reason, message: failure.message,
  };
}

export interface AttachmentFailureView {
  /** True only for a reason/code with explicit product copy. */
  readonly known: boolean;
  /** Sanitized RPC error code. */
  readonly code: string;
  /** Sanitized `details.reason`; '' when absent or unsafe. */
  readonly reason: string;
  /** Safe Chinese banner copy; never contains the Host's error.message. */
  readonly message: string;
}

function safeReasonToken(reason: string): string {
  if (typeof reason !== 'string' || reason.length === 0 || reason.length > 80) {
    return '';
  }
  for (let index: number = 0; index < reason.length; index++) {
    const code: number = reason.charCodeAt(index);
    const isDigit: boolean = code >= 0x30 && code <= 0x39;
    const isUpper: boolean = code >= 0x41 && code <= 0x5a;
    const isLower: boolean = code >= 0x61 && code <= 0x7a;
    const isPunct: boolean = code === 0x5f || code === 0x2e || code === 0x3a || code === 0x2d
      || code === 0x2f;
    if (!isDigit && !isUpper && !isLower && !isPunct) {
      return '';
    }
  }
  return reason;
}

/** Read `details.reason` from a session/attachment-invalid error, or ''. */
export function attachmentInvalidReasonFromDetails(details: Object | null | undefined): string {
  if (!isRecord(details)) {
    return '';
  }
  const dto: RawDetailsShape = details as RawDetailsShape;
  return typeof dto.reason === 'string' ? dto.reason as string : '';
}

function failureView(
  known: boolean,
  code: string,
  reason: string,
  message: string,
): AttachmentFailureView {
  return { known: known, code: code, reason: reason, message: message };
}

/**
 * Map `session/attachment-invalid` (and subagent/attachment-invalid)
 * `details.reason` to safe Chinese copy. Reasons come from
 * dsh-attachment/src/error.ts:5-43 plus commands.ts / file-upload index.ts.
 * Unknown or malformed reasons never echo through unescaped: at most a
 * sanitized [A-Za-z0-9_./:-]{1,80} token is shown for a bug report.
 */
export function attachmentInvalidReasonView(
  reason: string,
  limits?: ImageLimitsView | null,
): AttachmentFailureView {
  const token: string = safeReasonToken(reason);
  const withLimits: boolean = limits !== null && limits !== undefined;
  if (token === 'MODEL_DOES_NOT_SUPPORT_IMAGES') {
    return failureView(true, 'session/attachment-invalid', token,
      '当前模型不支持图片，请切换到支持图片的模型，或移除图片后重试。');
  }
  if (token === 'FILE_NOT_STAGED') {
    return failureView(true, 'session/attachment-invalid', token,
      '附件尚未上传完成或已失效，请重新添加附件并等待上传完成后再发送。');
  }
  if (token === 'IMAGE_TOO_MANY_PIXELS') {
    return failureView(true, 'session/attachment-invalid', token,
      withLimits
        ? `图片像素总数不能超过 ${(limits as ImageLimitsView).maxImagePixels}，请压缩图片后重试。`
        : '图片像素总数超过 Host 限制，请压缩图片后重试。');
  }
  if (token === 'IMAGE_DIMENSION_TOO_LARGE') {
    return failureView(true, 'session/attachment-invalid', token,
      withLimits
        ? `图片宽高不能超过 ${(limits as ImageLimitsView).maxImageDimension}px，请缩小图片后重试。`
        : '图片宽高超过 Host 限制，请缩小图片后重试。');
  }
  if (token === 'INVALID_IMAGE' || token === 'IMAGE_TYPE_MISMATCH') {
    return failureView(true, 'session/attachment-invalid', token,
      '图片内容无效或与声明的格式不一致，请重新选择可正常打开的 PNG、JPG、WebP 或 GIF 图片。');
  }
  if (token === 'UNSUPPORTED_IMAGE_TYPE') {
    const types: ImageMediaType[] = withLimits && (limits as ImageLimitsView).mediaTypes.length > 0
      ? (limits as ImageLimitsView).mediaTypes : IMAGE_MEDIA_TYPES;
    return failureView(true, 'session/attachment-invalid', token,
      `当前 Host 不支持该图片格式，仅支持 ${imageMediaTypesLabel(types)} 图片。`);
  }
  if (token === 'TOO_MANY_IMAGES') {
    return failureView(true, 'session/attachment-invalid', token,
      withLimits
        ? `一条消息最多 ${(limits as ImageLimitsView).maxImagesPerMessage} 张图片，请移除部分图片后重试。`
        : '图片数量超过 Host 限制，请移除部分图片后重试。');
  }
  if (token === 'IMAGE_TOO_LARGE') {
    return failureView(true, 'session/attachment-invalid', token,
      withLimits
        ? `单张图片不能超过 ${imageSizeText((limits as ImageLimitsView).maxImageBytes)}，请压缩或更换图片。`
        : '单张图片超过 Host 限制，请压缩或更换图片。');
  }
  if (token === 'IMAGES_TOO_LARGE') {
    return failureView(true, 'session/attachment-invalid', token,
      withLimits
        ? `一条消息的图片总大小不能超过 ${imageSizeText((limits as ImageLimitsView).maxMessageImageBytes)}，请移除部分图片后重试。`
        : '一条消息的图片总大小超过 Host 限制，请移除部分图片后重试。');
  }
  if (token === 'INVALID_IMAGE_BASE64' || token === 'INVALID_FILE_BASE64') {
    return failureView(true, 'session/attachment-invalid', token,
      '附件数据不是有效的 base64 编码，请重新选择附件后再试。');
  }
  if (token === 'ATTACHMENT_FILES_UNSUPPORTED') {
    return failureView(true, 'session/attachment-invalid', token,
      '当前 Host 不支持普通文件附件，请只发送图片或更换 Host 配置。');
  }
  if (token === 'ATTACHMENT_WRITE_FAILED') {
    return failureView(true, 'session/attachment-invalid', token,
      'Host 无法保存附件，请检查 Host 存储后重试。');
  }
  if (token === 'ATTACHMENT_CORRUPT') {
    return failureView(true, 'session/attachment-invalid', token,
      '附件数据已损坏或校验失败，请重新添加附件后再试。');
  }
  if (token === 'INVALID_ATTACHMENT_REF') {
    return failureView(true, 'session/attachment-invalid', token,
      '附件引用无效，请重新添加附件后再试。');
  }
  if (token === 'ATTACHMENT_NOT_FOUND') {
    return failureView(true, 'session/attachment-invalid', token,
      'Host 找不到该附件，请重新添加附件后再试。');
  }
  if (token === 'ATTACHMENT_READ_FAILED') {
    return failureView(true, 'session/attachment-invalid', token,
      'Host 无法读取该附件，请重新添加附件后再试。');
  }
  if (token === 'ATTACHMENT_PROJECTION_UNSUPPORTED') {
    return failureView(true, 'session/attachment-invalid', token,
      'Host 无法读取附件信息，请升级 Host 或重新添加附件后再试。');
  }
  if (token === 'IMAGE_REQUEST_TOO_LARGE') {
    return failureView(true, 'session/attachment-invalid', token,
      '图片超过模型请求的大小限制，请压缩或缩小图片后重试。');
  }
  if (token === 'SUBAGENT_FILE_UNSUPPORTED') {
    return failureView(true, 'session/attachment-invalid', token,
      '子会话不支持附件上传，请在普通会话中发送。');
  }
  if (token === 'QUEUE_EDIT_NON_TEXT') {
    return failureView(true, 'session/attachment-invalid', token,
      '排队消息的编辑只支持文本，不能加入图片或文件。');
  }
  const shown: string = token.length > 0 ? token : '未知原因';
  return failureView(false, 'session/attachment-invalid', token,
    `附件发送失败（${shown}），请重新添加附件后再试。`);
}

/** Convenience wrapper around attachmentInvalidReasonView(reason, limits).message. */
export function attachmentInvalidReasonText(reason: string, limits?: ImageLimitsView | null): string {
  return attachmentInvalidReasonView(reason, limits).message;
}

/**
 * Map a Typert business failure (code + details) from upload or prompt to
 * safe copy. Never uses error.message. Unknown codes keep only a sanitized
 * token. Attachment codes delegate to attachmentInvalidReasonView.
 */
export function describeAttachmentRpcFailure(
  code: string,
  details: Object | null | undefined,
  limits?: ImageLimitsView | null,
): AttachmentFailureView {
  const rawCode: string = typeof code === 'string' ? code : '';
  const codeToken: string = safeReasonToken(rawCode);
  if (rawCode === 'session/attachment-invalid' || rawCode === 'subagent/attachment-invalid') {
    const reason: string = attachmentInvalidReasonFromDetails(details);
    const view: AttachmentFailureView = attachmentInvalidReasonView(reason, limits);
    const shownCode: string = rawCode === 'subagent/attachment-invalid'
      ? 'subagent/attachment-invalid' : 'session/attachment-invalid';
    return failureView(view.known, shownCode, view.reason, view.message);
  }
  if (rawCode === 'session/not-found') {
    return failureView(true, rawCode, '',
      '会话不存在或已结束，请重新打开会话后再试。');
  }
  if (rawCode === 'gateway/bad-request') {
    return failureView(true, rawCode, '',
      '请求内容无效，请检查后重试。');
  }
  if (rawCode === 'gateway/internal') {
    return failureView(true, rawCode, '',
      'Host 内部错误，操作未完成，请稍后重试。');
  }
  if (rawCode === 'session/agent-busy') {
    return failureView(true, rawCode, '',
      '会话当前无法接收该输入，请稍后重试。');
  }
  if (rawCode === 'session/invalid-time-zone') {
    return failureView(true, rawCode, '',
      '客户端时区无效，请刷新后重试。');
  }
  const shown: string = codeToken.length > 0 ? codeToken : '未知错误';
  return failureView(false, codeToken, '',
    `操作失败（${shown}），请稍后重试。`);
}

// ---------------------------------------------------------------------------
// Optional draft/receipt reducer.
//
// Receipt semantics verified in RC3:
//   - A receipt is minted per completed upload for one Agent scope and is
//     looked up only in that Session (file-upload index.ts:137-139,246-256).
//   - A prompt binds its distinct receipts; once the accepted prompt's
//     user/message is observed (or its queue item is removed) the receipts
//     are retired (index.ts:225-232,284-302,379-395; commands.ts:398,
//     529-538). Reusing a retired receipt therefore fails FILE_NOT_STAGED,
//     while reusing it before retirement could attach the same image twice.
//   - A refused admission before commit leaves the receipt staged
//     (bindPrompt rolls back), so a definitive business failure may keep the
//     draft and its receipt for an explicit retry.
//   - A transport timeout is uncertain: keep the draft, lock further sends
//     until the caller reconciles user/message.rpcId, and never auto-retry.
// This reducer never starts uploads or sends; callers invoke it explicitly.
// ---------------------------------------------------------------------------

export type AttachmentDraftKind = 'file' | 'image';

export type AttachmentDraftStatus =
  | 'uploading'
  | 'ready'
  | 'sending'
  | 'upload-failed'
  | 'send-failed'
  | 'uncertain';

export interface AttachmentDraft {
  readonly id: string;
  readonly sessionId: string;
  readonly kind: AttachmentDraftKind;
  readonly name: string;
  /** Image media type; '' for a file draft. */
  readonly mediaType: string;
  /** Decoded local bytes (the upload's encodedBytes for an image). */
  readonly bytes: number;
  /** Host ref bytes after normalization (0 until ready). */
  readonly storedBytes: number;
  /** '' until the upload completes; kept for an explicit retry after rejection. */
  readonly receiptId: string;
  readonly status: AttachmentDraftStatus;
  readonly reason: string;
  readonly message: string;
}

export interface AttachmentDraftState {
  readonly drafts: AttachmentDraft[];
  /**
   * Receipts that must never be used again: accepted-prompt receipts and
   * locally removed ready/sending drafts. Bounded to the newest 64 tokens.
   */
  readonly retiredReceipts: string[];
}

export interface AddAttachmentDraftInput {
  readonly id: string;
  readonly sessionId: string;
  readonly kind: AttachmentDraftKind;
  readonly name: string;
  readonly mediaType: string;
  readonly bytes: number;
}

export interface AttachmentUploadReadyInput {
  readonly receiptId: string;
  readonly storedBytes: number;
  /** Host-sanitized display name, when the response carried one. */
  readonly name?: string;
  /** Host-verified image media type, when the response carried one. */
  readonly mediaType?: string;
}

const MAX_RETIRED_RECEIPTS: number = 64;

export function emptyAttachmentDraftState(): AttachmentDraftState {
  return { drafts: [], retiredReceipts: [] };
}

export function findAttachmentDraft(state: AttachmentDraftState, id: string): AttachmentDraft | null {
  for (let index: number = 0; index < state.drafts.length; index++) {
    if (state.drafts[index].id === id) {
      return state.drafts[index];
    }
  }
  return null;
}

export function isReceiptRetired(state: AttachmentDraftState, receiptId: string): boolean {
  return state.retiredReceipts.indexOf(receiptId) >= 0;
}

function safeDraftId(value: string): boolean {
  return typeof value === 'string' && value.length > 0 && value.length <= 160;
}

function replaceDraft(state: AttachmentDraftState, next: AttachmentDraft): AttachmentDraftState {
  const drafts: AttachmentDraft[] = state.drafts.slice();
  for (let index: number = 0; index < drafts.length; index++) {
    if (drafts[index].id === next.id) {
      drafts[index] = next;
      return { drafts: drafts, retiredReceipts: state.retiredReceipts.slice() };
    }
  }
  return { drafts: state.drafts.slice(), retiredReceipts: state.retiredReceipts.slice() };
}

function withRetiredReceipt(state: AttachmentDraftState, receiptId: string): string[] {
  if (receiptId.length === 0 || state.retiredReceipts.indexOf(receiptId) >= 0) {
    return state.retiredReceipts.slice();
  }
  const retired: string[] = state.retiredReceipts.slice();
  retired.push(receiptId);
  while (retired.length > MAX_RETIRED_RECEIPTS) {
    retired.shift();
  }
  return retired;
}

/**
 * Add one draft before its upload starts. Duplicate ids, empty ids/sessions,
 * a negative/non-integer size, or an image without an accepted media type
 * are ignored (state returned unchanged).
 */
export function addUploadingDraft(
  state: AttachmentDraftState,
  input: AddAttachmentDraftInput,
): AttachmentDraftState {
  if (!safeDraftId(input.id) || findAttachmentDraft(state, input.id) !== null) {
    return state;
  }
  if (typeof input.sessionId !== 'string' || input.sessionId.trim().length === 0) {
    return state;
  }
  if (input.kind !== 'file' && input.kind !== 'image') {
    return state;
  }
  if (typeof input.bytes !== 'number' || !Number.isSafeInteger(input.bytes) || input.bytes < 0) {
    return state;
  }
  if (input.kind === 'image' && (typeof input.mediaType !== 'string' || !isImageMediaType(input.mediaType))) {
    return state;
  }
  const name: string = attachmentDisplayName(input.name) ?? '';
  const draft: AttachmentDraft = {
    id: input.id,
    sessionId: input.sessionId,
    kind: input.kind,
    name: name,
    mediaType: input.kind === 'image' ? input.mediaType : '',
    bytes: input.bytes,
    storedBytes: 0,
    receiptId: '',
    status: 'uploading',
    reason: '',
    message: '',
  };
  const drafts: AttachmentDraft[] = state.drafts.slice();
  drafts.push(draft);
  return { drafts: drafts, retiredReceipts: state.retiredReceipts.slice() };
}

/**
 * Mark one uploading draft ready with the parsed `{receiptId,file|image}`.
 * Ignored unless the draft is still uploading (stale upload callbacks cannot
 * overwrite a newer state), the receipt is a safe token, is not retired, and
 * is not already held by any draft. Never reuses a receipt across drafts.
 */
export function markDraftUploadReady(
  state: AttachmentDraftState,
  id: string,
  upload: AttachmentUploadReadyInput,
): AttachmentDraftState {
  const draft: AttachmentDraft | null = findAttachmentDraft(state, id);
  if (draft === null || draft.status !== 'uploading') {
    return state;
  }
  if (!isSafeReceiptId(upload.receiptId) || isReceiptRetired(state, upload.receiptId)) {
    return state;
  }
  if (typeof upload.storedBytes !== 'number' || !Number.isSafeInteger(upload.storedBytes)
    || upload.storedBytes < 0) {
    return state;
  }
  for (let index: number = 0; index < state.drafts.length; index++) {
    if (state.drafts[index].receiptId === upload.receiptId) {
      return state;
    }
  }
  let mediaType: string = draft.mediaType;
  if (draft.kind === 'image' && upload.mediaType !== undefined) {
    if (typeof upload.mediaType !== 'string' || !isImageMediaType(upload.mediaType)) {
      return state;
    }
    mediaType = upload.mediaType;
  }
  const name: string = upload.name !== undefined && typeof upload.name === 'string'
    ? upload.name : draft.name;
  const next: AttachmentDraft = {
    id: draft.id, sessionId: draft.sessionId, kind: draft.kind, name: name,
    mediaType: mediaType, bytes: draft.bytes, storedBytes: upload.storedBytes,
    receiptId: upload.receiptId, status: 'ready', reason: '', message: '',
  };
  return replaceDraft(state, next);
}

/** Mark one uploading draft's upload as failed; the draft is retained for an explicit retry. */
export function markDraftUploadFailed(
  state: AttachmentDraftState,
  id: string,
  reason: string,
  message: string,
): AttachmentDraftState {
  const draft: AttachmentDraft | null = findAttachmentDraft(state, id);
  if (draft === null || draft.status !== 'uploading') {
    return state;
  }
  const next: AttachmentDraft = {
    id: draft.id, sessionId: draft.sessionId, kind: draft.kind, name: draft.name,
    mediaType: draft.mediaType, bytes: draft.bytes, storedBytes: 0, receiptId: '',
    status: 'upload-failed', reason: reason, message: message,
  };
  return replaceDraft(state, next);
}

/**
 * Stop every draft that is still uploading without inventing a receipt or a
 * success. Used when authentication is lost while several uploads are in
 * flight: the caller cancels their handles first, then this puts every still-
 * uploading draft into the explicit, retryable upload-failed state. The
 * caller keeps the original local bytes so the normal 重新上传 control can
 * start a fresh request after re-authentication. Ready/sending/failed drafts
 * and retired receipts are untouched.
 */
export function markAllUploadingDraftsFailed(
  state: AttachmentDraftState,
  reason: string,
  message: string,
): AttachmentDraftState {
  const drafts: AttachmentDraft[] = state.drafts.slice();
  let changed: boolean = false;
  for (let index: number = 0; index < drafts.length; index++) {
    const draft: AttachmentDraft = drafts[index];
    if (draft.status !== 'uploading') {
      continue;
    }
    changed = true;
    drafts[index] = {
      id: draft.id, sessionId: draft.sessionId, kind: draft.kind, name: draft.name,
      mediaType: draft.mediaType, bytes: draft.bytes, storedBytes: 0, receiptId: '',
      status: 'upload-failed', reason: reason, message: message,
    };
  }
  if (!changed) {
    return state;
  }
  return { drafts: drafts, retiredReceipts: state.retiredReceipts.slice() };
}

/**
 * Remove one draft. A ready/sending draft's receipt is retired first so a
 * stale copy of the draft cannot attach it to another prompt later. Removing
 * an uploading draft only forgets it (the caller must abort its transport
 * and ignore any late result). Never mutates the previous state.
 */
export function removeAttachmentDraft(state: AttachmentDraftState, id: string): AttachmentDraftState {
  const draft: AttachmentDraft | null = findAttachmentDraft(state, id);
  if (draft === null) {
    return state;
  }
  const drafts: AttachmentDraft[] = [];
  for (let index: number = 0; index < state.drafts.length; index++) {
    if (state.drafts[index].id !== id) {
      drafts.push(state.drafts[index]);
    }
  }
  const retired: string[] = (draft.receiptId.length > 0)
    ? withRetiredReceipt(state, draft.receiptId) : state.retiredReceipts.slice();
  return { drafts: drafts, retiredReceipts: retired };
}

/**
 * Explicit retry of a failed upload: only 'upload-failed' becomes 'uploading'
 * again. The caller must start exactly one new upload for it; nothing here
 * retries automatically. Drafts with other statuses are unchanged.
 */
export function resetUploadFailedDraft(state: AttachmentDraftState, id: string): AttachmentDraftState {
  const draft: AttachmentDraft | null = findAttachmentDraft(state, id);
  if (draft === null || draft.status !== 'upload-failed') {
    return state;
  }
  return replaceDraft(state, {
    id: draft.id, sessionId: draft.sessionId, kind: draft.kind, name: draft.name,
    mediaType: draft.mediaType, bytes: draft.bytes, storedBytes: 0, receiptId: '',
    status: 'uploading', reason: '', message: '',
  });
}

function draftIdsAcceptable(state: AttachmentDraftState, ids: string[]): boolean {
  if (ids.length === 0) {
    return false;
  }
  for (let index: number = 0; index < ids.length; index++) {
    const id: string = ids[index];
    if (!safeDraftId(id) || ids.indexOf(id) !== index) {
      return false;
    }
    if (findAttachmentDraft(state, id) === null) {
      return false;
    }
  }
  return true;
}

/**
 * Whether an explicit send may start for these exact ordered draft ids:
 * every id exists once, belongs to this Session, is ready with a non-empty
 * receipt that is neither retired nor shared, and all are ready together.
 */
export function canBeginSendingDrafts(
  state: AttachmentDraftState,
  sessionId: string,
  ids: string[],
): boolean {
  if (!draftIdsAcceptable(state, ids)) {
    return false;
  }
  const seenReceipts: string[] = [];
  for (let index: number = 0; index < ids.length; index++) {
    const draft: AttachmentDraft | null = findAttachmentDraft(state, ids[index]);
    if (draft === null || draft.status !== 'ready' || draft.sessionId !== sessionId) {
      return false;
    }
    if (!isSafeReceiptId(draft.receiptId) || isReceiptRetired(state, draft.receiptId)
      || seenReceipts.indexOf(draft.receiptId) >= 0) {
      return false;
    }
    seenReceipts.push(draft.receiptId);
  }
  return true;
}

/**
 * All-or-nothing transition ready -> sending for the ordered ids. Returns the
 * state unchanged when canBeginSendingDrafts is false, so a partially ready
 * selection can never be submitted.
 */
export function beginSendingDrafts(
  state: AttachmentDraftState,
  sessionId: string,
  ids: string[],
): AttachmentDraftState {
  if (!canBeginSendingDrafts(state, sessionId, ids)) {
    return state;
  }
  const drafts: AttachmentDraft[] = state.drafts.slice();
  for (let index: number = 0; index < drafts.length; index++) {
    const draft: AttachmentDraft = drafts[index];
    if (ids.indexOf(draft.id) < 0) {
      continue;
    }
    drafts[index] = {
      id: draft.id, sessionId: draft.sessionId, kind: draft.kind, name: draft.name,
      mediaType: draft.mediaType, bytes: draft.bytes, storedBytes: draft.storedBytes,
      receiptId: draft.receiptId, status: 'sending', reason: '', message: '',
    };
  }
  return { drafts: drafts, retiredReceipts: state.retiredReceipts.slice() };
}

/**
 * Build the ordered receipt prompt parts for a send and refuse any state a
 * send must not use. Unlike canBeginSendingDrafts this also accepts drafts
 * already in 'sending' (so content may be built after the transition).
 * Returns null when any id is missing, duplicated, from another Session,
 * not ready/sending, empty, retired, or shared.
 */
export function buildReceiptContentParts(
  state: AttachmentDraftState,
  sessionId: string,
  ids: string[],
): PromptFilePart[] | null {
  if (!draftIdsAcceptable(state, ids)) {
    return null;
  }
  const parts: PromptFilePart[] = [];
  const seenReceipts: string[] = [];
  for (let index: number = 0; index < ids.length; index++) {
    const draft: AttachmentDraft | null = findAttachmentDraft(state, ids[index]);
    if (draft === null || draft.sessionId !== sessionId
      || (draft.status !== 'ready' && draft.status !== 'sending')) {
      return null;
    }
    if (!isSafeReceiptId(draft.receiptId) || isReceiptRetired(state, draft.receiptId)
      || seenReceipts.indexOf(draft.receiptId) >= 0) {
      return null;
    }
    seenReceipts.push(draft.receiptId);
    parts.push({ type: 'file', receiptId: draft.receiptId });
  }
  return parts;
}

/**
 * A prompt was accepted (Host returned accepted:true, or its user/message
 * echo with the same rpcId was observed): remove the drafts currently
 * 'sending', 'uncertain' or 'send-failed' among ids and retire their
 * receipts. Ready or upload-failed drafts are untouched. `send-failed` is
 * included because a definite business failure can (rarely) still be
 * followed by the persisted echo; only the caller's rpcId+attempt match may
 * promote that state. Callers clear the text draft only with the same
 * acceptance signal; this is also the reconciliation step after an
 * uncertain outcome once the echo proves acceptance.
 */
export function settleDraftsAccepted(
  state: AttachmentDraftState,
  ids: string[],
): AttachmentDraftState {
  const drafts: AttachmentDraft[] = [];
  let retired: string[] = state.retiredReceipts.slice();
  let changed: boolean = false;
  for (let index: number = 0; index < state.drafts.length; index++) {
    const draft: AttachmentDraft = state.drafts[index];
    if (ids.indexOf(draft.id) >= 0 && (draft.status === 'sending' || draft.status === 'uncertain'
      || draft.status === 'send-failed')) {
      changed = true;
      retired = withRetiredReceipt(
        { drafts: state.drafts, retiredReceipts: retired }, draft.receiptId,
      );
      continue;
    }
    drafts.push(draft);
  }
  if (!changed) {
    return state;
  }
  return { drafts: drafts, retiredReceipts: retired };
}

/**
 * A prompt was definitively rejected before acceptance: keep the drafts and
 * their receipts for an explicit retry, status 'send-failed', with the safe
 * mapped message. FILE_NOT_STAGED proves the receipt unusable, so that
 * receipt is dropped (the attachment must be re-added).
 */
export function settleDraftsRejected(
  state: AttachmentDraftState,
  ids: string[],
  reason: string,
  message: string,
): AttachmentDraftState {
  const drafts: AttachmentDraft[] = state.drafts.slice();
  let retired: string[] = state.retiredReceipts.slice();
  let changed: boolean = false;
  for (let index: number = 0; index < drafts.length; index++) {
    const draft: AttachmentDraft = drafts[index];
    if (ids.indexOf(draft.id) < 0 || draft.status !== 'sending') {
      continue;
    }
    changed = true;
    const receiptUnusable: boolean = reason === 'FILE_NOT_STAGED';
    if (receiptUnusable) {
      retired = withRetiredReceipt(
        { drafts: state.drafts, retiredReceipts: retired }, draft.receiptId,
      );
    }
    drafts[index] = {
      id: draft.id, sessionId: draft.sessionId, kind: draft.kind, name: draft.name,
      mediaType: draft.mediaType, bytes: draft.bytes,
      storedBytes: receiptUnusable ? 0 : draft.storedBytes,
      receiptId: receiptUnusable ? '' : draft.receiptId,
      status: 'send-failed', reason: reason, message: message,
    };
  }
  if (!changed) {
    return state;
  }
  return { drafts: drafts, retiredReceipts: retired };
}

/**
 * A prompt outcome is uncertain (transport/timeout/protocol after dispatch):
 * keep drafts and receipts, status 'uncertain'. Do not auto-resend. The
 * caller must reconcile the original requestId against user/message.rpcId;
 * if accepted, settleDraftsAccepted retires these uncertain drafts, while
 * removeAttachmentDraft retires one if the user gives up on it.
 */
export function settleDraftsUncertain(
  state: AttachmentDraftState,
  ids: string[],
  message: string,
): AttachmentDraftState {
  const drafts: AttachmentDraft[] = state.drafts.slice();
  let changed: boolean = false;
  for (let index: number = 0; index < drafts.length; index++) {
    const draft: AttachmentDraft = drafts[index];
    if (ids.indexOf(draft.id) < 0 || draft.status !== 'sending') {
      continue;
    }
    changed = true;
    drafts[index] = {
      id: draft.id, sessionId: draft.sessionId, kind: draft.kind, name: draft.name,
      mediaType: draft.mediaType, bytes: draft.bytes, storedBytes: draft.storedBytes,
      receiptId: draft.receiptId, status: 'uncertain', reason: '', message: message,
    };
  }
  if (!changed) {
    return state;
  }
  return { drafts: drafts, retiredReceipts: state.retiredReceipts.slice() };
}

/**
 * Explicit retry after a definitive business rejection: 'send-failed' with a
 * still-usable (non-empty, non-retired) receipt returns to 'ready'. Never
 * applies to 'uncertain' (must reconcile first) and never starts a request.
 */
export function resetRejectedDrafts(
  state: AttachmentDraftState,
  ids: string[],
): AttachmentDraftState {
  const drafts: AttachmentDraft[] = state.drafts.slice();
  let changed: boolean = false;
  for (let index: number = 0; index < drafts.length; index++) {
    const draft: AttachmentDraft = drafts[index];
    if (ids.indexOf(draft.id) < 0 || draft.status !== 'send-failed') {
      continue;
    }
    if (!isSafeReceiptId(draft.receiptId) || isReceiptRetired(state, draft.receiptId)) {
      continue;
    }
    changed = true;
    drafts[index] = {
      id: draft.id, sessionId: draft.sessionId, kind: draft.kind, name: draft.name,
      mediaType: draft.mediaType, bytes: draft.bytes, storedBytes: draft.storedBytes,
      receiptId: draft.receiptId, status: 'ready', reason: '', message: '',
    };
  }
  if (!changed) {
    return state;
  }
  return { drafts: drafts, retiredReceipts: state.retiredReceipts.slice() };
}
