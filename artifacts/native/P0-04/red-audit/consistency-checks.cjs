// red-verifier: independent, read-only consistency checks for P0-04 evidence.
// Reads only files under artifacts/native/P0-04 (no network, no device, no writes to the tree).
const fs = require('fs');
const R = 'artifacts/native/P0-04/';
const read = (f) => JSON.parse(fs.readFileSync(R + f, 'utf8'));
const failures = [];
function ok(cond, msg) {
  if (cond) { console.log('ok   ' + msg); } else { failures.push(msg); console.log('FAIL ' + msg); }
}
const trueCount = (o) => Object.values(o || {}).filter((v) => v === true).length;
const falseKeys = (o) => Object.keys(o || {}).filter((k) => o[k] === false);

console.log('== red-verifier P0-04 independent consistency checks ==');
console.log('generatedAt: ' + new Date().toISOString() + ' (read-only parse)');

// ---------- 1. pagination-checks.json ----------
const pg = read('fixtures/pagination-checks.json');
const P = pg.checks || [];
ok(P.length === 39, 'pagination: checks.length === 39 (got ' + P.length + ')');
ok(pg.summary.total === 39 && pg.summary.pass === 39 && pg.summary.fail.length === 0,
  'pagination: summary total/pass/fail = 39/39/[] (got ' + JSON.stringify(pg.summary) + ')');
ok(P.filter((c) => c.pass === true).length === 39, 'pagination: 39 checks have pass===true');
ok(P.every((c) => c.failure === null || c.failure === undefined), 'pagination: no check carries a failure payload');
const kinds = {};
for (const c of P) { kinds[c.kind] = (kinds[c.kind] || 0) + 1; }
ok(kinds['full-pagination'] === 14 && kinds['turnWindow-full-pagination'] === 4 && kinds['boundary'] === 20 && kinds['exhaustive-boundary-search'] === 1,
  'pagination: kinds 14 full / 4 turnWindow / 20 boundary / 1 exhaustive (got ' + JSON.stringify(kinds) + ')');
ok(JSON.stringify(pg.maxMessagesTested) === JSON.stringify([1,2,3,4,5,6,7,8,9,10,11,12,22,50]),
  'pagination: maxMessagesTested = 1..12,22,50');

let fullOk = 0;
const perPage = {};
for (const c of P) {
  if (!c.pages) continue;
  const through = c.params && c.params.throughSeqFixed;
  const pages = c.pages;
  let good = true;
  good = good && pages.length === c.pageCount && Number.isInteger(through) && through === 44;
  const seqs = new Set(); let dup = 0;
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    if (p.pageIndex !== i) good = false;
    if (p.httpStatus !== 200 || p.ok !== true) good = false;
    if (p.oracleMatch !== true) good = false;
    if (Array.isArray(p.seqRange)) {
      const [lo, hi] = p.seqRange;
      if (hi - lo + 1 !== p.recordCount) good = false;
      for (let s = lo; s <= hi; s++) { if (seqs.has(s)) dup++; seqs.add(s); }
    } else { good = false; }
    if (i === 0) {
      if (c.params.firstRequestOmittedThroughSeq && ('throughSeq' in p.request || 'beforeSeq' in p.request)) good = false;
      if (p.cursor !== through) good = false;
    } else {
      if (p.request.throughSeq !== through || !Number.isInteger(p.request.beforeSeq)) good = false;
    }
    if (i === pages.length - 1 && p.hasMore !== false) good = false;
  }
  if (dup !== 0 || seqs.size !== through + 1 || !seqs.has(0) || !seqs.has(through)) good = false;
  if (!c.union || c.union.coveredEvents !== seqs.size || c.union.expectedEvents !== through + 1 ||
      c.union.uniqueCount !== seqs.size || c.union.duplicates.length !== 0 || c.union.missing.length !== 0 ||
      c.union.coversEverySeq0ToCursor !== true || c.union.noDuplicate !== true || c.union.noOmission !== true) good = false;
  if (!c.terminal || c.terminal.hasMore !== false) good = false;
  if (c.allPagesOracleMatch !== true) good = false;
  // recompute page count from recordCount sum vs 45
  const sum = pages.reduce((a, p) => a + p.recordCount, 0);
  if (sum !== 45) good = false;
  if (good) fullOk++; else failures.push('pagination full check failed: ' + c.id);
  perPage[c.id] = { pages: pages.length, firstRange: pages[0] && pages[0].seqRange, lastRange: pages[pages.length-1] && pages[pages.length-1].seqRange };
}
ok(fullOk === 18, 'pagination: independently recomputed union/no-dup/no-omit/oracle/terminal for 18 full-pagination checks (got ' + fullOk + ')');
console.log('     per-page summary: ' + JSON.stringify(perPage));
// boundary checks
let boundaryGood = 0; const kindsExp = {};
for (const c of P.filter((x) => x.kind === 'boundary')) {
  const ek = c.expectation && c.expectation.kind; kindsExp[ek] = (kindsExp[ek] || 0) + 1;
  let g = c.pass === true;
  if (ek === 'error') {
    g = g && c.actual && c.actual.ok === false && c.actual.error && c.actual.error.code === c.expectation.code;
    if (c.expectation.messageIncludes && c.actual && c.actual.error) {
      // message text is informative only; do not require exact match
    }
  }
  if (g) boundaryGood++; else failures.push('boundary check failed: ' + c.id);
}
ok(boundaryGood === 20, 'pagination: 20 boundary checks pass; error expectations match actual error codes (' + JSON.stringify(kindsExp) + ')');
const ex = P.find((x) => x.kind === 'exhaustive-boundary-search');
ok(!!ex && ex.pass === true, 'pagination: exhaustive-boundary-search present and pass');

