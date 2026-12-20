import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const MODULE = new URL('../../app/entry/src/main/module.json5', import.meta.url);

test('EntryAbility permits sensor rotation instead of locking the native workspace to portrait', () => {
  const source = readFileSync(MODULE, 'utf8');
  assert.match(source, /"name": "EntryAbility"[\s\S]*?"orientation": "auto_rotation"/);
  assert.doesNotMatch(source, /"orientation": "portrait"/);
});
