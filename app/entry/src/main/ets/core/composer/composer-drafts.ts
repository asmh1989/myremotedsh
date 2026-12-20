/**
 * P2-04b: pure helpers for cross-process per-session composer drafts.
 *
 * Drafts are user-entered message text (never credentials). The page owns the
 * in-memory SessionDraft[]; this module defines the bounded, versioned payload
 * that the app-local preferences store keeps per login isolation tag.
 *
 * Storage: the page keeps this payload in Asset Store Kit (hardware-backed,
 * app-private) only after the user explicitly enables local draft saving.
 * Asset Store secrets are capped at 1024 bytes, so we conservatively cap the
 * serialized UTF-8 payload at 800 bytes. Recent drafts win; a single oversized
 * draft (or drafts beyond the budget/count) stays in memory only for this run.
 * Nothing here touches transport, the Host, sessions, or credentials.
 */
import type { SessionDraft } from './composer';

export const COMPOSER_DRAFT_STORE_VERSION: number = 1;
export const COMPOSER_DRAFT_BUDGET_BYTES: number = 800;
export const COMPOSER_DRAFT_MAX_ITEMS: number = 20;
export const COMPOSER_DRAFT_KEY_PREFIX: string = 'composer_drafts_v1_';
const MAX_TAG_CHARS: number = 48;
const MAX_SESSION_ID_CHARS: number = 200;
const MAX_DRAFT_CHARS: number = 20000;
const MAX_RAW_CHARS: number = 24000;

interface DraftEnvelope {
  readonly v: number;
  readonly items: SessionDraft[];
}

interface ParsedDraft {
  readonly sessionId?: string;
  readonly text?: string;
}

interface ParsedEnvelope {
  readonly v?: number;
  readonly items?: ParsedDraft[];
}

/** Same blank rule as composer.isBlankDraft; duplicated to keep this module free of runtime imports. */
function isBlankDraftText(text: string): boolean {
  return text.trim().length === 0;
}

