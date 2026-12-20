import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);

function readSource(relative: string): string {
  return readFileSync(new URL(relative, ROOT), 'utf8');
}

function methodBlock(source: string, signature: string): string {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, 'missing ' + signature);
  const end = source.indexOf('\n  private ', start + signature.length);
  return source.slice(start, end > start ? end : start + 6000);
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

test('P1-05 anchor fix: a completed loadHistory tells a still-mounted ConversationView to resume its reading intent', () => {
  const page = readSource('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets');
  const load = methodBlock(page, 'private loadHistory(): void {');
  assert.ok(load.includes('this.historyReloadVersion += 1'));
  const viewCall = page.slice(page.indexOf('ConversationView({'));
  assert.ok(viewCall.includes('historyReloadVersion: this.historyReloadVersion'));

  const view = readSource('app/entry/src/main/ets/components/ConversationView.ets');
  assert.ok(view.includes("@Prop @Watch('onHistoryReload') historyReloadVersion"));
  const handler = methodBlock(view, 'private onHistoryReload(');
  assert.ok(handler.includes('planReadingResume('));
  assert.ok(handler.includes("plan.kind === 'bottom'"));
  assert.ok(handler.includes('this.scheduleBottom('));
  assert.ok(handler.includes("plan.kind === 'key'"));
  assert.ok(handler.includes('this.scheduleRestore('));
  assert.ok(handler.includes('this.pendingAnchor = this.currentAnchor'));
  assert.ok(handler.includes('this.armPendingDeadline()'));
  assert.ok(handler.includes('this.lastRowKeys = keys'));
  assert.ok(!handler.includes('scrollEdge(Edge.Top)'));
  assert.ok(!handler.includes('scrollToIndex(0'));

  // The resync itself is still a real re-read (T4), not a no-op.
  const tick = methodBlock(page, 'private onAppForegroundTick(');
  assert.ok(tick.includes('this.loadHistory()'));
});

test('P1-05 anchor fix: reaching the bottom always clears the anchor, also inside a settle-suppression window', () => {
  const view = readSource('app/entry/src/main/ets/components/ConversationView.ets');
  const stopStart = view.indexOf('.onScrollStop(() => {');
  const stopEnd = view.indexOf('.onAreaChange(', stopStart);
  const stop = view.slice(stopStart, stopEnd);
  const emitAt = stop.indexOf('this.emitAnchor(null)');
  const suppressAt = stop.indexOf('if (!this.suppressAnchorSave)');
  assert.ok(emitAt >= 0, 'onScrollStop must clear the anchor at the bottom');
  assert.ok(suppressAt > emitAt, 'the clear must not sit behind the suppress gate');

  const bottom = methodBlock(view, 'private scrollToBottomNow(): void {');
  assert.ok(bottom.includes('this.emitAnchor(null)'));

  const disappear = methodBlock(view, 'aboutToDisappear(): void {');
  assert.ok(disappear.includes('this.emitAnchor(this.autoFollow ? null : this.currentAnchor)'));
});

test('P1-05 anchor fix: anchor capture measures the real first visible row instead of trusting a lagging index', () => {
  const view = readSource('app/entry/src/main/ets/components/ConversationView.ets');
  assert.ok(view.includes('this.scroller.getVisibleListContentInfo('));
  const refresh = methodBlock(view, 'private refreshAnchorFromViewport(): void {');
  assert.ok(refresh.includes('this.measuredFirstVisibleIndex()'));
  const measured = methodBlock(view, 'private measuredFirstVisibleIndex(): number {');
  assert.ok(measured.includes('this.firstVisibleIndex'));
});

test('P1-05 deep anchor: block fields flow through the page store into the view mount', () => {
  const page = readSource('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets');
  assert.ok(page.includes('private readingAnchorBlockIndexFor(sessionId: string): number {'));
  assert.ok(page.includes('private readingAnchorBlockFractionFor(sessionId: string): number {'));
  assert.ok(page.includes('initialAnchorBlockIndex: this.readingAnchorBlockIndexFor(this.historySessionId)'));
  assert.ok(page.includes('initialAnchorBlockFraction: this.readingAnchorBlockFractionFor(this.historySessionId)'));

  const view = readSource('app/entry/src/main/ets/components/ConversationView.ets');
  assert.ok(view.includes('@Prop initialAnchorBlockIndex: number = -1;'));
  assert.ok(view.includes('@Prop initialAnchorBlockFraction: number = 0;'));
  const appear = methodBlock(view, 'aboutToAppear(): void {');
  assert.ok(appear.includes('this.initialAnchorBlockIndex, this.initialAnchorBlockFraction'));
});

test('P1-05 deep anchor: tall Markdown rows measure block ids and re-derive the offset from block geometry', () => {
  const view = readSource('app/entry/src/main/ets/components/ConversationView.ets');
  const markdown = readSource('app/entry/src/main/ets/components/MarkdownView.ets');

  // MarkdownView exposes one measurable wrapper per block with a stable id
  // scoped by the ConversationItem key; ConversationView supplies that scope.
  assert.ok(markdown.includes('@Prop blockScope: string = \'\';'));
  assert.ok(markdown.includes('export function markdownBlockElementId(scope: string, blockIndex: number): string {'));
  assert.ok(markdown.includes('.id(markdownBlockElementId(this.blockScope, index))'));
  assert.ok(view.includes("import { MarkdownView, markdownBlockElementId } from './MarkdownView';"));
  assert.ok(view.includes('blockScope: this.item.key,'));

  // The List itself is measured (for the viewport-top coordinate).
  assert.ok(view.includes("const CONVERSATION_LIST_ID: string = 'p105-conversation-list';"));
  assert.ok(view.includes('.id(CONVERSATION_LIST_ID)'));
  assert.ok(view.includes('getRectangleById(markdownBlockElementId(scope, blockIndex))'));
  assert.ok(view.includes('getRectangleById(CONVERSATION_LIST_ID)'));

  // Capture records (blockIndex, blockFraction) for a tall assistant row and
  // keeps the flat offset fallback for ordinary rows.
  const refresh = methodBlock(view, 'private refreshAnchorFromViewport(): void {');
  assert.ok(refresh.includes('this.captureBlockPosition(keys[index], index)'));
  assert.ok(refresh.includes('makeReadingAnchor(keys[index], offset, index, blockIndex, blockFraction)'));
  const capture = methodBlock(view, 'private captureBlockPosition(key: string, rowIndex: number): number[] | null {');
  assert.ok(capture.includes('row.height < this.viewportHeight * 0.6'));
  assert.ok(capture.includes("group.items[0].kind !== 'assistant'"));
  assert.ok(capture.includes('parseFor(group.items[0])'));
  assert.ok(capture.includes('(listTop - chosenBand.top) / chosenBand.height'));

  // The scheduled restore re-measures the anchor block under the current
  // layout before applying scrollToIndex, and updates the stored vp offset.
  const schedule = methodBlock(view, 'private scheduleRestore(');
  assert.ok(schedule.includes('this.measuredBlockOffset(runtimePlan.index, anchor)'));
  assert.ok(schedule.includes('offset: measured'));
  assert.ok(schedule.includes('makeReadingAnchor(anchor.key, measured, runtimePlan.index,'));
  assert.ok(view.includes('return planReadingBlockOffset(anchor, blockTopInRow, band.height, CONVERSATION_CONTENT_START_VP);'));

  // Pending-anchor restore must not drop the deep locator.
  const pending = methodBlock(view, 'private tryRestorePendingAnchor(nextKeys: string[]): boolean {');
  assert.ok(pending.includes('pending.blockIndex, pending.blockFraction'));
});
