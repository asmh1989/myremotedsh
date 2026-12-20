import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FILE_UPLOAD_BASE_TIMEOUT_MS,
  FILE_UPLOAD_CONTENT_TYPE,
  FILE_UPLOAD_MAX_TIMEOUT_MS,
  FILE_UPLOAD_METHOD,
  FILE_UPLOAD_PATH,
  FILE_UPLOAD_PER_MIB_TIMEOUT_MS,
  FILE_UPLOAD_ROUTE,
  HOST_DEFAULT_IMAGE_LIMITS,
  IMAGE_MEDIA_TYPES,
  addUploadingDraft,
  attachmentDisplayName,
  attachmentNameFromUri,
  attachmentInvalidReasonFromDetails,
  attachmentInvalidReasonText,
  attachmentInvalidReasonView,
  base64DecodedBytes,
  beginSendingDrafts,
  buildAttachmentFromBase64,
  buildBinaryUploadPath,
  buildFileUploadArgs,
  buildPromptArgsWithContent,
  buildPromptContentParts,
  buildReceiptContentPart,
  buildReceiptContentParts,
  canBeginSendingDrafts,
  describeAttachmentRpcFailure,
  emptyAttachmentDraftState,
  fileUploadTimeoutMs,
  findAttachmentDraft,
  httpUploadStatusMessage,
  imageLimitsSummary,
  imageMediaTypeForName,
  imageSizeText,
  isCanonicalBase64,
  isPromptContentSubmittable,
  isReceiptRetired,
  isSafeReceiptId,
  markAllUploadingDraftsFailed,
  markDraftUploadFailed,
  markDraftUploadReady,
  maxUploadImageBytes,
  parseBinaryUploadResponse,
  parseFileUploadValue,
  parseImageLimits,
  parseImageLimitsProjection,
  parseImageUploadValue,
  removeAttachmentDraft,
  resetRejectedDrafts,
  resetUploadFailedDraft,
  sniffImageMediaType,
  settleDraftsAccepted,
  settleDraftsRejected,
  settleDraftsUncertain,
  validateFileCandidate,
  validateImageBatch,
  validateImageCandidate,
  validateKnownImageDimensions,
} from '../../app/entry/src/main/ets/core/composer/composer-attachments.ts';
import type {
  AttachmentDraft,
  AttachmentDraftState,
  ImageLimitsView,
  PromptContentPart,
  PromptFilePart,
  PromptImagePart,
} from '../../app/entry/src/main/ets/core/composer/composer-attachments.ts';
import { buildPromptArgs } from '../../app/entry/src/main/ets/core/composer/composer.ts';

const MB = 1024 * 1024;

function defaults(): ImageLimitsView {
  return {
    maxImageBytes: HOST_DEFAULT_IMAGE_LIMITS.maxImageBytes,
    maxImagesPerMessage: HOST_DEFAULT_IMAGE_LIMITS.maxImagesPerMessage,
    maxMessageImageBytes: HOST_DEFAULT_IMAGE_LIMITS.maxMessageImageBytes,
    maxImagePixels: HOST_DEFAULT_IMAGE_LIMITS.maxImagePixels,
    maxImageDimension: HOST_DEFAULT_IMAGE_LIMITS.maxImageDimension,
    mediaTypes: HOST_DEFAULT_IMAGE_LIMITS.mediaTypes.slice(),
  };
}

function smallLimits(overrides: Partial<ImageLimitsView> = {}): ImageLimitsView {
  return {
    maxImageBytes: 64,
    maxImagesPerMessage: 2,
    maxMessageImageBytes: 100,
    maxImagePixels: 1000,
    maxImageDimension: 100,
    mediaTypes: ['image/png', 'image/jpeg'],
    ...overrides,
  };
}

function rawLimits(): Record<string, Object> {
  return {
    maxImageBytes: 50 * MB,
    maxImagesPerMessage: 20,
    maxMessageImageBytes: 200 * MB,
    maxImagePixels: 64000000,
    maxImageDimension: 65535,
    mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
  };
}

const FILE_REF = {
  attachmentId: 'sha256:' + 'a'.repeat(64),
  name: 'notes.txt',
  bytes: 1234,
};

const IMAGE_REF = {
  attachmentId: 'sha256:' + 'b'.repeat(64),
  mediaType: 'image/png',
  bytes: 4321,
  width: 640,
  height: 480,
};

const FILE_VALUE = { receiptId: 'receipt-file-1', file: FILE_REF };
const IMAGE_VALUE = { receiptId: 'receipt-image-1', image: IMAGE_REF };

function expectInvalid(reason: string, check: { ok: boolean; reason: string }): void {
  assert.equal(check.ok, false, 'expected a refusal for ' + reason);
  assert.equal(check.reason, reason);
}

// ---------------------------------------------------------------------------
// 1. imageLimits parsing / summary
// ---------------------------------------------------------------------------

test('parseImageLimitsProjection reads the real session/projections values.imageLimits', () => {
  const parsed = parseImageLimitsProjection({
    kind: 'sequenced',
    asOfSeq: 42,
    values: { imageLimits: rawLimits(), other: 'ignored' },
  });
  assert.deepEqual(parsed, {
    maxImageBytes: 50 * MB,
    maxImagesPerMessage: 20,
    maxMessageImageBytes: 200 * MB,
    maxImagePixels: 64000000,
    maxImageDimension: 65535,
    mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
  });
});

test('parseImageLimits keeps deployment-specific values instead of substituting defaults', () => {
  const parsed = parseImageLimits({
    maxImageBytes: 1234,
    maxImagesPerMessage: 3,
    maxMessageImageBytes: 4321,
    maxImagePixels: 999,
    maxImageDimension: 77,
    mediaTypes: ['image/webp'],
  });
  assert.deepEqual(parsed, {
    maxImageBytes: 1234,
    maxImagesPerMessage: 3,
    maxMessageImageBytes: 4321,
    maxImagePixels: 999,
    maxImageDimension: 77,
    mediaTypes: ['image/webp'],
  });
});

test('parseImageLimits rejects missing and malformed limits rather than inventing unlimited ones', () => {
  const malformed: Array<Object | null | undefined> = [
    null, undefined, {}, [], 'image/png', 5,
    { ...rawLimits(), maxImageBytes: undefined },
    { ...rawLimits(), maxImageBytes: 0 },
    { ...rawLimits(), maxImageBytes: -1 },
    { ...rawLimits(), maxImageBytes: 1.5 },
    { ...rawLimits(), maxImageBytes: '50MB' },
    { ...rawLimits(), maxImageBytes: NaN },
    { ...rawLimits(), maxImageBytes: Infinity },
    { ...rawLimits(), maxImageBytes: Number.MAX_SAFE_INTEGER + 1 },
    { ...rawLimits(), maxImagesPerMessage: 0 },
    { ...rawLimits(), maxMessageImageBytes: null },
    { ...rawLimits(), maxImagePixels: -5 },
    { ...rawLimits(), maxImageDimension: 1.2 },
    { ...rawLimits(), mediaTypes: null },
    { ...rawLimits(), mediaTypes: 'image/png' },
    { ...rawLimits(), mediaTypes: [] },
    { ...rawLimits(), mediaTypes: ['image/avif', 'image/heic'] },
    { ...rawLimits(), mediaTypes: ['image/png', 7] },
    { ...rawLimits(), mediaTypes: [null] },
    { ...rawLimits(), mediaTypes: { 0: 'image/png' } },
  ];
  for (const raw of malformed) {
    assert.equal(parseImageLimits(raw), null);
  }
  assert.equal(parseImageLimitsProjection(null), null);
  assert.equal(parseImageLimitsProjection({}), null);
  assert.equal(parseImageLimitsProjection({ values: null }), null);
  assert.equal(parseImageLimitsProjection({ values: {} }), null);
  assert.equal(parseImageLimitsProjection({ values: { imageLimits: null } }), null);
  assert.deepEqual(parseImageLimitsProjection({ values: { imageLimits: rawLimits() } }), parseImageLimits(rawLimits()));
});

test('parseImageLimits drops unknown future media types but keeps recognised, de-duplicated order', () => {
  const parsed = parseImageLimits({
    ...rawLimits(),
    mediaTypes: ['image/avif', 'image/webp', 'image/png', 'image/webp', 'IMAGE/GIF'],
  });
  assert.ok(parsed);
  assert.deepEqual(parsed.mediaTypes, ['image/webp', 'image/png']);
});

test('imageLimitsSummary and imageSizeText describe limits and report unknown without saying unlimited', () => {
  assert.equal(imageSizeText(50 * MB), '50MB');
  assert.equal(imageSizeText(200 * MB), '200MB');
  assert.equal(imageSizeText(2.5 * MB), '2.5MB');
  assert.equal(imageSizeText(MB), '1MB');
  assert.equal(imageSizeText(0), '0MB');
  const summary = imageLimitsSummary(defaults());
  for (const piece of ['最多 20 张图片', '50MB', '200MB', '64000000 像素', '65535px', 'PNG、JPG、WebP、GIF']) {
    assert.ok(summary.includes(piece), 'summary has ' + piece + ': ' + summary);
  }
  const unknown = imageLimitsSummary(null);
  assert.ok(unknown.includes('暂不可用'));
  assert.ok(unknown.includes('Host'));
  assert.equal(unknown.includes('不限'), false);
  assert.equal(unknown.includes('无限'), false);
  assert.ok(imageLimitsSummary(smallLimits()).includes('最多 2 张图片'));
  assert.equal(maxUploadImageBytes(defaults()), 50 * MB);
  assert.equal(maxUploadImageBytes({
    ...defaults(), maxImageBytes: 500, maxMessageImageBytes: 100,
  }), 100);
});

