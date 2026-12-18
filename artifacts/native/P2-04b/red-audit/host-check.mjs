// red-verifier P2-04b independent Host snapshot / data-tree / zstd event / build3 attribution check.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
const DIR = 'artifacts/native/P2-04b';
const tmp = os.tmpdir();
const runtime = path.join(tmp, 'dsh-native-p04');
const backup = path.join(tmp, 'dsh-native-p04-backup-p103h');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const results = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const a = JSON.parse(fs.readFileSync(path.join(DIR, 'host-original-before.json'), 'utf8'));
const b = JSON.parse(fs.readFileSync(path.join(DIR, 'host-original-after.json'), 'utf8'));
const hd = JSON.parse(fs.readFileSync(path.join(DIR, 'host-diff.json'), 'utf8'));
const hdt = fs.readFileSync(path.join(DIR, 'host-diff.txt'), 'utf8');
const rt = fs.readFileSync(path.join(DIR, 'README.md'), 'utf8');
const df = fs.readFileSync(path.join(DIR, 'device-facts.txt'), 'utf8');
const us = fs.readFileSync(path.join(DIR, 'ui-evidence-summary.txt'), 'utf8');
const mf = fs.readFileSync(path.join(DIR, 'manifest.txt'), 'utf8');
const fields = ['agentAvailable', 'projectionsKind', 'projectionsAsOfSeq'];
const strip = (o) => { const c = { ...o }; for (const f of fields) delete c[f]; return c; };
function tree(root, sub, withStat) {
  const out = {};
  const d = path.join(root, sub);
  if (!fs.existsSync(d)) return out;
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(p, r);
      else {
        const st = fs.statSync(p);
        out[r] = { sha: sha(fs.readFileSync(p)), size: st.size, mtimeMs: st.mtimeMs, mtime: st.mtime.toISOString() };
      }
    }
  })(d, '');
  return out;
}
const fsTree = { sessions: tree(runtime, 'home/sessions'), storages: tree(runtime, 'home/storages'), profiles: tree(runtime, 'home/profiles') };
const bkTree = { sessions: tree(backup, 'home/sessions'), storages: tree(backup, 'home/storages'), profiles: tree(backup, 'home/profiles') };
let backupCount = 0;
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name)); else backupCount++; } })(backup);

