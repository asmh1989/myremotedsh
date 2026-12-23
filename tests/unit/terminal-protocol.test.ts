import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildTerminalAttachArgs,
  buildTerminalCloseArgs,
  buildTerminalCreateArgs,
  buildTerminalHandBackArgs,
  buildTerminalInputResize,
  buildTerminalInputWrite,
  buildTerminalListArgs,
  buildTerminalReadScreenArgs,
  buildTerminalRenameArgs,
  buildTerminalRetainArgs,
  buildTerminalSessionArgs,
  isValidTerminalId,
  normalizeTerminalDimensions,
  parseTerminalEnvironment,
  parseTerminalFrame,
  parseTerminalInfo,
  parseTerminalInputWindow,
  parseTerminalList,
  parseTerminalScreenPage,
  parseTerminalShell,
  parseTerminalShells,
  terminalInfoWritable,
  terminalInputProblem,
  terminalRefusalDisablesInput,
} from '../../app/entry/src/main/ets/core/terminal/terminal-protocol.ts';

const CMD = { path: 'C:\\Windows\\System32\\cmd.exe', name: 'cmd.exe', args: [] as string[] };
const PWSH = {
  path: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
  name: 'pwsh.exe',
  args: ['-NoLogo'] as string[],
};

function userInfo(overrides: object = {}): object {
  return {
    id: 'term-1',
    title: 'cmd.exe',
    shell: CMD,
    cwd: 'D:\\workspace',
    cols: 80,
    rows: 24,
    state: 'running',
    exitCode: null,
    origin: 'user',
    control: 'user',
    ...overrides,
  };
}

function agentInfo(overrides: object = {}): object {
  return {
    id: 'agent-term-1',
    title: 'pwsh',
    shell: PWSH,
    cwd: '/home/me/project',
    cols: 100,
    rows: 30,
    state: 'exited',
    exitCode: 0,
    error: 'process exited',
    origin: 'agent',
    control: 'user',
    agentReleased: true,
    sandboxMode: 'workspace-write',
    ...overrides,
  };
}

const ENV = {
  cwd: 'D:\\workspace',
  maxInputBytes: 65536,
  maxBufferedBytes: 2097152,
  maxCols: 500,
  maxRows: 200,
  scrollback: 1000,
};

test('parseTerminalInfo normalizes a user terminal and an agent terminal', () => {
  assert.deepEqual(parseTerminalInfo(userInfo()), {
    id: 'term-1',
    title: 'cmd.exe',
    shell: { path: CMD.path, name: 'cmd.exe', args: [] },
    cwd: 'D:\\workspace',
    cols: 80,
    rows: 24,
    state: 'running',
    exitCode: null,
    error: '',
    origin: 'user',
    control: 'user',
    agentReleased: false,
    sandboxMode: '',
  });

  assert.deepEqual(parseTerminalInfo(agentInfo()), {
    id: 'agent-term-1',
    title: 'pwsh',
    shell: { path: PWSH.path, name: 'pwsh.exe', args: ['-NoLogo'] },
    cwd: '/home/me/project',
    cols: 100,
    rows: 30,
    state: 'exited',
    exitCode: 0,
    error: 'process exited',
    origin: 'agent',
    control: 'user',
    agentReleased: true,
    sandboxMode: 'workspace-write',
  });

  // Optional fields absent on the wire normalize to safe defaults.
  const minimal = parseTerminalInfo(userInfo({ exitCode: undefined, error: undefined, agentReleased: undefined }));
  assert.notEqual(minimal, null);
  assert.equal(minimal?.exitCode, null);
  assert.equal(minimal?.error, '');
  assert.equal(minimal?.agentReleased, false);

  // Unknown extra fields are ignored; every lifecycle/party/sandbox value works.
  for (const state of ['running', 'exited', 'failed']) {
    assert.equal(parseTerminalInfo(userInfo({ state: state }))?.state, state);
  }
  for (const party of ['user', 'agent']) {
    const parsed = parseTerminalInfo(userInfo({ origin: party, control: party }));
    assert.equal(parsed?.origin, party);
    assert.equal(parsed?.control, party);
  }
  for (const mode of ['read-only', 'workspace-write', 'danger-full-access']) {
    assert.equal(parseTerminalInfo(agentInfo({ sandboxMode: mode }))?.sandboxMode, mode);
  }
  assert.notEqual(parseTerminalInfo(userInfo({ extra: 'ignored', nested: { a: 1 } })), null);

  // The result is a normalized copy: the shell args array is not shared.
  const copied = parseTerminalInfo(agentInfo());
  assert.notEqual(copied?.shell.args, PWSH.args);
  assert.deepEqual(copied?.shell.args, ['-NoLogo']);
});

