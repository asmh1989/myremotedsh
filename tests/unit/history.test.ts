import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractHistoryView,
  mergeOlderRecords,
  parseSessionEventsPage,
  planOlderPage,
} from '../../app/entry/src/main/ets/core/protocol/history.ts';
import type {
  SessionEventRecord,
  SessionEventsPage,
} from '../../app/entry/src/main/ets/core/protocol/history.ts';

function record(type: string, seq: number, data: Object | null, surface: string = '', extra: Object = {}): SessionEventRecord {
  return {
    type: type,
    seq: seq,
    time: 1797515798000 + seq,
    ignorable: false,
    isAppendSurface: surface === 'append',
    isReplacementSurface: surface === 'replace',
    data: data,
    ...extra,
  };
}

function rawEvent(type: string, seq: number, data: Object | null, extra: Object = {}): Object {
  return { type: 'event', event: { type: type, seq: seq, time: 1797515798000 + seq, data: data, ...extra } };
}

function userRecord(seq: number, text: string, sourceKind: string = 'user'): SessionEventRecord {
  return record('user/message', seq, {
    id: 'm-user-' + seq,
    role: 'user',
    content: [{ type: 'text', text: text }],
    source: { kind: sourceKind },
  }, 'append');
}

test('parseSessionEventsPage accepts the locked page shape and normalizes records', () => {
  const raw = {
    cursor: 4,
    records: [
      rawEvent('permission/preset', 0, { preset: 'read-only' }),
      rawEvent('user/message', 1, { id: 'u1', role: 'user', content: [{ type: 'text', text: 'hi' }], source: { kind: 'user' } }, { surfaceOp: 'append' }),
      rawEvent('turn/end', 2, { turn: 1, reason: { kind: 'completed' } }),
      rawEvent('approval/asked', 4, { id: 'a1' }, { ignorable: true }),
    ],
    hasMore: true,
  };
  const page = parseSessionEventsPage(raw);
  assert.ok(page);
  assert.equal(page!.cursor, 4);
  assert.equal(page!.hasMore, true);
  assert.equal(page!.records.length, 4);
  assert.equal(page!.records[1].isAppendSurface, true);
  assert.equal(page!.records[0].isAppendSurface, false);
  assert.equal(page!.records[3].ignorable, true);
  assert.equal(page!.records[2].type, 'turn/end');
});

test('parseSessionEventsPage rejects malformed pages instead of guessing', () => {
  assert.equal(parseSessionEventsPage(null), null);
  assert.ok(parseSessionEventsPage({ cursor: 1, records: [], hasMore: false } as Object)); // empty older page is structurally valid
  const good = (): Object => ({
    cursor: 1,
    hasMore: false,
    records: [
      rawEvent('a', 0, {}),
      rawEvent('b', 1, { x: 1 }),
    ],
  });
  assert.ok(parseSessionEventsPage(good()));

  // missing / wrong top-level fields
  assert.equal(parseSessionEventsPage({ records: [], hasMore: false } as Object), null);
  assert.equal(parseSessionEventsPage({ cursor: 0, records: [] } as Object), null);
  assert.equal(parseSessionEventsPage({ cursor: -2, records: [], hasMore: false } as Object), null);
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false } as Object), null);
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: 'false', records: [] } as Object), null);

  // seq must be non-negative safe integers and strictly ascending
  const badSeq = good() as { records: Object[] };
  badSeq.records = [rawEvent('a', 2, {}), rawEvent('b', 2, {})];
  assert.equal(parseSessionEventsPage(badSeq), null);
  badSeq.records = [rawEvent('a', 3, {}), rawEvent('b', 2, {})];
  assert.equal(parseSessionEventsPage(badSeq), null);
  badSeq.records = [rawEvent('a', -1, {})];
  assert.equal(parseSessionEventsPage(badSeq), null);
  badSeq.records = [rawEvent('a', 1.5, {})];
  assert.equal(parseSessionEventsPage(badSeq), null);

  // event envelope checks
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [{ type: 'item', event: { type: 'a', seq: 0, time: 1, data: {} } }] } as Object), null);
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [{ type: 'event' }] } as Object), null);
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('', 0, {})] } as Object), null);
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('a', 0, {})] } as Object)!.records[0].data !== undefined, true);

  // missing data is invalid; null data is valid (JSON null)
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [{ type: 'event', event: { type: 'a', seq: 0, time: 1 } }] } as Object), null);
  assert.ok(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('a', 0, null)] } as Object));

  // ignorable must be exactly true when present
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('a', 0, {}, { ignorable: false })] } as Object), null);
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('a', 0, {}, { ignorable: true })] } as Object) !== null, true);

  // surfaceOp: append allowed, well-formed replace allowed, anything else rejected
  assert.ok(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('a', 0, {}, { surfaceOp: 'append' })] } as Object));
  const replacePage = parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('a', 0, {}, { surfaceOp: { op: 'replace', startSeq: 0, endSeq: 1 } })] } as Object);
  assert.ok(replacePage);
  assert.equal(replacePage!.records[0].isReplacementSurface, true);
  assert.equal(replacePage!.records[0].isAppendSurface, false);
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('a', 0, {}, { surfaceOp: 'replace' })] } as Object), null);
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('a', 0, {}, { surfaceOp: { op: 'replace', startSeq: 0 } })] } as Object), null);

  // sourceEventSeqs must be numbers when present
  assert.equal(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('a', 0, {}, { sourceEventSeqs: ['x'] })] } as Object), null);
  assert.ok(parseSessionEventsPage({ cursor: 0, hasMore: false, records: [rawEvent('a', 0, {}, { sourceEventSeqs: [0] })] } as Object));
});

