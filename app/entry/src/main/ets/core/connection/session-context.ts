/**
 * Client-side connection identity and generation bookkeeping (no credentials).
 *
 * Rules from docs/native-workspace.md §4:
 *  - a connection is `origin + login isolation id + local generation`;
 *  - every rebuild increments the generation and stale callbacks are dropped;
 *  - pages receive credential-free state only; credentials live behind the
 *    credential provider and never travel through UI state.
 */

export type WorkspaceMode = 'web' | 'native';

export const WORKSPACE_MODE_WEB: WorkspaceMode = 'web';
export const WORKSPACE_MODE_NATIVE: WorkspaceMode = 'native';

/** Parse a persisted mode; unknown values fall back to the safe Web default. */
export function parseWorkspaceMode(value: string | undefined): WorkspaceMode {
  return value === WORKSPACE_MODE_NATIVE ? WORKSPACE_MODE_NATIVE : WORKSPACE_MODE_WEB;
}

/** Connection-level lifecycle phase exposed to views (never includes secrets). */
export type ConnectionPhase =
  | 'idle'
  | 'probing'
  | 'ready'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'bad-media'
  | 'rate-limited'
  | 'server-error'
  | 'network-error'
  | 'protocol-error';

/**
 * Monotonic local generation. Every workspace mount, mode switch, logout or
 * identity change calls `next()`; async work captures the token it started
 * under and is discarded when `isCurrent(token)` is false.
 */
export class ConnectionEpoch {
  private value: number = 0;

  current(): number {
    return this.value;
  }

  next(): number {
    this.value += 1;
    return this.value;
  }

  isCurrent(token: number): boolean {
    return token > 0 && token === this.value;
  }
}

/** Immutable, credential-free identity of one workspace connection. */
export interface SessionIdentity {
  readonly origin: string;
  readonly authority: string;
  /** Local, non-secret id regenerated on each successful pairing. */
  readonly loginTag: string;
  readonly generation: number;
}

export function makeSessionIdentity(
  origin: string,
  authority: string,
  loginTag: string,
  generation: number,
): SessionIdentity {
  return { origin: origin, authority: authority, loginTag: loginTag, generation: generation };
}

/** Human message for a non-ready connection phase (403 never loops to pair). */
export function describeConnectionPhase(phase: ConnectionPhase): string {
  if (phase === 'probing') {
    return '正在校验与 DSH 的连接…';
  }
  if (phase === 'ready') {
    return '已连接到 DSH';
  }
  if (phase === 'unauthorized') {
    return '登录状态已失效，请重新配对。';
  }
  if (phase === 'forbidden') {
    return 'DSH 拒绝了这次访问。请核对地址与电脑端信任设置；可切回官方 Web 工作台。';
  }
  if (phase === 'not-found') {
    return '这个地址没有提供该接口，请核对 DSH 版本与端口。';
  }
  if (phase === 'bad-media') {
    return 'DSH 的响应格式与预期不符，请核对版本。';
  }
  if (phase === 'rate-limited') {
    return 'DSH 正忙，请稍后再试。';
  }
  if (phase === 'server-error') {
    return 'DSH 暂时不可用，请确认电脑端仍在运行。';
  }
  if (phase === 'network-error') {
    return '无法连接到 DSH，请检查网络与电脑端状态。';
  }
  if (phase === 'protocol-error') {
    return '收到的数据不符合协议约定，已停止。可显式切回官方 Web 工作台。';
  }
  return '';
}

/** Whether pressing "retry" is safe for this phase (read-only probe only). */
export function canRetryPhase(phase: ConnectionPhase): boolean {
  return phase === 'network-error' || phase === 'server-error' || phase === 'rate-limited'
    || phase === 'idle';
}

/**
 * Map a non-2xx HTTP outcome class to a connection phase. Returns null for a
 * 2xx status: the caller must still validate the JSON RPC envelope.
 * Redirects are never followed with credentials and surface as protocol-error.
 */
export function phaseForHttpOutcome(outcome: string): ConnectionPhase | null {
  if (outcome === 'none') {
    return null;
  }
  if (outcome === 'unauthorized') {
    return 'unauthorized';
  }
  if (outcome === 'forbidden') {
    return 'forbidden';
  }
  if (outcome === 'not-found' || outcome === 'method-not-allowed') {
    return 'not-found';
  }
  if (outcome === 'unsupported-media') {
    return 'bad-media';
  }
  if (outcome === 'rate-limited') {
    return 'rate-limited';
  }
  if (outcome === 'server') {
    return 'server-error';
  }
  return 'protocol-error';
}
