import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PAGE = new URL('../../app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', import.meta.url);

test('read-link recovery clears only stale reconnecting write-freeze notices', () => {
  const source = readFileSync(PAGE, 'utf8');
  assert.match(source, /private clearReadLinkFreezeNotices\(\): void \{/);
  assert.match(source, /const prefix: string = '实时通道正在重连，暂时不能';/);
  for (const field of [
    'createMessage', 'archiveError', 'projectAdminError', 'renameError',
    'modelSelectError', 'presetSelectError', 'composerNotice', 'composerQueueError',
  ]) {
    assert.ok(source.includes(`if (this.${field}.startsWith(prefix))`),
      `recovery must clear the ${field} reconnect notice`);
  }
  assert.match(source, /if \(recovered\) \{\n\s+this\.clearReadLinkFreezeNotices\(\);\n\s+this\.performReadRecoveryReadback\(\);/);
});
