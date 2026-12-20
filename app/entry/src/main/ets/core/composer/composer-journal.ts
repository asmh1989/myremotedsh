/**
 * P2-04 MF-2: versioned, bounded, opt-in local draft+sending journal.
 *
 * The old `composer-drafts.ts` envelope (v1) stored only text. That meant a
 * Host send whose HTTP receipt never arrived could be restored as an ordinary
 * sendable draft after the page/process was rebuilt (MF-2). This module stores
 * two things in one atomically replaced Asset Store secret:
 *
 *   - drafts: the current per-session text plus an opaque `version` token
 *     generated for every user edit;
 *   - sends: a minimal, non-replayable marker for an attempt that may have
 *     reached the Host: requestId, local attempt number, the bound draft
 *     version, whether it was queue mode, and whether any attachment was in
 *     the attempt. Attachment ids/bytes, credentials, URLs and request bodies
 *     are deliberately NOT stored.
 *
 * Schema v2 (short keys keep the 800-byte budget usable):
 *   {"v":2,
 *    "d":[{"s":sessionId,"t":text,"g":draftVersion[, "l":true]}],
 *    "p":[{"s":sessionId,"r":requestId,"a":attempt,"g":draftVersion,
 *          "q":true?,"x":true?}]}
 * `l` marks a draft migrated from the old unmarked v1 envelope; `q` is queue
 * mode; `x` says "the attempt contained attachments". `p` is optional for an
 * empty send list. Missing q/x/l mean false.
 *
 * Budget rules: all send markers are mandatory. Ordinary drafts are chosen
 * newest-first only from the space left; a pending session's current draft is
 * pinned ahead of all ordinary drafts. If the mandatory send markers alone do
 * not fit, serialization returns '' and the caller must refuse the send (never
 * silently drop a guard). A marker may deliberately have no matching draft
 * record after its text was consumed/accepted; the version token is still
 * retained and the caller checks the draft at preflight.
 *
 * This file has no storage, transport, UI, time or random dependencies, so the
 * tests can drive every transition directly.
 */
export const COMPOSER_JOURNAL_VERSION: number = 2;
/** Same 800-byte safety budget as the v1 envelope; Asset Store secrets cap at 1024. */
export const COMPOSER_JOURNAL_BUDGET_BYTES: number = 800;
export const COMPOSER_JOURNAL_MAX_DRAFTS: number = 20;
export const COMPOSER_JOURNAL_MAX_SESSION_ID_CHARS: number = 200;
export const COMPOSER_JOURNAL_MAX_DRAFT_CHARS: number = 20000;
export const COMPOSER_JOURNAL_MAX_VERSION_CHARS: number = 64;
export const COMPOSER_JOURNAL_MAX_REQUEST_ID_CHARS: number = 128;
export const COMPOSER_JOURNAL_LEGACY_DRAFT_VERSION_PREFIX: string = 'legacy-v1-';
const MAX_RAW_CHARS: number = 24000;

export interface ComposerJournalDraft {
  readonly sessionId: string;
  readonly text: string;
  readonly version: string;
  /** True only for an old v1 draft that had no send marker at all. */
  readonly legacy: boolean;
}

export interface ComposerJournalSend {
  readonly sessionId: string;
  readonly requestId: string;
  readonly attempt: number;
  readonly draftVersion: string;
  readonly queued: boolean;
  readonly hadAttachments: boolean;
}

export interface ComposerJournalState {
  readonly drafts: ComposerJournalDraft[];
  readonly sends: ComposerJournalSend[];
}

export interface ComposerJournalParseResult {
  readonly ok: boolean;
  readonly state: ComposerJournalState;
  readonly migratedLegacy: boolean;
}

interface StoredDraftShape {
  readonly s?: string;
  readonly t?: string;
  readonly g?: string;
  readonly l?: boolean;
}

interface StoredSendShape {
  readonly s?: string;
  readonly r?: string;
  readonly a?: number;
  readonly g?: string;
  readonly q?: boolean;
  readonly x?: boolean;
}

interface StoredEnvelopeShape {
  readonly v?: number;
  readonly d?: StoredDraftShape[];
  readonly p?: StoredSendShape[];
}

