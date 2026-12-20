import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);

function readSource(relative: string): string {
  return readFileSync(new URL(relative, ROOT), 'utf8');
}

test('P1-05: P0-07 foreground keys are unchanged and shared by EntryAbility + RecoveryProbeView', () => {
  const ability = readSource('app/entry/src/main/ets/entryability/EntryAbility.ets');
  const probe = readSource('app/entry/src/main/ets/views/RecoveryProbeView.ets');
  assert.ok(ability.includes("'appForegroundTick'"));
  assert.ok(ability.includes("'appForeground'"));
  assert.ok(probe.includes("'appForegroundTick'"));
  assert.ok(probe.includes("'appForeground'"));
});

test('P1-05: NativeWorkspacePage mirrors the shared tick but its resync body is read-only', () => {
  const page = readSource('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets');
  assert.ok(page.includes("@StorageProp('appForegroundTick') @Watch('onAppForegroundTick')"));
  assert.ok(page.includes('planForegroundResync('));
  const start = page.indexOf('private onAppForegroundTick(');
  assert.ok(start >= 0);
  // Stop at the next section divider after the method.
  const end = page.indexOf('\n  // ---', start);
  const body = page.slice(start, end > start ? end : start + 6000);
  assert.ok(body.includes('this.loadHistory()'));
  assert.ok(body.includes('this.loadSessions()'));
  assert.ok(body.includes('this.startWorkspaceFollow()'));
  assert.ok(body.includes('this.refreshModelSelection(sessionId)'));
  assert.ok(body.includes('this.refreshPresetState(sessionId)'));
  assert.ok(!body.includes('sendComposer('));
  assert.ok(!body.includes('buildPromptArgs'));
  assert.ok(!body.includes('composerDraft'));
});

test('P1-05: ConversationView uses the real List/Scroller anchor APIs', () => {
  const view = readSource('app/entry/src/main/ets/components/ConversationView.ets');
  assert.ok(view.includes('private scroller: ListScroller = new ListScroller();'));
  assert.ok(view.includes('.onScrollVisibleContentChange('));
  assert.ok(view.includes('.getItemRect('));
  assert.ok(view.includes('.scrollToIndex('));
  assert.ok(view.includes('LengthMetrics.vp(plan.offset)'));
  assert.ok(view.includes('.maintainVisibleContentPosition(true)'));
  assert.ok(view.includes('.contentStartOffset(CONVERSATION_CONTENT_START_VP)'));
});
