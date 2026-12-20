import test from 'node:test';
import assert from 'node:assert/strict';

import {
  COMPOSER_JOURNAL_BUDGET_BYTES,
  COMPOSER_JOURNAL_LEGACY_DRAFT_VERSION_PREFIX,
  COMPOSER_JOURNAL_MAX_DRAFTS,
  clearComposerJournalDraftIfVersion,
  composerJournalDraftFor,
  composerJournalDraftText,
  composerJournalPayloadContainsDraft,
  composerJournalPayloadContainsSend,
  mergeComposerJournalDrafts,
  parseComposerJournal,
  serializeComposerJournal,
  setComposerJournalDraft,
} from '../../app/entry/src/main/ets/core/composer/composer-journal.ts';
import type {
  ComposerJournalDraft,
  ComposerJournalSend,
  ComposerJournalState,
} from '../../app/entry/src/main/ets/core/composer/composer-journal.ts';

function draft(sessionId: string, text: string, version: string, legacy: boolean = false): ComposerJournalDraft {
  return { sessionId, text, version, legacy };
}

function send(
  sessionId: string,
  requestId: string,
  attempt: number,
  draftVersion: string,
  queued: boolean = false,
  hadAttachments: boolean = false,
): ComposerJournalSend {
  return { sessionId, requestId, attempt, draftVersion, queued, hadAttachments };
}

test('MF-2 journal v2 round-trips drafts, versions and minimal send markers atomically', () => {
  const state: ComposerJournalState = {
    drafts: [
      draft('session-a', 'first line\nsecond', 'version-a1'),
      draft('session-b', 'attachment-only record', 'version-b1', true),
    ],
    sends: [
      send('session-a', 'rpc-a1', 1, 'version-a1', true, true),
      send('session-b', 'rpc-b1', 2, 'version-b1'),
    ],
  };
  const payload: string = serializeComposerJournal(state);
  assert.ok(payload.length > 0);
  assert.ok(Buffer.byteLength(payload, 'utf8') <= COMPOSER_JOURNAL_BUDGET_BYTES);
  const parsed = parseComposerJournal(payload);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.migratedLegacy, false);
  assert.deepEqual(parsed.state, state);
  assert.equal(parsed.state.drafts[1].legacy, true);
  assert.equal(parsed.state.sends[0].queued, true);
  assert.equal(parsed.state.sends[0].hadAttachments, true);
  // The persisted schema is deliberately closed: no attachment ids/bytes,
  // credentials, URLs or request bodies can be smuggled in extra fields.
  const rawKeys: string[] = [];
  const json = JSON.parse(payload) as { v: number; d: Array<Record<string, unknown>>; p: Array<Record<string, unknown>> };
  assert.equal(json.v, 2);
  for (const key of Object.keys(json.d[0])) rawKeys.push(key);
  for (const key of Object.keys(json.p[0])) rawKeys.push(key);
  assert.ok(rawKeys.every((key) => ['s', 't', 'g', 'l', 'r', 'a', 'q', 'x'].includes(key)));
  assert.equal(payload.includes('receipt-'), false);
  assert.equal(payload.includes('Bearer'), false);
});

test('MF-2 journal v1 migrates text drafts as unverified but never invents a send marker', () => {
  const raw: string = JSON.stringify({
    v: 1,
    items: [
      { sessionId: 'session-old', text: '旧版正文' },
      { sessionId: 'session-blank', text: '  \n' },
      { sessionId: 'session-old', text: '旧版后写覆盖' },
      { sessionId: 'session-empty', text: '' },
    ],
  });
  const parsed = parseComposerJournal(raw);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.migratedLegacy, true);
  assert.equal(parsed.state.sends.length, 0);
  assert.deepEqual(parsed.state.drafts, [
    draft('session-old', '旧版后写覆盖', COMPOSER_JOURNAL_LEGACY_DRAFT_VERSION_PREFIX + '0', true),
  ]);
  // A migrated draft keeps its legacy disclosure through the next v2 save.
  const v2: string = serializeComposerJournal(parsed.state);
  const again = parseComposerJournal(v2);
  assert.equal(again.ok, true);
  assert.equal(again.migratedLegacy, false);
  assert.equal(again.state.drafts[0].legacy, true);
});

