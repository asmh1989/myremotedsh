/**
 * P2-04e/P2-04f: pure helpers for the Composer run-time queue and steer.
 *
 * Host facts (verified against dsh-api-session-controller commands.ts/types.ts
 * and typert.host.js):
 *   - session/prompt {request:{requestId,sessionId,mode:"queue",content,...}}
 *     adds a follow-up to the inbox while a turn is running. The Host keeps
 *     it until the current turn ends, then starts the next turn itself.
 *   - session/state {request:{sessionId}} returns
 *     {cursor,active,running,queue: null | {id,placement:"queued"|"steering"|"context",rpcId?,content}[],
 *      pendingInput}.
 *   - session/updateQueue {request:{sessionId,itemId,action:{kind:"remove"|"steer"}}}
 *     removes one pending item, or moves a running turn's next-turn item to
 *     next-step ("steer"; requires target next-turn + agent running), and
 *     returns {accepted:true}. Unavailable steer -> session/steer-unavailable;
 *     item gone -> session/queue-item-not-found.
 *
 * This module never touches transport, storage or credentials. It validates
 * queue state conservatively (a malformed state is "unknown", not "empty" so
 * the UI never claims the queue is cleared), hides non-user context items,
 * and builds the exact remove request. Queue items are not optimistically
 * removed: the page re-reads session/state after a confirmed removal.
 */

export const QUEUE_ID_MAX_CHARS: number = 160;
export const QUEUE_TEXT_MAX_CHARS: number = 300;
export const QUEUE_PREVIEW_MAX_CHARS: number = 44;

export interface ComposerQueueItem {
  readonly id: string;
  readonly placement: string;
  readonly rpcId: string;
  readonly text: string;
}

export interface ComposerQueueStateView {
  /** True only when running is a boolean and queue is null or an array. */
  readonly known: boolean;
  /** Host session/state running flag. */
  readonly running: boolean;
  /** Only queued/steering items with text; context items are counted separately. */
  readonly items: ComposerQueueItem[];
  /** Context items and malformed items that are deliberately not shown/removable. */
  readonly otherCount: number;
}

export interface ComposerQueueRemoveArgs {
  readonly request: {
    readonly sessionId: string;
    readonly itemId: string;
    readonly action: { readonly kind: string };
  };
}

export interface ComposerQueueStateArgs {
  readonly request: { readonly sessionId: string };
}

interface RawQueueItem {
  readonly id?: Object;
  readonly placement?: Object;
  readonly rpcId?: Object;
  readonly content?: Object;
}

interface RawQueueState {
  readonly running?: Object;
  readonly queue?: Object;
}

interface RawTextPart {
  readonly type?: Object;
  readonly text?: Object;
}

interface RawAccepted {
  readonly accepted?: Object;
}

function isRecord(value: Object | null | undefined): boolean {
  return value !== null && value !== undefined && typeof value === 'object';
}

function cleanId(value: Object | null | undefined, maxChars: number): string {
  if (typeof value !== 'string') {
    return '';
  }
  const text: string = (value as string).trim();
  if (text.length === 0 || text.length > maxChars) {
    return '';
  }
  return text;
}

function cleanText(value: Object | null | undefined, maxChars: number): string {
  if (typeof value !== 'string') {
    return '';
  }
  const text: string = (value as string).trim();
  if (text.length === 0) {
    return '';
  }
  return text.length > maxChars ? text.substring(0, maxChars) : text;
}

export function emptyComposerQueueState(): ComposerQueueStateView {
  return { known: false, running: false, items: [], otherCount: 0 };
}

/**
 * Extract a human-readable preview from a queue item's content parts.
 * Text parts are joined with a single newline; a non-text-only item gets an
 * explicit placeholder (never raw JSON). An empty text part is ignored.
 */
function queueContentText(raw: Object | null | undefined): string {
  if (!Array.isArray(raw)) {
    return '';
  }
  const parts: Object[] = raw as Object[];
  const texts: string[] = [];
  let nonText: number = 0;
  for (let i: number = 0; i < parts.length; i++) {
    if (!isRecord(parts[i])) {
      nonText += 1;
      continue;
    }
    const part: RawTextPart = parts[i] as RawTextPart;
    if (part.type === 'text' && typeof part.text === 'string') {
      const text: string = cleanText(part.text, QUEUE_TEXT_MAX_CHARS);
      if (text.length > 0) {
        texts.push(text);
      }
      continue;
    }
    nonText += 1;
  }
  if (texts.length > 0) {
    const joined: string = texts.join('\n');
    return joined.length > QUEUE_TEXT_MAX_CHARS
      ? joined.substring(0, QUEUE_TEXT_MAX_CHARS)
      : joined;
  }
  return nonText > 0 ? '（非文本内容）' : '';
}

/**
 * Validate session/state. Returns null for an unknown/malformed state; the
 * page then keeps the previous queue display and shows a read error instead
 * of pretending the queue is empty. `queue: null` is valid (cold session).
 */