test('HOST_DEFAULT_IMAGE_LIMITS matches RC3 defaults and is an explicit fallback, not a parsed value', () => {
  assert.deepEqual(HOST_DEFAULT_IMAGE_LIMITS, {
    maxImageBytes: 50 * MB,
    maxImagesPerMessage: 20,
    maxMessageImageBytes: 200 * MB,
    maxImagePixels: 64000000,
    maxImageDimension: 65535,
    mediaTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
  });
  assert.deepEqual(IMAGE_MEDIA_TYPES, ['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
  assert.equal(parseImageLimitsProjection({ values: {} }), null);
});

// ---------------------------------------------------------------------------
// 2. names, media types and base64
// ---------------------------------------------------------------------------

test('imageMediaTypeForName maps only supported extensions, case-insensitively and across both separators', () => {
  assert.equal(imageMediaTypeForName('a.PNG'), 'image/png');
  assert.equal(imageMediaTypeForName('b.JPG'), 'image/jpeg');
  assert.equal(imageMediaTypeForName('c.jpeg'), 'image/jpeg');
  assert.equal(imageMediaTypeForName('d.jpe'), 'image/jpeg');
  assert.equal(imageMediaTypeForName('e.jfif'), 'image/jpeg');
  assert.equal(imageMediaTypeForName('f.webp'), 'image/webp');
  assert.equal(imageMediaTypeForName('g.gif'), 'image/gif');
  assert.equal(imageMediaTypeForName('dir/PHOTO.JPG'), 'image/jpeg');
  assert.equal(imageMediaTypeForName('C:\\tmp\\photo.WebP'), 'image/webp');
  for (const name of ['', 'png', 'a.', 'a.txt', 'a.svg', 'a.png.txt', 'a.avif', 'a.heic']) {
    assert.equal(imageMediaTypeForName(name), null, name);
  }
});

test('attachmentDisplayName strips local paths/control characters, trims and caps at 255', () => {
  assert.equal(attachmentDisplayName('C:\\Users\\me\\photo.png'), 'photo.png');
  assert.equal(attachmentDisplayName('/tmp/a b.png'), 'a b.png');
  assert.equal(attachmentDisplayName('  spaced name.txt  '), 'spaced name.txt');
  assert.equal(attachmentDisplayName('bad\u0000na\u0007me\n.txt'), 'badname.txt');
  assert.equal(attachmentDisplayName('   '), undefined);
  assert.equal(attachmentDisplayName('C:\\tmp\\'), undefined);
  assert.equal(attachmentDisplayName(undefined), undefined);
  assert.equal(attachmentDisplayName('x'.repeat(300))?.length, 255);
});

test('isCanonicalBase64 and base64DecodedBytes mirror the Host canonical-base64 admission', () => {
  assert.equal(isCanonicalBase64(''), true);
  assert.equal(isCanonicalBase64('', false), false);
  assert.equal(base64DecodedBytes(''), 0);
  assert.equal(base64DecodedBytes('aGVsbG8='), 5);
  assert.equal(base64DecodedBytes('AA=='), 1);
  assert.equal(base64DecodedBytes('AAA='), 2);
  assert.equal(base64DecodedBytes('AAAA'), 3);
  assert.equal(base64DecodedBytes('TQ=='), 1);
  assert.equal(base64DecodedBytes('TR=='), null);
  assert.equal(base64DecodedBytes('TWE='), 2);
  assert.equal(base64DecodedBytes('TWF='), null);
  for (const bad of ['aGVsbG8', 'aGVsbG8= ', 'aGVs bG8=', 'aGVsbG8=\n', 'data:image/png;base64,aGVsbG8=',
    '!!!!', '====', 'A===', 'AAAA=', 'AA=A']) {
    assert.equal(isCanonicalBase64(bad), false, bad);
    assert.equal(base64DecodedBytes(bad), null, bad);
  }
  // Match Node's canonical encoder for lengths across all padding cases.
  for (let length = 0; length <= 12; length++) {
    const canonical = Buffer.alloc(length, length + 1).toString('base64');
    assert.equal(isCanonicalBase64(canonical), true);
    assert.equal(base64DecodedBytes(canonical), length);
  }
  // A large value is counted without decoding or losing precision.
  const large = 'A'.repeat(4 * MB);
  assert.equal(base64DecodedBytes(large), 3 * MB);
});

// ---------------------------------------------------------------------------
// 3. local validation
// ---------------------------------------------------------------------------

test('validateImageCandidate accepts the exact per-image boundary and refuses the next byte', () => {
  const limits = defaults();
  const atLimit = validateImageCandidate(limits, 'image/png', limits.maxImageBytes);
  assert.equal(atLimit.ok, true);
  assert.equal(atLimit.reason, '');
  assert.equal(atLimit.message, '');
  assert.equal(atLimit.pixelCheck, 'host-only');
  expectInvalid('too-large', validateImageCandidate(limits, 'image/png', limits.maxImageBytes + 1));
  expectInvalid('too-large', validateImageCandidate(limits, 'image/jpeg', limits.maxImageBytes + 1));
  expectInvalid('unsupported-type', validateImageCandidate(limits, 'image/bmp', 10));
  expectInvalid('unsupported-type', validateImageCandidate(limits, 'IMAGE/PNG', 10));
  expectInvalid('unsupported-type', validateImageCandidate(limits, 'text/plain', 10));
  expectInvalid('empty', validateImageCandidate(limits, 'image/png', 0));
  expectInvalid('invalid-size', validateImageCandidate(limits, 'image/png', -1));
  expectInvalid('invalid-size', validateImageCandidate(limits, 'image/png', 1.5));
  expectInvalid('invalid-size', validateImageCandidate(limits, 'image/png', NaN));
  expectInvalid('invalid-size', validateImageCandidate(limits, 'image/png', Infinity));
});

test('validateImageCandidate honors a deployment-restricted mediaTypes whitelist', () => {
  const limits = smallLimits({ mediaTypes: ['image/png'] });
  assert.equal(validateImageCandidate(limits, 'image/png', 10).ok, true);
  expectInvalid('unsupported-type', validateImageCandidate(limits, 'image/jpeg', 10));
  const unsupported = validateImageCandidate(limits, 'image/webp', 10);
  assert.ok(unsupported.message.includes('PNG'));
  assert.equal(unsupported.message.includes('JPG'), false);
});

test('validateImageBatch checks count first, then aggregate bytes, then each member', () => {
  const limits = smallLimits({ maxImageBytes: 64, maxImagesPerMessage: 2, maxMessageImageBytes: 100 });
  assert.equal(validateImageBatch(limits, []).ok, true);
  assert.equal(validateImageBatch(limits, [
    { mediaType: 'image/png', bytes: 50 }, { mediaType: 'image/jpeg', bytes: 50 },
  ]).ok, true);
  expectInvalid('total-too-large', validateImageBatch(limits, [
    { mediaType: 'image/png', bytes: 50 }, { mediaType: 'image/jpeg', bytes: 51 },
  ]));
  expectInvalid('too-many', validateImageBatch(limits, [
    { mediaType: 'image/png', bytes: 1 }, { mediaType: 'image/png', bytes: 1 },
    { mediaType: 'image/png', bytes: 1 },
  ]));
  expectInvalid('too-many', validateImageBatch(limits, [
    { mediaType: 'image/png', bytes: 100 }, { mediaType: 'image/png', bytes: 100 },
    { mediaType: 'image/png', bytes: 1 },
  ]));
  expectInvalid('unsupported-type', validateImageBatch(limits, [
    { mediaType: 'image/png', bytes: 1 }, { mediaType: 'image/gif', bytes: 1 },
  ]));
  expectInvalid('too-large', validateImageBatch(limits, [{ mediaType: 'image/png', bytes: 65 }]));
  expectInvalid('empty', validateImageBatch(limits, [{ mediaType: 'image/png', bytes: 0 }]));
  expectInvalid('invalid-size', validateImageBatch(limits, [{ mediaType: 'image/png', bytes: -1 }]));
  expectInvalid('total-too-large', validateImageBatch(defaults(), [
    { mediaType: 'image/png', bytes: 50 * MB }, { mediaType: 'image/png', bytes: 50 * MB },
    { mediaType: 'image/png', bytes: 50 * MB }, { mediaType: 'image/png', bytes: 50 * MB },
    { mediaType: 'image/png', bytes: 1 },
  ]));
  assert.equal(validateImageBatch(defaults(), [
    { mediaType: 'image/png', bytes: 50 * MB }, { mediaType: 'image/jpeg', bytes: 50 * MB },
    { mediaType: 'image/webp', bytes: 50 * MB }, { mediaType: 'image/gif', bytes: 50 * MB },
  ]).ok, true);
});

test('validateKnownImageDimensions mirrors Host pixel-first then per-side checks only for trusted dimensions', () => {
  const limits = smallLimits({ maxImagePixels: 1000, maxImageDimension: 100 });
  assert.equal(validateKnownImageDimensions(limits, 100, 10).ok, true);
  assert.equal(validateKnownImageDimensions(limits, 100, 10).pixelCheck, 'checked');
  expectInvalid('too-many-pixels', validateKnownImageDimensions(limits, 101, 10));
  expectInvalid('dimension-too-large', validateKnownImageDimensions(limits, 101, 1));
  // 10000 x 10000 fails both; Host reports the pixel limit first (image.ts:121-125).
  expectInvalid('too-many-pixels', validateKnownImageDimensions(limits, 10000, 10000));
  expectInvalid('invalid-size', validateKnownImageDimensions(limits, 0, 1));
  expectInvalid('invalid-size', validateKnownImageDimensions(limits, 1.5, 1));
  // Without known dimensions callers must use the candidate/batch checks, which stay host-only.
  assert.equal(validateImageCandidate(limits, 'image/png', 1).pixelCheck, 'host-only');
  assert.equal(validateImageBatch(limits, [{ mediaType: 'image/png', bytes: 1 }]).pixelCheck, 'host-only');
});

test('validateFileCandidate only sanity-checks byte counts because files have no Host admission limit', () => {
  assert.deepEqual(validateFileCandidate(0), {
    ok: true, reason: '', message: '', pixelCheck: 'not-applicable',
  });
  assert.equal(validateFileCandidate(50 * MB).ok, true);
  expectInvalid('invalid-size', validateFileCandidate(-1));
  expectInvalid('invalid-size', validateFileCandidate(NaN));
  expectInvalid('invalid-size', validateFileCandidate(1.2));
});

test('ordinary file upload timeout is size-aware, strictly bounded and wider than the 60s image timeout', () => {
  assert.equal(FILE_UPLOAD_BASE_TIMEOUT_MS, 120000);
  assert.equal(FILE_UPLOAD_PER_MIB_TIMEOUT_MS, 10000);
  assert.equal(FILE_UPLOAD_MAX_TIMEOUT_MS, 780000);
  assert.ok(FILE_UPLOAD_BASE_TIMEOUT_MS > 60000, 'file budget is wider than the fixed image 60 s budget');
  assert.ok(FILE_UPLOAD_MAX_TIMEOUT_MS > FILE_UPLOAD_BASE_TIMEOUT_MS);
  assert.equal(fileUploadTimeoutMs(0), FILE_UPLOAD_BASE_TIMEOUT_MS);
  assert.equal(fileUploadTimeoutMs(-1), FILE_UPLOAD_BASE_TIMEOUT_MS);
  assert.equal(fileUploadTimeoutMs(NaN), FILE_UPLOAD_BASE_TIMEOUT_MS);
  assert.equal(fileUploadTimeoutMs(Number.POSITIVE_INFINITY), FILE_UPLOAD_BASE_TIMEOUT_MS);
  assert.equal(fileUploadTimeoutMs(MB), FILE_UPLOAD_BASE_TIMEOUT_MS + FILE_UPLOAD_PER_MIB_TIMEOUT_MS);
  const at50MiB: number = fileUploadTimeoutMs(50 * MB);
  assert.equal(at50MiB, FILE_UPLOAD_BASE_TIMEOUT_MS + 50 * FILE_UPLOAD_PER_MIB_TIMEOUT_MS);
  assert.ok(at50MiB > 60000 && at50MiB <= FILE_UPLOAD_MAX_TIMEOUT_MS);
  assert.ok(fileUploadTimeoutMs(2 * MB) >= fileUploadTimeoutMs(MB));
  assert.ok(fileUploadTimeoutMs(10 * 1024 * MB) <= FILE_UPLOAD_MAX_TIMEOUT_MS);
  assert.equal(fileUploadTimeoutMs(Number.MAX_SAFE_INTEGER), FILE_UPLOAD_MAX_TIMEOUT_MS);
});

// ---------------------------------------------------------------------------
// 4. inline image part / receipt part / prompt args
// ---------------------------------------------------------------------------

test('buildAttachmentFromBase64 builds a validated inline image part and sanitizes its name', () => {
  const limits = smallLimits({ maxImageBytes: 10 });
  const data = Buffer.alloc(10, 7).toString('base64');
  const built = buildAttachmentFromBase64(limits, 'image/png', data, 'C:\\tmp\\shot.png');
  assert.equal(built.ok, true);
  assert.equal(built.reason, '');
  assert.equal(built.pixelCheck, 'host-only');
  assert.deepEqual(built.part, {
    type: 'image', mediaType: 'image/png', data: data, name: 'shot.png',
  });
  const noName = buildAttachmentFromBase64(limits, 'image/jpeg', data, '   ');
  assert.equal(noName.ok, true);
  assert.ok(noName.part);
  assert.equal(Object.prototype.hasOwnProperty.call(noName.part, 'name'), false);
  const over = buildAttachmentFromBase64(limits, 'image/png', Buffer.alloc(11, 1).toString('base64'));
  assert.equal(over.ok, false);
  assert.equal(over.reason, 'too-large');
  assert.equal(over.part, null);
  assert.ok(over.message.length > 0);
});

test('buildAttachmentFromBase64 refuses wrong type, malformed/empty base64 and empty image bytes', () => {
  const limits = smallLimits();
  expectInvalid('unsupported-type', buildAttachmentFromBase64(limits, 'image/svg+xml', 'AA=='));
  expectInvalid('invalid-base64', buildAttachmentFromBase64(limits, 'image/png', 'not base64!'));
  expectInvalid('invalid-base64', buildAttachmentFromBase64(limits, 'image/png', 'AA'));
  expectInvalid('invalid-base64', buildAttachmentFromBase64(limits, 'image/png', 'data:image/png;base64,AA=='));
  expectInvalid('empty', buildAttachmentFromBase64(limits, 'image/png', ''));
  expectInvalid('invalid-base64', buildAttachmentFromBase64(limits, 'image/png', 'TR=='));
  const valid = buildAttachmentFromBase64(limits, 'image/png', 'AA==');
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.part, { type: 'image', mediaType: 'image/png', data: 'AA==' });
});

test('receipt content parts use {type:file,receiptId} for files and image receipts alike', () => {
  assert.deepEqual(buildReceiptContentPart('receipt-1'), { type: 'file', receiptId: 'receipt-1' });
  for (const bad of ['', ' ', 'a b', 'a\nb', '\u0000', 'x'.repeat(257)]) {
    assert.equal(buildReceiptContentPart(bad), null, JSON.stringify(bad));
  }
  assert.equal(isSafeReceiptId('receipt-1'), true);
  assert.equal(isSafeReceiptId('receipt 1'), false);
});

test('buildPromptContentParts puts attachments before the text and mirrors the Web empty-text rule', () => {
  const filePart: PromptFilePart = { type: 'file', receiptId: 'r1' };
  const imagePart: PromptImagePart = { type: 'image', mediaType: 'image/png', data: 'AA==' };
  assert.deepEqual(buildPromptContentParts('hello', [filePart, imagePart]), [
    filePart, imagePart, { type: 'text', text: 'hello' },
  ]);
  assert.deepEqual(buildPromptContentParts('', [filePart]), [filePart]);
  assert.deepEqual(buildPromptContentParts('   ', [filePart]), [
    filePart, { type: 'text', text: '   ' },
  ]);
  assert.deepEqual(buildPromptContentParts('  line 1\nline2\r\nline3  \n', []), [
    { type: 'text', text: '  line 1\nline2\r\nline3  \n' },
  ]);
  assert.equal(isPromptContentSubmittable([{ type: 'text', text: 'x' }]), true);
  assert.equal(isPromptContentSubmittable([{ type: 'text', text: '   \n' }]), false);
  assert.equal(isPromptContentSubmittable([]), false);
  assert.equal(isPromptContentSubmittable([{ type: 'text', text: ' ' }, filePart]), true);
  assert.equal(isPromptContentSubmittable([imagePart]), true);
});

test('buildPromptArgsWithContent keeps the existing prompt request shape and leaves buildPromptArgs intact', () => {
  const content: PromptContentPart[] = [
    { type: 'file', receiptId: 'receipt-1' },
    { type: 'image', mediaType: 'image/jpeg', data: 'AA==', name: 'a.jpg' },
    { type: 'text', text: 'look' },
  ];
  const args = buildPromptArgsWithContent('request-1', 'session-1', content, 'UTC');
  assert.deepEqual(args, {
    request: {
      requestId: 'request-1',
      sessionId: 'session-1',
      mode: 'queue',
      content: content,
      clientTimeZone: 'UTC',
    },
  });
  assert.notEqual(args.request.content, content, 'content array is copied');
  assert.deepEqual(buildPromptArgsWithContent('r', 's', content).request.clientTimeZone, 'Asia/Shanghai');
  assert.equal(buildPromptArgsWithContent('r', 's', content).request.mode, 'queue');
  assert.equal(buildPromptArgsWithContent('r', 's', content).request.content.length, 3);
  // The existing text-only builder must not change shape.
  assert.deepEqual(buildPromptArgs('r', 's', 'hi'), {
    request: {
      requestId: 'r', sessionId: 's', mode: 'queue',
      content: [{ type: 'text', text: 'hi' }], clientTimeZone: 'Asia/Shanghai',
    },
  });
});

// ---------------------------------------------------------------------------
// 5. unary upload / receipts
// ---------------------------------------------------------------------------

test('buildFileUploadArgs emits agentId + request{data,name?} only for canonical base64', () => {
  assert.deepEqual(buildFileUploadArgs('session-1', 'aGVsbG8=', 'C:\\tmp\\notes.txt'), {
    agentId: 'session-1',
    request: { data: 'aGVsbG8=', name: 'notes.txt' },
  });
  const unnamed = buildFileUploadArgs('session-1', 'aGVsbG8=');
  assert.deepEqual(unnamed, { agentId: 'session-1', request: { data: 'aGVsbG8=' } });
  assert.equal(Object.prototype.hasOwnProperty.call(unnamed!.request, 'name'), false);
  // Empty file is valid (admission.ts accepts empty for files).
  assert.deepEqual(buildFileUploadArgs('session-1', ''), {
    agentId: 'session-1', request: { data: '' },
  });
  assert.deepEqual(buildFileUploadArgs('session-1', 'AA==', '   '), {
    agentId: 'session-1', request: { data: 'AA==' },
  });
  assert.equal(buildFileUploadArgs('', 'AA=='), null);
  assert.equal(buildFileUploadArgs('   ', 'AA=='), null);
  assert.equal(buildFileUploadArgs('s'.repeat(401), 'AA=='), null);
  assert.equal(buildFileUploadArgs('session-1', 'AA'), null);
  assert.equal(buildFileUploadArgs('session-1', 'TR=='), null);
  assert.equal(buildFileUploadArgs('session-1', 'aGVs bG8='), null);
});

test('parseFileUploadValue strictly reads {receiptId,file} and ignores unknown extra keys', () => {
  const parsed = parseFileUploadValue({ ...FILE_VALUE, unexpected: true });
  assert.deepEqual(parsed, FILE_VALUE);
  const extraFile = parseFileUploadValue({
    receiptId: 'r', file: { ...FILE_REF, extra: 'x' },
  });
  assert.deepEqual(extraFile, { receiptId: 'r', file: FILE_REF });
  const zero = parseFileUploadValue({ receiptId: 'r', file: { ...FILE_REF, bytes: 0 } });
  assert.equal(zero?.file.bytes, 0);
  const bad: Array<Object | null | undefined> = [
    null, undefined, [], 'r', {},
    { receiptId: 1, file: FILE_REF },
    { receiptId: '', file: FILE_REF },
    { receiptId: 'bad receipt', file: FILE_REF },
    { receiptId: 'r', file: null },
    { receiptId: 'r', file: [] },
    { receiptId: 'r', file: { ...FILE_REF, attachmentId: '' } },
    { receiptId: 'r', file: { ...FILE_REF, attachmentId: 5 } },
    { receiptId: 'r', file: { ...FILE_REF, name: 5 } },
    { receiptId: 'r', file: { ...FILE_REF, name: undefined } },
    { receiptId: 'r', file: { ...FILE_REF, bytes: -1 } },
    { receiptId: 'r', file: { ...FILE_REF, bytes: 1.5 } },
    { receiptId: 'r', file: { ...FILE_REF, bytes: '12' } },
    { receiptId: 'r', file: { ...FILE_REF, bytes: NaN } },
    IMAGE_VALUE,
  ];
  for (const raw of bad) {
    assert.equal(parseFileUploadValue(raw), null, JSON.stringify(raw));
  }
});

test('parseImageUploadValue strictly reads {receiptId,image} including optional name/originalDimensions', () => {
  const full = {
    receiptId: 'receipt-image-1',
    image: {
      ...IMAGE_REF,
      name: 'shot.png',
      originalDimensions: { width: 1280, height: 960 },
    },
  };
  assert.deepEqual(parseImageUploadValue(full), full);
  const minimal = parseImageUploadValue(IMAGE_VALUE);
  assert.deepEqual(minimal, IMAGE_VALUE);
  assert.equal(Object.prototype.hasOwnProperty.call(minimal!.image, 'name'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(minimal!.image, 'originalDimensions'), false);
  assert.deepEqual(parseImageUploadValue({
    receiptId: 'r', image: { ...IMAGE_REF, name: 'n.png', extra: 1 },
  })?.image, { ...IMAGE_REF, name: 'n.png' });
  assert.deepEqual(parseImageUploadValue({
    receiptId: 'r', image: { ...IMAGE_REF, originalDimensions: { width: 1, height: 2 } },
  })?.image, { ...IMAGE_REF, originalDimensions: { width: 1, height: 2 } });
  const bad: Array<Object | null | undefined> = [
    null, undefined, [], {}, { receiptId: 'r' }, { receiptId: 'r', image: null },
    { receiptId: '', image: IMAGE_REF },
    { receiptId: 'r', image: { ...IMAGE_REF, attachmentId: '' } },
    { receiptId: 'r', image: { ...IMAGE_REF, mediaType: 'image/bmp' } },
    { receiptId: 'r', image: { ...IMAGE_REF, mediaType: 'IMAGE/PNG' } },
    { receiptId: 'r', image: { ...IMAGE_REF, bytes: -1 } },
    { receiptId: 'r', image: { ...IMAGE_REF, width: 1.5 } },
    { receiptId: 'r', image: { ...IMAGE_REF, height: '480' } },
    { receiptId: 'r', image: { ...IMAGE_REF, name: 5 } },
    { receiptId: 'r', image: { ...IMAGE_REF, name: null } },
    { receiptId: 'r', image: { ...IMAGE_REF, originalDimensions: null } },
    { receiptId: 'r', image: { ...IMAGE_REF, originalDimensions: [] } },
    { receiptId: 'r', image: { ...IMAGE_REF, originalDimensions: { width: 1 } } },
    { receiptId: 'r', image: { ...IMAGE_REF, originalDimensions: { width: 1, height: -1 } } },
    { receiptId: 'r', image: { ...IMAGE_REF, originalDimensions: { width: 1.5, height: 2 } } },
    FILE_VALUE,
  ];
  for (const raw of bad) {
    assert.equal(parseImageUploadValue(raw), null, JSON.stringify(raw));
  }
});

// ---------------------------------------------------------------------------
// 6. raw binary upload path + response parsing
// ---------------------------------------------------------------------------

test('binary upload constants and path builder match the RC3 route and encode the query', () => {
  assert.equal(FILE_UPLOAD_PATH, '/api/session/uploadFileBinary');
  assert.equal(FILE_UPLOAD_ROUTE, 'api/session/uploadFileBinary');
  assert.equal(FILE_UPLOAD_METHOD, 'POST');
  assert.equal(FILE_UPLOAD_CONTENT_TYPE, 'application/octet-stream');
  assert.equal(buildBinaryUploadPath({ sessionId: 'session-1' }),
    '/api/session/uploadFileBinary?sessionId=session-1');
  assert.equal(buildBinaryUploadPath({ sessionId: 'session-1', mediaType: 'image/png' }),
    '/api/session/uploadFileBinary?sessionId=session-1&mediaType=image%2Fpng');
  assert.equal(buildBinaryUploadPath({ sessionId: 'session-1', mediaType: 'IMAGE/PNG' }),
    '/api/session/uploadFileBinary?sessionId=session-1&mediaType=image%2Fpng');
  const name = 'C:\\tmp\\图片 #1&+.png';
  const built = buildBinaryUploadPath({ sessionId: 'session-1', name: name, mediaType: 'image/webp' });
  assert.equal(built,
    '/api/session/uploadFileBinary?sessionId=session-1&mediaType=image%2Fwebp&name='
    + encodeURIComponent('图片 #1&+.png'));
  assert.equal(built!.includes('C:'), false, 'local path prefix is not sent');
  assert.equal(buildBinaryUploadPath({ sessionId: 'session 1', name: '   ' }),
    '/api/session/uploadFileBinary?sessionId=session%201');
  assert.equal(buildBinaryUploadPath({ sessionId: '' }), null);
  assert.equal(buildBinaryUploadPath({ sessionId: '   ' }), null);
  assert.equal(buildBinaryUploadPath({ sessionId: 's', mediaType: 'image/svg+xml' }), null);
  assert.equal(buildBinaryUploadPath({ sessionId: 's', mediaType: '' }), null);
});

test('parseBinaryUploadResponse accepts strict file/image success envelopes for the expected kind', () => {
  const file = parseBinaryUploadResponse(200, JSON.stringify({ ok: true, value: FILE_VALUE }), 'file');
  assert.deepEqual(file, {
    ok: true, kind: 'file', status: 200, file: FILE_VALUE, image: null,
    code: '', reason: '', message: '',
  });
  const image = parseBinaryUploadResponse(200, JSON.stringify({ ok: true, value: IMAGE_VALUE }), 'image');
  assert.deepEqual(image, {
    ok: true, kind: 'image', status: 200, file: null, image: IMAGE_VALUE,
    code: '', reason: '', message: '',
  });
  // Kind mismatch is a protocol failure, never a "maybe it worked".
  assert.equal(parseBinaryUploadResponse(200, JSON.stringify({ ok: true, value: FILE_VALUE }), 'image').kind,
    'invalid-response');
  assert.equal(parseBinaryUploadResponse(200, JSON.stringify({ ok: true, value: IMAGE_VALUE }), 'file').kind,
    'invalid-response');
  // Optional image fields survive.
  const withOptionals = {
    receiptId: 'r', image: { ...IMAGE_REF, name: 'x.png', originalDimensions: { width: 10, height: 20 } },
  };
  assert.deepEqual(parseBinaryUploadResponse(200, JSON.stringify({ ok: true, value: withOptionals }), 'image').image,
    withOptionals);
});

test('binary upload business failures use mapped copy and never surface the server message', () => {
  const secret = 'SERVER_PRIVATE_MESSAGE_7f2c';
  const refusal = parseBinaryUploadResponse(200, JSON.stringify({
    ok: false,
    error: {
      code: 'session/attachment-invalid',
      message: secret,
      details: { reason: 'UNSUPPORTED_IMAGE_TYPE' },
    },
  }), 'image', defaults());
  assert.equal(refusal.ok, false);
  assert.equal(refusal.kind, 'business-error');
  assert.equal(refusal.code, 'session/attachment-invalid');
  assert.equal(refusal.reason, 'UNSUPPORTED_IMAGE_TYPE');
  assert.ok(refusal.message.includes('不支持该图片格式'));
  assert.equal(refusal.message.includes(secret), false);
  assert.equal(refusal.file, null);
  assert.equal(refusal.image, null);
  const big = parseBinaryUploadResponse(200, JSON.stringify({
    ok: false,
    error: { code: 'session/attachment-invalid', message: secret, details: { reason: 'IMAGE_TOO_LARGE' } },
  }), 'image', smallLimits({ maxImageBytes: MB }));
  assert.ok(big.message.includes('1MB'));
  const model = parseBinaryUploadResponse(200, JSON.stringify({
    ok: false,
    error: { code: 'session/attachment-invalid', message: secret, details: { reason: 'MODEL_DOES_NOT_SUPPORT_IMAGES' } },
  }), 'image');
  assert.ok(model.message.includes('当前模型不支持图片'));
  assert.equal(model.message.includes(secret), false);
  const unknownReason = parseBinaryUploadResponse(200, JSON.stringify({
    ok: false,
    error: { code: 'session/attachment-invalid', message: secret, details: { reason: 'FUTURE_REASON' } },
  }), 'image');
  assert.equal(unknownReason.ok, false);
  assert.equal(unknownReason.reason, 'FUTURE_REASON');
  assert.ok(unknownReason.message.includes('FUTURE_REASON'));
  assert.equal(unknownReason.message.includes(secret), false);
  const hostileReason = parseBinaryUploadResponse(200, JSON.stringify({
    ok: false,
    error: { code: 'session/attachment-invalid', message: secret, details: { reason: '<script>x</script>' } },
  }), 'image');
  assert.equal(hostileReason.reason, '');
  assert.equal(hostileReason.message.includes('<script'), false);
  assert.ok(hostileReason.message.includes('未知原因'));
  const unknownCode = parseBinaryUploadResponse(200, JSON.stringify({
    ok: false,
    error: { code: 'gateway/brand-new', message: secret, details: {} },
  }), 'file');
  assert.equal(unknownCode.kind, 'business-error');
  assert.ok(unknownCode.message.includes('gateway/brand-new'));
  assert.equal(unknownCode.message.includes(secret), false);
  const fileNotStaged = parseBinaryUploadResponse(200, JSON.stringify({
    ok: false,
    error: { code: 'session/attachment-invalid', message: secret, details: { reason: 'FILE_NOT_STAGED' } },
  }), 'file');
  assert.ok(fileNotStaged.message.includes('重新添加附件'));
});

test('parseBinaryUploadResponse rejects malformed success/error envelopes as invalid-response', () => {
  const secret = 'BODY_SHOULD_NOT_LEAK_99';
  const bodies = [
    '', 'not-json', 'null', '[]', '"str"', '{}', '{"ok":"true"}',
    '{"ok":true}', '{"ok":true,"value":null}', '{"ok":true,"value":{}}',
    '{"ok":true,"value":{"receiptId":"r"}}',
    '{"ok":true,"value":{"receiptId":"r","file":{"attachmentId":"a","name":"n","bytes":-1}}}',
    '{"ok":false}', '{"ok":false,"error":null}', '{"ok":false,"error":{"code":"x"}}',
    '{"ok":false,"error":{"code":"x","message":"m"}}',
    '{"ok":false,"error":{"code":"x","message":"m","details":[]}}',
    '{"ok":false,"error":{"code":"","message":"m","details":{}}}',
    '{"ok":false,"error":{"code":"x","message":5,"details":{}}}',
  ];
  for (const body of bodies) {
    const outcome = parseBinaryUploadResponse(200, body, 'file');
    assert.equal(outcome.ok, false, body);
    assert.equal(outcome.kind, 'invalid-response', body);
    assert.equal(outcome.file, null);
    assert.equal(outcome.image, null);
    assert.equal(outcome.message.includes(secret), false);
    assert.equal(outcome.message.includes('"ok"'), false);
  }
  const secretBody = JSON.stringify({ ok: true, value: { receiptId: 'r', file: { attachmentId: 'a', name: secret, bytes: 1 } } });
  const valid = parseBinaryUploadResponse(200, secretBody, 'file');
  assert.equal(valid.ok, true, 'a legitimate file name is data, not an error leak');
  assert.equal(valid.file?.file.name, secret);
});

test('non-200 binary upload statuses map to safe status copy and never the response body', () => {
  const body = 'SECRET_UPSTREAM_BODY content type must be application/octet-stream';
  for (const status of [400, 401, 403, 404, 405, 415, 429, 500, 503, 302, 418]) {
    const outcome = parseBinaryUploadResponse(status, body, 'image');
    assert.equal(outcome.ok, false);
    assert.equal(outcome.kind, 'http-error');
    assert.equal(outcome.status, status);
    assert.equal(outcome.code, 'http/' + status);
    assert.equal(outcome.reason, '');
    assert.equal(outcome.file, null);
    assert.equal(outcome.image, null);
    assert.ok(outcome.message.length > 0);
    assert.equal(outcome.message.includes('SECRET_UPSTREAM_BODY'), false);
  }
  assert.ok(parseBinaryUploadResponse(400, body, 'file').message.includes('sessionId'));
  assert.ok(parseBinaryUploadResponse(415, body, 'file').message.includes('application/octet-stream'));
  assert.ok(parseBinaryUploadResponse(405, body, 'file').message.includes('POST'));
  assert.ok(parseBinaryUploadResponse(302, body, 'file').message.includes('重定向'));
  assert.ok(httpUploadStatusMessage(500).includes('Host'));
  assert.ok(httpUploadStatusMessage(418).includes('HTTP 418'));
});

// ---------------------------------------------------------------------------
// 7. attachment-invalid reason mapping
// ---------------------------------------------------------------------------

const KNOWN_REASONS: Array<[string, string]> = [
  ['MODEL_DOES_NOT_SUPPORT_IMAGES', '当前模型不支持图片'],
  ['FILE_NOT_STAGED', '重新添加附件'],
  ['IMAGE_TOO_MANY_PIXELS', '像素'],
  ['IMAGE_DIMENSION_TOO_LARGE', '宽高'],
  ['INVALID_IMAGE', '图片内容无效'],
  ['IMAGE_TYPE_MISMATCH', '图片内容无效'],
  ['UNSUPPORTED_IMAGE_TYPE', '不支持该图片格式'],
  ['TOO_MANY_IMAGES', '图片'],
  ['IMAGE_TOO_LARGE', '单张图片'],
  ['IMAGES_TOO_LARGE', '总大小'],
  ['INVALID_IMAGE_BASE64', 'base64'],
  ['INVALID_FILE_BASE64', 'base64'],
  ['ATTACHMENT_FILES_UNSUPPORTED', '不支持普通文件附件'],
  ['ATTACHMENT_WRITE_FAILED', '无法保存附件'],
  ['ATTACHMENT_CORRUPT', '损坏'],
  ['INVALID_ATTACHMENT_REF', '附件引用无效'],
  ['ATTACHMENT_NOT_FOUND', '找不到该附件'],
  ['ATTACHMENT_READ_FAILED', '无法读取该附件'],
  ['ATTACHMENT_PROJECTION_UNSUPPORTED', '无法读取附件信息'],
  ['IMAGE_REQUEST_TOO_LARGE', '模型请求'],
  ['SUBAGENT_FILE_UNSUPPORTED', '子会话不支持附件'],
  ['QUEUE_EDIT_NON_TEXT', '编辑只支持文本'],
];

test('attachmentInvalidReasonView maps every RC3 attachment reason to known Chinese advice', () => {
  for (const [reason, expected] of KNOWN_REASONS) {
    const view = attachmentInvalidReasonView(reason, defaults());
    assert.equal(view.known, true, reason);
    assert.equal(view.reason, reason);
    assert.equal(view.code, 'session/attachment-invalid');
    assert.ok(view.message.includes(expected), reason + ' -> ' + view.message);
    assert.equal(view.message.includes('undefined'), false);
    assert.equal(view.message.includes('NaN'), false);
    assert.equal(attachmentInvalidReasonText(reason, defaults()), view.message);
  }
});

test('attachmentInvalidReasonView interpolates projected limits when they are known and stays useful without them', () => {
  const limits = smallLimits({
    maxImageBytes: MB, maxImagesPerMessage: 3, maxMessageImageBytes: 2 * MB,
    maxImagePixels: 12345, maxImageDimension: 100, mediaTypes: ['image/png'],
  });
  assert.ok(attachmentInvalidReasonView('IMAGE_TOO_LARGE', limits).message.includes('1MB'));
  assert.ok(attachmentInvalidReasonView('TOO_MANY_IMAGES', limits).message.includes('3 张'));
  assert.ok(attachmentInvalidReasonView('IMAGES_TOO_LARGE', limits).message.includes('2MB'));
  assert.ok(attachmentInvalidReasonView('IMAGE_TOO_MANY_PIXELS', limits).message.includes('12345'));
  assert.ok(attachmentInvalidReasonView('IMAGE_DIMENSION_TOO_LARGE', limits).message.includes('100px'));
  const type = attachmentInvalidReasonView('UNSUPPORTED_IMAGE_TYPE', limits).message;
  assert.ok(type.includes('PNG'));
  assert.equal(type.includes('JPG'), false);
  for (const [reason] of KNOWN_REASONS) {
    const view = attachmentInvalidReasonView(reason);
    assert.equal(view.known, true, reason);
    assert.ok(view.message.length > 0);
    assert.equal(view.message.includes('undefined'), false);
    assert.equal(view.message.includes('NaN'), false);
  }
  assert.ok(attachmentInvalidReasonView('IMAGE_TOO_LARGE').message.includes('Host 限制'));
});

test('unknown or malformed reasons are shown conservatively (sanitized token or 未知原因)', () => {
  const future = attachmentInvalidReasonView('FUTURE_REASON_V9', defaults());
  assert.equal(future.known, false);
  assert.equal(future.reason, 'FUTURE_REASON_V9');
  assert.ok(future.message.includes('FUTURE_REASON_V9'));
  assert.ok(future.message.includes('重新添加附件'));
  const hostile = attachmentInvalidReasonView('<img src=x onerror=alert(1)>', defaults());
  assert.equal(hostile.known, false);
  assert.equal(hostile.reason, '');
  assert.ok(hostile.message.includes('未知原因'));
  assert.equal(hostile.message.includes('<img'), false);
  const long = attachmentInvalidReasonView('A'.repeat(81), defaults());
  assert.equal(long.known, false);
  assert.equal(long.reason, '');
  assert.ok(long.message.includes('未知原因'));
  for (const empty of ['', '   ', 'A B', 'A\nB']) {
    const view = attachmentInvalidReasonView(empty);
    assert.equal(view.known, false);
    assert.equal(view.reason, '');
    assert.ok(view.message.includes('未知原因'));
  }
  assert.equal(attachmentInvalidReasonFromDetails(null), '');
  assert.equal(attachmentInvalidReasonFromDetails([]), '');
  assert.equal(attachmentInvalidReasonFromDetails({}), '');
  assert.equal(attachmentInvalidReasonFromDetails({ reason: 5 }), '');
  assert.equal(attachmentInvalidReasonFromDetails({ reason: 'FILE_NOT_STAGED' }), 'FILE_NOT_STAGED');
});

test('describeAttachmentRpcFailure handles attachment codes, other known codes and unknown codes safely', () => {
  const fromSession = describeAttachmentRpcFailure(
    'session/attachment-invalid', { reason: 'MODEL_DOES_NOT_SUPPORT_IMAGES' }, defaults(),
  );
  assert.equal(fromSession.known, true);
  assert.equal(fromSession.code, 'session/attachment-invalid');
  assert.equal(fromSession.reason, 'MODEL_DOES_NOT_SUPPORT_IMAGES');
  assert.ok(fromSession.message.includes('当前模型不支持图片'));
  const fromSubagent = describeAttachmentRpcFailure(
    'subagent/attachment-invalid', { reason: 'SUBAGENT_FILE_UNSUPPORTED' },
  );
  assert.equal(fromSubagent.known, true);
  assert.equal(fromSubagent.code, 'subagent/attachment-invalid');
  assert.ok(fromSubagent.message.includes('子会话'));
  const missingReason = describeAttachmentRpcFailure('session/attachment-invalid', {});
  assert.equal(missingReason.known, false);
  assert.ok(missingReason.message.includes('未知原因'));
  assert.equal(describeAttachmentRpcFailure('session/not-found', {}).known, true);
  assert.ok(describeAttachmentRpcFailure('session/not-found', {}).message.includes('会话'));
  assert.equal(describeAttachmentRpcFailure('gateway/internal', {}).known, true);
  assert.equal(describeAttachmentRpcFailure('gateway/bad-request', {}).known, true);
  assert.equal(describeAttachmentRpcFailure('session/agent-busy', {}).known, true);
  assert.equal(describeAttachmentRpcFailure('session/invalid-time-zone', {}).known, true);
  const unknown = describeAttachmentRpcFailure('custom/new-error', { reason: 'X' });
  assert.equal(unknown.known, false);
  assert.equal(unknown.code, 'custom/new-error');
  assert.ok(unknown.message.includes('custom/new-error'));
  const hostile = describeAttachmentRpcFailure('<b>bad</b>', {});
  assert.equal(hostile.known, false);
  assert.equal(hostile.code, '');
  assert.equal(hostile.message.includes('<b>'), false);
  assert.ok(hostile.message.includes('未知错误'));
});

// ---------------------------------------------------------------------------
// 8. draft/receipt reducer
// ---------------------------------------------------------------------------

function draftInput(id: string, overrides: Partial<Parameters<typeof addUploadingDraft>[1]> = {}) {
  return {
    id: id,
    sessionId: 'session-1',
    kind: 'file' as const,
    name: 'notes.txt',
    mediaType: '',
    bytes: 10,
    ...overrides,
  };
}

function readyState(id: string = 'draft-1', receiptId: string = 'receipt-1'): AttachmentDraftState {
  return markDraftUploadReady(
    addUploadingDraft(emptyAttachmentDraftState(), draftInput(id)),
    id, { receiptId: receiptId, storedBytes: 10 },
  );
}

function draftOf(state: AttachmentDraftState, id: string): AttachmentDraft {
  const draft = findAttachmentDraft(state, id);
  assert.ok(draft, 'draft ' + id);
  return draft;
}

test('reducer: add an uploading draft and ignore duplicate/invalid inputs', () => {
  const empty = emptyAttachmentDraftState();
  assert.deepEqual(empty, { drafts: [], retiredReceipts: [] });
  const state = addUploadingDraft(empty, draftInput('draft-1', { name: 'C:\\tmp\\notes.txt' }));
  assert.equal(state.drafts.length, 1);
  assert.deepEqual(state.drafts[0], {
    id: 'draft-1', sessionId: 'session-1', kind: 'file', name: 'notes.txt', mediaType: '',
    bytes: 10, storedBytes: 0, receiptId: '', status: 'uploading', reason: '', message: '',
  });
  assert.deepEqual(empty, { drafts: [], retiredReceipts: [] }, 'previous state unchanged');
  assert.equal(addUploadingDraft(state, draftInput('draft-1')), state);
  assert.equal(addUploadingDraft(state, draftInput('', {})), state);
  assert.equal(addUploadingDraft(state, draftInput('d2', { bytes: -1 })), state);
  assert.equal(addUploadingDraft(state, draftInput('d2', { bytes: 1.5 })), state);
  assert.equal(addUploadingDraft(state, draftInput('d2', { sessionId: '  ' })), state);
  assert.equal(addUploadingDraft(state, draftInput('d2', { kind: 'image', mediaType: '' })), state);
  const image = addUploadingDraft(state, draftInput('img-1', {
    kind: 'image', name: 'pic.PNG', mediaType: 'image/png', bytes: 12,
  }));
  assert.equal(image.drafts.length, 2);
  assert.equal(draftOf(image, 'img-1').kind, 'image');
  assert.equal(draftOf(image, 'img-1').mediaType, 'image/png');
  assert.equal(draftOf(image, 'img-1').name, 'pic.PNG');
});

test('reducer: upload ready/failed transitions keep original state immutable and enforce unique receipts', () => {
  const base = addUploadingDraft(emptyAttachmentDraftState(), draftInput('draft-1'));
  const ready = markDraftUploadReady(base, 'draft-1', {
    receiptId: 'receipt-1', storedBytes: 10, name: 'host-name.txt',
  });
  assert.equal(draftOf(ready, 'draft-1').status, 'ready');
  assert.equal(draftOf(ready, 'draft-1').receiptId, 'receipt-1');
  assert.equal(draftOf(ready, 'draft-1').storedBytes, 10);
  assert.equal(draftOf(ready, 'draft-1').name, 'host-name.txt');
  assert.equal(draftOf(base, 'draft-1').status, 'uploading');
  assert.equal(draftOf(base, 'draft-1').receiptId, '');
  // stale/late result for a draft no longer uploading is ignored
  assert.equal(markDraftUploadReady(ready, 'draft-1', { receiptId: 'receipt-2', storedBytes: 1 }), ready);
  assert.equal(markDraftUploadReady(base, 'draft-1', { receiptId: 'bad receipt', storedBytes: 1 }), base);
  assert.equal(markDraftUploadReady(base, 'draft-1', { receiptId: 'r', storedBytes: -1 }), base);
  assert.equal(markDraftUploadReady(base, 'missing', { receiptId: 'r', storedBytes: 1 }), base);
  // no second draft may share a receipt
  const two = addUploadingDraft(ready, draftInput('draft-2'));
  assert.equal(markDraftUploadReady(two, 'draft-2', { receiptId: 'receipt-1', storedBytes: 10 }), two);
  // failed upload keeps the draft; an explicit reset returns to uploading
  const failed = markDraftUploadFailed(two, 'draft-2', 'upload', '上传失败');
  assert.equal(draftOf(failed, 'draft-2').status, 'upload-failed');
  assert.equal(draftOf(failed, 'draft-2').receiptId, '');
  assert.equal(draftOf(failed, 'draft-2').message, '上传失败');
  assert.equal(markDraftUploadReady(failed, 'draft-2', { receiptId: 'receipt-2', storedBytes: 1 }), failed);
  const retry = resetUploadFailedDraft(failed, 'draft-2');
  assert.equal(draftOf(retry, 'draft-2').status, 'uploading');
  assert.equal(draftOf(retry, 'draft-2').message, '');
  assert.equal(resetUploadFailedDraft(retry, 'draft-2'), retry);
  const ok2 = markDraftUploadReady(retry, 'draft-2', { receiptId: 'receipt-2', storedBytes: 10 });
  assert.equal(draftOf(ok2, 'draft-2').status, 'ready');
  // image ready may adopt the Host-verified media type; invalid media type is ignored
  const imgBase = addUploadingDraft(emptyAttachmentDraftState(), draftInput('img', {
    kind: 'image', mediaType: 'image/png', name: 'pic.png', bytes: 12,
  }));
  assert.equal(markDraftUploadReady(imgBase, 'img', {
    receiptId: 'r-img', storedBytes: 8, mediaType: 'image/bmp',
  }), imgBase);
  const imgReady = markDraftUploadReady(imgBase, 'img', {
    receiptId: 'r-img', storedBytes: 8, mediaType: 'image/jpeg', name: 'host.jpg',
  });
  assert.equal(draftOf(imgReady, 'img').mediaType, 'image/jpeg');
  assert.equal(draftOf(imgReady, 'img').bytes, 12, 'original encoded bytes are kept for limits');
  assert.equal(draftOf(imgReady, 'img').storedBytes, 8);
});

test('reducer: beginSendingDrafts is all-or-nothing, session-scoped and refuses duplicates', () => {
  const one = readyState('draft-1', 'receipt-1');
  const withUnfinished = addUploadingDraft(one, draftInput('draft-2'));
  assert.equal(canBeginSendingDrafts(withUnfinished, 'session-1', ['draft-1']), true);
  assert.equal(canBeginSendingDrafts(withUnfinished, 'session-1', ['draft-1', 'draft-2']), false);
  assert.equal(beginSendingDrafts(withUnfinished, 'session-1', ['draft-1', 'draft-2']), withUnfinished);
  assert.equal(draftOf(withUnfinished, 'draft-1').status, 'ready');
  assert.equal(canBeginSendingDrafts(one, 'session-2', ['draft-1']), false);
  assert.equal(beginSendingDrafts(one, 'session-2', ['draft-1']), one);
  assert.equal(canBeginSendingDrafts(one, 'session-1', []), false);
  assert.equal(canBeginSendingDrafts(one, 'session-1', ['draft-1', 'draft-1']), false);
  assert.equal(canBeginSendingDrafts(one, 'session-1', ['missing']), false);
  const sending = beginSendingDrafts(one, 'session-1', ['draft-1']);
  assert.equal(draftOf(sending, 'draft-1').status, 'sending');
  assert.equal(draftOf(one, 'draft-1').status, 'ready', 'old state unchanged');
  // already sending cannot begin again
  assert.equal(canBeginSendingDrafts(sending, 'session-1', ['draft-1']), false);
  assert.equal(beginSendingDrafts(sending, 'session-1', ['draft-1']), sending);
  // receipt content is available for ready/sending drafts, in requested order
  const two = markDraftUploadReady(addUploadingDraft(one, draftInput('draft-2')),
    'draft-2', { receiptId: 'receipt-2', storedBytes: 10 });
  const both = beginSendingDrafts(two, 'session-1', ['draft-2', 'draft-1']);
  assert.deepEqual(buildReceiptContentParts(two, 'session-1', ['draft-2', 'draft-1']), [
    { type: 'file', receiptId: 'receipt-2' }, { type: 'file', receiptId: 'receipt-1' },
  ]);
  assert.deepEqual(buildReceiptContentParts(both, 'session-1', ['draft-1', 'draft-2']), [
    { type: 'file', receiptId: 'receipt-1' }, { type: 'file', receiptId: 'receipt-2' },
  ]);
  assert.equal(buildReceiptContentParts(two, 'session-1', ['draft-1', 'draft-1']), null);
  assert.equal(buildReceiptContentParts(two, 'session-1', ['draft-1', 'missing']), null);
  assert.equal(buildReceiptContentParts(two, 'session-2', ['draft-1']), null);
  assert.equal(buildReceiptContentParts(withUnfinished, 'session-1', ['draft-1', 'draft-2']), null);
});

test('reducer: accepted send removes only sending drafts and retires their receipts', () => {
  const one = readyState('draft-1', 'receipt-1');
  const two = markDraftUploadReady(addUploadingDraft(one, draftInput('draft-2')),
    'draft-2', { receiptId: 'receipt-2', storedBytes: 10 });
  const three = markDraftUploadReady(addUploadingDraft(two, draftInput('draft-3')),
    'draft-3', { receiptId: 'receipt-3', storedBytes: 10 });
  const sending = beginSendingDrafts(three, 'session-1', ['draft-1', 'draft-2']);
  const settled = settleDraftsAccepted(sending, ['draft-1', 'draft-2']);
  assert.equal(settled.drafts.length, 1);
  assert.equal(settled.drafts[0].id, 'draft-3');
  assert.equal(draftOf(settled, 'draft-3').status, 'ready');
  assert.deepEqual(settled.retiredReceipts.sort(), ['receipt-1', 'receipt-2']);
  assert.equal(isReceiptRetired(settled, 'receipt-1'), true);
  assert.equal(isReceiptRetired(settled, 'receipt-3'), false);
  // idempotent: earlier state still says sending and its receipts are untouched
  assert.equal(draftOf(sending, 'draft-1').status, 'sending');
  assert.deepEqual(sending.retiredReceipts, []);
  assert.equal(settleDraftsAccepted(settled, ['draft-1', 'draft-2']), settled);
  // a ready (not sending) draft is not removed by an accepted settlement
  const noop = settleDraftsAccepted(three, ['draft-3']);
  assert.equal(noop.drafts.length, 3);
  assert.deepEqual(noop.retiredReceipts, []);
  // a retired receipt cannot be attached to a new draft
  const fresh = addUploadingDraft(settled, draftInput('draft-4'));
  assert.equal(markDraftUploadReady(fresh, 'draft-4', {
    receiptId: 'receipt-1', storedBytes: 10,
  }), fresh);
  assert.equal(canBeginSendingDrafts(fresh, 'session-1', ['draft-4']), false);
  assert.equal(buildReceiptContentParts(fresh, 'session-1', ['draft-4']), null);
});

test('reducer: rejected send keeps drafts for an explicit retry; FILE_NOT_STAGED drops the dead receipt', () => {
  const one = readyState('draft-1', 'receipt-1');
  const sending = beginSendingDrafts(one, 'session-1', ['draft-1']);
  const rejected = settleDraftsRejected(sending, ['draft-1'], 'MODEL_DOES_NOT_SUPPORT_IMAGES', '当前模型不支持图片');
  const draft = draftOf(rejected, 'draft-1');
  assert.equal(draft.status, 'send-failed');
  assert.equal(draft.receiptId, 'receipt-1');
  assert.equal(draft.reason, 'MODEL_DOES_NOT_SUPPORT_IMAGES');
  assert.equal(draft.message, '当前模型不支持图片');
  assert.equal(isReceiptRetired(rejected, 'receipt-1'), false);
  assert.equal(canBeginSendingDrafts(rejected, 'session-1', ['draft-1']), false);
  assert.equal(buildReceiptContentParts(rejected, 'session-1', ['draft-1']), null);
  const reset = resetRejectedDrafts(rejected, ['draft-1']);
  assert.equal(draftOf(reset, 'draft-1').status, 'ready');
  assert.equal(draftOf(reset, 'draft-1').receiptId, 'receipt-1');
  assert.equal(draftOf(reset, 'draft-1').message, '');
  assert.equal(canBeginSendingDrafts(reset, 'session-1', ['draft-1']), true);
  assert.equal(draftOf(sending, 'draft-1').status, 'sending', 'previous state untouched');
  const retried = beginSendingDrafts(reset, 'session-1', ['draft-1']);
  assert.equal(draftOf(retried, 'draft-1').status, 'sending');

  const dead = settleDraftsRejected(sending, ['draft-1'], 'FILE_NOT_STAGED', '附件已失效');
  assert.equal(draftOf(dead, 'draft-1').status, 'send-failed');
  assert.equal(draftOf(dead, 'draft-1').receiptId, '');
  assert.equal(draftOf(dead, 'draft-1').storedBytes, 0);
  assert.equal(isReceiptRetired(dead, 'receipt-1'), true);
  assert.equal(resetRejectedDrafts(dead, ['draft-1']), dead);
  assert.equal(canBeginSendingDrafts(dead, 'session-1', ['draft-1']), false);
  // unknown ids / non-sending statuses are left alone
  assert.equal(settleDraftsRejected(one, ['draft-1'], 'X', 'y'), one);
  assert.equal(resetRejectedDrafts(one, ['draft-1']), one);
});

test('reducer: uncertain send keeps the draft and receipt but blocks reuse until reconciled; removal retires it', () => {
  const one = readyState('draft-1', 'receipt-1');
  const sending = beginSendingDrafts(one, 'session-1', ['draft-1']);
  const uncertain = settleDraftsUncertain(sending, ['draft-1'], '结果未知');
  const draft = draftOf(uncertain, 'draft-1');
  assert.equal(draft.status, 'uncertain');
  assert.equal(draft.receiptId, 'receipt-1');
  assert.equal(draft.message, '结果未知');
  assert.equal(canBeginSendingDrafts(uncertain, 'session-1', ['draft-1']), false);
  assert.equal(beginSendingDrafts(uncertain, 'session-1', ['draft-1']), uncertain);
  assert.equal(buildReceiptContentParts(uncertain, 'session-1', ['draft-1']), null);
  assert.equal(resetRejectedDrafts(uncertain, ['draft-1']), uncertain);
  assert.equal(resetUploadFailedDraft(uncertain, 'draft-1'), uncertain);
  // The observed user/message echo reconciles the uncertain attempt: only then
  // does settleDraftsAccepted retire the draft and its receipt.
  const reconciled = settleDraftsAccepted(uncertain, ['draft-1']);
  assert.equal(reconciled.drafts.length, 0);
  assert.deepEqual(reconciled.retiredReceipts, ['receipt-1']);
  const removed = removeAttachmentDraft(uncertain, 'draft-1');
  assert.equal(removed.drafts.length, 0);
  assert.deepEqual(removed.retiredReceipts, ['receipt-1']);
  assert.equal(isReceiptRetired(removed, 'receipt-1'), true);
});

test('reducer: removal retires only ready/sending receipts; upload-failed drafts can be removed freely', () => {
  const ready = readyState('draft-1', 'receipt-1');
  const removed = removeAttachmentDraft(ready, 'draft-1');
  assert.deepEqual(removed, { drafts: [], retiredReceipts: ['receipt-1'] });
  assert.equal(removeAttachmentDraft(ready, 'missing'), ready);
  const uploading = addUploadingDraft(emptyAttachmentDraftState(), draftInput('draft-1'));
  assert.deepEqual(removeAttachmentDraft(uploading, 'draft-1'), { drafts: [], retiredReceipts: [] });
  const failed = markDraftUploadFailed(uploading, 'draft-1', 'upload', '失败');
  assert.deepEqual(removeAttachmentDraft(failed, 'draft-1'), { drafts: [], retiredReceipts: [] });
  // sending draft removal retires its receipt too, so a stale copy cannot reuse it
  const sending = beginSendingDrafts(ready, 'session-1', ['draft-1']);
  const removedSending = removeAttachmentDraft(sending, 'draft-1');
  assert.deepEqual(removedSending, { drafts: [], retiredReceipts: ['receipt-1'] });
  // a fresh draft cannot bind a retired receipt
  const fresh = addUploadingDraft(removed, draftInput('draft-2'));
  assert.equal(markDraftUploadReady(fresh, 'draft-2', { receiptId: 'receipt-1', storedBytes: 1 }), fresh);
});

test('reducer: auth loss makes every still-uploading draft retryable and leaves settled drafts alone', () => {
  let mixed = addUploadingDraft(emptyAttachmentDraftState(), draftInput('uploading-file'));
  mixed = addUploadingDraft(mixed, draftInput('uploading-image', {
    kind: 'image', name: 'pic.png', mediaType: 'image/png', bytes: 12,
  }));
  mixed = addUploadingDraft(mixed, draftInput('ready-file'));
  mixed = markDraftUploadReady(mixed, 'ready-file', {
    receiptId: 'receipt-ready', storedBytes: 10,
  });
  mixed = addUploadingDraft(mixed, draftInput('sending-draft'));
  mixed = markDraftUploadReady(mixed, 'sending-draft', {
    receiptId: 'receipt-sending', storedBytes: 10,
  });
  mixed = beginSendingDrafts(mixed, 'session-1', ['sending-draft']);
  mixed = addUploadingDraft(mixed, draftInput('failed-draft'));
  mixed = markDraftUploadFailed(mixed, 'failed-draft', 'upload', '已有失败');
  const before = JSON.parse(JSON.stringify(mixed));

  const stopped = markAllUploadingDraftsFailed(
    mixed, 'auth-cancelled', '登录或权限已失效，本机已停止该附件上传；草稿已保留。');
  assert.equal(stopped.drafts.length, 5);
  for (const id of ['uploading-image', 'uploading-file']) {
    const draft = draftOf(stopped, id);
    assert.equal(draft.status, 'upload-failed');
    assert.equal(draft.reason, 'auth-cancelled');
    assert.equal(draft.message, '登录或权限已失效，本机已停止该附件上传；草稿已保留。');
    assert.equal(draft.receiptId, '');
    assert.equal(draft.storedBytes, 0);
    assert.equal(canBeginSendingDrafts(stopped, 'session-1', [id]), false);
    assert.equal(resetUploadFailedDraft(stopped, id) !== stopped, true);
  }
  assert.equal(draftOf(stopped, 'uploading-image').name, 'pic.png');
  assert.equal(draftOf(stopped, 'uploading-image').mediaType, 'image/png');
  assert.equal(draftOf(stopped, 'uploading-image').bytes, 12);
  assert.equal(draftOf(stopped, 'uploading-file').bytes, 10);
  assert.equal(draftOf(stopped, 'sending-draft').status, 'sending');
  assert.equal(draftOf(stopped, 'sending-draft').receiptId, 'receipt-sending');
  assert.equal(draftOf(stopped, 'ready-file').status, 'ready');
  assert.equal(draftOf(stopped, 'ready-file').receiptId, 'receipt-ready');
  assert.equal(draftOf(stopped, 'failed-draft').status, 'upload-failed');
  assert.equal(draftOf(stopped, 'failed-draft').message, '已有失败');
  assert.equal(draftOf(stopped, 'uploading-file').status, 'upload-failed');
  assert.deepEqual(JSON.parse(JSON.stringify(mixed)), before, 'input state is not mutated');
  assert.equal(markAllUploadingDraftsFailed(stopped, 'auth-cancelled', 'ignored'), stopped);
});

test('reducer helpers never mutate the input state arrays or objects', () => {
  const one = readyState('draft-1', 'receipt-1');
  const before = JSON.parse(JSON.stringify(one));
  beginSendingDrafts(one, 'session-1', ['draft-1']);
  settleDraftsAccepted(one, ['draft-1']);
  settleDraftsRejected(one, ['draft-1'], 'X', 'y');
  settleDraftsUncertain(one, ['draft-1'], 'z');
  removeAttachmentDraft(one, 'draft-1');
  const withTwo = markDraftUploadReady(addUploadingDraft(one, draftInput('draft-2')),
    'draft-2', { receiptId: 'receipt-2', storedBytes: 2 });
  beginSendingDrafts(withTwo, 'session-1', ['draft-1', 'draft-2']);
  settleDraftsAccepted(withTwo, ['draft-1', 'draft-2']);
  assert.deepEqual(JSON.parse(JSON.stringify(one)), before);
  assert.equal(one.drafts.length, 1);
  assert.equal(one.drafts[0].status, 'ready');
  assert.deepEqual(one.retiredReceipts, []);
});

test('local image sniffing recognizes only the four whitelist containers', () => {
  assert.equal(sniffImageMediaType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'image/png');
  assert.equal(sniffImageMediaType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(sniffImageMediaType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])), 'image/gif');
  assert.equal(sniffImageMediaType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61])), 'image/gif');
  const webp = new Uint8Array(16);
  webp.set([0x52, 0x49, 0x46, 0x46], 0);
  webp.set([0x57, 0x45, 0x42, 0x50], 8);
  assert.equal(sniffImageMediaType(webp), 'image/webp');
  assert.equal(sniffImageMediaType(new Uint8Array([0x89, 0x50, 0x4e])), null);
  assert.equal(sniffImageMediaType(new Uint8Array([0x25, 0x50, 0x44, 0x46])), null);
  assert.equal(sniffImageMediaType(new Uint8Array()), null);
});