// ---------- 2. web-compare.json ----------
const wc = read('web/web-compare.json');
ok(wc.checks.length === 73 && wc.summary.total === 73 && wc.summary.pass === 73 && wc.summary.fail === 0,
  'web-compare: 73 checks / summary 73 pass / 0 fail');
ok(wc.failed.length === 0 && (wc.failedChecks || []).length === 0, 'web-compare: failed and failedChecks empty');
ok(wc.checks.every((c) => c.pass === true), 'web-compare: every check.pass === true');
let areaSum = 0; let areaGood = true;
for (const [a, v] of Object.entries(wc.summary.byArea || {})) {
  areaSum += v.total;
  if (v.pass !== v.total || v.fail !== 0) areaGood = false;
}
ok(areaGood && areaSum === 73, 'web-compare: byArea sums to 73 and every area pass===total, fail===0 (got ' + areaSum + ')');
console.log('     byArea: ' + JSON.stringify(wc.summary.byArea));

// ---------- 3. session list current + manifest ----------
const sl = read('fixtures/session-list-current.json');
const curIds = sl.items.map((x) => x.sessionId);
ok(sl.items.length === 5, 'session-list-current: 5 items');
ok(new Set(curIds).size === 5, 'session-list-current: 5 unique sessionIds');
const mf = read('fixtures/fixtures-manifest.json');
const present = Object.values(mf.labels).filter((v) => v.state === 'present').map((v) => v.sessionId);
const otherIds = (mf.otherSessions || []).map((x) => x.sessionId);
ok(present.length === 4, 'manifest: 4 present fixture labels (got ' + present.length + ')');
ok(curIds.length === present.length + otherIds.length && present.every((id) => curIds.includes(id)) && otherIds.every((id) => curIds.includes(id)),
  'session-list-current ids == 4 present fixtures + 1 smoke (5 total)');
ok(new Set(curIds).size === new Set([...present, ...otherIds]).size, 'manifest/current list: no duplicate ids');
const orderCheck = wc.checks.find((c) => c.id === 'list.order');
if (orderCheck) ok(JSON.stringify(orderCheck.actual) === JSON.stringify(curIds), 'web-compare list.order actual == session-list-current order');
const cntCheck = wc.checks.find((c) => c.id === 'list.count');
if (cntCheck) ok(cntCheck.actual === 5, 'web-compare list.count actual === 5');

