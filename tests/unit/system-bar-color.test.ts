import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ABILITY = new URL('../../app/entry/src/main/ets/entryability/EntryAbility.ets', import.meta.url);

test('system bar glyphs follow the effective configuration color mode', () => {
  const source = readFileSync(ABILITY, 'utf8');
  assert.match(source, /this\.applySystemBars\(newConfig\.colorMode\)/);
  assert.match(source, /private isDarkMode\(colorMode\?: ConfigurationConstant\.ColorMode\): boolean/);
  assert.match(source, /const contentColor: string = this\.isDarkMode\(colorMode\) \? '#FFF2F5F8' : '#FF16212C';/);
});
