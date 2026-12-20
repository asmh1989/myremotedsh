import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PAGE = new URL('../../app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', import.meta.url);

test('large-font landscape keeps compact Preset/model/add-image controls and reclaims helper text vertical space', () => {
  const source = readFileSync(PAGE, 'utf8');
  assert.match(source, /compactLargeFontLandscape\(\): boolean \{\s*return this\.shellWidth > 600 && this\.layoutFontScale\(\) >= 1\.25;/);
  assert.match(source, /id\('composer-compact-options'\)/);
  assert.match(source, /&& !this\.compactLargeFontLandscape\(\)\) \{\s*Row\(\{ space: 6 \}\) \{\s*Text\('Preset'\)/);
  assert.match(source, /Text\('普通文件请用“添加文件”；图片遵守 Host 限额'\)[\s\S]*?visibility\(this\.compactLargeFontLandscape\(\) \? Visibility\.None : Visibility\.Visible\)/);
  assert.match(source, /Text\(this\.attachmentLimitsText\(\)\)[\s\S]*?visibility\(this\.compactLargeFontLandscape\(\) \? Visibility\.None : Visibility\.Visible\)/);
});