interface LegacyEnvelopeShape {
  readonly v?: number;
  readonly items?: Object[];
}

interface LegacyDraftShape {
  readonly sessionId?: string;
  readonly text?: string;
}

interface LegacyDraft {
  readonly sessionId: string;
  readonly text: string;
}

/**
 * Local copy of the v1 UTF-8 counter. Keeping this module runtime-import-free
 * is required: Node's test runner resolves the extensionless app imports only
 * for type imports, while ArkTS cannot use `.ts` import specifiers.
 */
function journalUtf8ByteLength(text: string): number {
  let bytes: number = 0;
  for (let i: number = 0; i < text.length; i++) {
    const code: number = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < text.length) {
      const next: number = text.charCodeAt(i + 1);
      if (next >= 0xDC00 && next <= 0xDFFF) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function parseLegacyV1Drafts(items: Object[]): LegacyDraft[] {
  let result: LegacyDraft[] = [];
  for (let i: number = 0; i < items.length; i++) {
    const raw: LegacyDraftShape = items[i] as LegacyDraftShape;
    if (raw === null || raw === undefined || typeof raw !== 'object'
      || typeof raw.sessionId !== 'string' || raw.sessionId.length === 0
      || raw.sessionId.length > COMPOSER_JOURNAL_MAX_SESSION_ID_CHARS
      || typeof raw.text !== 'string' || raw.text.length === 0
      || raw.text.length > COMPOSER_JOURNAL_MAX_DRAFT_CHARS
      || raw.text.trim().length === 0) {
      continue;
    }
    const next: LegacyDraft[] = [];
    for (let k: number = 0; k < result.length; k++) {
      if (result[k].sessionId !== raw.sessionId) {
        next.push(result[k]);
      }
    }
    next.push({ sessionId: raw.sessionId, text: raw.text });
    result = next;
  }
  while (result.length > COMPOSER_JOURNAL_MAX_DRAFTS) {
    result.shift();
  }
  while (result.length > 0
    && journalUtf8ByteLength(JSON.stringify({ v: 1, items: result }))
      > COMPOSER_JOURNAL_BUDGET_BYTES) {
    result.shift();
  }
  return result;
}

export function emptyComposerJournalState(): ComposerJournalState {
  return { drafts: [], sends: [] };
}

function emptyState(): ComposerJournalState {
  return emptyComposerJournalState();
}

function isNonEmptyString(value: Object | undefined, maxChars: number): boolean {
  return typeof value === 'string' && (value as string).length > 0
    && (value as string).length <= maxChars;
}

function validDraftFields(sessionId: string, text: string, version: string): boolean {
  return sessionId.length > 0 && sessionId.length <= COMPOSER_JOURNAL_MAX_SESSION_ID_CHARS
    && text.length <= COMPOSER_JOURNAL_MAX_DRAFT_CHARS
    && version.length > 0 && version.length <= COMPOSER_JOURNAL_MAX_VERSION_CHARS;
}

function validSendFields(send: ComposerJournalSend): boolean {
  return send.sessionId.length > 0
    && send.sessionId.length <= COMPOSER_JOURNAL_MAX_SESSION_ID_CHARS
    && send.requestId.length > 0
    && send.requestId.length <= COMPOSER_JOURNAL_MAX_REQUEST_ID_CHARS
    && send.draftVersion.length > 0
    && send.draftVersion.length <= COMPOSER_JOURNAL_MAX_VERSION_CHARS
    && Number.isInteger(send.attempt) && send.attempt >= 1 && send.attempt <= 2147483647;
}

function toStoredDraft(draft: ComposerJournalDraft): StoredDraftShape {
  const shape: { s: string; t: string; g: string; l?: boolean } = {
    s: draft.sessionId,
    t: draft.text,
    g: draft.version,
  };
  if (draft.legacy) {
    shape.l = true;
  }
  return shape;
}

function toStoredSend(send: ComposerJournalSend): StoredSendShape {
  const shape: { s: string; r: string; a: number; g: string; q?: boolean; x?: boolean } = {
    s: send.sessionId,
    r: send.requestId,
    a: send.attempt,
    g: send.draftVersion,
  };
  if (send.queued) {
    shape.q = true;
  }
  if (send.hadAttachments) {
    shape.x = true;
  }
  return shape;
}

function encodeV2(drafts: ComposerJournalDraft[], sends: ComposerJournalSend[]): string {
  const storedDrafts: StoredDraftShape[] = [];
  for (let i: number = 0; i < drafts.length; i++) {
    storedDrafts.push(toStoredDraft(drafts[i]));
  }
  const storedSends: StoredSendShape[] = [];
  for (let i: number = 0; i < sends.length; i++) {
    storedSends.push(toStoredSend(sends[i]));
  }
  return JSON.stringify({ v: COMPOSER_JOURNAL_VERSION, d: storedDrafts, p: storedSends });
}

/**
 * Serialize a bounded snapshot. Returns '' when the mandatory send markers
 * themselves cannot be represented; never evicts a send to make room.
 *
 * `drafts` order is oldest -> newest (the page appends on edit). Sends keep
 * their input order. Ordinary drafts are considered newest-first and skipped
 * if they do not fit; a draft for a session with a pending send is considered
 * before ordinary drafts, so a stale ordinary snapshot cannot evict it.
 */
export function serializeComposerJournal(state: ComposerJournalState): string {
  if (state === null || state === undefined || !Array.isArray(state.drafts)
    || !Array.isArray(state.sends)) {
    return '';
  }
  if (state.sends.length > COMPOSER_JOURNAL_MAX_DRAFTS) {
    return '';
  }
  const sends: ComposerJournalSend[] = [];
  const sendSessions: string[] = [];
  const requestIds: string[] = [];
  for (let i: number = 0; i < state.sends.length; i++) {
    const send: ComposerJournalSend = state.sends[i];
    if (send === null || send === undefined || !validSendFields(send)) {
      return '';
    }
    if (sendSessions.indexOf(send.sessionId) >= 0 || requestIds.indexOf(send.requestId) >= 0) {
      return '';
    }
    sends.push({
      sessionId: send.sessionId,
      requestId: send.requestId,
      attempt: send.attempt,
      draftVersion: send.draftVersion,
      queued: send.queued === true,
      hadAttachments: send.hadAttachments === true,
    });
    sendSessions.push(send.sessionId);
    requestIds.push(send.requestId);
  }
  if (journalUtf8ByteLength(encodeV2([], sends)) > COMPOSER_JOURNAL_BUDGET_BYTES) {
    return '';
  }

  // Normalize drafts: valid, unique (later wins), and re-append the winner so
  // order remains least-recently-edited -> most-recently-edited.
  let normalized: ComposerJournalDraft[] = [];
  for (let i: number = 0; i < state.drafts.length; i++) {
    const raw: ComposerJournalDraft = state.drafts[i];
    if (raw === null || raw === undefined || typeof raw.sessionId !== 'string'
      || typeof raw.text !== 'string' || typeof raw.version !== 'string'
      || !validDraftFields(raw.sessionId, raw.text, raw.version)) {
      continue;
    }
    const next: ComposerJournalDraft[] = [];
    for (let k: number = 0; k < normalized.length; k++) {
      if (normalized[k].sessionId !== raw.sessionId) {
        next.push(normalized[k]);
      }
    }
    next.push({
      sessionId: raw.sessionId,
      text: raw.text,
      version: raw.version,
      legacy: raw.legacy === true,
    });
    normalized = next;
  }

  const selected: boolean[] = [];
  for (let i: number = 0; i < normalized.length; i++) {
    selected.push(false);
  }
  let selectedCount: number = 0;

  // Pinned first: the current draft of any session with a pending/uncertain
  // send. Blank text is allowed only for such a pinned record (attachment-only
  // attempts still need their version token persisted).
  for (let i: number = normalized.length - 1; i >= 0 && selectedCount < COMPOSER_JOURNAL_MAX_DRAFTS; i--) {
    const draft: ComposerJournalDraft = normalized[i];
    if (sendSessions.indexOf(draft.sessionId) < 0) {
      continue;
    }
    selected[i] = true;
    if (journalUtf8ByteLength(encodeV2(selectedDrafts(normalized, selected), sends)) > COMPOSER_JOURNAL_BUDGET_BYTES) {
      selected[i] = false;
    } else {
      selectedCount += 1;
    }
  }

  // Ordinary drafts next, newest first; blank ordinary drafts are not persisted.
  for (let i: number = normalized.length - 1; i >= 0 && selectedCount < COMPOSER_JOURNAL_MAX_DRAFTS; i--) {
    if (selected[i]) {
      continue;
    }
    const draft: ComposerJournalDraft = normalized[i];
    if (draft.text.trim().length === 0) {
      continue;
    }
    selected[i] = true;
    if (journalUtf8ByteLength(encodeV2(selectedDrafts(normalized, selected), sends)) > COMPOSER_JOURNAL_BUDGET_BYTES) {
      selected[i] = false;
    } else {
      selectedCount += 1;
    }
  }

  const payload: string = encodeV2(selectedDrafts(normalized, selected), sends);
  return journalUtf8ByteLength(payload) <= COMPOSER_JOURNAL_BUDGET_BYTES ? payload : '';
}

function selectedDrafts(drafts: ComposerJournalDraft[], selected: boolean[]): ComposerJournalDraft[] {
  const result: ComposerJournalDraft[] = [];
  for (let i: number = 0; i < drafts.length; i++) {
    if (selected[i]) {
      result.push(drafts[i]);
    }
  }
  return result;
}

function parseV1(parsed: LegacyEnvelopeShape): ComposerJournalParseResult {
  if (parsed === null || parsed === undefined || typeof parsed !== 'object'
    || parsed.v !== 1 || !Array.isArray(parsed.items)) {
    return { ok: false, state: emptyState(), migratedLegacy: false };
  }
  // Existing v1 parser is deliberately tolerant of malformed individual
  // entries; only its valid drafts migrate, marked as unverified legacy text.
  const old: LegacyDraft[] = parseLegacyV1Drafts(parsed.items);
  const drafts: ComposerJournalDraft[] = [];
  for (let i: number = 0; i < old.length; i++) {
    drafts.push({
      sessionId: old[i].sessionId,
      text: old[i].text,
      version: COMPOSER_JOURNAL_LEGACY_DRAFT_VERSION_PREFIX + i,
      legacy: true,
    });
  }
  return { ok: true, state: { drafts: drafts, sends: [] }, migratedLegacy: drafts.length > 0 };
}

function parseV2(parsed: StoredEnvelopeShape): ComposerJournalParseResult {
  if (parsed === null || parsed === undefined || typeof parsed !== 'object'
    || parsed.v !== COMPOSER_JOURNAL_VERSION || !Array.isArray(parsed.d)) {
    return { ok: false, state: emptyState(), migratedLegacy: false };
  }
  const rawSends: StoredSendShape[] = parsed.p === undefined ? [] : parsed.p;
  if (!Array.isArray(rawSends)) {
    return { ok: false, state: emptyState(), migratedLegacy: false };
  }
  if (parsed.d.length > COMPOSER_JOURNAL_MAX_DRAFTS
    || rawSends.length > COMPOSER_JOURNAL_MAX_DRAFTS) {
    // The writer has the same cap. More entries than it can ever produce is
    // ambiguous/tampered vault state, not something to silently truncate.
    return { ok: false, state: emptyState(), migratedLegacy: false };
  }
  const drafts: ComposerJournalDraft[] = [];
  const draftSessions: string[] = [];
  for (let i: number = 0; i < parsed.d.length; i++) {
    const entry: StoredDraftShape = parsed.d[i];
    if (entry === null || entry === undefined || typeof entry !== 'object'
      || typeof entry.s !== 'string' || typeof entry.t !== 'string'
      || typeof entry.g !== 'string'
      || (entry.l !== undefined && typeof entry.l !== 'boolean')) {
      return { ok: false, state: emptyState(), migratedLegacy: false };
    }
    if (!validDraftFields(entry.s, entry.t, entry.g)) {
      return { ok: false, state: emptyState(), migratedLegacy: false };
    }
    // Duplicate session ids are ambiguous persisted state: fail closed rather
    // than pick one and potentially overwrite a newer draft with an older one.
    if (draftSessions.indexOf(entry.s) >= 0) {
      return { ok: false, state: emptyState(), migratedLegacy: false };
    }
    draftSessions.push(entry.s);
    drafts.push({
      sessionId: entry.s,
      text: entry.t,
      version: entry.g,
      legacy: entry.l === true,
    });
  }
  const sends: ComposerJournalSend[] = [];
  const sendSessions: string[] = [];
  const requestIds: string[] = [];
  for (let i: number = 0; i < rawSends.length; i++) {
    const entry: StoredSendShape = rawSends[i];
    if (entry === null || entry === undefined || typeof entry !== 'object'
      || typeof entry.s !== 'string' || typeof entry.r !== 'string'
      || typeof entry.a !== 'number' || typeof entry.g !== 'string'
      || (entry.q !== undefined && typeof entry.q !== 'boolean')
      || (entry.x !== undefined && typeof entry.x !== 'boolean')) {
      return { ok: false, state: emptyState(), migratedLegacy: false };
    }
    const send: ComposerJournalSend = {
      sessionId: entry.s,
      requestId: entry.r,
      attempt: entry.a,
      draftVersion: entry.g,
      queued: entry.q === true,
      hadAttachments: entry.x === true,
    };
    if (!validSendFields(send) || sendSessions.indexOf(send.sessionId) >= 0
      || requestIds.indexOf(send.requestId) >= 0) {
      return { ok: false, state: emptyState(), migratedLegacy: false };
    }
    sendSessions.push(send.sessionId);
    requestIds.push(send.requestId);
    sends.push(send);
  }
  return { ok: true, state: { drafts: drafts, sends: sends }, migratedLegacy: false };
}

/**
 * Strict v2 parser with explicit v1 migration. Any malformed/duplicate send
 * marker fails closed (`ok:false`) so the page never treats an unreadable
 * vault as "no pending sends" and overwrite it. v1 has no markers by design;
 * its drafts are returned as legacy/unverified and are never mistaken for a
 * confirmed send record.
 */
export function parseComposerJournal(raw: string): ComposerJournalParseResult {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_RAW_CHARS
    || journalUtf8ByteLength(raw) > COMPOSER_JOURNAL_BUDGET_BYTES) {
    return { ok: false, state: emptyState(), migratedLegacy: false };
  }
  let parsed: Object | null = null;
  try {
    parsed = JSON.parse(raw) as Object;
  } catch (error) {
    return { ok: false, state: emptyState(), migratedLegacy: false };
  }
  if (parsed === null || parsed === undefined || typeof parsed !== 'object') {
    return { ok: false, state: emptyState(), migratedLegacy: false };
  }
  const envelope = parsed as StoredEnvelopeShape;
  if (envelope.v === 1) {
    return parseV1(parsed as LegacyEnvelopeShape);
  }
  if (envelope.v !== COMPOSER_JOURNAL_VERSION) {
    return { ok: false, state: emptyState(), migratedLegacy: false };
  }
  return parseV2(envelope);
}

/** Current draft record for a session, or null (lookup never inserts). */
export function composerJournalDraftFor(
  drafts: ComposerJournalDraft[],
  sessionId: string,
): ComposerJournalDraft | null {
  for (let i: number = 0; i < drafts.length; i++) {
    if (drafts[i].sessionId === sessionId) {
      return drafts[i];
    }
  }
  return null;
}

export function composerJournalDraftText(drafts: ComposerJournalDraft[], sessionId: string): string {
  const draft: ComposerJournalDraft | null = composerJournalDraftFor(drafts, sessionId);
  return draft === null ? '' : draft.text;
}

/**
 * Immutable per-session draft update. `version` is required and should be a
 * fresh opaque token on every real user edit (or restore). Empty text removes
 * the record unless `keepEmpty` is true (used only to persist a version token
 * for an attachment-only in-flight attempt).
 */
export function setComposerJournalDraft(
  drafts: ComposerJournalDraft[],
  sessionId: string,
  text: string,
  version: string,
  legacy: boolean = false,
  keepEmpty: boolean = false,
): ComposerJournalDraft[] {
  if (sessionId.length === 0 || version.length === 0) {
    return drafts;
  }
  const next: ComposerJournalDraft[] = [];
  for (let i: number = 0; i < drafts.length; i++) {
    if (drafts[i].sessionId !== sessionId) {
      next.push(drafts[i]);
    }
  }
  if (text.length > 0 || keepEmpty) {
    next.push({ sessionId: sessionId, text: text, version: version, legacy: legacy });
  }
  return next;
}

/** Clear only a draft whose version still matches the bound attempt version. */
export function clearComposerJournalDraftIfVersion(
  drafts: ComposerJournalDraft[],
  sessionId: string,
  version: string,
): ComposerJournalDraft[] {
  const current: ComposerJournalDraft | null = composerJournalDraftFor(drafts, sessionId);
  if (current === null || version.length === 0 || current.version !== version) {
    return drafts;
  }
  return setComposerJournalDraft(drafts, sessionId, '', version, false, false);
}

/**
 * Loaded drafts merge under drafts already in memory (an edit made while the
 * opt-in load was running wins). The result preserves base order and appends
 * any new overlay records at the newest end.
 *
 * `clearedSessionIds` are sessions whose text was explicitly edited to empty
 * while the async load was pending. An empty edit deletes the draft record,
 * so the overlay alone cannot show that deletion; without this tombstone the
 * old loaded text would be restored into the now-empty composer. A newer
 * non-empty overlay record for the same session is still applied (typing
 * again after clearing wins); only the loaded base record is suppressed.
 */
export function mergeComposerJournalDrafts(
  base: ComposerJournalDraft[],
  overlay: ComposerJournalDraft[],
  clearedSessionIds: string[] = [],
): ComposerJournalDraft[] {
  let merged: ComposerJournalDraft[] = [];
  for (let i: number = 0; i < base.length; i++) {
    if (clearedSessionIds.indexOf(base[i].sessionId) >= 0) {
      continue;
    }
    merged = setComposerJournalDraft(
      merged, base[i].sessionId, base[i].text, base[i].version, base[i].legacy, true);
  }
  for (let i: number = 0; i < overlay.length; i++) {
    merged = setComposerJournalDraft(
      merged, overlay[i].sessionId, overlay[i].text, overlay[i].version, overlay[i].legacy, true);
  }
  return merged;
}

/** True when the acknowledged payload still contains exactly this draft/version. */
export function composerJournalPayloadContainsDraft(
  payload: string,
  sessionId: string,
  text: string,
  version: string,
): boolean {
  const parsed: ComposerJournalParseResult = parseComposerJournal(payload);
  if (!parsed.ok) {
    return false;
  }
  const draft: ComposerJournalDraft | null = composerJournalDraftFor(parsed.state.drafts, sessionId);
  return draft !== null && draft.text === text && draft.version === version;
}

/**
 * Preflight/acknowledgement check for a send marker: the destination snapshot
 * must contain the exact marker AND a draft record with the bound version and
 * sent text. If this is false the page must not issue the request.
 */
export function composerJournalPayloadContainsSend(
  payload: string,
  send: ComposerJournalSend,
  draftText: string,
): boolean {
  const parsed: ComposerJournalParseResult = parseComposerJournal(payload);
  if (!parsed.ok) {
    return false;
  }
  let found: boolean = false;
  for (let i: number = 0; i < parsed.state.sends.length; i++) {
    const candidate: ComposerJournalSend = parsed.state.sends[i];
    if (candidate.sessionId === send.sessionId && candidate.requestId === send.requestId
      && candidate.attempt === send.attempt && candidate.draftVersion === send.draftVersion
      && candidate.queued === send.queued && candidate.hadAttachments === send.hadAttachments) {
      found = true;
      break;
    }
  }
  if (!found) {
    return false;
  }
  const draft: ComposerJournalDraft | null =
    composerJournalDraftFor(parsed.state.drafts, send.sessionId);
  return draft !== null && draft.version === send.draftVersion && draft.text === draftText;
}
