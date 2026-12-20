/**
 * Read-only session history model for DSH 0.3.0-rc.3.
 *
 * Sources:
 *  - docs/native-contracts.md §4.3 (session/events paging) and §5 (event model)
 *  - dsh-api-session-controller/src/types.ts (SessionEventsPage / SessionWireEvent)
 *  - dsh-session/src/types.ts (SessionEventMap), dsh-llm/src/message.ts
 *
 * The wire shapes are validated strictly enough that a malformed page is
 * rejected instead of guessed. Rendering rules are intentionally small: the
 * P0-04 screen shows user text, assistant text/reasoning, tool calls/results,
 * turn-level failures, and labelled placeholders for unknown content blocks.
 * Control events (turn/step/request/title/...) are counted but not rendered.
 *
 * No credentials, no Web/DOM dependency: this module is pure TS and also runs
 * under ArkTS (avoid `any`, index signatures and enums).
 */

export interface SessionWireEventDto {
  type?: string;
  seq?: number;
  time?: number;
  data?: Object | null;
  ignorable?: boolean;
  surfaceOp?: Object | string;
  sourceEventSeqs?: number[];
}

export interface SessionEventRecordDto {
  type?: string;
  event?: SessionWireEventDto;
}

export interface SessionEventsPageDto {
  cursor?: number;
  records?: SessionEventRecordDto[];
  hasMore?: boolean;
}

interface SurfaceReplaceDto {
  op?: string;
  startSeq?: number;
  endSeq?: number;
}

/** Validated event envelope (only the fields the native client relies on). */
export interface SessionEventRecord {
  readonly type: string;
  readonly seq: number;
  readonly time: number;
  readonly ignorable: boolean;
  readonly isAppendSurface: boolean;
  readonly isReplacementSurface: boolean;
  readonly data: Object | null;
}

/** Validated `session/events` result value. Records stay in wire (seq) order. */
export interface SessionEventsPage {
  readonly cursor: number;
  readonly records: SessionEventRecord[];
  readonly hasMore: boolean;
}

/** Args for one `session/events` page; null means "omit the parameter". */
export interface SessionEventsQuery {
  readonly sessionId: string;
  readonly beforeSeq: number | null;
  readonly throughSeq: number | null;
  readonly maxMessages: number;
}

/** Next older-page request, derived from the loaded window (null = stop). */
export interface OlderPageRequest {
  readonly throughSeq: number;
  readonly beforeSeq: number;
  readonly maxMessages: number;
}

export interface MergeOlderResult {
  readonly ok: boolean;
  readonly problem: string;
  readonly records: SessionEventRecord[];
  readonly added: number;
}

export interface HistoryEntry {
  readonly seq: number;
  readonly endSeq: number;
  readonly kind: string;
  readonly speaker: string;
  readonly text: string;
  readonly detail: string;
  readonly tone: string;
  /** P2-05a: Host tool call id used for exact callId -> toolCallId pairing. */
  readonly toolCallId?: string;
  /** P2-05 R47: structured Host tool/result error.code (e.g. ABORTED, TOOL_OUTCOME_UNKNOWN). */
  readonly toolErrorCode?: string;
}

export interface HistoryCounts {
  readonly events: number;
  readonly user: number;
  readonly assistant: number;
  readonly reasoning: number;
  readonly toolCalls: number;
  readonly toolResults: number;
  readonly errors: number;
  readonly notices: number;
  readonly unknownBlocks: number;
  readonly hiddenEvents: number;
}

export interface HistoryView {
  readonly entries: HistoryEntry[];
  readonly counts: HistoryCounts;
}

interface ContentBlockDto {
  type?: string;
  text?: string;
  id?: string;
  name?: string;
  arguments?: string;
}

interface MessageDto {
  id?: string;
  role?: string;
  content?: ContentBlockDto[];
  toolCallId?: string;
  isError?: boolean;
}

interface SourceDto {
  kind?: string;
}

interface UserMessageDataDto {
  id?: string;
  role?: string;
  content?: ContentBlockDto[];
  source?: SourceDto;
}

interface AssistantMessageDataDto {
  turn?: number;
  step?: number;
  message?: MessageDto;
}

