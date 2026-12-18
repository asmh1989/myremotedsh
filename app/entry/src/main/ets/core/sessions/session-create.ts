/**
 * P1-03b/04b: pure helpers for creating a session in a cwd project and
 * reading it back from the real `session/list`.
 *
 * `session/create` has no idempotency key when `sessionId` is omitted: this
 * module never retries or invents a success. The page sends exactly one
 * request, then classifies the re-read list before claiming the cwd matched.
 */
import type { SessionSummary } from '../protocol/session';

export interface SessionCreateArgs {
  readonly request: {
    readonly cwd?: string;
    readonly workspaceId?: string;
  };
}

export interface SessionCreateValue {
  readonly sessionId: string;
  readonly agentPreset: string;
}

interface SessionCreateValueDto {
  sessionId?: string;
  agentPreset?: string;
}

export type CreateReadbackKind = 'verified' | 'cwd-mismatch' | 'missing';

export interface CreateReadback {
  readonly kind: CreateReadbackKind;
  readonly item: SessionSummary | null;
}

/** Exact cwd request shape accepted by the controller: only `cwd`, no workspaceId. */
export function buildSessionCreateArgs(cwd: string): SessionCreateArgs {
  return { request: { cwd: cwd } };
}

/**
 * P1-03c: create inside an official Host project. `workspaceId` and `cwd` are
 * mutually exclusive in the controller; the Host derives cwd from the
 * workspace path and attaches the new session to that project's sessionIds.
 */
export function buildWorkspaceSessionCreateArgs(workspaceId: string): SessionCreateArgs {
  return { request: { workspaceId: workspaceId } };
}

/**
 * Strict response value parser. A response without a non-empty sessionId is
 * a protocol failure; agentPreset is optional and normalized to ''.
 */
export function parseSessionCreateValue(raw: Object | null): SessionCreateValue | null {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  const dto: SessionCreateValueDto = raw as SessionCreateValueDto;
  if (typeof dto.sessionId !== 'string' || dto.sessionId.length === 0) {
    return null;
  }
  return {
    sessionId: dto.sessionId,
    agentPreset: typeof dto.agentPreset === 'string' ? dto.agentPreset : '',
  };
}

export function findSessionById(sessions: SessionSummary[], sessionId: string): SessionSummary | null {
  for (let index = 0; index < sessions.length; index++) {
    if (sessions[index].sessionId === sessionId) {
      return sessions[index];
    }
  }
  return null;
}

/**
 * Verify the created session against a fresh `session/list` result. A
 * response id missing from the list is not treated as success, and a found
 * row whose cwd differs from the requested project is a cwd mismatch.
 */
export function classifyCreateReadback(
  sessions: SessionSummary[],
  sessionId: string,
  expectedCwd: string,
): CreateReadback {
  const item: SessionSummary | null = findSessionById(sessions, sessionId);
  if (item === null) {
    return { kind: 'missing', item: null };
  }
  if (item.cwd !== expectedCwd) {
    return { kind: 'cwd-mismatch', item: item };
  }
  return { kind: 'verified', item: item };
}

/** Compact id for an in-app notice; never used as a stable key. */
export function shortSessionId(sessionId: string): string {
  return sessionId.length <= 18 ? sessionId : sessionId.slice(0, 18) + '…';
}