test('extractHistoryView filters context user messages and renders user/assistant/tool/error entries', () => {
  const records: SessionEventRecord[] = [
    record('permission/preset', 0, { preset: 'read-only' }),
    record('turn/start', 1, { turn: 1 }),
    userRecord(2, '第一问'),
    userRecord(3, 'runtime context injected', 'runtime-context'),
    record('assistant/message', 4, {
      turn: 1, step: 1, message: {
        id: 'a-1', role: 'assistant', content: [
          { type: 'reasoning', text: '思考一下' },
          { type: 'text', text: '第一答' },
          { type: 'tool-call', id: 'call-1', name: 'read_file', arguments: '{"path":"notes.txt"}' },
        ],
      },
    }, 'append'),
    record('tool/call', 5, { turn: 1, step: 1, callId: 'call-1', name: 'read_file', arguments: '{"path":"notes.txt"}' }),
    record('tool/result', 6, {
      turn: 1, step: 1, message: { id: 't-1', role: 'tool', toolCallId: 'call-1', content: [{ type: 'text', text: 'alpha-nonce-7f3a' }] },
    }),
    record('turn/end', 7, { turn: 1, reason: { kind: 'completed' } }),
    record('turn/start', 8, { turn: 2 }),
    userRecord(9, '第二问'),
    record('turn/end', 10, { turn: 2, reason: { kind: 'error', error: { message: 'provider down', code: 'E_PROVIDER' } } }),
  ];
  const view = extractHistoryView(records);
  assert.deepEqual(view.entries.map((e) => [e.seq, e.kind, e.speaker]), [
    [2, 'user', '你'],
    [4, 'reasoning', '思考'],
    [4, 'assistant', 'DSH'],
    [5, 'tool-call', '工具调用 · read_file'],
    [6, 'tool-result', '工具结果 · read_file'],
    [9, 'user', '你'],
    [10, 'error', '本轮失败'],
  ]);
  assert.equal(view.entries[0].text, '第一问');
  assert.equal(view.entries[2].text, '第一答');
  assert.equal(view.entries[3].text, '{"path":"notes.txt"}');
  assert.equal(view.entries[3].toolCallId, 'call-1');
  assert.equal(view.entries[4].text, 'alpha-nonce-7f3a');
  assert.equal(view.entries[4].toolCallId, 'call-1');
  assert.equal(view.entries[4].detail, '');
  assert.equal(view.entries[5].text, '第二问');
  assert.equal(view.entries[6].text, 'provider down');
  assert.equal(view.entries[6].detail, 'E_PROVIDER');
  // runtime-context user/message is not a bubble; setup/turn/start/completed are hidden
  assert.equal(view.counts.user, 2);
  assert.equal(view.counts.assistant, 1);
  assert.equal(view.counts.reasoning, 1);
  assert.equal(view.counts.toolCalls, 1);
  assert.equal(view.counts.toolResults, 1);
  assert.equal(view.counts.errors, 1);
  assert.equal(view.counts.hiddenEvents, 5);
  assert.equal(view.counts.events, records.length);
  assert.equal(view.counts.unknownBlocks, 0);
});

