// red-verifier: independent, read-only consistency checks for P0-05 evidence.
// Reads files under artifacts/native/P0-05 only (no network, no device, no writes outside stdout).
const fs = require('fs');
const R = 'artifacts/native/P0-05/';
const read = (f) => JSON.parse(fs.readFileSync(R + f, 'utf8'));
const fails = [];
function ok(cond, msg) { if (cond) console.log('ok   ' + msg); else { fails.push(msg); console.log('FAIL ' + msg); } }
const text = (f) => fs.readFileSync(R + f, 'utf8');
function has(file, sub, label) { const t = text(file); ok(t.includes(sub), label || (file + ' contains ' + JSON.stringify(sub))); }

console.log('== red-verifier P0-05 independent consistency checks ==');
console.log('generatedAt: ' + new Date().toISOString() + ' (read-only parse)');

// ---- 0. layout ----
const finalFiles = fs.readdirSync(R + 'device/final');
ok(finalFiles.filter((n) => /^\d\d-.*\.txt$/.test(n)).length === 24, 'device/final: 24 final-HAP dumps');
ok(finalFiles.filter((n) => /\.jpeg$/.test(n)).length === 7, 'device/final: 7 screenshots');
ok(finalFiles.includes('hilog-excerpt.txt'), 'device/final: hilog-excerpt.txt present');
ok(fs.existsSync(R + 'device/ui-17-real-error-missing.txt'), 'device root early iteration dumps present (e.g. ui-17-real-error-missing.txt)');
ok(!fs.existsSync(R + 'device/final/ui-17-real-error-missing.txt'), 'ui-17 (early build 2 failed disabled-button attempt) is NOT in device/final (not final evidence)');

