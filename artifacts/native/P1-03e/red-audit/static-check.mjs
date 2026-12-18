// red-verifier P1-03e: independent read-only commit / scope / HAP / docs / box checks.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const D = path.join(ROOT, 'artifacts/native/P1-03e');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const gitRaw = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const finding = (s) => out.push('DOC-FINDING ' + s);

const head = git('rev-parse', 'HEAD');
const feat = git('rev-parse', '0a80201');
const base = git('rev-parse', '085aa8a');
ok('HEAD is docs/evidence a64ad30', head === 'a64ad309b5d24ce6d307e1d8dcde9d77edd14a58', head.slice(0, 12));
ok('HEAD parent is feat 0a80201, feat parent is baseline 085aa8a', git('rev-parse', 'HEAD^') === feat && git('rev-parse', 'HEAD^^') === base && git('rev-parse', 'HEAD^^^') === '57ad0009f43a3420f98d322d1e7fbef367b71c2c');
ok('HEAD commit time 22:52:26 +08, feat 22:49:58 +08', git('show', '-s', '--format=%ci', 'HEAD').startsWith('2026-12-18 22:52:26') && git('show', '-s', '--format=%ci', '0a80201').startsWith('2026-12-18 22:49:58'));
ok('feat is 3 files +813/-4, docs/evidence is 45 files +3029/-3', git('show', '--shortstat', '--format=', '0a80201') === '3 files changed, 813 insertions(+), 4 deletions(-)' && git('show', '--shortstat', '--format=', 'HEAD') === '45 files changed, 3029 insertions(+), 3 deletions(-)');
const docFiles = git('diff', '--name-only', '0a80201..HEAD').split(/\r?\n/).filter(Boolean);
ok('docs commit = 42 P1-03e dir files + 3 docs', docFiles.length === 45 && docFiles.filter((f) => f.startsWith('artifacts/native/P1-03e/')).length === 42 && ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md'].every((f) => docFiles.includes(f)));
const featFiles = git('diff', '--name-status', '085aa8a..0a80201').split(/\r?\n/).filter(Boolean);
ok('feat changes exactly 3 expected source/test files', featFiles.length === 3 && featFiles.some((l) => l.startsWith('A\ttests/unit/session-recent.test.ts')) && featFiles.some((l) => l.startsWith('A\tapp/entry/src/main/ets/core/sessions/session-recent.ts')) && featFiles.some((l) => l.startsWith('M\tapp/entry/src/main/ets/workspace/NativeWorkspacePage.ets')));
const num = git('diff', '--numstat', '085aa8a..0a80201').split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
const nm = Object.fromEntries(num.map(([a, d, f]) => [path.basename(f), [Number(a), Number(d)]]));
ok('actual feat numstat: core 199, test 250, page +364/-4; total +813/-4', JSON.stringify(nm) === JSON.stringify({ 'session-recent.ts': [199, 0], 'NativeWorkspacePage.ets': [364, 4], 'session-recent.test.ts': [250, 0] }), JSON.stringify(nm));
ok('page 5898 -> 6258 lines (+364/-4)', gitRaw('show', '085aa8a:app/entry/src/main/ets/workspace/NativeWorkspacePage.ets').split(/\r?\n/).length - 1 === 5898 && fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'), 'utf8').split(/\r?\n/).length - 1 === 6258);
ok('no change outside app/tests/artifacts P1-03e/docs since baseline', git('diff', '--name-only', '085aa8a..HEAD', '--', 'artifacts/native/P1-03d', 'artifacts/native/P1-03a', 'artifacts/native/P1-03c', 'artifacts/native/P1-04b', 'artifacts/native/P1-04c', 'artifacts/native/P1-04d', 'artifacts/native/P2-04', 'artifacts/native/P2-01', 'web').trim() === '');
ok('only feat/app tests and P1-03e/docs changed since baseline', (() => { const f = git('diff', '--name-only', '085aa8a..HEAD').split(/\r?\n/).filter(Boolean); return f.every((x) => x.startsWith('artifacts/native/P1-03e/') || x.startsWith('docs/native-') || ['app/entry/src/main/ets/core/sessions/session-recent.ts', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'tests/unit/session-recent.test.ts'].includes(x)); })());

// HAP facts
const H = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const hb = fs.readFileSync(path.join(ROOT, H)); const st = fs.statSync(path.join(ROOT, H));
ok('HAP sha/size/mtime equal claim', sha(hb) === '3caa97a863100c11cd592b9cf408135c3369ddb66a503e16f58a648d3993d443' && hb.length === 3666636 && new Date(st.mtimeMs + 8 * 3600e3).toISOString().slice(0, 23) === '2026-12-18T22:43:24.316', `${sha(hb).slice(0, 12)} ${hb.length} ${new Date(st.mtimeMs + 8 * 3600e3).toISOString()}`);
ok('HAP is not in commit diff (ignored build output unchanged from baseline scope)', git('diff', '--name-only', '085aa8a..HEAD', '--', H).trim() === '');
const dt = (ms, isoShift = false) => new Date(ms + 8 * 3600e3).toISOString().replace('T', ' ').slice(0, 23);
ok('updateTime 1797605007576 -> 22:43:27.576 +08; delta 3.260 s', dt(1797605007576) === '2026-12-18 22:43:27.576' && ((1797605007576 - Math.round(st.mtimeMs)) / 1000).toFixed(3) === '3.260', dt(1797605007576));

// docs/facts consistency (author state; red backfill not yet written)
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const rdm = read('artifacts/native/P1-03e/README.md'), dev = read('artifacts/native/P1-03e/device-facts.txt'), hap = read('artifacts/native/P1-03e/hap-facts.txt'), bld = read('artifacts/native/P1-03e/build.txt'), uis = read('artifacts/native/P1-03e/ui-evidence-summary.txt'), acc = read('docs/native-acceptance.md');
ok('README claims 188/188, 20 files, 13 new tests', /188 pass \/ 0 fail \/ 20 测试文件/.test(rdm) && /旧 175 \+ 新 `session-recent\.test\.ts` 13 测/.test(rdm));
ok('README/device/hap/build agree final HAP sha/size/mtime and 3 builds/3 installs', [rdm, dev, hap, bld].every((s) => s.includes('3caa97a863100c11cd592b9cf408135c3369ddb66a503e16f58a648d3993d443') && (/3,666,636|3666636/.test(s))) && [rdm, dev, hap, bld].every((s) => /3 successful|3 次成功|3 builds|3 次成功构建/.test(s)));
ok('build 1/2 hashes/sizes/times present in build/hap facts, disclosed superseded', bld.includes('182efd7e9483b57619b86f95b4541eee437e29f5f969fd2129b4ea8d635be989') && bld.includes('3ad1590f5c645651989159bd0389270c8757fefdc7cbc7413adfcc54f37b931e') && /superseded/i.test(bld) && /No older HAP files were kept; only the final HAP/.test(bld));
ok('no raw build logs retained; build.txt says from %TEMP% p103e-build logs', /raw logs not committed/.test(bld) && /p103e-build\{1,2,3\}\.log/.test(bld));
ok('device/ui summary list 15 JPEG + 15 dumps', /15 JPEG \+ 15 readable dumps/.test(dev) && /15 张 JPEG|15 JPEG/.test(rdm) && /15 份可读 dump|15 dump/.test(rdm) && /15 JPEG \+ 15 readable dumps/.test(uis) && /15 张 1320×2232|15 JPEG \+ 15 dump/.test(acc));
ok('author evidence lists L1-L13 and states P1-03d MF-1 remains unfixed', /L13/.test(rdm) && /P1-03d 的 MF-1.*仍在|P1-03d MF-1.*仍未修|MF-1 0 项目入口限制仍未修/.test(rdm) && /未修/.test(rdm));
const ws = read('docs/native-workspace.md');
ok('P1 three boxes [ ] and P2 six boxes [ ] in workspace; no [x]; not complete', (ws.match(/^- \[ \] \*\*P1-0[345]/gm) || []).length === 3 && (ws.match(/^- \[ \] \*\*P2-0/gm) || []).length === 6 && !/^- \[x\] \*\*(P1-0[345]|P2-0)/m.test(ws));
ok('HAP-built source has no new default-native/Web change; README/capabilities say not default native / Web 未改', /不默认 native/.test(rdm) && /Web 未改/.test(rdm) && /不默认 native/.test(read('docs/native-capabilities.md')));
ok('no default-native or web files were changed since baseline', git('diff', '--name-only', '085aa8a..HEAD', '--', 'app/entry/src/main/module.json5', 'app/entry/src/main/ets/entryability', 'web', 'web*').trim() === '');
ok('acceptance author state still says 待 red in P1 row/§4P.5 (red backfill pending at static-check time)', /\*\*待 red 独立复核（lead 自测完成；§4P）\*\*/.test(acc) && /_（待 red-verifier 独立复核后回填；不得由 lead 代写）_/.test(acc));

// Author manifest header/count
const manLines = read('artifacts/native/P1-03e/manifest.txt').split(/\r?\n/);
const rows = manLines.filter((l) => /^[0-9a-f]{64}\s+\d+\s+/.test(l)).map((l) => { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); return { sha: m[1], size: Number(m[2]), rel: m[3] }; });
ok('author manifest = 41 entries, excludes manifest.txt; 42 files in P1-03e dir currently (with manifest, before red-audit)', rows.length === 41 && !rows.some((r) => r.rel === 'manifest.txt') && fs.readdirSync(D).filter((n) => n !== 'red-audit').length === 42, `rows=${rows.length} dir=${fs.readdirSync(D).filter((n) => n !== 'red-audit').length}`);
ok('manifest header says 41 author + 0 red = 41 entries, pending red', /41 author files \+ 0 red-audit files = 41 entries/.test(read('artifacts/native/P1-03e/manifest.txt')) && /red independent review pending/.test(read('artifacts/native/P1-03e/manifest.txt')));

// Explicit doc findings (non-blocking; do not change author facts in red pass)
if (/NativeWorkspacePage\.ets \+368\/−4/.test(rdm)) finding('README §8 line 113 says page +368/−4; actual numstat is +364/−4 (README §0/§2/acceptance §4P.1 already say +364/−4).');
if (/NativeWorkspacePage\.ets` \+368\/−4|NativeWorkspacePage\.ets \+368\/−4/.test(acc)) finding('acceptance §4P.3 line 1356 says page +368/−4; actual is +364/−4 (total feat +813/−4).');
if (/同分钟内部按 sessionId 升序/.test(rdm)) finding('README §1.2 line 30 says P0-04 same-minute rows sort by sessionId asc; host-after shows all 24 updatedAt are unique (22:24:00.266, 22:23:58.245, 22:23:56.201, 22:23:49.960) and observed order follows updatedAt, not sessionId; actual tie-break is unit/synthetic only.');
if (/前 8 位/.test(rdm)) finding('README §1.6/§6 L5 (and acceptance §4P.2 line 1352) say shortSessionId is first 8 chars; session-create.ts:97-98 returns first 18 chars + ellipsis (device shows session-814ba92c-3…).');
if (/ForEach\(visibleRows|ForEach\(this\.recentBrowser\(\)\.visibleRows/.test(read('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'))) finding('recent rows use plain ForEach keyed only by sessionId without a revision salt; prior P1-03a README/acceptance observed ArkUI ForEach reuses children when key unchanged (projectRenderKey fix); same-key rename/refresh content-update path not device-tested in this slice.');

out.push(''); out.push(`summary: checks=${checks} fails=${fails}; docFindings=${out.filter((l) => l.startsWith('DOC-FINDING')).length}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
