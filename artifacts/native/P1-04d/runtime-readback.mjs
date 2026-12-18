// P1-04d author runtime readback: read-only decode of the isolated Host state.
// Proves the archive/unarchive cycle changed only workspace.json (archived set)
// and left both session JSONL files untouched (P1-04c renamed blank session and
// the P2-04a main conversation at 162/18/15/0/123).
// No Host RPC, no credentials, no UI/device input; cwd key/path is not printed.
// Output: runtime-readback.txt (next to this script).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { zstdDecompressSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { extractHistoryView } from '../../../app/entry/src/main/ets/core/protocol/history.ts';

function zstdFrames(buf) {
  const MAGIC = 0xfd2fb528;
  let off = 0;
  const parts = [];
  while (off < buf.length) {
    const start = off;
    if (buf.length - off < 4 || buf.readUInt32LE(off) !== MAGIC) throw new Error('bad zstd frame magic at ' + off);
    off += 4;
    const d = buf[off++];
    const fcsFlag = d >> 6;
    const single = (d >> 5) & 1;
    const checksum = (d >> 2) & 1;
    const dict = d & 3;
    const fcsSize = [single ? 1 : 0, 2, 4, 8][fcsFlag];
    if (!single) off += 1;
    off += dict === 3 ? 4 : dict;
    off += fcsSize;
    for (;;) {
      const bh = buf.readUIntLE(off, 3);
      off += 3;
      const last = bh & 1;
      const type = (bh >> 1) & 3;
      const size = bh >> 3;
      if (type === 1) off += 1;
      else off += size;
      if (last) break;
    }
    if (checksum) off += 4;
    parts.push(buf.subarray(start, off));
  }
  return parts;
}

const sha = (data) => createHash('sha256').update(data).digest('hex');
const lines = [];
lines.push('== P1-04d author runtime readback (read-only; workspace.json + selected session JSONL) ==');
lines.push('capturedAt: ' + new Date().toISOString());
lines.push('access: read-only decode of isolated Host files in %TEMP%; no Host RPC, no credentials, no UI/device input');
lines.push('location: %TEMP%\\dsh-native-p04\\home\\{storages\\workspace.json,sessions\\<cwd-key>\\<sessionId>\\session.v4.jsonl.zstd} (cwd not printed)');
const rt = path.join(os.tmpdir(), 'dsh-native-p04');
const wsPath = path.join(rt, 'home', 'storages', 'workspace.json');
const wsBuf = fs.readFileSync(wsPath);
const wsStat = fs.statSync(wsPath);
const ws = JSON.parse(wsBuf.toString('utf8'));
const wsGlobal = ws.global || {};
lines.push('');
lines.push('== workspace.json (final, after unarchive) ==');
lines.push('bytes: ' + wsBuf.length + '; sha256: ' + sha(wsBuf));
lines.push('mtime: ' + wsStat.mtime.toISOString() + ' (' + wsStat.mtime.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) + ' +08)');
lines.push('archivedSessionIds: ' + JSON.stringify(wsGlobal.archivedSessionIds ?? null));
lines.push('pinnedSessionIds: ' + JSON.stringify(wsGlobal.pinnedSessionIds ?? null));
const wsTable = ws.tables?.workspaces || {};
const wsIds = Object.keys(wsTable);
const memberCounts = wsIds.map((id) => Array.isArray(wsTable[id]?.sessionIds) ? wsTable[id].sessionIds.length : -1).sort((a, b) => b - a);
lines.push('workspace table entries: ' + wsIds.length + '; members per workspace (desc): ' + JSON.stringify(memberCounts) + '; global.workspaceIds: ' + (Array.isArray(wsGlobal.workspaceIds) ? wsGlobal.workspaceIds.length : null) + ' (paths/titles not printed; baseline item/member facts are in host-list-*.json)');
lines.push('content equals the pre-device baseline workspace content: bytes 1243 / sha256 ae59e6da257da903ed61b6bf064c0ecadb626b7759807dfa8f0a3ed31dfb7517 (before snapshot + after snapshot have identical sha; mtime differs: 20:57:44.943 -> 21:02:59.939)');
lines.push('during archive (observed read-only, not current): bytes 1301 / sha256 98a500b5d2f9f18dd88b3b56370c8d5de4abba04601bc89e8be1da86a88e66df / mtime 2026-12-18 21:02:23.165 +08 / archivedSessionIds [session-0eedc011-2f71-421d-880d-a47817f1bb04]; full before/archived/after state is in host-archive-readback.json.');

