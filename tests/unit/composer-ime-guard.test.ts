import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PAGE = new URL('../../app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', import.meta.url);

test('TextArea previewText composition blocks sending until the candidate is committed', () => {
  const source = readFileSync(PAGE, 'utf8');
  assert.match(source, /@State composerImePreviewActive: boolean = false;/);
  assert.match(source, /\.enablePreviewText\(true\)/);
  assert.match(source, /\.onChange\(\(value: string, previewText\?: PreviewText\) => \{/);
  assert.match(source, /this\.composerImePreviewActive = previewText !== undefined && previewText\.value\.length > 0;/);
  // Tapping Send blurs the TextArea before onClick; clearing the flag on blur
  // could let a still-composing candidate be sent as stale committed text.
  assert.doesNotMatch(source, /\.onEditChange\(\(isEditing: boolean\) => \{[\s\S]{0,200}?composerImePreviewActive = false;/);
  assert.match(source, /private canSendComposer\(\): boolean \{\n\s+if \(this\.composerImePreviewActive\) \{\n\s+return false;/);
  assert.match(source, /输入法仍在组合文字，请先确认候选内容再发送；草稿已保留。/);
  assert.ok((source.match(/this\.composerImePreviewActive = false;/g) ?? []).length >= 4,
    'switching/clearing/accepting a draft must clear the composition flag');
});

test('Ctrl or Meta + Enter sends from the composer while a plain Enter keeps inserting a newline', () => {
  const source = readFileSync(PAGE, 'utf8');
  assert.match(source, /import \{ KeyCode \} from '@kit\.InputKit';/);
  assert.match(source, /\.onKeyPreIme\(\(event: KeyEvent\): boolean => \{/);
  assert.match(source, /event\.keyCode !== KeyCode\.KEYCODE_ENTER/);
  assert.match(source, /event\.keyCode !== KeyCode\.KEYCODE_NUMPAD_ENTER/);
  assert.match(source, /event\.getModifierKeyState\(\['Ctrl'\]\)/);
  assert.match(source, /event\.metaKey <= 0/);
  assert.match(source, /composerSendShortcutAt/);
  assert.match(source, /now - this\.composerSendShortcutAt < 750/);
  assert.match(source, /this\.sendComposer\(\);\n\s+return true;/);
});