test('parseTerminalInfo rejects missing or mistyped fields', () => {
  assert.equal(parseTerminalInfo(null), null);
  assert.equal(parseTerminalInfo([] as unknown as Object), null);
  assert.equal(parseTerminalInfo('x' as unknown as Object), null);

  const bad: object[] = [
    userInfo({ id: undefined }),
    userInfo({ id: '' }),
    userInfo({ id: 7 }),
    userInfo({ title: undefined }),
    userInfo({ title: 7 }),
    userInfo({ cwd: 5 }),
    userInfo({ shell: undefined }),
    userInfo({ shell: null }),
    userInfo({ shell: [] }),
    userInfo({ shell: { path: '', name: 'cmd.exe', args: [] } }),
    userInfo({ shell: { path: 'cmd.exe', name: 'cmd.exe', args: undefined } }),
    userInfo({ shell: { path: 'cmd.exe', name: 'cmd.exe', args: ['ok', 1] } }),
    userInfo({ shell: { path: 'cmd.exe', name: 1, args: [] } }),
    userInfo({ cols: 0 }),
    userInfo({ cols: -1 }),
    userInfo({ cols: 80.5 }),
    userInfo({ cols: '80' }),
    userInfo({ cols: undefined }),
    userInfo({ rows: 0 }),
    userInfo({ rows: 2.5 }),
    userInfo({ rows: NaN }),
    userInfo({ rows: Infinity }),
    userInfo({ state: 'stopped' }),
    userInfo({ state: undefined }),
    userInfo({ state: 1 }),
    userInfo({ exitCode: '0' }),
    userInfo({ exitCode: 1.5 }),
    userInfo({ exitCode: true }),
    userInfo({ error: 5 }),
    userInfo({ origin: 'system' }),
    userInfo({ origin: undefined }),
    userInfo({ control: 'robot' }),
    userInfo({ control: null }),
    userInfo({ agentReleased: 'yes' }),
    userInfo({ agentReleased: 1 }),
    userInfo({ sandboxMode: 'root' }),
    userInfo({ sandboxMode: 1 }),
    userInfo({ sandboxMode: null }),
  ];
  for (const raw of bad) {
    assert.equal(parseTerminalInfo(raw as Object), null, JSON.stringify(raw));
  }
});

test('parseTerminalEnvironment validates directory and limits', () => {
  assert.deepEqual(parseTerminalEnvironment(ENV), ENV);
  assert.deepEqual(parseTerminalEnvironment({ ...ENV, cwd: '' }), { ...ENV, cwd: '' });

  const bad: object[] = [
    { ...ENV, cwd: undefined },
    { ...ENV, cwd: 5 },
    { ...ENV, maxInputBytes: 0 },
    { ...ENV, maxInputBytes: -1 },
    { ...ENV, maxInputBytes: 1.5 },
    { ...ENV, maxInputBytes: '65536' },
    { ...ENV, maxBufferedBytes: -1 },
    { ...ENV, maxBufferedBytes: undefined },
    { ...ENV, maxCols: 1 },
    { ...ENV, maxCols: 0 },
    { ...ENV, maxCols: 500.5 },
    { ...ENV, maxRows: 0 },
    { ...ENV, maxRows: undefined },
    { ...ENV, scrollback: -1 },
    { ...ENV, scrollback: 1.5 },
    { ...ENV, scrollback: undefined },
  ];
  for (const raw of bad) {
    assert.equal(parseTerminalEnvironment(raw as Object), null, JSON.stringify(raw));
  }
  assert.equal(parseTerminalEnvironment(null), null);
  assert.equal(parseTerminalEnvironment([] as unknown as Object), null);
});