// ---- 1. final-HAP evidence claims (device dumps) ----
const F = 'device/final/';
has(F + '01-real-connect-snapshot.txt', 'WS open（HTTP 101）· 23:12:44.039', '01: WS open HTTP 101 at 23:12:44.039');
has(F + '01-real-connect-snapshot.txt', '101 后 2 ms 收到首个可解码业务文本帧（2231 B）', '01: first decodable business frame 2 ms / 2231 B');
has(F + '01-real-connect-snapshot.txt', '握手响应头 3 个', '01: 3 response headers');
has(F + '01-real-connect-snapshot.txt', 'snapshot 1 次：cursor 66 · records 67', '01: follow A snapshot cursor 66 / records 67');
has(F + '03-real-concurrent-round8.txt', '文本帧 49', '03: text frames 49');
ok((text(F + '03-real-concurrent-round8.txt').match(/当前窗口 cursor 77 · records 78（追加 11）· event 帧 11（重复 0，缺口 0）/g) || []).length === 2, '03: both A and B at cursor 77 / records 78 / +11 / 0 dup / 0 gap');
ok((text(F + '03-real-concurrent-round8.txt').match(/assistant-stream 7 帧（start 1 \/ chunk 5 \/ end 1）· revision 7（缺口 0）· 文本增量 4 字 · outcome committed@75/g) || []).length === 2, '03: both streams assistant-stream 7 (1/5/1) rev 7 / 4 chars / committed@75');
ok((text(F + '03-real-concurrent-round8.txt').match(/流式文本（尾部）：实时流八/g) || []).length === 2, '03: both streamed text tails 实时流八');
has(F + '04-real-cancelB.txt', '跟随流 B（session/follow） · cancelled', '04: follow B cancelled');
has(F + '04-real-cancelB.txt', '已发 4', '04: sent 4 (cancel frame included)');
has(F + '05-real-after-cancel-round9.txt', '文本帧 72', '05: text frames 72');
has(F + '05-real-after-cancel-round9.txt', '当前窗口 cursor 85 · records 86（追加 19）', '05: A cursor 85 / records 86 / +19');
has(F + '05-real-after-cancel-round9.txt', 'assistant-stream 14 帧（start 2 / chunk 10 / end 2）· revision 14（缺口 0）· 文本增量 8 字 · outcome committed@83', '05: A assistant-stream 14 (2/10/2) rev14 / 8 chars / committed@83');
has(F + '05-real-after-cancel-round9.txt', '流式文本（尾部）：实时流八实时流九', '05: A streamed text 实时流八实时流九');
has(F + '05-real-after-cancel-round9.txt', '当前窗口 cursor 77 · records 78（追加 11）', '05: B frozen at cursor 77 / records 78 / +11');
has(F + '05-real-after-cancel-round9.txt', 'assistant-stream 7 帧（start 1 / chunk 5 / end 1）· revision 7（缺口 0）· 文本增量 4 字 · outcome committed@75', '05: B frozen assistant-stream 7 / rev7 / 4 chars');
has(F + '06-real-error-missing-session.txt', 'error session/not-found ✓', '06: missing session -> session/not-found');
has(F + '07-real-error-unknown-endpoint.txt', 'error gateway/invocation-unavailable ✓', '07: unknown endpoint -> gateway/invocation-unavailable');
has(F + '08-real-auth-nocookie.txt', '无 Cookie 连接 error code=200 data=401', '08: no-cookie -> error 200/401');
has(F + '08-real-auth-nocookie.txt', '文本帧 74', '08: main WS text frames still 74');
has(F + '08-real-auth-nocookie.txt', '已发 6', '08: main WS sent still 6');
has(F + '09-real-auth-origin.txt', 'Origin 无端口连接（supportOriginPort=false） error code=200 data=403', '09: wrong origin -> error 200/403');
has(F + '09-real-auth-origin.txt', '文本帧 74', '09: main WS text frames still 74');
has(F + '09-real-auth-origin.txt', '已发 6', '09: main WS sent still 6');
has(F + '10-real-duplicate-stream-1008.txt', 'WS closed code=1008 reason=invalid Remote stream request', '10: duplicate streamId -> WS 1008 invalid Remote stream request');
has(F + '11-real-reconnect-same-view.txt', 'WS open（HTTP 101）· 23:14:29.204', '11: reconnect WS open 23:14:29.204');
has(F + '11-real-reconnect-same-view.txt', 'snapshot 1 次：cursor 85 · records 86', '11: reconnect snapshot cursor 85 / records 86');
has(F + '11-real-reconnect-same-view.txt', 'assistant-stream 0 帧（start 0 / chunk 0 / end 0）· revision 14（缺口 0）· 文本增量 0 字', '11: reconnect counters reset, revision 14, gaps 0');
has(F + '12-real-close-1000.txt', 'WS closed code=1000 reason=p05-leave', '12: client close 1000 p05-leave');
has(F + '13-mock-connect.txt', 'snapshot 1 次：cursor 4 · records 5', '13: mock connect snapshot cursor 4 / records 5');
has(F + '13-mock-connect.txt', '101 后 23 ms 收到首个可解码业务文本帧（102 B）', '13: mock first frame 23 ms / 102 B');
has(F + '14-mock-followB-opened.txt', '当前窗口 cursor 5 · records 6（追加 1）', '14: follow B opened with cursor 5 / records 6 / +1');
has(F + '15-mock-both-advancing.txt', '当前窗口 cursor 18 · records 19（追加 14）', '15: both streams advancing (A 18/19/+14)');
has(F + '16-mock-cancelA-isolation.txt', '跟随流 A（session/follow） · cancelled', '16: follow A cancelled');
has(F + '16-mock-cancelA-isolation.txt', '取消后迟到 1', '16: late-after-cancel count 1');
has(F + '16-mock-cancelA-isolation.txt', '当前窗口 cursor 18 · records 19（追加 14）', '16: A frozen at cursor 18 / records 19 / +14');
has(F + '16-mock-cancelA-isolation.txt', '跟随流 B（session/follow） · live', '16: follow B still live');
has(F + '16-mock-cancelA-isolation.txt', '当前窗口 cursor 14 · records 15（追加 10）', '16: B continued to cursor 14 / records 15 / +10');
has(F + '16-mock-cancelA-isolation.txt', 'assistant-stream 20 帧（start 5 / chunk 10 / end 5）· revision 20（缺口 0）· 文本增量 85 字 · outcome committed@14', '16: B assistant-stream 20 (5/10/5) rev 20 / 85 chars / committed@14');
has(F + '16-mock-cancelA-isolation.txt', 'projection 13 帧（变更 13 项）', '16: control stream kept receiving projections (13 frames)');
has(F + '17-mock-scenarios.txt', '文本帧 202（最大 1048672 B）· 二进制 1 · 未知流 0 · 畸形 0 · 取消后迟到 1 · 已发 11', '17: 202 text frames, max 1,048,672 B, binary 1, unknown/malformed 0');
has(F + '17-mock-scenarios.txt', 'end：mock/end · end 帧 ✓（服务端正常结束）', '17: mock/end -> end frame');
has(F + '17-mock-scenarios.txt', 'error mock/error ✓', '17: mock/error -> mock/error error');
has(F + '17-mock-scenarios.txt', '收到二进制帧 177 B（原生标记协议异常，不解析）', '17: binary frame 177 B marked protocol anomaly, not parsed');
has(F + '17-mock-scenarios.txt', '文本帧 65630 B', '17: large 64 KB -> 65,630 B text frame');
has(F + '17-mock-scenarios.txt', '文本帧 262239 B', '17: large 256 KB -> 262,239 B text frame');
has(F + '17-mock-scenarios.txt', '文本帧 1048672 B', '17: large 1024 KB -> 1,048,672 B text frame');
has(F + '18-mock-close1008.txt', 'WS closed code=1008 reason=mock policy', '18: mock close 1008 mock policy');
has(F + '19-mock-close1001.txt', 'WS closed code=1001 reason=mock peer left', '19: mock close 1001 mock peer left');
has(F + '20-mock-dup1008.txt', 'WS closed code=1008 reason=invalid Remote stream request', '20: duplicate open -> 1008');
has(F + '21-mock-nopong-at5s.txt', '已连接 6 s', '21: connected at least 6 s before pong timeout');
has(F + '22-mock-nopong-after.txt', 'WS closed code=0 reason=The link is down', '22: nopong -> WS closed code 0 The link is down');
has(F + '22-mock-nopong-after.txt', 'WebSocket 连接失败', '22: UI title becomes 连接失败 (error overwrites close)');
has(F + '22-mock-nopong-after.txt', '文本帧 18（最大 1354 B）', '22: text frames frozen at 18');
has(F + '23-after-restart-list.txt', '共 7 个会话', '23: after DSH restart list shows 7 sessions');
has(F + '24-after-restart-reconnect.txt', 'snapshot 1 次：cursor 85 · records 86', '24: reconnect snapshot cursor 85 / records 86');
has(F + '24-after-restart-reconnect.txt', '当前窗口 cursor 86 · records 87（追加 1）', '24: after end-seed cursor 86 / records 87 / +1');

