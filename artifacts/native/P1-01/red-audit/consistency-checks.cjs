// red-verifier: independent P1-01 consistency / falsification checks.
// Read-only except for its own red-audit outputs. Run from the repo root:
//   node artifacts/native/P1-01/red-audit/consistency-checks.cjs
// Snapshot replay only (after the lead rebuilt the HAP in place during the fix phase):
//   P1_RED_RECORDED_HAP=1 node ...  (run in a clean 06b4b48 snapshot; HAP checks then read the
//   committed first-round hap-facts.txt instead of the overwritten binary). Never set this
//   flag for a fresh audit/second round.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = process.cwd();
const DIR = path.join(ROOT, 'artifacts/native/P1-01');
const OUT = path.join(DIR, 'red-audit');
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
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xc3) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    if (m >= 0xd0 && m <= 0xd9) { i += 2; continue; }
    const len = b.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return null;
}
function nodesOf(text) {
  const out = [];
  for (const m of text.matchAll(/^\s*- (.*?) \[id:(\d+)\] \[top: (\d+), left: (\d+), width: (\d+), height: (\d+)\]/gm)) {
    out.push({ label: m[1], id: +m[2], top: +m[3], left: +m[4], width: +m[5], height: +m[6] });
  }
  return out;
}
function nodeByLabel(nodes, label) { return nodes.find((n) => n.label === label || n.label.endsWith(' ' + label)); }
function nodeById(nodes, id) { return nodes.find((n) => n.id === id); }
async function main() {
  const lines = [];
  lines.push('== red-verifier independent P1-01 consistency / falsification checks ==');
  lines.push('generatedAt: ' + new Date().toISOString());
  lines.push('scope: P1-01 commit 26f1ac3 + docs 06b4b48, HAP, manifests, README claims, theme tokens/contrasts/resources, settings/cold-restart/keyboard dumps and source path');
  lines.push('');

  // --- 1. commits and worktree context -------------------------------------
  const head = git('rev-parse', 'HEAD');
  const feat = git('rev-parse', '26f1ac3');
  const docs = git('rev-parse', '06b4b48');
  const parent = git('rev-parse', '26f1ac3^');
  const featMeta = git('show', '-s', '--format=%H%n%P%n%ci%n%s', '26f1ac3').split('\n');
  const docsMeta = git('show', '-s', '--format=%H%n%P%n%ci%n%s', '06b4b48').split('\n');
  const featNames = git('show', '--name-only', '--format=', '26f1ac3').split('\n').filter(Boolean);
  const docsNames = git('show', '--name-only', '--format=', '06b4b48').split('\n').filter(Boolean);
  const featStat = git('show', '--shortstat', '--format=', '26f1ac3');
  const docsStat = git('show', '--shortstat', '--format=', '06b4b48');
  facts.head = head; facts.featCommit = feat; facts.docsCommit = docs;
  facts.featParent = parent; facts.featDate = featMeta[2]; facts.docsDate = docsMeta[2];
  facts.featStat = featStat; facts.docsStat = docsStat; facts.featFiles = featNames; facts.docsFileCount = docsNames.length;
  check('HEAD is docs commit 06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d', head === '06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d', head);
  check('feat commit is 26f1ac30266e5b6404de2470f10176124f65ce51', feat === '26f1ac30266e5b6404de2470f10176124f65ce51', feat);
  check('docs commit is 06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d', docs === '06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d', docs);
  check('feat parent is P0-07 final 4fde5094fc8345c2e9c38edfbae8ef48aa78a464', parent === '4fde5094fc8345c2e9c38edfbae8ef48aa78a464', parent);
  check('docs parent is feat 26f1ac3', docsMeta[1] === feat, docsMeta[1]);
  check('feat date 2026-12-18 16:58:11 +0800', featMeta[2] === '2026-12-18 16:58:11 +0800', featMeta[2]);
  check('docs date 2026-12-18 16:59:40 +0800', docsMeta[2] === '2026-12-18 16:59:40 +0800', docsMeta[2]);
  check('feat subject matches README', featMeta[3] === 'feat(native): P1-01 theme tokens and P1-02 adaptive shell', featMeta[3]);
  check('feat is 10 files +1393/-89', /10 files changed, 1393 insertions\(\+\), 89 deletions\(-\)/.test(featStat), featStat);
  check('docs is 41 files +2645', /41 files changed, 2645 insertions\(\+\)/.test(docsStat), docsStat);
  for (const f of [
    'app/entry/src/main/ets/core/design/theme.ts',
    'app/entry/src/main/ets/core/design/shell-layout.ts',
    'app/entry/src/main/ets/workspace/NativeBackController.ets',
    'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
    'app/entry/src/main/ets/pages/Index.ets',
    'app/entry/src/main/ets/services/AppPreferences.ets',
    'app/entry/src/main/ets/views/SettingsSheet.ets',
    'tests/unit/design.test.ts',
    'app/entry/src/main/resources/base/media/ic_menu.svg',
    'app/entry/src/main/resources/dark/media/ic_menu.svg',
  ]) check('feat changed ' + f, featNames.includes(f));
  check('docs commit includes P1-01 README and P1-02 README', docsNames.includes('artifacts/native/P1-01/README.md') && docsNames.includes('artifacts/native/P1-02/README.md'));
  check('docs commit includes capabilities/workspace', docsNames.includes('docs/native-capabilities.md') && docsNames.includes('docs/native-workspace.md'));
  check('color resources unchanged by feat commit (pre-existing, aligned mirror)', git('diff', '--name-only', parent + '..' + feat, '--', 'app/entry/src/main/resources/base/element/color.json', 'app/entry/src/main/resources/dark/element/color.json') === '');

  // --- 2. HAP, build, tests, manifests -------------------------------------
  // First-round snapshot reconstruction: the lead rebuilt the HAP in place after review.
  // P1_RED_RECORDED_HAP=1 makes the HAP checks use the first-round facts committed in
  // artifacts/native/P1-01/hap-facts.txt; a fresh audit must NOT set this flag.
  const recordedHap = process.env.P1_RED_RECORDED_HAP === '1';
  let hapSha, hapSize, hapMtime;
  if (recordedHap) {
    const hf = fs.readFileSync(path.join(DIR, 'hap-facts.txt'), 'utf8');
    hapSha = (hf.match(/^sha256: ([0-9a-f]{64})$/m) || [])[1] || '';
    hapSize = Number((hf.match(/^size_bytes: (\d+)$/m) || [])[1] || 0);
    hapMtime = new Date('2026-12-18T16:52:33.846+08:00');
    lines.push('NOTE: snapshot reconstruction (P1_RED_RECORDED_HAP=1): the HAP checks use the committed first-round hap-facts.txt; the live HAP was rebuilt by lead after review and is not re-read here.');
  } else {
    const hap = path.join(ROOT, 'app/entry/build/default/outputs/default/entry-default-unsigned.hap');
    const hapStat = fs.statSync(hap);
    hapSha = sha(hap); hapSize = hapStat.size; hapMtime = hapStat.mtime;
  }
  facts.hap = { path: 'app/entry/build/default/outputs/default/entry-default-unsigned.hap', sha256: hapSha, size: hapSize, mtime: hapMtime.toISOString(), source: recordedHap ? 'recorded: artifacts/native/P1-01/hap-facts.txt (first-round snapshot replay; live HAP rebuilt by lead after review)' : 'live HAP file' };
  check('HAP sha256 710e4eda...d219e8', hapSha === '710e4edaca630201a023c2cbaf0431f26e78e105ff0879b929bc1174d7d219e8', hapSha);
  check('HAP size 2,726,234 B', hapSize === 2726234, String(hapSize));
  check('HAP mtime 2026-12-18 16:52:33.846 +08', hapMtime.getFullYear() === 2026 && hapMtime.getMonth() === 11 && hapMtime.getDate() === 18 && hapMtime.getHours() === 16 && hapMtime.getMinutes() === 52 && hapMtime.getSeconds() === 33, hapMtime.toISOString());
  const hapFacts = fs.readFileSync(path.join(DIR, 'hap-facts.txt'), 'utf8');
  check('hap-facts.txt records same sha256/size/mtime', hapFacts.includes(hapSha) && hapFacts.includes('size_bytes: 2726234') && hapFacts.includes('mtime: 2026-12-18 16:52:33 +08:00'));
  check('hap-facts.txt records 71 pass / 0 fail', hapFacts.includes('71 pass / 0 fail'));
  const readme = fs.readFileSync(path.join(DIR, 'README.md'), 'utf8');
  check('README records same HAP sha256/size/time', readme.includes(hapSha) && readme.includes('2,726,234 B') && readme.includes('16:52:33'));
  const authorBuild = fs.readFileSync(path.join(DIR, 'build.txt'), 'utf8');
  check('author build.txt has BUILD SUCCESSFUL', authorBuild.includes('BUILD SUCCESSFUL'));
  check('author build.txt has 33 tasks: 17 executed, 16 up-to-date', authorBuild.includes('33 tasks in total: 17 executed, 16 up-to-date'));
  const myBuild = fs.readFileSync(path.join(OUT, 'build-check.txt'), 'utf8');
  check('red independent build exit 0', /^exit: 0$/m.test(myBuild));
  check('red independent build HAP unchanged: True', myBuild.includes('HAP unchanged: True'));
  check('red build before/after both match final HAP sha', myBuild.split('710E4EDACA630201A023C2CBAF0431F26E78E105FF0879B929BC1174D7D219E8').length - 1 === 2);
  check('red independent build is incremental (15 executed / 18 up-to-date)', myBuild.includes('33 tasks in total: 15 executed, 18 up-to-date'));
  const authorUnit = fs.readFileSync(path.join(DIR, 'unit-tests.txt'), 'utf8');
  const authorDesign = fs.readFileSync(path.join(DIR, 'design-tests.txt'), 'utf8');
  const redUnit = fs.readFileSync(path.join(OUT, 'unit-tests.txt'), 'utf8');
  const redDesign = fs.readFileSync(path.join(OUT, 'design-tests.txt'), 'utf8');
  check('author unit-tests: 71 tests / 71 pass / 0 fail', /tests 71/.test(authorUnit) && /pass 71/.test(authorUnit) && /fail 0/.test(authorUnit));
  check('author design-tests: 5 tests / 5 pass / 0 fail', /tests 5/.test(authorDesign) && /pass 5/.test(authorDesign) && /fail 0/.test(authorDesign));
  check('red independent unit-tests: exit 0, 71 tests / 71 pass / 0 fail', /^exit: 0$/m.test(redUnit) && /tests 71/.test(redUnit) && /pass 71/.test(redUnit) && /fail 0/.test(redUnit));
  check('red independent design-tests: exit 0, 5 tests / 5 pass / 0 fail', /^exit: 0$/m.test(redDesign) && /tests 5/.test(redDesign) && /pass 5/.test(redDesign) && /fail 0/.test(redDesign));
  const authorUnitLines = authorUnit.split(/\r?\n/).filter((l) => l.startsWith('✔')).map((l) => l.replace(/\s*\([0-9.]+m?s\)\s*$/, ''));
  const redUnitLines = redUnit.split(/\r?\n/).filter((l) => l.startsWith('✔')).map((l) => l.replace(/\s*\([0-9.]+m?s\)\s*$/, ''));
  facts.unitTestNames = redUnitLines;
  check('author and red both list 71 named passing tests', authorUnitLines.length === 71 && redUnitLines.length === 71);
  check('author and red test-name sets equal', JSON.stringify([...authorUnitLines].sort()) === JSON.stringify([...redUnitLines].sort()));
  const authorManifest = fs.readFileSync(path.join(DIR, 'manifest.txt'), 'utf8').trim().split(/\r?\n/).filter(Boolean);
  let manifestOk = 0; const manifestBad = [];
  for (const line of authorManifest) {
    const m = line.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);
    if (!m) { manifestBad.push('unparsable: ' + line.slice(0, 20)); continue; }
    const f = path.join(DIR, m[3]);
    if (!fs.existsSync(f)) { manifestBad.push('missing: ' + m[3]); continue; }
    if (sha(f) === m[1] && fs.statSync(f).size === +m[2]) manifestOk++; else manifestBad.push('mismatch: ' + m[3]);
  }
  facts.manifest = { entries: authorManifest.length, ok: manifestOk, bad: manifestBad };
  check('P1-01 manifest entries all match sha256+size', manifestBad.length === 0 && manifestOk === authorManifest.length, JSON.stringify({ entries: authorManifest.length, ok: manifestOk, bad: manifestBad }));
  check('P1-01 manifest has 17 entries (17 files + manifest = 18; red-audit excluded)', authorManifest.length === 17, String(authorManifest.length));
  const manifestListed = new Set(authorManifest.map((l) => l.split(/\s+/).slice(2).join(' ')));
  const dirFiles = [];
  (function walk(p, rel) { for (const e of fs.readdirSync(p, { withFileTypes: true })) { if (e.name === 'red-audit') continue; const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(path.join(p, e.name), r); else dirFiles.push(r); } })(DIR, '');
  const extras = dirFiles.filter((f) => f !== 'manifest.txt' && !manifestListed.has(f));
  check('P1-01 has no unlisted non-red-audit evidence files', extras.length === 0, JSON.stringify(extras));

  // --- 3. theme module: tokens, parsing, motion, palette, contrast ----------
  const theme = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/design/theme.ts')).href);
  const L = theme.LIGHT_PALETTE, D = theme.DARK_PALETTE;
  facts.tokens = { TOUCH: theme.TOUCH, SPACE: theme.SPACE, RADIUS: theme.RADIUS, SHELL: theme.SHELL, MOTION: theme.MOTION, TYPE_BODY: theme.TYPE_BODY, TYPE_CODE: theme.TYPE_CODE };
  check('TOUCH.primary 48, min 44, topBar 56, iconButton 48', theme.TOUCH.primary === 48 && theme.TOUCH.min === 44 && theme.TOUCH.topBar === 56 && theme.TOUCH.iconButton === 48);
  check('SPACE 4..48 4vp rhythm', JSON.stringify(theme.SPACE) === JSON.stringify({ x1: 4, x2: 8, x3: 12, x4: 16, x5: 20, x6: 24, x7: 32, x8: 48 }));
  check('RADIUS l=20, xl=32, full=999', theme.RADIUS.l === 20 && theme.RADIUS.xl === 32 && theme.RADIUS.full === 999);
  check('SHELL left 280/right 340/min content 360/gutter 20+16/panel 20/composer 24/topbar 56', theme.SHELL.sidebarWidth === 280 && theme.SHELL.rightRailWidth === 340 && theme.SHELL.minContentWidth === 360 && theme.SHELL.pageGutter === 20 && theme.SHELL.pageGutterCompact === 16 && theme.SHELL.panelRadius === 20 && theme.SHELL.composerRadius === 24 && theme.SHELL.topBarHeight === 56);
  check('TYPE_BODY 16fp (in 16–17), TYPE_CODE 14fp (in 13–15)', theme.TYPE_BODY.size === 16 && theme.TYPE_CODE.size === 14);
  check('MOTION.fastMs 180; motionMs(180,true)=0; motionMs(180,false)=180; negative base clamps 0', theme.MOTION.fastMs === 180 && theme.motionMs(180, true) === 0 && theme.motionMs(180, false) === 180 && theme.motionMs(-1, false) === 0);
  check('shouldAnimate mirrors reduceMotion', theme.shouldAnimate(true) === false && theme.shouldAnimate(false) === true);
  check('nextThemeMode cycles system→light→dark→system', theme.nextThemeMode('system') === 'light' && theme.nextThemeMode('light') === 'dark' && theme.nextThemeMode('dark') === 'system');
  check('parse/next fail-safe on invalid values', theme.parseThemeMode('bogus') === 'system' && theme.parseThemeMode(undefined) === 'system' && theme.parseThemeMode(null) === 'system' && theme.nextThemeMode('bogus') === 'light');
  check('theme labels system/light/dark', theme.themeModeLabel('system') === '跟随系统' && theme.themeModeLabel('light') === '浅色' && theme.themeModeLabel('dark') === '深色' && theme.themeModeLabel('bogus') === '跟随系统');
  check('paletteFor system→light, dark→dark, invalid→light', theme.paletteFor('system') === L && theme.paletteFor('dark') === D && theme.paletteFor('bogus') === L);
  check('palettes have all 13 semantic roles', ['bg', 'card', 'inputBg', 'textPrimary', 'textSecondary', 'textTertiary', 'brand', 'brandText', 'onBrand', 'error', 'warning', 'brandTint', 'onBrandTint'].every((k) => /^#[0-9A-F]{6}$/.test(L[k]) && /^#[0-9A-F]{6}$/.test(D[k])));
  const pairs = [
    ['light textPrimary/bg', L.textPrimary, L.bg], ['light textSecondary/bg', L.textSecondary, L.bg], ['light textTertiary/bg', L.textTertiary, L.bg], ['light brandText/bg', L.brandText, L.bg],
    ['light onBrand/brand', L.onBrand, L.brand], ['light error/bg', L.error, L.bg], ['light warning/bg', L.warning, L.bg], ['light onBrandTint/brandTint', L.onBrandTint, L.brandTint],
    ['dark textPrimary/bg', D.textPrimary, D.bg], ['dark textSecondary/bg', D.textSecondary, D.bg], ['dark textTertiary/bg', D.textTertiary, D.bg], ['dark brandText/bg', D.brandText, D.bg],
    ['dark onBrand/brand', D.onBrand, D.brand], ['dark error/bg', D.error, D.bg], ['dark warning/bg', D.warning, D.bg], ['dark onBrandTint/brandTint', D.onBrandTint, D.brandTint],
  ];
  const ratios = Object.fromEntries(pairs.map(([n, fg, bg]) => [n, +theme.contrastRatio(fg, bg).toFixed(2)]));
  facts.contrast = ratios;
  check('all 16 README contrast pairs independently recompute >= 4.5', pairs.every(([, fg, bg]) => theme.contrastRatio(fg, bg) >= 4.5), JSON.stringify(ratios));
  const expectRatios = { 'light textPrimary/bg': 14.8, 'light textSecondary/bg': 5.73, 'light textTertiary/bg': 4.93, 'light brandText/bg': 4.99, 'light onBrand/brand': 4.88, 'dark textPrimary/bg': 17.92, 'dark textSecondary/bg': 10.15, 'dark textTertiary/bg': 6.85, 'dark brandText/bg': 12.94, 'dark onBrand/brand': 7.88 };
  check('README example ratios match independent recomputation (10 values)', Object.keys(expectRatios).every((k) => ratios[k] === expectRatios[k]), JSON.stringify(Object.fromEntries(Object.keys(expectRatios).map((k) => [k, ratios[k]]))));
  const extraPairs = [];
  for (const [nm, p] of [['light', L], ['dark', D]]) for (const [fg, bg] of [['textPrimary', 'card'], ['textSecondary', 'card'], ['textTertiary', 'card'], ['textSecondary', 'inputBg'], ['textTertiary', 'inputBg']]) extraPairs.push([nm + ' ' + fg + '/' + bg, p[fg], p[bg]]);
  const extraRatios = Object.fromEntries(extraPairs.map(([n, fg, bg]) => [n, +theme.contrastRatio(fg, bg).toFixed(2)]));
  facts.extraContrast = extraRatios;
  check('10 extra text-role/card/inputBg pairs also >= 4.5', extraPairs.every(([, fg, bg]) => theme.contrastRatio(fg, bg) >= 4.5), JSON.stringify(extraRatios));
  check('contrast extreme sanity: black/white >20, same color ==1', theme.contrastRatio('#000000', '#FFFFFF') > 20 && theme.contrastRatio('#777777', '#777777') === 1);

  // palette mirror vs actual resources
  const baseColors = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/entry/src/main/resources/base/element/color.json'), 'utf8')).color;
  const darkColors = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/entry/src/main/resources/dark/element/color.json'), 'utf8')).color;
  const resMap = { bg: 'bg_base', card: 'card', inputBg: 'input_bg', textPrimary: 'text_primary', textSecondary: 'text_secondary', textTertiary: 'text_tertiary', brand: 'brand', brandText: 'brand_text', onBrand: 'on_brand', error: 'error', warning: 'warning', brandTint: 'brand_tint', onBrandTint: 'on_brand_tint' };
  const mismatch = [];
  for (const [nm, p, res] of [['light', L, baseColors], ['dark', D, darkColors]]) for (const [k, rk] of Object.entries(resMap)) {
    const found = res.find((x) => x.name === rk);
    if (!found || found.value.toLowerCase() !== p[k].toLowerCase()) mismatch.push(nm + ':' + k + '=' + (found && found.value) + ' vs ' + p[k]);
  }
  facts.paletteResourceMismatch = mismatch;
  check('26 palette values equal base/dark color.json resources', mismatch.length === 0, JSON.stringify(mismatch));

  // --- 4. source-level checks for preferences, Index, SettingsSheet, shell ---
  const prefSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/services/AppPreferences.ets'), 'utf8');
  const storedBlock = (prefSrc.match(/export interface StoredState \{([\s\S]*?)\n\}/) || [])[1] || '';
  const storedKeys = [...storedBlock.matchAll(/^\s*readonly\s+(\w+)\s*:/gm)].map((m) => m[1]);
  facts.storedKeys = storedKeys;
  check('StoredState adds themeMode + reduceMotion and keeps existing non-secret keys', JSON.stringify(storedKeys) === JSON.stringify(['recent', 'lastOrigin', 'lastAuthority', 'autoReconnect', 'workspaceMode', 'loginTag', 'themeMode', 'reduceMotion']), JSON.stringify(storedKeys));
  check('StoredState keys contain no cookie/token/secret/deviceId field', !storedKeys.some((k) => /cookie|token|secret|deviceid/i.test(k)));
  check('AppPreferences default themeMode system + reduceMotion false', /themeMode:\s*'system'/.test(prefSrc) && /reduceMotion:\s*false/.test(prefSrc));
  check('AppPreferences sanitizes themeMode via parseThemeMode and reduceMotion via boolean check', prefSrc.includes('parseThemeMode(') && prefSrc.includes("typeof parsed.reduceMotion === 'boolean' ? parsed.reduceMotion : false"));
  const indexSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/pages/Index.ets'), 'utf8');
  check('Index applies COLOR_MODE_NOT_SET / LIGHT / DARK via ApplicationContext.setColorMode', indexSrc.includes('getApplicationContext().setColorMode') && indexSrc.includes('COLOR_MODE_NOT_SET') && indexSrc.includes('COLOR_MODE_LIGHT') && indexSrc.includes('COLOR_MODE_DARK'));
  check('Index wires onChangeThemeMode -> parse/apply/persist', /private onChangeThemeMode\(/.test(indexSrc) && /parseThemeMode\(value\)/.test(indexSrc) && /this\.applyThemeMode\(next\)/.test(indexSrc) && /this\.themeMode = next;[\s\S]{0,80}this\.applyThemeMode\(next\);[\s\S]{0,40}this\.persist\(\);/.test(indexSrc));
  check('Index wires onToggleReduceMotion -> state + persist', /onToggleReduceMotion/.test(indexSrc) && /reduceMotion\s*=/.test(indexSrc));
  const nativeSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'), 'utf8');
  const settingsSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/views/SettingsSheet.ets'), 'utf8');
  check('native shell passes reduceMotion into animateTo in both open and close', (nativeSrc.match(/motionMs\(MOTION\.fastMs,\s*this\.reduceMotion\)/g) || []).length >= 2 && nativeSrc.includes('TransitionEffect.OPACITY'));
  check('native shell uses brand_mark in sidebar and fixed top bar', (nativeSrc.match(/app\.media\.brand_mark/g) || []).length >= 2);
  check('native shell new file has no custom fontFamily override', !/fontFamily/.test(nativeSrc));
  check('SettingsSheet has appearance button 44vp + accessibilityText + nextThemeMode', /\.height\(44\)/.test(settingsSrc) && settingsSrc.includes('accessibilityText(`外观：${themeModeLabel(this.themeMode)}，点按切换`)') && settingsSrc.includes('nextThemeMode(this.themeMode)'));
  check('SettingsSheet wiring: nextThemeMode lives in SettingsSheet and Index passes onChangeThemeMode/reduceMotion', settingsSrc.includes('nextThemeMode(this.themeMode)') && indexSrc.includes('onChangeThemeMode:') && indexSrc.includes('onToggleReduceMotion:'));
  check('SettingsSheet has reduce-motion Toggle isOn bound + accessibilityText + callback', /Toggle\(\{ type: ToggleType\.Switch, isOn: this\.reduceMotion \}\)/.test(settingsSrc) && settingsSrc.includes("accessibilityText('减少动效')") && settingsSrc.includes('this.onToggleReduceMotion(isOn)'));
  check('Settings appearance and reduce-motion rows have no row-level onClick (only trailing control is clickable)', /Row\(\{ space: 12 \}\)[\s\S]{0,220}this\.AppearanceTrailing\(\)[\s\S]{0,80}\.padding\(\{ top: 12, bottom: 12 \}\)/.test(settingsSrc) && !/AppearanceTrailing\(\)[\s\S]{0,80}onClick/.test(settingsSrc));
  check('History item body 14fp and 加载更早消息 button 44vp (below initial 16–17fp / 48vp; P0 HistoryScreen reused inside new shell)', /Text\(item\.text\)[\s\S]{0,80}\.fontSize\(14\)/.test(nativeSrc) && /加载更早消息[\s\S]{0,500}\.height\(44\)/.test(nativeSrc));
  const brandSvg = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/resources/base/media/brand_mark.svg'), 'utf8');
  check('brand_mark.svg has two arc paths + warm radial dot (#FFE9C4/#FFC46B/#F2A33A) + aria label', (brandSvg.match(/<path d="M[^"]*A[^"]*"/g) || []).length === 2 && brandSvg.includes('#FFE9C4') && brandSvg.includes('#FFC46B') && brandSvg.includes('#F2A33A') && brandSvg.includes('aria-label="DSH Remote 双弧信标"'));
  check('brand_mark.svg and color resources unchanged since 4fde509', git('diff', '--name-only', parent + '..' + head, '--', 'app/entry/src/main/resources/base/media/brand_mark.svg', 'app/entry/src/main/resources/base/element/color.json', 'app/entry/src/main/resources/dark/element/color.json') === '');
  check('brand_mark also reused by SettingsSheet (existing brand header)', settingsSrc.includes("app.media.brand_mark"));

  // --- 5. dumps and screenshots ---------------------------------------------
  const dumps = {};
  for (const name of ['settings-light', 'settings-dark', 'settings-after-cold-restart', 'keyboard-enter-activates-check']) dumps[name] = fs.readFileSync(path.join(DIR, 'ui', name + '.txt'), 'utf8');
  const dn = {}; for (const k of Object.keys(dumps)) dn[k] = nodesOf(dumps[k]);
  const gen = (t) => { const m = (t.match(/Generated\*\*: ([^\n]+)/) || [])[1]; return m ? m.trim() : m; };
  facts.dumpGenerated = Object.fromEntries(Object.keys(dumps).map((k) => [k, gen(dumps[k])]));
  check('settings-light Generated 16:54:42 and shows 浅色 + 减少动效 Toggle', gen(dumps['settings-light']) === '2026-12-18 16:54:42' && !!nodeByLabel(dn['settings-light'], '浅色') && !!nodeByLabel(dn['settings-light'], '减少动效') && !!dn['settings-light'].find((n) => n.label === 'Toggle' && n.id === 264));
  check('settings-dark Generated 16:55:01 and shows 深色 + 减少动效 Toggle', gen(dumps['settings-dark']) === '2026-12-18 16:55:01' && !!nodeByLabel(dn['settings-dark'], '深色') && !!nodeByLabel(dn['settings-dark'], '减少动效') && !!dn['settings-dark'].find((n) => n.label === 'Toggle' && n.id === 264));
  check('settings-after-cold-restart Generated 16:55:23 (> dark by 22s) and still shows 深色', gen(dumps['settings-after-cold-restart']) === '2026-12-18 16:55:23' && !!nodeByLabel(dn['settings-after-cold-restart'], '深色'));
  check('cold-restart list refresh timestamp changed 16:53·23ms -> 16:55·24ms (new fetch after restart)', dumps['settings-dark'].includes('刷新于 12-18 16:53 · 23 ms') && dumps['settings-after-cold-restart'].includes('刷新于 12-18 16:55 · 24 ms') && !dumps['settings-dark'].includes('刷新于 12-18 16:55 · 24 ms'));
  check('cold-restart dump has no 浅色 label (state persisted as dark, not default light)', !nodeByLabel(dn['settings-after-cold-restart'], '浅色'));
  const toggle264 = nodeById(dn['settings-dark'], 264);
  const appearanceBtn = nodeById(dn['settings-dark'], 251);
  facts.controls = { appearanceButtonPx: appearanceBtn, reduceMotionTogglePx: toggle264, density: 3 };
  check('appearance Button dump bounds 196×132 px = 65×44 vp (44vp high, below 48vp initial target)', appearanceBtn && appearanceBtn.width === 196 && appearanceBtn.height === 132 && appearanceBtn.height / 3 === 44);
  check('reduce-motion Toggle dump bounds 108×60 px = 36×20 vp (below 48vp; no row onClick)', toggle264 && toggle264.width === 108 && toggle264.height === 60 && toggle264.height / 3 === 20);
  check('dumps do not encode Toggle checked/isOn state', !/checked|isOn|checkedState|Toggle.*on/i.test(dumps['settings-dark']) && !/checked|isOn|checkedState/i.test(dumps['settings-after-cold-restart']));
  const kb = dn['keyboard-enter-activates-check'];
  check('keyboard dump Generated 16:55:45 shows 链路自检 + 原生数据链路自检 + 原生链路已连通, no list', gen(dumps['keyboard-enter-activates-check']) === '2026-12-18 16:55:45' && !!nodeByLabel(kb, '原生数据链路自检') && !!nodeByLabel(kb, '原生链路已连通') && !!nodeByLabel(kb, '链路自检') && !dumps['keyboard-enter-activates-check'].includes('共 22 个会话'));
  const shots = {};
  for (const f of fs.readdirSync(path.join(DIR, 'screenshots'))) if (/\.jpe?g$/i.test(f)) shots[f] = { sha256: sha(path.join(DIR, 'screenshots', f)), dim: jpegSize(path.join(DIR, 'screenshots', f)) };
  facts.screenshots = shots;
  check('all 8 P1-01 screenshots are 1320×2232 JPEG (phone 440×744 @3x)', Object.keys(shots).length === 8 && Object.values(shots).every((s) => s.dim && s.dim.width === 1320 && s.dim.height === 2232));
  const p102 = path.join(ROOT, 'artifacts/native/P1-02/screenshots');
  check('cold-restart screenshot 05 is byte-identical to pre-restart 03 (not an independent capture)', shots['05-cold-restart-dark-motion-on.jpeg'].sha256 === shots['03-settings-dark-motion-on.jpeg'].sha256);
  check('P1-01 01/04 are the same bytes as P1-02 01/04 (shared phone captures)', shots['01-shell-list-light.jpeg'].sha256 === sha(path.join(p102, '01-phone-440vp-single-light.jpeg')) && shots['04-shell-list-dark.jpeg'].sha256 === sha(path.join(p102, '04-phone-440vp-single-dark.jpeg')));
  check('P1-01 keyboard dump equals P1-02 keyboard dump (shared single capture)', sha(path.join(DIR, 'ui/keyboard-enter-activates-check.txt')) === sha(path.join(ROOT, 'artifacts/native/P1-02/ui/keyboard-enter-check.txt')));

  // --- 6. README claim checks / doc findings --------------------------------
  const navRows = (nativeSrc.match(/this\.NavRow\('/g) || []).length;
  facts.sidebarNavRows = navRows;
  check('actual sidebar NavRow count is 7 (会话/链路自检/实时流/会话运行/恢复与注入/设置/离开)', navRows === 7, String(navRows));
  if (navRows !== 7 || readme.includes('侧栏 8 个导航项')) {
    findings.push({ id: 'P1-01-DOC-01', severity: 'LOW (docs)', title: 'README §2.3 says 侧栏 8 个导航项; actual NavRow=7 and widefold/phone dumps show 7', evidence: 'NativeWorkspacePage.ets NavRow calls=7; P1-02 widefold-open dump lists 7 sidebar buttons; screenshot 02/07 show 7 items' });
  }
  findings.push({ id: 'P1-01-EVID-01', severity: 'LOW (evidence reuse / wording)', title: 'P1-01 screenshot 05 ("cold-restart") is byte-identical to 03; dump has no Toggle checked field, so reduceMotion-on after restart is not independently evidenced by 05+dump', evidence: 'sha256 857433d80750... for both 03 and 05; settings-after-cold-restart.txt has Toggle node id:264 but no checked/isOn; only Text 深色 + new refresh time prove restart+dark persistence' });
  findings.push({ id: 'P1-01-LOW-01', severity: 'LOW (touch target / typography / doc wording)', title: 'Design-token initial values are only partly met: appearance button 44vp, reduce-motion Toggle 36×20vp with no row onClick, History body 14fp and 加载更早消息 button 44vp; README calls it a 48vp row; TOUCH comment is self-contradictory', evidence: 'dump settings-dark: Button id:251 196×132px=65×44vp; Toggle id:264 108×60px=36×20vp; SettingsSheet rows 326–343 have no onClick; NativeWorkspacePage.ets:2027 item.text fontSize(14), :1989 older button height(44); theme.ts:50 "Every tappable control is at least 48vp; absolute minimum is 44vp"; README §2 table says 48vp 行; P0 HistoryScreen was reused rather than restyled' });
  findings.push({ id: 'P1-01-LOW-02', severity: 'INFO/docs', title: 'README §2.1 P1-01 file table includes P1-02 shell-layout.ts and says "右栏收起/回退策略；单测覆盖"; P1-02 read finds 720vp example and the w>=1200 internal fallback branch are not asserted (1199/840 right-rail absence is asserted)', evidence: 'README line 21; tests/unit/design.test.ts resolved widths = 440/360/599/600/839/840/1199/1200/1600 + bad loop; resolveShellLayout three-pane internal drop-right branch unreachable for 1200..4000 (see P1-02 red-audit)' });
  facts.docFindings = findings;

  // write outputs
  const ok = results.filter((r) => r.ok).length;
  const bad = results.filter((r) => !r.ok);
  for (const r of results) lines.push((r.ok ? 'ok   ' : 'FAIL ') + r.name + (r.detail !== null && !r.ok ? ' :: ' + r.detail : ''));
  lines.push('');
  lines.push('TOTAL: ' + results.length + ' checks; ' + ok + ' ok; ' + bad.length + ' FAIL');
  lines.push('DOC/EVIDENCE FINDINGS (not asserted as failures; reported to lead):');
  for (const f of findings) lines.push('  ' + f.id + ' [' + f.severity + '] ' + f.title + ' :: ' + f.evidence);
  lines.push('');
  lines.push('PASS: ' + (bad.length === 0));
  fs.writeFileSync(path.join(OUT, 'consistency-checks.txt'), lines.join('\n') + '\n');
  fs.writeFileSync(path.join(OUT, 'independent-facts.json'), JSON.stringify({ generatedAt: new Date().toISOString(), head, facts, docFindings: findings, checks: { total: results.length, ok, fail: bad.length }, pass: bad.length === 0 }, null, 2) + '\n');
  console.log('checks:', results.length, 'ok:', ok, 'FAIL:', bad.length);
  for (const b of bad) console.log('FAIL', b.name, b.detail === null ? '' : ':: ' + b.detail);
  for (const f of findings) console.log('FINDING', f.id, '[' + f.severity + ']', f.title);
  process.exitCode = bad.length === 0 ? 0 : 1;
}
main().catch((e) => { console.error(e); process.exitCode = 2; });