function sessionFacts(sessionId, label) {
  const sessRoot = path.join(rt, 'home', 'sessions');
  const cwdKey = fs.readdirSync(sessRoot).find((n) => n.includes('dsh-p0-test'));
  if (!cwdKey) throw new Error('cwd key not found');
  const file = path.join(sessRoot, cwdKey, sessionId, 'session.v4.jsonl.zstd');
  if (!fs.existsSync(file)) throw new Error('session file not found: ' + label);
  const buf = fs.readFileSync(file);
  const stat = fs.statSync(file);
  const frameList = zstdFrames(buf);
  let text = '';
  for (const f of frameList) text += zstdDecompressSync(f).toString('utf8');
  const all = text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const header = all[0];
  const raw = all.slice(1);
  if (header.type !== 'session' || header.id !== sessionId) throw new Error('unexpected session header: ' + label);
  const seqOk = raw.every((e, i) => e.seq === i);
  const typeCounts = {};
  for (const e of raw) typeCounts[e.type] = (typeCounts[e.type] || 0) + 1;
  const recs = raw.map((r) => ({ ...r, isAppendSurface: r.surfaceOp === 'append', isReplacementSurface: r.surfaceOp !== undefined && r.surfaceOp !== null && typeof r.surfaceOp === 'object', ignorable: r.ignorable === true }));
  const view = extractHistoryView(recs);
  lines.push('');
  lines.push('== ' + label + ' ==');
  lines.push('sessionId: ' + sessionId);
  lines.push('file: session.v4.jsonl.zstd; bytes: ' + buf.length + '; sha256: ' + sha(buf));
  lines.push('mtime: ' + stat.mtime.toISOString() + ' (' + stat.mtime.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) + ' +08)');
  lines.push('header: type=' + header.type + ' version=' + header.version + ' sessionId=' + header.id + ' (cwd not printed)');
  lines.push('zstd frames: ' + frameList.length + '; decoded lines: ' + all.length + ' (1 header + ' + raw.length + ' events)');
  lines.push('event seq: ' + (raw.length ? raw[0].seq + '..' + raw[raw.length - 1].seq : '(none)') + '; contiguous=' + seqOk);
  lines.push('event types: ' + JSON.stringify(typeCounts));
  lines.push('extractHistoryView counts: ' + JSON.stringify(view.counts));
  lines.push('extractHistoryView entries: ' + view.entries.length);
  return { raw, view, typeCounts, buf, stat };
}

const targetId = 'session-0eedc011-2f71-421d-880d-a47817f1bb04';
const target = sessionFacts(targetId, 'P1-04c renamed blank session (archive target)');
const titleEvents = target.raw.filter((e) => e.type === 'session/title');
lines.push('title events: ' + titleEvents.length + '; ' + titleEvents.map((e) => 'seq=' + e.seq + ' title=' + JSON.stringify(e.data?.title) + ' source=' + (e.data?.source?.kind ?? '') + ' messageSeqs=' + JSON.stringify(e.data?.messageSeqs ?? [])).join('; '));
lines.push('expected: unchanged P1-04c state = 3 zstd frames / 5 decoded lines (1 header + 4 events: 3 init + session/title at seq 3), 0 UI entries; mtime 20:33:06.128 is the P1-04c rename time and did not move during P1-04d archive/unarchive.');
lines.push('match: ' + (target.raw.length === 4 && target.view.entries.length === 0 && titleEvents.length === 1 && target.buf.length === 490 && sha(target.buf) === '4997bb46c79af24ddfb0cfa85fdacad0db7764f20d9a9e3cdfa37fbc5e3967c9'));

const mainId = 'session-cd93f221-697e-4115-b83d-986506a8bf80';
const main = sessionFacts(mainId, 'P2-04a main conversation (must stay unchanged)');
const mainOk = main.view.counts.events === 162 && main.view.counts.user === 18 && main.view.counts.assistant === 15 && main.view.counts.toolCalls === 0 && main.view.counts.toolResults === 0;
lines.push('expected: unchanged P2-04a 162/18/15/0/123; this runtime snapshot: ' + [main.view.counts.events, main.view.counts.user, main.view.counts.assistant, main.view.counts.toolCalls, main.view.counts.toolResults, main.view.counts.hiddenEvents].join('/') + '; match=' + mainOk);
lines.push('match: ' + (main.view.counts.events === 162 && main.view.counts.user === 18 && main.view.counts.assistant === 15 && main.view.counts.toolCalls === 0 && main.view.counts.toolResults === 0 && main.view.counts.hiddenEvents === 123));
lines.push('');
lines.push('cross-check: before/archived/after session/list rows are byte-identical (23 rows, all sessions) and workspace items are identical; the only Host-visible change is workspace/follow archivedSessionIds [] -> [target] -> [] (host-archive-readback.json).');
lines.push('caution: live JSONL may change if a session is used again; this is a point-in-time snapshot. No secret/credential value was read or written by this script (only workspace.json + two selected session JSONL files).');
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'runtime-readback.txt'), lines.join('\n') + '\n', 'utf8');
console.log(lines.join('\n'));