test('MF-2 journal fails closed for corrupt, unsupported or ambiguous payloads', () => {
  const bad: string[] = [
    '',
    'not json',
    'null',
    '[]',
    '{}',
    '{"v":1,"items":"nope"}',
    '{"v":3,"d":[]}',
    '{"v":2}',
    '{"v":2,"d":"nope"}',
    '{"v":2,"d":[],"p":"nope"}',
    '{"v":2,"d":[{"s":"a","t":"x"}]}',
    '{"v":2,"d":[{"s":"a","t":"x","g":"v1"},{"s":"a","t":"y","g":"v2"}]}',
    '{"v":2,"d":[],"p":[{"s":"a","r":"r1","a":1,"g":"v1"},{"s":"a","r":"r2","a":2,"g":"v2"}]}',
    '{"v":2,"d":[],"p":[{"s":"a","r":"r1","a":1,"g":"v1"},{"s":"b","r":"r1","a":1,"g":"v1"}]}',
    '{"v":2,"d":[],"p":[{"s":"a","r":"r1","a":0,"g":"v1"}]}',
    '{"v":2,"d":[],"p":[{"s":"a","r":"r1","a":1,"g":"v1","q":"yes"}]}',
  ];
  // Over the documented entry cap fails closed even when the raw byte size is
  // under budget: the writer can never produce these, so do not truncate them.
  const rawDraftsOver: string = '{"v":2,"d":['
    + Array.from({ length: COMPOSER_JOURNAL_MAX_DRAFTS + 1 },
      (_, i) => '{"s":"s' + i + '","t":"x","g":"v' + i + '"}').join(',')
    + ']}';
  const rawSendsOver: string = '{"v":2,"d":[],"p":['
    + Array.from({ length: COMPOSER_JOURNAL_MAX_DRAFTS + 1 },
      (_, i) => '{"s":"s' + i + '","r":"r' + i + '","a":1,"g":"v' + i + '"}').join(',')
    + ']}';
  for (const raw of [rawDraftsOver, rawSendsOver]) {
    assert.ok(Buffer.byteLength(raw, 'utf8') <= COMPOSER_JOURNAL_BUDGET_BYTES,
      'the count cap, not the byte budget, must be what rejects this payload');
    bad.push(raw);
  }
  for (const raw of bad) {
    const parsed = parseComposerJournal(raw);
    assert.equal(parsed.ok, false, raw);
    assert.deepEqual(parsed.state, { drafts: [], sends: [] });
  }
  // Over the protected-store budget / raw cap also fails, never trims a guard.
  assert.equal(parseComposerJournal('x'.repeat(COMPOSER_JOURNAL_BUDGET_BYTES + 1)).ok, false);
});

test('MF-2 journal never evicts a mandatory send marker for ordinary drafts', () => {
  const marker: ComposerJournalSend = send('session-pin', 'rpc-pin', 7, 'version-pin', false, true);
  const state: ComposerJournalState = {
    drafts: [
      draft('session-pin', 'PIN', 'version-pin'),
      ...Array.from({ length: 24 }, (_, i) => draft('session-' + i, '草稿-' + i + '-' + '字'.repeat(180), 'v' + i)),
    ],
    sends: [marker],
  };
  const payload: string = serializeComposerJournal(state);
  assert.ok(payload.length > 0);
  assert.ok(Buffer.byteLength(payload, 'utf8') <= COMPOSER_JOURNAL_BUDGET_BYTES);
  const parsed = parseComposerJournal(payload);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.state.sends, [marker]);
  assert.equal(composerJournalPayloadContainsSend(payload, marker, 'PIN'), true);
  assert.ok(parsed.state.drafts.length >= 1 && parsed.state.drafts.length <= COMPOSER_JOURNAL_MAX_DRAFTS);
  assert.ok(parsed.state.drafts.some((entry) => entry.sessionId === 'session-pin'));
  // Ordinary drafts are only taken from remaining budget; oldest go first.
  const ordinaryIds: string[] = parsed.state.drafts
    .filter((entry) => entry.sessionId !== 'session-pin').map((entry) => entry.sessionId);
  if (ordinaryIds.length > 0) {
    assert.ok(ordinaryIds.includes('session-23'), 'newest ordinary draft should win over older ones');
    assert.equal(ordinaryIds.includes('session-0'), false, 'old ordinary draft must not evict newer ones');
  }
});

