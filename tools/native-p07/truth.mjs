#!/usr/bin/env node
/**
 * P0-07 read-only Host truth snapshot for recovery sessions A/B.
 *
 * Reads (never writes):
 *   - official pairing (in-memory cookie) -> read-only RPC:
 *     session/list, session/state, session/events(maxMessages=1000)
 *   - the isolated DSH_HOME session JSONL (zstd multi-frame) for both sessions
 *
 * Usage:
 *   node tools/native-p07/truth.mjs --label before-host-restart \
 *     --sessionA session-... --sessionB session-... \
 *     --out artifacts/native/P0-07/host/truth-before-host-restart.json
 *
 * No prompt/cancel/create/rename/delete is ever sent; owner URL/token and
 * runtime paths are redacted; no cookie is written to disk.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zstdDecompressSync } from 'node:zlib';
import {
  pairRemote,
  createRpcClient,
  listSessions,
  getEvents,
  getState,
  joinTextBlocks,
  readOwnerInfo,
} from '../native-p05/prompt.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const argv = process.argv.slice(2);
function arg(name, fallback) {
  const at = argv.indexOf(name);
  return at >= 0 && at + 1 < argv.length ? argv[at + 1] : fallback;
}
const runtime = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p04')));
const label = arg('--label', 'snapshot');
const sessionA = arg('--sessionA', '');
const sessionB = arg('--sessionB', '');
const out = resolve(arg('--out', join(REPO, 'artifacts', 'native', 'P0-07', 'host', `truth-${label}.json`)));
const originOverride = arg('--origin', '');
const sessionsRoot = join(runtime, 'home', 'sessions');

function sha256(data) { return createHash('sha256').update(data).digest('hex'); }
function redact(value) {
  if (typeof value !== 'string') return value;
  return value
    .split(runtime).join('<RUNTIME>')
    .split(join(tmpdir(), 'dsh-p0-test', 'native-p04')).join('<TEST_ROOT>')
    .split(tmpdir()).join('<TEMP>')
    .split('C:\\Users\\sun\\AppData\\Local\\Temp\\dsh-p0-test\\native-p04').join('<TEST_ROOT>')
    .split(/C-Users-sun-AppData-Local-Temp-dsh-p0-test-native-p04-[ab]-same-name/).join('<TEST_ROOT_ENCODED>');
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

// Zstd multi-frame reader (same container logic as P0-06 readback / dsh zstd.ts).
const ZSTD_MAGIC = 0xfd2fb528;
function scanZstdFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset < buffer.length) {
    const start = offset;
    if (buffer.length - offset < 4) throw new Error(`torn zstd header at byte ${offset}`);
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error(`invalid frame magic at byte ${start}`);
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
function findSessionFile(root, sid) {
  if (!existsSync(root)) return null;
  const stack = [root];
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
function decodeJsonl(abs) {
  const buffer = readFileSync(abs);
  const frames = scanZstdFrames(buffer);
  const parts = frames.map(({ start, end }) => zstdDecompressSync(buffer.subarray(start, end)));
  const plaintext = Buffer.concat(parts).toString('utf8');
  const rawLines = plaintext.split('\n');
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') rawLines.pop();
  const rows = rawLines.map((line) => JSON.parse(line));
  if (rows.length === 0 || rows[0].type !== 'session') throw new Error('session log lacks header');
  return {
    path: redact(abs),
    bytes: buffer.length,
    sha256: sha256(buffer),
    mtimeMs: statSync(abs).mtimeMs,
    frameCount: frames.length,
    lineCount: rows.length,
    header: redactDeep(rows[0]),
    events: rows.slice(1),
  };
}
function eventOf(record) { return record && record.event ? record.event : record; }
function summarize(events) {
  const users = [];
  const injected = [];
  const assistants = [];
  const turnEnds = [];
  const types = {};
  for (const raw of events) {
    const ev = eventOf(raw);
    types[ev.type] = (types[ev.type] || 0) + 1;
    if (ev.type === 'user/message') {
      const src = ev.data?.source ?? {};
      const text = joinTextBlocks(ev.data?.content);
      const row = {
        seq: ev.seq, rpcId: src.rpcId ?? null, sourceKind: src.kind ?? null,
        textLen: text.length, textSha256: sha256(text), text: redact(text),
      };
      if (src.kind === 'user' || (src.kind === undefined && typeof src.rpcId === 'string')) users.push(row);
      else injected.push(row);
    } else if (ev.type === 'assistant/message') {
      const text = joinTextBlocks(ev.data?.message?.content);
      assistants.push({
        seq: ev.seq, turn: ev.data?.turn ?? null, step: ev.data?.step ?? null,
        textLen: text.length, textSha256: sha256(text), tail: redact(text.slice(-90)),
      });
    } else if (ev.type === 'turn/end') {
      const reason = ev.data?.reason ?? {};
      turnEnds.push({
        seq: ev.seq, turn: ev.data?.turn ?? null, kind: reason.kind ?? null,
        abortReason: reason?.reason?.kind ?? null,
        errorCode: reason?.error?.code ?? null,
      });
    }
  }
  return { types, userMessages: users, injectedUserMessages: injected, assistantMessages: assistants, turnEnds };
}

const owner = readOwnerInfo(runtime);
const origin = (originOverride || owner.origin || 'http://2.0.1.3:3092').replace(/\/+$/, '');
const secrets = [];
const paired = await pairRemote({ runtime, origin, secrets });
const client = createRpcClient(origin, paired.cookie);

const listRes = await listSessions(client);
const items = Array.isArray(listRes?.value?.items) ? listRes.value.items : [];
const wanted = [sessionA, sessionB].filter(Boolean);
const targets = {};
for (const sid of wanted) {
  const key = sid === sessionA ? 'A' : 'B';
  const item = items.find((it) => it.sessionId === sid) ?? null;
  const evRes = await getEvents(client, sid, { maxMessages: 1000 });
  const stRes = await getState(client, sid);
  const evs = Array.isArray(evRes?.value?.records) ? evRes.value.records : [];
  const jsonlFile = findSessionFile(sessionsRoot, sid);
  let jsonl = null;
  if (jsonlFile) {
    try {
      const decoded = decodeJsonl(jsonlFile);
      const seqs = decoded.events.map((e) => e.seq);
      const rpcSeqs = evs.map((r) => eventOf(r).seq);
      const types = decoded.events.map((e) => e.type);
      const rpcTypes = evs.map((r) => eventOf(r).type);
      jsonl = {
        path: decoded.path, bytes: decoded.bytes, sha256: decoded.sha256, mtimeMs: decoded.mtimeMs,
        frameCount: decoded.frameCount, lineCount: decoded.lineCount, eventCount: decoded.events.length,
        firstSeq: seqs[0] ?? null, lastSeq: seqs[seqs.length - 1] ?? null,
        rpcVsJsonlSeqsEqual: JSON.stringify(seqs) === JSON.stringify(rpcSeqs),
        rpcVsJsonlTypesEqual: JSON.stringify(types) === JSON.stringify(rpcTypes),
        header: decoded.header,
      };
    } catch (error) {
      jsonl = { path: redact(jsonlFile), error: String(error?.message ?? error) };
    }
  }
  targets[key] = {
    sessionId: sid,
    listItem: item ? {
      sessionId: item.sessionId ?? null, title: item.title ?? null, cwd: redact(item.cwd ?? item.workspace ?? ''),
      createdAt: item.createdAt ?? null, updatedAt: item.updatedAt ?? null,
    } : null,
    events: {
      ok: evRes.ok, httpStatus: evRes.httpStatus, cursor: evRes.value?.cursor ?? null,
      count: evs.length, hasMore: evRes.value?.hasMore ?? null,
      seqs: evs.map((r) => eventOf(r).seq),
      types: evs.map((r) => eventOf(r).type),
      error: evRes.ok ? null : redact(JSON.stringify(evRes.error ?? null)),
    },
    state: stRes.ok ? redactDeep(stRes.value) : { ok: false, error: redact(JSON.stringify(stRes.error ?? null)) },
    summary: summarize(evs),
    jsonl,
  };
}

const result = {
  schema: 'dsh-native-p07/truth@1',
  generatedAt: new Date().toISOString(),
  label,
  origin,
  runtime: '<RUNTIME>',
  readOnly: {
    rpcs: ['session/list', 'session/state', 'session/events'],
    pairing: 'official pairing; cookie kept in memory only (not written)',
    note: 'No prompt/cancel/create/rename/delete; raw JSONL read directly from isolated DSH_HOME.',
  },
  list: {
    ok: listRes.ok, httpStatus: listRes.httpStatus, count: items.length,
    sessionIds: items.map((it) => it.sessionId ?? null),
    targetsPresent: { A: Boolean(targets.A?.listItem), B: Boolean(targets.B?.listItem) },
  },
  targets,
  checks: {
    A_state_ok: targets.A ? targets.A.events.ok : null,
    B_state_ok: targets.B ? targets.B.events.ok : null,
    A_jsonl_seq_equal: targets.A?.jsonl?.rpcVsJsonlSeqsEqual ?? null,
    B_jsonl_seq_equal: targets.B?.jsonl?.rpcVsJsonlSeqsEqual ?? null,
  },
};
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({
  out, label, listCount: items.length,
  A: targets.A ? { cursor: targets.A.events.cursor, count: targets.A.events.count, users: targets.A.summary.userMessages.length, assistants: targets.A.summary.assistantMessages.length, turns: targets.A.summary.turnEnds.length, jsonl: targets.A.jsonl?.sha256 ?? null } : null,
  B: targets.B ? { cursor: targets.B.events.cursor, count: targets.B.events.count, users: targets.B.summary.userMessages.length, assistants: targets.B.summary.assistantMessages.length, turns: targets.B.summary.turnEnds.length, jsonl: targets.B.jsonl?.sha256 ?? null } : null,
}, null, 2));