test('extractHistoryView degrades unknown blocks safely and reports tool errors', () => {
  const records: SessionEventRecord[] = [
    userRecord(0, '你好'),
    record('assistant/message', 1, {
      turn: 1, step: 1, message: {
        id: 'a-1', role: 'assistant', content: [
          { type: 'audio', text: 'zzz' },
          { type: 'text', text: '可显示' },
        ],
      },
    }, 'append'),
    record('tool/call', 2, { callId: 'c2', name: 'bash', arguments: '{"command":"ls"}' }),
    record('tool/result', 3, {
      message: { id: 't2', role: 'tool', toolCallId: 'c2', isError: true, content: [{ type: 'text', text: 'permission denied' }] },
      error: { name: 'ToolError', code: 'E_PERM', reason: 'denied' },
    }),
    record('mystery/event', 4, { anything: true }),
    record('turn/end', 5, { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } }),
    record('turn/end', 6, { turn: 2, reason: { kind: 'max-tokens' } }),
  ];
  const view = extractHistoryView(records);
  assert.deepEqual(view.entries.map((e) => [e.seq, e.kind]), [
    [0, 'user'],
    [1, 'unknown'],
    [1, 'assistant'],
    [2, 'tool-call'],
    [3, 'tool-result'],
    [5, 'notice'],
    [6, 'notice'],
  ]);
  assert.equal(view.entries[1].text, '[暂不支持的内容块：audio]');
  assert.equal(view.entries[1].tone, 'muted');
  assert.equal(view.entries[4].tone, 'error');
  assert.equal(view.entries[4].detail, 'isError · E_PERM');
  assert.equal(view.entries[4].text, 'permission denied');
  assert.equal(view.entries[5].detail, 'aborted');
  assert.equal(view.entries[6].detail, 'max-tokens');
  assert.equal(view.counts.unknownBlocks, 1);
  assert.equal(view.counts.errors, 0);
  assert.equal(view.counts.notices, 2);
  assert.equal(view.counts.hiddenEvents, 1); // only mystery/event is hidden
});

test('extractHistoryView handles replacement events and null data without throwing', () => {
  const records: SessionEventRecord[] = [
    record('user/message', 0, { content: [{ type: 'text', text: 'replaced' }], source: { kind: 'user' } }, 'replace'),
    record('turn/end', 1, null),
    record('tool/call', 2, null),
    record('tool/result', 3, null),
  ];
  const view = extractHistoryView(records);
  assert.equal(view.entries.length, 0);
  assert.equal(view.counts.hiddenEvents, 4);
});

test('planOlderPage stops on no-more, empty window, seq 0 or invalid page size', () => {
  const recs: SessionEventRecord[] = [record('a', 5, {}), record('b', 7, {})];
  assert.deepEqual(planOlderPage(9, recs, true, 6), { throughSeq: 9, beforeSeq: 5, maxMessages: 6 });
  assert.equal(planOlderPage(9, recs, false, 6), null);
  assert.equal(planOlderPage(9, [], true, 6), null);
  assert.equal(planOlderPage(9, [record('a', 0, {})], true, 6), null);
  assert.equal(planOlderPage(9, recs, true, 0), null);
  assert.equal(planOlderPage(-1, recs, true, 6), null);
});

test('mergeOlderRecords prepends a valid older page and rejects overlap/reorder', () => {
  const existing: SessionEventRecord[] = [record('c', 5, {}), record('d', 6, {})];
  const older: SessionEventRecord[] = [record('a', 2, {}), record('b', 3, {})];
  const ok = mergeOlderRecords(existing, older, 5);
  assert.equal(ok.ok, true);
  assert.equal(ok.added, 2);
  assert.deepEqual(ok.records.map((r) => r.seq), [2, 3, 5, 6]);

  const empty = mergeOlderRecords(existing, [], 5);
  assert.equal(empty.ok, true);
  assert.equal(empty.added, 0);
  assert.equal(empty.records, existing);

  const outOfRange = mergeOlderRecords(existing, [record('x', 5, {})], 5);
  assert.equal(outOfRange.ok, false);
  assert.equal(outOfRange.problem, 'older-page-seq-out-of-range');
  assert.equal(outOfRange.records, existing);

  const notAscending = mergeOlderRecords(existing, [record('x', 3, {}), record('y', 2, {})], 5);
  assert.equal(notAscending.ok, false);
  assert.equal(notAscending.problem, 'older-page-not-ascending');

  const overlap2 = mergeOlderRecords([record('c', 3, {})], [record('x', 2, {}), record('y', 3, {})], 4);
  assert.equal(overlap2.ok, false);
  assert.equal(overlap2.problem, 'older-page-overlaps-or-reorders');
});

/**
 * Contract §4.3 paginate() reference (append user/assistant count only, no
 * turnWindow) used to exercise the client loop: planOlderPage + mergeOlderRecords
 * must walk every page without duplicates or gaps.
 */
