// red-verifier round2: read-only runtime-session snapshot for the P2 target session.
// Decodes the isolated Host's zstd-multi-frame JSONL (no writes, no Host RPC,
// no UI input, no credentials read). The cwd key/path is intentionally not
// printed. Output: runtime-session-facts-round2.txt.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { zstdDecompressSync } from 'node:zlib';
import { extractHistoryView, planOlderPage } from '../../../../app/entry/src/main/ets/core/protocol/history.ts';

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
      const last = bh & 1, type = (bh >> 1) & 3, size = bh >> 3;
      if (type === 1) off += 1; else off += size;
      if (last) break;
    }
    if (checksum) off += 4;
    parts.push(buf.subarray(start, off));
  }
  return parts;
}

const lines = [];
lines.push('== red-verifier round2 read-only runtime session snapshot (P2 target session) ==');
lines.push('capturedAt: ' + new Date().toISOString());
lines.push('access: read-only decode of isolated Host JSONL in %TEMP%; no Host RPC, no credentials, no UI/device input');
lines.push('location: %TEMP%\\dsh-native-p04\\home\\sessions\\<cwd-key>\\<sessionId>\\session.v4.jsonl.zstd (cwd key/path not printed)');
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
const minSeq = raw[0].seq;
const maxSeq = raw[raw.length - 1].seq;
const makeBlocked = planOlderPage(maxSeq, recs, true, 6);
lines.push('header: type=' + header.type + ' version=' + header.version + ' sessionId=' + header.id + ' (cwd not printed)');
lines.push('zstd frames: ' + frameList.length + '; decoded lines: ' + all.length + ' (1 header + ' + raw.length + ' events)');
lines.push('event seq: ' + minSeq + '..' + maxSeq + '; contiguous=' + seqOk);
lines.push('event types: ' + JSON.stringify(typeCounts));
lines.push('extractHistoryView counts: ' + JSON.stringify(view.counts));
lines.push('extractHistoryView entries: ' + view.entries.length + '; first visible seq=' + view.entries[0]?.seq + '; last visible seq=' + view.entries[view.entries.length - 1]?.seq);
lines.push('entry kinds: ' + JSON.stringify(view.entries.reduce((a, e) => { a[e.kind] = (a[e.kind] || 0) + 1; return a; }, {})));
lines.push('planOlderPage(throughSeq=' + maxSeq + ', records, hasMore=true, maxMessages=6) -> ' + JSON.stringify(makeBlocked));
lines.push('source reason: history.ts:313-315 returns null when records[0].seq <= 0; here records[0].seq=' + minSeq + '.');
lines.push('cross-check: round2 evidence dumps are at 18:35-18:39: fix-stream-03 footer 93, fix-live-05 footer 88, final-02 footer 79, final-07 footer 27, final-table-task/final-heading-quote header 104/11/11/hidden82. Current persisted counts are events/user/assistant/toolCalls+toolResults/hiddenEvents=' + view.counts.events + '/' + view.counts.user + '/' + view.counts.assistant + '/' + (view.counts.toolCalls + view.counts.toolResults) + '/' + view.counts.hiddenEvents + '.');
lines.push('cross-check: current persisted length should be >= the last screenshot header (104 events); if it differs, this snapshot is later than the 18:39 evidence window.');
lines.push('caution: the JSONL can change if the Host/session changes; this is a read-only snapshot taken during this audit. No secret/credential value is read or written.');
const out = lines.join('\n') + '\n';
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
fs.writeFileSync(path.join(here, 'runtime-session-facts-round2.txt'), out);
process.stdout.write(out);
