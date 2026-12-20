import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ABILITY = new URL('../../app/entry/src/main/ets/entryability/EntryAbility.ets', import.meta.url);

test('landscape keyboard avoidance uses OFFSET so the 440vp-high composer is not squeezed out', () => {
  const source = readFileSync(ABILITY, 'utf8');
  assert.match(source, /setKeyboardAvoidMode\(KeyboardAvoidMode\.OFFSET\)/);
  assert.doesNotMatch(source, /setKeyboardAvoidMode\(KeyboardAvoidMode\.RESIZE\)/);
});
