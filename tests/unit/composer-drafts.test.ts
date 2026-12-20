import test from 'node:test';
import assert from 'node:assert/strict';

import {
  COMPOSER_DRAFT_BUDGET_BYTES,
  COMPOSER_DRAFT_KEY_PREFIX,
  COMPOSER_DRAFT_MAX_ITEMS,
  COMPOSER_DRAFT_STORE_VERSION,
  composerDraftStorageKey,
  composerDraftPayloadContains,
  parseComposerDrafts,
  serializeComposerDrafts,
  utf8ByteLength,
} from '../../app/entry/src/main/ets/core/composer/composer-drafts.ts';
import type { SessionDraft } from '../../app/entry/src/main/ets/core/composer/composer.ts';

function draft(sessionId: string, text: string): SessionDraft {
  return { sessionId, text };
}

function parsePayload(raw: string): { v: number; items: SessionDraft[] } {
  return JSON.parse(raw) as { v: number; items: SessionDraft[] };
}

test('P2-04b: utf8 byte length counts ASCII, CJK and surrogate-pair emoji correctly', () => {
  assert.equal(utf8ByteLength(''), 0);
  assert.equal(utf8ByteLength('abc'), 3);
  assert.equal(utf8ByteLength('草稿'), 6);
  assert.equal(utf8ByteLength('A草B'), 5);
  assert.equal(utf8ByteLength('😀'), 4);
  assert.equal(utf8ByteLength('a😀草'), 8);
});

test('P2-04b: draft storage key is login-scoped, sanitized and stays below 80 bytes', () => {
  assert.equal(composerDraftStorageKey('login-ABC_123'), COMPOSER_DRAFT_KEY_PREFIX + 'login-ABC_123');
  assert.equal(composerDraftStorageKey(''), COMPOSER_DRAFT_KEY_PREFIX + 'default');
  assert.equal(composerDraftStorageKey('bad key/\n'), COMPOSER_DRAFT_KEY_PREFIX + 'badkey');
  assert.equal(composerDraftStorageKey('x'.repeat(100)), COMPOSER_DRAFT_KEY_PREFIX + 'x'.repeat(48));
  assert.ok(utf8ByteLength(composerDraftStorageKey('x'.repeat(100))) < 80);
  assert.notEqual(composerDraftStorageKey('login-a'), composerDraftStorageKey('login-b'));
});

test('P2-04b: multiple per-session drafts round-trip exactly, preserving order and newlines', () => {
  const drafts: SessionDraft[] = [
    draft('session-a', '第一行\n第二行  '),
    draft('session-b', 'DRAFT-B'),
    draft('session-c', 'emoji 😀 and tab\tend'),
  ];
  const raw = serializeComposerDrafts(drafts);
  const payload = parsePayload(raw);
  assert.equal(payload.v, COMPOSER_DRAFT_STORE_VERSION);
  assert.deepEqual(parseComposerDrafts(raw), drafts);
  assert.ok(utf8ByteLength(raw) <= COMPOSER_DRAFT_BUDGET_BYTES);
});

test('P2-04b: blank, empty, duplicate and oversized drafts are not persisted', () => {
  const huge = 'x'.repeat(COMPOSER_DRAFT_BUDGET_BYTES + 1);
  const drafts: SessionDraft[] = [
    draft('session-a', '   \n\t'),
    draft('session-b', ''),
    draft('session-c', huge),
    draft('session-d', 'kept'),
    draft('session-d', 'kept-latest'),
  ];
  const parsed = parseComposerDrafts(serializeComposerDrafts(drafts));
  assert.deepEqual(parsed, [draft('session-d', 'kept-latest')]);
});

test('P2-04b: byte budget keeps the most recent drafts and drops older ones first', () => {
  const drafts: SessionDraft[] = [];
  for (let i = 0; i < 12; i++) {
    drafts.push(draft('session-' + i, '草稿-' + i + '-' + '字'.repeat(100)));
  }
  const raw = serializeComposerDrafts(drafts);
  assert.ok(utf8ByteLength(raw) <= COMPOSER_DRAFT_BUDGET_BYTES);
  const parsed = parseComposerDrafts(raw);
  assert.ok(parsed.length > 0 && parsed.length < drafts.length);
  // The newest draft is retained and the oldest is dropped; order stays oldest->newest.
  assert.equal(parsed[parsed.length - 1].sessionId, 'session-11');
  assert.equal(parsed[0].sessionId, 'session-' + (12 - parsed.length));
  assert.deepEqual(parsed, drafts.slice(drafts.length - parsed.length));
});