test('parseTerminalShell / parseTerminalShells / parseTerminalList validate arrays strictly', () => {
  assert.deepEqual(parseTerminalShell(CMD), { path: CMD.path, name: 'cmd.exe', args: [] });
  assert.deepEqual(parseTerminalShell(PWSH), { path: PWSH.path, name: 'pwsh.exe', args: ['-NoLogo'] });
  assert.equal(parseTerminalShell(null), null);
  assert.equal(parseTerminalShell([] as unknown as Object), null);
  assert.equal(parseTerminalShell({ path: '', name: 'cmd.exe', args: [] } as unknown as Object), null);
  assert.equal(parseTerminalShell({ path: 'x', name: 'x', args: [1] } as unknown as Object), null);

  assert.deepEqual(parseTerminalShells([CMD, PWSH]), [
    { path: CMD.path, name: 'cmd.exe', args: [] },
    { path: PWSH.path, name: 'pwsh.exe', args: ['-NoLogo'] },
  ]);
  assert.deepEqual(parseTerminalShells([]), []);
  assert.equal(parseTerminalShells(null), null);
  assert.equal(parseTerminalShells({} as unknown as Object), null);
  assert.equal(parseTerminalShells([CMD, null] as unknown as Object), null);
  assert.equal(parseTerminalShells([CMD, { path: 'x', name: 'x', args: [2] }] as unknown as Object), null);

  assert.deepEqual(parseTerminalList([userInfo(), agentInfo()]), [
    parseTerminalInfo(userInfo()),
    parseTerminalInfo(agentInfo()),
  ]);
  assert.deepEqual(parseTerminalList([]), []);
  assert.equal(parseTerminalList(null), null);
  assert.equal(parseTerminalList({ items: [] } as unknown as Object), null);
  assert.equal(parseTerminalList([userInfo(), { id: 'broken' }] as unknown as Object), null);
});

test('parseTerminalInputWindow accepts the carrier capacity shape only', () => {
  assert.deepEqual(parseTerminalInputWindow({ maxBytes: 49152, frameOverheadBytes: 512 }), {
    maxBytes: 49152,
    frameOverheadBytes: 512,
  });
  assert.deepEqual(parseTerminalInputWindow({ maxBytes: 1, frameOverheadBytes: 0 }), {
    maxBytes: 1,
    frameOverheadBytes: 0,
  });
  assert.equal(parseTerminalInputWindow(undefined), null);
  assert.equal(parseTerminalInputWindow(null), null);
  for (const raw of [
    { maxBytes: 0, frameOverheadBytes: 0 },
    { maxBytes: -1, frameOverheadBytes: 0 },
    { maxBytes: 49152, frameOverheadBytes: -1 },
    { maxBytes: 49152 },
    { frameOverheadBytes: 512 },
    { maxBytes: 49152.5, frameOverheadBytes: 512 },
    { maxBytes: '49152', frameOverheadBytes: 512 },
  ]) {
    assert.equal(parseTerminalInputWindow(raw as unknown as Object), null, JSON.stringify(raw));
  }
  assert.equal(parseTerminalInputWindow('x' as unknown as Object), null);
  assert.equal(parseTerminalInputWindow([] as unknown as Object), null);
});

