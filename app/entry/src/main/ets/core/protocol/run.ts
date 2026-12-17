/**
 * P0-06: pure summary of a followed session for the native minimal-session
 * self-check screen. Reads only validated SessionEventRecord rows (the same
 * rows the follow reducer holds); no network, no credentials, no Web.
 *
 * Tolerant of unknown event types/blocks: only the P0-relevant shapes are
 * extracted, everything else is ignored. This module mirrors the rules in
 * docs/native-contracts.md §5.3/§5.5/§5.6 and is also exercised under Node.
 */
import type { SessionEventRecord } from './history';

export interface RunUserMessage {
  readonly seq: number;
  readonly rpcId: string;
  readonly sourceKind: string;
  readonly text: string;
}

export interface RunAssistantMessage {
  readonly seq: number;
  readonly turn: number;
  readonly step: number;
  readonly text: string;
  readonly toolCallBlocks: number;
}

export interface RunToolCall {
  readonly seq: number;
  readonly turn: number;
  readonly step: number;
  readonly callId: string;
  readonly name: string;
  readonly arguments: string;
}

export interface RunToolResult {
  readonly seq: number;
  readonly turn: number;
  readonly step: number;
  readonly callId: string;
  readonly isError: boolean;
  readonly text: string;
}

export interface RunTurnEnd {
  readonly seq: number;
  readonly turn: number;
  readonly kind: string;
  readonly abortReason: string;
  readonly errorCode: string;
  readonly errorMessage: string;
}

export interface RunSummary {
  readonly userMessages: RunUserMessage[];
  readonly injectedUserMessages: number;
  readonly assistantMessages: RunAssistantMessage[];
  readonly toolCalls: RunToolCall[];
  readonly toolResults: RunToolResult[];
  readonly turnStarts: number;
  readonly turnEnds: RunTurnEnd[];
}

interface ContentBlockDto {
  type?: string;
  text?: string;
  id?: string;
  name?: string;
  arguments?: string;
}

interface MessageDto {
  role?: string;
  content?: ContentBlockDto[];
  toolCallId?: string;
  isError?: boolean;
}

interface UserMessageDataDto {
  content?: ContentBlockDto[];
  source?: SourceDto;
}

