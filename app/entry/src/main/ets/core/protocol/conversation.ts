/**
 * P2-01 (pull-forward): ordered, renderer-facing conversation model.
 *
 * It consumes only validated HistoryEntry rows produced by history.ts (plus
 * the live assistant-stream tail) and never invents content. Consecutive text
 * blocks from one assistant record are merged; tool calls and their results
 * are paired by name/callId; reasoning, notices, errors and unknown blocks stay
 * explicit. Keys are stable for ForEach/anchor reuse.
 */
import type { HistoryEntry, SessionEventRecord } from './history';

export type ConversationKind = 'user' | 'assistant' | 'reasoning' | 'tool' | 'notice' | 'error' | 'unknown';
export type ConversationToolState = 'success' | 'error' | 'running' | 'canceled' | 'unknown';

export interface ConversationTool {
  readonly name: string;
  readonly callId: string;
  readonly args: string;
  readonly result: string;
  readonly resultDetail: string;
  readonly resultIsError: boolean;
  readonly hasResult: boolean;
  readonly state: ConversationToolState;
}

export interface ConversationItem {
  readonly key: string;
  readonly kind: ConversationKind;
  readonly seq: number;
  readonly endSeq: number;
  readonly title: string;
  readonly text: string;
  readonly detail: string;
  readonly tone: string;
  readonly streaming: boolean;
  readonly tool: ConversationTool | null;
}

export interface ConversationBuildOptions {
  readonly streamingText?: string;
  readonly streamingReasoning?: string;
  readonly streaming?: boolean;
  /**
   * P2-05a: real turn-running signal (composerTurnRunning / open turn in
   * records), independent of the assistant text stream. A pending tool call is
   * running while either this or the legacy streaming flag is true.
   */
  readonly turnRunning?: boolean;
}

export interface ConversationModel {
  readonly items: ConversationItem[];
  readonly userCount: number;
  readonly assistantCount: number;
  readonly reasoningCount: number;
  readonly toolCount: number;
  readonly noticeCount: number;
  readonly errorCount: number;
  readonly unknownCount: number;
  readonly streaming: boolean;
}

interface BuildState {
  next: number;
}

function nextKey(state: BuildState, prefix: string, seq: number): string {
  state.next += 1;
  return prefix + '-' + seq + '-' + state.next;
}

function stripPrefix(value: string, prefix: string): string {
  return value.startsWith(prefix) ? value.substring(prefix.length) : value;
}

function makeItem(
  state: BuildState,
  kind: ConversationKind,
  seq: number,
  endSeq: number,
  title: string,
  text: string,
  detail: string,
  tone: string,
): ConversationItem {
  return {
    key: nextKey(state, kind, seq),
    kind,
    seq,
    endSeq,
    title,
    text,
    detail,
    tone,
    streaming: false,
    tool: null,
  };
}

function withTool(item: ConversationItem, tool: ConversationTool): ConversationItem {
  return { ...item, tool };
}

/**
 * Build the conversation rows. A transient streaming assistant row is appended
 * only when the live text is not already present in the final message rows
 * (the follow snapshot/event may arrive before the stream end frame).
 */
