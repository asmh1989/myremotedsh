import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_WORKSPACE_MODE,
  LOGOUT_CLEANUP_ORDER,
  LOGOUT_PRESERVED_PREFERENCES,
  WORKSPACE_SWITCH_COST,
  WORKSPACE_SWITCH_DELAY_MS,
  decideWorkspaceSwitch,
  orderLogoutCleanupTasks,
  runLogoutCleanup,
  workspaceSwitchPrompt,
  workspaceSwitchStillValid,
} from '../../app/entry/src/main/ets/core/connection/workspace-switch.ts';
import type {
  LogoutCleanupResult,
  LogoutCleanupStep,
  LogoutCleanupTask,
  WorkspaceSwitchTicket,
} from '../../app/entry/src/main/ets/core/connection/workspace-switch.ts';
import {
  decideWorkspaceCookie,
  decideWorkspaceCookieFromJar,
  parseWorkspaceCookieHeader,
  workspaceCookieMatchesStored,
} from '../../app/entry/src/main/ets/core/connection/workspace-cookie.ts';
import type { WorkspaceCookieIdentity } from '../../app/entry/src/main/ets/core/connection/workspace-cookie.ts';
import {
  WORKSPACE_MODE_NATIVE,
  WORKSPACE_MODE_WEB,
  parseWorkspaceMode,
} from '../../app/entry/src/main/ets/core/connection/session-context.ts';

const ETS_ROOT = new URL('../../app/entry/src/main/ets/', import.meta.url);
const ORIGIN = 'http://2.0.1.3:3090';
const REMOTE_NAME = 'dsh-remote-AbC_12-x';
const REMOTE_VALUE = 'v2.token_value-123';
const CREDENTIAL: WorkspaceCookieIdentity = { origin: ORIGIN, name: REMOTE_NAME, value: REMOTE_VALUE };

function readEts(relative: string): string {
  return readFileSync(new URL(relative, ETS_ROOT), 'utf8');
}

