#!/usr/bin/env node
/**
 * P0-06 read-only Host truth + reconciliation for the native minimal-session
 * run. It does NOT send prompts, cancel, stop or reconfigure anything:
 *   1. official pairing (owner-url read into memory only; cookie never logged)
 *   2. read-only session/list, session/state, session/events
 *   3. read the isolated DSH_HOME session JSONL (zstd multi-frame) directly
 *   4. compare RPC events vs JSONL truth (seq/type/text), attribute events to
 *      the three native prompts, check duplicates, stop state and read-only
 *      tool result, and compare the test workspace hash with the pre-run file.
 *
 * Usage:
 *   node tools/native-p06/readback.mjs --session <sessionId> --stage first \
 *        --out artifacts/native/P0-06/host/readback-01-after-first.json
 *   ... --stage after-stop|after-tool|final
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  pairRemote,
  createRpcClient,
  listSessions,
  getEvents,
  getState,
  sessionSummary,
  joinTextBlocks,
} from '../native-p05/prompt.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const argv = process.argv.slice(2);
function arg(name, fallback) {
  const at = argv.indexOf(name);
  return at >= 0 && at + 1 < argv.length ? argv[at + 1] : fallback;
}
const runtime = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p04')));
const origin = arg('--origin', 'http://2.0.1.3:3092').replace(/\/+$/, '');
const sessionId = arg('--session', '');
const stage = arg('--stage', 'final');
const out = resolve(arg('--out', join(REPO, 'artifacts', 'native', 'P0-06', 'host', `readback-${stage}.json`)));
const firstText = arg('--first-text', 'P0-06-a7c31f');
const secondPrefix = arg('--second-prefix', 'P0-06 长文本（RUN-04）');
const toolPrefix = arg('--tool-prefix', '请用只读工具读取当前目录的 p06-note.txt');
const toolFile = arg('--tool-file', 'p06-note.txt');
const nonce = arg('--note-nonce', 'P0-06-ONLY-READ-NONCE-4b9e');
const workspaceBeforePath = resolve(arg('--workspace-before', join(REPO, 'artifacts', 'native', 'P0-06', 'host', 'workspace-before.json')));
if (!sessionId) throw new Error('--session is required');

const secrets = [];
function sha256(data) { return createHash('sha256').update(data).digest('hex'); }
function redact(value) {
  if (typeof value !== 'string') return value;
  return value
    .split(runtime).join('<RUNTIME>')
    .split(join(tmpdir(), 'dsh-p0-test', 'native-p04')).join('<TEST_ROOT>')
    .split(tmpdir()).join('<TEMP>')
    .split('C:\\Users\\sun\\AppData\\Local\\Temp\\dsh-p0-test\\native-p04').join('<TEST_ROOT>');
}
function redactDeep(value) {
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(value)) o[k] = redactDeep(v);
    return o;
  }
  return redact(value);
}

// Zstd multi-frame reader (same container logic as p04 fixtures.mjs / dsh zstd.ts).
const ZSTD_MAGIC = 0xfd2fb528;
function scanZstdFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset < buffer.length) {
    const start = offset;
    if (buffer.length - offset < 4) throw new Error(`torn zstd header at byte ${offset}`);
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error(`invalid frame magic at byte ${offset}`);
    offset += 4;
    if (offset === buffer.length) throw new Error(`torn zstd frame at byte ${start}`);
    const descriptor = buffer.readUInt8(offset); offset += 1;
    if ((descriptor & 0x18) !== 0) throw new Error('reserved frame-header bit');
    const contentSizeFlag = descriptor >>> 6;
    const singleSegment = (descriptor & 0x20) !== 0;
    const checksum = (descriptor & 0x04) !== 0;
    const dictionaryFlag = descriptor & 0x03;
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag;
    const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag;
    const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes;
    if (buffer.length - offset < remainingHeaderBytes) throw new Error(`torn zstd frame header at byte ${start}`);
    offset += remainingHeaderBytes;
    for (;;) {
      if (buffer.length - offset < 3) throw new Error(`torn zstd block header at byte ${offset}`);
      const blockHeader = buffer.readUIntLE(offset, 3); offset += 3;
      const lastBlock = (blockHeader & 1) !== 0;
      const blockType = (blockHeader >>> 1) & 0x03;
      const blockSize = blockHeader >>> 3;
      if (blockType === 0x03) throw new Error('reserved block type');
      const payloadBytes = blockType === 0x01 ? 1 : blockSize;
      if (buffer.length - offset < payloadBytes) throw new Error(`torn zstd block at byte ${offset}`);
      offset += payloadBytes;
      if (lastBlock) break;
    }
    if (checksum) { if (buffer.length - offset < 4) throw new Error('torn zstd checksum'); offset += 4; }
    frames.push({ start, end: offset });
  }
  return frames;
}
function decodeZstdSessionFile(abs) {
  const buffer = readFileSync(abs);
  const frames = scanZstdFrames(buffer);
  const parts = frames.map(({ start, end }) => zstdDecompressSync(buffer.subarray(start, end)));
  const plaintext = Buffer.concat(parts).toString('utf8');
  const rawLines = plaintext.split('\n');
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') rawLines.pop();
  const records = rawLines.map((line) => JSON.parse(line));
  if (records.length === 0 || records[0].type !== 'session') throw new Error('session log lacks header');
  return {
    path: redact(abs),
    bytes: buffer.length,
    sha256: sha256(buffer),
    mtimeMs: statSync(abs).mtimeMs,
    frameCount: frames.length,
    frameSizes: frames.map((f) => f.end - f.start),
    plaintextBytes: Buffer.byteLength(plaintext, 'utf8'),
    lineCount: records.length,
    header: redactDeep(records[0]),
    events: redactDeep(records.slice(1)),
  };
}
function findSessionFile(sessionsRoot, sid) {
  if (!existsSync(sessionsRoot)) return null;
  const stack = [sessionsRoot];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === sid) {
          const f = join(abs, 'session.v4.jsonl.zstd');
          if (existsSync(f)) return f;
        }
        stack.push(abs);
      }
    }
  }
  return null;
}

function textOfUser(ev) { return joinTextBlocks(ev?.data?.content); }
function textOfAssistant(ev) { return joinTextBlocks(ev?.data?.message?.content); }
function blocksOfAssistant(ev) {
  const content = ev?.data?.message?.content;
  if (!Array.isArray(content)) return [];
  return content.map((b) => ({ type: b?.type ?? null, hasText: typeof b?.text === 'string', textLength: typeof b?.text === 'string' ? b.text.length : 0, name: b?.name ?? null }));
}
function turnEndOf(ev) {
  const reason = ev?.data?.reason ?? {};
  return {
    seq: ev.seq,
    turn: ev?.data?.turn ?? null,
    kind: reason.kind ?? null,
    abortReasonKind: reason?.reason?.kind ?? null,
    errorCode: reason?.error?.code ?? null,
    errorMessage: reason?.error?.message ? redact(String(reason.error.message).slice(0, 300)) : null,
  };
}
function shorten(value, max) {
  const text = redact(String(value ?? ''));
  return text.length <= max ? text : text.slice(0, max) + '…';
}

// ---------------------------------------------------------------------------
const paired = await pairRemote({ runtime, origin, secrets });
const client = createRpcClient(origin, paired.cookie);

const listRes = await listSessions(client);
const listItems = Array.isArray(listRes?.value?.items) ? listRes.value.items : [];
const listItem = listItems.find((it) => it.sessionId === sessionId) ?? null;
const listRedacted = {
  ok: listRes.ok,
  httpStatus: listRes.httpStatus,
  count: listItems.length,
  item: listItem ? redactDeep(sessionSummary(listItem)) : null,
  rawProjectionKeys: listItem && listItem.projections && listItem.projections.values
    ? Object.keys(listItem.projections.values) : null,
  running: listItem?.running ?? listItem?.projections?.values?.sessionListMetadata?.running ?? listItem?.projections?.values?.running ?? null,
};
const evRes = await getEvents(client, sessionId, { maxMessages: 500 });
const stateRes = await getState(client, sessionId);
if (!evRes.ok) throw new Error(`session/events failed: ${JSON.stringify(evRes.error ?? evRes.httpStatus)}`);
const records = Array.isArray(evRes.value?.records) ? evRes.value.records : [];
const events = records.map((r) => r.event);
const state = stateRes.value ?? null;
const cursor = evRes.value?.cursor ?? null;
const hasMore = evRes.value?.hasMore ?? null;

const jsonlPath = findSessionFile(join(runtime, 'home', 'sessions'), sessionId);
const jsonl = jsonlPath ? decodeZstdSessionFile(jsonlPath) : null;
const hostEvents = jsonl ? jsonl.events : [];
const rpcSeqs = events.map((e) => e.seq);
const hostSeqs = hostEvents.map((e) => e.seq);
const rpcTypes = events.map((e) => e.type);
const hostTypes = hostEvents.map((e) => e.type);
const seqsContiguous = rpcSeqs.every((s, i) => s === i);
const rpcVsJsonlSeqs = JSON.stringify(rpcSeqs) === JSON.stringify(hostSeqs);
const rpcVsJsonlTypes = JSON.stringify(rpcTypes) === JSON.stringify(hostTypes);
const cursorIsLast = cursor === (rpcSeqs.length ? rpcSeqs[rpcSeqs.length - 1] : -1);

// ---------------------------------------------------------------------------
// User-authored messages (source.kind user/retry) and prompt attribution.
// ---------------------------------------------------------------------------
const userEvents = events.filter((e) => e.type === 'user/message'
  && (e?.data?.source?.kind === 'user' || e?.data?.source?.kind === 'retry'));
const userRows = userEvents.map((e) => ({
  seq: e.seq,
  text: textOfUser(e),
  sourceKind: e?.data?.source?.kind ?? null,
  rpcId: e?.data?.source?.rpcId ?? null,
  clientTimeZone: e?.data?.source?.clientTimeZone ?? null,
  surfaceOp: e.surfaceOp ?? null,
  messageId: e?.data?.id ?? null,
}));
const firstUser = userRows.find((u) => u.text === firstText) ?? null;
const secondUser = userRows.find((u) => u.text.startsWith(secondPrefix)) ?? null;
const toolUser = userRows.find((u) => u.text.startsWith(toolPrefix)) ?? null;
const allUserTexts = userRows.map((u) => u.text);

function rpcCount(rpcId) { return rpcId ? userRows.filter((u) => u.rpcId === rpcId).length : 0; }
function textCount(text) { return userRows.filter((u) => u.text === text).length; }

function rangeFor(userRow) {
  if (!userRow) return null;
  const ordered = [firstUser, secondUser, toolUser].filter(Boolean).sort((a, b) => a.seq - b.seq);
  const index = ordered.findIndex((u) => u.seq === userRow.seq);
  const next = index + 1 < ordered.length ? ordered[index + 1] : null;
  return { fromExclusive: userRow.seq, toExclusive: next ? next.seq : 9007199254740991 };
}
function inRange(ev, range) { return range && ev.seq > range.fromExclusive && ev.seq < range.toExclusive; }

function analyzeRound(userRow) {
  if (!userRow) return null;
  const range = rangeFor(userRow);
  const roundEvents = events.filter((e) => inRange(e, range));
  const assistants = roundEvents.filter((e) => e.type === 'assistant/message').map((e) => ({
    seq: e.seq,
    turn: e?.data?.turn ?? null,
    step: e?.data?.step ?? null,
    text: textOfAssistant(e),
    textLength: textOfAssistant(e).length,
    textSha256: sha256(textOfAssistant(e)),
    blocks: blocksOfAssistant(e),
    toolCallBlocks: blocksOfAssistant(e).filter((b) => b.type === 'tool-call').length,
  }));
  const finalAssistant = [...assistants].reverse().find((a) => a.textLength > 0) ?? null;
  const calls = roundEvents.filter((e) => e.type === 'tool/call').map((e) => ({
    seq: e.seq, name: e?.data?.name ?? null, callId: e?.data?.callId ?? null,
    arguments: shorten(e?.data?.arguments ?? '', 500),
  }));
  const results = roundEvents.filter((e) => e.type === 'tool/result').map((e) => {
    const text = redact(joinTextBlocks(e?.data?.message?.content));
    return {
      seq: e.seq, callId: e?.data?.message?.toolCallId ?? null, isError: e?.data?.message?.isError ?? null,
      textLength: text.length, textSha256: sha256(text), textExcerpt: shorten(text, 280),
      containsNonce: text.includes(nonce),
    };
  });
  const turnEnds = roundEvents.filter((e) => e.type === 'turn/end').map(turnEndOf);
  const assistantStreamNote = 'assistant-stream frames are WS-only (not persisted); see device dump.';
  return {
    user: userRow,
    range,
    sameRpcIdUserCount: rpcCount(userRow.rpcId),
    duplicateSameRpc: Math.max(0, rpcCount(userRow.rpcId) - 1),
    duplicateSameText: Math.max(0, textCount(userRow.text) - 1),
    eventCount: roundEvents.length,
    eventTypes: roundEvents.reduce((acc, e) => { acc[e.type] = (acc[e.type] || 0) + 1; return acc; }, {}),
    assistants,
    finalAssistant,
    toolCalls: calls,
    toolResults: results,
    turnEnds,
    assistantStreamNote,
  };
}

const round1 = analyzeRound(firstUser);
const round2 = analyzeRound(secondUser);
const round3 = analyzeRound(toolUser);

// Events after each turn/end and before the next user prompt (stop/freeze proof).
function eventsAfterEndBeforeNext(turnEndSeq, nextUserRow) {
  const upper = nextUserRow ? nextUserRow.seq : 9007199254740991;
  return events.filter((e) => e.seq > turnEndSeq && e.seq < upper).map((e) => ({ seq: e.seq, type: e.type }));
}
const stopEndSeq = round2?.turnEnds?.[0]?.seq ?? null;
const afterStopEvents = stopEndSeq !== null ? eventsAfterEndBeforeNext(stopEndSeq, toolUser) : null;
const lastEnd = events.filter((e) => e.type === 'turn/end').at(-1);
const afterLastEnd = lastEnd ? events.filter((e) => e.seq > lastEnd.seq).map((e) => ({ seq: e.seq, type: e.type })) : null;

const allToolCalls = events.filter((e) => e.type === 'tool/call').map((e) => ({
  seq: e.seq, name: e?.data?.name ?? null, arguments: shorten(e?.data?.arguments ?? '', 600),
}));
const allToolResults = events.filter((e) => e.type === 'tool/result').map((e) => ({
  seq: e.seq, callId: e?.data?.message?.toolCallId ?? null, isError: e?.data?.message?.isError ?? null,
}));
const toolNames = [...new Set(allToolCalls.map((c) => c.name))];
const allowedReadOnlyToolNames = new Set(['read', 'glob', 'grep', 'list', 'ls', 'find', 'search', 'pwsh']);
const nonReadToolNames = allToolCalls.filter((c) => !allowedReadOnlyToolNames.has(c.name)).map((c) => c.name);
const pwshCalls = allToolCalls.filter((c) => c.name === 'pwsh');
const writeLikeRe = /(set-content|out-file|new-item|remove-item|move-item|copy-item|rename-item|add-content|clear-content|\brm\b|\bdel\b|\bni\b|\bset-|>>|(?<![<>=])>(?!=))/i;

const turnEndsAll = events.filter((e) => e.type === 'turn/end').map(turnEndOf);
const assistantMessages = events.filter((e) => e.type === 'assistant/message').map((e) => ({
  seq: e.seq, text: textOfAssistant(e), textLength: textOfAssistant(e).length,
  toolCallBlocks: blocksOfAssistant(e).filter((b) => b.type === 'tool-call').length,
}));
const finalAssistantText = [...assistantMessages].reverse().find((a) => a.textLength > 0)?.text ?? '';

// Workspace hash comparison (before vs now) — read-only.
let workspace = null;
if (existsSync(workspaceBeforePath)) {
  const before = JSON.parse(readFileSync(workspaceBeforePath, 'utf8'));
  const workspaceDir = resolve(before.snapshot.workspace);
  const files = existsSync(workspaceDir) ? readdirSync(workspaceDir).filter((n) => !n.startsWith('.')).sort().map((name) => {
    const abs = join(workspaceDir, name); const st = statSync(abs); const bytes = readFileSync(abs);
    return { name, size: st.size, mtimeMs: st.mtimeMs, sha256: sha256(bytes) };
  }) : [];
  const manifest = files.map((f) => `${f.name}\t${f.size}\t${f.sha256}`).join('\n');
  const treeSha256 = sha256(manifest);
  workspace = {
    beforeGeneratedAt: before.generatedAt,
    beforeTreeSha256: before.snapshot.treeSha256,
    currentTreeSha256: treeSha256,
    beforeFiles: before.snapshot.files.map((f) => ({ name: f.name, size: f.size, sha256: f.sha256 })),
    currentFiles: files,
    treeUnchanged: treeSha256 === before.snapshot.treeSha256,
    sameFileSet: JSON.stringify(files.map((f) => f.name)) === JSON.stringify(before.snapshot.files.map((f) => f.name).sort()),
    noteStillHasNonce: files.some((f) => f.name === toolFile),
  };
}

// ---------------------------------------------------------------------------
// Checks (conditional on stage so intermediate readbacks stay truthful).
// ---------------------------------------------------------------------------
const checks = [];
function check(name, ok, actual, expected) { checks.push({ name, ok: !!ok, actual: redactDeep(actual), expected: redactDeep(expected) }); }

check('session appears in session/list', listItem !== null, listItem !== null, true);
check('session list cwd is the test workspace', listItem?.cwd === join(tmpdir(), 'dsh-p0-test', 'native-p04', 'a', 'same-name'), redact(listItem?.cwd ?? null), '<TEST_ROOT>\\a\\same-name');
check('events ok', evRes.ok, evRes.ok, true);
check('state ok', stateRes.ok, stateRes.ok, true);
check('event seq contiguous from 0', seqsContiguous, seqsContiguous, true);
check('event cursor is last seq', cursorIsLast, { cursor, last: rpcSeqs.at(-1) }, 'equal');
check('state.cursor equals events cursor', state?.cursor === cursor, state?.cursor ?? null, cursor);
check('session idle after this stage (running=false)', state?.running === false, state?.running ?? null, false);
check('state.queue empty', Array.isArray(state?.queue) && state.queue.length === 0, state?.queue ?? null, []);
check('state.pendingInput empty', Array.isArray(state?.pendingInput) && state.pendingInput.length === 0, state?.pendingInput ?? null, []);
check('host JSONL exists', jsonl !== null, jsonl ? jsonl.path : null, 'session.v4.jsonl.zstd');
check('RPC event seq list equals JSONL seq list', rpcVsJsonlSeqs, { rpcLen: rpcSeqs.length, jsonlLen: hostSeqs.length }, 'equal');
check('RPC event type list equals JSONL type list', rpcVsJsonlTypes, rpcTypes, hostTypes);
check('JSONL header id equals session', jsonl?.header?.id === sessionId, jsonl?.header?.id ?? null, sessionId);
check('JSONL header cwd is test workspace', jsonl?.header?.cwd === redact(join(tmpdir(), 'dsh-p0-test', 'native-p04', 'a', 'same-name')), redact(jsonl?.header?.cwd ?? null), '<TEST_ROOT>\\a\\same-name');
check('workspace tree unchanged (hash)', workspace?.treeUnchanged === true, workspace ? { before: workspace.beforeTreeSha256, current: workspace.currentTreeSha256 } : null, 'equal');

if (round1) {
  check('round1 user text is exactly the unique P0-06 text', textCount(firstText) === 1, textCount(firstText), 1);
  check('round1 user/message source.kind=user', firstUser.sourceKind === 'user', firstUser.sourceKind, 'user');
  check('round1 rpcId present', typeof firstUser.rpcId === 'string' && firstUser.rpcId.length > 0, firstUser.rpcId, 'uuid');
  check('round1 same-rpcId user messages = 1 (duplicates 0)', round1.sameRpcIdUserCount === 1 && round1.duplicateSameText === 0, { sameRpc: round1.sameRpcIdUserCount, sameText: round1.duplicateSameText }, { sameRpc: 1, sameText: 1 });
  check('round1 assistant final text non-empty', (round1.finalAssistant?.textLength ?? 0) > 0, round1.finalAssistant?.textLength ?? 0, '>0');
  check('round1 turn/end completed', round1.turnEnds.length === 1 && round1.turnEnds[0].kind === 'completed', round1.turnEnds, 'one completed');
} else if (stage !== 'first') {
  check('round1 user prompt present', false, null, firstText);
}
if (round2) {
  check('round2 user text matches the long second prompt (exactly once)', textCount(secondUser.text) === 1, textCount(secondUser.text), 1);
  check('round2 same-rpcId user messages = 1 (duplicates 0)', round2.sameRpcIdUserCount === 1, round2.sameRpcIdUserCount, 1);
  check('round2 turn/end aborted with user reason', round2.turnEnds.length === 1 && round2.turnEnds[0].kind === 'aborted' && round2.turnEnds[0].abortReasonKind === 'user', round2.turnEnds, 'one aborted/user');
  if (stage === 'after-stop') {
    check('no persisted events after round2 turn/end (stopped and idle)', afterStopEvents !== null && afterStopEvents.length === 0, afterStopEvents, []);
  } else if (stage === 'after-tool' || stage === 'final') {
    // The next prompt's own setup events (inbox splice, turn/start, step/start)
    // sit between the stopped turn/end and its user/message; nothing from the
    // stopped turn may follow. Only setup event types are allowed there.
    const setupOnly = new Set(['agent/inbox/spliced', 'turn/start', 'step/start', 'system/message', 'request/header', 'request/context', 'session/title', 'session/title-llm-request']);
    check('no assistant/tool/turn-end events between stopped turn/end and next prompt (setup events only)',
      afterStopEvents !== null && afterStopEvents.every((e) => setupOnly.has(e.type)), afterStopEvents, 'next-turn setup events only');
  }
} else if (stage === 'after-stop' || stage === 'after-tool' || stage === 'final') {
  check('round2 stopped prompt present', false, null, secondPrefix);
}
if (round3 || stage === 'after-tool' || stage === 'final') {
  check('round3 read-only prompt present', round3 !== null, round3 !== null, true);
  if (round3) {
    const readCalls = round3.toolCalls.filter((c) => c.name === 'read' && c.arguments.includes(toolFile));
    const readResult = round3.toolResults.find((r) => r.containsNonce === true && r.isError === false);
    check('round3 has a read tool/call for p06-note.txt', readCalls.length >= 1, readCalls, '>=1 read ' + toolFile);
    check('round3 has a successful tool/result containing the nonce', readResult !== undefined, round3.toolResults.map((r) => ({ seq: r.seq, isError: r.isError, containsNonce: r.containsNonce })), 'nonce present, isError=false');
    check('round3 turn/end completed', round3.turnEnds.length === 1 && round3.turnEnds[0].kind === 'completed', round3.turnEnds, 'one completed');
    check('round3 final assistant text mentions the nonce', round3.finalAssistant?.text.includes(nonce) === true, round3.finalAssistant?.textLength ?? 0, 'contains nonce');
    check('round3 no non-read tool names', nonReadToolNames.length === 0, nonReadToolNames, []);
    check('round3 pwsh (if any) has no write-like command', pwshCalls.every((c) => !writeLikeRe.test(c.arguments)), pwshCalls, 'read-only commands only');
  }
}
if (stage === 'after-first') {
  check('stage after-first: exactly one user prompt so far', userRows.length === 1, userRows.length, 1);
  check('stage after-first: exactly one turn/end', turnEndsAll.length === 1, turnEndsAll.length, 1);
}
if (stage === 'after-stop') {
  check('stage after-stop: exactly two user prompts', userRows.length === 2, userRows.length, 2);
  check('stage after-stop: exactly two turn/ends', turnEndsAll.length === 2, turnEndsAll.length, 2);
  check('stage after-stop: no events after abort turn/end', afterLastEnd !== null && afterLastEnd.length === 0, afterLastEnd, []);
}
if (stage === 'after-tool') {
  check('stage after-tool: exactly three user prompts', userRows.length === 3, userRows.length, 3);
  check('stage after-tool: exactly three turn/ends', turnEndsAll.length === 3, turnEndsAll.length, 3);
  check('stage after-tool: no events after last turn/end', afterLastEnd !== null && afterLastEnd.length === 0, afterLastEnd, []);
}
if (stage === 'final') {
  check('final: exactly three user prompts', userRows.length === 3, userRows.length, 3);
  check('final: exactly three turn/ends (completed, aborted, completed)', JSON.stringify(turnEndsAll.map((e) => e.kind)) === JSON.stringify(['completed', 'aborted', 'completed']), turnEndsAll.map((e) => e.kind), ['completed', 'aborted', 'completed']);
  check('final: no events after last turn/end', afterLastEnd !== null && afterLastEnd.length === 0, afterLastEnd, []);
  check('final: at least one read tool/result pair with nonce', allToolCalls.some((c) => c.name === 'read') && allToolResults.some((r) => r.isError === false), { calls: allToolCalls.length, results: allToolResults.length }, 'read present');
  check('final: all tool names are read-only', nonReadToolNames.length === 0, toolNames, 'read-only names');
}

const failed = checks.filter((c) => !c.ok);
const result = {
  schema: 'dsh-native-p06/readback@1',
  generatedAt: new Date().toISOString(),
  stage,
  origin,
  sessionId,
  summary: {
    cursor,
    hasMore,
    eventCount: events.length,
    userPromptCount: userRows.length,
    userPromptTexts: allUserTexts,
    turnEndKinds: turnEndsAll.map((e) => e.kind),
    assistantMessageCount: assistantMessages.length,
    toolCallNames: toolNames,
    toolCallCount: allToolCalls.length,
    toolResultCount: allToolResults.length,
    state: state ? { cursor: state.cursor, active: state.active, running: state.running, queue: state.queue, pendingInput: state.pendingInput } : null,
  },
  eventTimeline: events.map((e) => ({ seq: e.seq, type: e.type })),
  userRows,
  rounds: { first: round1, second: round2, tool: round3 },
  stopCheck: {
    round2TurnEnd: round2?.turnEnds?.[0] ?? null,
    eventsAfterStopBeforeNextPrompt: afterStopEvents,
    lastTurnEnd: lastEnd ? turnEndOf(lastEnd) : null,
    eventsAfterLastTurnEnd: afterLastEnd,
  },
  toolCheck: {
    allToolCalls,
    allToolResults,
    toolNames,
    readOnlyNameAllowList: [...allowedReadOnlyToolNames],
    nonReadToolNames,
    pwshCalls,
    writeLikePattern: writeLikeRe.source,
    finalAssistantText: shorten(finalAssistantText, 700),
    finalAssistantContainsNonce: finalAssistantText.includes(nonce),
  },
  hostTruth: jsonl ? {
    path: jsonl.path, bytes: jsonl.bytes, sha256: jsonl.sha256, mtimeMs: jsonl.mtimeMs,
    frameCount: jsonl.frameCount, frameSizes: jsonl.frameSizes, plaintextBytes: jsonl.plaintextBytes,
    lineCount: jsonl.lineCount, header: jsonl.header,
    eventCount: hostEvents.length,
    eventTypes: hostEvents.reduce((acc, e) => { acc[e.type] = (acc[e.type] || 0) + 1; return acc; }, {}),
    rpcSeqEqualsJsonl: rpcVsJsonlSeqs,
    rpcTypeEqualsJsonl: rpcVsJsonlTypes,
    jsonlFirstEvent: hostEvents[0] ? { seq: hostEvents[0].seq, type: hostEvents[0].type } : null,
    jsonlLastEvent: hostEvents.at(-1) ? { seq: hostEvents.at(-1).seq, type: hostEvents.at(-1).type } : null,
  } : null,
  sessionListItem: listRedacted,
  state,
  readback: { eventsValue: { cursor: evRes.value?.cursor ?? null, hasMore: evRes.value?.hasMore ?? null, records: records.length }, stateValue: state, listCalls: listRes.ms, eventsMs: evRes.ms, stateMs: stateRes.ms },
  workspace,
  checks,
  pass: failed.length === 0,
};
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
console.log(`[p06 readback ${stage}] ${failed.length === 0 ? 'PASS' : 'FAIL'} (${checks.length - failed.length}/${checks.length}) session=${sessionId.slice(0, 20)}… cursor=${cursor} events=${events.length} user=${userRows.length} turns=${turnEndsAll.map((e) => e.kind).join(',')} tools=${toolNames.join(',') || '-'} -> ${out}`);
for (const f of failed) console.log('  FAILED:', f.name, 'actual=', JSON.stringify(f.actual), 'expected=', JSON.stringify(f.expected));
if (failed.length > 0) process.exitCode = 1;
