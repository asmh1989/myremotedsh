import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ABILITY = new URL('../../app/entry/src/main/ets/entryability/EntryAbility.ets', import.meta.url);

test('keyboard avoidance uses RESIZE so the topbar stays below the status bar', () => {
  const source = readFileSync(ABILITY, 'utf8');
  assert.match(source, /setKeyboardAvoidMode\(KeyboardAvoidMode\.RESIZE\)/);
  assert.doesNotMatch(source, /setKeyboardAvoidMode\(KeyboardAvoidMode\.OFFSET\)/);
});
