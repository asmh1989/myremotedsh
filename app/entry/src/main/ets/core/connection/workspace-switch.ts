/**
 * P2-06 T9/T10: pure policy for manual workspace-mode switching and local
 * logout cleanup. No platform APIs, timers, UI state or credentials live here
 * so tests can pin down the safety rules independently of ArkUI.
 *
 * Default stays official Web until the release gate is met. Switching is an
 * explicit, confirmed action. It only tears down this device's page: it never
 * cancels or rolls back remote operations that are already in flight or have
 * already happened on the Host.
 */

import { WORKSPACE_MODE_NATIVE, WORKSPACE_MODE_WEB, parseWorkspaceMode } from './session-context.ts';
import type { WorkspaceMode } from './session-context.ts';

/** New installs and corrupted/unknown persisted values stay on official Web. */
export const DEFAULT_WORKSPACE_MODE: WorkspaceMode = WORKSPACE_MODE_WEB;

/** Delay between unmounting the current workspace and mounting the target. */
export const WORKSPACE_SWITCH_DELAY_MS: number = 80;

/** Cost that every manual switch confirmation must state. */
export const WORKSPACE_SWITCH_COST: string =
  '切换只会卸载本机页面，不会取消已经在途或已经发生的远程操作，这些操作的结果也无法撤销；请在电脑端确认发送、停止、排队或项目变更的结果。';

export interface WorkspaceSwitchPrompt {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
}

/** User-facing confirmation copy for a manual Web<->native switch. */
export function workspaceSwitchPrompt(target: WorkspaceMode, inWorkspace: boolean): WorkspaceSwitchPrompt {
  const title: string = target === WORKSPACE_MODE_NATIVE
    ? '切到原生工作台？'
    : '切回官方 Web 工作台？';
  const lead: string = inWorkspace
    ? '当前工作台会先被卸载并重新建立连接；未开启本机保存的草稿与临时状态不会保留。'
    : '选择会在下次进入工作台时生效。';
  return { title: title, message: `${lead}${WORKSPACE_SWITCH_COST}`, confirmLabel: '切换' };
}

export type WorkspaceSwitchDecisionKind = 'noop' | 'blocked' | 'confirm';

export interface WorkspaceSwitchDecision {
  readonly kind: WorkspaceSwitchDecisionKind;
  readonly target: WorkspaceMode;
}

/**
 * Decide what a mode-change request should do now. Unknown values fail safe
 * to Web (via parseWorkspaceMode). While a switch or logout is in progress
 * every further request is blocked; duplicate taps cannot schedule a second
 * unmount/mount cycle.
 */
export function decideWorkspaceSwitch(
  current: WorkspaceMode,
  requestedValue: string,
  switching: boolean,
  loggingOut: boolean,
): WorkspaceSwitchDecision {
  const target: WorkspaceMode = parseWorkspaceMode(requestedValue);
  if (loggingOut || switching) {
    return { kind: 'blocked', target: target };
  }
  if (target === current) {
    return { kind: 'noop', target: target };
  }
  return { kind: 'confirm', target: target };
}

/** The delayed `openWorkspace` callback carries this ticket. */
export interface WorkspaceSwitchTicket {
  readonly token: number;
  readonly target: WorkspaceMode;
}

/**
 * A delayed mount may run only for the latest switch token while the app is
 * still in the switching stage and still targeting the requested mode. Any
 * logout, leave, new switch or stale callback invalidates the ticket.
 */
export function workspaceSwitchStillValid(
  ticket: WorkspaceSwitchTicket,
  currentToken: number,
  stage: string,
  currentMode: WorkspaceMode,
): boolean {
  return ticket.token > 0 && ticket.token === currentToken
    && stage === 'switching' && currentMode === ticket.target;
}

/** Ordered local cleanup steps for logout; nothing here talks to the Host. */
export type LogoutCleanupStep = 'drafts' | 'cookies' | 'web-storage' | 'web-cache' | 'credential';

export const LOGOUT_CLEANUP_ORDER: ReadonlyArray<LogoutCleanupStep> = [
  'drafts', 'cookies', 'web-storage', 'web-cache', 'credential',
];

/**
 * User settings that logout must not clear. Session data (credential, login
 * tag, last origin, draft vault, Web private data) is cleared separately.
 */
export const LOGOUT_PRESERVED_PREFERENCES: ReadonlyArray<string> = [
  'workspaceMode', 'themeMode', 'reduceMotion', 'autoReconnect', 'saveDraftsLocal', 'recentServers',
];

export interface LogoutCleanupTask {
  readonly step: LogoutCleanupStep;
  readonly run: () => Promise<void>;
}

export interface LogoutCleanupResult {
  readonly completed: ReadonlyArray<LogoutCleanupStep>;
  readonly failed: ReadonlyArray<LogoutCleanupStep>;
}

/** Put tasks in the canonical cleanup order regardless of input order. */
export function orderLogoutCleanupTasks(
  tasks: ReadonlyArray<LogoutCleanupTask>,
): LogoutCleanupTask[] {
  const ordered: LogoutCleanupTask[] = [];
  for (let stepIndex = 0; stepIndex < LOGOUT_CLEANUP_ORDER.length; stepIndex++) {
    for (let taskIndex = 0; taskIndex < tasks.length; taskIndex++) {
      if (tasks[taskIndex].step === LOGOUT_CLEANUP_ORDER[stepIndex]) {
        ordered.push(tasks[taskIndex]);
      }
    }
  }
  return ordered;
}

/**
 * Run cleanup strictly in order, awaiting each step before starting the next.
 * A rejected step is reported through `onFailure` and never stops later
 * steps: one failed API must not leave cookies/storage/cache/credential or the
 * draft vault behind. Returns which steps completed and failed.
 */
export async function runLogoutCleanup(
  tasks: ReadonlyArray<LogoutCleanupTask>,
  onFailure: (step: LogoutCleanupStep, error: Object) => void,
): Promise<LogoutCleanupResult> {
  const ordered: LogoutCleanupTask[] = orderLogoutCleanupTasks(tasks);
  const completed: LogoutCleanupStep[] = [];
  const failed: LogoutCleanupStep[] = [];
  for (let index = 0; index < ordered.length; index++) {
    const task: LogoutCleanupTask = ordered[index];
    try {
      await task.run();
      completed.push(task.step);
    } catch (error) {
      failed.push(task.step);
      onFailure(task.step, error as Object);
    }
  }
  return { completed: completed, failed: failed };
}
