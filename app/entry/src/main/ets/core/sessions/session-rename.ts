/**
 * P1-04c: pure helpers for the long-press session action menu and
 * `session/rename` (append a user title event, then verify the fresh
 * `session/list` readback).
 *
 * The Host normalizes the proposed title (removes control characters,
 * collapses whitespace, truncates to its byte budget) and returns the accepted
 * `{ title, seq }`. The client never invents an accepted title: the dialog only
 * submits one request on an explicit tap, and success requires the readback row
 * to carry exactly the title returned by the Host.
 */
import type { SessionSummary } from '../protocol/session';

export interface SessionRenameArgs {
  readonly request: {
    readonly sessionId: string;
    readonly title: string;
  };
}

export interface SessionRenameValue {
  readonly title: string;
  readonly seq: number;
}

interface SessionRenameValueDto {
  title?: string;
  seq?: number;
}

export type RenameReadbackKind = 'verified' | 'title-mismatch' | 'missing';

export interface RenameReadback {
  readonly kind: RenameReadbackKind;
  readonly item: SessionSummary | null;
  readonly actualTitle: string;
}

/** Exact controller request shape: only sessionId and title, no extra hints. */
export function buildSessionRenameArgs(sessionId: string, title: string): SessionRenameArgs {
  return { request: { sessionId: sessionId, title: title.trim() } };
}

/** Client-side guard only: empty/whitespace drafts cannot be submitted. */
export function validateRenameDraft(raw: string): string {
  if (raw.trim().length === 0) {
    return '请输入会话标题（不能只有空白）。';
  }
  return '';
}

export function canSubmitRename(raw: string): boolean {
  return validateRenameDraft(raw).length === 0;
}

/**
 * Strict response parser for the accepted title snapshot `{ title, seq }`.
 * `seq` is the durable session/title event sequence (non-negative integer).
 */
export function parseSessionRenameValue(raw: Object | null): SessionRenameValue | null {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  const dto: SessionRenameValueDto = raw as SessionRenameValueDto;
  if (typeof dto.title !== 'string' || dto.title.trim().length === 0) {
    return null;
  }
  if (typeof dto.seq !== 'number' || !Number.isInteger(dto.seq) || dto.seq < 0) {
    return null;
  }
  return { title: dto.title, seq: dto.seq };
}

/**
 * The accepted title must appear verbatim on the fresh session/list row.
 * A missing row or the old title is never treated as success.
 */
export function classifyRenameReadback(
  sessions: SessionSummary[],
  sessionId: string,
  acceptedTitle: string,
): RenameReadback {
  let item: SessionSummary | null = null;
  for (let index = 0; index < sessions.length; index++) {
    if (sessions[index].sessionId === sessionId) {
      item = sessions[index];
      break;
    }
  }
  if (item === null) {
    return { kind: 'missing', item: null, actualTitle: '' };
  }
  if (item.title !== acceptedTitle) {
    return { kind: 'title-mismatch', item: item, actualTitle: item.title };
  }
  return { kind: 'verified', item: item, actualTitle: item.title };
}

/**
 * Translate a business rejection code into a short operator-facing message.
 * Transport/protocol uncertainty is handled separately by the page (no auto
 * retry); this helper is only for `outcome.businessError` responses.
 */
export function describeRenameFailure(code: string, detail: string): string {
  if (code === 'session/title-invalid') {
    return '标题无效：服务端清理空白/控制字符后为空，请至少输入一个可见字符。未自动重试。';
  }
  if (code === 'session/not-found') {
    return '会话不存在或已不可见；请关闭后刷新会话列表。未自动重试。';
  }
  if (code === 'gateway/bad-request') {
    return '重命名请求被拒绝（bad-request）；请检查标题后重试。未自动重试。';
  }
  const cleaned: string = detail.trim().slice(0, 120);
  if (code === 'gateway/internal') {
    return `Host 重命名服务异常${cleaned.length > 0 ? '：' + cleaned : ''}；未自动重试。`;
  }
  if (code.length > 0) {
    return `重命名被拒绝（${code}）${cleaned.length > 0 ? '：' + cleaned : ''}；未自动重试。`;
  }
  return `重命名失败${cleaned.length > 0 ? '：' + cleaned : ''}；未自动重试。`;
}