test('parseTerminalFrame: snapshot with and without inputWindow', () => {
  const raw = {
    type: 'snapshot',
    sequence: 7,
    screen: '\x1b[?25lC:\\Users\\me>\x1b[1C\x1b[?25h',
    info: userInfo(),
    writable: true,
    inputWindow: { maxBytes: 49152, frameOverheadBytes: 512 },
  };
  const frame = parseTerminalFrame(raw);
  assert.notEqual(frame, null);
  assert.equal(frame?.type, 'snapshot');
  if (frame !== null && frame.type === 'snapshot') {
    assert.equal(frame.sequence, 7);
    assert.equal(frame.screen, raw.screen);
    assert.equal(frame.writable, true);
    assert.deepEqual(frame.info, parseTerminalInfo(userInfo()));
    assert.deepEqual(frame.inputWindow, { maxBytes: 49152, frameOverheadBytes: 512 });
  }

  const noWindow = parseTerminalFrame({
    type: 'snapshot', sequence: 0, screen: '', info: agentInfo(), writable: false,
  });
  assert.equal(noWindow?.type, 'snapshot');
  if (noWindow !== null && noWindow.type === 'snapshot') {
    assert.equal(noWindow.sequence, 0);
    assert.equal(noWindow.screen, '');
    assert.equal(noWindow.writable, false);
    assert.equal(noWindow.inputWindow, null);
    assert.equal(noWindow.info.origin, 'agent');
  }

  const nullWindow = parseTerminalFrame({
    type: 'snapshot', sequence: 0, screen: 'x', info: userInfo(), writable: true, inputWindow: null,
  });
  if (nullWindow !== null && nullWindow.type === 'snapshot') {
    assert.equal(nullWindow.inputWindow, null);
  } else {
    assert.fail('snapshot with explicit null inputWindow should parse');
  }

  // Unknown extra fields on the frame are ignored.
  const extra = parseTerminalFrame({
    type: 'snapshot', sequence: 3, screen: 'ok', info: userInfo(), writable: true, future: 'ignored',
  });
  assert.equal(extra?.type, 'snapshot');

  const invalid: object[] = [
    { type: 'snapshot', sequence: 0, screen: 'x', info: userInfo(), writable: true, inputWindow: 'x' },
    { type: 'snapshot', sequence: 0, screen: 'x', info: userInfo(), writable: true, inputWindow: {} },
    { type: 'snapshot', sequence: 0, screen: 'x', info: userInfo(), writable: true, inputWindow: { maxBytes: 0, frameOverheadBytes: 0 } },
    { type: 'snapshot', sequence: 0, screen: 'x', info: userInfo(), writable: true, inputWindow: { maxBytes: 10 } },
    { type: 'snapshot', sequence: 0, screen: 'x', info: userInfo(), writable: true, inputWindow: { maxBytes: 10, frameOverheadBytes: -1 } },
  ];
  for (const rawFrame of invalid) {
    assert.equal(parseTerminalFrame(rawFrame as Object), null, JSON.stringify(rawFrame));
  }
});