export function buildConversation(
  entries: HistoryEntry[],
  options: ConversationBuildOptions = {},
): ConversationModel {
  const items: ConversationItem[] = [];
  const state: BuildState = { next: 0 };
  const pendingTools: number[] = [];
  let userCount: number = 0;
  let assistantCount: number = 0;
  let reasoningCount: number = 0;
  let toolCount: number = 0;
  let noticeCount: number = 0;
  let errorCount: number = 0;
  let unknownCount: number = 0;

  for (const entry of entries) {
    if (entry.kind === 'assistant') {
      const last: ConversationItem | undefined = items.length > 0 ? items[items.length - 1] : undefined;
      if (last !== undefined && last.kind === 'assistant' && last.seq === entry.seq && !last.streaming) {
        items[items.length - 1] = { ...last, text: last.text + '\n\n' + entry.text, endSeq: entry.endSeq };
        continue;
      }
      items.push(makeItem(state, 'assistant', entry.seq, entry.endSeq, 'DSH', entry.text, '', 'assistant'));
      assistantCount += 1;
      continue;
    }
    if (entry.kind === 'user') {
      items.push(makeItem(state, 'user', entry.seq, entry.endSeq, '你', entry.text, entry.detail, 'user'));
      userCount += 1;
      continue;
    }
    if (entry.kind === 'reasoning') {
      const last: ConversationItem | undefined = items.length > 0 ? items[items.length - 1] : undefined;
      if (last !== undefined && last.kind === 'reasoning' && last.seq === entry.seq) {
        items[items.length - 1] = { ...last, text: last.text + '\n\n' + entry.text, endSeq: entry.endSeq };
        continue;
      }
      items.push(makeItem(state, 'reasoning', entry.seq, entry.endSeq, '思考过程', entry.text, '', 'muted'));
      reasoningCount += 1;
      continue;
    }
    if (entry.kind === 'tool-call') {
      const name: string = stripPrefix(entry.speaker, '工具调用 · ').trim();
      const callId: string = entry.toolCallId !== undefined && entry.toolCallId.length > 0
        ? entry.toolCallId : entry.detail;
      const item: ConversationItem = withTool(
        makeItem(state, 'tool', entry.seq, entry.endSeq, name.length > 0 ? name : '工具调用', entry.text, entry.detail, 'tool'),
        { name, callId, args: entry.text, result: '', resultDetail: '', resultIsError: false, hasResult: false, state: 'unknown' },
      );
      items.push(item);
      pendingTools.push(items.length - 1);
      toolCount += 1;
      continue;
    }
    if (entry.kind === 'tool-result') {
      const name: string = stripPrefix(entry.speaker, '工具结果 · ').trim();
      const resultCallId: string = entry.toolCallId !== undefined ? entry.toolCallId : '';
      let target: number = -1;
      if (resultCallId.length > 0) {
        // Exact toolCallId pairing. An explicit but unknown id is an orphan
        // result, never a licence to pair a different same-name call.
        for (let index: number = pendingTools.length - 1; index >= 0; index--) {
          const at: number = pendingTools[index];
          const candidate: ConversationItem = items[at];
          if (candidate.tool !== null && candidate.tool.callId === resultCallId) {
            target = at;
            pendingTools.splice(index, 1);
            break;
          }
        }
      } else {
        // Legacy entries without toolCallId: keep the name/LIFO fallback.
        for (let index: number = pendingTools.length - 1; index >= 0; index--) {
          const at: number = pendingTools[index];
          const candidate: ConversationItem = items[at];
          if (candidate.tool !== null && (name.length === 0 || candidate.tool.name === name)) {
            target = at;
            pendingTools.splice(index, 1);
            break;
          }
        }
      }
      const isError: boolean = entry.tone === 'error' || entry.detail === 'isError' || entry.detail.startsWith('isError · ');
      if (target >= 0) {
        const old: ConversationItem = items[target];
        if (old.tool !== null) {
          items[target] = withTool(old, {
            ...old.tool,
            result: entry.text,
            resultDetail: entry.detail,
            resultIsError: isError,
            hasResult: true,
            state: isError ? 'error' : 'success',
          });
        }
        continue;
      }
      const fallbackName: string = name.length > 0 ? name : '工具结果';
      const resultItem: ConversationItem = withTool(
        makeItem(state, 'tool', entry.seq, entry.endSeq, fallbackName, '', '', isError ? 'error' : 'tool'),
        {
          name: fallbackName,
          callId: resultCallId,
          args: '',
          result: entry.text,
          resultDetail: entry.detail,
          resultIsError: isError,
          hasResult: true,
          state: isError ? 'error' : 'success',
        },
      );
      items.push(resultItem);
      toolCount += 1;
      continue;
    }
    if (entry.kind === 'error') {
      items.push(makeItem(state, 'error', entry.seq, entry.endSeq, entry.speaker.length > 0 ? entry.speaker : '本轮失败',
        entry.text, entry.detail, 'error'));
      errorCount += 1;
      continue;
    }
    if (entry.kind === 'unknown') {
      items.push(makeItem(state, 'unknown', entry.seq, entry.endSeq, entry.speaker.length > 0 ? entry.speaker : '未知内容',
        entry.text, entry.detail, 'muted'));
      unknownCount += 1;
      continue;
    }
    // notice + any future entry kind: keep it explicit and visible.
    items.push(makeItem(state, 'notice', entry.seq, entry.endSeq, entry.speaker.length > 0 ? entry.speaker : '提示',
      entry.text, entry.detail, 'muted'));
    noticeCount += 1;
  }

  // P2-05a: explicit tool states. A call with a result is success/error. An
  // unmatched call is running only while the live stream is active; a later
  // aborted notice marks it canceled; interrupted/other idle pending rows stay
  // unknown (never falsely reported as completed). Keys include the state so
  // ForEach rebuilds a tool row when its state changes (e.g. running -> success).
  for (let index: number = 0; index < items.length; index++) {
    const item: ConversationItem = items[index];
    if (item.kind !== 'tool' || item.tool === null || item.tool.hasResult) {
      continue;
    }
    let pendingState: ConversationToolState = (options.turnRunning === true || options.streaming === true)
      ? 'running' : 'unknown';
    for (let laterIndex: number = index + 1; laterIndex < items.length; laterIndex++) {
      const later: ConversationItem = items[laterIndex];
      if (later.kind === 'notice' && later.detail === 'aborted' && later.seq > item.seq) {
        pendingState = 'canceled';
        break;
      }
      if (later.kind === 'notice' && later.detail === 'interrupted' && later.seq > item.seq) {
        pendingState = 'unknown';
        break;
      }
    }
    items[index] = withTool(item, { ...item.tool, state: pendingState });
  }
  for (let index: number = 0; index < items.length; index++) {
    const item: ConversationItem = items[index];
    if (item.kind === 'tool' && item.tool !== null) {
      items[index] = { ...item, key: item.key + ':' + item.tool.state };
    }
  }

  const streamingText: string = options.streamingText === undefined ? '' : options.streamingText;
  const streamingReasoning: string = options.streamingReasoning === undefined ? '' : options.streamingReasoning;
  const streaming: boolean = options.streaming === true || streamingText.length > 0;
  let streamingAppended: boolean = false;
  let maxSeq: number = -1;
  for (const item of items) {
    if (item.seq > maxSeq) {
      maxSeq = item.seq;
    }
  }
  if (streamingReasoning.trim().length > 0) {
    const lastReasoning: ConversationItem | undefined = items.length > 0 ? items[items.length - 1] : undefined;
    const alreadyFinalReasoning: boolean = lastReasoning !== undefined && lastReasoning.kind === 'reasoning'
      && !lastReasoning.streaming && lastReasoning.text.indexOf(streamingReasoning.trim()) >= 0;
    if (!alreadyFinalReasoning) {
      items.push({
        key: 'streaming-reasoning',
        kind: 'reasoning',
        seq: maxSeq + 1,
        endSeq: maxSeq + 1,
        title: '思考过程',
        text: streamingReasoning,
        detail: '',
        tone: 'muted',
        streaming: options.streaming === true,
        tool: null,
      });
      reasoningCount += 1;
    }
  }
  if (streamingText.trim().length > 0) {
    const trimmed: string = streamingText.trim();
    // Dedupe against the committed assistant item of the *current turn*, even
    // if a notice/reasoning row was emitted after it. Only looking at the very
    // last item missed `assistant(final) -> notice -> streaming tail`.
    let alreadyFinal: boolean = false;
    for (let index: number = items.length - 1; index >= 0; index--) {
      const candidate: ConversationItem = items[index];
      if (candidate.kind === 'user') {
        break;
      }
      if (candidate.kind === 'assistant' && !candidate.streaming) {
        const finalText: string = candidate.text;
        alreadyFinal = finalText.trim() === trimmed || finalText.indexOf(trimmed) >= 0;
        break;
      }
    }
    if (!alreadyFinal) {
      items.push({
        key: 'streaming',
        kind: 'assistant',
        seq: maxSeq + 1,
        endSeq: maxSeq + 1,
        title: 'DSH',
        text: streamingText,
        detail: '',
        tone: 'assistant',
        streaming: options.streaming === true,
        tool: null,
      });
      streamingAppended = true;
      assistantCount += 1;
    }
  }

  return {
    items,
    userCount,
    assistantCount,
    reasoningCount,
    toolCount,
    noticeCount,
    errorCount,
    unknownCount,
    streaming: streaming && streamingAppended,
  };
}