export function parseComposerQueueState(raw: Object | null | undefined): ComposerQueueStateView | null {
  if (!isRecord(raw)) {
    return null;
  }
  const dto: RawQueueState = raw as RawQueueState;
  if (typeof dto.running !== 'boolean') {
    return null;
  }
  const queueIsNull: boolean = dto.queue === null;
  if (!queueIsNull && !Array.isArray(dto.queue)) {
    return null;
  }
  if (queueIsNull) {
    return { known: true, running: dto.running as boolean, items: [], otherCount: 0 };
  }
  const list: Object[] = dto.queue as Object[];
  const items: ComposerQueueItem[] = [];
  let otherCount: number = 0;
  for (let i: number = 0; i < list.length; i++) {
    if (!isRecord(list[i])) {
      otherCount += 1;
      continue;
    }
    const row: RawQueueItem = list[i] as RawQueueItem;
    const id: string = cleanId(row.id, QUEUE_ID_MAX_CHARS);
    const placement: string = row.placement === 'queued' || row.placement === 'steering'
      ? row.placement as string : '';
    if (id.length === 0 || placement.length === 0 || !Array.isArray(row.content)) {
      otherCount += 1;
      continue;
    }
    const rawContent: Object[] = row.content as Object[];
    if (rawContent.length === 0) {
      otherCount += 1;
      continue;
    }
    const text: string = queueContentText(row.content);
    if (text.length === 0) {
      otherCount += 1;
      continue;
    }
    items.push({
      id: id,
      placement: placement,
      rpcId: cleanId(row.rpcId, QUEUE_ID_MAX_CHARS),
      text: text,
    });
  }
  return { known: true, running: dto.running as boolean, items: items, otherCount: otherCount };
}

/**
 * Single-line preview for the queue strip: collapse whitespace and cap length.
 * An empty text is rendered explicitly rather than as blank space.
 */
export function queueItemPreview(text: string, maxChars: number = QUEUE_PREVIEW_MAX_CHARS): string {
  const collapsed: string = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0) {
    return '（无文本）';
  }
  const limit: number = maxChars < 8 ? 8 : maxChars;
  return collapsed.length > limit ? collapsed.substring(0, limit - 1) + '…' : collapsed;
}

export function queuePlacementLabel(placement: string): string {
  if (placement === 'queued') {
    return '排队中';
  }
  if (placement === 'steering') {
    return '注入当前轮';
  }
  return '待处理';
}

export function queueItemAccessibilityText(item: ComposerQueueItem): string {
  return queuePlacementLabel(item.placement) + '：' + queueItemPreview(item.text);
}

export function queueCountText(items: ComposerQueueItem[], otherCount: number): string {
  if (items.length === 0) {
    return otherCount > 0 ? '无待处理消息（另有 ' + otherCount + ' 项非消息上下文）' : '无待处理队列';
  }
  return '待处理队列 · ' + items.length + ' 条'
    + (otherCount > 0 ? '（另有 ' + otherCount + ' 项上下文）' : '');
}

/**
 * Build the exact session/updateQueue remove request. Empty or overlong ids
 * are rejected (null) so the UI never sends a malformed removal.
 */
export function buildQueueRemoveArgs(
  sessionId: string,
  itemId: string,
): ComposerQueueRemoveArgs | null {
  const sid: string = cleanId(sessionId, 200);
  const iid: string = cleanId(itemId, QUEUE_ID_MAX_CHARS);
  if (sid.length === 0 || iid.length === 0) {
    return null;
  }
  return {
    request: {
      sessionId: sid,
      itemId: iid,
      action: { kind: 'remove' },
    },
  };
}

/**
 * Build the exact session/updateQueue steer request for a queued next-turn
 * item. Empty or overlong ids are rejected (null); the page only offers this
 * for running + placement "queued" items (see canSteerQueueItem).
 */
export function buildQueueSteerArgs(
  sessionId: string,
  itemId: string,
): ComposerQueueRemoveArgs | null {
  const sid: string = cleanId(sessionId, 200);
  const iid: string = cleanId(itemId, QUEUE_ID_MAX_CHARS);
  if (sid.length === 0 || iid.length === 0) {
    return null;
  }
  return {
    request: {
      sessionId: sid,
      itemId: iid,
      action: { kind: 'steer' },
    },
  };
}

/**
 * Host only accepts steer for a next-turn item while the agent is running
 * (commands.ts updateQueue: target next-turn + status running, else
 * session/steer-unavailable). A steering/context item or an idle turn is not
 * offered the steer action in the UI.
 */
export function canSteerQueueItem(item: ComposerQueueItem, running: boolean): boolean {
  return running && item.placement === 'queued';
}

/** Build the exact session/state request used to read the pending queue. */
export function buildQueueStateArgs(sessionId: string): ComposerQueueStateArgs | null {
  const sid: string = cleanId(sessionId, 200);
  if (sid.length === 0) {
    return null;
  }
  return { request: { sessionId: sid } };
}

/** Strict receipt check: only {accepted:true} confirms a queue mutation. */
export function parseQueueRemoveAccepted(raw: Object | null | undefined): boolean {
  if (!isRecord(raw)) {
    return false;
  }
  const dto: RawAccepted = raw as RawAccepted;
  return dto.accepted === true;
}

/**
 * MF-2 D2: only an ok RPC whose value carries the explicit `{accepted:true}`
 * contract confirms an updateQueue removal. This is the ONLY receipt allowed
 * to release the origin session's queued-send guard, and it does so even when
 * the originating view has moved on. Failed/malformed receipts stay
 * view-scoped (they must not alter another view or guard state).
 */
export function queueRemoveReceiptConfirmsAccepted(
  ok: boolean,
  raw: Object | null | undefined,
): boolean {
  return ok && parseQueueRemoveAccepted(raw);
}

/** Strict receipt check for updateQueue steer: only {accepted:true} confirms. */
export function parseQueueSteerAccepted(raw: Object | null | undefined): boolean {
  return parseQueueRemoveAccepted(raw);
}
