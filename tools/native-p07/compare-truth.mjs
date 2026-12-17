#!/usr/bin/env node
/**
 * Compare two read-only P0-07 Host truth snapshots (from truth.mjs).
 *
 * Usage:
 *   node tools/native-p07/compare-truth.mjs --before truth-a.json --after truth-b.json \
 *     --session A --out artifacts/native/P0-07/host/compare-01.json
 *
 * Reports user/assistant/turn counts & deltas, per-rpcId multiplicity,
 * duplicate rpcIds, new user/assistant/turn rows and JSONL cursor/hash drift.
 * Pure read of local evidence files: no network, no writes except --out.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const argv = process.argv.slice(2);
function arg(name, fallback) { const i = argv.indexOf(name); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback; }
const beforePath = resolve(arg('--before', ''));
const afterPath = resolve(arg('--after', ''));
const sessionKey = arg('--session', 'A');
const out = arg('--out', '');
if (!beforePath || !afterPath) throw new Error('--before and --after are required');
const before = JSON.parse(readFileSync(beforePath, 'utf8'));
const after = JSON.parse(readFileSync(afterPath, 'utf8'));
const b = before.targets?.[sessionKey];
const a = after.targets?.[sessionKey];
if (!b || !a) throw new Error('session key missing in truth snapshots');
const beforeSeq = new Set(b.events.seqs);
const afterSeq = new Set(a.events.seqs);
const newSeqs = a.events.seqs.filter((s) => !beforeSeq.has(s));
const goneSeqs = b.events.seqs.filter((s) => !afterSeq.has(s));

function multi(users) {
  const m = {};
  for (const u of users) {
    const k = u.rpcId ?? '<null>';
    m[k] = (m[k] || 0) + 1;
  }
  return m;
}
const rpcBefore = multi(b.summary.userMessages);
const rpcAfter = multi(a.summary.userMessages);
const duplicateRpcsAfter = Object.entries(rpcAfter).filter(([, n]) => n > 1).map(([rpcId, n]) => ({ rpcId, count: n }));
const newUsers = a.summary.userMessages.filter((u) => !b.summary.userMessages.some((x) => x.seq === u.seq));
const newAssistants = a.summary.assistantMessages.filter((x) => !b.summary.assistantMessages.some((y) => y.seq === x.seq));
const newTurns = a.summary.turnEnds.filter((x) => !b.summary.turnEnds.some((y) => y.seq === x.seq));

const result = {
  schema: 'dsh-native-p07/truth-compare@1',
  generatedAt: new Date().toISOString(),
  session: sessionKey,
  beforeLabel: before.label,
  afterLabel: after.label,
  counts: {
    before: {
      cursor: b.events.cursor, records: b.events.count,
      userMessages: b.summary.userMessages.length, injected: b.summary.injectedUserMessages.length,
      assistantMessages: b.summary.assistantMessages.length, turnEnds: b.summary.turnEnds.length,
      jsonlSha256: b.jsonl?.sha256 ?? null, jsonlLineCount: b.jsonl?.lineCount ?? null,
    },
    after: {
      cursor: a.events.cursor, records: a.events.count,
      userMessages: a.summary.userMessages.length, injected: a.summary.injectedUserMessages.length,
      assistantMessages: a.summary.assistantMessages.length, turnEnds: a.summary.turnEnds.length,
      jsonlSha256: a.jsonl?.sha256 ?? null, jsonlLineCount: a.jsonl?.lineCount ?? null,
    },
    delta: {
      userMessages: a.summary.userMessages.length - b.summary.userMessages.length,
      assistantMessages: a.summary.assistantMessages.length - b.summary.assistantMessages.length,
      turnEnds: a.summary.turnEnds.length - b.summary.turnEnds.length,
    },
  },
  sequences: { newSeqs, goneSeqs, newEventTypes: newSeqs.map((s) => a.events.types[a.events.seqs.indexOf(s)]) },
  rpcMultiplicity: { before: rpcBefore, after: rpcAfter, duplicateRpcsAfter },
  newUsers: newUsers.map((u) => ({ seq: u.seq, rpcId: u.rpcId, sourceKind: u.sourceKind, textLen: u.textLen, textSha256: u.textSha256, text: u.text })),
  newAssistants: newAssistants.map((x) => ({ seq: x.seq, turn: x.turn, step: x.step, textLen: x.textLen, textSha256: x.textSha256, tail: x.tail })),
  newTurnEnds: newTurns,
  checks: {
    noShrinkingEventSet: goneSeqs.length === 0,
    noDuplicateRpcIdsAfter: duplicateRpcsAfter.length === 0,
    jsonlSeqEqual: a.jsonl?.rpcVsJsonlSeqsEqual ?? null,
    jsonlTypesEqual: a.jsonl?.rpcVsJsonlTypesEqual ?? null,
  },
};

if (out) {
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(resolve(out), JSON.stringify(result, null, 2) + '\n');
}
console.log(JSON.stringify(result, null, 2));
