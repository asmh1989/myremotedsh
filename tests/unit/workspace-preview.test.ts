import test from 'node:test';
import assert from 'node:assert/strict';

import { isMarkdownPreviewPath } from '../../app/entry/src/main/ets/core/protocol/workspace-files.ts';

test('markdown preview path covers the common markdown extensions, case-insensitively', () => {
  assert.equal(isMarkdownPreviewPath('README.md'), true);
  assert.equal(isMarkdownPreviewPath('docs/reviews/R01-R13-core.MD'), true);
  assert.equal(isMarkdownPreviewPath('notes/guide.markdown'), true);
  assert.equal(isMarkdownPreviewPath('notes/guide.mdown'), true);
  assert.equal(isMarkdownPreviewPath('notes/guide.mkd'), true);
});

test('markdown preview path does not claim other editable/review file types', () => {
  assert.equal(isMarkdownPreviewPath('src/vbc101/cli.py'), false);
  assert.equal(isMarkdownPreviewPath('conf/specs/F14.17.yaml'), false);
  assert.equal(isMarkdownPreviewPath('docs/reviews/README.md.bak'), false);
  assert.equal(isMarkdownPreviewPath('docs/markdown'), false);
  assert.equal(isMarkdownPreviewPath(''), false);
});