interface SourceDto {
  kind?: string;
  rpcId?: string;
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

interface ToolResultDataDto {
  turn?: number;
  step?: number;
  message?: MessageDto;
}

interface TurnEndReasonDto {
  kind?: string;
  reason?: Object | null;
  error?: ErrorLikeDto;
}

interface ErrorLikeDto {
  code?: string;
  message?: string;
}

interface TurnEndDataDto {
  turn?: number;
  reason?: TurnEndReasonDto;
}

function isObject(value: Object | null | undefined): boolean {
  return value !== undefined && value !== null && typeof value === 'object' && !Array.isArray(value);
}

function safeInt(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && Math.floor(value) === value ? value : 0;
}

function joinTextBlocks(content: ContentBlockDto[] | undefined): string {
  if (content === undefined || content === null || !Array.isArray(content)) {
    return '';
  }
  let text: string = '';
  for (let index = 0; index < content.length; index++) {
    const block: ContentBlockDto = content[index];
    if (isObject(block) && block.type === 'text' && typeof block.text === 'string') {
      text += block.text;
    }
  }
  return text;
}

function countToolCallBlocks(content: ContentBlockDto[] | undefined): number {
  if (content === undefined || content === null || !Array.isArray(content)) {
    return 0;
  }
  let count: number = 0;
  for (let index = 0; index < content.length; index++) {
    const block: ContentBlockDto = content[index];
    if (isObject(block) && block.type === 'tool-call') {
      count += 1;
    }
  }
  return count;
}

/** Pure summary of the P0-relevant events held by a follow snapshot/window. */
export function summarizeRun(records: SessionEventRecord[]): RunSummary {
  const userMessages: RunUserMessage[] = [];
  const assistantMessages: RunAssistantMessage[] = [];
  const toolCalls: RunToolCall[] = [];
  const toolResults: RunToolResult[] = [];
  let injectedUserMessages: number = 0;
  let turnStarts: number = 0;
  const turnEnds: RunTurnEnd[] = [];
  for (let index = 0; index < records.length; index++) {
    const record: SessionEventRecord = records[index];
    const type: string = record.type;
    const data: Object | null = record.data;
    if (type === 'user/message' && isObject(data)) {
      const dto: UserMessageDataDto = data as UserMessageDataDto;
      const source: SourceDto = dto.source !== undefined && isObject(dto.source) ? dto.source : {};
      const sourceKind: string = typeof source.kind === 'string' ? source.kind : '';
      const rpcId: string = typeof source.rpcId === 'string' ? source.rpcId : '';
      if (sourceKind === 'user' || sourceKind === 'retry') {
        userMessages.push({
          seq: record.seq,
          rpcId: rpcId,
          sourceKind: sourceKind,
          text: joinTextBlocks(dto.content),
        });
      } else {
        injectedUserMessages += 1;
      }
    } else if (type === 'assistant/message' && isObject(data)) {
      const dto: AssistantMessageDataDto = data as AssistantMessageDataDto;
      const message: MessageDto = dto.message !== undefined && isObject(dto.message) ? dto.message : {};
      assistantMessages.push({
        seq: record.seq,
        turn: safeInt(dto.turn),
        step: safeInt(dto.step),
        text: joinTextBlocks(message.content),
        toolCallBlocks: countToolCallBlocks(message.content),
      });
    } else if (type === 'tool/call' && isObject(data)) {
      const dto: ToolCallDataDto = data as ToolCallDataDto;
      const args: string = typeof dto.arguments === 'string' ? dto.arguments : '';
      toolCalls.push({
        seq: record.seq,
        turn: safeInt(dto.turn),
        step: safeInt(dto.step),
        callId: typeof dto.callId === 'string' ? dto.callId : '',
        name: typeof dto.name === 'string' ? dto.name : '',
        arguments: args,
      });
    } else if (type === 'tool/result' && isObject(data)) {
      const dto: ToolResultDataDto = data as ToolResultDataDto;
      const message: MessageDto = dto.message !== undefined && isObject(dto.message) ? dto.message : {};
      const callId: string = typeof message.toolCallId === 'string' ? message.toolCallId : '';
      toolResults.push({
        seq: record.seq,
        turn: safeInt(dto.turn),
        step: safeInt(dto.step),
        callId: callId,
        isError: message.isError === true,
        text: joinTextBlocks(message.content),
      });
    } else if (type === 'turn/start') {
      turnStarts += 1;
    } else if (type === 'turn/end' && isObject(data)) {
      const dto: TurnEndDataDto = data as TurnEndDataDto;
      const reason: TurnEndReasonDto =
        dto.reason !== undefined && isObject(dto.reason) ? dto.reason : {};
      let abortReason: string = '';
      if (reason.reason !== undefined && reason.reason !== null && isObject(reason.reason)) {
        const inner: SourceDto = reason.reason as SourceDto;
        if (typeof inner.kind === 'string') {
          abortReason = inner.kind;
        }
      }
      const error: ErrorLikeDto =
        reason.error !== undefined && isObject(reason.error) ? reason.error : {};
      turnEnds.push({
        seq: record.seq,
        turn: safeInt(dto.turn),
        kind: typeof reason.kind === 'string' ? reason.kind : '',
        abortReason: abortReason,
        errorCode: typeof error.code === 'string' ? error.code : '',
        errorMessage: typeof error.message === 'string' ? error.message : '',
      });
    }
  }
  return {
    userMessages: userMessages,
    injectedUserMessages: injectedUserMessages,
    assistantMessages: assistantMessages,
    toolCalls: toolCalls,
    toolResults: toolResults,
    turnStarts: turnStarts,
    turnEnds: turnEnds,
  };
}

/** The `user/message` whose `source.rpcId` equals our prompt requestId, if any. */
export function userMessageByRpc(summary: RunSummary, requestId: string): RunUserMessage | null {
  if (requestId.length === 0) {
    return null;
  }
  for (let index = 0; index < summary.userMessages.length; index++) {
    if (summary.userMessages[index].rpcId === requestId) {
      return summary.userMessages[index];
    }
  }
  return null;
}

/** One-line label for a turn/end event. */
export function describeTurnEnd(end: RunTurnEnd): string {
  if (end.kind === 'aborted') {
    return 'aborted' + (end.abortReason.length > 0 ? '/' + end.abortReason : '');
  }
  if (end.kind === 'error') {
    return 'error' + (end.errorCode.length > 0 ? '/' + end.errorCode : '');
  }
  return end.kind;
}

/** Count of `user/message` rows with one rpcId (duplicate detection). */
export function countUserMessagesByRpc(summary: RunSummary, requestId: string): number {
  if (requestId.length === 0) {
    return 0;
  }
  let count: number = 0;
  for (let index = 0; index < summary.userMessages.length; index++) {
    if (summary.userMessages[index].rpcId === requestId) {
      count += 1;
    }
  }
  return count;
}

/** One prompt submission: its requestId plus the follow cursor when it was sent. */
export interface RunRoundSelector {
  readonly requestId: string;
  readonly startCursor: number;
}

/** Events attributed to one submitted prompt, bounded by the next prompt's user seq. */
export interface RunRoundView {
  readonly userSeq: number;
  readonly userText: string;
  readonly duplicateCount: number;
  readonly assistantMessages: RunAssistantMessage[];
  readonly toolCalls: RunToolCall[];
  readonly toolResults: RunToolResult[];
  readonly turnEnd: RunTurnEnd | null;
  readonly lastAssistantText: string;
  readonly lastAssistantSeq: number;
}

const NO_UPPER_BOUND: number = 9007199254740991;

/**
 * Attribute assistant/tool/turn-end events to the prompt that caused them.
 * Round i owns events with seq in (userSeq_i or startCursor_i, userSeq_{i+1}).
 * This is exactly how the self-check screen separates round 1, the stopped
 * round 2 and the read-only tool round.
 */
export function buildRoundViews(summary: RunSummary, selectors: RunRoundSelector[]): RunRoundView[] {
  const views: RunRoundView[] = [];
  const userIds: (RunUserMessage | null)[] = [];
  for (let index = 0; index < selectors.length; index++) {
    userIds.push(userMessageByRpc(summary, selectors[index].requestId));
  }
  for (let index = 0; index < selectors.length; index++) {
    const selector: RunRoundSelector = selectors[index];
    const user: RunUserMessage | null = userIds[index];
    const from: number = user === null ? selector.startCursor : user.seq;
    let upper: number = NO_UPPER_BOUND;
    if (index + 1 < selectors.length) {
      const nextUser: RunUserMessage | null = userIds[index + 1];
      if (nextUser !== null) {
        upper = nextUser.seq;
      }
    }
    const assistantMessages: RunAssistantMessage[] = [];
    const toolCalls: RunToolCall[] = [];
    const toolResults: RunToolResult[] = [];
    let turnEnd: RunTurnEnd | null = null;
    for (let i = 0; i < summary.assistantMessages.length; i++) {
      const item: RunAssistantMessage = summary.assistantMessages[i];
      if (item.seq > from && item.seq < upper) {
        assistantMessages.push(item);
      }
    }
    for (let i = 0; i < summary.toolCalls.length; i++) {
      const item: RunToolCall = summary.toolCalls[i];
      if (item.seq > from && item.seq < upper) {
        toolCalls.push(item);
      }
    }
    for (let i = 0; i < summary.toolResults.length; i++) {
      const item: RunToolResult = summary.toolResults[i];
      if (item.seq > from && item.seq < upper) {
        toolResults.push(item);
      }
    }
    for (let i = 0; i < summary.turnEnds.length; i++) {
      const item: RunTurnEnd = summary.turnEnds[i];
      if (item.seq > from && item.seq < upper) {
        turnEnd = item;
        break;
      }
    }
    const last: RunAssistantMessage | null =
      assistantMessages.length > 0 ? assistantMessages[assistantMessages.length - 1] : null;
    views.push({
      userSeq: user === null ? -1 : user.seq,
      userText: user === null ? '' : user.text,
      duplicateCount: user === null ? 0 : countUserMessagesByRpc(summary, selector.requestId),
      assistantMessages: assistantMessages,
      toolCalls: toolCalls,
      toolResults: toolResults,
      turnEnd: turnEnd,
      lastAssistantText: last === null ? '' : last.text,
      lastAssistantSeq: last === null ? -1 : last.seq,
    });
  }
  return views;
}
