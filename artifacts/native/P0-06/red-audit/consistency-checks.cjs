// red-verifier: independent, read-only consistency checks for P0-06 evidence.
// Recomputes from runtime JSONL (zstd multi-frame), P0-06 JSON artifacts and workspace files;
// writes only a sanitized summary into artifacts/native/P0-06/red-audit/jsonl-independent.json.
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const crypto = require('crypto');
const R = 'artifacts/native/P0-06/';
const read = (f) => JSON.parse(fs.readFileSync(R + f, 'utf8'));
const fails = [];
function ok(cond, msg) { if (cond) console.log('ok   ' + msg); else { fails.push(msg); console.log('FAIL ' + msg); } }
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const MAIN = 'session-9d7826bc-1d21-4ae6-81bf-b7bc9c2ce625';
const DRY = 'session-3e1967b5-52bd-4faa-8157-6cad5a8243e1';
const SESSIONS = path.join(os.tmpdir(), 'dsh-native-p04', 'home', 'sessions', '--C-Users-sun-AppData-Local-Temp-dsh-p0-test-native-p04-a-same-name--');
const WORKSPACE = path.join(os.tmpdir(), 'dsh-p0-test', 'native-p04', 'a', 'same-name');
const redact = (s) => String(s).replace(/C:[\\/]+Users[\\/]+sun[\\/]+AppData[\\/]+Local[\\/]+Temp[\\/]+dsh-p0-test[\\/]+native-p04[\\/]+a[\\/]+same-name/gi, '<TEST_ROOT>\\a\\same-name');
function decodeJsonl(dir, id) {
  const b = fs.readFileSync(path.join(dir, id, 'session.v4.jsonl.zstd'));
  const offs = [];
  for (let i = 0; i + 4 <= b.length; i++) if (b[i] === 0x28 && b[i + 1] === 0xb5 && b[i + 2] === 0x2f && b[i + 3] === 0xfd) offs.push(i);
  offs.push(b.length);
  const parts = [];
  const objs = [];
  for (let k = 0; k < offs.length - 1; k++) {
    const s = zlib.zstdDecompressSync(b.subarray(offs[k], offs[k + 1])).toString('utf8');
    parts.push(s);
    for (const l of s.split(/\r?\n/).filter(Boolean)) objs.push(JSON.parse(l));
  }
  return { b, parts, objs, header: objs[0], events: objs.slice(1), sha: sha256(b), bytes: b.length, frames: parts.length, lines: objs.length, plainBytes: parts.reduce((a, s) => a + Buffer.byteLength(s), 0) };
}
function textOfBlocks(content) { return (content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join(''); }
function userText(e) { return (e.data.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join(''); }

console.log('== red-verifier P0-06 independent consistency checks ==');
console.log('generatedAt: ' + new Date().toISOString() + ' (read-only recompute)');

// ---------- layout ----------
const dev = fs.readdirSync(R + 'device').filter((n) => /^p06-.*\.jpeg$/.test(n));
ok(dev.length === 9, 'device: 9 main-run screenshots');
ok(fs.readdirSync(R + 'device').filter((n) => /^\d\d-.*\.txt$/.test(n)).length === 9, 'device: 9 main-run dumps');
ok(fs.readdirSync(R + 'device/dryrun-build1').filter((n) => /\.jpeg$/.test(n)).length === 7, 'dryrun-build1: 7 screenshots');
ok(fs.existsSync(R + 'web/web-p06-conversation-top.png') && fs.existsSync(R + 'web/web-p06-conversation-bottom.png'), 'web screenshots present');

// ---------- HAP binding (filesystem) ----------
const hapPath = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const hb = fs.readFileSync(hapPath); const hs = fs.statSync(hapPath);
ok(sha256(hb).toUpperCase() === '1D1B121689055E52833AE665E8518C6D234131FCA6174F7C3EDD57CC7FD2F6C8', 'HAP sha256 == 1D1B...F6C8');
ok(hb.length === 2356058, 'HAP size == 2,356,058 B');
ok(Math.abs(hs.mtimeMs - new Date('2026-12-17T23:29:21.691+08:00').getTime()) < 5, 'HAP mtime == 23:29:21.691 +08');
let maxM = 0; for (const f of ['app/entry/src/main/ets/core/protocol/run.ts', 'app/entry/src/main/ets/views/SessionRunView.ets', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets']) maxM = Math.max(maxM, fs.statSync(f).mtimeMs);
ok(maxM < hs.mtimeMs, 'max mtime of the 3 P0-06 source files < HAP mtime (23:29:07 < 23:29:21.691; P0-07 untracked recovery.ts 23:42 later excluded)');
const rd = fs.readFileSync('artifacts/native/P0-06/device/hap-facts.txt', 'utf8');
ok(rd.includes('updateTime: 1797521364861 = 2026-12-17 23:29:24.861 +08:00') && rd.includes('versionName: 0.1.0') && rd.includes('versionCode: 1000000'), 'author hap-facts records updateTime 23:29:24.861 / 0.1.0 / 1000000 (red independently read bm dump, device-facts.txt)');

// ---------- decode main JSONL ----------
const m = decodeJsonl(SESSIONS, MAIN);
ok(m.sha === '7bfca49e9e614f3afb50257fade64b4b2c9f209df435e148a9d902ceed97c736', 'main JSONL sha256 == 7bfca49e...c736');
ok(m.bytes === 33198 && m.frames === 16 && m.lines === 42 && m.plainBytes === 96220, 'main JSONL 33198 B / 16 frames / 42 lines / 96220 plaintext bytes');
ok(m.header.type === 'session' && m.header.id === MAIN && m.header.version === 4 && m.header.isSeeded === false && m.header.agentPreset === 'standard' && /a\\same-name$/.test(m.header.cwd), 'main JSONL header id/cwd/isSeeded=false/agentPreset=standard');
ok(m.events.length === 41 && m.events.every((e, i) => e.seq === i) && m.events[40].seq === 40, 'main JSONL: 41 events, seq 0..40 contiguous');
const mTypes = {}; for (const e of m.events) mTypes[e.type] = (mTypes[e.type] || 0) + 1;
const rb4 = read('host/readback-04-final.json'); const rb5 = read('host/readback-05-after-web.json');
ok(JSON.stringify(mTypes) === JSON.stringify(rb4.hostTruth.eventTypes), 'main JSONL type counts == readback-04 hostTruth.eventTypes');
const mSeq = m.events.map((e) => e.seq), mTyp = m.events.map((e) => e.type);
ok(rb4.hostTruth.rpcSeqEqualsJsonl === true && rb4.hostTruth.rpcTypeEqualsJsonl === true, 'readback-04: RPC seq/type lists equal JSONL (author)');
ok(JSON.stringify(rb4.eventTimeline.map((e) => e.seq)) === JSON.stringify(mSeq) && JSON.stringify(rb4.eventTimeline.map((e) => e.type)) === JSON.stringify(mTyp), 'readback-04 eventTimeline seq/type == independently decoded JSONL');
const mu = m.events.filter((e) => e.type === 'user/message');
const mUser = mu.filter((e) => e.data.source && e.data.source.kind === 'user');
const mInj = mu.filter((e) => e.data.source && e.data.source.kind !== 'user');
ok(mu.length === 6 && mUser.length === 3 && mInj.length === 3, 'user/message: 6 total = 3 user prompts + 3 injected');
ok(JSON.stringify(mUser.map((e) => e.seq)) === '[8,24,32]', 'user prompt seqs == 8,24,32');
ok(JSON.stringify(mUser.map((e) => userText(e).length)) === '[12,125,52]', 'user prompt text lengths == 12,125,52');
ok(userText(mUser[0]) === 'P0-06-a7c31f' && userText(mUser[1]).startsWith('P0-06 长文本（RUN-04）') && userText(mUser[2]).includes('p06-note.txt') && userText(mUser[2]).includes('不要修改任何文件'), 'user prompt texts match README (P0-06-a7c31f / long RUN-04 / read-only prompt)');
ok(JSON.stringify(mInj.map((e) => e.seq)) === '[9,10,11]' && JSON.stringify(mInj.map((e) => e.data.source.kind)) === '["runtime-context","skill-catalog","time-context"]', 'injected messages seq 9/10/11 kinds runtime-context/skill-catalog/time-context');
ok(/file policy: read-only/i.test(userText(mInj[0])), 'runtime-context records DSH file policy read-only');
const rpcUser = mUser.map((e) => e.data.source.rpcId);
ok(new Set(rpcUser).size === 3 && rpcUser.every((x) => typeof x === 'string' && x.length >= 30), 'three distinct rpcIds');
ok(rpcUser.every((r) => mu.filter((e) => e.data.source && e.data.source.rpcId === r).length === 1), 'each rpcId appears exactly once among user/message (duplicates 0)');
ok(JSON.stringify(rpcUser) === JSON.stringify(rb4.userRows.map((u) => u.rpcId)), 'rpcIds == readback-04 userRows rpcIds');
ok(JSON.stringify(rb4.userRows.map((u) => u.text)) === JSON.stringify(mUser.map((e) => userText(e))), 'readback-04 userRows texts == independently decoded JSONL user texts');
const ma = m.events.filter((e) => e.type === 'assistant/message');
ok(JSON.stringify(ma.map((e) => e.seq)) === '[16,25,33,38]', 'assistant/message seqs == 16,25,33,38');
const mAs = ma.map((e) => ({ seq: e.seq, text: textOfBlocks(e.data.message.content), blocks: (e.data.message.content || []).map((b) => b.type), reasoning: (e.data.message.content || []).filter((b) => b.type === 'reasoning').reduce((a, b) => a + (b.text || '').length, 0) }));
ok(JSON.stringify(mAs.map((a) => a.text.length)) === '[89,0,0,619]', 'assistant text lengths == 89,0,0,619 (89 / 0 reasoning-only / 0 tool-call / 619)');
ok(mAs[1].reasoning === 426 && mAs[1].text.length === 0 && mAs[1].blocks.every((b) => b === 'reasoning'), 'assistant seq25 reasoning-only (426 chars, text 0, no text block)');
ok(mAs[3].text.includes('P0-06-ONLY-READ-NONCE-4b9e'), 'assistant seq38 mentions read-only nonce');
ok(mAs[0].text === rb4.rounds.first.finalAssistant.text, 'assistant seq16 text == readback-04 round1 finalAssistant text');
const mc = m.events.filter((e) => e.type === 'tool/call'); const mr = m.events.filter((e) => e.type === 'tool/result');
ok(mc.length === 1 && mc[0].seq === 34 && mc[0].data.name === 'read' && mc[0].data.callId === 'call_e49e3ea94f134990b62a3e98' && mc[0].data.arguments.includes('p06-note.txt'), 'single tool/call seq34 name=read callId match, arguments -> p06-note.txt');
ok(mr.length === 1 && mr[0].seq === 35 && mr[0].data.message.toolCallId === mc[0].data.callId && mr[0].data.message.isError !== true && textOfBlocks(mr[0].data.message.content).includes('P0-06-ONLY-READ-NONCE-4b9e'), 'single tool/result seq35 same callId, isError=false, contains nonce');
ok(JSON.stringify([...new Set(mc.map((c) => c.data.name))]) === '["read"]', 'main session tool name set == {read}');
const mt = m.events.filter((e) => e.type === 'turn/end');
ok(JSON.stringify(mt.map((e) => e.seq)) === '[18,27,40]', 'turn/end seqs == 18,27,40');
ok(mt[0].data.reason.kind === 'completed' && mt[0].data.turn === 1 && mt[1].data.reason.kind === 'aborted' && mt[1].data.reason.reason && mt[1].data.reason.reason.kind === 'user' && mt[1].data.turn === 2 && mt[2].data.reason.kind === 'completed' && mt[2].data.turn === 3, 'turn/end: t1 completed / t2 aborted(user) / t3 completed');
ok(mt.every((e, i) => i === 0 || e.seq > mt[i - 1].seq), 'turn/end order 18 < 27 < 40');
const stopEv = m.events.filter((e) => e.seq > 27 && e.seq < 32).map((e) => e.seq + ':' + e.type);
ok(JSON.stringify(stopEv) === '["28:agent/inbox/spliced","29:turn/start","30:agent/inbox/spliced","31:step/start"]', 'between stopped seq27 and next prompt seq32: setup events only (no assistant/tool/turn-end)');
const lastTurnAfter = m.events.filter((e) => e.seq > 40);
ok(lastTurnAfter.length === 0, 'no events after final turn/end seq40');

// ---------- workspace guard (independent hash of actual files) ----------
const wsFiles = fs.readdirSync(WORKSPACE).filter((n) => !n.startsWith('.')).sort();
const wManifest = wsFiles.map((n) => { const b = fs.readFileSync(path.join(WORKSPACE, n)); return `${n}\t${b.length}\t${sha256(b)}`; }).join('\n');
const wTree = sha256(Buffer.from(wManifest, 'utf8'));
const wb = read('host/workspace-before.json'), wa = read('host/workspace-after.json');
ok(wTree === '6e94eadc4232e337c4083d0ecc30c2af68c751d9538afab4390431611b30ea04', 'independent workspace tree sha256 (manifest notes.txt + p06-note.txt) == 6e94...ea04');
ok(wsFiles.length === 2 && wsFiles[0] === 'notes.txt' && wsFiles[1] === 'p06-note.txt', 'workspace actual files == [notes.txt, p06-note.txt]');
ok(fs.readFileSync(path.join(WORKSPACE, 'p06-note.txt'), 'utf8') === 'P0-06 read-only tool fixture note: P0-06-ONLY-READ-NONCE-4b9e\n', 'actual p06-note.txt content/nonce unchanged');
ok(fs.readFileSync(path.join(WORKSPACE, 'notes.txt'), 'utf8') === 'P0-04 read-only fixture note: alpha-nonce-7f3a\n', 'actual notes.txt content unchanged');
ok(wb.snapshot.treeSha256 === wTree && wa.snapshot.treeSha256 === wTree && wb.snapshot.fileCount === 2 && wa.snapshot.fileCount === 2, 'workspace-before/after tree hash == independent 6e94...ea04, fileCount 2');
ok(wa.diff.added.length === 0 && wa.diff.removed.length === 0 && wa.diff.changed.length === 0 && wa.pass === true && (wa.checks || []).every((c) => c.ok !== false && c.pass !== false) && wa.checks.length === 6, 'workspace-after: 0 added/removed/changed, 6/6 guard checks pass');
ok(wb.generatedAt === '2026-12-17T15:26:52.335Z' && wa.generatedAt === '2026-12-17T15:32:18.073Z', 'workspace guard before 23:26:52.335 / after 23:32:18.073 (+08 23:26:52 / 23:32:18)');

// ---------- dry-run build1 (disclosed; not main evidence) ----------
const d = decodeJsonl(SESSIONS, DRY);
ok(d.sha === '385da782e86ab82c68ed5dbdfd90476cf959a5d8cd2c8d8f1d86014249ee7c08' && d.bytes === 29843 && d.frames === 14 && d.events.length === 34, 'dry-run JSONL: 29843 B / 14 frames / 34 events (seq 0..33)');
ok(d.header.id === DRY && d.events.every((e, i) => e.seq === i), 'dry-run header id == 3e1967b5... and seq contiguous');
ok(JSON.stringify(d.events.filter((e) => e.type === 'user/message' && e.data.source.kind === 'user').map((e) => userText(e))) === '["P0-06-a7c31fP0-06-f3a9c"]', 'dry-run user text == P0-06-a7c31fP0-06-f3a9c (appended via -fill)');
const dc = d.events.filter((e) => e.type === 'tool/call');
const dr = d.events.filter((e) => e.type === 'tool/result');
const dn = {}; for (const c of dc) dn[c.data.name] = (dn[c.data.name] || 0) + 1;
ok(JSON.stringify(dn) === '{"pwsh":1,"read":2}', 'dry-run tool calls: exactly 1 pwsh + 2 read');
const pw = dc.find((c) => c.data.name === 'pwsh'), r1 = dc.find((c) => c.data.name === 'read' && c.data.arguments.includes('notes.txt')), r2 = dc.find((c) => c.data.name === 'read' && c.data.arguments.includes('p06-note.txt'));
ok(pw && pw.data.arguments.includes('Get-Location; Get-ChildItem -Force | Select-Object Mode,Length,Name'), 'dry-run pwsh args == Get-Location; Get-ChildItem -Force | Select-Object Mode,Length,Name');
const writeLike = /(set-content|out-file|new-item|remove-item|move-item|copy-item|rename-item|add-content|clear-content|\brm\b|\bdel\b|\bni\b|\bset-|>>|(?<![<>=])>(?!=))/i;
ok(dc.every((c) => !writeLike.test(c.data.arguments)), 'dry-run: no write-like token in any tool argument');
ok(dr.length === 3 && dr.every((r) => r.data.message.isError !== true), 'dry-run: 3 tool/result all isError=false');
const pwRes = textOfBlocks((dr.find((r) => r.data.message.toolCallId === pw.data.callId) || { data: { message: { content: [] } } }).data.message.content);
ok(pwRes.includes('notes.txt') && pwRes.includes('p06-note.txt') && pwRes.includes('Mode') && pwRes.includes('Length'), 'dry-run pwsh result is a directory listing (notes.txt/p06-note.txt/Mode/Length)');
ok(d.events.filter((e) => e.type === 'turn/end').length === 1 && d.events.find((e) => e.type === 'turn/end').data.reason.kind === 'completed', 'dry-run turn/end 1 completed');
ok(/file policy: read-only/i.test(userText(d.events.find((e) => e.type === 'user/message' && e.data.source.kind === 'runtime-context'))), 'dry-run runtime-context also says DSH file policy read-only');

// ---------- readback JSON (5 stages) ----------
const stages = [['readback-01-after-first', 24, 19, 20, '04d22c7826e3e98f'], ['readback-02-after-stop', 29, 27, 28, 'b27f7bf1f7c160ab'], ['readback-03-after-tool', 36, 40, 41, '7bfca49e9e614f3a'], ['readback-04-final', 38, 40, 41, '7bfca49e9e614f3a'], ['readback-05-after-web', 32, 40, 41, '7bfca49e9e614f3a']];
for (const [name, n, cursor, count, shaP] of stages) {
  const j = read('host/' + name + '.json');
  const failedC = j.checks.filter((c) => c.ok === false || c.pass === false);
  ok(j.checks.length === n && failedC.length === 0 && j.pass === true, name + ': checks ' + n + '/' + n + ', 0 failed, pass=true');
  ok(j.summary.cursor === cursor && j.summary.eventCount === count && j.hostTruth.sha256.startsWith(shaP) && j.hostTruth.eventCount === count, name + ': cursor ' + cursor + ' / events ' + count + ' / sha starts ' + shaP);
  ok(j.sessionId === MAIN && j.summary.state.running === false && j.summary.state.queue.length === 0 && j.summary.state.pendingInput.length === 0 && j.summary.state.active === true, name + ': sessionId main, state active/running=false/queue=[]/pendingInput=[]');
}
const rb2 = read('host/readback-02-after-stop.json');
ok(rb2.stopCheck.round2TurnEnd.seq === 27 && rb2.stopCheck.round2TurnEnd.kind === 'aborted' && rb2.stopCheck.round2TurnEnd.abortReasonKind === 'user' && rb2.stopCheck.eventsAfterStopBeforeNextPrompt.length === 0, 'readback-02 stopCheck: seq27 aborted/user; 0 events after stop before next prompt');
ok(rb4.stopCheck.eventsAfterStopBeforeNextPrompt.map((e) => e.seq).join(',') === '28,29,30,31' && rb4.stopCheck.eventsAfterLastTurnEnd.length === 0, 'readback-04: only setup 28..31 after stopped turn; none after seq40');
ok(rb4.toolCheck.toolNames.join(',') === 'read' && rb4.toolCheck.allToolCalls.length === 1 && rb4.toolCheck.allToolResults.length === 1 && rb4.toolCheck.allToolResults[0].isError === false, 'readback-04 toolCheck: toolNames [read], 1 call, 1 result isError=false');
ok(rb4.hostTruth.lineCount === 42 && rb4.hostTruth.frameCount === 16 && rb4.hostTruth.bytes === 33198 && rb4.hostTruth.plaintextBytes === 96220, 'readback-04 hostTruth: 42 lines / 16 frames / 33198 B / 96220 plain');
ok(read('host/readback-04-final.json').sessionListItem.count === 9 && read('host/readback-05-after-web.json').sessionListItem.count === 10, 'listCount observation: readback-04 count 9 -> readback-05 count 10 (extra session appears between; see review)');
ok(rb4.sessionListItem.item.sessionId === MAIN && rb4.sessionListItem.item.title === 'Identifier-only session request' && rb4.sessionListItem.item.projectionsAsOfSeq === 40 && rb4.sessionListItem.item.running === false, 'main session list item: title Identifier-only session request, asOfSeq 40, running=false');

// ---------- web compare ----------
const wc = read('web/web-compare.json');
ok(wc.sessionId === MAIN && wc.checks.length === 13 && wc.checks.every((c) => c.ok !== false && c.pass !== false) && wc.warnings.length === 0, 'web-compare: same session, 13/13 ok, 0 warnings');
ok(wc.web.sessionAttr === MAIN && wc.web.userNodeCount === 3 && wc.web.messageRoleCounts.user === 3 && wc.web.messageRoleCounts.assistant === 2, 'web: sessionAttr matches, 3 user nodes, role counts user3/assistant2');
ok(JSON.stringify(wc.web.userBubbleTexts) === JSON.stringify(rb4.userRows.map((u) => u.text)), 'web: 3 user bubble texts exactly equal Host user prompt texts (unique, no duplicates)');
ok(wc.hostCompare.jsonlSha256 === '7bfca49e9e614f3afb50257fade64b4b2c9f209df435e148a9d902ceed97c736' && wc.hostCompare.cursorAtFinalReadback === 40 && JSON.stringify(wc.hostCompare.turnEndKinds) === '["completed","aborted","completed"]', 'web hostCompare: JSONL sha / cursor 40 / turnEndKinds completed,aborted,completed');
const tp = Object.fromEntries(wc.web.turnProcess.map((t) => [t.turn, t.text.replace(/\s+/g, ' ')]));
ok(tp['1'].startsWith('已完成') && tp['2'].startsWith('已停止') && tp['3'].startsWith('已完成'), 'web turn process: 1 已完成, 2 已停止, 3 已完成');
ok(wc.web.toolRows.length === 1 && wc.web.toolRows[0].tool === 'read' && wc.web.toolRows[0].state === 'ok' && wc.web.nodeKindCounts['tool-call'] === 1 && wc.web.errorNodes.length === 0, 'web: read tool row ok (in collapsed process), 1 tool-call node, 0 error nodes');
ok(wc.web.assistantVisibleExcerpts.some((t) => t.includes('P0-06-ONLY-READ-NONCE-4b9e')) && wc.web.assistantVisibleExcerpts[0].includes("I don't have a task or question attached"), 'web: visible first answer + nonce final answer');
ok(new Date(wc.startedAt).getTime() > new Date('2026-12-17T15:34:16.169Z').getTime(), 'web-compare startedAt 15:34:42 > extra blank session createdAt 15:34:16 -> web-compare did not create it');

// ---------- current read-only snapshot / list ----------
const cur = JSON.parse(fs.readFileSync(R + 'red-audit/main-snapshot-readonly.json', 'utf8'));
ok(cur.sessionId === MAIN && cur.summary.cursor === 40 && cur.summary.eventCount === 41 && cur.events.records.length === 41, 'red read-only snapshot 23:40:36: cursor 40 / 41 events');
ok(cur.events.records[40].event.type === 'turn/end' && cur.events.records[40].event.seq === 40 && cur.events.records[40].event.data.reason.kind === 'completed', 'red snapshot: last event seq40 turn/end completed');
ok(cur.state.active === true && cur.state.running === false && cur.state.queue.length === 0 && cur.state.pendingInput.length === 0 && cur.state.cursor === 40, 'red snapshot state: cursor40, active true, running false, queue/pendingInput empty');
ok(cur.listItem.title === 'Identifier-only session request' && cur.listItem.cwd === '<TEST_ROOT>\\a\\same-name' && cur.listItem.projectionsAsOfSeq === 40, 'red snapshot listItem title/cwd/redaction/asOfSeq 40');

// ---------- save sanitized independent summary ----------
const summary = {
  schema: 'red-verifier/p06-jsonl-independent@1', generatedAt: new Date().toISOString(),
  main: { sessionId: MAIN, sha256: m.sha, bytes: m.bytes, frames: m.frames, lines: m.lines, plaintextBytes: m.plainBytes, eventCount: m.events.length, types: mTypes, userTexts: mUser.map((e) => userText(e)), rpcIds: rpcUser, assistant: mAs.map((a) => ({ seq: a.seq, textLength: a.text.length, blocks: a.blocks, reasoningLength: a.reasoning, hasNonce: a.text.includes('P0-06-ONLY-READ-NONCE-4b9e') })), toolCalls: mc.map((c) => ({ seq: c.seq, name: c.data.name, callId: c.data.callId, argumentsRedacted: redact(c.data.arguments) })), toolResults: mr.map((r) => ({ seq: r.seq, callId: r.data.message.toolCallId, isError: r.data.message.isError === true })), turnEnds: mt.map((e) => ({ seq: e.seq, turn: e.data.turn, kind: e.data.reason.kind, abortReasonKind: e.data.reason.reason ? e.data.reason.reason.kind : null })) },
  dryrun: { sessionId: DRY, sha256: d.sha, bytes: d.bytes, frames: d.frames, eventCount: d.events.length, toolCalls: dc.map((c) => ({ seq: c.seq, name: c.data.name, callId: c.data.callId, argumentsRedacted: redact(c.data.arguments) })), toolResults: dr.map((r) => ({ seq: r.seq, isError: r.data.message.isError === true })), readOnlyPolicyInContext: true, note: 'build1 dry-run, disclosed; not main evidence' },
  workspace: { treeSha256: wTree, files: wsFiles, fileCount: wsFiles.length },
  observation: { readback04ListCount: 9, readback05ListCount: 10, extraSession: 'session-a2962f22-26a1-48ed-9564-266919f1d270 (blank, b\\same-name, createdAt 23:34:16.169; origin TBD)' }
};
fs.writeFileSync(R + 'red-audit/jsonl-independent.json', JSON.stringify(summary, null, 2) + '\n');
console.log('');
if (fails.length) { console.log('RESULT: FAIL (' + fails.length + ')'); for (const f of fails) console.log('  - ' + f); process.exit(1); }
console.log('RESULT: ALL ASSERTIONS PASSED (read-only recomputation)');
