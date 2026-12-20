import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  READ_RECOVERED_VISIBLE_MS,
  ReadReconnectMachine,
  isReadLinkWriteFrozen,
  isRetryableRemoteEventsErrorCode,
  planReadRecoveryReadback,
  readReconnectLabel,
} from '../../app/entry/src/main/ets/core/protocol/read-reconnect.ts';
import { backoffBaseMs, backoffDelayMs } from '../../app/entry/src/main/ets/core/protocol/recovery.ts';

const PAGE_URL = new URL('../../app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', import.meta.url);

function readPage(): string {
  return readFileSync(PAGE_URL, 'utf8');
}

function sliceBetween(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `missing start marker: ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `missing end marker: ${end}`);
  return source.slice(from, to);
}

// ---------------------------------------------------------------------------
// Pure state machine
// ---------------------------------------------------------------------------

test('T4 reconnect: one timer at a time, backoff 1/2/4/8/15/30s capped, downward jitter only', () => {
  const machine = new ReadReconnectMachine();
  machine.reset();
  const expectedCaps = [1000, 2000, 4000, 8000, 15000, 30000, 30000];
  let schedule = machine.onLost(true, 0);
  assert.notEqual(schedule, null);
  for (let index = 0; index < expectedCaps.length; index++) {
    assert.equal(schedule!.attempt, index + 1);
    assert.equal(schedule!.delayMs, expectedCaps[index]);
    assert.equal(backoffBaseMs(index), expectedCaps[index]);
    // A duplicate loss while the timer is armed must not create a second timer
    // or bump the attempt count.
    assert.equal(machine.onLost(true, 0), null);
    assert.equal(machine.snapshot().attempt, index + 1);
    assert.equal(machine.snapshot().phase, 'waiting');
    // The armed timer fires exactly once for its own epoch.
    assert.equal(machine.fire(schedule!.token), schedule!.token);
    assert.equal(machine.snapshot().phase, 'connecting');
    assert.equal(machine.fire(schedule!.token), 0);
    schedule = machine.onLost(true, 0);
    assert.notEqual(schedule, null);
  }
  // Jitter only shortens the wait.
  const half = new ReadReconnectMachine();
  half.reset();
  const jittered = half.onLost(true, 0.5);
  assert.equal(jittered!.delayMs, 900);
  assert.equal(jittered!.delayMs <= backoffBaseMs(0), true);
  assert.equal(jittered!.delayMs >= Math.floor(backoffBaseMs(0) * 0.8), true);
  assert.equal(backoffDelayMs(0, 1), 800);
});

test('T4 reconnect: stale/superseded timer epochs are rejected', () => {
  const machine = new ReadReconnectMachine();
  machine.reset();
  const first = machine.onLost(true, 0)!;
  assert.equal(machine.fire(first.token + 100), 0);
  assert.equal(machine.snapshot().phase, 'waiting');
  assert.equal(machine.fire(first.token), first.token);
  // Foreground retry cancels the remaining backoff: the old timer is stale.
  machine.reset();
  const waiting = machine.onLost(true, 0)!;
  const immediate = machine.retryNow(true);
  assert.ok(immediate > 0);
  assert.equal(machine.snapshot().phase, 'connecting');
  assert.equal(machine.fire(waiting.token), 0);
  assert.equal(machine.retryNow(true), 0, 'no second concurrent attempt while in flight');
  // A stale epoch cannot start a mux after the machine stopped.
  machine.stop();
  assert.equal(machine.fire(immediate), 0);
  assert.equal(machine.retryNow(true), 0);
  assert.equal(machine.snapshot().phase, 'stopped');
});

test('T4 reconnect: success resets backoff; only recovery returns true', () => {
  const machine = new ReadReconnectMachine();
  assert.equal(machine.onSuccess(), false, 'first healthy ready is not a recovery');
  assert.equal(machine.snapshot().phase, 'idle');
  machine.reset();
  const lost = machine.onLost(true, 0)!;
  assert.equal(machine.fire(lost.token), lost.token);
  assert.equal(machine.onSuccess(), true);
  assert.equal(machine.snapshot().phase, 'recovered');
  assert.equal(machine.snapshot().attempt, 0);
  assert.equal(machine.snapshot().delayMs, 0);
  machine.dismissRecovered();
  assert.equal(machine.snapshot().phase, 'idle');
  // A fresh outage starts again at attempt 1 / 1s.
  const again = machine.onLost(true, 0)!;
  assert.equal(again.attempt, 1);
  assert.equal(again.delayMs, 1000);
});

test('T4 reconnect: auth/permanent refusal stops the loop; manual retry starts a fresh chain', () => {
  const machine = new ReadReconnectMachine();
  machine.reset();
  const pending = machine.onLost(true, 0)!;
  assert.equal(machine.onLost(false, 0), null, 'ineligible loss stops and schedules nothing');
  assert.equal(machine.snapshot().phase, 'stopped');
  assert.equal(machine.fire(pending.token), 0);
  assert.equal(machine.retryNow(true), 0);
  // Manual action is still possible from stopped and invalidates old epochs.
  const manual = machine.manualAttempt();
  assert.ok(manual > 0);
  assert.equal(machine.snapshot().phase, 'connecting');
  assert.equal(machine.snapshot().attempt, 1);
  assert.equal(machine.fire(pending.token), 0);
  // A failed manual attempt schedules the next backoff step (attempt 2 -> 2s).
  const next = machine.onLost(true, 0)!;
  assert.equal(next.attempt, 2);
  assert.equal(next.delayMs, 2000);
  // manualAttempt cancels an armed timer and runs that same attempt now.
  const resetToken = machine.manualAttempt();
  assert.ok(resetToken > 0);
  assert.equal(machine.fire(next.token), 0);
  assert.equal(machine.snapshot().attempt, 2);
  assert.equal(machine.snapshot().phase, 'connecting');
});

test('T4 reconnect: UI labels are explicit and hidden when healthy', () => {
  const waiting = readReconnectLabel('waiting', 2, 1500);
  assert.match(waiting, /交互通道已断开/);
  assert.match(waiting, /约 2 秒后自动重试（第 2 次）/);
  const connecting = readReconnectLabel('connecting', 1, 0);
  assert.match(connecting, /正在重连交互通道/);
  assert.match(connecting, /第 1 次/);
  const recovered = readReconnectLabel('recovered', 0, 0);
  assert.match(recovered, /已恢复/);
  assert.match(recovered, /重新读取会话与项目列表/);
  for (const phase of ['idle', 'stopped', 'bogus']) {
    assert.equal(readReconnectLabel(phase, 0, 0), '');
  }
  assert.ok(READ_RECOVERED_VISIBLE_MS > 0);
});

test('T4 reconnect: permanent gateway refusals are not auto-retried', () => {
  assert.equal(isRetryableRemoteEventsErrorCode('gateway/interactions-forbidden'), false);
  assert.equal(isRetryableRemoteEventsErrorCode('gateway/service-unavailable'), false);
  assert.equal(isRetryableRemoteEventsErrorCode('gateway/arguments-invalid'), false);
  assert.equal(isRetryableRemoteEventsErrorCode('gateway/peer-disposed'), true);
  assert.equal(isRetryableRemoteEventsErrorCode('gateway/internal'), true);
  assert.equal(isRetryableRemoteEventsErrorCode('some/other'), true);
});

test('T4 reconnect: writes are frozen only while the read channel is lost/reconnecting', () => {
  assert.equal(isReadLinkWriteFrozen({ disposed: false, phase: 'ready', readReconnectPhase: 'waiting' }), true);
  assert.equal(isReadLinkWriteFrozen({ disposed: false, phase: 'ready', readReconnectPhase: 'connecting' }), true);
  assert.equal(isReadLinkWriteFrozen({ disposed: false, phase: 'ready', readReconnectPhase: 'idle' }), false);
  assert.equal(isReadLinkWriteFrozen({ disposed: false, phase: 'ready', readReconnectPhase: 'recovered' }), false);
  assert.equal(isReadLinkWriteFrozen({ disposed: false, phase: 'ready', readReconnectPhase: 'stopped' }), false);
  assert.equal(isReadLinkWriteFrozen({ disposed: true, phase: 'ready', readReconnectPhase: 'idle' }), true);
  assert.equal(isReadLinkWriteFrozen({ disposed: false, phase: 'unauthorized', readReconnectPhase: 'idle' }), true);
  assert.equal(isReadLinkWriteFrozen({ disposed: false, phase: 'forbidden', readReconnectPhase: 'idle' }), true);
});

test('T4 reconnect: recovery readback plan is read-only and covers list/workspace/history/projections', () => {
  const historyPlan = planReadRecoveryReadback({
    phase: 'ready', screen: 'history', historySessionId: 'session-1', workspaceFollowState: 'error',
  });
  assert.deepEqual(historyPlan, {
    reloadList: true, restartWorkspaceFollow: true, reloadHistory: true, reloadProjections: true,
  });
  const listPlan = planReadRecoveryReadback({
    phase: 'ready', screen: 'list', historySessionId: '', workspaceFollowState: 'off',
  });
  assert.deepEqual(listPlan, {
    reloadList: true, restartWorkspaceFollow: true, reloadHistory: false, reloadProjections: false,
  });
  // Never double a follow that is already connecting.
  const connectingFollow = planReadRecoveryReadback({
    phase: 'ready', screen: 'list', historySessionId: '', workspaceFollowState: 'connecting',
  });
  assert.equal(connectingFollow.restartWorkspaceFollow, false);
  // A page that is not ready (401/403/check) reads nothing back automatically.
  const notReady = planReadRecoveryReadback({
    phase: 'unauthorized', screen: 'history', historySessionId: 'session-1', workspaceFollowState: 'error',
  });
  assert.deepEqual(notReady, {
    reloadList: false, restartWorkspaceFollow: false, reloadHistory: false, reloadProjections: false,
  });
});

// ---------------------------------------------------------------------------
// Static wiring in NativeWorkspacePage
// ---------------------------------------------------------------------------

test('T4 wiring: main page owns a single auto retry timer backed by the pure machine', () => {
  const page = readPage();
  assert.match(page, /ReadReconnectMachine,\s*ReadReconnectSchedule,\s*ReadReconnectSnapshot/);
  assert.match(page, /private readReconnect: ReadReconnectMachine = new ReadReconnectMachine\(\);/);
  assert.match(page, /private readReconnectTimer: number = -1;/);
  assert.match(page, /@State readReconnectPhase: string = 'idle';/);
  assert.match(page, /@State readReconnectAttempt: number = 0;/);
  assert.match(page, /@State readReconnectDelayMs: number = 0;/);

  const schedule = sliceBetween(page, 'private scheduleReadReconnect(eligible: boolean): void {', 'private onReadReconnectTimer(token: number): void {');
  assert.match(schedule, /this\.readReconnect\.onLost\(eligible, Math\.random\(\)\)/);
  assert.match(schedule, /if \(this\.readReconnectPhase !== 'waiting'\)/);
  assert.match(schedule, /if \(plan === null\)/);
  assert.match(schedule, /this\.readReconnectTimer = setTimeout\(\(\) => \{/);
  assert.match(schedule, /this\.onReadReconnectTimer\(token\);/);
  assert.match(schedule, /\}, plan\.delayMs\);/);
  assert.equal((schedule.match(/setTimeout\(/g) || []).length, 1, 'exactly one retry timer');

  const timer = sliceBetween(page, 'private onReadReconnectTimer(token: number): void {', 'private tryReadReconnectNow(): boolean {');
  assert.match(timer, /const fired: number = this\.readReconnect\.fire\(token\);/);
  assert.match(timer, /if \(fired === 0\)/);
  assert.match(timer, /this\.beginRemoteEventsAttempt\(\);/);

  const failure = sliceBetween(page, 'private failRemoteEvents(token: number, message: string, autoRetry: boolean = true): void {', 'private clearReadReconnectTimer(): void {');
  assert.match(failure, /const protocolStop: boolean = message\.indexOf\('交互通道协议错误'\) >= 0/);
  assert.match(failure, /message\.indexOf\('交互通道收到无法识别的数据'\) >= 0/);
  assert.match(failure, /this\.scheduleReadReconnect\(autoRetry && !protocolStop && this\.phase === 'ready' && !this\.disposed\)/);
  assert.match(failure, /token !== this\.eventsToken/);
  // The error frame's gateway code decides whether auto retry is allowed.
  assert.match(page, /this\.failRemoteEvents\(token, describeRemoteEventsStreamError\(frame\.error\.code, frame\.error\.message\),\s*isRetryableRemoteEventsErrorCode\(frame\.error\.code\)\);/);
  assert.match(page, /this\.failRemoteEvents\(token, '交互通道收到无法识别的数据[^\n]*'\);/);
  assert.match(page, /this\.failRemoteEvents\(token, '交互通道协议错误：重复的 ready。'\);/);
  // A cheap read-only list check lets the existing auth path stop a 401/403 loop.
  assert.match(failure, /this\.verifyReadAuthAfterLoss\(\);/);
  const authCheck = sliceBetween(page, 'private verifyReadAuthAfterLoss(): void {', 'private handleRemoteEventsFrame(');
  assert.match(authCheck, /sdk\.listSessions\(\)/);
  assert.match(authCheck, /outcome\.phase === 'unauthorized' \|\| outcome\.phase === 'forbidden'/);
  assert.match(authCheck, /this\.handleAuthOutcome\(outcome\);/);
});

test('T4 wiring: generation is bumped per events mux and the channel recovers through readback', () => {
  const page = readPage();
  // openRemoteEventsMux uses the eventsToken generation; every callback and
  // the connect promise check it (existing token guards remain).
  const open = sliceBetween(page, 'private openRemoteEventsMux(): void {', 'private stopRemoteEvents(): void {');
  assert.match(open, /const token: number = this\.eventsToken;/);
  assert.match(open, /token !== this\.eventsToken/);
  assert.match(open, /this\.failRemoteEvents\(token,/);
  // startRemoteEvents calls teardown (which increments eventsToken) before open.
  const start = sliceBetween(page, 'private startRemoteEvents(): void {', 'private beginRemoteEventsAttempt(): void {');
  assert.match(start, /if \(this\.readReconnect\.snapshot\(\)\.phase === 'idle'\) \{\s*this\.readReconnect\.reset\(\);\s*\} else \{\s*this\.readReconnect\.manualAttempt\(\);\s*\}/);
  assert.match(start, /this\.teardownRemoteEvents\(\);/);
  assert.match(start, /this\.openRemoteEventsMux\(\);/);
  const teardown = sliceBetween(page, 'private teardownRemoteEvents(): void {', 'private failRemoteEvents(');
  assert.match(teardown, /this\.eventsToken \+= 1;/);
  const stop = sliceBetween(page, 'private stopRemoteEvents(): void {', 'private teardownRemoteEvents(): void {');
  assert.match(stop, /this\.clearReadReconnectTimer\(\);/);
  assert.match(stop, /this\.readReconnect\.stop\(\);/);

  // Initial connect after applyReport(ready) is not a "recovery"; manual buttons keep the default.
  assert.match(page, /this\.readReconnect\.reset\(\);\s*this\.syncReadReconnectUi\(\);\s*this\.loadSessions\(\);\s*this\.startWorkspaceFollow\(\);\s*this\.startRemoteEvents\(\);/);
  assert.ok((page.match(/this\.startRemoteEvents\(\);/g) || []).length >= 2, 'manual reconnect buttons remain');

  // ready -> onSuccess -> recovery readback + transient recovered banner.
  const ready = sliceBetween(page, "if (parsed.kind === 'ready' && parsed.ready !== null) {", "if (this.eventsClientId.length === 0) {");
  assert.match(ready, /const recovered: boolean = this\.readReconnect\.onSuccess\(\);/);
  assert.match(ready, /if \(recovered\) \{\s*(?:this\.clearReadLinkFreezeNotices\(\);\s*)?this\.performReadRecoveryReadback\(\);\s*this\.scheduleReadRecoveredDismiss\(\);\s*\}/);

  const readback = sliceBetween(page, 'private performReadRecoveryReadback(): void {', 'private scheduleReadRecoveredDismiss(): void {');
  assert.match(readback, /planReadRecoveryReadback\(/);
  assert.match(readback, /this\.loadSessions\(\);/);
  assert.match(readback, /this\.startWorkspaceFollow\(\);/);
  assert.match(readback, /this\.loadHistory\(\);/);
  assert.match(readback, /this\.refreshModelSelection\(sessionId\);/);
  assert.match(readback, /this\.refreshPresetState\(sessionId\);/);
  assert.match(readback, /this\.refreshComposerQueue\(sessionId\);/);
  assert.match(readback, /this\.scheduleUserQuestionsProjectionRefresh\(\);/);
  assert.match(readback, /this\.refreshAttachmentLimits\(sessionId\);/);
  assert.equal(/stopConversationFollow\(\)/.test(readback), false, 'readback does not clear conversation state directly');
  assert.equal(/composerDrafts\s*=/.test(readback), false, 'readback never clears drafts');
});

test('T4 wiring: foreground cancels remaining backoff, retries now, then skips duplicate resync', () => {
  const page = readPage();
  const foreground = sliceBetween(page, 'private onAppForegroundTick(propName: string): void {', 'if (decision.consume) {');
  assert.match(foreground, /const foreground: boolean = AppStorage\.get<boolean>\('appForeground'\) \?\? true;/);
  assert.match(foreground, /if \(foreground && this\.tryReadReconnectNow\(\)\) \{/);
  assert.match(foreground, /this\.foregroundSeenTick = this\.appForegroundTick;/);
  assert.match(foreground, /return;/);
  const retry = sliceBetween(page, 'private tryReadReconnectNow(): boolean {', 'private performReadRecoveryReadback(): void {');
  assert.match(retry, /this\.readReconnect\.retryNow\(true\)/);
  assert.match(retry, /if \(token === 0\) \{\s*return false;\s*\}/);
  assert.match(retry, /this\.clearReadReconnectTimer\(\);/);
  assert.match(retry, /this\.beginRemoteEventsAttempt\(\);/);
  // The existing plan (and its background guard) is still the fallback path.
  assert.match(foreground, /const decision: ForegroundResyncDecision = planForegroundResync\(\{/);
  assert.match(foreground, /foreground: foreground,/);
  assert.match(page, /if \(decision\.reason === 'background' \|\| decision\.reason === 'phase-not-ready'\)/);
});

test('T4 wiring: UI shows explicit reconnect/recovered status with ids and accessibility text', () => {
  const page = readPage();
  assert.match(page, /@State readReconnectPhase: string = 'idle';/);
  const labelFn = sliceBetween(page, 'private readReconnectBannerText(): string {', 'private scheduleReadReconnect(eligible: boolean): void {');
  assert.match(labelFn, /readReconnectLabel\(this\.readReconnectPhase, this\.readReconnectAttempt, this\.readReconnectDelayMs\)/);
  const banner = sliceBetween(page, 'ReadReconnectBanner() {', 'ShellMain() {');
  assert.match(banner, /\.id\('read-reconnect-banner'\)/);
  assert.match(banner, /\.id\('read-reconnect-text'\)/);
  assert.match(banner, /\.accessibilityText\(this\.readReconnectBannerText\(\)\)/);
  assert.match(banner, /this\.readReconnectBannerText\(\)/);
  assert.match(page, /this\.ShellTopBar\(\)\s*if \(this\.readReconnectBannerText\(\)\.length > 0\) \{\s*this\.ReadReconnectBanner\(\)\s*\}/);
  const dismiss = sliceBetween(page, 'private scheduleReadRecoveredDismiss(): void {', 'private readLinkWriteFrozen(): boolean {');
  assert.match(dismiss, /this\.readReconnect\.dismissRecovered\(\);/);
  assert.match(dismiss, /\}, READ_RECOVERED_VISIBLE_MS\);/);
  // Manual reconnect controls remain wired to startRemoteEvents().
  assert.ok((page.match(/onReconnect: \(\) => \{/g) || []).length >= 3);
  assert.ok((page.match(/this\.startRemoteEvents\(\);/g) || []).length >= 2);
});

test('T4 wiring: writes are refused at their entry points while reconnecting (not just disabled)', () => {
  const page = readPage();
  const helper = sliceBetween(page, 'private readLinkWriteFrozen(): boolean {', 'private handleRemoteEventsFrame(');
  assert.match(helper, /isReadLinkWriteFrozen\(\{\s*disposed: this\.disposed,\s*phase: this\.phase,\s*readReconnectPhase: this\.readReconnectPhase,\s*\}\)/);

  const methods = [
    ['private canSendComposer(): boolean {', 'private sendComposer(): void {'],
    ['private sendComposer(): void {', 'private stopComposerTurn(): void {'],
    ['private stopComposerTurn(): void {', 'private clearComposerQueueTimer(): void {'],
    ['private removeQueuedItem(item: ComposerQueueItem): void {', 'private composerQueueBusy(): boolean {'],
    ['private steerQueuedItem(item: ComposerQueueItem): void {', 'private composerInputHeight(): number {'],
    ['private selectModelOption(option: ModelSelectOption): void {', 'private applyPresetState(): void {'],
    ['private selectPresetOption(option: PresetSelectOption): void {', 'private openHistory(item: SessionSummary): void {'],
    ['private newSessionInGroup(group: SessionBrowserGroup): void {', 'private failCreateReadback(reason: string): void {'],
    ['private submitRename(): void {', 'private failRenameReadback(reason: string): void {'],
    ['private submitArchive(): void {', 'private failArchiveReadback(reason: string): void {'],
    ['private submitProjectAdmin(): void {', 'private failProjectAdminReadback(reason: string): void {'],
  ];
  for (const [start, end] of methods) {
    const body = sliceBetween(page, start, end);
    assert.match(body, /this\.readLinkWriteFrozen\(\)/, `missing write guard in ${start}`);
  }
  // The composer guard is inside both send entry points and keeps the draft.
  const send = sliceBetween(page, 'private sendComposer(): void {', 'private stopComposerTurn(): void {');
  assert.match(send, /this\.composerNotice = '实时通道正在重连，暂时不能发送；草稿已保留，恢复后请再确认发送。';/);
  // Auth/leave/dispose already call stopRemoteEvents(), which now stops the machine.
  assert.match(page, /private handleAuthOutcome\(outcome: RpcCallOutcome\): void \{[\s\S]*?this\.stopRemoteEvents\(\);/);
});
