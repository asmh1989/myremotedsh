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
import type { WorkspaceChangeCard } from './workspace-changes';

export type ConversationKind =
  'user' | 'assistant' | 'reasoning' | 'tool' | 'notice' | 'error' | 'unknown' | 'changes';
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
  /**
   * rc4 "edited N files" row (kind 'changes'): the turn's change card. It is
   * attached by mergeChangeCardsIntoItems() (workspace-changes.ts), never by
   * buildConversation(); absent on every other row and null is accepted for
   * compatibility with callers that spell out every field.
   */
  readonly changes?: WorkspaceChangeCard | null;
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
 * P2-05: Host tool error codes carry outcome semantics that differ from a
 * generic tool failure. A user stop of a running call is error.code ABORTED;
 * calls canceled before dispatch / not started have no side effect; crash
 * repair uses TOOL_OUTCOME_UNKNOWN for a recorded call with no durable result;
 * and the Host documents FS_ABORTED as an uncertain filesystem outcome. The
 * structured code is preferred, with the legacy `isError · CODE` detail as a
 * compatibility fallback for older synthetic HistoryEntry rows.
 */
function toolResultState(isError: boolean, detail: string, errorCode?: string): ConversationToolState {
  if (!isError) {
    return 'success';
  }
  let code: string = errorCode !== undefined ? errorCode : '';
  if (code.length === 0 && detail.startsWith('isError · ')) {
    code = detail.substring('isError · '.length);
  }
  if (code === 'TOOL_OUTCOME_UNKNOWN' || code === 'FS_ABORTED') {
    return 'unknown';
  }
  if (code === 'ABORTED' || code === 'ABORTED_BEFORE_DISPATCH' || code === 'TOOL_NOT_STARTED'
    || code === 'SEARCH_ABORTED' || code === 'WEB_ABORTED' || code === 'ASK_ABORTED'
    || code === 'SESSION_QUERY_ABORTED') {
    return 'canceled';
  }
  return 'error';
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
      const resultState: ConversationToolState = toolResultState(isError, entry.detail, entry.toolErrorCode);
      if (target >= 0) {
        const old: ConversationItem = items[target];
        if (old.tool !== null) {
          items[target] = withTool(old, {
            ...old.tool,
            result: entry.text,
            resultDetail: entry.detail,
            resultIsError: isError,
            hasResult: true,
            state: resultState,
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
          state: resultState,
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

  // P2-05a: explicit tool states. A call with a result is success/error, except
  // a structured ABORTED error result (user Stop during a running tool) which
  // is canceled. An unmatched call is running only while the live stream is
  // active; a later aborted notice marks it canceled; interrupted/other idle
  // pending rows stay unknown (never falsely reported as completed). Keys
  // include the state so ForEach rebuilds a tool row when its state changes
  // (e.g. running -> success or running -> canceled).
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

/**
 * One-line hint for a folded process step (reasoning or tool args). All
 * whitespace is flattened so a multi-line thought still yields a readable
 * preview; the body is capped with an ellipsis and an empty string stays
 * empty (callers then render no preview rather than a bare dot).
 */
export function processTextPreview(text: string, maxChars: number = 160): string {
  const flat: string = text.replace(/\s+/g, ' ').trim();
  if (flat.length === 0) {
    return '';
  }
  const limit: number = maxChars > 0 ? maxChars : 160;
  if (flat.length <= limit) {
    return flat;
  }
  return flat.substring(0, limit).trim() + '…';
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

/**
 * P2-05c: one-line, text-only preview of a finished tool result for the
 * collapsed tool card. Whitespace is flattened and the body is capped; an
 * error keeps its explicit `错误：` label. No result (or a pending tool) returns
 * '' so callers render nothing rather than inventing an outcome. An empty but
 * finished result is shown explicitly as （空结果）.
 */
export function toolResultPreview(tool: ConversationTool | null, maxChars: number = 96): string {
  if (tool === null || !tool.hasResult) {
    return '';
  }
  const limit: number = maxChars > 0 ? maxChars : 96;
  const flat: string = tool.result.replace(/\s+/g, ' ').trim();
  const label: string = tool.resultIsError ? '错误：' : '结果：';
  if (flat.length === 0) {
    return label + '（空结果）';
  }
  if (flat.length > limit) {
    return label + flat.substring(0, limit).trim() + '…';
  }
  return label + flat;
}

/** P2-05b: a run of consecutive same-name tool cards (or one non-grouped row). */
export interface ConversationToolGroup {
  readonly key: string;
  readonly name: string;
  readonly count: number;
  readonly summary: string;
  readonly items: ConversationItem[];
}

function toolGroupStateCounts(items: ConversationItem[], counts: number[]): void {
  for (const item of items) {
    const tool: ConversationTool | null = item.tool;
    if (tool === null) {
      continue;
    }
    if (tool.state === 'running') {
      counts[0] += 1;
    } else if (tool.state === 'error') {
      counts[1] += 1;
    } else if (tool.state === 'canceled') {
      counts[2] += 1;
    } else if (tool.state === 'unknown') {
      counts[3] += 1;
    } else {
      counts[4] += 1;
    }
  }
}

function toolGroupSummary(items: ConversationItem[]): string {
  const counts: number[] = [0, 0, 0, 0, 0];
  toolGroupStateCounts(items, counts);
  const parts: string[] = [];
  if (counts[0] > 0) {
    parts.push('运行中 ' + counts[0]);
  }
  if (counts[1] > 0) {
    parts.push('失败 ' + counts[1]);
  }
  if (counts[2] > 0) {
    parts.push('已取消 ' + counts[2]);
  }
  if (counts[3] > 0) {
    parts.push('未知 ' + counts[3]);
  }
  if (counts[4] > 0) {
    parts.push('完成 ' + counts[4]);
  }
  return parts.join(' · ');
}

/**
 * P2-05b: merge a run of tool cards with the same tool name into one
 * expandable summary. A run may contain intermediate reasoning rows (folded
 * with the group and shown again in order when expanded); any other row
 * (including a 'changes' card) or a different tool name breaks the run, and
 * trailing reasoning is not swallowed.
 * Every other row is returned as a single-item group whose key is exactly the
 * original item key (so non-tool ForEach behaviour is unchanged). The model
 * itself is not altered; this is a view grouping.
 * Group keys include the state counts so a state change (running -> success)
 * rebuilds the summary row; original cards keep their own keys inside.
 */
export function groupConversationItems(items: ConversationItem[]): ConversationToolGroup[] {
  const groups: ConversationToolGroup[] = [];
  let index: number = 0;
  while (index < items.length) {
    const first: ConversationItem = items[index];
    const firstTool: ConversationTool | null = first.tool;
    if (first.kind === 'tool' && firstTool !== null) {
      let end: number = index + 1;
      let toolCount: number = 1;
      while (end < items.length) {
        const candidate: ConversationItem = items[end];
        const candidateTool: ConversationTool | null = candidate.tool;
        if (candidate.kind === 'reasoning') {
          end += 1;
          continue;
        }
        if (candidate.kind !== 'tool' || candidateTool === null || candidateTool.name !== firstTool.name) {
          break;
        }
        toolCount += 1;
        end += 1;
      }
      while (end > index + 1 && items[end - 1].kind === 'reasoning') {
        end -= 1;
      }
      if (toolCount >= 2) {
        const run: ConversationItem[] = items.slice(index, end);
        const counts: number[] = [0, 0, 0, 0, 0];
        toolGroupStateCounts(run, counts);
        groups.push({
          key: 'toolgroup-' + firstTool.name + '-' + first.seq + '-' + toolCount + '-' + run.length + '-'
            + counts.join(','),
          name: firstTool.name,
          count: toolCount,
          summary: toolGroupSummary(run),
          items: run,
        });
        index = end;
        continue;
      }
    }
    groups.push({ key: first.key, name: firstTool === null ? '' : firstTool.name, count: 1, summary: '', items: [first] });
    index += 1;
  }
  return groups;
}

/**
 * Turn-level process fold: every consecutive reasoning/tool run becomes one
 * "处理过程" row, even when tool names differ or the run holds a single
 * reasoning step. All non-process rows (user, assistant, notices, errors and
 * 'changes' cards) stay as single-item rows and break a run. The key is
 * derived from the first item only so appending more steps to the live run
 * keeps the same reading row.
 */
export function foldConversationProcesses(items: ConversationItem[]): ConversationToolGroup[] {
  const rows: ConversationToolGroup[] = [];
  let index: number = 0;
  while (index < items.length) {
    const first: ConversationItem = items[index];
    if (first.kind === 'reasoning' || first.kind === 'tool') {
      let end: number = index + 1;
      while (end < items.length) {
        const candidate: ConversationItem = items[end];
        if (candidate.kind !== 'reasoning' && candidate.kind !== 'tool') {
          break;
        }
        end += 1;
      }
      const run: ConversationItem[] = items.slice(index, end);
      let reasoningCount: number = 0;
      let toolCount: number = 0;
      let runningCount: number = 0;
      let errorCount: number = 0;
      let canceledCount: number = 0;
      let unknownCount: number = 0;
      let successCount: number = 0;
      for (let i = 0; i < run.length; i++) {
        if (run[i].kind === 'reasoning') {
          reasoningCount += 1;
        } else {
          toolCount += 1;
        }
        const tool: ConversationTool | null = run[i].tool;
        if (tool === null) {
          continue;
        }
        if (tool.state === 'running') {
          runningCount += 1;
        } else if (tool.state === 'error') {
          errorCount += 1;
        } else if (tool.state === 'canceled') {
          canceledCount += 1;
        } else if (tool.state === 'unknown') {
          unknownCount += 1;
        } else {
          successCount += 1;
        }
      }
      const parts: string[] = [];
      if (runningCount > 0) {
        parts.push('运行中 ' + runningCount);
      }
      if (errorCount > 0) {
        parts.push('失败 ' + errorCount);
      }
      if (canceledCount > 0) {
        parts.push('已取消 ' + canceledCount);
      }
      if (unknownCount > 0) {
        parts.push('未知 ' + unknownCount);
      }
      if (successCount > 0) {
        parts.push('完成 ' + successCount);
      }
      if (parts.length === 0) {
        if (reasoningCount > 0 && toolCount > 0) {
          parts.push('思考 ' + reasoningCount + ' · 工具 ' + toolCount);
        } else if (reasoningCount > 0) {
          parts.push('思考 ' + reasoningCount);
        } else if (toolCount > 0) {
          parts.push('工具 ' + toolCount);
        }
      }
      rows.push({
        key: 'process:' + first.key,
        name: '处理过程',
        count: run.length,
        summary: parts.join(' · '),
        items: run,
      });
      index = end;
      continue;
    }
    rows.push({
      key: first.key,
      name: first.tool === null ? '' : first.tool.name,
      count: 1,
      summary: '',
      items: [first],
    });
    index += 1;
  }
  return rows;
}

/** Whether a row from foldConversationProcesses() is a folded process row. */
export function isProcessRowGroup(group: ConversationToolGroup): boolean {
  return group.key.startsWith('process:');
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
