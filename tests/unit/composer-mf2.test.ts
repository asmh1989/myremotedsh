import test from 'node:test';
import assert from 'node:assert/strict';

import { getSessionDraft } from '../../app/entry/src/main/ets/core/composer/composer.ts';
import {
  parseComposerDrafts,
  serializeComposerDrafts,
} from '../../app/entry/src/main/ets/core/composer/composer-drafts.ts';
import {
  beginSend,
  canSendForSession,
  composerStateFor,
  emptyComposerPendingMap,
} from '../../app/entry/src/main/ets/core/composer/composer-pending.ts';
import type { SessionDraft } from '../../app/entry/src/main/ets/core/composer/composer.ts';

/**
 * MF-2 red reproducer against r23 (2026-12-20).
 *
 * The in-memory send guard is not part of the opt-in local draft snapshot.
 * After the page/process is rebuilt, the old text is restored while the new
 * pending map is empty. The same text can therefore be posted again with a
 * fresh requestId even though the first request may already be on the Host.
 *
 * This test intentionally models only what r23 persists today. It should pass
 * the draft restoration assertion and FAIL the guard assertion before the fix.
 */
test('MF-2 red reproducer: remount restores text but loses the in-flight send guard', () => {
  const sessionId: string = 'session-mf2-red';
  const text: string = 'MF2-RED: one visible draft, one possible Host message';
  const firstRequestId: string = 'rpc-first-mf2';
  const first = beginSend(emptyComposerPendingMap(), sessionId, firstRequestId, text);
  assert.equal(composerStateFor(first, sessionId).phase, 'posting');

  // What r23 actually writes when the opt-in local snapshot is saved.
  const drafts: SessionDraft[] = [{ sessionId, text }];
  const persisted: string = serializeComposerDrafts(drafts);

  // The page/process is rebuilt: text comes back, pending is a fresh empty map.
  const restoredDraft: string = getSessionDraft(parseComposerDrafts(persisted), sessionId);
  const restoredPending = emptyComposerPendingMap();
  assert.equal(restoredDraft, text, 'the draft is restored');

  // r23 has no durable guard, so this is true and a second prompt is allowed.
  // The MF-2 fix must make this false before any new send can be submitted.
  assert.equal(
    canSendForSession(composerStateFor(restoredPending, sessionId), restoredDraft),
    false,
    'MF-2: a remounted page must not be allowed to resend a draft whose old send may have reached the Host',
  );
});