test('MF-2 journal rejects an unpersistable marker and reports an oversized bound draft as not covered', () => {
  // One marker whose own metadata exceeds the whole vault cannot be silently
  // truncated or evicted: serialization returns empty so no RPC may be issued.
  const tooMany: ComposerJournalSend[] = [];
  for (let i = 0; i < COMPOSER_JOURNAL_MAX_DRAFTS + 1; i++) {
    tooMany.push(send('s' + i, 'r' + i, 1, 'v' + i));
  }
  assert.equal(serializeComposerJournal({ drafts: [], sends: tooMany }), '');

  // A heavily padded but structurally valid marker set that alone overflows:
  const padded: ComposerJournalSend[] = [];
  for (let i = 0; i < 6; i++) {
    padded.push(send('s'.repeat(180) + i, 'r'.repeat(120) + i, 1, 'v'.repeat(60) + i));
  }
  assert.equal(serializeComposerJournal({ drafts: [], sends: padded }), '');

  // A single oversized bound draft is not included, but the send marker stays.
  const marker: ComposerJournalSend = send('session-big', 'rpc-big', 3, 'version-big');
  const bigText: string = 'x'.repeat(2000);
  const payload: string = serializeComposerJournal({
    drafts: [draft('session-big', bigText, 'version-big')],
    sends: [marker],
  });
  const parsed = parseComposerJournal(payload);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.state.sends, [marker]);
  assert.equal(composerJournalDraftFor(parsed.state.drafts, 'session-big'), null);
  assert.equal(composerJournalPayloadContainsSend(payload, marker, bigText), false);
});

test('MF-2 draft version identity: edits and edit-then-revert get new versions; stale clears keep newer drafts', () => {
  let drafts: ComposerJournalDraft[] = [];
  drafts = setComposerJournalDraft(drafts, 's', 'original', 'v1');
  assert.equal(composerJournalDraftText(drafts, 's'), 'original');
  drafts = setComposerJournalDraft(drafts, 's', 'edited', 'v2');
  drafts = setComposerJournalDraft(drafts, 's', 'original', 'v3');
  assert.equal(composerJournalDraftFor(drafts, 's')?.version, 'v3');
  assert.equal(clearComposerJournalDraftIfVersion(drafts, 's', 'v1'), drafts,
    'a stale attempt version must not clear the newer draft even when text is equal');
  const cleared: ComposerJournalDraft[] = clearComposerJournalDraftIfVersion(drafts, 's', 'v3');
  assert.equal(composerJournalDraftFor(cleared, 's'), null);
  assert.equal(clearComposerJournalDraftIfVersion(cleared, 's', 'v3'), cleared);
  // Clearing an ordinary draft removes its text record. Empty is retained only
  // when explicitly requested for an attachment-only pending attempt.
  const keptEmpty: ComposerJournalDraft[] = setComposerJournalDraft([], 'a', '', 'va', false, true);
  assert.equal(composerJournalDraftText(keptEmpty, 'a'), '');
  assert.equal(composerJournalDraftFor(keptEmpty, 'a')?.version, 'va');
  // Sessions are isolated.
  assert.equal(composerJournalDraftText(drafts, 'other'), '');
});

test('MF-2 merge: drafts typed during the opt-in load win while other loaded drafts survive', () => {
  const loaded: ComposerJournalDraft[] = [
    draft('a', 'loaded-a', 'a1'),
    draft('b', 'loaded-b', 'b1'),
  ];
  const overlay: ComposerJournalDraft[] = [
    draft('a', 'typed-while-loading', 'a2'),
    draft('c', 'typed-c', 'c1'),
  ];
  assert.deepEqual(mergeComposerJournalDrafts(loaded, overlay), [
    draft('b', 'loaded-b', 'b1'),
    draft('a', 'typed-while-loading', 'a2'),
    draft('c', 'typed-c', 'c1'),
  ]);
});

