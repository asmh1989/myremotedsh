import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PAGE = new URL('../../app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', import.meta.url);

test('native history uses a bounded 120-message page instead of a 6-message tap loop', () => {
  const source = readFileSync(PAGE, 'utf8');
  assert.match(source, /const HISTORY_PAGE_SIZE: number = 120;/);
  assert.match(source, /maxMessages: HISTORY_PAGE_SIZE/);
  assert.match(source, /planOlderPage\([^\n]*HISTORY_PAGE_SIZE\)/);
});