test('P2-04b: count cap keeps only the newest COMPOSER_DRAFT_MAX_ITEMS drafts', () => {
  const drafts: SessionDraft[] = [];
  for (let i = 0; i < COMPOSER_DRAFT_MAX_ITEMS + 6; i++) {
    drafts.push(draft('s' + i, 'v' + i));
  }
  const parsed = parseComposerDrafts(serializeComposerDrafts(drafts));
  assert.equal(parsed.length, COMPOSER_DRAFT_MAX_ITEMS);
  assert.equal(parsed[0].sessionId, 's6');
  assert.equal(parsed[parsed.length - 1].sessionId, 's' + (COMPOSER_DRAFT_MAX_ITEMS + 5));
});

test('P2-04b: malformed, old-version and wrong-shape payloads fail closed to no drafts', () => {
  for (const raw of ['', 'not json', '{}', '[]', '{"v":2,"items":[{"sessionId":"s","text":"x"}]}',
    '{"v":1,"items":"nope"}', 'null']) {
    assert.deepEqual(parseComposerDrafts(raw), [], raw);
  }
  assert.deepEqual(parseComposerDrafts('{"v":1,"items":[null,42,{"sessionId":"s","text":"x"},{"sessionId":3,"text":"bad"}]}'),
    [draft('s', 'x')]);
});

test('P2-04b: duplicate session ids in a raw payload keep the later entry; over-budget raw trims oldest', () => {
  const raw = JSON.stringify({ v: 1, items: [draft('s', 'old'), draft('s', 'new'), draft('t', 'other')] });
  assert.deepEqual(parseComposerDrafts(raw), [draft('s', 'new'), draft('t', 'other')]);
  const many = JSON.stringify({ v: 1, items: [draft('a', 'x'.repeat(500)), draft('b', 'y'.repeat(500))] });
  assert.deepEqual(parseComposerDrafts(many), [draft('b', 'y'.repeat(500))]);
});

test('P2-04 draft-save truth: bounded payload coverage only confirms a draft that actually survived serialization', () => {
  const small: SessionDraft = draft('session-a', 'hello');
  const payload: string = serializeComposerDrafts([small]);
  assert.equal(composerDraftPayloadContains(payload, 'session-a', 'hello'), true);
  assert.equal(composerDraftPayloadContains(payload, 'session-a', 'hello!'), false);
  assert.equal(composerDraftPayloadContains(payload, 'session-b', 'hello'), false);
  assert.equal(composerDraftPayloadContains(payload, 'session-a', ''), false);
  assert.equal(composerDraftPayloadContains('', 'session-a', 'hello'), false);
  assert.equal(composerDraftPayloadContains(payload, '', 'hello'), false);

  // A single oversized draft is dropped by serializeComposerDrafts(): save()
  // may still return true for the bounded snapshot, but it did not keep this
  // draft, so the page must not say "已加密保存本机".
  const oversized: SessionDraft = draft('session-big', '字'.repeat(400));
  const bigPayload: string = serializeComposerDrafts([oversized]);
  assert.equal(bigPayload.includes('session-big'), false);
  assert.equal(composerDraftPayloadContains(bigPayload, 'session-big', oversized.text), false);

  // Blank text is never serialized into the bounded payload.
  const blankPayload: string = serializeComposerDrafts([draft('session-blank', '   ')]);
  assert.equal(composerDraftPayloadContains(blankPayload, 'session-blank', '   '), false);

  // Over-budget multi-draft payload drops the oldest entry; the newest still
  // gets a truthful "saved" and the dropped one does not.
  const older: SessionDraft = draft('session-old', 'x'.repeat(400));
  const newer: SessionDraft = draft('session-new', 'y'.repeat(400));
  const mixed: string = serializeComposerDrafts([older, newer]);
  assert.equal(composerDraftPayloadContains(mixed, 'session-new', newer.text), true);
  assert.equal(composerDraftPayloadContains(mixed, 'session-old', older.text), false);
});