/** UTF-8 byte length without TextEncoder, so the helper stays dependency-free. */
export function utf8ByteLength(text: string): number {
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

/**
 * Preferences key scoped by the local login isolation tag, so a different
 * pairing/origin does not inherit another login's drafts. Key length stays
 * well below the Preferences 80-byte key limit (prefix 19 + tag <= 48).
 */
export function composerDraftStorageKey(loginTag: string): string {
  let safe: string = '';
  for (let i: number = 0; i < loginTag.length && safe.length < MAX_TAG_CHARS; i++) {
    const ch: string = loginTag.charAt(i);
    const code: number = loginTag.charCodeAt(i);
    const ok: boolean = (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5A)
      || (code >= 0x61 && code <= 0x7A) || ch === '_' || ch === '-';
    if (ok) {
      safe += ch;
    }
  }
  return COMPOSER_DRAFT_KEY_PREFIX + (safe.length > 0 ? safe : 'default');
}

function envelope(items: SessionDraft[]): DraftEnvelope {
  return { v: COMPOSER_DRAFT_STORE_VERSION, items: items };
}

/**
 * Serialize the drafts that fit the byte/count budget. `drafts` is ordered
 * least-recently-edited first (setSessionDraft removes then appends), so we
 * walk from the end to keep the newest drafts. Output preserves that order.
 */
export function serializeComposerDrafts(drafts: readonly SessionDraft[]): string {
  const recentFirst: SessionDraft[] = [];
  for (let i: number = drafts.length - 1; i >= 0 && recentFirst.length < COMPOSER_DRAFT_MAX_ITEMS; i--) {
    const draft: SessionDraft = drafts[i];
    if (draft === null || draft === undefined
      || typeof draft.sessionId !== 'string' || draft.sessionId.length === 0
      || draft.sessionId.length > MAX_SESSION_ID_CHARS
      || typeof draft.text !== 'string' || draft.text.length === 0
      || draft.text.length > MAX_DRAFT_CHARS || isBlankDraftText(draft.text)) {
      continue;
    }
    let duplicate: boolean = false;
    for (let k: number = 0; k < recentFirst.length; k++) {
      if (recentFirst[k].sessionId === draft.sessionId) {
        duplicate = true;
        break;
      }
    }
    if (duplicate) {
      continue;
    }
    recentFirst.push({ sessionId: draft.sessionId, text: draft.text });
    const ordered: SessionDraft[] = [];
    for (let j: number = recentFirst.length - 1; j >= 0; j--) {
      ordered.push(recentFirst[j]);
    }
    const json: string = JSON.stringify(envelope(ordered));
    if (utf8ByteLength(json) > COMPOSER_DRAFT_BUDGET_BYTES) {
      recentFirst.pop();
    }
  }
  const finalItems: SessionDraft[] = [];
  for (let j: number = recentFirst.length - 1; j >= 0; j--) {
    finalItems.push(recentFirst[j]);
  }
  return JSON.stringify(envelope(finalItems));
}

/**
 * Strict parser for the persisted envelope. Invalid JSON/version/shape yields
 * an empty draft list; duplicate session ids keep the later entry; blank,
 * oversized or over-budget entries are dropped; the newest drafts are kept.
 */
export function parseComposerDrafts(raw: string): SessionDraft[] {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_RAW_CHARS) {
    return [];
  }
  let parsed: ParsedEnvelope | null = null;
  try {
    parsed = JSON.parse(raw) as ParsedEnvelope;
  } catch (error) {
    return [];
  }
  if (parsed === null || parsed === undefined || typeof parsed !== 'object'
    || parsed.v !== COMPOSER_DRAFT_STORE_VERSION || !Array.isArray(parsed.items)) {
    return [];
  }
  let items: SessionDraft[] = [];
  for (let i: number = 0; i < parsed.items.length; i++) {
    const entry: ParsedDraft = parsed.items[i];
    if (entry === null || entry === undefined || typeof entry !== 'object') {
      continue;
    }
    if (typeof entry.sessionId !== 'string' || entry.sessionId.length === 0
      || entry.sessionId.length > MAX_SESSION_ID_CHARS
      || typeof entry.text !== 'string' || entry.text.length === 0
      || entry.text.length > MAX_DRAFT_CHARS || isBlankDraftText(entry.text)) {
      continue;
    }
    const next: SessionDraft[] = [];
    for (let k: number = 0; k < items.length; k++) {
      if (items[k].sessionId !== entry.sessionId) {
        next.push(items[k]);
      }
    }
    next.push({ sessionId: entry.sessionId, text: entry.text });
    items = next;
  }
  while (items.length > COMPOSER_DRAFT_MAX_ITEMS) {
    items.shift();
  }
  while (items.length > 0 && utf8ByteLength(JSON.stringify(envelope(items))) > COMPOSER_DRAFT_BUDGET_BYTES) {
    items.shift();
  }
  return items;
}

/**
 * P2-04 draft-save truth: does the bounded payload that ComposerDraftStore
 * writes still contain exactly this session's text?
 *
 * save() returning true only means the bounded snapshot was acknowledged:
 * serializeComposerDrafts() deliberately drops blank, oversized (> MAX_DRAFT_CHARS),
 * over-budget and beyond-count entries. The page must not tell the user their
 * visible draft was "已加密保存本机" unless the acknowledged payload still
 * includes it; this is a pure check over the same serialized payload.
 */
export function composerDraftPayloadContains(
  payload: string,
  sessionId: string,
  text: string,
): boolean {
  if (payload.length === 0 || sessionId.length === 0 || text.length === 0) {
    return false;
  }
  const drafts: SessionDraft[] = parseComposerDrafts(payload);
  for (let i: number = 0; i < drafts.length; i++) {
    if (drafts[i].sessionId === sessionId) {
      return drafts[i].text === text;
    }
  }
  return false;
}
