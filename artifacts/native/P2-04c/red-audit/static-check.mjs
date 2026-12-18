// red-verifier P2-04c independent docs/scope/contract static check (author HEAD 3553b9f snapshot).
// Read-only; structural checks PASS/FAIL, with doc-accuracy findings listed separately.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DIR = 'artifacts/native/P2-04c';
const OUT = path.join(DIR, 'red-audit/static-check.txt');
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' });
const read = (p) => fs.readFileSync(p, 'utf8');
const results = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, msg = 'assertion') => { if (!v) throw new Error(msg); };
const acc = read('docs/native-acceptance.md');
const caps = read('docs/native-capabilities.md');
const ws = read('docs/native-workspace.md');
const rt = read(DIR + '/README.md');
const hf = read(DIR + '/host-facts.txt');
const df = read(DIR + '/device-facts.txt');
const us = read(DIR + '/ui-evidence-summary.txt');
const bd = read(DIR + '/build.txt');
const hap = read(DIR + '/hap-facts.txt');
const mf = read(DIR + '/manifest.txt');
const ls = read(DIR + '/leak-scan.txt');
const hd = read(DIR + '/host-diff.json');
const hdc = read(DIR + '/host-diff.cjs');
const hdC = fs.readFileSync(DIR + '/host-diff.cjs', 'utf8');

const acc4u = acc.slice(acc.indexOf('## 4U.'), acc.indexOf('\n## 8. 更新记录'));
const caps22 = caps.slice(caps.indexOf('## 22.'));
const wsNote = ws.split('\n').find(l => l.includes('P2-04c/P1-05e')) || '';