ck('snapshots: before 00:20:54.515 / after 00:29:31.956; 24->24, 2->2, arch/pin 0->0, add/rem 0', () => {
  if (a.capturedAt !== '2026-12-18T16:20:54.515Z' || b.capturedAt !== '2026-12-18T16:29:31.956Z') throw new Error('capturedAt');
  if (a.sessions.length !== 24 || b.sessions.length !== 24 || a.count !== 24 || b.count !== 24) throw new Error('sessions');
  if (a.workspaceFollowBaseline.items.length !== 2 || b.workspaceFollowBaseline.items.length !== 2) throw new Error('projects');
  if (a.workspaceFollowBaseline.archivedSessionIds.length !== 0 || b.workspaceFollowBaseline.archivedSessionIds.length !== 0) throw new Error('archived');
  if (a.workspaceFollowBaseline.pinnedSessionIds.length !== 0 || b.workspaceFollowBaseline.pinnedSessionIds.length !== 0) throw new Error('pinned');
  if (JSON.stringify(a.workspaceFollowBaseline) !== JSON.stringify(b.workspaceFollowBaseline)) throw new Error('workspaceEqual');
  if (b.sessions.some((s) => !a.sessions.some((x) => x.sessionId === s.sessionId))) throw new Error('added');
  if (a.sessions.some((s) => !b.sessions.some((x) => x.sessionId === s.sessionId))) throw new Error('removed');
});
ck('snapshot changed exactly 2/24 only runtime fields (A 3 fields, B 2); stable fields equal', () => {
  const changed = [];
  for (const x of a.sessions) {
    const y = b.sessions.find((s) => s.sessionId === x.sessionId);
    if (JSON.stringify(x) !== JSON.stringify(y)) {
      const f = [];
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) f.push([k, x[k], y[k]]);
      changed.push({ id: x.sessionId, f });
    }
  }
  if (changed.length !== 2) throw new Error('changed=' + changed.length);
  const A = changed.find((x) => x.id === 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3');
  const B = changed.find((x) => x.id === 'session-a2962f22-26a1-48ed-9564-266919f1d270');
  if (!A || !B) throw new Error('targets');
  if (JSON.stringify(A.f) !== JSON.stringify([['agentAvailable', false, true], ['projectionsKind', 'cached', 'sequenced'], ['projectionsAsOfSeq', 2, 3]])) throw new Error('A fields ' + JSON.stringify(A.f));
  if (JSON.stringify(B.f) !== JSON.stringify([['agentAvailable', false, true], ['projectionsKind', 'cached', 'sequenced']])) throw new Error('B fields ' + JSON.stringify(B.f));
  if (JSON.stringify(a.sessions.map(strip)) !== JSON.stringify(b.sessions.map(strip))) throw new Error('stable fields differ');
});
ck('host-diff.json fields match independent recompute; ledger=0 is clearly author ledger; note build3/final build4', () => {
  if (hd.before.capturedAt !== a.capturedAt || hd.after.capturedAt !== b.capturedAt) throw new Error('hd times');
  if (hd.sessionsEqual !== false || hd.stableSessionsEqualIgnoringRuntimeProjections !== true || hd.workspaceEqual !== true) throw new Error('flags');
  if (hd.sessionDiff.added !== 0 || hd.sessionDiff.removed !== 0 || hd.sessionDiff.changed !== 2 || hd.sessionDiff.details.length !== 2) throw new Error('diff counts');
  if (hd.authorReportedWriteRpcCalls !== 0) throw new Error('ledger count');
  if (!/author ledger is not a snapshot field/i.test(hd.authorLedgerNote || '')) throw new Error('ledger caveat missing');
  if (!/build3/.test(hd.authorLedgerNote) || !/Final build4 opens\/clear\/cold starts added no Host file changes/.test(hd.authorLedgerNote) || !/Do not attribute these to final build4 or to draft persistence/.test(hd.authorLedgerNote)) throw new Error('note build3/final qualification');
  if (/local drafts only/i.test(hd.authorLedgerNote)) throw new Error('stale local drafts only');
});
ck('61-file backup exists; tree counts home/sessions 24, home/storages 26, home/profiles 4; diff 1/1/0; workspace sha unchanged', () => {
  if (backupCount !== 61) throw new Error('backup total ' + backupCount);
  for (const [k, n] of [['sessions', 24], ['storages', 26], ['profiles', 4]]) {
    if (Object.keys(fsTree[k]).length !== n || Object.keys(bkTree[k]).length !== n) throw new Error(k + ' counts');
  }
  const diff = (k) => [...new Set([...Object.keys(fsTree[k]), ...Object.keys(bkTree[k])])].sort().filter((x) => !fsTree[k][x] || !bkTree[k][x] || fsTree[k][x].sha !== bkTree[k][x].sha);
  const ds = diff('sessions');
  if (ds.length !== 1 || !ds[0].endsWith('/session-814ba92c-3295-46fd-9962-ac26d6ae1fa3/session.v4.jsonl.zstd')) throw new Error('sessions diff ' + JSON.stringify(ds));
  if (diff('storages').length !== 1 || !diff('storages')[0].endsWith('/session-814ba92c-3295-46fd-9962-ac26d6ae1fa3.json')) throw new Error('storages diff ' + JSON.stringify(diff('storages')));
  if (diff('profiles').length !== 0) throw new Error('profiles diff');
  const ws1 = fs.readFileSync(path.join(backup, 'home/storages/workspace.json'));
  const ws2 = fs.readFileSync(path.join(runtime, 'home/storages/workspace.json'));
  if (sha(ws1) !== 'e0a8fc9e5f618136fb6c585272685497703aebf18cda605da459434cd0807bad' || sha(ws1) !== sha(ws2)) throw new Error('workspace sha');
});
ck('data diff details: A log 351->431 B 4->5 records; B log identical to backup; A projcache changed; B projcache content same', () => {
  const Ak0 = Object.keys(fsTree.sessions).find((k) => k.includes('/session-814ba92c-3295-46fd-9962-ac26d6ae1fa3/'));
  const A = fsTree.sessions[Ak0];
  const Ab = bkTree.sessions[Ak0];
  if (Ab.size !== 351 || A.size !== 431) throw new Error('A sizes ' + Ab.size + '->' + A.size);
  const Bk = Object.keys(fsTree.sessions).find((k) => k.includes('session-a2962f22'));
  if (fsTree.sessions[Bk].sha !== bkTree.sessions[Bk].sha || fsTree.sessions[Bk].size !== bkTree.sessions[Bk].size) throw new Error('B log differs');
  const Ak = Object.keys(fsTree.storages).find((k) => k.includes('session-814ba92c'));
  if (fsTree.storages[Ak].sha === bkTree.storages[Ak].sha) throw new Error('A projcache unchanged');
  const Bsk = Object.keys(fsTree.storages).find((k) => k.includes('session-a2962f22'));
  if (fsTree.storages[Bsk].sha !== bkTree.storages[Bsk].sha) throw new Error('B projcache content differs');
});
ck('zstd session A log: old is prefix; appended exactly session/end-seed seq3 time 1797610874183 data {}; no human/assistant message', () => {
  const ZSTD_MAGIC = 0xfd2fb528;
  function scan(buf) { const fr = []; let o = 0; while (o < buf.length) { const s = o; if (buf.readUInt32LE(o) !== ZSTD_MAGIC) throw new Error('magic'); o += 4; const d = buf.readUInt8(o++); const csf = d >>> 6, ss = (d & 0x20) !== 0, ck = (d & 4) !== 0, df = d & 3, db = df === 3 ? 4 : df, csb = csf === 0 ? (ss ? 1 : 0) : 1 << csf; o += (ss ? 0 : 1) + db + csb; for (;;) { const h = buf.readUIntLE(o, 3); o += 3; const last = (h & 1) !== 0, bt = (h >>> 1) & 3, bs = h >>> 3; o += bt === 1 ? 1 : bs; if (last) break; } if (ck) o += 4; fr.push([s, o]); } return fr; }
  function dec(p) { const buf = fs.readFileSync(p); let txt = ''; for (const [s, e] of scan(buf)) txt += zlib.zstdDecompressSync(buf.subarray(s, e)).toString('utf8'); const ls = txt.split('\n'); if (ls.at(-1) === '') ls.pop(); return { bytes: buf.length, recs: ls.map((l) => JSON.parse(l)) }; }
  const Ak = Object.keys(fsTree.sessions).find((k) => k.includes('session-814ba92c'));
  const o = dec(path.join(backup, 'home/sessions', Ak)); const n = dec(path.join(runtime, 'home/sessions', Ak));
  if (o.bytes !== 351 || o.recs.length !== 4 || n.bytes !== 431 || n.recs.length !== 5) throw new Error('log sizes/records');
  if (JSON.stringify(o.recs) !== JSON.stringify(n.recs.slice(0, 4))) throw new Error('old not prefix');
  if (JSON.stringify(n.recs[4]) !== JSON.stringify({ type: 'session/end-seed', seq: 3, time: 1797610874183, data: {} })) throw new Error('append ' + JSON.stringify(n.recs[4]));
  if (n.recs.some((r) => /human|assistant|message/i.test(r.type || ''))) throw new Error('message record present');
});
ck('build3-window attribution: all changed mtimes 00:21:14-00:21:42 before build4 updateTime 00:26:44.388; final HAP adds no file changes', () => {
  const all = { ...fsTree.sessions, ...fsTree.storages };
  const changedM = Object.entries(all).filter(([k, v]) => !bkTree.sessions[k] || bkTree.sessions[k].sha !== v.sha || bkTree.sessions[k].mtimeMs !== v.mtimeMs)
    .filter(([k, v]) => bkTree.sessions[k] ? bkTree.sessions[k].mtimeMs !== v.mtimeMs : bkTree.storages[k].mtimeMs !== v.mtimeMs);
  // explicit expected mtimes (floor-to-ms as used in docs)
  const Ak = Object.keys(fsTree.sessions).find((k) => k.includes('session-814ba92c'));
  const Bk = Object.keys(fsTree.sessions).find((k) => k.includes('session-a2962f22'));
  const Ap = Object.keys(fsTree.storages).find((k) => k.includes('session-814ba92c'));
  const Bp = Object.keys(fsTree.storages).find((k) => k.includes('session-a2962f22'));
  const floor = (x) => Math.floor(x);
  if (floor(fsTree.sessions[Ak].mtimeMs) !== 1797610874184) throw new Error('A log mtime ' + fsTree.sessions[Ak].mtimeMs);
  if (floor(fsTree.storages[Ap].mtimeMs) !== 1797610874201) throw new Error('A projcache mtime ' + fsTree.storages[Ap].mtimeMs);
  if (floor(fsTree.storages[Bp].mtimeMs) !== 1797610902017) throw new Error('B projcache mtime ' + fsTree.storages[Bp].mtimeMs);
  if (floor(fsTree.sessions[Bk].mtimeMs) !== 1797523904467) throw new Error('B log mtime ' + fsTree.sessions[Bk].mtimeMs);
  const build3Update = 1797610854346, build3Start = Date.parse('2026-12-18T16:20:56.425Z');
  const build4Update = 1797611204388, build4Start = Date.parse('2026-12-18T16:26:46.670Z');
  const final01 = Date.parse('2026-12-18T16:26:51Z'), final02 = Date.parse('2026-12-18T16:26:57Z');
  if (!(build3Update < build3Start && fsTree.sessions[Ak].mtimeMs > build3Start && fsTree.sessions[Ak].mtimeMs < build4Update)) throw new Error('A log not in build3 window');
  if (!(fsTree.storages[Ap].mtimeMs < build4Update && fsTree.storages[Bp].mtimeMs < build4Update)) throw new Error('projcache not in build3 window');
  if (!(fsTree.sessions[Bk].mtimeMs < build3Start)) throw new Error('B log mtime not pre-build3');
  if (!(build4Update < build4Start && build4Start < final01 && final01 < final02)) throw new Error('final timeline');
  if (!(build3Start < final01)) throw new Error('build3 start');
});
ck('corrected narrative in README/device-facts/ui-summary/manifest/host-diff.txt: A/B only 空对话; build3 attribution; final build4 no new Host files', () => {
  for (const [name, t] of [['README', rt], ['device-facts', df], ['ui-summary', us], ['manifest', mf], ['host-diff.txt', hdt]]) {
    if (!/build3|build 3|中间实验/.test(t)) throw new Error(name + ' missing build3');
    if (!/空对话/.test(t) || !/冷会话/.test(t)) throw new Error(name + ' missing badge facts');
    if (/local drafts only/i.test(t)) throw new Error(name + ' stale local drafts only');
  }
  if (!hdt.includes('after 2026-12-19 00:29:31.956 +08')) throw new Error('host-diff header after time');
  if (!/ALL Host persistent\/runtime side effects shown below occurred during build3/.test(hdt)) throw new Error('host-diff attribution');
  if (!hdt.includes('Final build4 (installed updateTime 00:26:44.388')) throw new Error('host-diff final build4');
  if (!/最终 build4 HAP 的打开\/清除\/冷启动未再产生 Host 文件改动/.test(rt)) throw new Error('README final build4');
  if (!/final-01\/08\/14\/19 中 A\/B 两行始终只有 `空对话`，从未显示 `冷会话`/.test(rt)) throw new Error('README badge fact');
});
const failed = results.filter((r) => !r.ok);
const lines = ['== red-verifier P2-04b independent Host snapshot / data-tree / zstd event / build3 attribution check ==', 'generatedAt: ' + new Date().toISOString(), 'checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail'];
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('backup files=' + backupCount + '; home/sessions=24 diff1; home/storages=26 diff1; home/profiles=4 diff0; workspace sha=e0a8fc9e...; A log 351->431 B/4->5 records; B log unchanged; A/B projcache changed/touched in build3 window.');
lines.push('attribution: A log floor mtime 00:21:14.184; A projcache 00:21:14.201; B projcache 00:21:42.017; B log 00:11:44.467; build4 updateTime 00:26:44.388, cold start 00:26:46.670; final-01 00:26:51 (warm) precedes final-02 00:26:57.');
fs.writeFileSync(path.join(DIR, 'red-audit', 'host-check.txt'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