function sliceBetween(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `missing start marker: ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `missing end marker: ${end}`);
  return source.slice(from, to);
}

// ---------------------------------------------------------------------------
// T9: default mode, manual switch policy, confirmation copy, stale callbacks
// ---------------------------------------------------------------------------

test('P2-06 T9: default workspace mode remains official Web', () => {
  assert.equal(DEFAULT_WORKSPACE_MODE, WORKSPACE_MODE_WEB);
  assert.equal(DEFAULT_WORKSPACE_MODE, 'web');
  assert.equal(DEFAULT_WORKSPACE_MODE === WORKSPACE_MODE_NATIVE, false);
  assert.equal(parseWorkspaceMode(undefined), 'web');
  assert.equal(parseWorkspaceMode(''), 'web');
  assert.equal(parseWorkspaceMode('bogus'), 'web');
  assert.equal(parseWorkspaceMode('native'), 'native');

  const index = readEts('pages/Index.ets');
  assert.match(index, /@State workspaceMode: WorkspaceMode = WORKSPACE_MODE_WEB;/);
  const prefs = readEts('services/AppPreferences.ets');
  assert.match(prefs, /workspaceMode: 'web'/);
  const settings = readEts('views/SettingsSheet.ets');
  assert.match(settings, /官方 DSH Web 工作台（默认）/);
});

test('P2-06 T9: manual Web<->native switches are confirmed; duplicates are blocked', () => {
  assert.deepEqual(decideWorkspaceSwitch('web', 'native', false, false),
    { kind: 'confirm', target: 'native' });
  assert.deepEqual(decideWorkspaceSwitch('native', 'web', false, false),
    { kind: 'confirm', target: 'web' });
  assert.equal(decideWorkspaceSwitch('web', 'web', false, false).kind, 'noop');
  assert.equal(decideWorkspaceSwitch('native', 'native', false, false).kind, 'noop');
  // Unknown values fail safe to Web, never to native.
  assert.deepEqual(decideWorkspaceSwitch('native', 'bogus', false, false),
    { kind: 'confirm', target: 'web' });
  assert.deepEqual(decideWorkspaceSwitch('web', 'bogus', false, false),
    { kind: 'noop', target: 'web' });
  // While switching/logging out every further request is blocked.
  assert.equal(decideWorkspaceSwitch('web', 'native', true, false).kind, 'blocked');
  assert.equal(decideWorkspaceSwitch('native', 'web', true, false).kind, 'blocked');
  assert.equal(decideWorkspaceSwitch('web', 'native', false, true).kind, 'blocked');
  assert.equal(decideWorkspaceSwitch('web', 'native', true, true).kind, 'blocked');
});

test('P2-06 T9: switch confirmation states the remote cost in both directions', () => {
  assert.equal(WORKSPACE_SWITCH_DELAY_MS, 80);
  for (const target of [WORKSPACE_MODE_WEB, WORKSPACE_MODE_NATIVE]) {
    for (const inWorkspace of [true, false]) {
      const prompt = workspaceSwitchPrompt(target, inWorkspace);
      assert.equal(prompt.confirmLabel, '切换');
      assert.match(prompt.message, /不会取消已经在途或已经发生的远程操作/);
      assert.match(prompt.message, /无法撤销/);
      assert.match(prompt.message, /电脑端确认/);
      assert.ok(prompt.message.includes(WORKSPACE_SWITCH_COST));
    }
  }
  assert.match(workspaceSwitchPrompt('native', true).title, /原生工作台/);
  assert.match(workspaceSwitchPrompt('web', true).title, /官方 Web 工作台/);
  assert.match(workspaceSwitchPrompt('native', true).message, /卸载/);
  assert.match(workspaceSwitchPrompt('native', true).message, /未开启本机保存的草稿与临时状态不会保留/);
  assert.match(workspaceSwitchPrompt('web', true).message, /卸载/);
  assert.match(workspaceSwitchPrompt('native', false).message, /下次进入工作台时生效/);
});

test('P2-06 T9: delayed mount tickets are rejected after cancel, logout or another switch', () => {
  const ticket: WorkspaceSwitchTicket = { token: 3, target: 'web' };
  assert.equal(workspaceSwitchStillValid(ticket, 3, 'switching', 'web'), true);
  assert.equal(workspaceSwitchStillValid(ticket, 4, 'switching', 'web'), false, 'newer switch token');
  assert.equal(workspaceSwitchStillValid(ticket, 3, 'connect', 'web'), false, 'logout/leave stage');
  assert.equal(workspaceSwitchStillValid(ticket, 3, 'switching', 'native'), false, 'target changed');
  assert.equal(workspaceSwitchStillValid(ticket, 3, 'workspace', 'web'), false, 'already mounted');
  assert.equal(workspaceSwitchStillValid({ token: 0, target: 'web' }, 0, 'switching', 'web'), false);
});

// ---------------------------------------------------------------------------
// T10: WebView cookie must match the current protected credential for this origin
// ---------------------------------------------------------------------------

test('P2-06 T10: a missing/other-origin credential always yields expired, never a cookie reuse', () => {
  const existing = `${REMOTE_NAME}=${REMOTE_VALUE}`;
  assert.equal(decideWorkspaceCookie(ORIGIN, null, existing), 'expired');
  assert.equal(decideWorkspaceCookie(ORIGIN, null, existing + '; theme=dark'), 'expired');
  // Stored credential belongs to another origin -> no cross-origin use.
  assert.equal(decideWorkspaceCookie(ORIGIN, { ...CREDENTIAL, origin: 'http://2.0.1.3:3091' }, existing), 'expired');
  assert.equal(decideWorkspaceCookie('http://2.0.1.3:3091', CREDENTIAL, existing), 'expired');
  assert.equal(decideWorkspaceCookie('', CREDENTIAL, existing), 'expired');
  // Malformed credential shapes are not injected/reused.
  assert.equal(decideWorkspaceCookie(ORIGIN, { ...CREDENTIAL, name: 'dsh-auth-x' }, existing), 'expired');
  assert.equal(decideWorkspaceCookie(ORIGIN, { ...CREDENTIAL, value: 'short' }, existing), 'expired');
});

test('P2-06 T10: only an exactly matching same-origin cookie is reused, otherwise re-inject', () => {
  assert.equal(decideWorkspaceCookie(ORIGIN, CREDENTIAL, ''), 'inject');
  assert.equal(decideWorkspaceCookie(ORIGIN, CREDENTIAL, 'theme=dark; locale=zh'), 'inject');
  assert.equal(decideWorkspaceCookie(ORIGIN, CREDENTIAL, `${REMOTE_NAME}=stale-old-value`), 'inject');
  assert.equal(decideWorkspaceCookie(ORIGIN, CREDENTIAL, `dsh-remote-OTHHASH=${REMOTE_VALUE}`), 'inject');
  assert.equal(decideWorkspaceCookie(ORIGIN, CREDENTIAL, `${REMOTE_NAME}=${REMOTE_VALUE}`), 'reuse');
  assert.equal(decideWorkspaceCookie(ORIGIN, CREDENTIAL, `theme=dark; ${REMOTE_NAME}=${REMOTE_VALUE}; x=1`), 'reuse');
  // Duplicate same-name cookies are ambiguous: never reuse unless every value matches.
  assert.equal(decideWorkspaceCookie(ORIGIN, CREDENTIAL,
    `${REMOTE_NAME}=${REMOTE_VALUE}; ${REMOTE_NAME}=stale-old-value`), 'inject');
  assert.equal(decideWorkspaceCookie(ORIGIN, CREDENTIAL,
    `${REMOTE_NAME}=${REMOTE_VALUE}; ${REMOTE_NAME}=${REMOTE_VALUE}`), 'reuse');
  assert.equal(workspaceCookieMatchesStored(`${REMOTE_NAME}=${REMOTE_VALUE}`, CREDENTIAL), true);
  assert.equal(workspaceCookieMatchesStored(`${REMOTE_NAME}=other`, CREDENTIAL), false);
});

test('P2-06 T10: cookie parsing tolerates header shapes without trusting unrelated pairs', () => {
  assert.deepEqual(parseWorkspaceCookieHeader(''), []);
  assert.deepEqual(parseWorkspaceCookieHeader('; ;'), []);
  assert.deepEqual(parseWorkspaceCookieHeader('a=1; b=x=y; c='), [
    { name: 'a', value: '1' }, { name: 'b', value: 'x=y' }, { name: 'c', value: '' },
  ]);
  assert.deepEqual(parseWorkspaceCookieHeader('  spaced = value  ; flag'), [
    { name: 'spaced', value: 'value' },
  ]);
});

test('P2-06 T10: reuse only consults the cookie header scoped to the exact origin', () => {
  const matching = `${REMOTE_NAME}=${REMOTE_VALUE}`;
  // A matching cookie under another origin must never authorize this origin.
  assert.equal(decideWorkspaceCookieFromJar(ORIGIN, CREDENTIAL, [
    { origin: 'http://2.0.1.3:3091', header: matching },
    { origin: ORIGIN, header: '' },
  ]), 'inject');
  assert.equal(decideWorkspaceCookieFromJar(ORIGIN, CREDENTIAL, [
    { origin: 'http://2.0.1.3:3091', header: matching },
  ]), 'inject');
  // The target origin's own header is still honoured exactly.
  assert.equal(decideWorkspaceCookieFromJar(ORIGIN, CREDENTIAL, [
    { origin: ORIGIN, header: matching },
  ]), 'reuse');
  // Other-origin values never mask a stale same-origin value.
  assert.equal(decideWorkspaceCookieFromJar(ORIGIN, CREDENTIAL, [
    { origin: ORIGIN, header: `${REMOTE_NAME}=stale-old-value` },
    { origin: 'http://2.0.1.3:3091', header: matching },
  ]), 'inject');
});

// ---------------------------------------------------------------------------
// T10: logout cleanup ordering, await, failure handling and preferences
// ---------------------------------------------------------------------------

test('P2-06 T10: logout cleanup awaits steps strictly in drafts->cookies->storage->cache->credential order', async () => {
  const calls: string[] = [];
  let releaseDrafts: (() => void) | null = null;
  const draftsGate = new Promise<void>((resolve) => { releaseDrafts = resolve; });
  const tasks: LogoutCleanupTask[] = [
    { step: 'credential', run: async () => { calls.push('credential'); } },
    { step: 'web-cache', run: async () => { calls.push('web-cache'); } },
    { step: 'web-storage', run: async () => { calls.push('web-storage'); } },
    {
      step: 'cookies',
      run: async () => { calls.push('cookies'); },
    },
    {
      step: 'drafts',
      run: async () => {
        calls.push('drafts');
        await draftsGate;
      },
    },
  ];
  assert.deepEqual(orderLogoutCleanupTasks(tasks).map((task) => task.step), LOGOUT_CLEANUP_ORDER);
  const run = runLogoutCleanup(tasks, () => {});
  // Drafts are awaited: no later step may start before the gate is released.
  await Promise.resolve();
  assert.deepEqual(calls, ['drafts']);
  assert.notEqual(releaseDrafts, null);
  (releaseDrafts as unknown as () => void)();
  const result: LogoutCleanupResult = await run;
  assert.deepEqual(calls, ['drafts', 'cookies', 'web-storage', 'web-cache', 'credential']);
  assert.deepEqual(result.completed, ['drafts', 'cookies', 'web-storage', 'web-cache', 'credential']);
  assert.deepEqual(result.failed, []);
});

test('P2-06 T10: a failed cleanup step is reported and never stops the remaining steps', async () => {
  const calls: string[] = [];
  const failures: string[] = [];
  const tasks: LogoutCleanupTask[] = [
    { step: 'drafts', run: async () => { calls.push('drafts'); throw new Error('asset down'); } },
    { step: 'cookies', run: async () => { calls.push('cookies'); throw new Error('cookie down'); } },
    { step: 'web-storage', run: async () => { calls.push('web-storage'); } },
    { step: 'web-cache', run: async () => { calls.push('web-cache'); throw new Error('cache down'); } },
    { step: 'credential', run: async () => { calls.push('credential'); } },
  ];
  const result = await runLogoutCleanup(tasks, (step: LogoutCleanupStep, error: Object) => {
    failures.push(step);
    assert.equal(typeof (error as { message?: string }).message, 'string');
  });
  assert.deepEqual(calls, ['drafts', 'cookies', 'web-storage', 'web-cache', 'credential']);
  assert.deepEqual(failures, ['drafts', 'cookies', 'web-cache']);
  assert.deepEqual(result.failed, ['drafts', 'cookies', 'web-cache']);
  assert.deepEqual(result.completed, ['web-storage', 'credential']);
});

test('P2-06 T10: logout keeps user settings and the recent-connection list', () => {
  for (const kept of ['workspaceMode', 'themeMode', 'reduceMotion', 'autoReconnect', 'saveDraftsLocal', 'recentServers']) {
    assert.ok(LOGOUT_PRESERVED_PREFERENCES.includes(kept), `must preserve ${kept}`);
  }
  const index = readEts('pages/Index.ets');
  const logoutBody = sliceBetween(index, 'private async runLogout(): Promise<void> {', 'private async clearWebCookiesForLogout()');
  for (const kept of ['themeMode', 'reduceMotion', 'autoReconnect', 'saveDraftsLocal', 'workspaceMode', 'recentServers']) {
    assert.equal(new RegExp(`this\\.${kept}\\s*=`).test(logoutBody), false, `logout must not assign ${kept}`);
  }
  assert.match(logoutBody, /this\.persist\(\);/);
  // Session-scoped state is cleared only after cleanup was triggered/awaited.
  assert.ok(logoutBody.indexOf('clearForLogout(loginTag)') < logoutBody.indexOf("this.loginTag = ''"));
  assert.ok(logoutBody.indexOf('await runLogoutCleanup') < logoutBody.indexOf("this.loginTag = ''"));
  assert.ok(logoutBody.indexOf("this.loginTag = ''") < logoutBody.indexOf("this.stage = 'connect'"));
});

// ---------------------------------------------------------------------------
// Static wiring: Index / WorkspaceView / ComposerDraftStore
// ---------------------------------------------------------------------------

test('P2-06 T10: Index wires the full logout cleanup, cookie clear on 401, and guarded switching', () => {
  const index = readEts('pages/Index.ets');

  // Cleanup tools are all present in the ordered task list.
  const runLogout = sliceBetween(index, 'private async runLogout(): Promise<void> {', 'private async clearWebCookiesForLogout()');
  const steps = ["step: 'drafts'", "step: 'cookies'", "step: 'web-storage'", "step: 'web-cache'", "step: 'credential'"];
  let previous = -1;
  for (const marker of steps) {
    const at = runLogout.indexOf(marker);
    assert.ok(at > previous, `missing or out-of-order ${marker}`);
    previous = at;
  }
  assert.match(index, /await webview\.WebCookieManager\.clearAllCookies\(\)/);
  assert.match(index, /webview\.WebCookieManager\.clearAllCookiesSync\(false\)/);
  assert.match(index, /webview\.WebCookieManager\.saveCookieSync\(\)/);
  assert.match(index, /webview\.WebStorage\.deleteAllData\(false\)/);
  assert.match(index, /webview\.WebStorage\.deleteOrigin\(origin\)/);
  // API 26 SDK has no WebCacheManager; the documented static app-wide cache clear is used.
  assert.match(index, /webview\.WebviewController\.removeAllCache\(true\)/);
  assert.equal(index.includes('WebCacheManager'), true, 'comment documents why WebCacheManager is not used');
  assert.match(runLogout, /return this\.logoutDraftStore\.clearForLogout\(loginTag\)/);
  assert.match(index, /return credentialStore\.clear\(origin\)/);
  assert.match(runLogout, /await runLogoutCleanup\(/);
  assert.match(index, /this\.stage = 'switching'[\s\S]*?await runLogoutCleanup/);

  // Logout confirmation copy mentions every category cleared and the Host record.
  const logoutRequest = sliceBetween(index, 'private onLogoutRequest(): void {', 'private performLogout(): void {');
  assert.match(logoutRequest, /Cookie/);
  assert.match(logoutRequest, /草稿/);
  assert.match(logoutRequest, /网页存储/);
  assert.match(logoutRequest, /缓存/);
  assert.match(logoutRequest, /设备记录不会被撤销/);
  assert.match(logoutRequest, /会保留/);

  // 401/re-pair clears the rejected WebView cookie, and does not clear unrelated prefs.
  const needPair = sliceBetween(index, 'private handleWebNeedPair(): void {', 'private onRecentTap(');
  assert.match(needPair, /this\.clearStaleWebCookies\(\)/);
  assert.match(needPair, /credentialStore\.clear\(origin\)/);
  assert.match(needPair, /this\.cancelPendingWorkspaceSwitch\(\)/);
  assert.match(needPair, /this\.logoutDraftStore\.clearForLogout\(loginTag\)/);
  assert.ok(needPair.indexOf('clearForLogout(loginTag)') < needPair.indexOf("this.loginTag = ''"));
  assert.match(index, /private clearStaleWebCookies\(\): void \{[\s\S]*?clearAllCookiesSync\(false\)[\s\S]*?saveCookieSync\(\)/);

  // Switching: both settings and the native page-internal fallback confirm; stale tickets rejected.
  assert.match(index, /this\.onChangeWorkspaceMode\(WORKSPACE_MODE_WEB\)/);
  assert.equal(index.includes('this.applyWorkspaceMode(WORKSPACE_MODE_WEB)'), false);
  const modeChange = sliceBetween(index, 'private onChangeWorkspaceMode(value: string): void {', 'private applyWorkspaceMode(next: WorkspaceMode): void {');
  assert.match(modeChange, /decideWorkspaceSwitch\(/);
  assert.match(modeChange, /workspaceSwitchPrompt\(/);
  assert.match(modeChange, /this\.switchConfirmPending/);
  const apply = sliceBetween(index, 'private applyWorkspaceMode(next: WorkspaceMode): void {', 'build() {');
  assert.match(apply, /workspaceSwitchStillValid\(ticket, this\.switchEpoch, this\.stage, this\.workspaceMode\)/);
  assert.match(apply, /this\.switchEpoch \+= 1/);
  assert.match(apply, /this\.connectionGeneration = this\.epoch\.next\(\)/);
  assert.match(apply, /WORKSPACE_SWITCH_DELAY_MS/);
  // A pending switch timer is invalidated by logout/leave/unmount.
  assert.match(index, /private cancelPendingWorkspaceSwitch\(\): void \{[\s\S]*?this\.switchEpoch \+= 1/);
});

test('P2-06 T10: WorkspaceView decides from the stored credential on first load and reload', () => {
  const view = readEts('views/WorkspaceView.ets');
  assert.match(view, /import \{[\s\S]*?decideWorkspaceCookie[\s\S]*?\} from '\.\.\/core\/connection\/workspace-cookie'/);
  assert.equal(view.includes("existing.includes('dsh-remote-')"), false);
  assert.match(view, /credentialStore\.load\(origin\)/);
  assert.match(view, /webview\.WebCookieManager\.fetchCookieSync\(origin \+ '\/'\)/);
  assert.match(view, /decideWorkspaceCookie\(origin, identity, existing\)/);
  assert.match(view, /action === 'expired' \|\| stored === null/);
  assert.match(view, /action === 'inject'/);
  assert.match(view, /webview\.WebCookieManager\.configCookieSync\(\s*origin \+ '\/', cookieValueForWeb\(stored\.cookie, true\), false, true\)/);
  assert.match(view, /webview\.WebCookieManager\.saveCookieSync\(\)/);
  // Reload must also re-read the credential, not just loadUrl with the old jar.
  const reloadBody = sliceBetween(view, 'private reload(): void {', 'private showError(');
  assert.match(reloadBody, /this\.navigateWithStoredCredential\(\);/);
  assert.equal(reloadBody.includes('this.loadDocument()'), false);
  // Stale async credential loads are dropped.
  assert.match(view, /token !== this\.navigationToken/);
  // Never log cookie values: logs only action words / numeric codes.
  assert.equal(/hilog\.[a-z]+\([^\n]*(cookieValueForWeb|stored\.cookie\.value|stored\.cookie\.pair)/.test(view), false);
  assert.equal(/hilog\.[a-z]+\([^\n]*existing\b/.test(view), false);
  assert.match(view, /自动清除|清除这个站点的旧登录凭据/);
});

test('P2-06 T10: ComposerDraftStore revokes the login tag on logout before any await and serializes per-login work', () => {
  const store = readEts('services/ComposerDraftStore.ets');
  assert.match(store, /const revokedLoginTags: Set<string> = new Set<string>\(\);/);
  assert.match(store, /function enqueueLoginWork\(loginTag: string, work: \(\) => Promise<void>\): Promise<void>/);
  // clearForLogout: synchronous revoke, then queue the clear for that same tag.
  const logoutClear = sliceBetween(store, 'clearForLogout(loginTag: string): Promise<void> {', 'private async removeJournal(');
  assert.ok(logoutClear.indexOf('revokedLoginTags.add(loginTag)') !== -1);
  assert.ok(logoutClear.indexOf('revokedLoginTags.add(loginTag)') < logoutClear.indexOf('return this.clear(loginTag)'));
  assert.equal(logoutClear.includes('await'), false, 'revocation must happen synchronously before the first await');
  // Even an empty tag is revoked/cleared: composerDraftStorageKey('') maps to 'default'.
  assert.equal(logoutClear.includes('loginTag.length === 0'), false);
  // saveJournal refuses revoked tags both before enqueueing and again when its queued turn starts.
  const save = sliceBetween(store, 'async saveJournal(loginTag: string, state: ComposerJournalState): Promise<boolean> {', 'private async writeJournal(');
  assert.ok((save.match(/revokedLoginTags\.has\(loginTag\)/g) || []).length >= 2);
  assert.match(save, /await enqueueLoginWork\(loginTag/);
  const load = sliceBetween(store, 'async loadJournalResult(loginTag: string): Promise<ComposerDraftLoadResult> {', 'private async readJournal(');
  assert.match(load, /revokedLoginTags\.has\(loginTag\)/);
  assert.match(load, /await enqueueLoginWork\(loginTag/);
  const clear = sliceBetween(store, 'async clear(loginTag: string): Promise<void> {', 'clearForLogout(');
  assert.match(clear, /await enqueueLoginWork\(loginTag/);
  // Ordinary in-page clear does NOT revoke the login tag.
  assert.equal(clear.includes('revokedLoginTags.add'), false);
});