function slug(line) {
  return line.replace(/^##\s+/, '').trim().toLowerCase().replace(/\s/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '');
}
function linesMatching(text, re) {
  return text.split('\n').map((s, i) => ({ n: i + 1, s })).filter(x => re.test(x.s)).map(x => x.n);
}

ck('docs diff vs baseline 103eaf4: only additions, plus the single §0 overview line replacement; no historical deletions', () => {
  const ns = git('diff', '--numstat', '103eaf4..HEAD', '--', 'docs/').trim().split('\n');
  eq(ns.sort(), ['1\t0\tdocs/native-workspace.md', '11\t0\tdocs/native-capabilities.md', '53\t1\tdocs/native-acceptance.md']);
  const diff = git('diff', '--unified=0', '103eaf4..HEAD', '--', 'docs/');
  const removed = diff.split('\n').filter(l => l.startsWith('-') && !l.startsWith('---'));
  eq(removed.length, 1);
  ok(removed[0].startsWith('-## 0. 验收状态总览'), 'only §0 overview line replaced');
  eq(git('diff', '--name-only', '7273ad1..HEAD').trim().split('\n').filter(f => f.startsWith('docs/')).sort(), ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md']);
});

ck('design rule "安全和存储" line unchanged vs baseline; workspace only +1 insertion row; P1 five / P2 six boxes all [ ]', () => {
  const b = git('show', '103eaf4:docs/native-workspace.md').split('\n');
  const c = ws.split('\n');
  const br = b.find(l => l.includes('**安全和存储**'));
  const cr = c.find(l => l.includes('**安全和存储**'));
  ok(br && cr && br === cr, 'design rule changed');
  const p1 = c.filter(l => /^- \[ \] \*\*P1-0[1-5]/.test(l));
  const p2 = c.filter(l => /^- \[ \] \*\*P2-0[1-6]/.test(l));
  eq(p1.length, 5); eq(p2.length, 6);
  ok(!c.some(l => /^- \[x\] \*\*(P1-0[1-5]|P2-0[1-6])/.test(l)), 'a P1/P2 box was checked');
  eq(git('diff', '--numstat', '103eaf4..HEAD', '--', 'docs/native-workspace.md').trim(), '1\t0\tdocs/native-workspace.md');
});

ck('required sections/anchors exist: top P2-04c, P2 row, §4U/4U.1..4U.5, caps §22, workspace row, ledger; P2 row anchor resolves to 4U heading (GitHub-style slug)', () => {
  ok(acc.includes('> **P2-04c/P1-05e Composer 模型与推理等级选择切片'));
  const row = acc.split('\n').find(l => l.startsWith('| P2-04c |'));
  ok(row, 'P2 row');
  for (const h of ['## 4U.', '### 4U.1', '### 4U.2', '### 4U.3', '### 4U.4', '### 4U.5']) ok(acc.includes(h), 'missing ' + h);
  const heading = acc.split('\n').find(l => l.startsWith('## 4U.'));
  const m = row.match(/\]\(#([^)]+)\)/);
  ok(m, 'P2 row anchor link');
  eq(m[1], slug(heading), 'P2 row anchor vs current §4U heading');
  ok(caps.includes('## 22. P2-04c/P1-05e'));
  ok(wsNote.length > 0, 'workspace P2-04c row');
  ok(acc.split('\n').some(l => l.startsWith('| 2026-12-19 01:04 +08 |') && l.includes('P2-04c/P1-05e')), 'ledger author row');
});

ck('scope/non-completion wording consistent: P2-04 not complete, P1-05 not complete, Preset/queue/attachments/@//not done, not default native, Web unchanged', () => {
  for (const s of ['不勾 P2/P1-05', '不是 P2-04 完整', '不是 P1-05 完整', 'Preset、排队', '不默认 native', 'Web 未改']) ok(rt.includes(s), 'README missing ' + s);
  ok(/P2 六框\s*\/\s*P1-05 框.*`\[ \]`/.test(rt), 'README missing six/five boxes [ ]');
  for (const s of ['不是 P2-04 完整', '不是 P1-05 完整', 'Preset', '不默认 native', 'Web 未改', 'P2 六框/P1-05 框仍 `[ ]`']) ok(acc4u.includes(s), '4U missing ' + s);
  ok(caps22.includes('不是 P2-04 完整') && caps22.includes('不是 P1-05 完整') && caps22.includes('不默认 native') && caps22.includes('Web 未改'));
  ok(wsNote.includes('不计完成') && wsNote.includes('实验预览'));
});

ck('build facts consistent across README/build/hap-facts/manifest/docs: build1 fail, build2 intermediate ad11931b, build3 final bc15422a / 3,870,127 B / 00:59:35.123, 3 builds/2 installs, 224/224, 20/20', () => {
  const all = rt + '\n' + bd + '\n' + hap + '\n' + mf + '\n' + acc4u + '\n' + caps22;
  for (const s of ['ad11931b8c9947876f4672b4c360b97f59891041e54a0d9db33dc26c2e7a9d7f', '3,870,088', 'bc15422abb36d2ce75fcbbc7d4baa15202ffc6db8ed5dbe3ffe82f37a9f0c4f7', '3,870,127', '00:59:35.123', '224/224', '12/12', '20/20']) ok(all.includes(s), 'build fact missing ' + s);
  ok(/3 次构建[、/]2 次安装|3 次构建、2 次安装/.test(all), '3 builds / 2 installs Chinese');
  ok(/所有.*final-01\.\.20.*build ?3|全为 build3|全为最终 HAP build 3|final-01\.\.20.*build3/i.test(all), 'all captures build3');
  ok(/build2.*(废弃|intermediate|中间)|build 2.*中间/i.test(all), 'build2 intermediate');
});

ck('Host attribution wording consistent: 2 selectModel + 1 prompt; build2 A High/default High; build3 B Low/A prompt; default High->Low restored; no positive "zero Host writes" claim; build2 not attributed to final', () => {
  for (const s of ['2 次', 'selectModel', 'prompt']) ok(rt.includes(s));
  ok(rt.includes('build 2 中间版') && rt.includes('build 3 最终版'));
  ok(rt.includes('不得写「零 Host 写入/数据完全未变」'));
  ok(hf.includes('Do not write "zero Host writes/data unchanged"'));
  ok(hf.includes('came from build 2 INTERMEDIATE HAP, not the final HAP'));
  ok(rt.includes('默认曾 High、最终还原 Low') || rt.includes('默认曾 High 最终还原 Low') || rt.includes('默认 High→Low 还原'));
  ok(caps22.includes('不得写零 Host 写入/数据完全未变') && caps22.includes('不得把 build2 的 A High/默认 High 写成 final HAP 造成'));
  ok(hd.includes('Build2 intermediate HAP') && hd.includes('build3 final HAP'));
});

ck('N-L1..N-L9 disclosed in README/4U/caps (all non-must-fix wording); author leak claims: 0 high-risk + 1 baseline; 18 text files; 20 JPEG/20 dump; acceptance excluded', () => {
  for (const s of ['N-L1', 'N-L2', 'N-L3', 'N-L4', 'N-L5', 'N-L6', 'N-L7', 'N-L8', 'N-L9']) {
    ok(rt.includes('**' + s), 'README missing ' + s);
    ok(acc4u.includes('**' + s) || acc4u.includes(s + '**'), '4U missing ' + s);
    ok(caps22.includes(s), 'caps missing ' + s);
  }
  ok(ls.includes('high-risk literal hits: 0'));
  ok(ls.includes('pre-existing baseline hits (not introduced by P2-04c): 1'));
  ok(ls.includes('text files scanned: 18'));
  ok(ls.includes('images in P2-04c: 20 JPEG'));
  ok(ls.includes('XML dumps: 20'));
  ok(ls.includes('docs/native-acceptance.md is not in the author scanner scope'));
});

ck('author manifest 55 rows / 56 top files; 20 JPEG+20 XML; status AUTHOR DELIVERY pending red; N-L1–N-L9; no completion claim; red-audit not in author manifest', () => {
  const rows = mf.split('\n').filter(l => /^[0-9a-f]{64}\s+\d+\s+/.test(l));
  eq(rows.length, 55);
  eq(fs.readdirSync(DIR, { withFileTypes: true }).filter(e => e.isFile()).length, 56);
  ok(/^files: 55$/m.test(mf));
  ok(/AUTHOR DELIVERY state/.test(mf) && /red independent review PENDING/.test(mf));
  ok(/NOT P2-04 complete; NOT P1-05 complete/.test(mf));
  ok(!rows.some(r => r.includes('red-audit/')));
  ok(/N-L1-N-L9/.test(mf));
});

ck('README links/files referenced exist; host-before/after/diff/build/unit/focused/leak/reader present; no HAP copied; docs design untouched', () => {
  for (const f of ['build.txt', 'hap-facts.txt', 'device-facts.txt', 'ui-evidence-summary.txt', 'host-facts.txt', 'host-diff.cjs', 'host-diff.json', 'host-before.json', 'host-after.json', 'unit-tests.txt', 'composer-model-focused.txt', 'ui-reader.mjs', 'leak-scan.cjs', 'leak-scan.txt', 'manifest.txt']) ok(fs.existsSync(path.join(DIR, f)), 'missing ' + f);
  ok(!fs.readdirSync(DIR).some(n => /\.hap$/i.test(n)));
  ok(acc4u.includes('[`P2-04c README`](../artifacts/native/P2-04c/README.md)') || acc.includes('../artifacts/native/P2-04c/README.md'));
});

ck('author evidence does not claim P2-04c must-fix-free before red; §4U.4 marked pending; §4U.5 pending; P2 row author state; no false completion', () => {
  ok(/### 4U\.4 red 独立复核/.test(acc4u));
  ok(/待 red 独立复核/.test(acc4u) || /red 独立复核/.test(acc4u));
  ok(acc.split('\n').find(l => l.startsWith('| P2-04c |')).includes('作者自测完成'));
  ok(acc4u.includes('不计完成'));
});

// -------------------- findings (doc precision / pending MFs) --------------------
const findings = [];
const tmp = process.env.TEMP || process.env.TMP || '';
const tmpInvPath = tmp ? path.join(tmp, 'p204c-home-before.json') : '';
let tmpInv = null;
try { if (tmpInvPath && fs.existsSync(tmpInvPath)) tmpInv = JSON.parse(fs.readFileSync(tmpInvPath, 'utf8')); } catch {}

// F-1 B events wording
{
  const readmeB = linesMatching(rt, /仅\s*`?model\/selection`?/);
  const hfB = linesMatching(hf, /model\/selection only/);
  if (readmeB.length || hfB.length) findings.push({
    id: 'F-1', severity: 'doc-only must-fix (MF-1; author accepted)',
    title: 'B event wording says "only model/selection"; actual B has 5 events = 3 setup + session/end-seed + model/selection.',
    lines: 'README line(s) ' + readmeB.join(',') + '; host-facts line(s) ' + hfB.join(',') + '. Host-check independently decoded B seq0 permission/preset, seq1 sandbox/mode, seq2 approval/policy, seq3 session/end-seed, seq4 model/selection low; 0 user/0 assistant.',
  });
}

// F-2 credentials hashed/read claims
{
  const readmeHash = linesMatching(rt, /未哈希|未读取\/未复制\/未哈希|未读取\/复制\/哈希/);
  const hfHash = linesMatching(hf, /never read, copied or hashed|not read\/copied\/hashed/);
  const hdHash = linesMatching(hd, /not read\/copied\/hashed/);
  const hdcHash = linesMatching(hdc, /never hashed|not read\/copied\/hashed/);
  const mfHash = linesMatching(mf, /NOT read\/copied\/hashed/);
  const lsHash = linesMatching(ls, /not read\/copied\/hashed/);
  const accHash4u = linesMatching(acc4u, /未读取\/未复制\/未哈希|未读取\/复制\/哈希|内容未读取/);
  const capsHash = linesMatching(caps22, /未读取\/未复制\/未哈希|未读取\/复制\/哈希|内容未读取/);
  const topLine = acc.split('\n').find(l => l.includes('P2-04c/P1-05e Composer') && l.startsWith('> **'));
  const topHash = topLine && /未读取\/未复制/.test(topLine) ? [acc.split('\n').indexOf(topLine) + 1] : [];
  const ledgerLine = acc.split('\n').find(l => l.startsWith('| 2026-12-19 01:04 +08 |') && l.includes('P2-04c/P1-05e'));
  const ledgerHash = ledgerLine && /未读取\/未复制/.test(ledgerLine) ? [acc.split('\n').indexOf(ledgerLine) + 1] : [];
  const p2row = acc.split('\n').find(l => l.startsWith('| P2-04c |'));
  const p2rowHash = p2row && /未读取|未哈希/.test(p2row) ? [acc.split('\n').indexOf(p2row) + 1] : [];
  if (tmpInv && tmpInv['.credentials.yaml'] && tmpInv['.credentials.yaml'].sha256) {
    findings.push({
      id: 'F-2', severity: 'doc-only must-fix (MF-2; author accepted)',
      title: 'Many docs/evidence claim .credentials.yaml "未读取/未复制/未哈希" (never read/copied/hashed), but author temp home inventory read+hashed it.',
      lines: 'README ' + readmeHash.join(',') + '; host-facts ' + hfHash.join(',') + '; host-diff.json ' + hdHash.join(',') + '; host-diff.cjs ' + hdcHash.join(',') + '; manifest ' + mfHash.join(',') + '; leak-scan.txt ' + lsHash.join(',') + '; acceptance 4U lines ' + accHash4u.join(',') + ' (plus top/P2/ledger: ' + [...topHash, ...p2rowHash, ...ledgerHash].join(',') + '); caps §22 ' + capsHash.join(',') + '.',
      proof: 'host-check F-2: p204c-hometree.cjs does fs.readFileSync(p)+sha256 on all home files; p204c-home-before/now/after.json include .credentials.yaml {sha256,size} (64-hex; values not printed; 56641->57043->58249); sanitized mid file omits it. Content not in repo/no committed hash, but read/hash words are false. See host-check.txt.',
    });
  }
}

// F-3 tap timestamps
{
  const hits = {
    'host-facts': linesMatching(hf, /00:58:38|00:59:59/),
    'README': linesMatching(rt, /00:58:38|00:59:59/),
    'hap-facts': linesMatching(hap, /00:58:38|00:59:59/),
    'build.txt': linesMatching(bd, /00:58:38|00:59:59/),
    'manifest': linesMatching(mf, /00:58:38|00:59:59/),
  };
  findings.push({
    id: 'F-3', severity: 'low / doc precision (author accepted; fix with MF commit)',
    title: '"tap" times 00:58:38 (A High) and 00:59:59 (B Low) are capture-file times, not Host event times.',
    lines: JSON.stringify(hits) + '; Host event times are A seq4 2026-12-18T16:58:35.276Z = 00:58:35.276+08 and B seq4 2026-12-18T16:59:55.679Z = 00:59:55.679+08 (host-check). A prompt tap 01:01:08.748 vs event 01:01:09.095 is separate and plausible. Attribution unchanged (A event < build3 install 00:59:38; B event after).',
  });
}

// F-4 default row highlight
{
  if (/无记录时高亮默认行/.test(rt)) findings.push({
    id: 'F-4', severity: 'low / doc precision (author accepted; fix with MF commit)',
    title: 'README line 29 says "无记录时高亮默认行"; real default High highlights the High row (device final-03), not the 默认 (omit effort) option row.',
    lines: 'README ' + linesMatching(rt, /无记录时高亮默认行/).join(',') + '; logic-check activeModelOptionKey(emptyModelSelection(), realCatalog()) = np/vigo-dsv41-flash/high; dump final-03 has 当前 on model-option-3 (High), not option-0 (默认). Correct: highlights the row matching catalog.default; only when default carries no effort is it the 默认 row.',
  });
}

// F-5 race/unit-test overclaim
{
  const hitsR = linesMatching(rt, /仅单测\/代码审查|切会话\/离页后旧回执不更新当前会话/);
  const hitsA = linesMatching(acc4u, /仅单测\/代码审查|仅单测\/代码/);
  findings.push({
    id: 'F-5', severity: 'low / doc precision + reserved race windows (author accepted; fix wording in MF commit)',
    title: 'N-L4 says page failure/race/single-flight paths are unit-tested; only pure helpers have unit tests. Page guard overclaims / stale-reply windows observed in code.',
    lines: 'README ' + hitsR.join(',') + '; 4U ' + hitsA.join(',') + '. Only composer-model.test.ts (12 pure-helper tests) exists; no page/race unit test. Read-only code review finds: (a) backToList keeps historySessionId + modelSelectingKey; a late A success reply can pass sessionId===historySessionId and apply after returning to list / reopen A; (b) selectModelOption clears modelSelectingKey BEFORE the sessionId guard, so a late A reply can clear B\'s in-flight selectingKey and allow a second B select; (c) openHistory clears modelSelectingKey and there is no per-selection op token, so same-session back/reopen/new-select can let an old reply overwrite newer state. Not device-reproduced; failure/latency edge only; reserve as low (page-level). Correct N-L4 to "失败/竞态仅代码审查（纯 helper 有单测；页面单飞/在途/迟到回读无单测/未设备注入）"; narrow README line 32 "单飞/切会话/离页" claims.',
  });
}

// F-6 N-L1 label
{
  if (/重读模型状态/.test(rt) || /重读模型状态/.test(acc4u)) findings.push({
    id: 'F-6', severity: 'low / N-L1 precision',
    title: 'Error copy says 「重读模型状态」, but the actual overlay control is labelled 「重读」 (id model-state-retry; a11y 重读当前会话模型状态); it is only rendered when modelReadState==="failed".',
    lines: 'README/4U N-L1; overlay code NativeWorkspacePage.ets:6991-6999; error copy :3348/:3355; hidden after successful auto re-read. Already disclosed as N-L1; suggest correcting label wording while updating N-L1.',
  });
}

// F-7 failures real shape (doc/test-only downgrade N-L10 per lead decision)
{
  const linesR = linesMatching(rt, /failures.*计数归一化|failures.*非空|failures.*仅单测|failures.*只显示/);
  const linesA = linesMatching(acc4u, /failures.*计数归一化|failures.*非空|只显示 catalog 元数据.*failures/);
  const linesC = linesMatching(caps22, /failures.*计数归一化|failures.*非空|只显示 catalog 元数据.*failures/);
  findings.push({
    id: 'F-7', severity: 'LOW / doc+test-only downgrade (N-L10; NOT code/HAP must-fix; lead decision; recheck wording after fix)',
    title: 'Real Host models/catalog.failures is ModelCatalogFailure[], but parser treats failures as a number and drops the real array; no UI consumer. Docs/tests must stop claiming real-shape failures handling.',
    lines: 'README lines ' + linesR.join(',') + '; 4U lines ' + linesA.join(',') + '; caps §22 lines ' + linesC.join(',') + '; test synthetic numeric fixtures composer-model.test.ts:75-80; real-shape test should assert array ignored and document N-L10. logic-check F-1; host-check DSH rc.3 source contract (types.ts ModelCatalogFailure[], models.ts array). No source/HAP change accepted to keep build3 lineage; real Host currently failures:[]; failures not displayed.',
  });
}

// F-8 minor wording
{
  const hits = [];
  if (/其余 57 文件清单中无变化/.test(rt)) hits.push('README line ' + linesMatching(rt, /其余 57 文件清单中无变化/).join(','));
  if (/B stays 空对话 1 of 2\?/.test(hf)) hits.push('host-facts line ' + linesMatching(hf, /B stays 空对话 1 of 2\?/).join(','));
  if (hits.length) findings.push({
    id: 'F-8', severity: 'low / doc polish (author accepted)',
    title: 'Minor wording: "其余 57 文件清单中无变化" -> "57 文件清单中其余文件无变化"; host-facts "B stays 空对话 1 of 2?" is an awkward question mark (final list 空对话 1 = B only; A not blank by then).',
    lines: hits.join('; '),
  });
}

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04c independent docs/scope/contract static check (author HEAD 3553b9f snapshot) ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('HEAD: ' + git('rev-parse', 'HEAD').trim());
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('doc findings at author HEAD (to be fixed/rechecked): ' + findings.length);
for (const f of findings) {
  lines.push('FINDING ' + f.id + ' [' + f.severity + '] - ' + f.title);
  if (f.lines) lines.push('  lines/refs: ' + f.lines);
  if (f.proof) lines.push('  proof: ' + f.proof);
}
lines.push('notes:');
lines.push('- This static check is a snapshot at author HEAD 3553b9f. F-1/MF-1 and F-2/MF-2 are doc-only must-fix; F-3..F-6/F-8 are low/doc precision; F-7 is the lead-accepted doc/test-only downgrade N-L10 (no code/HAP change). No source/HAP/device change is required for any finding.');
lines.push('- Links/anchors: P2 row anchor matches current §4U heading by GitHub-style slug; if lead rewrites the heading, the P2 row anchor must be updated in the same commit.');
lines.push('- Author leak report says 0 high-risk / 1 baseline / 18 text files / 20 JPEG / 20 dump; acceptance excluded from author scan. Red full scan is leak-audit.txt.');
lines.push('- Do not claim P2-04 or P1-05 complete; P2 six / P1 five boxes stay [ ]; native experimental preview; Web unchanged.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