test('parseTerminalFrame rejects malformed snapshot, output, state and ack values', () => {
  const base = {
    type: 'snapshot', sequence: 0, screen: 'x', info: userInfo(), writable: true,
  };
  const badSnapshots: object[] = [
    { ...base, type: undefined },
    { ...base, type: 'unknown' },
    { ...base, screen: undefined },
    { ...base, screen: 5 },
    { ...base, screen: null },
    { ...base, writable: undefined },
    { ...base, writable: 'true' },
    { ...base, writable: 1 },
    { ...base, info: undefined },
    { ...base, info: null },
    { ...base, info: {} },
    { ...base, info: userInfo({ state: 'bad' }) },
    { ...base, sequence: undefined },
    { ...base, sequence: -1 },
    { ...base, sequence: 1.5 },
    { ...base, sequence: '0' },
    { ...base, sequence: NaN },
  ];
  for (const raw of badSnapshots) {
    assert.equal(parseTerminalFrame(raw as Object), null, JSON.stringify(raw));
  }

  // output: positive sequence + string data (empty data is allowed).
  assert.deepEqual(parseTerminalFrame({ type: 'output', sequence: 8, data: 'dir\r\n' }), {
    type: 'output', sequence: 8, data: 'dir\r\n',
  });
  assert.deepEqual(parseTerminalFrame({ type: 'output', sequence: 1, data: '' }), {
    type: 'output', sequence: 1, data: '',
  });
  assert.deepEqual(parseTerminalFrame({ type: 'output', sequence: 2, data: '中文输出' }), {
    type: 'output', sequence: 2, data: '中文输出',
  });
  const badOutput: object[] = [
    { type: 'output', sequence: 1 },
    { type: 'output', sequence: 1, data: null },
    { type: 'output', sequence: 1, data: 5 },
    { type: 'output', sequence: 1, data: ['x'] },
    { type: 'output', data: 'x' },
    { type: 'output', sequence: 0, data: 'x' },
    { type: 'output', sequence: -1, data: 'x' },
    { type: 'output', sequence: 1.5, data: 'x' },
    { type: 'output', sequence: '1', data: 'x' },
  ];
  for (const raw of badOutput) {
    assert.equal(parseTerminalFrame(raw as Object), null, JSON.stringify(raw));
  }

  // state: valid info + boolean writable; no sequence is required.
  const state = parseTerminalFrame({ type: 'state', info: agentInfo({ control: 'agent' }), writable: true });
  assert.equal(state?.type, 'state');
  if (state !== null && state.type === 'state') {
    assert.equal(state.writable, true);
    assert.equal(state.info.control, 'agent');
    assert.deepEqual(state.info, parseTerminalInfo(agentInfo({ control: 'agent' })));
  }
  const badStates: object[] = [
    { type: 'state', info: userInfo() },
    { type: 'state', info: userInfo(), writable: 'yes' },
    { type: 'state', info: null, writable: true },
    { type: 'state', info: {}, writable: true },
    { type: 'state', info: userInfo({ cols: 0 }), writable: true },
    { type: 'state', writable: true },
  ];
  for (const raw of badStates) {
    assert.equal(parseTerminalFrame(raw as Object), null, JSON.stringify(raw));
  }

  // ack: positive sequence; refusal absent/null = accepted, or a known refusal.
  assert.deepEqual(parseTerminalFrame({ type: 'ack', sequence: 3 }), {
    type: 'ack', sequence: 3, refusal: null,
  });
  assert.deepEqual(parseTerminalFrame({ type: 'ack', sequence: 3, refusal: null }), {
    type: 'ack', sequence: 3, refusal: null,
  });
  assert.deepEqual(parseTerminalFrame({ type: 'ack', sequence: 3, refusal: 'read-only' }), {
    type: 'ack', sequence: 3, refusal: 'read-only',
  });
  assert.deepEqual(parseTerminalFrame({ type: 'ack', sequence: 4, refusal: 'not-running' }), {
    type: 'ack', sequence: 4, refusal: 'not-running',
  });
  const badAcks: object[] = [
    { type: 'ack' },
    { type: 'ack', sequence: 0 },
    { type: 'ack', sequence: -1 },
    { type: 'ack', sequence: 1.5 },
    { type: 'ack', sequence: '1' },
    { type: 'ack', sequence: 1, refusal: 'paused' },
    { type: 'ack', sequence: 1, refusal: '' },
    { type: 'ack', sequence: 1, refusal: 1 },
    { type: 'ack', sequence: 1, refusal: true },
    { type: 'ack', sequence: 1, refusal: ['read-only'] },
  ];
  for (const raw of badAcks) {
    assert.equal(parseTerminalFrame(raw as Object), null, JSON.stringify(raw));
  }

  // Non-object frames are rejected without throwing.
  for (const raw of [null, [], 'snapshot', 5, true]) {
    assert.equal(parseTerminalFrame(raw as unknown as Object), null);
  }
  assert.equal(parseTerminalFrame(undefined as unknown as Object), null);
});