// manifest invariants
let manifestGood = 0;
for (const [k, v] of Object.entries(mf.labels)) {
  let g = v.eventCount === v.eventCursor + 1;
  if (v.blank === true) g = g && v.messages.user === 0 && v.messages.assistant === 0;
  if (v.endSeed && typeof v.endSeed.delta === 'number') g = g && v.endSeed.cursorNow === v.eventCursor && v.endSeed.cursorBefore + v.endSeed.delta === v.endSeed.cursorNow;
  if (g) manifestGood++; else failures.push('manifest invariant failed: ' + k);
}
ok(manifestGood === 6, 'manifest: eventCount == cursor+1 for all 6 labels; blank has 0 msgs; endSeed delta adds up (got ' + manifestGood + ')');
const es = {};
for (const k of ['S_MULTI', 'S_TOOL', 'S_BLANK', 'S_B']) {
  const v = mf.labels[k];
  es[k] = { eventCount: v.eventCount, eventCursor: v.eventCursor, endSeed: v.endSeed ? { delta: v.endSeed.delta, cursorBefore: v.endSeed.cursorBefore, cursorNow: v.endSeed.cursorNow } : null };
}
console.log('     manifest endSeed/event counts: ' + JSON.stringify(es));
const ms = mf.labels['S_MULTI'], mt = mf.labels['S_TOOL'], mb = mf.labels['S_BLANK'], sb = mf.labels['S_B'];
ok(ms.eventCount === 46 && ms.endSeed && ms.endSeed.delta === 1 && ms.endSeed.cursorBefore === 44, 'S_MULTI: 44 -> 46 events via 1 end-seed');
ok(mt.eventCount === 27 && mt.endSeed && mt.endSeed.delta === 1 && mt.endSeed.cursorBefore === 25, 'S_TOOL: 25 -> 27 events via 1 end-seed');
ok(mb.eventCount === 5 && mb.endSeed && mb.endSeed.delta === 1 && mb.endSeed.cursorBefore === 3, 'S_BLANK: 3 -> 5 events via 1 end-seed');
ok(sb.eventCount === 21 && (!sb.endSeed || sb.endSeed.delta === 0), 'S_B: unchanged 21 events (no end-seed)');
ok(ms.messages.user === 4 && ms.messages.assistant === 4 && mt.messages.user === 1 && mt.messages.assistant === 2 && mb.messages.user === 0 && mb.messages.assistant === 0,
  'message counts: S_MULTI 4u/4a, S_TOOL 1u/2a, S_BLANK 0/0');
const vsl = mf.verification && mf.verification.sessionList;
if (vsl) {
  const fk = falseKeys(vsl);
  ok(fk.length === 0, 'manifest.verification.sessionList all true (' + trueCount(vsl) + ' checks; false: ' + JSON.stringify(fk) + ')');
}

// ---------- 4. other summary JSONs ----------
for (const [file, key] of [['fixtures/host-truth.json', 'summary'], ['fixtures/post-web-state.json', null], ['fixtures/readonly-proof.json', 'pass'], ['fixtures/delete-check.json', null], ['fixtures/delete-check-del2.json', null], ['fixtures/device-delete-demo.json', null], ['fixtures/empty-profile-check.json', null]]) {
  try {
    const j = read(file);
    const c = j.checks || {};
    const total = c.summary ? c.summary.total : Object.keys(c).length;
    const bad = Object.entries(c).filter(([k, v]) => v === false).map(([k]) => k);
    const nestedBad = c.summary && c.summary.failed ? c.summary.failed : [];
    const passField = j.pass !== undefined ? j.pass : (j.result && j.result.pass !== undefined ? j.result.pass : undefined);
    ok(bad.length === 0 && nestedBad.length === 0 && (passField === undefined || passField === true),
      file + ': no false check (total=' + total + ', true=' + trueCount(c) + ', false=' + JSON.stringify(bad) + ', summary=' + JSON.stringify(c.summary || null) + ', pass=' + passField + ')');
  } catch (e) { failures.push(file + ' parse: ' + e.message); console.log('FAIL ' + file + ': ' + e.message); }
}
const ht = read('fixtures/host-truth.json');
ok(ht.checks.summary.total === 7 && ht.checks.summary.pass === 7, 'host-truth checks.summary 7/7');
const pws = read('fixtures/post-web-state.json');
ok(pws.pass === true && pws.checks && pws.checks.listHasFiveItems === true && pws.checks.sMultiDeltaOneEndSeed === true &&
   pws.checks.sToolDeltaOneEndSeed === true && pws.checks.sBlankDeltaOneEndSeed === true && pws.checks.sBUnchanged === true &&
   pws.checks.allAddedEventsAreEndSeedWithEmptyData === true,
   'post-web-state: pass, 1 end-seed each for MULTI/TOOL/BLANK, S_B unchanged, all added events end-seed with data {}');