test('MF-2 F3 merge: an edit-to-empty tombstone suppresses only the loaded record for that session', () => {
  const loaded: ComposerJournalDraft[] = [
    draft('a', 'old-loaded-a', 'a1'),
    draft('b', 'loaded-b', 'b1'),
  ];
  // The user typed and then deleted all text while the load was pending; the
  // empty edit removed the overlay record. Without the tombstone the old
  // loaded text would be restored into the empty composer.
  const cleared: ComposerJournalDraft[] = mergeComposerJournalDrafts(loaded, [], ['a']);
  assert.equal(composerJournalDraftFor(cleared, 'a'), null);
  assert.equal(composerJournalDraftText(cleared, 'a'), '');
  assert.equal(composerJournalDraftFor(cleared, 'b')?.text, 'loaded-b',
    'other sessions still load normally');
  // Control: no tombstone keeps the loaded text.
  assert.equal(composerJournalDraftFor(mergeComposerJournalDrafts(loaded, []), 'a')?.text, 'old-loaded-a');
  // Typing new text after the empty edit still wins over the suppressed load.
  const typedAgain: ComposerJournalDraft[] = [draft('a', 'new-after-clear', 'a2')];
  const merged: ComposerJournalDraft[] = mergeComposerJournalDrafts(loaded, typedAgain, ['a']);
  assert.equal(composerJournalDraftFor(merged, 'a')?.text, 'new-after-clear');
  assert.equal(composerJournalDraftFor(merged, 'a')?.version, 'a2');
  // A cleared session that was not in the loaded base stays absent; unrelated
  // tombstones never delete a live overlay for another session.
  assert.equal(composerJournalDraftFor(
    mergeComposerJournalDrafts(loaded, [draft('c', 'new-c', 'c1')], ['c']), 'c')?.text, 'new-c');
});

test('MF-2 payload coverage requires the exact version, text, request and flags', () => {
  const state: ComposerJournalState = {
    drafts: [draft('s', 'hello', 'v1')],
    sends: [send('s', 'r1', 1, 'v1', false, true)],
  };
  const payload: string = serializeComposerJournal(state);
  assert.equal(composerJournalPayloadContainsDraft(payload, 's', 'hello', 'v1'), true);
  assert.equal(composerJournalPayloadContainsDraft(payload, 's', 'hello', 'v2'), false);
  assert.equal(composerJournalPayloadContainsDraft(payload, 's', 'hello!', 'v1'), false);
  assert.equal(composerJournalPayloadContainsSend(payload, state.sends[0], 'hello'), true);
  assert.equal(composerJournalPayloadContainsSend(payload, send('s', 'r1', 1, 'v1', true, true), 'hello'), false);
  assert.equal(composerJournalPayloadContainsSend(payload, send('s', 'r1', 1, 'v1', false, false), 'hello'), false);
  assert.equal(composerJournalPayloadContainsSend(payload, send('s', 'r2', 1, 'v1', false, true), 'hello'), false);
  assert.equal(composerJournalPayloadContainsSend(payload, state.sends[0], 'different'), false);
  assert.equal(composerJournalPayloadContainsSend('not json', state.sends[0], 'hello'), false);
});

test('MF-2 attachment-only draft marker stores a boolean, never receipt ids or bytes', () => {
  const marker: ComposerJournalSend = send('s', 'r-attach', 1, 'va', false, true);
  const state: ComposerJournalState = {
    drafts: [draft('s', '', 'va')],
    sends: [marker],
  };
  const payload: string = serializeComposerJournal(state);
  const parsed = parseComposerJournal(payload);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.state.sends[0].hadAttachments, true);
  assert.equal(parsed.state.drafts[0].text, '', 'blank version record is pinned for the send');
  assert.equal(composerJournalPayloadContainsSend(payload, marker, ''), true);
  assert.equal(payload.includes('receipt'), false);
});