// ---- 2. mock state JSON ----
const s1 = read('mock/final-state-01-after-connect.json');
const hs = s1.handshakes[0];
ok(hs.responseStatus === 101 && hs.accepted === true, 'mock hs-1: 101 accepted');
ok(hs.hasCookie === true && hs.cookieCount === 1 && hs.cookiePrefixDshRemote === true && hs.cookieName === 'dsh-remote-*' && hs.hasOtherCookie === false && hs.dshRemoteCookieCount === 1, 'mock hs-1: exactly one dsh-remote-* cookie, no other cookie');
ok(hs.origin === 'http://2.0.1.3:3092' && hs.host === '2.0.1.3:3092' && hs.originHasPort === true && hs.originAuthorityEqualsHost === true, 'mock hs-1: origin=http://2.0.1.3:3092, host=2.0.1.3:3092, port + authority==host');
ok(hs.hasUpgrade === true && hs.hasConnection === true && hs.hasSecKey === true && hs.secVersion === '13', 'mock hs-1: Upgrade/Connection/Sec-WebSocket-Key/version 13');
ok(hs.hasSecWebSocketExtensions === false && hs.hasSecWebSocketProtocol === false, 'mock hs-1: no extensions / no subprotocol offered');
ok(JSON.stringify(hs.responseHeaders) === JSON.stringify(['connection', 'sec-websocket-accept', 'upgrade']), 'mock hs-1: 3 response headers connection/sec-websocket-accept/upgrade');
ok(hs.responseHasSecWebSocketExtensions === false && hs.responseHasSecWebSocketProtocol === false, 'mock hs-1: response no extensions / no protocol');
ok(hs.headerNames.includes('cookie') && hs.headerNames.includes('origin') && hs.headerNames.includes('host'), 'mock hs-1: request header names include cookie/origin/host');
ok(s1.clientFrames.every((f) => f.masked === true), 'mock state-01: all client frames masked=true (' + s1.clientFrames.length + ')');
ok(!/dsh-remote-[A-Za-z0-9_-]{20,}/.test(JSON.stringify(s1)) && !/Cookie:\s*dsh-remote/.test(JSON.stringify(s1)), 'mock state-01: no raw cookie value / Cookie header value stored');
const s2 = read('mock/final-state-02-after-cancelA.json');
ok(s2.counts.clientCancels === 1 && s2.counts.lateAfterCancelSent === 1 && s2.lateAfterCancel.length === 1, 'mock state-02: 1 client cancel, 1 late-after-cancel sent');
const s3 = read('mock/final-state-03-after-scenarios.json');
ok(s3.counts.endsSent === 1 && s3.counts.errorsSent === 2 && s3.counts.binarySent === 1 && s3.counts.lateAfterCancelSent === 1 && s3.counts.itemsSent === 200, 'mock state-03: ends=1 errors=2 binary=1 late=1 items=200');
ok(s3.counts.clientUplinkItems === 0 && s3.counts.clientUplinkEnds === 0 && s3.counts.clientBinaryFrames === 0, 'mock state-03: client sent 0 uplink items/ends/binary (read-only stream control only)');
const s4 = read('mock/final-state-04-after-close1008.json');
ok(s4.closes.some((c) => c.code === 1008 && c.reason === 'mock policy'), 'mock state-04: close 1008 mock policy');
const s5 = read('mock/final-state-05-after-close1001.json');
ok(s5.closes.some((c) => c.code === 1001 && c.reason === 'mock peer left'), 'mock state-05: close 1001 mock peer left');
const s6 = read('mock/final-state-06-after-dup.json');
ok(s6.counts.protocolErrors >= 1 && s6.closes.some((c) => c.code === 1008 && c.reason === 'invalid Remote stream request'), 'mock state-06: duplicate open -> protocol error + close 1008');
const s7 = read('mock/final-state-07-nopong.json');
ok(s7.counts.pingsReceived === 1 && s7.counts.pongsSent === 0 && s7.counts.pongsReceived === 0, 'mock nopong: 1 client Ping received, 0 Pong sent/received');
ok(s7.pings.length === 1 && s7.pings[0].t === 5009 && s7.pings[0].noPong === true && s7.pings[0].replied === false, 'mock nopong: Ping at t=5009 ms, no reply');
ok(s7.closes.length === 1 && s7.closes[0].t === 9039 && s7.closes[0].by === 'transport' && s7.counts.activeConnections === 0, 'mock nopong: transport closed at t=9039 ms, activeConnections 0');