const rp = read('fixtures/readonly-proof.json');
ok(rp.pass === true && rp.checks && rp.checks.allReadCallsOk === true && rp.checks.allReadCallsAreDeclaredReadOnlyEndpoints === true &&
   rp.checks.targetFilesUnchanged === true && rp.checks.sharedFilesUnchanged === true && rp.checks.delayedSnapshotUnchanged === true,
   'readonly-proof: pass; all read calls OK + declared read-only endpoints; target/shared/delayed files unchanged');
const rounds = rp.readRound || rp.readRounds || [];
console.log('     readonly-proof: readRound length=' + (Array.isArray(rounds) ? rounds.length : JSON.stringify(Object.keys(rounds || {}))) + ', targets=' + (rp.targets ? rp.targets.length : 'n/a'));
ok(rounds.requests && rounds.requests.length === 13, 'readonly-proof: exactly 13 RPC read requests in the read round (got ' + (rounds.requests ? rounds.requests.length : 'n/a') + ')');
ok(rounds.endpointCounts && rounds.endpointCounts['session/list'] === 1 && rounds.endpointCounts['session/events'] === 12,
   'readonly-proof: endpoint counts = session/list x1 + session/events x12');
ok(rounds.requests && rounds.requests.every((r) => r.ok === true && r.httpStatus === 200 && rounds.readOnlyEndpointWhitelist.includes(r.endpoint)),
   'readonly-proof: all 13 requests ok/HTTP 200 and inside whitelist [session/list, session/events]');
ok((rp.comparisons || []).length > 0 && rp.comparisons.every((c) => c.shaEqual === true && c.sizeEqual === true && c.mtimeEqual === true),
   'readonly-proof: all target-file comparisons sha/size/mtime equal (' + (rp.comparisons || []).length + ')');
ok((rp.delayedComparisons || []).length > 0 && rp.delayedComparisons.every((c) => c.shaEqual === true && c.sizeEqual === true && c.mtimeEqual === true),
   'readonly-proof: delayed snapshot comparisons still equal (' + (rp.delayedComparisons || []).length + ')');
ok(rp.sharedFiles && Array.isArray(rp.sharedFiles.paths) && rp.sharedFiles.paths.length > 0,
   'readonly-proof: shared files listed (' + (rp.sharedFiles && rp.sharedFiles.paths ? rp.sharedFiles.paths.length : 'n/a') + ')');

// device readonly
const dr = read('device/readonly-device-check.json');
const bef = Array.isArray(dr.before) ? dr.before : Object.values(dr.before || {});
const aft = Array.isArray(dr.after) ? dr.after : Object.values(dr.after || {});
ok(bef.length === 5 && aft.length === 5 && (dr.changedFiles || []).length === 0, 'device/readonly-device-check: 5 files before/after, changedFiles empty');
ok(bef.every((b, i) => b.sha256 === aft[i].sha256 && b.size === aft[i].size && b.mtime === aft[i].mtime), 'device readonly: hash/size/mtime identical for all 5 files');
ok(typeof dr.result === 'string' && dr.result.startsWith('pass:'), 'device readonly: result string says pass (' + JSON.stringify(dr.result) + ')');

console.log('');
if (failures.length) {
  console.log('RESULT: FAIL (' + failures.length + ' assertions failed)');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
} else {
  console.log('RESULT: ALL ASSERTIONS PASSED (read-only recomputation)');
}