test('the probe snapshot shape parses end to end', () => {
  // Shape observed from a real attach stream: snapshot is the first value.
  const probe = {
    type: 'snapshot',
    sequence: 0,
    screen: 'Microsoft Windows [Version 10.0.26100.1]\r\n(c) Microsoft Corporation. All rights reserved.\r\n\r\nC:\\Users\\me>\x1b[1C',
    info: userInfo({ id: 'probe-550e8400-e29b-41d4-a716-446655440000', title: 'cmd.exe', cwd: 'C:\\Users\\me' }),
    writable: true,
    inputWindow: { maxBytes: 49152, frameOverheadBytes: 512 },
  };
  const frame = parseTerminalFrame(probe);
  assert.notEqual(frame, null);
  assert.equal(frame?.type, 'snapshot');
  if (frame !== null && frame.type === 'snapshot') {
    assert.equal(frame.info.id, 'probe-550e8400-e29b-41d4-a716-446655440000');
    assert.equal(frame.info.state, 'running');
    assert.equal(frame.inputWindow?.maxBytes, 49152);
    assert.equal(frame.screen.includes('C:\\Users\\me>'), true);
  }

  // The normalized frame survives a JSON round trip unchanged.
  assert.deepEqual(JSON.parse(JSON.stringify(frame)), frame);
});

test('parseTerminalScreenPage validates bounds and text', () => {
  const page = { text: 'one\ntwo', totalLines: 2, lineBegin: 0, lineEnd: 2, truncated: false };
  assert.deepEqual(parseTerminalScreenPage(page), page);
  assert.deepEqual(parseTerminalScreenPage({ ...page, text: '', totalLines: 0, lineBegin: 0, lineEnd: 0 }), {
    text: '', totalLines: 0, lineBegin: 0, lineEnd: 0, truncated: false,
  });
  for (const raw of [
    null,
    {},
    { ...page, text: 5 },
    { ...page, totalLines: -1 },
    { ...page, lineBegin: -1 },
    { ...page, lineBegin: 2, lineEnd: 1 },
    { ...page, lineEnd: 3 },
    { ...page, truncated: 'false' },
    { ...page, lineBegin: 0.5 },
  ]) {
    assert.equal(parseTerminalScreenPage(raw as Object), null, JSON.stringify(raw));
  }
});

