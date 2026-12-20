import test from 'node:test';
import assert from 'node:assert/strict';

import {
  QUEUE_PREVIEW_MAX_CHARS,
  QUEUE_TEXT_MAX_CHARS,
  buildQueueRemoveArgs,
  buildQueueSteerArgs,
  buildQueueStateArgs,
  canSteerQueueItem,
  emptyComposerQueueState,
  parseComposerQueueState,
  parseQueueRemoveAccepted,
  parseQueueSteerAccepted,
  queueCountText,
  queueItemAccessibilityText,
  queueItemPreview,
  queuePlacementLabel,
  queueRemoveReceiptConfirmsAccepted,
} from '../../app/entry/src/main/ets/core/composer/composer-queue.ts';
import type {
  ComposerQueueItem,
  ComposerQueueStateView,
} from '../../app/entry/src/main/ets/core/composer/composer-queue.ts';

function item(overrides: Record<string, unknown> = {}): ComposerQueueItem {
  return {
    id: 'msg-1',
    placement: 'queued',
    rpcId: 'rpc-1',
    text: '排队消息',
    ...overrides,
  } as ComposerQueueItem;
}

// Real session/state shape (contracts §4.5): running + queue items; the
// placement may also be "context" for non-user inbox entries.
const liveState = {
  cursor: 12,
  active: true,
  running: true,
  queue: [
    {
      id: 'msg-queued-1',
      placement: 'queued',
      rpcId: 'rpc-queued-1',
      content: [{ type: 'text', text: '请只回复：P2-04E 排队成功。' }],
    },
    {
      id: 'msg-steer-1',
      placement: 'steering',
      content: [{ type: 'text', text: '插队的指令' }],
    },
    {
      id: 'ctx-1',
      placement: 'context',
      content: [{ type: 'text', text: '后台上下文（不应当作消息显示）' }],
    },
  ],
  pendingInput: [],
};

test('P2-04e: parses live session/state and keeps queued + steering user items, hiding context', () => {
  const view: ComposerQueueStateView | null = parseComposerQueueState(liveState);
  assert.ok(view !== null);
  assert.equal(view!.known, true);
  assert.equal(view!.running, true);
  assert.equal(view!.items.length, 2);
  assert.equal(view!.otherCount, 1);
  assert.deepEqual(view!.items[0], {
    id: 'msg-queued-1',
    placement: 'queued',
    rpcId: 'rpc-queued-1',
    text: '请只回复：P2-04E 排队成功。',
  });
  assert.equal(view!.items[1].id, 'msg-steer-1');
  assert.equal(view!.items[1].placement, 'steering');
  assert.equal(view!.items[1].rpcId, '');
});

test('P2-04e: queue:null is a valid cold-session empty state; running must be boolean', () => {
  const view: ComposerQueueStateView | null = parseComposerQueueState({
    cursor: 2,
    active: false,
    running: false,
    queue: null,
    pendingInput: [],
  });
  assert.ok(view !== null);
  assert.deepEqual(view, { known: true, running: false, items: [], otherCount: 0 });
});

test('P2-04e: malformed top-level state is unknown (null), never an invented empty queue', () => {
  assert.equal(parseComposerQueueState(null), null);
  assert.equal(parseComposerQueueState(undefined), null);
  assert.equal(parseComposerQueueState({}), null);
  assert.equal(parseComposerQueueState({ running: 'true', queue: [] }), null);
  assert.equal(parseComposerQueueState({ running: true, queue: {} }), null);
  assert.equal(parseComposerQueueState({ running: false }), null);
  assert.equal(parseComposerQueueState('running'), null);
});

test('P2-04e: malformed queue rows are skipped and counted, not rendered or removable', () => {
  const view: ComposerQueueStateView | null = parseComposerQueueState({
    running: true,
    queue: [
      { id: '', placement: 'queued', content: [{ type: 'text', text: 'no id' }] },
      { id: 'x'.repeat(161), placement: 'queued', content: [{ type: 'text', text: 'too long id' }] },
      { id: 'ctx-2', placement: 'context', content: [{ type: 'text', text: 'hidden' }] },
      { id: 'bad-content', placement: 'queued', content: 'not-array' },
      { id: 'empty-content', placement: 'queued', content: [] },
      { id: 'good', placement: 'queued', content: [{ type: 'text', text: '保留' }] },
    ],
  });
  assert.ok(view !== null);
  assert.equal(view!.items.length, 1);
  assert.equal(view!.items[0].text, '保留');
  assert.equal(view!.otherCount, 5);
});

