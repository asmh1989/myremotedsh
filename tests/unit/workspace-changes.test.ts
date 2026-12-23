import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WORKSPACE_CHANGES_COLLAPSED_ROWS,
  addedCountLabel,
  buildWorkspaceChangeCards,
  deletedCountLabel,
  diffCoarseNote,
  diffHunkHeader,
  diffLineText,
  diffLineTone,
  diffNote,
  diffTitle,
  extractWorkspaceChangeEvents,
  formatChangeCount,
  isWorkspaceChangeCardVisible,
  mergeChangeCardsIntoItems,
  parseWorkspaceChangedFile,
  parseWorkspaceChangesSummary,
  parseWorkspaceDiffHunk,
  parseWorkspaceFileDiff,
  workspaceChangeSingleFile,
  workspaceChangeText,
  workspaceChangeTitle,
  workspaceChangedFileCount,
  workspaceChangesDiffPath,
  workspaceChangesSummaryPath,
  workspaceFileBasename,
} from '../../app/entry/src/main/ets/core/protocol/workspace-changes.ts';
import type {
  WorkspaceChangeCard,
  WorkspaceChangedFile,
  WorkspaceChangesSummary,
  WorkspaceFileDiff,
} from '../../app/entry/src/main/ets/core/protocol/workspace-changes.ts';
import {
  buildConversation,
  conversationPlainText,
  foldConversationProcesses,
  groupConversationItems,
  isProcessRowGroup,
} from '../../app/entry/src/main/ets/core/protocol/conversation.ts';
import type { ConversationItem } from '../../app/entry/src/main/ets/core/protocol/conversation.ts';
import { extractHistoryView } from '../../app/entry/src/main/ets/core/protocol/history.ts';
import type { HistoryEntry, SessionEventRecord } from '../../app/entry/src/main/ets/core/protocol/history.ts';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function rec(seq: number, type: string, data: Object | null, append: boolean = false): SessionEventRecord {
  return {
    type, seq, time: 1000 + seq, ignorable: false,
    isAppendSurface: append, isReplacementSurface: false, data,
  };
}

function userRecord(seq: number, text: string): SessionEventRecord {
  return rec(seq, 'user/message', { source: { kind: 'user' }, content: [{ type: 'text', text }] }, true);
}

function assistantRecord(seq: number, text: string): SessionEventRecord {
  return rec(seq, 'assistant/message', {
    message: { role: 'assistant', content: [{ type: 'text', text }] },
  }, true);
}

function toolCallRecord(seq: number, callId: string, name: string): SessionEventRecord {
  return rec(seq, 'tool/call', { turn: 1, step: 1, callId, name, arguments: '{}' });
}

function summaryOf(
  turn: number,
  files: WorkspaceChangedFile[],
  total: number,
  added: number,
  deleted: number,
): WorkspaceChangesSummary {
  return { turn, cwd: '/repo', files, total, added, deleted };
}

function readyCard(
  sessionId: string,
  seq: number,
  turn: number,
  summary: WorkspaceChangesSummary,
): WorkspaceChangeCard {
  return { sessionId, seq, turn, status: 'ready', summary };
}

function cardStatus(
  sessionId: string,
  seq: number,
  turn: number,
  status: 'loading' | 'error' | 'missing',
  error?: string,
): WorkspaceChangeCard {
  return error === undefined
    ? { sessionId, seq, turn, status }
    : { sessionId, seq, turn, status, error };
}

function changedKinds(items: ConversationItem[]): string[] {
  return items.map((item: ConversationItem) => item.kind);
}

// ---------------------------------------------------------------------------
// Summary / file / hunk / diff validation
// ---------------------------------------------------------------------------

test('workspace-changes: summary accepts the rc4 payload, normalizes files and drops extra fields', () => {
  const raw: Object = {
    turn: 2,
    cwd: 'D:/repo',
    files: [
      { path: 'src/a.ts', display: 'src/a.ts', added: 10, deleted: 2, extra: 'ignored' },
      { path: 'assets/pic.png', display: 'assets/pic.png', added: 0, deleted: 0, binary: true },
      { path: 'data/big.json', display: 'data/big.json', added: 0, deleted: 0, oversized: true },
    ],
    total: 5,
    added: 12,
    deleted: 3,
    snapshot: { before: 'aaa', after: 'bbb' },
  };
  const parsed = parseWorkspaceChangesSummary(raw);
  assert.ok(parsed);
  assert.deepEqual(parsed, {
    turn: 2,
    cwd: 'D:/repo',
    files: [
      { path: 'src/a.ts', display: 'src/a.ts', added: 10, deleted: 2 },
      { path: 'assets/pic.png', display: 'assets/pic.png', added: 0, deleted: 0, binary: true },
      { path: 'data/big.json', display: 'data/big.json', added: 0, deleted: 0, oversized: true },
    ],
    total: 5,
    added: 12,
    deleted: 3,
  });
  // Optional flags are omitted (not `false`) when the Host did not set them.
  assert.equal(Object.hasOwn(parsed!.files[0], 'binary'), false);
  assert.equal(Object.hasOwn(parsed!.files[0], 'oversized'), false);
  // The route omits the Host's snapshot ids; if one leaks in it is not modeled.
  assert.equal(Object.hasOwn(parsed as Object, 'snapshot'), false);
  // A turn that changed no file is a valid (empty) summary; the card stays hidden.
  assert.deepEqual(
    parseWorkspaceChangesSummary({ turn: 1, cwd: '', files: [], total: 0, added: 0, deleted: 0 }),
    { turn: 1, cwd: '', files: [], total: 0, added: 0, deleted: 0 },
  );
  // parseWorkspaceChangedFile is the same strict per-file guard.
  assert.deepEqual(parseWorkspaceChangedFile({ path: 'a.ts', display: 'a.ts', added: 0, deleted: 0 }),
    { path: 'a.ts', display: 'a.ts', added: 0, deleted: 0 });
});

