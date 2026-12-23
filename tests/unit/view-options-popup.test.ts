import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PAGE = new URL('../../app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', import.meta.url);

test('view options use a compact anchored popup instead of the full-screen bottom sheet', () => {
  const page = readFileSync(PAGE, 'utf8');
  assert.match(page, /\.bindPopup\(this\.viewMenuOpen, \{/);
  assert.match(page, /builder: this\.ViewOptionsPopup,/);
  assert.match(page, /width: 312,/);
  assert.match(page, /mask: true,/);
  assert.match(page, /autoCancel: true,/);
  assert.match(page, /onStateChange: \(event: PopupStateChangeParam\)/);
  assert.match(page, /if \(this\.viewMenuOpen\) \{\s*this\.closeViewMenu\(\);/);
  assert.ok(!page.includes('this.ViewOptionsOverlay()'), 'the old full-screen sheet renderer is removed');
  assert.ok(page.includes('ViewOptionRow(group: string, value: string, label: string)'));
  assert.ok(page.includes("this.ViewOptionRow('group', 'workspace', '按工作区')"));
  assert.ok(page.includes("this.ViewOptionRow('group', 'workspace-tree', '按工作区树')"));
  assert.ok(page.includes("this.ViewOptionRow('group', 'flat', '单列表')"));
  assert.ok(page.includes("this.ViewOptionRow('order', 'manual', '手动排序')"));
  assert.ok(page.includes("this.ViewOptionRow('order', 'updated', '最近更新')"));
  assert.ok(page.includes("this.ViewOptionRow('archive', 'hide', '隐藏已归档')"));
  assert.ok(page.includes("this.ViewOptionRow('archive', 'show', '全部对话')"));
  assert.ok(page.includes("this.ViewOptionRow('archive', 'only', '仅已归档')"));
  assert.ok(page.includes('.height(36)'), 'option segments use the compact 36 vp height');

  const start = page.indexOf('  @Builder\n  ViewOptionsPopup() {');
  const end = page.indexOf('  @Builder\n  DrawerOverlay() {', start);
  assert.ok(start >= 0 && end > start);
  const popup = page.slice(start, end);
  assert.ok(popup.includes("Text('分组方式')"));
  assert.ok(popup.includes("Text('排序方式')"));
  assert.ok(popup.includes("Text('筛选会话')"));
  assert.ok(!popup.includes('Alignment.Bottom'), 'no bottom-sheet stack remains');
  assert.ok(!popup.includes("height('100%')"), 'the popup is content-sized, not full-screen');
});