test('P2-04e: multi-text parts join with newlines; non-text-only gets a placeholder; invisible parts are not raw JSON', () => {
  const view: ComposerQueueStateView | null = parseComposerQueueState({
    running: true,
    queue: [
      { id: 'multi', placement: 'queued', content: [{ type: 'text', text: '第一行' }, { type: 'text', text: '第二行' }] },
      { id: 'image', placement: 'queued', content: [{ type: 'image', data: 'AAAA' }] },
      { id: 'mixed', placement: 'queued', content: [{ type: 'text', text: '带图说明' }, { type: 'file', receiptId: 'r-1' }] },
    ],
  });
  assert.ok(view !== null);
  assert.equal(view!.items[0].text, '第一行\n第二行');
  assert.equal(view!.items[1].text, '（非文本内容）');
  assert.equal(view!.items[2].text, '带图说明');
  assert.equal(view!.otherCount, 0);
});

test('P2-04e: queue text is bounded to 300 chars; rpcId and ids are trimmed', () => {
  const long: string = '排'.repeat(QUEUE_TEXT_MAX_CHARS + 25);
  const view: ComposerQueueStateView | null = parseComposerQueueState({
    running: true,
    queue: [{ id: '  msg-spaced  ', placement: 'queued', rpcId: '  rpc-spaced  ', content: [{ type: 'text', text: long }] }],
  });
  assert.ok(view !== null);
  assert.equal(view!.items[0].id, 'msg-spaced');
  assert.equal(view!.items[0].rpcId, 'rpc-spaced');
  assert.equal(view!.items[0].text.length, QUEUE_TEXT_MAX_CHARS);
});

test('P2-04e: queueItemPreview collapses whitespace, ellipsizes and handles empty text', () => {
  assert.equal(queueItemPreview('  第一行\n\n第二行\t 第三行 '), '第一行 第二行 第三行');
  assert.equal(queueItemPreview(''), '（无文本）');
  assert.equal(queueItemPreview(' \n\t '), '（无文本）');
  const long: string = '字'.repeat(80);
  const preview: string = queueItemPreview(long);
  assert.equal(preview.length, QUEUE_PREVIEW_MAX_CHARS);
  assert.ok(preview.endsWith('…'));
  assert.equal(queueItemPreview('abcdefghijklmnopqrst', 8), 'abcdefg…');
});

test('P2-04e: placement labels and accessibility text are explicit', () => {
  assert.equal(queuePlacementLabel('queued'), '排队中');
  assert.equal(queuePlacementLabel('steering'), '注入当前轮');
  assert.equal(queuePlacementLabel('context'), '待处理');
  assert.equal(queuePlacementLabel(''), '待处理');
  assert.equal(queueItemAccessibilityText(item({ text: '两条消息\n第二行' })), '排队中：两条消息 第二行');
});

test('P2-04e: count summary never hides non-message context silently', () => {
  const items: ComposerQueueItem[] = [item()];
  assert.equal(queueCountText([], 0), '无待处理队列');
  assert.equal(queueCountText([], 2), '无待处理消息（另有 2 项非消息上下文）');
  assert.equal(queueCountText(items, 0), '待处理队列 · 1 条');
  assert.equal(queueCountText(items, 1), '待处理队列 · 1 条（另有 1 项上下文）');
});

test('P2-04e: buildQueueRemoveArgs produces exact session/updateQueue remove request and rejects bad ids', () => {
  const args = buildQueueRemoveArgs(' session-abc ', ' msg-1 ');
  assert.equal(JSON.stringify(args), JSON.stringify({
    request: { sessionId: 'session-abc', itemId: 'msg-1', action: { kind: 'remove' } },
  }));
  assert.equal(buildQueueRemoveArgs('', 'msg-1'), null);
  assert.equal(buildQueueRemoveArgs('session-abc', ''), null);
  assert.equal(buildQueueRemoveArgs('session-abc', 'x'.repeat(161)), null);
  assert.equal(buildQueueRemoveArgs('x'.repeat(201), 'msg-1'), null);
});

test('P2-04e: buildQueueStateArgs produces the exact session/state request and rejects empty/overlong session ids', () => {
  assert.equal(JSON.stringify(buildQueueStateArgs(' session-abc ')), JSON.stringify({ request: { sessionId: 'session-abc' } }));
  assert.equal(buildQueueStateArgs(''), null);
  assert.equal(buildQueueStateArgs('   '), null);
  assert.equal(buildQueueStateArgs('x'.repeat(201)), null);
});

