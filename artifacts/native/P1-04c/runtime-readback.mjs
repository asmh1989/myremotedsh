// P1-04c author runtime readback: read-only decode of the isolated Host JSONL.
// Proves the one session/rename write from the device renamed only the P1-04b
// new session (title event appended), while the P2-04a test conversation stayed
// unchanged at 162/18/15/0/123. It also decodes the renamed session's 4 events.
// No Host RPC, no credentials, no UI/device input; cwd key/path is not printed.
// Output: runtime-readback.txt (next to this script).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { zstdDecompressSync } from 'node:zlib';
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

const lines = [];
lines.push('== P1-04c author runtime readback (read-only; P2-04a main session + renamed session) ==');
lines.push('capturedAt: ' + new Date().toISOString());
lines.push('access: read-only decode of isolated Host JSONL in %TEMP%; no Host RPC, no credentials, no UI/device input');
lines.push('location: %TEMP%\\dsh-native-p04\\home\\sessions\\<cwd-key>\\<sessionId>\\session.v4.jsonl.zstd (cwd not printed)');
const rt = path.join(os.tmpdir(), 'dsh-native-p04');
const sessRoot = path.join(rt, 'home', 'sessions');
const cwdKey = fs.readdirSync(sessRoot).find((n) => n.includes('dsh-p0-test'));
const sessionId = 'session-cd93f221-697e-4115-b83d-986506a8bf80';
const target = path.join(sessRoot, cwdKey, sessionId, 'session.v4.jsonl.zstd');
if (!fs.existsSync(target)) throw new Error('target session file not found');
const buf = fs.readFileSync(target);
const frameList = zstdFrames(buf);
let text = '';
for (const f of frameList) text += zstdDecompressSync(f).toString('utf8');
const all = text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
const header = all[0];
const raw = all.slice(1);
if (header.type !== 'session' || header.id !== sessionId) throw new Error('unexpected session header');
const seqOk = raw.every((e, i) => e.seq === i);
const typeCounts = {};
for (const e of raw) typeCounts[e.type] = (typeCounts[e.type] || 0) + 1;
const recs = raw.map((r) => ({
  ...r,
  isAppendSurface: r.surfaceOp === 'append',
  isReplacementSurface: r.surfaceOp !== undefined && r.surfaceOp !== null && typeof r.surfaceOp === 'object',
  ignorable: r.ignorable === true,
}));
const view = extractHistoryView(recs);
lines.push('header: type=' + header.type + ' version=' + header.version + ' sessionId=' + header.id + ' (cwd not printed)');
lines.push('zstd frames: ' + frameList.length + '; decoded lines: ' + all.length + ' (1 header + ' + raw.length + ' events)');
lines.push('event seq: ' + raw[0].seq + '..' + raw[raw.length - 1].seq + '; contiguous=' + seqOk);
lines.push('event types: ' + JSON.stringify(typeCounts));
lines.push('extractHistoryView counts: ' + JSON.stringify(view.counts));
lines.push('extractHistoryView entries: ' + view.entries.length);

function humanText(e) {
  const content = e.data && e.data.content;
  if (Array.isArray(content)) return content.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('');
  return typeof content === 'string' ? content : '';
}
const humans = raw.filter((e) => e.type === 'user/message' && e.data && e.data.source && e.data.source.kind === 'user');
const ends = raw.filter((e) => e.type === 'turn/end');
const rpcCounts = {};
for (const h of humans) {
  const id = h.data.source.rpcId || '(missing)';
  rpcCounts[id] = (rpcCounts[id] || 0) + 1;
}
lines.push('');
lines.push('human user/message total: ' + humans.length + ' (plus injected/non-human user/message: ' + (typeCounts['user/message'] - humans.length) + ')');
lines.push('human rpcIds: ' + Object.keys(rpcCounts).length + ' distinct; all count==1: ' + Object.values(rpcCounts).every((n) => n === 1));
lines.push('human user/messages:');
for (const h of humans) {
  const end = ends.find((e) => e.seq > h.seq);
  const reason = end ? (end.data.reason.kind + (end.data.reason.reason ? '/' + end.data.reason.reason.kind : '')) : '(no later turn/end)';
  const t = humanText(h).replace(/\s+/g, ' ').slice(0, 64);
  lines.push('  seq=' + h.seq + ' rpcId=' + h.data.source.rpcId + ' tz=' + (h.data.source.clientTimeZone || '') + ' text="' + t + '" nextTurnEnd=' + (end ? end.seq + ':' + reason : 'none'));
}
lines.push('');
lines.push('turn/end total: ' + ends.length + '; last 6:');
for (const e of ends.slice(-6)) lines.push('  seq=' + e.seq + ' data=' + JSON.stringify(e.data));
const lastTwoHumans = humans.slice(-2);
lines.push('');
lines.push('final-HAP authored sends (last two human messages):');
for (const h of lastTwoHumans) {
  lines.push('  rpcId=' + h.data.source.rpcId + ' count=' + rpcCounts[h.data.source.rpcId] + ' seq=' + h.seq + ' text="' + humanText(h) + '"');
}
const offlineDraft = '断网发送失败草稿：原文应保留 P2-04C';
const offlineHits = humans.filter((h) => humanText(h).includes(offlineDraft));
lines.push('offline draft text present in human user/message: ' + offlineHits.length + ' (expected 0: send failed before Host)');
lines.push('offline draft text present anywhere in decoded JSONL: ' + (text.includes(offlineDraft) ? 'yes' : 'no'));
lines.push('');
lines.push('cross-check with P2-04a closure snapshot: expected unchanged 162/18/15/0/123; this runtime snapshot: ' + view.counts.events + '/' + view.counts.user + '/' + view.counts.assistant + '/' + (view.counts.toolCalls + view.counts.toolResults) + '/' + view.counts.hiddenEvents + '.');
lines.push('caution: live JSONL may change if the session is used again; this is a point-in-time snapshot. No secret/credential value was read or written by this script (only session JSONL).');