test('workspace-changes: summary rejects missing, mistyped, negative and inconsistent values', () => {
  const valid: Record<string, unknown> = {
    turn: 1,
    cwd: '/w',
    files: [{ path: 'a.ts', display: 'a.ts', added: 1, deleted: 0 }],
    total: 1,
    added: 1,
    deleted: 0,
  };
  const patch = (changes: Record<string, unknown>): Object => Object.assign({}, valid, changes);
  const file = (changes: Record<string, unknown>): Object => Object.assign({}, valid.files![0] as Object, changes);

  assert.equal(parseWorkspaceChangesSummary(null), null);
  assert.equal(parseWorkspaceChangesSummary(undefined as unknown as Object), null);
  assert.equal(parseWorkspaceChangesSummary([] as unknown as Object), null);
  assert.equal(parseWorkspaceChangesSummary('summary' as unknown as Object), null);
  assert.equal(parseWorkspaceChangesSummary(7 as unknown as Object), null);

  for (const key of ['turn', 'cwd', 'files', 'total', 'added', 'deleted']) {
    const missing: Record<string, unknown> = Object.assign({}, valid);
    delete missing[key];
    assert.equal(parseWorkspaceChangesSummary(missing as Object), null, 'missing ' + key);
  }
  // turn: 1-based safe integer.
  for (const turn of [0, -1, 1.5, 2.0001, '1', null, true, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(parseWorkspaceChangesSummary(patch({ turn })), null, 'turn ' + String(turn));
  }
  // cwd: any string (including empty) is accepted; other types are not.
  for (const cwd of [7, null, false, [], {}]) {
    assert.equal(parseWorkspaceChangesSummary(patch({ cwd })), null, 'cwd ' + String(cwd));
  }
  assert.equal(parseWorkspaceChangesSummary(patch({ cwd: '' })) !== null, true);
  // Counts: non-negative safe integers only.
  for (const key of ['total', 'added', 'deleted']) {
    for (const value of [-1, -100, 0.5, '1', null, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      assert.equal(parseWorkspaceChangesSummary(patch({ [key]: value })), null, key + ' ' + String(value));
    }
  }
  assert.equal(parseWorkspaceChangesSummary(patch({ files: 'a.ts' })), null);
  assert.equal(parseWorkspaceChangesSummary(patch({ files: [null] })), null);
  // `files` is a capped prefix of `total`: it can never outnumber the total.
  assert.equal(parseWorkspaceChangesSummary(patch({ total: 0 })), null);
  assert.equal(parseWorkspaceChangesSummary(patch({ total: 1, files: [] })) !== null, true);

  // Per-file strictness.
  for (const bad of [
    file({ path: '' }),
    file({ path: 7 }),
    file({ display: '' }),
    file({ display: null }),
    file({ added: -1 }),
    file({ deleted: -2 }),
    file({ added: 0.5 }),
    file({ added: '2' }),
    file({ deleted: null }),
    file({ binary: false }),
    file({ binary: 1 }),
    file({ binary: 'true' }),
    file({ oversized: false }),
    file({ oversized: 'yes' }),
    file({ path: undefined }),
  ]) {
    assert.equal(parseWorkspaceChangedFile(bad), null, JSON.stringify(bad));
    assert.equal(parseWorkspaceChangesSummary(patch({ files: [bad] })), null, JSON.stringify(bad));
  }
  // Any malformed file rejects the whole summary (all-or-nothing, as rc4 `every`).
  assert.equal(parseWorkspaceChangesSummary(patch({
    files: [{ path: 'ok.ts', display: 'ok.ts', added: 1, deleted: 0 }, { path: 'bad.ts', display: 'bad.ts', added: -1, deleted: 0 }],
    total: 2,
  })), null);
});

test('workspace-changes: diff accepts text hunks plus binary/oversized refusals and normalizes them', () => {
  const text: Object = {
    kind: 'text',
    path: 'src/a.ts',
    display: 'src/a.ts',
    before: true,
    after: true,
    coarse: false,
    hunks: [
      { oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, lines: [' keep', '-old', '+new'], extra: 'x' },
      { oldStart: 9, oldLines: 0, newStart: 9, newLines: 1, lines: ['+appended'] },
    ],
    extra: true,
  };
  assert.deepEqual(parseWorkspaceFileDiff(text), {
    kind: 'text',
    path: 'src/a.ts',
    display: 'src/a.ts',
    before: true,
    after: true,
    coarse: false,
    hunks: [
      { oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, lines: [' keep', '-old', '+new'] },
      { oldStart: 9, oldLines: 0, newStart: 9, newLines: 1, lines: ['+appended'] },
    ],
  });
  // Every allowed line prefix: '+', '-', ' ', including marker-only lines.
  const prefixes: Object = {
    kind: 'text', path: 'p', display: 'p', before: true, after: true, coarse: true,
    hunks: [{ oldStart: 0, oldLines: 0, newStart: 0, newLines: 0, lines: ['+a', '-b', ' c', ' ', '+', '-'] }],
  };
  assert.deepEqual(parseWorkspaceFileDiff(prefixes),
    {
      kind: 'text', path: 'p', display: 'p', before: true, after: true, coarse: true,
      hunks: [{ oldStart: 0, oldLines: 0, newStart: 0, newLines: 0, lines: ['+a', '-b', ' c', ' ', '+', '-'] }],
    });
  // Created/deleted/unchanged text comparisons are all valid.
  assert.ok(parseWorkspaceFileDiff({ kind: 'text', path: 'new.ts', display: 'new.ts', before: false, after: true, coarse: false, hunks: [] }));
  assert.ok(parseWorkspaceFileDiff({ kind: 'text', path: 'old.ts', display: 'old.ts', before: true, after: false, coarse: false, hunks: [] }));
  assert.ok(parseWorkspaceFileDiff({ kind: 'text', path: 'same.ts', display: 'same.ts', before: true, after: true, coarse: false, hunks: [] }));

  // Refusals need only path/display; stray text fields are dropped.
  assert.deepEqual(
    parseWorkspaceFileDiff({ kind: 'binary', path: 'pic.png', display: 'pic.png', hunks: [], before: true }),
    { kind: 'binary', path: 'pic.png', display: 'pic.png' },
  );
  assert.deepEqual(
    parseWorkspaceFileDiff({ kind: 'oversized', path: 'big.json', display: 'big.json' }),
    { kind: 'oversized', path: 'big.json', display: 'big.json' },
  );
  assert.equal(parseWorkspaceFileDiff(null), null);
});

test('workspace-changes: diff rejects malformed kinds, text fields, hunk coordinates and line prefixes', () => {
  const hunk = (changes: Record<string, unknown>): Object =>
    Object.assign({ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['+x'] }, changes);
  const text = (changes: Record<string, unknown> = {}, hunkOverride?: Object): Object => {
    const base: Record<string, unknown> = {
      kind: 'text', path: 'a.ts', display: 'a.ts', before: true, after: true, coarse: false, hunks: [hunkOverride ?? hunk({})],
    };
    return Object.assign(base, changes);
  };

  for (const bad of [
    null,
    undefined,
    [],
    'diff',
    { kind: 'binary', path: '', display: 'a' },
    { kind: 'binary', path: 'a', display: '' },
    { kind: 'binary', path: 'a' },
    { kind: 'binary', display: 'a' },
    { kind: 'oversized', path: 7, display: 'a' },
    { kind: 'text', path: '', display: 'a', before: true, after: true, coarse: false, hunks: [] },
    { kind: 'text', path: 'a', display: '', before: true, after: true, coarse: false, hunks: [] },
    { kind: 'unknown', path: 'a', display: 'a' },
    { path: 'a', display: 'a', before: true, after: true, coarse: false, hunks: [] },
  ]) {
    assert.equal(parseWorkspaceFileDiff(bad as Object), null, JSON.stringify(bad));
  }
  for (const key of ['before', 'after', 'coarse', 'hunks']) {
    const missing: Record<string, unknown> = {
      kind: 'text', path: 'a', display: 'a', before: true, after: true, coarse: false, hunks: [],
    };
    delete missing[key];
    assert.equal(parseWorkspaceFileDiff(missing as Object), null, 'missing ' + key);
  }
  for (const bad of [{ before: 1 }, { before: 'true' }, { after: null }, { after: 0 }, { coarse: 'false' }, { coarse: 1 }, { hunks: null }, { hunks: {} }]) {
    assert.equal(parseWorkspaceFileDiff(text(bad)), null, JSON.stringify(bad));
  }

  // Hunk coordinate / body strictness.
  for (const bad of [
    hunk({ oldStart: -1 }),
    hunk({ oldLines: -1 }),
    hunk({ newStart: -1 }),
    hunk({ newLines: -1 }),
    hunk({ oldStart: 0.5 }),
    hunk({ newLines: 1.2 }),
    hunk({ oldStart: '1' }),
    hunk({ newLines: null }),
    hunk({ lines: null }),
    hunk({ lines: 'x' }),
    hunk({ lines: [1] }),
    hunk({ lines: [null] }),
    hunk({ lines: ['no prefix'] }),
    hunk({ lines: [''] }),
    hunk({ lines: ['@@ -1 +1 @@'] }),
    hunk({ lines: ['\\ No newline at end of file'] }),
    hunk({ lines: ['\tindented'] }),
    hunk({ lines: ['+ok', 'bad'] }),
    hunk({ lines: ['+ok', ''] }),
    { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1 },
    { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: null },
  ]) {
    assert.equal(parseWorkspaceDiffHunk(bad), null, JSON.stringify(bad));
    assert.equal(parseWorkspaceFileDiff(text({}, bad)), null, JSON.stringify(bad));
  }
  assert.equal(parseWorkspaceDiffHunk(null), null);
  // A well-formed first hunk does not rescue a malformed second hunk.
  assert.equal(parseWorkspaceFileDiff(text({ hunks: [hunk({}), hunk({ lines: ['+ok', 'missing prefix'] })] })), null);
});

// ---------------------------------------------------------------------------
// `workspace/changes` event extraction and card construction
// ---------------------------------------------------------------------------

test('workspace-changes: events keep only the latest valid announcement per turn in seq order', () => {
  const records: SessionEventRecord[] = [
    userRecord(1, 'edit a.ts'),
    rec(2, 'turn/start', { turn: 1 }),
    assistantRecord(3, 'working'),
    rec(5, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
    rec(6, 'workspace/changes', { turn: 1 }), // interim
    rec(8, 'workspace/changes', { turn: 1 }), // final announcement of turn 1
    userRecord(9, 'again'),
    assistantRecord(10, 'done'),
    rec(11, 'workspace/changes', { turn: 2 }),
    rec(12, 'workspace/changes', { turn: 0 }), // invalid: ignored, never guessed
    rec(13, 'workspace/changes', { turn: '2' }), // invalid: string
    rec(14, 'workspace/changes', null), // invalid: no payload
    rec(15, 'workspace/changes', { turn: 2 }), // later valid event for turn 2
    rec(16, 'workspace/changes', { turn: 4 }),
    rec(17, 'workspace/changes', [1]), // invalid: payload is not a record
    rec(18, 'turn/end', { turn: 2, reason: { kind: 'completed' } }),
  ];
  assert.deepEqual(extractWorkspaceChangeEvents(records), [
    { seq: 8, turn: 1 },
    { seq: 15, turn: 2 },
    { seq: 16, turn: 4 },
  ]);
  // `workspace/changes` events are control events to the history view: never
  // rendered as entries, only counted as hidden.
  const history = extractHistoryView(records);
  assert.equal(history.entries.some((entry: HistoryEntry) => entry.kind === 'changes'), false);
  assert.equal(history.counts.events, records.length);
  assert.ok(history.counts.hiddenEvents >= 5);
  // No announcements -> no cards; unrelated events are ignored.
  assert.deepEqual(extractWorkspaceChangeEvents([]), []);
  assert.deepEqual(extractWorkspaceChangeEvents([userRecord(1, 'hi'), assistantRecord(2, 'hello')]), []);
  // Out-of-order input still resolves the highest seq per turn and sorts by seq.
  assert.deepEqual(extractWorkspaceChangeEvents([
    rec(30, 'workspace/changes', { turn: 3 }),
    rec(10, 'workspace/changes', { turn: 2 }),
    rec(20, 'workspace/changes', { turn: 2 }),
    rec(40, 'turn/end', { turn: 3, reason: { kind: 'completed' } }),
  ]), [{ seq: 20, turn: 2 }, { seq: 30, turn: 3 }]);
  // buildWorkspaceChangeCards starts every extracted event as `loading`.
  assert.deepEqual(buildWorkspaceChangeCards('sess-1', records), [
    { sessionId: 'sess-1', seq: 8, turn: 1, status: 'loading' },
    { sessionId: 'sess-1', seq: 15, turn: 2, status: 'loading' },
    { sessionId: 'sess-1', seq: 16, turn: 4, status: 'loading' },
  ]);
});

// ---------------------------------------------------------------------------
// HTTP coordinate paths
// ---------------------------------------------------------------------------

test('workspace-changes: summary/diff paths percent-encode the Session id and validate coordinates', () => {
  const special = 'sess/1 & x=2+3? #4%';
  const summaryPath = workspaceChangesSummaryPath(special, 17);
  assert.equal(summaryPath,
    '/api/changes.summary?sessionId=sess%2F1%20%26%20x%3D2%2B3%3F%20%234%25&seq=17');
  const parsedSummary = new URL('https://host.example' + summaryPath);
  assert.equal(parsedSummary.pathname, '/api/changes.summary');
  assert.equal(parsedSummary.searchParams.get('sessionId'), special);
  assert.equal(parsedSummary.searchParams.get('seq'), '17');
  assert.deepEqual(parsedSummary.searchParams.getAll('sessionId'), [special]);
  assert.equal(parsedSummary.searchParams.has('index'), false);

  assert.equal(workspaceChangesDiffPath('a&b=c', 5, 2),
    '/api/changes.diff?sessionId=a%26b%3Dc&seq=5&index=2');
  const parsedDiff = new URL('https://host.example' + workspaceChangesDiffPath(special, 0, 3));
  assert.equal(parsedDiff.pathname, '/api/changes.diff');
  assert.deepEqual(parsedDiff.searchParams.getAll('sessionId'), [special]);
  assert.equal(parsedDiff.searchParams.get('seq'), '0');
  assert.equal(parsedDiff.searchParams.get('index'), '3');
  assert.deepEqual(parsedDiff.searchParams.getAll('index'), ['3']);

  // Any Session id round-trips through URLSearchParams (the Host's parser).
  for (const sessionId of ['plain-id_123', '会话-A', "a'b(c)!*~", '100%', 'a b+c&d=e#f', 'slash/and\\backslash']) {
    const fromSummary = new URL('https://h' + workspaceChangesSummaryPath(sessionId, 4)).searchParams;
    assert.equal(fromSummary.get('sessionId'), sessionId, sessionId);
    assert.equal(fromSummary.get('seq'), '4', sessionId);
    const fromDiff = new URL('https://h' + workspaceChangesDiffPath(sessionId, 4, 1)).searchParams;
    assert.equal(fromDiff.get('sessionId'), sessionId, sessionId);
    assert.equal(fromDiff.get('seq'), '4', sessionId);
    assert.equal(fromDiff.get('index'), '1', sessionId);
  }

  // Valid zero coordinates; invalid coordinates produce '' (never fetched).
  assert.equal(workspaceChangesSummaryPath('s', 0), '/api/changes.summary?sessionId=s&seq=0');
  assert.equal(workspaceChangesDiffPath('s', 0, 0), '/api/changes.diff?sessionId=s&seq=0&index=0');
  assert.equal(workspaceChangesSummaryPath('', 1), '');
  assert.equal(workspaceChangesDiffPath('', 1, 0), '');
  // A non-string Session id is refused as well (runtime guard for untyped callers).
  assert.equal(workspaceChangesSummaryPath(7 as unknown as string, 1), '');
  assert.equal(workspaceChangesDiffPath(7 as unknown as string, 1, 0), '');
  for (const seq of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(workspaceChangesSummaryPath('s', seq), '', 'seq ' + String(seq));
    assert.equal(workspaceChangesDiffPath('s', seq, 0), '', 'seq ' + String(seq));
  }
  for (const index of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(workspaceChangesDiffPath('s', 1, index), '', 'index ' + String(index));
  }
});

// ---------------------------------------------------------------------------
// Conversation merge
// ---------------------------------------------------------------------------

const SUMMARY_ONE: WorkspaceChangesSummary = summaryOf(
  1,
  [{ path: 'src/a.ts', display: 'src/a.ts', added: 3, deleted: 1 }],
  1, 3, 1,
);

const SUMMARY_TWO: WorkspaceChangesSummary = summaryOf(
  2,
  [
    { path: 'b.ts', display: 'b.ts', added: 2, deleted: 0 },
    { path: 'c.png', display: 'c.png', added: 0, deleted: 0, binary: true },
  ],
  2, 2, 0,
);

/** Two completed turns: items at seq 1,3,4,6,9,11; events at seq 8 (turn 1) and 12 (turn 2). */
function conversationWindow(): SessionEventRecord[] {
  return [
    userRecord(1, '改一下 a.ts'),
    rec(2, 'turn/start', { turn: 1 }),
    assistantRecord(3, '好的'),
    rec(4, 'tool/call', { turn: 1, step: 1, callId: 'c1', name: 'edit', arguments: '{}' }),
    rec(5, 'tool/result', {
      turn: 1, step: 1,
      message: { toolCallId: 'c1', isError: false, content: [{ type: 'text', text: 'ok' }] },
    }),
    assistantRecord(6, '改完了'),
    rec(7, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
    rec(8, 'workspace/changes', { turn: 1 }),
    userRecord(9, '再看看 b.ts'),
    rec(10, 'turn/start', { turn: 2 }),
    assistantRecord(11, '好'),
    rec(12, 'workspace/changes', { turn: 2 }),
  ];
}

test('workspace-changes: cards are inserted after their turn in seq order without touching counts', () => {
  const records = conversationWindow();
  const model = buildConversation(extractHistoryView(records).entries);
  assert.deepEqual(changedKinds(model.items), ['user', 'assistant', 'tool', 'assistant', 'user', 'assistant']);
  assert.equal(model.userCount, 2);
  assert.equal(model.assistantCount, 3);
  assert.equal(model.toolCount, 1);

  const card1 = readyCard('s1', 8, 1, SUMMARY_ONE);
  const card2 = readyCard('s1', 12, 2, SUMMARY_TWO);
  // Input order must not matter: the merge sorts by seq.
  const merged = mergeChangeCardsIntoItems(model.items, [card2, card1]);
  assert.deepEqual(changedKinds(merged), [
    'user', 'assistant', 'tool', 'assistant', 'changes', 'user', 'assistant', 'changes',
  ]);
  assert.deepEqual(merged.map((item: ConversationItem) => item.seq), [1, 3, 4, 6, 8, 9, 11, 12]);

  const first = merged[4];
  assert.equal(first.key, 'changes-8-ready');
  assert.equal(first.kind, 'changes');
  assert.equal(first.seq, 8);
  assert.equal(first.endSeq, 8);
  assert.equal(first.title, '已编辑 a.ts');
  assert.equal(first.text, 'src/a.ts  +3 -1');
  assert.equal(first.tone, 'changes');
  assert.equal(first.detail, '');
  assert.equal(first.streaming, false);
  assert.equal(first.tool, null);
  assert.equal(first.changes, card1);

  const second = merged[7];
  assert.equal(second.key, 'changes-12-ready');
  assert.equal(second.title, '已编辑 2 个文件');
  assert.equal(second.text, 'b.ts  +2 -0\nc.png  （二进制）');
  assert.equal(second.changes, card2);

  // The model counts are unchanged and the merge never mutates its inputs.
  assert.equal(model.userCount, 2);
  assert.equal(model.assistantCount, 3);
  assert.equal(model.toolCount, 1);
  assert.equal(model.items.length, 6);
  assert.equal(model.items.some((item: ConversationItem) => item.kind === 'changes'), false);
  assert.equal(merged.length, 8);
  assert.deepEqual(card1, readyCard('s1', 8, 1, SUMMARY_ONE));

  // Re-merging already-merged items is idempotent (previous changes rows are replaced).
  assert.deepEqual(mergeChangeCardsIntoItems(merged, [card2, card1]), merged);

  // Copy-all text keeps the card heading and file lines.
  const plain = conversationPlainText({ ...model, items: merged });
  assert.match(plain, /### 已编辑 a\.ts\n\nsrc\/a\.ts {2}\+3 -1/);
  assert.match(plain, /### 已编辑 2 个文件\n\nb\.ts {2}\+2 -0\nc\.png {2}（二进制）/);
});

test('workspace-changes: missing/empty cards are hidden while loading/error cards render in place', () => {
  const model = buildConversation(extractHistoryView(conversationWindow()).entries);

  const missing = mergeChangeCardsIntoItems(model.items, [
    cardStatus('s1', 8, 1, 'missing'),
    cardStatus('s1', 12, 2, 'missing'),
  ]);
  assert.equal(missing.length, model.items.length);
  assert.equal(missing.some((item: ConversationItem) => item.kind === 'changes'), false);

  const emptyReady = readyCard('s1', 8, 1, summaryOf(1, [], 0, 0, 0));
  assert.equal(mergeChangeCardsIntoItems(model.items, [emptyReady]).some((item: ConversationItem) => item.kind === 'changes'), false);

  // `ready` without a parsed summary is not visible either.
  const readyNoSummary: WorkspaceChangeCard = { sessionId: 's1', seq: 8, turn: 1, status: 'ready' };
  assert.equal(mergeChangeCardsIntoItems(model.items, [readyNoSummary]).some((item: ConversationItem) => item.kind === 'changes'), false);

  const loading = cardStatus('s1', 8, 1, 'loading');
  const failed = cardStatus('s1', 12, 2, 'error', '  HTTP 503  ');
  const withStates = mergeChangeCardsIntoItems(model.items, [loading, failed]);
  const rows = withStates.filter((item: ConversationItem) => item.kind === 'changes');
  assert.deepEqual(rows.map((item: ConversationItem) => [item.seq, item.key, item.title]), [
    [8, 'changes-8-loading', '正在读取本轮改动…'],
    [12, 'changes-12-error', '无法读取本轮改动'],
  ]);
  assert.equal(rows[0].text, '正在读取本轮改动…');
  assert.equal(rows[0].changes, loading);
  assert.equal(rows[1].text, '无法读取本轮改动：HTTP 503');
  assert.equal(rows[1].detail, '  HTTP 503  ');
  assert.equal(rows[1].changes, failed);
  assert.deepEqual(changedKinds(withStates), [
    'user', 'assistant', 'tool', 'assistant', 'changes', 'user', 'assistant', 'changes',
  ]);

  // Error without a detail still shows the retryable title and text.
  const bareError = mergeChangeCardsIntoItems(model.items, [cardStatus('s1', 8, 1, 'error')]);
  const bareRow = bareError.find((item: ConversationItem) => item.kind === 'changes')!;
  assert.equal(bareRow.text, '无法读取本轮改动');
  assert.equal(bareRow.detail, '');
});

test('workspace-changes: a later card for the same turn replaces the earlier one; same seq keeps the last state', () => {
  const model = buildConversation(extractHistoryView(conversationWindow()).entries);
  const card1 = readyCard('s1', 8, 1, SUMMARY_ONE);

  // Turn 1 has an old ready card (seq 8) and a newer missing announcement (seq 12):
  // the latest event wins, and 404/invalid summary leaves no card for the turn.
  const superseded = mergeChangeCardsIntoItems(model.items, [
    card1,
    { ...card1, seq: 12, status: 'missing' } as WorkspaceChangeCard,
  ]);
  assert.equal(superseded.some((item: ConversationItem) => item.kind === 'changes'), false);

  // Reverse input order gives the same answer: highest seq wins regardless of order.
  const supersededReversed = mergeChangeCardsIntoItems(model.items, [
    { ...card1, seq: 12, status: 'missing' } as WorkspaceChangeCard,
    card1,
  ]);
  assert.equal(supersededReversed.some((item: ConversationItem) => item.kind === 'changes'), false);

  // An earlier missing card followed by a later ready announcement shows the ready card at the later seq.
  const revived = mergeChangeCardsIntoItems(model.items, [
    { ...card1, status: 'missing' } as WorkspaceChangeCard,
    { ...card1, seq: 12, status: 'ready' } as WorkspaceChangeCard,
  ]);
  const revivedRows = revived.filter((item: ConversationItem) => item.kind === 'changes');
  assert.deepEqual(revivedRows.map((item: ConversationItem) => [item.seq, item.key]), [[12, 'changes-12-ready']]);

  // Same seq: the last entry in `cards` is the freshest state (loading -> ready / error).
  const loading = cardStatus('s1', 8, 1, 'loading');
  const refreshed = mergeChangeCardsIntoItems(model.items, [loading, card1]);
  const refreshedRows = refreshed.filter((item: ConversationItem) => item.kind === 'changes');
  assert.deepEqual(refreshedRows.map((item: ConversationItem) => [item.seq, item.key]), [[8, 'changes-8-ready']]);
  assert.equal(refreshedRows[0].changes, card1);
  const stale = mergeChangeCardsIntoItems(model.items, [card1, loading]);
  assert.deepEqual(stale.filter((item: ConversationItem) => item.kind === 'changes').map((item: ConversationItem) => item.key),
    ['changes-8-loading']);

  // A card older than every item is inserted at the front; no items are lost.
  const early = cardStatus('s1', 0, 9, 'loading');
  const earlyMerged = mergeChangeCardsIntoItems(model.items, [early]);
  assert.equal(earlyMerged[0].kind, 'changes');
  assert.equal(earlyMerged[0].seq, 0);
  assert.equal(earlyMerged.length, model.items.length + 1);
  assert.deepEqual(earlyMerged.slice(1).map((item: ConversationItem) => item.key),
    model.items.map((item: ConversationItem) => item.key));
});

// ---------------------------------------------------------------------------
// Conversation compatibility: grouping and process folds treat `changes` as a plain row
// ---------------------------------------------------------------------------

test('workspace-changes: a changes row breaks same-name tool runs and is its own group', () => {
  const records: SessionEventRecord[] = [
    toolCallRecord(1, 'a', 'read'),
    toolCallRecord(2, 'b', 'read'),
    rec(3, 'workspace/changes', { turn: 1 }),
    toolCallRecord(4, 'c', 'read'),
  ];
  const model = buildConversation(extractHistoryView(records).entries);
  assert.deepEqual(changedKinds(model.items), ['tool', 'tool', 'tool']);
  // Baseline: three same-name tools fold into one group.
  const baseline = groupConversationItems(model.items);
  assert.equal(baseline.length, 1);
  assert.equal(baseline[0].count, 3);

  const card = cardStatus('s1', 3, 1, 'loading');
  const merged = mergeChangeCardsIntoItems(model.items, [card]);
  assert.deepEqual(changedKinds(merged), ['tool', 'tool', 'changes', 'tool']);

  const groups = groupConversationItems(merged);
  assert.deepEqual(groups.map((group) => group.count), [2, 1, 1]);
  assert.equal(groups[0].items.length, 2);
  assert.equal(groups[1].key, merged[2].key);
  assert.equal(groups[1].name, '');
  assert.equal(groups[1].summary, '');
  assert.equal(groups[1].items.length, 1);
  assert.equal(groups[1].items[0].kind, 'changes');
  assert.equal(groups[1].items[0].changes, card);
  assert.equal(groups[2].items[0].kind, 'tool');
  assert.equal(groups[1].items.some((item: ConversationItem) => item.kind === 'tool'), false);

  // A trailing changes row is never swallowed into the preceding tool run.
  const trailing = mergeChangeCardsIntoItems(model.items, [cardStatus('s1', 9, 1, 'loading')]);
  const trailingGroups = groupConversationItems(trailing);
  assert.deepEqual(trailingGroups.map((group) => group.count), [3, 1]);
  assert.equal(trailingGroups[1].items[0].kind, 'changes');
  assert.equal(trailingGroups[1].key, trailing[3].key);
});

test('workspace-changes: a changes row splits the turn process fold and stays a standalone non-process row', () => {
  const toolRecords: SessionEventRecord[] = [
    toolCallRecord(1, 'a', 'read'),
    toolCallRecord(2, 'b', 'edit'),
    rec(3, 'workspace/changes', { turn: 1 }),
    toolCallRecord(4, 'c', 'pwsh'),
    toolCallRecord(5, 'd', 'read'),
  ];
  const model = buildConversation(extractHistoryView(toolRecords).entries);
  // Baseline: all four tools (different names) are one process run.
  const baseline = foldConversationProcesses(model.items);
  assert.equal(baseline.length, 1);
  assert.equal(isProcessRowGroup(baseline[0]), true);
  assert.equal(baseline[0].items.length, 4);

  const card = cardStatus('s1', 3, 1, 'loading');
  const merged = mergeChangeCardsIntoItems(model.items, [card]);
  assert.deepEqual(changedKinds(merged), ['tool', 'tool', 'changes', 'tool', 'tool']);
  const rows = foldConversationProcesses(merged);
  assert.deepEqual(rows.map((row) => isProcessRowGroup(row)), [true, false, true]);
  assert.equal(rows[0].items.length, 2);
  assert.equal(rows[0].items.some((item: ConversationItem) => item.kind === 'changes'), false);
  assert.equal(rows[1].key, merged[2].key);
  assert.equal(rows[1].count, 1);
  assert.equal(rows[1].summary, '');
  assert.equal(rows[1].items.length, 1);
  assert.equal(rows[1].items[0].kind, 'changes');
  assert.equal(rows[1].items[0].changes, card);
  assert.equal(rows[2].items.length, 2);
  assert.equal(rows[2].items.some((item: ConversationItem) => item.kind === 'changes'), false);

  // Reasoning rows on both sides of the card are not folded across it.
  const reasoningEntries: HistoryEntry[] = [
    { seq: 1, endSeq: 1, kind: 'reasoning', speaker: '思考', text: 'r1', detail: '', tone: 'muted' },
    { seq: 2, endSeq: 2, kind: 'tool-call', speaker: '工具调用 · read', text: 'a', detail: 'c1', tone: 'tool', toolCallId: 'c1' },
    { seq: 4, endSeq: 4, kind: 'reasoning', speaker: '思考', text: 'r2', detail: '', tone: 'muted' },
    { seq: 5, endSeq: 5, kind: 'tool-call', speaker: '工具调用 · read', text: 'b', detail: 'c2', tone: 'tool', toolCallId: 'c2' },
  ];
  const reasoningModel = buildConversation(reasoningEntries);
  // Baseline: one four-step process run (reasoning + tool + reasoning + tool).
  const reasoningBaseline = foldConversationProcesses(reasoningModel.items);
  assert.equal(reasoningBaseline.length, 1);
  assert.equal(reasoningBaseline[0].items.length, 4);

  const withCard = mergeChangeCardsIntoItems(reasoningModel.items, [card]); // card seq 3 sits between tool@2 and reasoning@4
  assert.deepEqual(changedKinds(withCard), ['reasoning', 'tool', 'changes', 'reasoning', 'tool']);
  const fold = foldConversationProcesses(withCard);
  assert.deepEqual(fold.map((row) => isProcessRowGroup(row)), [true, false, true]);
  assert.deepEqual(fold.map((row) => row.items.length), [2, 1, 2]);
  assert.equal(fold[1].key, withCard[2].key);
  assert.equal(fold[1].items[0].kind, 'changes');
  assert.equal(fold[1].items[0].changes, card);
  assert.ok(fold[0].items.every((item: ConversationItem) => item.kind === 'reasoning' || item.kind === 'tool'));
  assert.ok(fold[2].items.every((item: ConversationItem) => item.kind === 'reasoning' || item.kind === 'tool'));

  // A trailing changes row is a standalone row after the folded process.
  const trailing = mergeChangeCardsIntoItems(reasoningModel.items, [cardStatus('s1', 9, 1, 'loading')]);
  const trailingFold = foldConversationProcesses(trailing);
  assert.deepEqual(trailingFold.map((row) => isProcessRowGroup(row)), [true, false]);
  assert.equal(trailingFold[1].items[0].kind, 'changes');
  assert.equal(trailingFold[1].key, trailing[trailing.length - 1].key);
});

// ---------------------------------------------------------------------------
// Card / diff display helpers
// ---------------------------------------------------------------------------

test('workspace-changes: title, visibility, single-file and text helpers match the rc4 card copy', () => {
  assert.equal(WORKSPACE_CHANGES_COLLAPSED_ROWS, 4);
  const card1 = readyCard('s1', 8, 1, SUMMARY_ONE);
  const card2 = readyCard('s1', 12, 2, SUMMARY_TWO);

  assert.equal(workspaceChangeTitle(card1), '已编辑 a.ts');
  assert.equal(workspaceChangeTitle(card2), '已编辑 2 个文件');
  assert.equal(workspaceChangeTitle(cardStatus('s1', 8, 1, 'loading')), '正在读取本轮改动…');
  assert.equal(workspaceChangeTitle(cardStatus('s1', 8, 1, 'error', 'boom')), '无法读取本轮改动');
  assert.equal(workspaceChangeTitle(cardStatus('s1', 8, 1, 'missing')), '');
  assert.equal(workspaceChangeTitle(null), '');
  assert.equal(workspaceChangeTitle({ sessionId: 's1', seq: 8, turn: 1, status: 'ready' }), '');

  assert.equal(workspaceChangeSingleFile(SUMMARY_ONE)?.path, 'src/a.ts');
  assert.equal(workspaceChangeSingleFile(SUMMARY_TWO), null);
  // One listed file without total === 1 is not the single-file layout.
  assert.equal(workspaceChangeSingleFile(summaryOf(1, SUMMARY_ONE.files, 3, 3, 1)), null);
  assert.equal(workspaceChangeSingleFile(null), null);
  assert.equal(workspaceChangedFileCount(SUMMARY_TWO), 2);
  assert.equal(workspaceChangedFileCount({ turn: 1, cwd: '', files: SUMMARY_ONE.files, total: 7, added: 3, deleted: 1 }), 7);

  assert.equal(isWorkspaceChangeCardVisible(card1), true);
  assert.equal(isWorkspaceChangeCardVisible(card2), true);
  assert.equal(isWorkspaceChangeCardVisible(cardStatus('s1', 8, 1, 'loading')), true);
  assert.equal(isWorkspaceChangeCardVisible(cardStatus('s1', 8, 1, 'error')), true);
  assert.equal(isWorkspaceChangeCardVisible(cardStatus('s1', 8, 1, 'missing')), false);
  assert.equal(isWorkspaceChangeCardVisible(readyCard('s1', 8, 1, summaryOf(1, [], 0, 0, 0))), false);
  assert.equal(isWorkspaceChangeCardVisible(null), false);

  assert.equal(workspaceChangeText(card1), 'src/a.ts  +3 -1');
  assert.equal(workspaceChangeText(card2), 'b.ts  +2 -0\nc.png  （二进制）');
  assert.equal(workspaceChangeText(cardStatus('s1', 8, 1, 'loading')), '正在读取本轮改动…');
  assert.equal(workspaceChangeText(cardStatus('s1', 8, 1, 'error', 'boom')), '无法读取本轮改动：boom');
  assert.equal(workspaceChangeText(cardStatus('s1', 8, 1, 'error')), '无法读取本轮改动');
  assert.equal(workspaceChangeText(cardStatus('s1', 8, 1, 'missing')), '');
  // Oversized rows and a capped list carry explicit labels, never invented counts.
  const capped = readyCard('s1', 20, 3, summaryOf(
    3,
    [
      { path: 'big.json', display: 'big.json', added: 0, deleted: 0, oversized: true },
      { path: 'd.ts', display: 'd.ts', added: 5, deleted: 2 },
    ],
    6, 9, 4,
  ));
  assert.equal(workspaceChangeTitle(capped), '已编辑 6 个文件');
  assert.equal(workspaceChangeText(capped), 'big.json  （过大）\nd.ts  +5 -2\n… 另有 4 个文件');

  assert.equal(workspaceFileBasename('src/deep/a.ts'), 'a.ts');
  assert.equal(workspaceFileBasename('C:\\work\\a.ts'), 'a.ts');
  assert.equal(workspaceFileBasename('a.ts'), 'a.ts');
});

test('workspace-changes: counts group thousands and diff helpers map tones, headers and status copy', () => {
  assert.equal(formatChangeCount(0), '0');
  assert.equal(formatChangeCount(7), '7');
  assert.equal(formatChangeCount(999), '999');
  assert.equal(formatChangeCount(1000), '1,000');
  assert.equal(formatChangeCount(1234567), '1,234,567');
  assert.equal(formatChangeCount(-1234), '-1,234');
  assert.equal(formatChangeCount(Number.NaN), '0');
  assert.equal(addedCountLabel(0), '+0');
  assert.equal(addedCountLabel(1234), '+1,234');
  assert.equal(deletedCountLabel(0), '-0');
  assert.equal(deletedCountLabel(42), '-42');

  assert.equal(diffLineTone('+added'), 'add');
  assert.equal(diffLineTone('-removed'), 'del');
  assert.equal(diffLineTone(' context'), 'ctx');
  assert.equal(diffLineTone('malformed'), 'ctx');
  assert.equal(diffLineTone(''), 'ctx');
  assert.equal(diffLineText('+added'), 'added');
  assert.equal(diffLineText('-removed'), 'removed');
  assert.equal(diffLineText(' context'), 'context');
  assert.equal(diffLineText('malformed'), 'malformed');
  assert.equal(diffLineText(''), '');

  const hunk = { oldStart: 12, oldLines: 3, newStart: 14, newLines: 4, lines: [' ctx'] };
  assert.equal(diffHunkHeader(hunk), '@@ -12,3 +14,4 @@');
  assert.equal(diffHunkHeader({ oldStart: 1, oldLines: 0, newStart: 1, newLines: 2, lines: [] }), '@@ -1,0 +1,2 @@');

  const changed: WorkspaceFileDiff = {
    kind: 'text', path: 'a.ts', display: 'a.ts', before: true, after: true, coarse: false,
    hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 2, lines: [' line', '+next'] }],
  };
  assert.equal(diffTitle(changed), '本轮改动');
  assert.equal(diffNote(changed), '');
  assert.equal(diffCoarseNote(changed), '');
  const created: WorkspaceFileDiff = { ...changed, before: false, hunks: [hunk] };
  assert.equal(diffTitle(created), '本轮新建的文件');
  assert.equal(diffNote(created), '本轮新建的文件');
  const deleted: WorkspaceFileDiff = { ...changed, after: false, hunks: [hunk] };
  assert.equal(diffTitle(deleted), '本轮删除的文件');
  assert.equal(diffNote(deleted), '本轮删除的文件');
  const unchanged: WorkspaceFileDiff = { ...changed, hunks: [] };
  assert.equal(diffTitle(unchanged), '两侧内容相同');
  assert.equal(diffNote(unchanged), '两侧内容相同');
  const coarse: WorkspaceFileDiff = { ...changed, coarse: true };
  assert.equal(diffCoarseNote(coarse), '逐行对比超时，按整个文件替换显示');
  assert.equal(diffNote(coarse), '');
  assert.equal(diffTitle({ kind: 'binary', path: 'a.png', display: 'a.png' }), '二进制文件，无法显示改动');
  assert.equal(diffTitle({ kind: 'oversized', path: 'big.json', display: 'big.json' }), '文件过大，无法显示改动');
  assert.equal(diffNote({ kind: 'binary', path: 'a.png', display: 'a.png' }), '');
  assert.equal(diffCoarseNote({ kind: 'binary', path: 'a.png', display: 'a.png' }), '');
});

// ---------------------------------------------------------------------------
// Component wiring contract (static; ArkUI .ets is not runnable under Node)
// ---------------------------------------------------------------------------

test('ConversationChangesCard exposes the card props, states and only existing app.color tokens', () => {
  const root = new URL('../../app/entry/src/main/ets/', import.meta.url);
  const source = readFileSync(new URL('components/ConversationChangesCard.ets', root), 'utf8');

  assert.match(source, /@Component\s+export struct ConversationChangesCard/);
  assert.match(source, /@Prop card: WorkspaceChangeCard/);
  assert.match(source, /onOpenFile: \(seq: number, fileIndex: number\) => void/);
  assert.match(source, /onRetry: \(seq: number\) => void/);
  // Copy required by the contract.
  assert.match(source, /正在读取本轮改动…/);
  assert.match(source, /无法读取本轮改动/);
  assert.match(source, /Text\('重试'\)/);
  assert.match(source, /'全部 ' \+ String\(this\.files\(\)\.length\) \+ ' 个文件'/);
  assert.match(source, /'收起'/);
  assert.match(source, /'二进制'/);
  assert.match(source, /'过大'/);
  assert.match(source, /WORKSPACE_CHANGES_COLLAPSED_ROWS/);
  assert.match(source, /workspaceChangeTitle\(this\.card\)/);
  assert.match(source, /addedCountLabel\(file\.added\)/);
  assert.match(source, /deletedCountLabel\(file\.deleted\)/);
  assert.match(source, /addedCountLabel\(this\.totalAdded\(\)\)/);
  assert.match(source, /deletedCountLabel\(this\.totalDeleted\(\)\)/);
  // Taps forward the announcing seq and the original files[] index.
  assert.match(source, /this\.onOpenFile\(this\.card\.seq, fileIndex\)/);
  assert.match(source, /this\.onRetry\(this\.card\.seq\)/);
  assert.match(source, /this\.openFile\(index\)/);
  assert.match(source, /this\.openFile\(0\)/);
  assert.match(source, /this\.expanded = !this\.expanded/);
  // The clickable error row (retry) and file rows keep a 44vp touch height.
  assert.match(source, /\.constraintSize\(\{ minHeight: 44 \}\)/);

  // Every `$r('app.color.X')` used by the component must exist in BOTH theme
  // token files; a typo (e.g. a non-existent `success` token) would otherwise
  // only surface at ArkTS compile time.
  const resources = new URL('../../app/entry/src/main/resources/', import.meta.url);
  const base = JSON.parse(readFileSync(new URL('base/element/color.json', resources), 'utf8')) as
    { color: Array<{ name: string; value: string }> };
  const dark = JSON.parse(readFileSync(new URL('dark/element/color.json', resources), 'utf8')) as
    { color: Array<{ name: string; value: string }> };
  const used: string[] = [];
  const pattern = /\$r\('app\.color\.([a-z0-9_]+)'\)/g;
  let match: RegExpExecArray | null = pattern.exec(source);
  while (match !== null) {
    if (!used.includes(match[1])) {
      used.push(match[1]);
    }
    match = pattern.exec(source);
  }
  assert.ok(used.length >= 8, 'component should style through app.color tokens, got ' + used.join(', '));
  for (const name of used) {
    assert.ok(base.color.some((token) => token.name === name), 'missing base color token: ' + name);
    assert.ok(dark.color.some((token) => token.name === name), 'missing dark color token: ' + name);
  }
  // The app colour sets have no `success` role; additions use brand_text like
  // the existing "完成" tool state, deletions use error.
  assert.ok(used.includes('brand_text'));
  assert.ok(used.includes('error'));
  assert.equal(base.color.some((token) => token.name === 'success'), false);
});
