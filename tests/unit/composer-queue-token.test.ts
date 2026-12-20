import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PAGE = new URL('../../app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', import.meta.url);

test('queue remove receipts use a token so a late response cannot write a re-opened session', () => {
  const source = readFileSync(PAGE, 'utf8');
  assert.match(source, /private composerQueueRemoveToken: number = 0;/);
  const resetStart = source.indexOf('private resetComposerQueue(): void {');
  const resetEnd = source.indexOf('private scheduleComposerQueueRefresh', resetStart);
  assert.ok(resetStart >= 0 && resetEnd > resetStart);
  assert.match(source.slice(resetStart, resetEnd), /this\.composerQueueRemoveToken \+= 1;/);

  const removeStart = source.indexOf('private removeQueuedItem(item: ComposerQueueItem): void {');
  const removeEnd = source.indexOf('private composerQueueBusy(): boolean {', removeStart);
  assert.ok(removeStart >= 0 && removeEnd > removeStart);
  const removeSource = source.slice(removeStart, removeEnd);
  assert.match(removeSource, /const removeToken: number = this\.composerQueueRemoveToken;/);
  // MF-2 D2 adds an early, receipt-only accepted branch: it releases the
  // origin-session guard before the view-token check, then still uses the
  // token for every view field. Failed/malformed receipts and the catch stay
  // behind the token too (three guarded view paths in total).
  assert.equal((removeSource.match(/removeToken !== this\.composerQueueRemoveToken/g) ?? []).length, 3);
});