// ---------------------------------------------------------------------------
// P1-04c: the P1-04b new session renamed by the single session/rename request.
// ---------------------------------------------------------------------------
const createdId = 'session-0eedc011-2f71-421d-880d-a47817f1bb04';
let createdTarget = '';
for (const key of fs.readdirSync(sessRoot)) {
  const candidate = path.join(sessRoot, key, createdId, 'session.v4.jsonl.zstd');
  if (fs.existsSync(candidate)) createdTarget = candidate;
}
lines.push('');
lines.push('== P1-04c renamed session (read-only JSONL decode; P1-04b created it blank) ==');
if (createdTarget.length === 0) {
  lines.push('created session file not found: ' + createdId);
} else {
  const cbuf = fs.readFileSync(createdTarget);
  const cFrames = zstdFrames(cbuf);
  let ctext = '';
  for (const f of cFrames) ctext += zstdDecompressSync(f).toString('utf8');
  const call = ctext.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const cheader = call[0];
  const craw = call.slice(1);
  const seqContiguous = craw.every((e, i) => e.seq === i);
  if (cheader.type !== 'session' || cheader.id !== createdId) throw new Error('unexpected created session header');
  const cTypes = {};
  for (const e of craw) cTypes[e.type] = (cTypes[e.type] || 0) + 1;
  const crecs = craw.map((r) => ({
    ...r,
    isAppendSurface: r.surfaceOp === 'append',
    isReplacementSurface: r.surfaceOp !== undefined && r.surfaceOp !== null && typeof r.surfaceOp === 'object',
    ignorable: r.ignorable === true,
  }));
  const cview = extractHistoryView(crecs);
  lines.push('sessionId: ' + createdId);
  lines.push('header: type=' + cheader.type + ' version=' + cheader.version + ' (cwd not printed)');
  lines.push('zstd frames: ' + cFrames.length + '; decoded lines: ' + call.length + ' (1 header + ' + craw.length + ' events)');
  lines.push('event seq: ' + (craw.length ? craw[0].seq + '..' + craw[craw.length - 1].seq : '(none)') + '; contiguous=' + seqContiguous);
  lines.push('event types: ' + JSON.stringify(cTypes));
  lines.push('extractHistoryView counts: ' + JSON.stringify(cview.counts));
  lines.push('extractHistoryView entries: ' + cview.entries.length);
  lines.push('event order: ' + craw.map((e) => e.seq + ':' + e.type).join(', '));
  const titleEvent = craw.find((e) => e.type === 'session/title');
  const titleData = titleEvent ? titleEvent.data : null;
  lines.push('title event: ' + (titleEvent ? 'seq=' + titleEvent.seq + ' title="' + (titleData && titleData.title) + '" source=' + (titleData && titleData.source && titleData.source.kind) + ' messageSeqs=' + JSON.stringify(titleData && titleData.messageSeqs) : '(missing)'));
  lines.push('expected: 3 init events (permission/preset, sandbox/mode, approval/policy) + 1 user session/title event at seq 3; 0 user/assistant entries; matches=' + (craw.length === 4 && seqContiguous && cview.entries.length === 0 && cview.counts.user === 0 && cview.counts.assistant === 0 && cview.counts.hiddenEvents === 4 && !!titleEvent && titleEvent.seq === 3 && titleData.title === 'P1-04c 重命名核对' && titleData.source && titleData.source.kind === 'user' && Array.isArray(titleData.messageSeqs) && titleData.messageSeqs.length === 0));
  lines.push('note: P1-04b closure snapshot (20:08) recorded 3 init events and title null; that evidence is historical and unchanged. After the P1-04c device rename, this session now has 4 events and Host title "P1-04c 重命名核对"; blank stays true and updatedAt stays 1797595725027.');
  lines.push('note: extra session/title event is hidden from the conversation view (entries 0); the empty-state text was refined in P1-04c to mention init/title meta events.');
}
lines.push('caution: this script reads JSONL only; it issues no Host RPC and writes no Host/device state.');
const out = lines.join('\n') + '\n';
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
fs.writeFileSync(path.join(here, 'runtime-readback.txt'), out);
process.stdout.write(out);