function serverPaginate(all: SessionEventRecord[], throughSeq: number, beforeSeq: number | null, maxMessages: number): SessionEventsPage {
  const end = Math.min(throughSeq + 1, beforeSeq === null ? throughSeq + 1 : beforeSeq);
  let cut = 0;
  let count = 0;
  for (let index = end - 1; index >= 0; index--) {
    const event = all[index];
    if ((event.type === 'user/message' || event.type === 'assistant/message') && event.isAppendSurface) {
      count += 1;
      if (count >= maxMessages) {
        cut = event.seq;
        break;
      }
    }
  }
  return { cursor: throughSeq, records: all.slice(cut, end), hasMore: cut > 0 };
}

test('client paging loop covers all events exactly once for every page size', () => {
  const all: SessionEventRecord[] = [];
  for (let i = 0; i < 5; i++) {
    all.push(record('turn/start', i * 4, { turn: i + 1 }));
    all.push(userRecord(i * 4 + 1, 'question ' + i));
    all.push(record('assistant/message', i * 4 + 2, {
      turn: i + 1, step: 1, message: { id: 'a' + i, role: 'assistant', content: [{ type: 'text', text: 'answer ' + i }] },
    }, 'append'));
    all.push(record('turn/end', i * 4 + 3, { turn: i + 1, reason: { kind: 'completed' } }));
  }
  const tailSeq = all[all.length - 1].seq;
  all.push(record('session/title', tailSeq + 1, { title: 't' }));
  const cursor = all[all.length - 1].seq;

  for (const pageSize of [1, 2, 3, 4, 5, 6, 9, 10, 11, 50]) {
    let page = serverPaginate(all, cursor, null, pageSize);
    let loaded: SessionEventRecord[] = page.records.slice();
    let hasMore = page.hasMore;
    let pages = 1;
    while (true) {
      const request = planOlderPage(page.cursor, loaded, hasMore, pageSize);
      if (request === null) break;
      const older = serverPaginate(all, request.throughSeq, request.beforeSeq, request.maxMessages);
      const merged = mergeOlderRecords(loaded, older.records, request.beforeSeq);
      assert.equal(merged.ok, true, 'pageSize=' + pageSize + ' problem=' + merged.problem);
      loaded = merged.records;
      hasMore = older.hasMore;
      page = older;
      pages += 1;
      assert.ok(pages < 100);
    }
    assert.deepEqual(loaded.map((r) => r.seq), all.map((r) => r.seq), 'pageSize=' + pageSize);
    assert.equal(new Set(loaded.map((r) => r.seq)).size, all.length);
    assert.equal(hasMore, false);
  }
});

test('client paging loop covers a 500-round / 1000-visible-message synthetic history exactly once', () => {
  const all: SessionEventRecord[] = [];
  for (let i = 0; i < 500; i++) {
    const turn = i + 1;
    all.push(record('turn/start', all.length, { turn }));
    all.push(record('step/start', all.length, { turn, step: 1 }));
    all.push(userRecord(all.length, 'P206 T5 synthetic question ' + turn));
    all.push(record('assistant/message', all.length, {
      turn, step: 1, stream: [], message: { id: 'a' + turn, role: 'assistant', content: [{ type: 'text', text: 'P206 T5 synthetic answer ' + turn }] },
    }, 'append'));
    all.push(record('step/end', all.length, { turn, step: 1 }));
    all.push(record('turn/end', all.length, { turn, reason: { kind: 'completed' } }));
  }
  all.push(record('session/title', all.length, { title: 'P206-T5', messageSeqs: [2] }));
  const cursor = all[all.length - 1].seq;
  const visible = all.filter((event) => event.type === 'user/message' || event.type === 'assistant/message');
  assert.equal(all.length, 3001);
  assert.equal(visible.length, 1000);

  for (const pageSize of [6, 30, 120]) {
    let page = serverPaginate(all, cursor, null, pageSize);
    let loaded: SessionEventRecord[] = page.records.slice();
    let hasMore = page.hasMore;
    let pages = 1;
    while (true) {
      const request = planOlderPage(page.cursor, loaded, hasMore, pageSize);
      if (request === null) break;
      const older = serverPaginate(all, request.throughSeq, request.beforeSeq, request.maxMessages);
      const merged = mergeOlderRecords(loaded, older.records, request.beforeSeq);
      assert.equal(merged.ok, true, 'pageSize=' + pageSize + ' problem=' + merged.problem);
      loaded = merged.records;
      hasMore = older.hasMore;
      page = older;
      pages += 1;
      assert.ok(pages < 1000, 'pageSize=' + pageSize);
    }
    assert.equal(loaded.length, all.length, 'pageSize=' + pageSize);
    assert.equal(new Set(loaded.map((r) => r.seq)).size, all.length, 'pageSize=' + pageSize);
    assert.deepEqual(loaded.map((r) => r.seq), all.map((r) => r.seq), 'pageSize=' + pageSize);
    assert.equal(hasMore, false);
  }
});
