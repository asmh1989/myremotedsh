#!/usr/bin/env node
/**
 * P0-05 pure-reducer replay against the captured real-Host S_REF frames.
 *
 * Reads artifacts/native/P0-05/reference/s-ref-frames.json (p05-wire capture:
 * one real `session/control` baseline + projections and one real
 * `session/follow` snapshot + events + assistant-stream frames while two real
 * model prompts completed) and feeds every `item.value` through the exact
 * reducers the HarmonyOS app uses (app/entry/src/main/ets/core/protocol/
 * stream.ts). No network, no Host, no device needed.
 *
 * Expected (from the reference report):
 *   follow : snapshot cursor=3 records=4; cursor=25 records=26 appended=22;
 *            22 event frames; 14 assistant-stream frames (2 start / 10 chunk /
 *            2 end), revisions 1..14 contiguous, text "流参考一流参考二",
 *            outcome committed@23.
 *   control: 1 baseline (6 projections), 22 projections, 45 changes,
 *            last seq 25.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import {
  applyControlValue,
  applyFollowValue,
  createControlState,
  createFollowState,
} from '../../app/entry/src/main/ets/core/protocol/stream.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..', '..');
const src = join(repo, 'artifacts', 'native', 'P0-05', 'reference', 's-ref-frames.json');
const dst = join(repo, 'artifacts', 'native', 'P0-05', 'reference', 'reducer-replay.json');
const raw = JSON.parse(readFileSync(src, 'utf8'));

const checks = [];
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  checks.push({ name, ok, actual, expected });
}

let follow = createFollowState();
let control = createControlState();
let t = 0;
let followNonItem = 0;
let controlNonItem = 0;
let followInvalid = 0;
let controlInvalid = 0;
for (const f of raw.followFrames) {
  if (f.json?.type !== 'item') { followNonItem += 1; continue; }
  const r = applyFollowValue(follow, f.json.value, ++t);
  follow = r.state;
  if (!r.ok) { followInvalid += 1; console.log('follow invalid:', r.problem, JSON.stringify(f.json.value).slice(0, 160)); }
}
for (const f of raw.controlFrames) {
  if (f.json?.type !== 'item') { controlNonItem += 1; continue; }
  const r = applyControlValue(control, f.json.value, ++t);
  control = r.state;
  if (!r.ok) { controlInvalid += 1; console.log('control invalid:', r.problem, JSON.stringify(f.json.value).slice(0, 160)); }
}

check('follow frames all item', followNonItem, 0);
check('control frames all item', controlNonItem, 0);
check('follow invalid values', followInvalid, 0);
check('control invalid values', controlInvalid, 0);
check('follow phase', follow.phase, 'live');
check('follow snapshot cursor', follow.snapshotCursor, 3);
check('follow snapshot records', follow.snapshotRecords, 4);
check('follow snapshot hasMore', follow.hasMore, false);
check('follow snapshot count', follow.snapshotCount, 1);
check('follow cursor', follow.cursor, 25);
check('follow records length', follow.records.length, 26);
check('follow appended events', follow.appendedEvents, 22);
check('follow event frames', follow.eventFrames, 22);
check('follow duplicate events', follow.duplicateEvents, 0);
check('follow gap events', follow.gapEvents, 0);
check('follow unknown values', follow.unknownValues, 0);
check('follow malformed values', follow.malformedValues, 0);
check('follow assistant frames', follow.assistantFrames, 14);
check('follow assistant start frames', follow.assistantStartFrames, 2);
check('follow assistant chunk frames', follow.assistantChunkFrames, 10);
check('follow assistant end frames', follow.assistantEndFrames, 2);
check('follow assistant revision', follow.assistantRevision, 14);
check('follow assistant revision gaps', follow.assistantRevisionGaps, 0);
check('follow text delta chars', follow.textDeltaChars, 8);
check('follow streamed text', follow.streamedText, '流参考一流参考二');
check('follow assistant outcome', follow.assistantOutcome, 'committed@23');
check('follow header id', follow.headerId, raw.sessionId);
check('follow title', follow.title, 'P0-05 参考流会话');

check('control phase', control.phase, 'live');
check('control baseline frames', control.baselineFrames, 1);
check('control baseline projects', control.baselineProjects, 6);
check('control projection frames', control.projectionFrames, 22);
check('control projection changes', control.projectionChanges, 45);
check('control last seq', control.lastSeq, 25);
check('control last sessionId', control.lastSessionId, raw.sessionId);
check('control last keys', control.lastKeys, 'turnOutline,subagentTiming');
check('control unknown values', control.unknownValues, 0);
check('control malformed values', control.malformedValues, 0);

const failed = checks.filter((c) => !c.ok);
const result = {
  schema: 'dsh-native-p05-reducer-replay/v1',
  generatedAt: new Date().toISOString(),
  source: 'artifacts/native/P0-05/reference/s-ref-frames.json',
  note: 'Replays the real-Host S_REF follow/control item values through app/entry/src/main/ets/core/protocol/stream.ts. No network/device; captured frames were read-only re-used.',
  counts: {
    followFrames: raw.followFrames.length,
    controlFrames: raw.controlFrames.length,
    followApplied: raw.followFrames.length - followNonItem,
    controlApplied: raw.controlFrames.length - controlNonItem,
  },
  follow: {
    phase: follow.phase, cursor: follow.cursor, records: follow.records.length,
    snapshotCursor: follow.snapshotCursor, snapshotRecords: follow.snapshotRecords,
    appendedEvents: follow.appendedEvents, eventFrames: follow.eventFrames,
    duplicateEvents: follow.duplicateEvents, gapEvents: follow.gapEvents,
    assistantFrames: follow.assistantFrames, assistantStartFrames: follow.assistantStartFrames,
    assistantChunkFrames: follow.assistantChunkFrames, assistantEndFrames: follow.assistantEndFrames,
    assistantRevision: follow.assistantRevision, assistantRevisionGaps: follow.assistantRevisionGaps,
    textDeltaChars: follow.textDeltaChars, streamedText: follow.streamedText,
    assistantOutcome: follow.assistantOutcome, headerId: follow.headerId, title: follow.title,
  },
  control: {
    phase: control.phase, baselineFrames: control.baselineFrames,
    baselineProjects: control.baselineProjects, projectionFrames: control.projectionFrames,
    projectionChanges: control.projectionChanges, lastSeq: control.lastSeq,
    lastSessionId: control.lastSessionId, lastKeys: control.lastKeys,
  },
  pass: failed.length === 0,
  passed: checks.length - failed.length,
  total: checks.length,
  checks,
};
writeFileSync(dst, JSON.stringify(result, null, 2) + '\n');
console.log(`reducer replay: ${result.passed}/${result.total} checks passed; pass=${result.pass}; -> ${dst}`);
if (failed.length > 0) {
  for (const f of failed) console.log('FAILED', f.name, 'actual=', JSON.stringify(f.actual), 'expected=', JSON.stringify(f.expected));
  process.exit(1);
}
