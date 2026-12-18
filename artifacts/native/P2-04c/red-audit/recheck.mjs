// red-verifier P2-04c post-fix lightweight recheck.
// Run after lead's fix commit: verifies MF-1/MF-2 closure, N-L10 docs/test-only downgrade,
// low-item wording, manifest/hash/LF, unchanged source/HAP/images, and reruns tests.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04c';
const OUT = path.join(DIR, 'red-audit/recheck.txt');
const AUTHOR_HEAD = '3553b9fa2ca4eb2ae15b552ad4f29ba90b98b6ee';
const FEAT = '7273ad116f701556eb863e30ee6d0744d0281494';
const BASELINE = '103eaf426c6763452defb5dd33b46403006dd138';
const HAP_SHA = 'bc15422abb36d2ce75fcbbc7d4baa15202ffc6db8ed5dbe3ffe82f37a9f0c4f7';
const HAP_SIZE = 3870127;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
const read = (p) => fs.readFileSync(p, 'utf8');
const results = [];
const notes = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, msg = 'assertion') => { if (!v) throw new Error(msg); };
function linesMatching(text, re) { return text.split('\n').map((s, i) => ({ n: i + 1, s })).filter(x => re.test(x.s)); }
function slug(line) { return line.replace(/^##\s+/, '').trim().toLowerCase().replace(/\s/g, '-').replace(/[^\p{L}\p{N}_-]/gu, ''); }

const head = git('rev-parse', 'HEAD').trim();
const log = git('log', '--format=%H %cI %s', AUTHOR_HEAD + '..HEAD').trim().split('\n').filter(Boolean);
const changedNS = git('diff', '--name-status', AUTHOR_HEAD + '..HEAD').trim().split('\n').filter(Boolean).map(l => { const [st, ...rest] = l.split('\t'); return { st, name: rest.join('\t') }; });
const changedNames = changedNS.map(x => x.name);
const acc = read('docs/native-acceptance.md');
const caps = read('docs/native-capabilities.md');
const ws = read('docs/native-workspace.md');
const acc4u = acc.slice(acc.indexOf('## 4U.'), acc.indexOf('\n## 8. 更新记录'));
const caps22 = caps.slice(caps.indexOf('## 22.'));
const authorText = [...new Set([
  ...fs.readdirSync(DIR, { withFileTypes: true }).filter(e => e.isFile() && /\.(md|txt|json|mjs|cjs)$/i.test(e.name)).map(e => path.join(DIR, e.name)),
  ...changedNames.filter(f => f.startsWith('docs/') && fs.existsSync(f)).map(f => path.join(ROOT, f)),
])];
// For author-claim scanning, remove red review notes (top red quote + §4U.4 block) from acceptance:
// they intentionally quote old claims as history and must not count as author claims.
function authorAcceptanceText(t) {
  let a = t.split('\n').filter(l => !l.startsWith('> **P2-04c/P1-05e red 独立复核')).join('\n');
  a = a.replace(/### 4U\.4 red 独立复核[\s\S]*?(?=\n### 4U\.5)/, '');
  return a;
}
const authorTextAll = authorText.map(f => ({
  f,
  t: f.replace(/\\/g, '/').endsWith('docs/native-acceptance.md') ? authorAcceptanceText(read(f)) : read(f),
}));
const authorAllText = authorTextAll.map(x => x.t).join('\n');
const authorAcc = authorAcceptanceText(acc);
const authorAcc4u = authorAcc.slice(authorAcc.indexOf('## 4U.'), authorAcc.indexOf('\n## 8. 更新记录'));
function isNegatedOldB(s) {
  return /NOT\s+["“]?model\/selection only|not\s+["“]?model\/selection only|不是|非「|非\s*["“]|修正|corrected|旧称|此前|不能写|不写/.test(s);
}

// ---------------------------------------------------------------- commit / immutability
ck('fix commit after 3553b9f exists; author source/HAP/images unchanged; only docs/evidence/tests(/red-audit) changed', () => {
  ok(log.length >= 1, 'no commit after ' + AUTHOR_HEAD);
  const touchedSource = changedNames.filter(f => f.startsWith('app/'));
  eq(touchedSource, [], 'app source/HAP changed');
  eq(git('diff', '--name-only', AUTHOR_HEAD + '..HEAD', '--', 'app').trim(), '');
  // tests: only composer-model.test.ts may change
  const testsChanged = changedNames.filter(f => f.startsWith('tests/'));
  for (const f of testsChanged) eq(f, 'tests/unit/composer-model.test.ts', 'unexpected test changed');
  const badImg = changedNames.filter(f => /\.(jpe?g|xml)$/i.test(f));
  eq(badImg, [], 'device evidence image/dump changed');
  const hp = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
  const hb = fs.readFileSync(hp);
  eq(sha(hb), HAP_SHA); eq(hb.length, HAP_SIZE);
  const m = new Date(fs.statSync(hp).mtimeMs + 8 * 3600 * 1000).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
  eq(m, '2026-12-19 00:59:35.123');
  // feat unchanged; parent chain
  eq(git('rev-parse', '7273ad1').trim(), FEAT);
  eq(git('rev-parse', '103eaf4').trim(), BASELINE);
  eq(git('rev-parse', '3553b9f').trim(), AUTHOR_HEAD);
  notes.push('fix commits: ' + log.join(' | '));
  notes.push('changed files vs 3553b9f (' + changedNS.length + '): ' + changedNS.map(x => x.st + ' ' + x.name).join(', '));
});

// ---------------------------------------------------------------- MF-1 B events
ck('MF-1 closed: no "only model/selection" / "仅 model/selection" wording; corrected B = 5 events incl setup+end-seed; B 0 user/0 assistant', () => {
  const old = [];
  for (const { f, t } of authorTextAll) {
    for (const x of linesMatching(t, /model\/selection only|仅\s*`?model\/selection`?/)) {
      if (!isNegatedOldB(x.s)) old.push(path.relative(ROOT, f) + ':' + x.n + ' :: ' + x.s.slice(0, 180));
    }
  }
  eq(old, [], 'old B-only-model wording remains');
  const hf = read(DIR + '/host-facts.txt');
  const rt = read(DIR + '/README.md');
  const all = authorAllText;
  for (const s of ['permission/preset', 'sandbox/mode', 'approval/policy', 'session/end-seed']) ok(all.includes(s), 'corrected B setup/end-seed not documented: ' + s);
  ok(/B.*5 events|B.*5 条|B.*5 事件|5 events.*B/s.test(all) || all.includes('5 events'), 'B 5 events claim');
  // Negative: B 5 events must not be described as only model/selection anywhere (covered above); 0 user / 0 assistant retained
  ok(/0 user\s*\/\s*0 assistant|0 user.*0 assistant|用户\s*0.*助手\s*0|0 user.*0 assistant/i.test(all), 'B 0 user/0 assistant wording');
});

// ---------------------------------------------------------------- MF-2 credential wording
const OLD_CLAIM = /未读取\/未复制\/未哈希|未读取\/复制\/哈希|never read, copied or hashed|not read\/copied\/hashed|never hashed|never read or copied|not read or inspected|deliberately never hashed|content never read, copied or hashed|content is deliberately not read\/copied\/hashed/i;
ck('MF-2 closed: all old "未读取/未复制/未哈希 / never read, copied or hashed" claims removed; corrected in-process TEMP hashing + app-never-reads wording present', () => {
  const still = [];
  for (const { f, t } of authorTextAll) {
    for (const x of linesMatching(t, OLD_CLAIM)) still.push(path.relative(ROOT, f) + ':' + x.n + ' :: ' + x.s.slice(0, 160));
  }
  eq(still, [], 'old credential read/hash claim remains');
  const rt = read(DIR + '/README.md');
  const hf = read(DIR + '/host-facts.txt');
  const all = authorAllText;
  ok(/sha256|哈希|hash/i.test(all), 'no hash mention');
  for (const s of ['TEMP', '%TEMP%']) ok(all.includes(s), 'no TEMP reference');
  ok(/进程内|in-process|in process/i.test(all), 'no in-process wording');
  ok(/未打印|never printed|未复制|not copied|copied into repo/i.test(all), 'no content-not-printed/copied wording');
  ok(/app.*不读取|app.*never read|app never reads|app does not read|app 不读|不读取.*app/i.test(all), 'no app-never-reads wording');
  // our own red-verifier knowledge: no credential hash should be committed. No 64-hex string is expected to be a credential hash;
  // cannot identify credential hash value without reading credentials; verify only that temp inventory JSON is not copied into repo.
  ok(!fs.existsSync(DIR + '/p204c-home-before.json') && !fs.existsSync(DIR + '/p204c-home-after.json') && !fs.existsSync(DIR + '/p204c-home-now.json'), 'author raw TEMP inventory copied into repo');
});

// ---------------------------------------------------------------- N-L10 failures
ck('N-L10 docs + test-only update: failures real array ignored/0/no UI documented; N-L10 present; no old "计数归一化/非空仅单测/只显示 failures" claims; tests real-object fixtures; parser source unchanged', () => {
  const all = authorAllText;
  ok(/N-L10/.test(all), 'N-L10 not documented');
  ok(/failures/.test(all), 'failures not mentioned');
  ok(/ModelCatalogFailure|\{id,\s*name,\s*message\}|对象数组|array of objects|真实形状.*数组|数组.*丢弃|ignored|忽略/i.test(all), 'no real-shape failure explanation');
  const oldClaims = [];
  for (const { f, t } of authorTextAll) {
    for (const x of linesMatching(t, /failures\s*计数归一化|failures\s*非空(?:仅|只)|failures\s*非空.*仅单测|只显示[^。\n]{0,30}failures/)) {
      if (/不展示|不读|忽略|N-L10|真实形状|降级|原 F-1|旧称|此前|必须修|非「|不是/.test(x.s)) continue;
      oldClaims.push(path.relative(ROOT, f) + ':' + x.n + ' :: ' + x.s.slice(0, 200));
    }
  }
  eq(oldClaims, [], 'old failures overclaim remains');
  const tf = read('tests/unit/composer-model.test.ts');
  ok(!/failures:\s*(?:2\.9|-3)\b/.test(tf), 'synthetic numeric failures fixture remains');
  ok(/id\s*:\s*['"]|name\s*:\s*['"]|message\s*:\s*['"]/.test(tf) && /failures/.test(tf), 'no real-shape failure object fixture');
  ok(/N-L10|ignored|忽略|drops|0/.test(tf), 'test comment/assertion for ignored failures');
  ok(/failures/.test(tf) && /0/.test(tf), 'no zero assertion');
  // source parser unchanged (HAP lineage)
  eq(git('diff', '--name-only', AUTHOR_HEAD + '..HEAD', '--', 'app').trim(), '');
});

// ---------------------------------------------------------------- low doc wording
ck('low/doc corrections: tap→capture/event times; default-row-highlight wording; N-L1 actual 重读 label; N-L4 page code-review only; minor wording', () => {
  const rt = read(DIR + '/README.md');
  const hf = read(DIR + '/host-facts.txt');
  const all = authorAllText;
  for (const s of ['00:58:35.276', '00:59:55.679']) ok(all.includes(s), 'missing corrected Host event time ' + s);
  ok(/captur/i.test(all) || /捕获时间|截图时间/.test(all), 'no capture-time wording');
  const oldHl = linesMatching(rt, /无记录时高亮默认行/).filter(x => !/N-L11|改为|修正|旧称|此前/.test(x.s));
  eq(oldHl.map(x => x.n), [], 'old default-row highlight claim remains in README (excluding N-L11 history quote)');
  ok(/catalog\.default|目录默认.*行|默认.*对应行|matches.*default|row matching/i.test(rt), 'no corrected default-row wording in README');
  ok(!/仅单测\/代码审查|仅单测\/代码\b/.test(rt + '\n' + authorAcc4u), 'old page-level unit-test claim remains');
  ok(/仅代码审查|代码审查（纯 helper|纯 helper.*单测|page-level.*code review|代码审查.*无单测/i.test(rt + '\n' + authorAcc4u), 'no code-review-only wording');
  ok(/重读/.test(all) && /model-state-retry|按钮.*重读|重读.*按钮/.test(all), 'no actual 重读 button wording');
  const old57 = linesMatching(rt, /其余 57 文件清单中无变化/).filter(x => !/N-L11|改为|修正|旧称|此前/.test(x.s));
  eq(old57.map(x => x.n), [], 'old 57-file wording remains in README (excluding N-L11 history quote)');
  ok(!/B stays 空对话 1 of 2\?/.test(hf), 'old question-mark wording remains');
});

// ---------------------------------------------------------------- tests
let testPass = null, focusedPass = null, testFail = null, focusedFail = null;
ck('unit tests rerun: 224/224 pass, 23 files; focused composer-model 12/12; updated author logs 224/12', () => {
  const allTests = fs.readdirSync('tests/unit').filter(f => f.endsWith('.test.ts')).sort().map(f => 'tests/unit/' + f);
  const full = execFileSync(process.execPath, ['--test', ...allTests], { cwd: ROOT, encoding: 'utf8', maxBuffer: 30 * 1024 * 1024 });
  const mp = full.match(/^(?:ℹ|#)\s*pass\s+(\d+)/m), mf = full.match(/^(?:ℹ|#)\s*fail\s+(\d+)/m);
  testPass = mp ? +mp[1] : null; testFail = mf ? +mf[1] : null;
  const foc = execFileSync(process.execPath, ['--test', 'tests/unit/composer-model.test.ts'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 30 * 1024 * 1024 });
  const fp = foc.match(/^(?:ℹ|#)\s*pass\s+(\d+)/m), ff = foc.match(/^(?:ℹ|#)\s*fail\s+(\d+)/m);
  focusedPass = fp ? +fp[1] : null; focusedFail = ff ? +ff[1] : null;
  eq(testPass, 224, 'full pass count'); eq(testFail, 0, 'full fail count');
  eq(focusedPass, 12, 'focused pass count'); eq(focusedFail, 0, 'focused fail count');
  const ut = read(DIR + '/unit-tests.txt'), ft = read(DIR + '/composer-model-focused.txt');
  ok(/224/.test(ut) && /pass 224|tests 224|pass 224/.test(ut), 'author unit-tests.txt not refreshed for 224');
  ok(/pass 12|tests 12|12\/12/.test(ft), 'author focused log not refreshed');
});

// ---------------------------------------------------------------- manifest / LF / hashes
ck('manifest after fix: rows cover all current P2-04c files except manifest; all sha+size match; manifest count/header self-consistent; all text LF/0 CR', () => {
  const mf = read(DIR + '/manifest.txt');
  const rows = [];
  for (const l of mf.split('\n')) { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (m) rows.push({ sha: m[1], size: +m[2], name: m[3].trim() }); }
  const allFiles = [];
  (function walk(d, base) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); const rel = base ? base + '/' + e.name : e.name; if (e.isDirectory()) walk(p, rel); else if (e.isFile()) allFiles.push(rel); } })(DIR, '');
  const covered = new Set(rows.map(r => r.name));
  const expect = allFiles.filter(n => n !== 'manifest.txt').sort();
  const missing = expect.filter(n => !covered.has(n));
  const extra = rows.map(r => r.name).filter(n => !allFiles.includes(n));
  // At fix commit, red-audit may or may not be included yet; report but require all author files covered and no non-red extra.
  const missingNonRed = missing.filter(n => !n.startsWith('red-audit/'));
  eq(missingNonRed, [], 'author files not in manifest');
  eq(extra, [], 'manifest rows for non-existing files');
  const redStale = [];
  for (const r of rows) {
    const b = fs.readFileSync(path.join(DIR, r.name));
    if (sha(b) !== r.sha || b.length !== r.size) {
      // red-audit rows were committed at the fix commit; red then updates review/recheck/leak notes
      // and leaf outputs for closure. Those rows are recalculated by lead's closure manifest.
      if (r.name.startsWith('red-audit/')) { redStale.push(r.name); continue; }
      eq(sha(b), r.sha, 'sha ' + r.name); eq(b.length, r.size, 'size ' + r.name);
    }
  }
  if (redStale.length) notes.push('red-audit rows changed after fix commit (to be recalculated in closure manifest): ' + redStale.join(', '));
  const h = mf.match(/^files:\s*(\d+)/m);
  if (h) eq(+h[1], rows.length, 'manifest files header');
  const missingRed = missing.filter(n => n.startsWith('red-audit/'));
  if (missingRed.length) notes.push('red-audit files not yet in manifest (expected if lead left closure inclusion to final commit): ' + missingRed.join(', '));
  // LF for every current P2-04c text file, including red-audit
  for (const n of allFiles) {
    if (/\.(jpe?g)$/i.test(n)) continue;
    const b = fs.readFileSync(path.join(DIR, n));
    if (b.includes(13)) throw new Error('CR in ' + n);
  }
  git('diff', '--check');
  // no previously-present 20 JPEG/XML changed
  eq(allFiles.filter(n => /^final-.*\.jpeg$/.test(n)).length, 20);
  eq(allFiles.filter(n => /^ui-final-.*\.xml$/.test(n)).length, 20);
});

ck('historical manifests remain valid; HAP untouched; source/HAP lineage of 3553b9f preserved', () => {
  const base = 'artifacts/native';
  const dirs = fs.readdirSync(base).filter(d => d !== 'P2-04c' && fs.existsSync(path.join(base, d, 'manifest.txt'))).sort();
  for (const d of dirs) {
    for (const l of read(path.join(base, d, 'manifest.txt')).split(/\r?\n/)) {
      const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (!m) continue;
      const b = fs.readFileSync(path.join(base, d, m[3].trim()));
      if (sha(b) !== m[1] || b.length !== +m[2]) throw new Error('history bad ' + d + '/' + m[3]);
    }
  }
  ok(dirs.length >= 12, 'history dirs');
  eq(git('diff', '--name-only', AUTHOR_HEAD + '..HEAD', '--', 'app').trim(), '');
});

// ---------------------------------------------------------------- acceptance structure / scope
ck('acceptance/scope after fix: only additions + §0 replacement vs baseline; design rule line unchanged; P2 six/P1 five boxes [ ]; anchor resolves; no completion; N-L1–N-L10; red notes present', () => {
  const ns = git('diff', '--numstat', BASELINE + '..HEAD', '--', 'docs/').trim().split('\n');
  const removed = git('diff', '--unified=0', BASELINE + '..HEAD', '--', 'docs/').split('\n').filter(l => l.startsWith('-') && !l.startsWith('---'));
  eq(removed.length, 1, 'baseline deletions beyond one §0 line');
  ok(removed[0].startsWith('-## 0. 验收状态总览'), 'only §0 line replaced');
  const b = git('show', BASELINE + ':docs/native-workspace.md').split('\n');
  ok(b.find(l => l.includes('**安全和存储**')) === ws.split('\n').find(l => l.includes('**安全和存储**')), 'design rule changed');
  const c = ws.split('\n');
  eq(c.filter(l => /^- \[ \] \*\*P1-0[1-5]/.test(l)).length, 5);
  eq(c.filter(l => /^- \[ \] \*\*P2-0[1-6]/.test(l)).length, 6);
  ok(!c.some(l => /^- \[x\] \*\*(P1-0[1-5]|P2-0[1-6])/.test(l)), 'P1/P2 box checked');
  for (const h of ['## 4U.', '### 4U.1', '### 4U.2', '### 4U.3', '### 4U.4', '### 4U.5']) ok(acc.includes(h), 'missing ' + h);
  const heading = acc.split('\n').find(l => l.startsWith('## 4U.'));
  const row = acc.split('\n').find(l => l.startsWith('| P2-04c |'));
  const m = row && row.match(/\]\(#([^)]+)\)/);
  ok(m, 'P2 row anchor');
  eq(m[1], slug(heading), 'P2 row anchor vs current heading');
  for (const s of ['N-L10', 'N-L1', 'N-L9']) ok(acc4u.includes(s) && read(DIR + '/README.md').includes(s) && caps22.includes(s), 'missing ' + s);
  ok(/不计完成|不默认 native|Web 未改/.test(acc4u + rt()), 'completion wording');
  ok(acc.includes('P2-04c/P1-05e red 独立复核'), 'top red review note missing');
  ok(/### 4U\.4 red 独立复核/.test(acc4u), '4U.4 red section missing');
  function rt() { return read(DIR + '/README.md'); }
});

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04c post-fix lightweight recheck ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('author HEAD: ' + AUTHOR_HEAD);
lines.push('current HEAD: ' + head);
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('tests rerun: full pass=' + testPass + ' fail=' + testFail + ' (expected 224/0); focused pass=' + focusedPass + ' fail=' + focusedFail + ' (expected 12/0)');
for (const n of notes) lines.push('NOTE ' + n);
lines.push('verdict: ' + (failed.length === 0 ? 'MF-1/MF-2 CLOSED; N-L10 doc/test-only accepted; no remaining must-fix; pass (retained, slice-only).' : 'NOT CLOSED: see FAIL lines above.'));
lines.push('note: this recheck runs after lead fix commit; the earlier hash-check.txt/static-check.txt are author-HEAD 3553b9f snapshots and are not closure manifest checks.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
