import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const PAGE = 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets';

function readSource(relative: string): string {
  return readFileSync(new URL(relative, ROOT), 'utf8');
}

/** Return a method body, stopping at the next two-space-indented member. */
function methodBody(source: string, signature: string): string {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, 'missing ' + signature);
  const next = source.indexOf('\n  private ', start + signature.length);
  const nextBuilder = source.indexOf('\n  @Builder', start + signature.length);
  let end = source.length;
  if (next >= 0 && next < end) {
    end = next;
  }
  if (nextBuilder >= 0 && nextBuilder < end) {
    end = nextBuilder;
  }
  return source.slice(start, end);
}

test('integration: P2-05d remote events start in applyReport ready and stop on unready/auth loss', () => {
  const page = readSource(PAGE);
  const apply = methodBody(page, 'private applyReport(');
  assert.ok(apply.includes('this.startRemoteEvents()'));
  assert.ok(apply.includes('this.stopRemoteEvents()'));
  assert.ok(apply.indexOf('this.startRemoteEvents()') < apply.indexOf('} else if (report.phase !== \'ready\')'));

  const bye = methodBody(page, 'aboutToDisappear(): void {');
  assert.ok(bye.includes('this.stopConversationFollow()'));
  assert.ok(bye.includes('this.stopWorkspaceFollow()'));
  assert.ok(bye.includes('this.stopRemoteEvents()'));
  assert.ok(bye.includes('this.disposed = true'));

  const auth = methodBody(page, 'private handleAuthOutcome(');
  assert.ok(auth.includes('this.stopConversationFollow()'));
  assert.ok(auth.includes('this.stopRemoteEvents()'));
});

test('integration: P1-05 foreground resync leaves P2-05d event state/pending alone', () => {
  const page = readSource(PAGE);
  const body = methodBody(page, 'private onAppForegroundTick(');
  assert.ok(body.includes('planForegroundResync('));
  assert.ok(body.includes('this.loadHistory()'));
  assert.ok(body.includes('this.refreshModelSelection(sessionId)'));
  assert.ok(!body.includes('RemoteEvents'));
  assert.ok(!body.includes('remoteInteractions'));
  assert.ok(!body.includes('remoteEventState'));
  assert.ok(!body.includes('sendComposer('));
});

test('integration: ShellMain keeps InteractionPromptView ahead of the P1-05-adjusted ComposerBar', () => {
  const page = readSource(PAGE);
  const shell = methodBody(page, 'ShellMain() {');
  const historyStart = shell.indexOf("if (this.screen === 'history')");
  assert.ok(historyStart >= 0);
  const history = shell.slice(historyStart);
  const panel = history.indexOf('this.InteractionPromptPanel()');
  const composer = history.indexOf('this.ComposerBar()');
  assert.ok(panel > 0);
  assert.ok(composer > panel);
  assert.ok(shell.includes('this.InteractionListHint()'));
  assert.ok(page.includes("import { InteractionPromptView } from '../components/InteractionPromptView';"));
  assert.ok(page.includes('composerInputMaxHeight()'));
  assert.ok(page.includes('this.layoutFontScale()'));
});

test('integration: HistoryScreen ConversationView keeps P1-05 anchor props + P2-05d reconnect', () => {
  const page = readSource(PAGE);
  const call = page.indexOf('ConversationView({');
  assert.ok(call >= 0);
  const block = page.slice(call, page.indexOf('})', call) + 2);
  for (const needle of [
    'sessionId: this.historySessionId',
    'initialAnchorKey: this.readingAnchorKeyFor(this.historySessionId)',
    'initialAnchorOffset: this.readingAnchorOffsetFor(this.historySessionId)',
    'initialAnchorIndex: this.readingAnchorIndexFor(this.historySessionId)',
    'onAnchorChange:',
    'this.storeReadingAnchor(sessionId, anchor)',
    'onReconnect:',
    'this.startConversationFollow(this.historySessionId)',
    'this.startRemoteEvents()',
  ]) {
    assert.ok(block.includes(needle), 'ConversationView call lost: ' + needle);
  }
});