interface ToolCallDataDto {
  turn?: number;
  step?: number;
  callId?: string;
  name?: string;
  arguments?: string;
}

interface ToolErrorDto {
  name?: string;
  code?: string;
  reason?: string;
}

interface ToolResultDataDto {
  turn?: number;
  step?: number;
  message?: MessageDto;
  error?: ToolErrorDto;
  meta?: Object | null;
}

interface LlmFailureDto {
  message?: string;
  code?: string;
  reason?: string;
}

interface TurnEndReasonDto {
  kind?: string;
  error?: LlmFailureDto;
  reason?: Object | null;
}

interface TurnEndDataDto {
  turn?: number;
  reason?: TurnEndReasonDto;
}

function isObject(value: Object | null | undefined): boolean {
  return value !== undefined && value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSafeInt(value: number | undefined): boolean {
  return typeof value === 'number' && Number.isFinite(value) && Math.floor(value) === value
    && value >= -9007199254740991 && value <= 9007199254740991;
}

/**
 * Strictly validate one `session/events` result value. Returns null when the
 * envelope, cursor, hasMore flag, any record, or the ascending seq invariant
 * does not match the locked contract.
 */
export function parseSessionEventsPage(raw: Object | null): SessionEventsPage | null {
  if (!isObject(raw)) {
    return null;
  }
  const dto: SessionEventsPageDto = raw as SessionEventsPageDto;
  if (!isSafeInt(dto.cursor) || (dto.cursor as number) < -1) {
    return null;
  }
  if (typeof dto.hasMore !== 'boolean') {
    return null;
  }
  const rows: SessionEventRecordDto[] | undefined = dto.records;
  if (!Array.isArray(rows)) {
    return null;
  }
  const records: SessionEventRecord[] = [];
  let previousSeq: number = -1;
  for (let index = 0; index < rows.length; index++) {
    const record: SessionEventRecord | null = validateSessionEventRecord(rows[index] as Object | null);
    if (record === null) {
      return null;
    }
    if (record.seq <= previousSeq) {
      return null;
    }
    previousSeq = record.seq;
    records.push(record);
  }
  return { cursor: dto.cursor as number, records: records, hasMore: dto.hasMore };
}

/**
 * Validate one `{type:'event', event:{...}}` record envelope (the same strict
 * rules as a `session/events` page). Cross-record ascending-seq ordering is
 * enforced by the caller (page / follow snapshot / follow event reducer).
 */
export function validateSessionEventRecord(raw: Object | null): SessionEventRecord | null {
  if (!isObject(raw)) {
    return null;
  }
  const row: SessionEventRecordDto = raw as SessionEventRecordDto;
  if (row.type !== 'event') {
    return null;
  }
  const event: SessionWireEventDto | undefined = row.event;
  if (!isObject(event)) {
    return null;
  }
  const ev: SessionWireEventDto = event as SessionWireEventDto;
  if (typeof ev.type !== 'string' || ev.type.length === 0) {
    return null;
  }
  if (!isSafeInt(ev.seq) || (ev.seq as number) < 0) {
    return null;
  }
  if (!isSafeInt(ev.time)) {
    return null;
  }
  if (ev.data === undefined) {
    return null;
  }
  if (ev.ignorable !== undefined && ev.ignorable !== true) {
    return null;
  }
  let isAppend: boolean = false;
  let isReplace: boolean = false;
  if (ev.surfaceOp !== undefined) {
    if (ev.surfaceOp === 'append') {
      isAppend = true;
    } else if (isObject(ev.surfaceOp as Object)) {
      const replace: SurfaceReplaceDto = ev.surfaceOp as SurfaceReplaceDto;
      if (replace.op !== 'replace' || !isSafeInt(replace.startSeq) || !isSafeInt(replace.endSeq)) {
        return null;
      }
      isReplace = true;
    } else {
      return null;
    }
  }
  if (ev.sourceEventSeqs !== undefined) {
    if (!Array.isArray(ev.sourceEventSeqs)) {
      return null;
    }
    for (let s = 0; s < ev.sourceEventSeqs.length; s++) {
      if (!isSafeInt(ev.sourceEventSeqs[s])) {
        return null;
      }
    }
  }
  return {
    type: ev.type,
    seq: ev.seq as number,
    time: ev.time as number,
    ignorable: ev.ignorable === true,
    isAppendSurface: isAppend,
    isReplacementSurface: isReplace,
    data: ev.data === undefined ? null : (ev.data as Object | null),
  };
}

/** Build the next older-page request, or null when paging must stop. */
export function planOlderPage(
  throughSeq: number,
  records: SessionEventRecord[],
  hasMore: boolean,
  maxMessages: number,
): OlderPageRequest | null {
  if (!hasMore || records.length === 0 || !isSafeInt(maxMessages) || maxMessages <= 0) {
    return null;
  }
  if (!isSafeInt(throughSeq) || throughSeq < 0) {
    return null;
  }
  const minSeq: number = records[0].seq;
  if (minSeq <= 0 || minSeq > throughSeq) {
    return null;
  }
  return { throughSeq: throughSeq, beforeSeq: minSeq, maxMessages: maxMessages };
}

/**
 * Prepend one older page to the loaded window. Older records must all be
 * strictly older than `beforeSeq`, strictly ascending, and disjoint from the
 * existing window; otherwise the window is left unchanged and `ok` is false.
 */
export function mergeOlderRecords(
  existing: SessionEventRecord[],
  older: SessionEventRecord[],
  beforeSeq: number,
): MergeOlderResult {
  if (older.length === 0) {
    return { ok: true, problem: '', records: existing, added: 0 };
  }
  let previousSeq: number = -1;
  for (let index = 0; index < older.length; index++) {
    const record: SessionEventRecord = older[index];
    if (record.seq >= beforeSeq) {
      return { ok: false, problem: 'older-page-seq-out-of-range', records: existing, added: 0 };
    }
    if (record.seq <= previousSeq) {
      return { ok: false, problem: 'older-page-not-ascending', records: existing, added: 0 };
    }
    previousSeq = record.seq;
  }
  if (existing.length > 0) {
    const existingFirstSeq: number = existing[0].seq;
    if (older[older.length - 1].seq >= existingFirstSeq) {
      return { ok: false, problem: 'older-page-overlaps-or-reorders', records: existing, added: 0 };
    }
    for (let index = 0; index < existing.length; index++) {
      for (let other = 0; other < older.length; other++) {
        if (existing[index].seq === older[other].seq) {
          return { ok: false, problem: 'older-page-duplicate-seq', records: existing, added: 0 };
        }
      }
    }
  }
  const merged: SessionEventRecord[] = [];
  for (let index = 0; index < older.length; index++) {
    merged.push(older[index]);
  }
  for (let index = 0; index < existing.length; index++) {
    merged.push(existing[index]);
  }
  return { ok: true, problem: '', records: merged, added: older.length };
}

function blockTypeOf(block: ContentBlockDto): string {
  return typeof block.type === 'string' && block.type.length > 0 ? block.type : 'unknown';
}

function textBlocks(blocks: ContentBlockDto[] | undefined, unknownBlocks: number[]): string {
  if (!Array.isArray(blocks)) {
    return '';
  }
  const parts: string[] = [];
  for (let index = 0; index < blocks.length; index++) {
    const block: ContentBlockDto = blocks[index];
    if (!isObject(block)) {
      unknownBlocks.push(index);
      parts.push('[未知内容块]');
      continue;
    }
    const type: string = blockTypeOf(block);
    if (type === 'text') {
      if (typeof block.text === 'string' && block.text.length > 0) {
        parts.push(block.text);
      }
    } else if (type === 'image') {
      parts.push('[图片附件]');
    } else if (type === 'file') {
      parts.push('[文件附件]');
    } else {
      unknownBlocks.push(index);
      parts.push('[暂不支持的内容块：' + type + ']');
    }
  }
  return parts.join('\n');
}

/**
 * Derive the minimal user-visible transcript from a seq-ordered event window.
 * Does not invent content: hidden/control/context events are only counted.
 */
export function extractHistoryView(records: SessionEventRecord[]): HistoryView {
  const entries: HistoryEntry[] = [];
  let userCount: number = 0;
  let assistantCount: number = 0;
  let reasoningCount: number = 0;
  let toolCallCount: number = 0;
  let toolResultCount: number = 0;
  let errorCount: number = 0;
  let noticeCount: number = 0;
  let unknownBlocks: number = 0;
  let hiddenEvents: number = 0;
  const callIds: string[] = [];
  const callNames: string[] = [];

  for (let index = 0; index < records.length; index++) {
    const record: SessionEventRecord = records[index];
    let rendered: boolean = false;

    if (record.type === 'user/message') {
      if (record.isAppendSurface && record.data !== null) {
        const data: UserMessageDataDto = record.data as UserMessageDataDto;
        const source: SourceDto | undefined = data.source;
        const sourceKind: string = source !== undefined && source !== null && typeof source.kind === 'string'
          ? source.kind : '';
        // Only the human's own message is shown; runtime-context / skill-catalog /
        // time-context injections are real user/message events but not chat bubbles.
        if (sourceKind === 'user') {
          const unknown: number[] = [];
          const text: string = textBlocks(data.content, unknown);
          unknownBlocks += unknown.length;
          entries.push({
            seq: record.seq, endSeq: record.seq, kind: 'user', speaker: '你',
            text: text.length > 0 ? text : '（无文本内容）', detail: '', tone: 'user',
          });
          userCount += 1;
          rendered = true;
        }
      }
    } else if (record.type === 'assistant/message') {
      if (record.isAppendSurface && record.data !== null) {
        const data: AssistantMessageDataDto = record.data as AssistantMessageDataDto;
        const message: MessageDto | undefined = data.message;
        const blocks: ContentBlockDto[] | undefined = message === undefined || message === null
          ? undefined : message.content;
        if (Array.isArray(blocks)) {
          for (let blockIndex = 0; blockIndex < blocks.length; blockIndex++) {
            const block: ContentBlockDto = blocks[blockIndex];
            if (!isObject(block)) {
              unknownBlocks += 1;
              entries.push({
                seq: record.seq, endSeq: record.seq, kind: 'unknown', speaker: '未知内容',
                text: '[未知内容块]', detail: 'block ' + blockIndex, tone: 'muted',
              });
              rendered = true;
              continue;
            }
            const type: string = blockTypeOf(block);
            if (type === 'text') {
              if (typeof block.text === 'string' && block.text.length > 0) {
                entries.push({
                  seq: record.seq, endSeq: record.seq, kind: 'assistant', speaker: 'DSH',
                  text: block.text, detail: '', tone: 'assistant',
                });
                assistantCount += 1;
                rendered = true;
              }
            } else if (type === 'reasoning') {
              if (typeof block.text === 'string' && block.text.length > 0) {
                entries.push({
                  seq: record.seq, endSeq: record.seq, kind: 'reasoning', speaker: '思考',
                  text: block.text, detail: '', tone: 'muted',
                });
                reasoningCount += 1;
                rendered = true;
              }
            } else if (type === 'tool-call') {
              // Rendered from the dedicated `tool/call` event to avoid duplicates.
            } else if (type === 'image') {
              entries.push({
                seq: record.seq, endSeq: record.seq, kind: 'notice', speaker: 'DSH',
                text: '[图片附件]', detail: '', tone: 'muted',
              });
              rendered = true;
            } else if (type === 'file') {
              entries.push({
                seq: record.seq, endSeq: record.seq, kind: 'notice', speaker: 'DSH',
                text: '[文件附件]', detail: '', tone: 'muted',
              });
              rendered = true;
            } else {
              unknownBlocks += 1;
              entries.push({
                seq: record.seq, endSeq: record.seq, kind: 'unknown', speaker: '未知内容',
                text: '[暂不支持的内容块：' + type + ']', detail: 'block ' + blockIndex, tone: 'muted',
              });
              rendered = true;
            }
          }
        }
      }
    } else if (record.type === 'tool/call') {
      if (record.data !== null) {
        const data: ToolCallDataDto = record.data as ToolCallDataDto;
        const name: string = typeof data.name === 'string' && data.name.length > 0 ? data.name : '未知工具';
        const callId: string = typeof data.callId === 'string' ? data.callId : '';
        if (callId.length > 0) {
          callIds.push(callId);
          callNames.push(name);
        }
        const args: string = typeof data.arguments === 'string' ? data.arguments : '';
        entries.push({
          seq: record.seq, endSeq: record.seq, kind: 'tool-call', speaker: '工具调用 · ' + name,
          text: args.length > 0 ? args : '（无参数）', detail: callId, tone: 'tool', toolCallId: callId,
        });
        toolCallCount += 1;
        rendered = true;
      }
    } else if (record.type === 'tool/result') {
      if (record.data !== null) {
        const data: ToolResultDataDto = record.data as ToolResultDataDto;
        const message: MessageDto | undefined = data.message;
        const toolCallId: string = message !== undefined && message !== null && typeof message.toolCallId === 'string'
          ? message.toolCallId : '';
        let name: string = '';
        for (let callIndex = 0; callIndex < callIds.length; callIndex++) {
          if (callIds[callIndex] === toolCallId) {
            name = callNames[callIndex];
          }
        }
        const unknown: number[] = [];
        const text: string = textBlocks(message === undefined || message === null ? undefined : message.content, unknown);
        unknownBlocks += unknown.length;
        const isError: boolean = message !== undefined && message !== null && message.isError === true;
        let detail: string = '';
        let toolErrorCode: string = '';
        if (isError) {
          detail = 'isError';
          if (data.error !== undefined && data.error !== null && typeof data.error.code === 'string') {
            toolErrorCode = data.error.code;
            detail += ' · ' + toolErrorCode;
          }
        }
        entries.push({
          seq: record.seq, endSeq: record.seq, kind: 'tool-result',
          speaker: name.length > 0 ? '工具结果 · ' + name : '工具结果',
          text: text.length > 0 ? text : (isError ? '（工具返回错误，无文本输出）' : '（工具没有文本输出）'),
          detail: detail, tone: isError ? 'error' : 'tool', toolCallId: toolCallId,
          toolErrorCode: toolErrorCode,
        });
        toolResultCount += 1;
        rendered = true;
      }
    } else if (record.type === 'turn/end') {
      if (record.data !== null) {
        const data: TurnEndDataDto = record.data as TurnEndDataDto;
        const reason: TurnEndReasonDto | undefined = data.reason;
        const kind: string = reason !== undefined && reason !== null && typeof reason.kind === 'string'
          ? reason.kind : '';
        if (kind === 'error') {
          const failure: LlmFailureDto | undefined = reason === undefined ? undefined : reason.error;
          const message: string = failure !== undefined && failure !== null && typeof failure.message === 'string'
            && failure.message.length > 0 ? failure.message : '模型或服务返回错误';
          const code: string = failure !== undefined && failure !== null && typeof failure.code === 'string'
            ? failure.code : '';
          entries.push({
            seq: record.seq, endSeq: record.seq, kind: 'error', speaker: '本轮失败',
            text: message, detail: code, tone: 'error',
          });
          errorCount += 1;
          rendered = true;
        } else if (kind === 'aborted') {
          entries.push({
            seq: record.seq, endSeq: record.seq, kind: 'notice', speaker: '本轮已停止',
            text: '这一轮已被停止，上面的内容保留为已生成的部分。', detail: 'aborted', tone: 'muted',
          });
          noticeCount += 1;
          rendered = true;
        } else if (kind === 'interrupted') {
          entries.push({
            seq: record.seq, endSeq: record.seq, kind: 'notice', speaker: '本轮被中断',
            text: '电脑端在这一轮结束前断开或重启。', detail: 'interrupted', tone: 'muted',
          });
          noticeCount += 1;
          rendered = true;
        } else if (kind === 'max-tokens') {
          entries.push({
            seq: record.seq, endSeq: record.seq, kind: 'notice', speaker: '达到输出上限',
            text: '模型在本轮达到最大输出长度。', detail: 'max-tokens', tone: 'muted',
          });
          noticeCount += 1;
          rendered = true;
        }
        // completed / blocked / forked / unknown reasons: normal end, not rendered.
      }
    }

    if (!rendered) {
      hiddenEvents += 1;
    }
  }

  return {
    entries: entries,
    counts: {
      events: records.length,
      user: userCount,
      assistant: assistantCount,
      reasoning: reasoningCount,
      toolCalls: toolCallCount,
      toolResults: toolResultCount,
      errors: errorCount,
      notices: noticeCount,
      unknownBlocks: unknownBlocks,
      hiddenEvents: hiddenEvents,
    },
  };
}