test('isValidTerminalId mirrors the Host create-id rule', () => {
  assert.equal(isValidTerminalId('term-1'), true);
  assert.equal(isValidTerminalId('probe-550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidTerminalId('A_b-9'), true);
  assert.equal(isValidTerminalId('a'.repeat(128)), true);
  assert.equal(isValidTerminalId('a'.repeat(129)), false);
  assert.equal(isValidTerminalId(''), false);
  assert.equal(isValidTerminalId('has space'), false);
  assert.equal(isValidTerminalId('a/b'), false);
  assert.equal(isValidTerminalId('a.b'), false);
  assert.equal(isValidTerminalId('中文'), false);
  assert.equal(isValidTerminalId(null as unknown as string), false);
});

test('buildTerminalCreateArgs emits the exact wire shape and normalizes optional fields', () => {
  const args = buildTerminalCreateArgs('session-1', 'term-1', 80, 24);
  assert.deepEqual(args, { agentId: 'session-1', request: { id: 'term-1', cols: 80, rows: 24 } });
  assert.deepEqual(Object.keys(args), ['agentId', 'request']);
  assert.deepEqual(Object.keys(args.request), ['id', 'cols', 'rows']);
  assert.equal(Object.prototype.hasOwnProperty.call(args.request, 'shellPath'), false);

  const withShell = buildTerminalCreateArgs('session-1', 'term-2', 120, 40, '  C:\\Program Files\\PowerShell\\7\\pwsh.exe  ');
  assert.deepEqual(withShell, {
    agentId: 'session-1',
    request: {
      id: 'term-2',
      cols: 120,
      rows: 40,
      shellPath: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
    },
  });
  assert.deepEqual(Object.keys(withShell.request), ['id', 'cols', 'rows', 'shellPath']);

  // Empty/whitespace shellPath is omitted (Host defaults the shell).
  for (const empty of ['', '   ', '\t']) {
    const omitted = buildTerminalCreateArgs('s', 't', 80, 24, empty);
    assert.equal(Object.prototype.hasOwnProperty.call(omitted.request, 'shellPath'), false);
  }

  // Dimensions are clamped to the Host minimums and floored.
  assert.deepEqual(buildTerminalCreateArgs('s', 't', 1, 0).request, { id: 't', cols: 2, rows: 1 });
  assert.deepEqual(buildTerminalCreateArgs('s', 't', 80.9, 24.9).request, { id: 't', cols: 80, rows: 24 });
  assert.deepEqual(buildTerminalCreateArgs('s', 't', NaN, Infinity).request, { id: 't', cols: 80, rows: 24 });
  assert.deepEqual(normalizeTerminalDimensions(100, 50), { cols: 100, rows: 50 });
  assert.deepEqual(normalizeTerminalDimensions(-3, -4), { cols: 2, rows: 1 });

  // Keys are plain JSON-serializable data; ids are not rewritten.
  const weird = buildTerminalCreateArgs(' sid ', 'id-with-中文?', 80, 24);
  assert.equal(weird.agentId, ' sid ');
  assert.equal(weird.request.id, 'id-with-中文?');
  assert.deepEqual(JSON.parse(JSON.stringify(withShell)), withShell);
});

test('attach, environment, shells, list, retain, close, rename and readScreen args', () => {
  assert.deepEqual(buildTerminalAttachArgs('session-1', 'term-1'), { agentId: 'session-1', id: 'term-1' });
  assert.deepEqual(Object.keys(buildTerminalAttachArgs('session-1', 'term-1')), ['agentId', 'id']);

  // environment/shells are scoped by the agent lookup key; list/watch by sessionId.
  assert.deepEqual(buildTerminalSessionArgs('session-1'), { agentId: 'session-1' });
  assert.deepEqual(Object.keys(buildTerminalSessionArgs('session-1')), ['agentId']);
  assert.deepEqual(buildTerminalListArgs('session-1'), { sessionId: 'session-1' });
  assert.deepEqual(Object.keys(buildTerminalListArgs('session-1')), ['sessionId']);

  assert.deepEqual(buildTerminalRetainArgs('session-1', 'term-1'), { sessionId: 'session-1', id: 'term-1' });
  assert.deepEqual(Object.keys(buildTerminalRetainArgs('session-1', 'term-1')), ['sessionId', 'id']);

  // close and inspectActivity share the attach shape.
  assert.deepEqual(buildTerminalCloseArgs('session-1', 'term-1'), { agentId: 'session-1', id: 'term-1' });

  assert.deepEqual(buildTerminalRenameArgs('session-1', 'term-1', '  Build logs  '), {
    agentId: 'session-1', id: 'term-1', title: 'Build logs',
  });

  assert.deepEqual(buildTerminalHandBackArgs('session-1', 'term-1', true), {
    agentId: 'session-1', id: 'term-1', confirmed: true,
  });
  assert.deepEqual(buildTerminalHandBackArgs('session-1', 'term-1', false), {
    agentId: 'session-1', id: 'term-1', confirmed: false,
  });
  assert.equal(buildTerminalHandBackArgs('s', 't', 'yes' as unknown as boolean).confirmed, false);

  assert.deepEqual(buildTerminalReadScreenArgs('session-1', 'term-1', 0, 100, 65536), {
    agentId: 'session-1',
    id: 'term-1',
    request: { offset: 0, count: 100, maxBytes: 65536 },
  });
  assert.deepEqual(Object.keys(buildTerminalReadScreenArgs('s', 't', 0, 1, 1).request), ['offset', 'count', 'maxBytes']);
  assert.deepEqual(buildTerminalReadScreenArgs('s', 't', -5, 0, 0).request, {
    offset: 0, count: 1, maxBytes: 65536,
  });
  assert.deepEqual(buildTerminalReadScreenArgs('s', 't', 1.5, 10.5, -1).request, {
    offset: 1, count: 10, maxBytes: 65536,
  });
});

test('buildTerminalInputWrite and buildTerminalInputResize emit uplink values', () => {
  const write = buildTerminalInputWrite(1, 'echo hi\r');
  assert.deepEqual(write, { type: 'write', sequence: 1, data: 'echo hi\r' });
  assert.deepEqual(Object.keys(write), ['type', 'sequence', 'data']);
  assert.equal(Object.prototype.hasOwnProperty.call(write, 'typed'), false);

  // `data` is sent verbatim: CR/LF, escape bytes, Unicode and empty strings.
  const verbatim = '\x1b[A中文\r\n';
  assert.equal(buildTerminalInputWrite(2, verbatim).data, verbatim);
  assert.deepEqual(buildTerminalInputWrite(3, ''), { type: 'write', sequence: 3, data: '' });

  // typed is only emitted when explicitly true.
  assert.deepEqual(buildTerminalInputWrite(4, 'a', true), { type: 'write', sequence: 4, data: 'a', typed: true });
  assert.deepEqual(Object.keys(buildTerminalInputWrite(4, 'a', true)), ['type', 'sequence', 'data', 'typed']);
  assert.equal(Object.prototype.hasOwnProperty.call(buildTerminalInputWrite(5, 'a', false), 'typed'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(buildTerminalInputWrite(6, 'a'), 'typed'), false);

  const resize = buildTerminalInputResize(7, 100, 30);
  assert.deepEqual(resize, { type: 'resize', sequence: 7, cols: 100, rows: 30 });
  assert.deepEqual(Object.keys(resize), ['type', 'sequence', 'cols', 'rows']);
  assert.deepEqual(buildTerminalInputResize(8, 120.7, 40.2), { type: 'resize', sequence: 8, cols: 120, rows: 40 });
  assert.deepEqual(buildTerminalInputResize(9, 1, 0), { type: 'resize', sequence: 9, cols: 2, rows: 1 });

  // Uplink values serialize as plain mux item values.
  assert.deepEqual(JSON.parse(JSON.stringify(write)), write);
  assert.deepEqual(JSON.parse(JSON.stringify(resize)), resize);
});

test('terminalInputProblem and writability/refusal helpers', () => {
  assert.equal(terminalInputProblem(buildTerminalInputWrite(1, 'x')), '');
  assert.equal(terminalInputProblem(buildTerminalInputWrite(1, 'x', true)), '');
  assert.equal(terminalInputProblem(buildTerminalInputResize(2, 80, 24)), '');
  assert.match(terminalInputProblem(buildTerminalInputWrite(0, 'x')), /sequence/);
  assert.match(terminalInputProblem(buildTerminalInputWrite(-1, 'x')), /sequence/);
  assert.match(terminalInputProblem(buildTerminalInputWrite(1.5, 'x')), /sequence/);
  assert.match(terminalInputProblem({ type: 'write', sequence: 1, data: 5 as unknown as string }), /data/);
  assert.match(terminalInputProblem({ type: 'resize', sequence: 2, cols: 0, rows: 0 }), /dimensions/);
  assert.match(terminalInputProblem({ type: 'resize', sequence: 2, cols: 1.5, rows: 2 }), /dimensions/);
  assert.match(terminalInputProblem({ type: 'unknown', sequence: 1 } as unknown as never), /unknown/);
  assert.match(terminalInputProblem(null as unknown as never), /not an object/);

  const running = parseTerminalInfo(userInfo());
  const exited = parseTerminalInfo(userInfo({ state: 'exited', exitCode: 0 }));
  const failed = parseTerminalInfo(userInfo({ state: 'failed', error: 'spawn failed' }));
  assert.equal(terminalInfoWritable(running!, true), true);
  assert.equal(terminalInfoWritable(running!, false), false);
  assert.equal(terminalInfoWritable(exited!, true), false);
  assert.equal(terminalInfoWritable(failed!, true), false);

  assert.equal(terminalRefusalDisablesInput(null), false);
  assert.equal(terminalRefusalDisablesInput('read-only'), true);
  assert.equal(terminalRefusalDisablesInput('not-running'), true);
  assert.equal(terminalRefusalDisablesInput('other' as unknown as 'read-only'), false);
});