/** P2-05a: display label for a tool card's explicit state. */
export function toolStateLabel(state: string): string {
  if (state === 'success') {
    return '完成';
  }
  if (state === 'error') {
    return '失败';
  }
  if (state === 'running') {
    return '运行中';
  }
  if (state === 'canceled') {
    return '已取消';
  }
  return '未知';
}

/** Plain-text export used by copy-all / accessibility summaries. */
export function conversationPlainText(model: ConversationModel): string {
  const out: string[] = [];
  for (const item of model.items) {
    if (item.kind === 'user') {
      out.push('## 你\n\n' + item.text);
    } else if (item.kind === 'assistant') {
      out.push('## DSH\n\n' + item.text);
    } else if (item.kind === 'reasoning') {
      out.push('### 思考过程\n\n' + item.text);
    } else if (item.kind === 'tool') {
      const tool: ConversationTool | null = item.tool;
      if (tool !== null) {
        out.push('### 工具 · ' + tool.name + '\n\n```\n' + tool.args + '\n```'
          + (tool.hasResult ? '\n\n' + tool.result : ''));
      }
    } else {
      out.push('### ' + item.title + '\n\n' + item.text);
    }
  }
  return out.join('\n\n');
}

/**
 * Merge a live follow snapshot/event window into the already-loaded history
 * window. Records are ordered by seq; for the same seq the live copy wins.
 * This lets P0-04 pagination (throughSeq cut) continue to work while new events
 * and the initial follow window are folded into the same visible transcript.
 */
export function mergeConversationRecords(
  existing: SessionEventRecord[],
  incoming: SessionEventRecord[],
): SessionEventRecord[] {
  const bySeq: Map<number, SessionEventRecord> = new Map<number, SessionEventRecord>();
  for (const record of existing) {
    bySeq.set(record.seq, record);
  }
  for (const record of incoming) {
    bySeq.set(record.seq, record);
  }
  const merged: SessionEventRecord[] = [];
  bySeq.forEach((record: SessionEventRecord) => {
    merged.push(record);
  });
  merged.sort((a: SessionEventRecord, b: SessionEventRecord): number => a.seq - b.seq);
  return merged;
}
