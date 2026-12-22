import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PAGE = new URL('../../app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', import.meta.url);

test('the compact composer toolbar keeps attachments, preset and model controls', () => {
  const source = readFileSync(PAGE, 'utf8');
  assert.match(source, /\.id\('composer-add-image'\)/);
  assert.match(source, /\.id\('composer-add-file'\)/);
  assert.match(source, /\.id\('composer-preset-chip'\)/);
  assert.match(source, /\.id\('composer-model-chip'\)/);
  assert.match(source, /this\.compactLargeFontLandscape\(\)/);
});