test('P2-04e: parseQueueRemoveAccepted only accepts {accepted:true}', () => {
  assert.equal(parseQueueRemoveAccepted({ accepted: true }), true);
  assert.equal(parseQueueRemoveAccepted({ accepted: 'true' }), false);
  assert.equal(parseQueueRemoveAccepted({ accepted: 1 }), false);
  assert.equal(parseQueueRemoveAccepted({}), false);
  assert.equal(parseQueueRemoveAccepted(null), false);
  assert.equal(parseQueueRemoveAccepted([]), false);
});

test('P2-04e: emptyComposerQueueState is an unknown/empty placeholder, not a parsed Host state', () => {
  assert.deepEqual(emptyComposerQueueState(), { known: false, running: false, items: [], otherCount: 0 });
});

test('P2-04e: empty valid queue while running is valid and yields zero items', () => {
  const view: ComposerQueueStateView | null = parseComposerQueueState({ running: true, queue: [] });
  assert.ok(view !== null);
  assert.equal(view!.known, true);
  assert.equal(view!.running, true);
  assert.equal(view!.items.length, 0);
  assert.equal(view!.otherCount, 0);
});

test('P2-04f: buildQueueSteerArgs produces the exact updateQueue steer request and rejects empty/overlong ids', () => {
  assert.equal(
    JSON.stringify(buildQueueSteerArgs(' session-abc ', ' msg-1 ')),
    JSON.stringify({ request: { sessionId: 'session-abc', itemId: 'msg-1', action: { kind: 'steer' } } }),
  );
  const steer = buildQueueSteerArgs('session-abc', 'msg-1');
  const remove = buildQueueRemoveArgs('session-abc', 'msg-1');
  assert.ok(steer !== null && remove !== null);
  assert.equal(steer!.request.action.kind, 'steer');
  assert.equal(remove!.request.action.kind, 'remove');
  assert.equal(JSON.stringify(steer!.request).includes('"remove"'), false);
  assert.equal(buildQueueSteerArgs('', 'msg-1'), null);
  assert.equal(buildQueueSteerArgs('session-abc', ''), null);
  assert.equal(buildQueueSteerArgs('session-abc', '   '), null);
  assert.equal(buildQueueSteerArgs('session-abc', 'x'.repeat(161)), null);
  assert.equal(buildQueueSteerArgs('x'.repeat(201), 'msg-1'), null);
});

test('P2-04f: parseQueueSteerAccepted only accepts {accepted:true}', () => {
  assert.equal(parseQueueSteerAccepted({ accepted: true }), true);
  assert.equal(parseQueueSteerAccepted({ accepted: 'true' }), false);
  assert.equal(parseQueueSteerAccepted({ accepted: 1 }), false);
  assert.equal(parseQueueSteerAccepted({ accepted: true, extra: 1 }), true);
  assert.equal(parseQueueSteerAccepted({}), false);
  assert.equal(parseQueueSteerAccepted(null), false);
  assert.equal(parseQueueSteerAccepted(undefined), false);
  assert.equal(parseQueueSteerAccepted([]), false);
});

test('P2-04f: canSteerQueueItem only offers steer for a running turn next-turn (queued) item', () => {
  assert.equal(canSteerQueueItem(item({ placement: 'queued' }), true), true);
  assert.equal(canSteerQueueItem(item({ placement: 'queued' }), false), false);
  assert.equal(canSteerQueueItem(item({ placement: 'steering' }), true), false);
  assert.equal(canSteerQueueItem(item({ placement: 'context' }), true), false);
  assert.equal(canSteerQueueItem(item({ placement: '' }), true), false);
  assert.equal(canSteerQueueItem(item({ placement: 'queued', id: '' }), true), true);
});

test('MF-2 D2: only ok + accepted:true confirms a queue removal; errors and malformed receipts never do', () => {
  assert.equal(queueRemoveReceiptConfirmsAccepted(true, { accepted: true }), true);
  assert.equal(queueRemoveReceiptConfirmsAccepted(true, { accepted: false }), false);
  assert.equal(queueRemoveReceiptConfirmsAccepted(true, { accepted: 'true' }), false);
  assert.equal(queueRemoveReceiptConfirmsAccepted(true, { accepted: 1 }), false);
  assert.equal(queueRemoveReceiptConfirmsAccepted(true, {}), false);
  assert.equal(queueRemoveReceiptConfirmsAccepted(true, null), false);
  assert.equal(queueRemoveReceiptConfirmsAccepted(true, undefined), false);
  assert.equal(queueRemoveReceiptConfirmsAccepted(true, []), false);
  assert.equal(queueRemoveReceiptConfirmsAccepted(false, { accepted: true }), false,
    'an error outcome is never a confirmed removal even if its value carries accepted:true');
  assert.equal(queueRemoveReceiptConfirmsAccepted(false, null), false);
});