test('picker URI display leaf never exposes the full URI and decodes safely', () => {
  assert.equal(attachmentNameFromUri('file://media/Photo/12/IMG_1/%E7%8C%AB%E5%92%AA.png'), '猫咪.png');
  assert.equal(attachmentNameFromUri('file://media/Photo/12/a.jpg?token=secret#frag'), 'a.jpg');
  assert.equal(attachmentNameFromUri('file://media/Photo/%E0%A4%A.png', '图片'), '%E0%A4%A.png');
  assert.equal(attachmentNameFromUri('file://media/Photo/', '图片'), '图片');
  const name: string = attachmentNameFromUri('file://media/Photo/12/IMG_1/a%2Fb.png', '图片');
  assert.ok(!name.includes('/'), 'separator is stripped or fallback used');
  assert.ok(!name.includes('token='));
});

test('accepted reconciliation also retires a send-failed draft after a persisted echo', () => {
  const uploading = addUploadingDraft(emptyAttachmentDraftState(), draftInput('draft-1'));
  const ready = markDraftUploadReady(uploading, 'draft-1', { receiptId: 'receipt-1', storedBytes: 10 });
  const sending = beginSendingDrafts(ready, 'session-1', ['draft-1']);
  const failed = settleDraftsRejected(sending, ['draft-1'], 'MODEL_DOES_NOT_SUPPORT_IMAGES', 'model');
  assert.equal(findAttachmentDraft(failed, 'draft-1')?.status, 'send-failed');
  const reconciled = settleDraftsAccepted(failed, ['draft-1']);
  assert.equal(reconciled.drafts.length, 0);
  assert.deepEqual(reconciled.retiredReceipts, ['receipt-1']);
  // other failed drafts stay too; only the listed id is reconciled
  const two = addUploadingDraft(emptyAttachmentDraftState(), draftInput('draft-2'));
  const twoReady = markDraftUploadReady(two, 'draft-2', { receiptId: 'receipt-2', storedBytes: 2 });
  const twoSending = beginSendingDrafts(twoReady, 'session-1', ['draft-2']);
  const twoFailed = settleDraftsRejected(twoSending, ['draft-2'], 'X', 'y');
  assert.equal(settleDraftsAccepted(twoFailed, ['draft-1']), twoFailed);
});
