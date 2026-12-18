// red-verifier: independent P1-01 ROUND-2 checks (fix commit 3ce864e + docs 900723a).
// Run from repo root: node artifacts/native/P1-01/red-audit/consistency-checks-round2.cjs
// Read-only except own red-audit outputs. Not the round-1 script (kept for audit trail).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = process.cwd();
const DIR = path.join(ROOT, 'artifacts/native/P1-01');
const DIR2 = path.join(ROOT, 'artifacts/native/P1-02');
const OUT = path.join(DIR, 'red-audit');
const OUT2 = path.join(DIR2, 'red-audit');
const results = [];
const findings = [];
const facts = {};
function check(name, cond, detail) {
  const ok = !!cond;
  results.push({ name, ok, detail: detail === undefined ? null : detail });
  return ok;
}
function sha(f) { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); }
function git(...args) { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim(); }
function jpegSize(file) {
  const b = fs.readFileSync(file);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xc3) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    if (m >= 0xd0 && m <= 0xd9) { i += 2; continue; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
function nodeLine(text, id) {
  const re = new RegExp('^\\s*-\\s+(?:Button|Text|Toggle|Scroll).*?\\[id:' + id + '\\]\\s+\\[top:\\s*(\\d+), left:\\s*(\\d+), width:\\s*(\\d+), height:\\s*(\\d+)\\]', 'm');
  const m = text.match(re);
  return m ? { top: +m[1], left: +m[2], width: +m[3], height: +m[4] } : null;
}
function gen(text) { const m = (text.match(/Generated\*\*: ([^\n]+)/) || [])[1]; return m ? m.trim() : null; }

async function main() {
  const lines = [];
  lines.push('== red-verifier independent P1-01 ROUND-2 consistency / fix checks ==');
  lines.push('generatedAt: ' + new Date().toISOString());
  lines.push('scope: fix 3ce864e^=06b4b48, docs 900723a, final HAP 596a7ace, P1-01 round-2 evidence (distinct cold restart, 48vp appearance, 7 nav, TOUCH comment, residuals), manifests/leak/build');
  lines.push('');

  // --- 1. commit chain / worktree / HAP -------------------------------------
  const head = git('rev-parse', 'HEAD');
  const fix = git('rev-parse', '3ce864e');
  const docs = git('rev-parse', '900723a');
  const feat = git('rev-parse', '26f1ac3');
  const fixStat = git('show', '--shortstat', '--format=', '3ce864e');
  const docsStat = git('show', '--shortstat', '--format=', '900723a');
  const fixFiles = git('show', '--name-only', '--format=', '3ce864e').split('\n').filter(Boolean);
  const trackedDirtyAll = git('status', '--porcelain').split('\n').filter((l) => l && !l.startsWith('?? '));
  // Our own red-owned ledger edit (docs/native-acceptance.md) is expected on rerun; nothing else may be tracked-dirty.
  const trackedDirty = trackedDirtyAll.filter((l) => l.trim() !== 'M docs/native-acceptance.md');
  facts.commits = { head, fix, docs, feat, fixParent: git('rev-parse', '3ce864e^'), docsParent: git('rev-parse', '900723a^'), fixStat, docsStat, fixFileCount: fixFiles.length, trackedDirtyAll, trackedDirty };
  check('HEAD is 900723a464b5aec2d6b5cc8ae0cc5c23c245019b', head === '900723a464b5aec2d6b5cc8ae0cc5c23c245019b', head);
  check('fix 3ce864e parent 06b4b48; docs 900723a parent 3ce864e', facts.commits.fixParent === '06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d' && facts.commits.docsParent === fix);
  check('fix commit is 72 files +3625/-745', /72 files changed, 3625 insertions\(\+\), 745 deletions\(-\)/.test(fixStat), fixStat);
  check('docs 900723a is 1 file +82/-3', /1 file changed, 82 insertions\(\+\), 3 deletions\(-\)/.test(docsStat), docsStat);
  check('no tracked modifications outside red-owned docs/native-acceptance.md (untracked red-audit allowed)', trackedDirty.length === 0, JSON.stringify(trackedDirty));

  const hap = path.join(ROOT, 'app/entry/build/default/outputs/default/entry-default-unsigned.hap');
  const hs = fs.statSync(hap);
  const hsha = sha(hap);
  const expectSha = '596a7ace516727fbb0a4451f0822c798022a67e64f2153607a421c083e4054b9';
  facts.hap = { sha256: hsha, size: hs.size, mtime: hs.mtime.toISOString() };
  check('final HAP sha256 596a7ace…e4054b9', hsha === expectSha, hsha);
  check('final HAP size 2,725,156 B and mtime 2026-12-18 17:20:18.222 +08', hs.size === 2725156 && hs.mtime.getFullYear() === 2026 && hs.mtime.getMonth() === 11 && hs.mtime.getDate() === 18 && hs.mtime.getHours() === 17 && hs.mtime.getMinutes() === 20 && hs.mtime.getSeconds() === 18, hs.mtime.toISOString());
  const hapFacts = fs.readFileSync(path.join(DIR, 'hap-facts.txt'), 'utf8');
  const readme = fs.readFileSync(path.join(DIR, 'README.md'), 'utf8');
  check('P1-01 hap-facts and README record final HAP sha/size/mtime', hapFacts.includes(hsha) && hapFacts.includes('size_bytes: 2725156') && hapFacts.includes('mtime: 2026-12-18 17:20:18.222 +08:00') && readme.includes(hsha) && readme.includes('2,725,156 B') && readme.includes('17:20:18.222'));
  const authorBuild = fs.readFileSync(path.join(DIR, 'build.txt'), 'utf8');
  check('author build.txt BUILD SUCCESSFUL, 15 executed/18 up-to-date', authorBuild.includes('BUILD SUCCESSFUL') && authorBuild.includes('15 executed, 18 up-to-date'), (authorBuild.match(/tasks in total:[^\n]*/) || [''])[0]);

  // --- 2. red round-2 tests/build outputs ----------------------------------
  const myUnit = fs.readFileSync(path.join(OUT, 'unit-tests-round2.txt'), 'utf8');
  const myDesign = fs.readFileSync(path.join(OUT, 'design-tests-round2.txt'), 'utf8');
  check('independent round-2 unit tests: 71 tests, 71 pass, 0 fail', /tests 71\b/.test(myUnit) && /pass 71\b/.test(myUnit) && /fail 0\b/.test(myUnit));
  check('independent round-2 design tests: 5 tests, 5 pass, 0 fail', /tests 5\b/.test(myDesign) && /pass 5\b/.test(myDesign) && /fail 0\b/.test(myDesign));
  const authorUnit = fs.readFileSync(path.join(DIR, 'unit-tests.txt'), 'utf8');
  const authorDesign = fs.readFileSync(path.join(DIR, 'design-tests.txt'), 'utf8');
  check('author unit-tests.txt 71 pass / design-tests.txt 5 pass match red round-2', /pass 71\b/.test(authorUnit) && /fail 0\b/.test(authorUnit) && /pass 5\b/.test(authorDesign) && /fail 0\b/.test(authorDesign));
  const myBuild = fs.readFileSync(path.join(OUT, 'build-check-round2.txt'), 'utf8');
  check('independent round-2 build exit 0, HAP unchanged: True, 15 executed/18 up-to-date', /^exit: 0$/m.test(myBuild) && myBuild.includes('HAP unchanged: True') && myBuild.includes('15 executed, 18 up-to-date'));
  check('independent round-2 build before/after sha both 596a7ace…', myBuild.split('596A7ACE516727FBB0A4451F0822C798022A67E64F2153607A421C083E4054B9').length - 1 === 2);
  const buildSeconds = Number((myBuild.match(/^wallSeconds: ([\d.]+)$/m) || [])[1]);
  facts.build = { seconds: buildSeconds, unchanged: myBuild.includes('HAP unchanged: True'), tasks: '15 executed, 18 up-to-date' };
  check('independent build wall time is modest (<= 10s) and not a clean-room tautology', Number.isFinite(buildSeconds) && buildSeconds <= 10, String(buildSeconds));

  // --- 3. manifest / screenshots / byte-identity ---------------------------
  const manifest = fs.readFileSync(path.join(DIR, 'manifest.txt'), 'utf8').trim().split(/\r?\n/).filter(Boolean);
  let okM = 0; const badM = []; const listed = new Set();
  for (const line of manifest) {
    const m = line.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);
    if (!m) { badM.push('unparsable'); continue; }
    listed.add(m[3]);
    const f = path.join(DIR, m[3]);
    if (!fs.existsSync(f) || sha(f) !== m[1] || fs.statSync(f).size !== +m[2]) badM.push(m[3]); else okM++;
  }
  const dirFiles = [];
  (function walk(p, rel) {
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      if (e.name === 'red-audit') continue;
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(path.join(p, e.name), r); else dirFiles.push(r);
    }
  })(DIR);
  const extras = dirFiles.filter((f) => f !== 'manifest.txt' && !listed.has(f));
  facts.manifest = { entries: manifest.length, ok: okM, bad: badM, extras };
  check('P1-01 round-2 manifest 18 entries all sha/size match', manifest.length === 18 && okM === 18 && badM.length === 0, JSON.stringify({ n: manifest.length, ok: okM, bad: badM }));
  check('P1-01 no unlisted non-red-audit evidence file', extras.length === 0, JSON.stringify(extras));

  const shots = fs.readdirSync(path.join(DIR, 'screenshots')).sort();
  const shotFacts = {};
  for (const f of shots) {
    const b = fs.readFileSync(path.join(DIR, 'screenshots', f));
    shotFacts[f] = { size: b.length, sha256: crypto.createHash('sha256').update(b).digest('hex'), ...jpegSize(path.join(DIR, 'screenshots', f)) };
  }
  facts.screenshots = shotFacts;
  check('P1-01 has 9 screenshots, all 1320x2232 px', shots.length === 9 && Object.values(shotFacts).every((s) => s.width === 1320 && s.height === 2232), JSON.stringify(shots));
  const s03 = shotFacts['03-settings-dark-motion-on.jpeg'];
  const s05 = shotFacts['05-cold-restart-dark-motion-on.jpeg'];
  const s05b = shotFacts['05b-cold-restart-list-dark.jpeg'];
  check('cold-restart 05 is a distinct capture from 03 (different sha256 and bytes)', !!s05 && !!s03 && s05.sha256 !== s03.sha256 && s05.sha256.startsWith('2e56e585') && s03.sha256.startsWith('7f5680e3'), JSON.stringify({ s03: s03 && s03.sha256.slice(0, 12), s05: s05 && s05.sha256.slice(0, 12) }));
  check('05b cold-restart list exists and is distinct from 04 dark list', !!s05b && s05b.sha256 !== shotFacts['04-shell-list-dark.jpeg'].sha256 && s05b.sha256.startsWith('706dc070'), JSON.stringify({ s05b: s05b && s05b.sha256.slice(0, 12) }));

  // byte-identical groups across P1 dirs (must be disclosed/not independent captures)
  const allEv = [];
  for (const d of [DIR, DIR2]) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isFile()) allEv.push(path.join(d, e.name));
    for (const sub of ['screenshots', 'ui']) for (const e of fs.readdirSync(path.join(d, sub), { withFileTypes: true })) allEv.push(path.join(d, sub, e.name));
  }
  const byHash = new Map();
  for (const f of allEv) { const h = sha(f); if (!byHash.has(h)) byHash.set(h, []); byHash.get(h).push(path.relative(ROOT, f).split(path.sep).join('/')); }
  const dupGroups = [...byHash.entries()].filter(([, v]) => v.length > 1).map(([h, v]) => ({ sha256: h, files: v }));
  facts.duplicateGroups = dupGroups;
  check('P1-01 round-2: 7 byte-identical groups; 03!=05 so old reuse removed; P1-02 05==07 is the only screenshot duplicate', dupGroups.length === 7 && !dupGroups.some((g) => g.files.includes('artifacts/native/P1-01/screenshots/03-settings-dark-motion-on.jpeg') && g.files.includes('artifacts/native/P1-01/screenshots/05-cold-restart-dark-motion-on.jpeg')) && dupGroups.some((g) => g.files.includes('artifacts/native/P1-02/screenshots/05-widefold-940vp-fixed-sidebar.jpeg') && g.files.includes('artifacts/native/P1-02/screenshots/07-widefold-940vp-unfolded-same-fetch.jpeg')), JSON.stringify(dupGroups.map((g) => g.files)));

  // --- 4. fix-specific evidence: cold restart / 48vp / Toggle / history ----
  const ui = path.join(DIR, 'ui');
  const cold = fs.readFileSync(path.join(ui, 'settings-after-cold-restart.txt'), 'utf8');
  const sDark = fs.readFileSync(path.join(ui, 'settings-dark.txt'), 'utf8');
  const sLight = fs.readFileSync(path.join(ui, 'settings-light.txt'), 'utf8');
  const kbd = fs.readFileSync(path.join(ui, 'keyboard-enter-activates-check.txt'), 'utf8');
  const coldGen = gen(cold), darkGen = gen(sDark), lightGen = gen(sLight), kbdGen = gen(kbd);
  facts.coldStart = { coldGenerated: coldGen, darkGenerated: darkGen, lightGenerated: lightGen, kbdGenerated: kbdGen, hasCheckBackground: cold.includes('原生数据链路自检') && cold.includes('原生链路已连通'), hasDarkText: /Text 深色 /.test(cold), hasReduceText: /Text 减少动效 /.test(cold), toggleCheckedFieldInDump: /Toggle[^\n]*(checked|isOn|selected)/i.test(cold) };
  check('cold-restart dump generated 17:21:54 after settings-dark 17:21:06 and keyboard-enter-check 17:21:50', coldGen === '2026-12-18 17:21:54' && darkGen === '2026-12-18 17:21:06' && lightGen === '2026-12-18 17:21:18' && kbdGen === '2026-12-18 17:21:50');
  check('cold-restart dump has check-screen background + 深色 + 减少动效 + appearance 48vp button id:117', cold.includes('原生数据链路自检') && /Text 深色 /.test(cold) && /Text 减少动效 /.test(cold));
  check('cold-restart dump Toggle state is not machine-readable (screenshot 05 is the visual evidence for Toggle on)', !facts.coldStart.toggleCheckedFieldInDump);
  const appt = nodeLine(cold, 117) || nodeLine(sDark, 251);
  const toggleNode = nodeLine(cold, 130) || nodeLine(sDark, 264);
  facts.appearance = { coldAppearance: nodeLine(cold, 117), coldToggle: nodeLine(cold, 130), darkAppearance: nodeLine(sDark, 251), darkToggle: nodeLine(sDark, 264), lightAppearance: nodeLine(sLight, 251), lightToggle: nodeLine(sLight, 264) };
  check('appearance Button is 196x144px = 65.3x48vp in all three settings dumps', [nodeLine(cold, 117), nodeLine(sDark, 251), nodeLine(sLight, 251)].every((n) => n && n.width === 196 && n.height === 144), JSON.stringify(facts.appearance));
  check('reduce-motion Toggle is still platform 108x60px = 36x20vp (not 48vp)', [nodeLine(cold, 130), nodeLine(sDark, 264), nodeLine(sLight, 264)].every((n) => n && n.width === 108 && n.height === 60));
  const settingsSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/views/SettingsSheet.ets'), 'utf8');
  const themeSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/core/design/theme.ts'), 'utf8');
  const pageSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'), 'utf8');
  check('SettingsSheet appearance trailing height is 48 (was 44)', /AppearanceTrailing\(\)[\s\S]{0,900}?\.height\(48\)/.test(settingsSrc) && !/AppearanceTrailing\(\)[\s\S]{0,900}?\.height\(44\)/.test(settingsSrc));
  check('theme TOUCH comment now states Toggle 36x20 and non-whole-row hit target; old self-contradictory 48/44 comment gone', themeSrc.includes('36×20vp') && themeSrc.includes('not a whole-row hit target') && !themeSrc.includes('Every tappable control is at least 48vp; absolute minimum is 44vp'));
  check('reduce-motion row has no row-level onClick (only Toggle itself) and Toggle has accessibilityText', !/ReduceMotionTrailing\(\)[\s\S]{0,80}\)\s*\.width\('100%'\)[\s\S]{0,120}onClick/.test(settingsSrc) && /Toggle\(\{ type: ToggleType\.Switch, isOn: this\.reduceMotion \}\)[\s\S]{0,200}accessibilityText\('减少动效'\)/.test(settingsSrc));
  check('residual typography P0 history body 14fp + 加载更早消息 44vp still present and READMEs disclose it', /Text\(item\.text\)[\s\S]{0,60}\.fontSize\(14\)/.test(pageSrc) && /加载更早消息[\s\S]{0,400}\.height\(44\)/.test(pageSrc) && readme.includes('历史正文 14fp') && fs.readFileSync(path.join(DIR2, 'README.md'), 'utf8').includes('正文 14fp'));
  check('P1-01 README and capabilities disclose Toggle 36x20vp and non-whole-row hit target', readme.includes('36×20vp') && readme.includes('仅 Toggle') && fs.readFileSync(path.join(ROOT, 'docs/native-capabilities.md'), 'utf8').includes('36×20vp'));

  // --- 5. 8->7 / README ownership / P1-01 table ----------------------------
  const navCount = (pageSrc.match(/this\.NavRow\(/g) || []).length;
  facts.navRows = navCount;
  check('source has 7 NavRow items; P1-01 README says 7 and no longer says 8', navCount === 7 && readme.includes('7 个导航项') && !readme.includes('8 个导航项'));
  check('P1-02 shell-layout is attributed to P1-02 in P1-01 README, not listed as a P1-01 implementation file', /P1-02 归属/.test(readme) && !/\|\s*`app\/entry\/src\/main\/ets\/core\/design\/shell-layout\.ts`（新）\s*\|/.test(readme));

  // --- 6. carried-forward theme/contrast/preferences checks ----------------
  const theme = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/design/theme.ts')).href);
  const L = theme.LIGHT_PALETTE, D = theme.DARK_PALETTE;
  const pairs = [
    ['light textPrimary/bg', L.textPrimary, L.bg], ['light textSecondary/bg', L.textSecondary, L.bg], ['light textTertiary/bg', L.textTertiary, L.bg], ['light brandText/bg', L.brandText, L.bg],
    ['light onBrand/brand', L.onBrand, L.brand], ['light error/bg', L.error, L.bg], ['light warning/bg', L.warning, L.bg], ['light onBrandTint/brandTint', L.onBrandTint, L.brandTint],
    ['dark textPrimary/bg', D.textPrimary, D.bg], ['dark textSecondary/bg', D.textSecondary, D.bg], ['dark textTertiary/bg', D.textTertiary, D.bg], ['dark brandText/bg', D.brandText, D.bg],
    ['dark onBrand/brand', D.onBrand, D.brand], ['dark error/bg', D.error, D.bg], ['dark warning/bg', D.warning, D.bg], ['dark onBrandTint/brandTint', D.onBrandTint, D.brandTint],
  ];
  const ratios = Object.fromEntries(pairs.map(([n, fg, bg]) => [n, +theme.contrastRatio(fg, bg).toFixed(2)]));
  facts.contrast = ratios;
  check('16 README contrast pairs still recompute >= 4.5', pairs.every(([, fg, bg]) => theme.contrastRatio(fg, bg) >= 4.5), JSON.stringify(ratios));
  const extraPairs = [];
  for (const [nm, p] of [['light', L], ['dark', D]]) for (const [fg, bg] of [['textPrimary', 'card'], ['textSecondary', 'card'], ['textTertiary', 'card'], ['textSecondary', 'inputBg'], ['textTertiary', 'inputBg']]) extraPairs.push([nm + ' ' + fg + '/' + bg, p[fg], p[bg]]);
  check('10 extra card/inputBg pairs still recompute >= 4.5', extraPairs.every(([, fg, bg]) => theme.contrastRatio(fg, bg) >= 4.5));
  const baseColors = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/entry/src/main/resources/base/element/color.json'), 'utf8')).color;
  const darkColors = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/entry/src/main/resources/dark/element/color.json'), 'utf8')).color;
  const resMap = { bg: 'bg_base', card: 'card', inputBg: 'input_bg', textPrimary: 'text_primary', textSecondary: 'text_secondary', textTertiary: 'text_tertiary', brand: 'brand', brandText: 'brand_text', onBrand: 'on_brand', error: 'error', warning: 'warning', brandTint: 'brand_tint', onBrandTint: 'on_brand_tint' };
  const mismatch = [];
  for (const [nm, p, res] of [['light', L, baseColors], ['dark', D, darkColors]]) for (const [k, rk] of Object.entries(resMap)) {
    const found = res.find((x) => x.name === rk);
    if (!found || found.value.toLowerCase() !== p[k].toLowerCase()) mismatch.push(nm + ':' + k + '=' + (found && found.value) + ' vs ' + p[k]);
  }
  facts.paletteResourceMismatch = mismatch;
  check('26 palette values still equal base/dark color.json resources', mismatch.length === 0, JSON.stringify(mismatch));
  check('tokens: TOUCH primary 48/min44/topBar56; MOTION 180; motionMs(180,true)=0; nextThemeMode cycle; TYPE_BODY 16/TYPE_CODE 14', theme.TOUCH.primary === 48 && theme.TOUCH.min === 44 && theme.TOUCH.topBar === 56 && theme.MOTION.fastMs === 180 && theme.motionMs(180, true) === 0 && theme.motionMs(180, false) === 180 && theme.TYPE_BODY.size === 16 && theme.TYPE_CODE.size === 14 && theme.nextThemeMode('system') === 'light' && theme.nextThemeMode('light') === 'dark' && theme.nextThemeMode('dark') === 'system');

  // --- 7. low docs / residual notes (not failures) -------------------------
  const p2Readme = fs.readFileSync(path.join(DIR2, 'README.md'), 'utf8');
  const capSrc = fs.readFileSync(path.join(ROOT, 'docs/native-capabilities.md'), 'utf8');
  const wsSrc = fs.readFileSync(path.join(ROOT, 'docs/native-workspace.md'), 'utf8');
  const p2Open = fs.readFileSync(path.join(DIR2, 'ui/widefold-open-940vp.txt'), 'utf8');
  const p2Scroll = (p2Open.match(/^- Scroll \[id:28\] \[top: (\d+), left: \d+, width: \d+, height: (\d+)\]/m) || []);
  facts.viewport = { scrollTop: +p2Scroll[1], scrollHeight: +p2Scroll[2], scrollBottom: +p2Scroll[1] + +p2Scroll[2], settingsBottom: 1726, leaveTop: 1743 };
  findings.push({ id: 'P1-01-R2-LOW-01', severity: 'LOW (docs sync, non-blocking)', title: 'P1-01 README §4 #7 says 设置与关于/离开/脚注 all below initial viewport, but P1-02 dump shows 设置与关于 fully inside (bottom 1726 <= viewport 1752) and README says initial visible to 设置与关于; stale "待二轮复核"/"宽折叠已停止" also remains', evidence: 'P1-01 README line 14/78 vs P1-02 UI dump Scroll top421 h1331 -> bottom1752, settings button 1594..1726; P1-02 README line 50/85 says initial visible to 设置与关于. Lead to fix in round-2 docs commit.' });
  findings.push({ id: 'P1-01-R2-INFO-01', severity: 'INFO (evidence form)', title: 'Cold-restart dump has no Toggle checked/isOn field; reduce-motion-on after restart is evidenced visually by the distinct 05 screenshot (dark + toggle on, check-screen background) plus 05b/dump timestamps, not by a machine-readable dump state', evidence: 'settings-after-cold-restart.txt 17:21:54: Text 深色/减少动效, Toggle id130 (no state); 05 sha 2e56e585… vs 03 7f5680e3…; 05b sha 706dc070…; keyboard-enter check dump 17:21:50' });
  findings.push({ id: 'P1-01-R2-INFO-02', severity: 'INFO (timeline note)', title: 'Device updateTime is 2.56s/3.48s earlier than final HAP mtime: phone 17:20:15.662, widefold 17:20:14.740 vs HAP 17:20:18.222; consistent with identical-source rebuild refreshing HAP mtime after install (lead stated same source; round-2 independent build reproduced identical sha/size/mtime)', evidence: 'bm dump updateTime 1797585615662/1797585614740; decoded 17:20:15.662/17:20:14.740; red device-facts-round2.txt; build-check-round2.txt HAP unchanged' });
  findings.push({ id: 'P1-01-R2-LOW-02', severity: 'LOW (accepted residual deviations, disclosed)', title: 'Remaining design-initial deviations disclosed and accepted: reduce-motion Toggle 36×20vp and row not whole-row clickable; P0 history body 14fp / 加载更早消息 44vp; TalkBack/system dark/reduce-motion instrumentation/P0 old pages untested', evidence: 'dumps appearance 196×144 vs Toggle 108×60; SettingsSheet rows 326–343 no onClick; NativeWorkspacePage 1983–1989, 2026–2027; README §2.4/§4; lead message disclosures' });
  facts.docs = { p1TitlePending: /待二轮复核/.test(readme), p2TitlePending: /待二轮复核/.test(p2Readme), p2WidefoldStopped: /已停止/.test(p2Readme), p1WidefoldStopped: /截取证据后停止/.test(readme), capabilitiesPending: /二轮复核待回填|待二轮复核/.test(capSrc), workspacePending: /二轮复核待/.test(wsSrc) };
  check('docs still pending round-2 sync are recorded as finding (capabilities/workspace/README pending wording)', facts.docs.capabilitiesPending || facts.docs.workspacePending || facts.docs.p1TitlePending);

  // --- 8. output -----------------------------------------------------------
  const fail = results.filter((r) => !r.ok);
  lines.push('checks: ' + results.length + ' ok: ' + (results.length - fail.length) + ' FAIL: ' + fail.length);
  for (const r of results) if (!r.ok) lines.push('FAIL ' + r.name + (r.detail ? ' :: ' + r.detail : ''));
  lines.push('');
  for (const r of results) lines.push((r.ok ? 'ok   ' : 'FAIL ') + r.name + (r.ok && r.detail ? ' :: ' + String(r.detail).slice(0, 300) : ''));
  lines.push('');
  lines.push('ROUND-2 FINDINGS (reported to lead; not failures):');
  for (const f of findings) lines.push('  ' + f.id + ' [' + f.severity + '] ' + f.title + ' :: ' + f.evidence);
  lines.push('');
  lines.push('PASS: ' + (fail.length === 0));
  fs.writeFileSync(path.join(OUT, 'consistency-checks-round2.txt'), lines.join('\n') + '\n');
  facts.generatedAt = new Date().toISOString();
  facts.checks = { total: results.length, ok: results.length - fail.length, fail: fail.length };
  facts.findings = findings;
  fs.writeFileSync(path.join(OUT, 'independent-facts-round2.json'), JSON.stringify(facts, null, 2) + '\n');
  console.log(lines.slice(0, 8).join('\n'));
  console.log('checks:', results.length, 'ok:', results.length - fail.length, 'FAIL:', fail.length);
  for (const r of fail) console.log('FAIL', r.name, r.detail || '');
  process.exitCode = fail.length ? 1 : 0;
}
main().catch((e) => { console.error(e); process.exit(2); });