// ---- 3. pure logic / reference ----
const rr = read('reference/reducer-replay.json');
ok(rr.pass === true && rr.passed === 38 && rr.total === 38, 'reducer-replay: 38/38 pass');
ok(rr.counts.followFrames === 37 && rr.counts.followApplied === 37 && rr.counts.controlFrames === 23 && rr.counts.controlApplied === 23, 'reducer-replay: 37 follow + 23 control frames all applied');
const st = read('mock/node-selftest.json');
ok(st.summary.total === 27 && st.summary.passed === 27 && st.summary.failed === 0, 'mock/node-selftest: 27/27');
const sf = read('reference/s-ref-frames.json');
ok(sf.reconciliation.summary.total === 76 && sf.reconciliation.summary.passed === 76 && sf.reconciliation.summary.failed === 0 && sf.reconciliation.summary.allPassed === true, 's-ref-frames reconciliation: 76/76 allPassed');
ok(sf.frameCounts.totalInbound === 60 && sf.frameCounts.followFrames === 37 && sf.frameCounts.controlFrames === 23 && sf.frameCounts.otherInbound === 0 && sf.frameCounts.outboundTextFrames === 2 && sf.frameCounts.outboundCloseFrames === 1, 's-ref-frames: 60 inbound = 37 follow + 23 control; 0 other; 2 outbound text + 1 close');
for (const n of [8, 9]) {
  const r = read('reference/device-s-stream-round-' + n + '.json');
  const okText = (n === 8 && r.text === '请只回复：实时流八') || (n === 9 && r.text === '请只回复：实时流九');
  ok(okText && r.prompt.accepted === true && r.turnEndKind === 'completed', 'round ' + n + ': prompt accepted + turn completed (' + r.text + ')');
  if (n === 8) ok(r.userMessageSeq === 71 && r.assistantMessages[0].seq === 75 && r.assistantMessages[0].text === '实时流八' && JSON.stringify(r.newEventSeqRange) === '[67,77]' && r.stateAfter.cursor === 77, 'round 8: user71 assistant75 text 实时流八 range[67,77] cursor77');
  if (n === 9) ok(r.userMessageSeq === 82 && r.assistantMessages[0].seq === 83 && r.assistantMessages[0].text === '实时流九' && JSON.stringify(r.newEventSeqRange) === '[78,85]' && r.stateAfter.cursor === 85, 'round 9: user82 assistant83 text 实时流九 range[78,85] cursor85');
}

// ---- 4. read-only current snapshot (red-audit, taken via reference.mjs --snapshot) ----
try {
  const cur = read('red-audit/s-stream-snapshot-readonly.json');
  const recs = cur.events.records;
  ok(cur.sessionId === 'session-2a9b76a5-0e27-41dd-a5b9-1ca715a8e469' && cur.summary.cursor === 86 && cur.summary.eventCount === 87, 'current snapshot: S_STREAM cursor 86 / 87 events');
  ok(recs.length === 87 && recs[86].event.type === 'session/end-seed' && recs[86].event.seq === 86, 'current snapshot: seq 86 is session/end-seed (confirms README end-seed claim)');
  ok(cur.summary.eventTypes['session/end-seed'] === 2, 'current snapshot: session/end-seed x2 (seq 66 + 86)');
} catch (e) { fails.push('current snapshot check: ' + e.message); console.log('FAIL current snapshot: ' + e.message); }

console.log('');
if (fails.length) { console.log('RESULT: FAIL (' + fails.length + ')'); for (const f of fails) console.log('  - ' + f); process.exit(1); }
console.log('RESULT: ALL ASSERTIONS PASSED (read-only recomputation)');
