// red-verifier: independent P1-02 consistency / falsification checks.
// Read-only except for its own red-audit outputs. Run from the repo root:
//   node artifacts/native/P1-02/red-audit/consistency-checks.cjs
// Snapshot replay only (after the lead rebuilt the HAP in place during the fix phase):
//   P1_RED_RECORDED_HAP=1 node ...  (run in a clean 06b4b48 snapshot; the 3 HAP checks then
//   read the committed first-round hap-facts.txt instead of the overwritten binary). Never
//   set this flag for a fresh audit/second round.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = process.cwd();
const DIR = path.join(ROOT, 'artifacts/native/P1-02');
const DIR1 = path.join(ROOT, 'artifacts/native/P1-01');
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
function nodesOf(text) {
  const out = [];
  for (const m of text.matchAll(/^\s*- (.*?) \[id:(\d+)\] \[top: (\d+), left: (\d+), width: (\d+), height: (\d+)\]/gm)) {
    out.push({ label: m[1], id: +m[2], top: +m[3], left: +m[4], width: +m[5], height: +m[6] });
  }
  return out;
}
function nodeById(nodes, id) { return nodes.find((n) => n.id === id); }
function nodeByLabel(nodes, label) { return nodes.find((n) => n.label === label || n.label.endsWith(' ' + label)); }
function rect(n) { return n ? { x: n.left, y: n.top, w: n.width, h: n.height } : null; }
function inter(a, b) {
  if (!a || !b) return { w: 0, h: 0 };
  return { w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) };
}
function gen(t) { const m = (t.match(/Generated\*\*: ([^\n]+)/) || [])[1]; return m ? m.trim() : m; }
function diffLines(a, b) {
  const A = a.split(/\r?\n/), B = b.split(/\r?\n/);
  const sa = new Set(A), sb = new Set(B);
  return { onlyA: [...sa].filter((l) => !sb.has(l)), onlyB: [...sb].filter((l) => !sa.has(l)) };
}
function has(text, s) { return text.includes(s); }

async function main() {
  const lines = [];
  lines.push('== red-verifier independent P1-02 consistency / falsification checks ==');
  lines.push('generatedAt: ' + new Date().toISOString());
  lines.push('scope: P1-02 commit 26f1ac3 + docs 06b4b48, HAP, manifests, README claims, shell-layout breakpoints, dumps/screenshots/sidebar geometry, Back/source path');
  lines.push('');

  // --- 1. commit/manifest/HAP/test metadata --------------------------------
  const head = git('rev-parse', 'HEAD');
  const feat = git('rev-parse', '26f1ac3');
  const parent = git('rev-parse', '26f1ac3^');
  const docs = git('rev-parse', '06b4b48');
  const featNames = git('show', '--name-only', '--format=', '26f1ac3').split('\n').filter(Boolean);
  const featStat = git('show', '--shortstat', '--format=', '26f1ac3');
  const docsStat = git('show', '--shortstat', '--format=', '06b4b48');
  facts.head = head; facts.featCommit = feat; facts.docsCommit = docs; facts.featStat = featStat; facts.docsStat = docsStat; facts.featFiles = featNames;
  check('HEAD is 06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d', head === '06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d', head);
  check('feat 26f1ac3 parent 4fde509 and docs parent 26f1ac3', parent === '4fde5094fc8345c2e9c38edfbae8ef48aa78a464' && git('rev-parse', '06b4b48^') === feat);
  check('feat is exactly the 10 expected P1 files (+1393/-89); no P0 app file modified', JSON.stringify([...featNames].sort()) === JSON.stringify([
    'app/entry/src/main/ets/core/design/shell-layout.ts', 'app/entry/src/main/ets/core/design/theme.ts', 'app/entry/src/main/ets/pages/Index.ets', 'app/entry/src/main/ets/services/AppPreferences.ets',
    'app/entry/src/main/ets/views/SettingsSheet.ets', 'app/entry/src/main/ets/workspace/NativeBackController.ets', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
    'app/entry/src/main/resources/base/media/ic_menu.svg', 'app/entry/src/main/resources/dark/media/ic_menu.svg', 'tests/unit/design.test.ts'].sort()) && /10 files changed, 1393 insertions\(\+\), 89 deletions\(-\)/.test(featStat), featStat);
  check('docs commit 41 files +2645', /41 files changed, 2645 insertions\(\+\)/.test(docsStat), docsStat);
  // First-round snapshot reconstruction: after red's review the lead rebuilt the HAP in place
  // (lead's fix phase, uncommitted). P1_RED_RECORDED_HAP=1 makes only the 3 HAP checks use the
  // first-round facts committed in artifacts/native/P1-02/hap-facts.txt, so the 06b4b48 snapshot
  // can be replayed without the overwritten binary. A fresh audit must NOT set this flag.
  const recordedHap = process.env.P1_RED_RECORDED_HAP === '1';
  let hsha, hsize, hmtime;
  if (recordedHap) {
    const hf = fs.readFileSync(path.join(DIR, 'hap-facts.txt'), 'utf8');
    hsha = (hf.match(/^sha256: ([0-9a-f]{64})$/m) || [])[1] || '';
    hsize = Number((hf.match(/^size_bytes: (\d+)$/m) || [])[1] || 0);
    hmtime = new Date('2026-12-18T16:52:33+08:00');
    lines.push('NOTE: snapshot reconstruction (P1_RED_RECORDED_HAP=1): the 3 HAP checks use the committed first-round hap-facts.txt; the live HAP was rebuilt by lead after review and is not re-read here.');
  } else {
    const hap = path.join(ROOT, 'app/entry/build/default/outputs/default/entry-default-unsigned.hap');
    const hs = fs.statSync(hap);
    hsha = sha(hap); hsize = hs.size; hmtime = hs.mtime;
  }
  facts.hap = { sha256: hsha, size: hsize, mtime: hmtime.toISOString(), source: recordedHap ? 'recorded: artifacts/native/P1-02/hap-facts.txt (first-round snapshot replay; live HAP rebuilt by lead after review)' : 'live HAP file' };
  check('HAP sha/size/mtime match final 710e4eda…/2,726,234 B/16:52:33', hsha === '710e4edaca630201a023c2cbaf0431f26e78e105ff0879b929bc1174d7d219e8' && hsize === 2726234 && hmtime.getHours() === 16 && hmtime.getMinutes() === 52 && hmtime.getSeconds() === 33);
  const myBuild = fs.readFileSync(path.join(DIR1, 'red-audit/build-check.txt'), 'utf8');
  check('red independent build (P1-01 red-audit) exit 0, HAP unchanged, 15 executed/18 up-to-date', /^exit: 0$/m.test(myBuild) && myBuild.includes('HAP unchanged: True') && myBuild.includes('33 tasks in total: 15 executed, 18 up-to-date'));
  const docReadme = fs.readFileSync(path.join(DIR, 'README.md'), 'utf8');
  const hapFacts = fs.readFileSync(path.join(DIR, 'hap-facts.txt'), 'utf8');
  check('P1-02 README/hap-facts record final HAP sha/size/time', docReadme.includes(hsha) && docReadme.includes('2,726,234 B') && docReadme.includes('16:52:33') && hapFacts.includes(hsha) && hapFacts.includes('size_bytes: 2726234'));
  check('P1-02 unit-tests.txt identical to P1-01 author and red independent run', sha(path.join(DIR, 'unit-tests.txt')) === sha(path.join(DIR1, 'unit-tests.txt')) && (() => { const a = fs.readFileSync(path.join(DIR1, 'red-audit/unit-tests.txt'), 'utf8'); return /pass 71/.test(a) && /fail 0/.test(a); })());
  check('P1-02 build.txt/hap-facts.txt identical to P1-01 (shared build)', sha(path.join(DIR, 'build.txt')) === sha(path.join(DIR1, 'build.txt')) && sha(path.join(DIR, 'hap-facts.txt')) === sha(path.join(DIR1, 'hap-facts.txt')));
  const manifest = fs.readFileSync(path.join(DIR, 'manifest.txt'), 'utf8').trim().split(/\r?\n/).filter(Boolean);
  let okM = 0; const badM = [];
  for (const line of manifest) {
    const m = line.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);
    if (!m) { badM.push('unparsable'); continue; }
    const f = path.join(DIR, m[3]);
    if (!fs.existsSync(f) || sha(f) !== m[1] || fs.statSync(f).size !== +m[2]) badM.push(m[3]); else okM++;
  }
  facts.manifest = { entries: manifest.length, ok: okM, bad: badM };
  check('P1-02 manifest 20 entries all match sha256+size', manifest.length === 20 && badM.length === 0 && okM === 20, JSON.stringify({ n: manifest.length, ok: okM, bad: badM }));
  const listed = new Set(manifest.map((l) => l.split(/\s+/).slice(2).join(' ')));
  const dirFiles = [];
  (function walk(p, rel) { for (const e of fs.readdirSync(p, { withFileTypes: true })) { if (e.name === 'red-audit') continue; const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(path.join(p, e.name), r); else dirFiles.push(r); } })(DIR, '');
  const extras = dirFiles.filter((f) => f !== 'manifest.txt' && !listed.has(f));
  check('P1-02 has no unlisted non-red-audit evidence files', extras.length === 0, JSON.stringify(extras));

  // --- 2. shell-layout pure function + boundary table ------------------------
  const layout = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/design/shell-layout.ts')).href);
  const theme = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/design/theme.ts')).href);
  const R = layout.resolveShellLayout;
  check('SHELL_BREAKPOINTS = overlay 600 / sidebar 840 / threePane 1200', layout.SHELL_BREAKPOINTS.overlay === 600 && layout.SHELL_BREAKPOINTS.sidebar === 840 && layout.SHELL_BREAKPOINTS.threePane === 1200);
  const table = {};
  const widths = [0, -1, NaN, 360, 440, 460, 599, 600, 720, 839, 840, 940, 980, 1000, 1199, 1200, 1400, 1600, 2560];
  for (const w of widths) { const l = R(w); table[String(w)] = { mode: l.mode, sidebar: l.sidebar, showRightRail: l.showRightRail, sidebarWidth: l.sidebarWidth, rightRailWidth: l.rightRailWidth, contentWidth: l.contentWidth, gutter: l.gutter, canOpenDrawer: layout.canOpenDrawer(l), hasFixedSidebar: layout.hasFixedSidebar(l) }; }
  facts.layoutTable = table;
  const singleW = [360, 440, 460, 599];
  check('<600 single/drawer: mode single, sidebar drawer, gutter16, contentWidth=w, no right rail, not fixed, drawer openable', singleW.every((w) => { const l = R(w); return l.mode === 'single' && l.sidebar === 'drawer' && l.gutter === 16 && l.contentWidth === w && l.showRightRail === false && !layout.hasFixedSidebar(l) && layout.canOpenDrawer(l); }));
  check('drawer width formula at 360/440/460/599 = 295/320/320/320', R(360).sidebarWidth === 295 && R(440).sidebarWidth === 320 && R(460).sidebarWidth === 320 && R(599).sidebarWidth === 320, [R(360).sidebarWidth, R(440).sidebarWidth, R(460).sidebarWidth, R(599).sidebarWidth].join('/'));
  const overlayW = [600, 720, 839];
  check('600–839 overlay: mode/sidebar overlay, gutter20, contentWidth=w, sidebar width 280 at 600/720/839, no right rail, fixed=false, drawer openable', overlayW.every((w) => { const l = R(w); return l.mode === 'overlay' && l.sidebar === 'overlay' && l.gutter === 20 && l.contentWidth === w && l.sidebarWidth === 280 && l.showRightRail === false && !layout.hasFixedSidebar(l) && layout.canOpenDrawer(l); }), JSON.stringify(overlayW.map((w) => R(w).sidebarWidth)));
  const fixedW = [840, 940, 980, 1000, 1199];
  check('840–1199 sidebar/fixed: sidebar 280, gutter20, contentWidth=w-280, no right rail, fixed=true, cannot open drawer', fixedW.every((w) => { const l = R(w); return l.mode === 'sidebar' && l.sidebar === 'fixed' && l.sidebarWidth === 280 && l.gutter === 20 && l.contentWidth === w - 280 && l.showRightRail === false && layout.hasFixedSidebar(l) && !layout.canOpenDrawer(l); }));
  check('940 -> contentWidth 660; 1199 -> 919; 1200 -> 580; 1600 -> 980', R(940).contentWidth === 660 && R(1199).contentWidth === 919 && R(1200).contentWidth === 580 && R(1600).contentWidth === 980);
  check('>=1200 three-pane: fixed left 280, right 340, content w-620 >= 360, gutter20, fixed, cannot open drawer', [1200, 1400, 1600, 2560].every((w) => { const l = R(w); return l.mode === 'three-pane' && l.sidebar === 'fixed' && l.showRightRail === true && l.sidebarWidth === 280 && l.rightRailWidth === 340 && l.contentWidth === w - 620 && l.contentWidth >= 360 && l.gutter === 20 && layout.hasFixedSidebar(l) && !layout.canOpenDrawer(l); }));
  check('1200 boundary: 1199 sidebar vs 1200 three-pane (boundary switch)', R(1199).mode === 'sidebar' && R(1200).mode === 'three-pane' && R(839).mode === 'overlay' && R(840).mode === 'sidebar' && R(599).mode === 'single' && R(600).mode === 'overlay');
  check('bad widths 0/-1/NaN fallback single/drawer, contentWidth 0, no right rail, drawer cannot open', [0, -1, NaN].every((w) => { const l = R(w); return l.mode === 'single' && l.sidebar === 'drawer' && l.contentWidth === 0 && l.showRightRail === false && !layout.canOpenDrawer(l); }));
  // Does any width >= 1200 ever use the "drop right rail" / last-resort branches inside the three-pane block?
  let rightDroppedInThreePane = 0, overlayFallbackInThreePane = 0;
  for (let w = 1200; w <= 4000; w++) { const l = R(w); if (l.mode !== 'three-pane') overlayFallbackInThreePane++; if (l.mode === 'three-pane' || l.mode === 'sidebar') { if (l.showRightRail === false) rightDroppedInThreePane++; } }
  facts.threePaneBranchReachability = { rightDroppedInThreePane, overlayFallbackInThreePane, checkedWidths: '1200..4000' };
  check('three-pane block internal right-drop/last-resort branches are unreachable for all widths 1200..4000 (280+340+360=980<1200)', rightDroppedInThreePane === 0 && overlayFallbackInThreePane === 0);
  check('right rail is absent below 1200 via sidebar mode (1199/980/940/840) - 3-pane branch not used', [840, 940, 980, 1000, 1199].every((w) => R(w).mode === 'sidebar' && R(w).showRightRail === false));
  check('panelRadius 20/composerRadius 24/topBarHeight 56 flow into every returned layout', [360, 600, 840, 1200].every((w) => { const l = R(w); return l.panelRadius === 20 && l.composerRadius === 24 && l.topBarHeight === 56; }));
  check('gutter compact 16 for <600; 20 for >=600', R(440).gutter === 16 && R(600).gutter === 20 && R(940).gutter === 20 && R(1200).gutter === 20);

  // --- 3. unit test coverage claims -----------------------------------------
  const testSrc = fs.readFileSync(path.join(ROOT, 'tests/unit/design.test.ts'), 'utf8');
  const testedWidthExprs = [...new Set([...testSrc.matchAll(/resolveShellLayout\(([^)]+)\)/g)].map((m) => m[1].trim()))];
  facts.designTestWidths = testedWidthExprs;
  check('design.test.ts resolveShellLayout expressions: 440/360/599/600/839/840/1199/1200/1600 + bad loop', JSON.stringify(testedWidthExprs) === JSON.stringify(['440', '360', '599', '600', '839', '840', '1199', '1200', '1600', 'bad']), testedWidthExprs.join(','));
  check('design.test.ts has no 720 vp assertion', !testedWidthExprs.includes('720') && !/resolveShellLayout\(720\)/.test(testSrc));
  check('README §2.2 lists 600/720/839 as unit-test examples and claims 665vp all visible', has(docReadme, '600/720/839') && has(docReadme, '665vp 全部可见'));
  if (!testedWidthExprs.includes('720')) findings.push({ id: 'P1-02-DOC-01', severity: 'LOW (docs/test matrix)', title: 'README §2.2 / §3 cite 720vp as a breakpoint assertion example; design.test.ts never calls resolveShellLayout(720) (actual: 360/440/599/600/839/840/1199/1200/1600 + 0/-1/NaN)', evidence: 'tests/unit/design.test.ts resolveShellLayout expressions; 720 behavior follows same overlay branch as 600/839' });
  findings.push({ id: 'P1-02-CODE-01', severity: 'INFO/LOW (dead branch)', title: 'resolveShellLayout three-pane block internal showRightRail=false / overlay-fallback branches are unreachable for every w>=1200 (280+340+360=980); actual right-rail removal below 1200 happens through the separate sidebar branch', evidence: 'loop 1200..4000: rightDroppedInThreePane=0, overlayFallbackInThreePane=0; 1199 tested as sidebar/no right rail; README line 46 "窄化回退" should be read as 1199/840 branches, not the internal branch' });

  // --- 4. dump texts / layout geometry --------------------------------------
  const names = ['phone-list', 'back-from-drawer-list', 'back-from-history-list', 'back-from-list-leave-dialog', 'check-back-to-list', 'keyboard-enter-check', 'widefold-open-940vp', 'widefold-unfolded-940vp', 'widefold-folded-460vp'];
  const txt = {}, nd = {}, gn = {};
  for (const n of names) { txt[n] = fs.readFileSync(path.join(DIR, 'ui', n + '.txt'), 'utf8'); nd[n] = nodesOf(txt[n]); gn[n] = gen(txt[n]); }
  facts.dumpGenerated = gn;
  check('dump Generated timestamps in stated sequence', gn['phone-list'] === '2026-12-18 16:52:58' && gn['keyboard-enter-check'] === '2026-12-18 16:55:45' && gn['check-back-to-list'] === '2026-12-18 16:56:00' && gn['widefold-open-940vp'] === '2026-12-18 16:56:08' && gn['widefold-folded-460vp'] === '2026-12-18 16:56:14' && gn['widefold-unfolded-940vp'] === '2026-12-18 16:56:19' && gn['back-from-drawer-list'] === '2026-12-18 16:57:07' && gn['back-from-history-list'] === '2026-12-18 16:57:12' && gn['back-from-list-leave-dialog'] === '2026-12-18 16:57:14', JSON.stringify(gn));

  // phone list
  const pl = nd['phone-list'];
  const plTopBtns = pl.filter((n) => n.label === 'Button Button' && n.top < 264);
  facts.phoneTopButtons = plTopBtns.map((n) => ({ id: n.id, left: n.left, width: n.width, height: n.height }));
  check('phone-list: 3 topbar buttons only (menu/refresh/settings), each 144px=48vp; no new/tool button', plTopBtns.length === 3 && plTopBtns.every((b) => b.width === 144 && b.height === 144) && plTopBtns[0].left === 12 && plTopBtns[1].left === 1020 && plTopBtns[2].left === 1164);
  check('phone-list: 22 sessions + refresh 16:52·30ms + first title; no drawer/brand text; no leave dialog', has(txt['phone-list'], '共 22 个会话') && has(txt['phone-list'], '刷新于 12-18 16:52 · 30 ms') && has(txt['phone-list'], '线性一致性定义与示例') && !has(txt['phone-list'], 'DSH Remote') && !has(txt['phone-list'], '离开 DSH？') && !has(txt['phone-list'], '设置与关于'));
  check('phone-list: no right rail / no read-only composer placeholder in list (placeholder is history-only)', !has(txt['phone-list'], '工具入口将在 P3 接入') && !has(txt['phone-list'], '只读预览：原生发送与停止将在 P2 接入'));

  // back paths
  check('back-from-drawer-list: still 22-session list, no leave dialog, drawer/sidebar closed (no 设置与关于), refresh 16:55·28ms', gn['back-from-drawer-list'] === '2026-12-18 16:57:07' && has(txt['back-from-drawer-list'], '共 22 个会话') && !has(txt['back-from-drawer-list'], '离开 DSH？') && !has(txt['back-from-drawer-list'], '继续使用') && !has(txt['back-from-drawer-list'], '设置与关于') && has(txt['back-from-drawer-list'], '刷新于 12-18 16:55 · 28 ms'));
  const d1 = diffLines(txt['back-from-drawer-list'], txt['check-back-to-list']);
  check('back-from-drawer-list and check-back-to-list differ only in Generated line (same list content and same 16:55·28ms refresh -> no refetch on drawer close or check back)', d1.onlyA.length === 1 && d1.onlyB.length === 1 && /Generated/.test(d1.onlyA[0]) && /Generated/.test(d1.onlyB[0]), JSON.stringify(d1));
  check('back-from-history-list: list with 22 sessions, no leave dialog, refresh re-fetched to 16:57·25ms', gn['back-from-history-list'] === '2026-12-18 16:57:12' && has(txt['back-from-history-list'], '共 22 个会话') && !has(txt['back-from-history-list'], '离开 DSH？') && !has(txt['back-from-history-list'], '继续使用') && has(txt['back-from-history-list'], '刷新于 12-18 16:57 · 25 ms'));
  const d2 = diffLines(txt['back-from-drawer-list'], txt['back-from-history-list']);
  check('back-from-history-list differs from drawer-list only in Generated + refresh line (source backToList() reloads list)', d2.onlyA.length === 2 && d2.onlyB.length === 2 && d2.onlyA.some((l) => /Generated/.test(l)) && d2.onlyA.some((l) => /刷新于/.test(l)) && d2.onlyB.some((l) => /Generated/.test(l)) && d2.onlyB.some((l) => /刷新于/.test(l)), JSON.stringify(d2));
  check('back-from-list-leave-dialog: shows 离开 DSH？ + 继续使用 + 22-session list behind; Generated 16:57:14 (after other back tests)', has(txt['back-from-list-leave-dialog'], '离开 DSH？') && has(txt['back-from-list-leave-dialog'], '继续使用') && has(txt['back-from-list-leave-dialog'], '共 22 个会话') && gn['back-from-list-leave-dialog'] === '2026-12-18 16:57:14');
  facts.leaveDialogContinueEvidence = 'no dump/screenshot after tapping 继续使用 found in P1-02/ui or screenshots';
  check('no post-继续使用 dump/screenshot exists (claim of tapping it is not independently evidenced)', !fs.readdirSync(path.join(DIR, 'ui')).some((f) => /continue|stay|使用/.test(f)) && !fs.readdirSync(path.join(DIR, 'screenshots')).some((f) => /continue|stay|leave|dialog/.test(f)));
  findings.push({ id: 'P1-02-EVID-02', severity: 'LOW (evidence wording)', title: 'README §2.1 says "随后点「继续使用」留在工作台" but no dump/screenshot after that tap exists; only the dialog dump is evidenced', evidence: 'P1-02/ui has only back-from-list-leave-dialog.txt; screenshots 01-07 have no leave dialog/post-continue capture' });
  const kbDump = txt['keyboard-enter-check'];
  check('keyboard-enter-check: check screen (原生数据链路自检 + 原生链路已连通), no list; same bytes as P1-01 keyboard dump; precedes check-back-to-list', has(kbDump, '原生数据链路自检') && has(kbDump, '原生链路已连通') && !has(kbDump, '共 22 个会话') && sha(path.join(DIR, 'ui/keyboard-enter-check.txt')) === sha(path.join(DIR1, 'ui/keyboard-enter-activates-check.txt')) && gn['keyboard-enter-check'] === '2026-12-18 16:55:45' && gn['check-back-to-list'] === '2026-12-18 16:56:00');
  check('check-back-to-list: list 22 sessions, no leave dialog, refresh unchanged 16:55·28ms', has(txt['check-back-to-list'], '共 22 个会话') && !has(txt['check-back-to-list'], '离开 DSH？') && has(txt['check-back-to-list'], '刷新于 12-18 16:55 · 28 ms'));

  // widefold open geometry
  const wo = nd['widefold-open-940vp'], wu = nd['widefold-unfolded-940vp'], wf = nd['widefold-folded-460vp'];
  const refreshStr = '刷新于 12-18 16:52 · 22 ms';
  check('widefold open/folded/unfolded all show the same fetch: 22 sessions + 刷新于 12-18 16:52 · 22 ms', ['widefold-open-940vp', 'widefold-folded-460vp', 'widefold-unfolded-940vp'].every((n) => txt[n].includes(refreshStr) && txt[n].includes('共 22 个会话')));
  const d3 = diffLines(txt['widefold-open-940vp'], txt['widefold-unfolded-940vp']);
  check('widefold-open vs widefold-unfolded differ only in Generated timestamp (identical layout/content after re-open, same fetch)', d3.onlyA.length === 1 && d3.onlyB.length === 1 && /Generated/.test(d3.onlyA[0]) && /Generated/.test(d3.onlyB[0]), JSON.stringify(d3));
  check('widefold open: brand/sidebar present; fixed content starts left 773px, Scroll width 1811px; 280vp sidebar / ~281vp start / 658.5vp content at 2.75x', has(txt['widefold-open-940vp'], 'DSH Remote') && nodeById(wo, 25) && nodeById(wo, 25).left === 149 && nodeById(wo, 73) && nodeById(wo, 73).left === 773 && nodeById(wo, 73).width === 1811 && Math.abs(770 / 2.75 - 280) < 0.01 && Math.abs(773 / 2.75 - 281.09) < 0.02 && Math.abs(1811 / 2.75 - 658.55) < 0.02);
  check('widefold open: only 2 topbar buttons (refresh/settings) at right; no menu button (fixed sidebar), no new/tool', wo.filter((n) => n.label === 'Button Button' && n.top < 264).length === 2 && wo.filter((n) => n.label === 'Button Button' && n.top < 264).every((b) => b.left >= 2300));
  const sidebarLabels = ['会话', '链路自检', '实时流自检', '会话运行自检', '恢复与注入自检', '设置与关于', '离开工作台'];
  check('widefold open: 7 sidebar nav labels and P0 entries visible; read-only footer visible', sidebarLabels.every((l) => wo.some((n) => n.label === 'Text ' + l)) && has(txt['widefold-open-940vp'], '只读预览 · 原生写入在 P2 接入'));
  check('widefold open: right rail is absent (no 工具入口将在 P3 接入 / 右栏 labels) -> ShellRightRail not rendered at 940', !has(txt['widefold-open-940vp'], '工具入口将在 P3 接入') && !has(txt['widefold-open-940vp'], '只读历史 · session/events'));
  check('widefold folded: no sidebar/brand/设置与关于; menu button at left 11px (48vp), header text left 44px=16vp gutter', !has(txt['widefold-folded-460vp'], 'DSH Remote') && !has(txt['widefold-folded-460vp'], '设置与关于') && nodeById(wf, 10) && nodeById(wf, 10).left === 11 && nodeById(wf, 10).width === 132 && nodeById(wf, 10).height === 132 && nodeById(wf, 27) && nodeById(wf, 27).left === 44 && Math.abs(44 / 2.75 - 16) < 0.01);
  check('widefold folded: 22 sessions listed and first 4 card titles present; no right rail', ['线性一致性定义与示例', '指定确认码回复请求', '验证固定回复指令', '指定回复验证请求'].every((s) => has(txt['widefold-folded-460vp'], s)) && !has(txt['widefold-folded-460vp'], '工具入口将在 P3 接入'));

  // **overlap finding at 940x665**
  const b55 = nodeById(wo, 55), b61 = nodeById(wo, 61), t58 = nodeById(wo, 58), t64 = nodeById(wo, 64);
  const b55u = nodeById(wu, 55), b61u = nodeById(wu, 61), t58u = nodeById(wu, 58), t64u = nodeById(wu, 64);
  const btnI = inter(rect(b55), rect(b61)), txtI = inter(rect(t58), rect(t64));
  const btnIu = inter(rect(b55u), rect(b61u)), txtIu = inter(rect(t58u), rect(t64u));
  facts.sidebarOverlap = {
    viewport: 'widefold 940×665vp (2584×1828 px @2.75x)',
    p0RecoveryButton55: rect(b55), settingsButton61: rect(b61), buttonOverlapPx: btnI,
    p0RecoveryText58: rect(t58), settingsText64: rect(t64), textOverlapPx: txtI,
    unfoldedSame: { buttonOverlapPx: btnIu, textOverlapPx: txtIu },
    visual: 'screenshots/05 & 07 show 恢复与注入自检 overprinted by 设置与关于 on the fixed sidebar',
  };
  check('940×665 sidebar overlap: P0 恢复与注入自检 button (id55 top1416 h132) overlapped by 设置与关于 button (id61 top1398 h132) by 114px height (same left/width)', b55 && b61 && b55.top === 1416 && b61.top === 1398 && b55.left === 33 && b61.left === 33 && b55.width === 704 && b61.width === 704 && b55.height === 132 && b61.height === 132 && btnI.h === 114 && btnI.w === 704, JSON.stringify(btnI));
  check('940×665 sidebar overlap: text 恢复与注入自检 (top1459) overlapped by 设置与关于 (top1441) by 30px height (same x-range 149..705)', t58 && t64 && t58.top === 1459 && t64.top === 1441 && t58.left === 149 && t64.left === 149 && t58.width === 556 && t64.width === 556 && txtI.h === 30 && txtI.w === 556, JSON.stringify(txtI));
  check('same 114px/30px overlap exists in widefold-unfolded dump (after re-open), so it is not a one-frame glitch', btnIu.h === 114 && txtIu.h === 30);
  check('README claims 744/665vp all visible; contradiction with red geometry + screenshot 05/07', has(docReadme, '744/665vp 全部可见'));
  findings.push({ id: 'P1-02-MUST-01', severity: 'HIGH/MEDIUM (UI defect + README contradiction)', title: '940×665vp fixed sidebar overlaps: 设置与关于 button covers 恢复与注入自检 P0 entry (button overlap 114px height, label overprint 30px); README says 744/665vp all visible', evidence: 'widefold-open/unfolded dump id55 [top1416 left33 w704 h132] vs id61 [top1398 left33 w704 h132]; text id58 top1459 h48 vs id64 top1441 h48; visual garble in screenshots/05 and 07; phone 440×744 drawer (screenshots 02/07) visually fits' });
  check('P1-02 screenshots 05 and 07 are byte-identical (same capture, not independent before/after)', sha(path.join(DIR, 'screenshots/05-widefold-940vp-fixed-sidebar.jpeg')) === sha(path.join(DIR, 'screenshots/07-widefold-940vp-unfolded-same-fetch.jpeg')));
  findings.push({ id: 'P1-02-EVID-01', severity: 'LOW (evidence reuse)', title: 'screenshot 07 ("unfolded") is byte-identical to 05; only the later Generated timestamp in widefold-unfolded-940vp.txt independently shows the unfolded state', evidence: 'sha256 9307c320… for 05 and 07; dumps open 16:56:08 vs unfolded 16:56:19 differ only in Generated, same fetch 16:52·22ms' });

  // screenshots / dimensions
  const shotDims = {};
  for (const f of fs.readdirSync(path.join(DIR, 'screenshots'))) if (/\.jpe?g$/i.test(f)) shotDims[f] = { sha256: sha(path.join(DIR, 'screenshots', f)), ...jpegSize(path.join(DIR, 'screenshots', f)) };
  facts.screenshots = shotDims;
  const dimOf = (f) => shotDims[f];
  check('phone screenshots 01-04 are 1320×2232 = 440×744vp @3x', ['01-phone-440vp-single-light.jpeg', '02-phone-440vp-drawer-light.jpeg', '03-phone-440vp-history-light.jpeg', '04-phone-440vp-single-dark.jpeg'].every((f) => dimOf(f) && dimOf(f).width === 1320 && dimOf(f).height === 2232));
  check('widefold screenshots 05/07 are 2584×1828 = 939.6×664.7vp @2.75x (README 940×665)', dimOf('05-widefold-940vp-fixed-sidebar.jpeg').width === 2584 && dimOf('05-widefold-940vp-fixed-sidebar.jpeg').height === 1828 && dimOf('07-widefold-940vp-unfolded-same-fetch.jpeg').width === 2584 && Math.abs(2584 / 2.75 - 939.64) < 0.05 && Math.abs(1828 / 2.75 - 664.73) < 0.05);
  check('widefold folded screenshot 06 is 1264×1848 = 459.6×672vp @2.75x (README 460×672)', dimOf('06-widefold-460vp-single-drawer.jpeg').width === 1264 && dimOf('06-widefold-460vp-single-drawer.jpeg').height === 1848 && Math.abs(1264 / 2.75 - 459.64) < 0.05 && Math.abs(1848 / 2.75 - 672) < 0.01);
  const devFacts = fs.readFileSync(path.join(DIR1, 'red-audit/device-facts.txt'), 'utf8');
  check('phone display facts independently read: Virtual 440×744, Density 3, physical 1320×2232', devFacts.includes('VirtualWidth:                 440') && devFacts.includes('VirtualHeight:                744') && devFacts.includes('Density:                      3') && devFacts.includes('Width:                        1320') && devFacts.includes('Height:                       2232'));
  facts.widefoldDensityNote = 'dsh_p1_widefold stopped; density 2.75x (440dpi) is from README/env, not queried in this round; screenshot px + dump coordinates are consistent with 2.75x';

  // duplicate evidence map across P1 dirs
  const allEv = [];
  for (const d of [DIR1, DIR]) for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isFile()) allEv.push(path.join(d, e.name));
    else if (e.isDirectory() && e.name !== 'red-audit') for (const x of fs.readdirSync(path.join(d, e.name))) { const p = path.join(d, e.name, x); if (fs.statSync(p).isFile()) allEv.push(p); }
  }
  const groups = new Map();
  for (const f of allEv) { const h = sha(f); if (!groups.has(h)) groups.set(h, []); groups.get(h).push(path.relative(ROOT, f).replace(/\\/g, '/')); }
  facts.duplicateGroups = [...groups.values()].filter((g) => g.length > 1);
  check('exactly 8 duplicate evidence groups across P1 dirs (4 shared metadata/dump + 4 screenshot groups)', facts.duplicateGroups.length === 8, JSON.stringify(facts.duplicateGroups));
  check('P1-01 01/04 == P1-02 01/04 and P1-01 03 == P1-01 05 and P1-02 05 == P1-02 07 (byte-identical groups)', facts.duplicateGroups.some((g) => g.some((x) => /P1-01\/screenshots\/01/.test(x)) && g.some((x) => /P1-02\/screenshots\/01/.test(x))) && facts.duplicateGroups.some((g) => g.some((x) => /P1-01\/screenshots\/04/.test(x)) && g.some((x) => /P1-02\/screenshots\/04/.test(x))) && facts.duplicateGroups.some((g) => g.some((x) => /P1-01\/screenshots\/03/.test(x)) && g.some((x) => /P1-01\/screenshots\/05/.test(x))) && facts.duplicateGroups.some((g) => g.some((x) => /P1-02\/screenshots\/05/.test(x)) && g.some((x) => /P1-02\/screenshots\/07/.test(x))));

  // --- 5. source-level P1-02 checks ------------------------------------------
  const page = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'), 'utf8');
  const index = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/pages/Index.ets'), 'utf8');
  const backCtl = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/workspace/NativeBackController.ets'), 'utf8');
  check('NativeBackController setHandler/handleBack present; page registers in aboutToAppear and clears in aboutToDisappear', backCtl.includes('setHandler(') && backCtl.includes('handleBack(') && page.includes('this.backController.setHandler(() => this.handleNativeBack())') && page.includes('this.backController.setHandler(null)'));
  check('Index.onBackPress checks help -> settings -> pairing -> workspace native handler -> leave confirmation', /onBackPress\(\)[\s\S]{0,220}if \(this\.showHelp\)[\s\S]{0,120}if \(this\.showSettings\)[\s\S]{0,200}if \(this\.stage === 'pairing'\)[\s\S]{0,400}if \(this\.stage === 'workspace'\)[\s\S]{0,220}WORKSPACE_MODE_NATIVE && this\.nativeBack\.handleBack\(\)[\s\S]{0,80}this\.handleWorkspaceBack\(\)/.test(index));
  check('Index passes same NativeBackController into NativeWorkspacePage', index.includes('backController: this.nativeBack'));
  const hnbAt = page.indexOf('private handleNativeBack()');
  const hnb = page.slice(hnbAt, page.indexOf('private onShellAreaChange', hnbAt));
  const order = { showRecovery: hnb.indexOf('if (this.showRecovery)'), showRun: hnb.indexOf('if (this.showRun)'), showStream: hnb.indexOf('if (this.showStream)'), drawerOpen: hnb.indexOf('if (this.drawerOpen)'), history: hnb.indexOf("if (this.screen === 'history')"), check: hnb.indexOf("if (this.screen === 'check')"), returnFalse: hnb.indexOf('return false') };
  facts.backOrderIndex = order;
  check('handleNativeBack order: P0 overlays (recovery/run/stream) -> drawer -> history -> check -> false(leave confirmation)', order.showRecovery > -1 && order.showRecovery < order.showRun && order.showRun < order.showStream && order.showStream < order.drawerOpen && order.drawerOpen < order.history && order.history < order.check && order.check < order.returnFalse, JSON.stringify(order));
  const spec = fs.readFileSync(path.join(ROOT, 'docs/native-workspace.md'), 'utf8');
  check('spec text says 返回顺序：系统输入法/弹层 → 详情 → 覆盖栏 → 离开确认; code closes drawer before history', spec.includes('返回顺序：系统输入法/弹层 → 详情 → 覆盖栏 → 离开确认') && order.drawerOpen < order.history);
  findings.push({ id: 'P1-02-SPEC-01', severity: 'MEDIUM (spec deviation/decision)', title: 'handleNativeBack closes the overlay drawer before history detail (drawer -> history -> check), while workspace.md §5 literally lists 详情 -> 覆盖栏; combined "drawer open on history + Back" path untested and not disclosed in README', evidence: 'NativeWorkspacePage.ets handleNativeBack: showRecovery/showRun/showStream -> drawerOpen -> screen===history -> screen===check -> false; README §2.1 only tests drawer-on-list and history-without-drawer. Topmost-modal-first is defensible, but lead should align spec/code or explicitly accept & disclose.' });
  check('README only claims individual back paths (drawer on list; history; check; list leave) and does not document the combined drawer+history order', has(docReadme, '抽屉打开 → Back **只关闭抽屉**') && has(docReadme, '历史详情 → Back **回会话列表**'));
  const areaAt = page.indexOf('private onShellAreaChange(');
  const area = page.slice(areaAt, page.indexOf('/** Prefer the dedicated P0-05', areaAt));
  check('onShellAreaChange only updates shellWidth and closes stale drawer when new layout becomes fixed; no loadSessions/runProbe/SDK creation', area.includes('this.shellWidth = width;') && area.includes('this.drawerOpen = false;') && !/loadSessions|runProbe|new NativeSessionSdk|listToken/.test(area));
  check('onAreaChange is wired to the root Stack and calls onShellAreaChange', page.includes('.onAreaChange((oldValue: Area, newValue: Area) => {') && page.includes('this.onShellAreaChange(next);'));
  check('NativeSessionSdk is constructed exactly once (in aboutToAppear); shellWidth initial 440 and screen initial check', (page.match(/new NativeSessionSdk\(/g) || []).length === 1 && /@State shellWidth: number = 440;/.test(page) && /@State screen: string = 'check';/.test(page));
  check('drawer overlay only when drawerOpen && !shellFixed, and content Column gets .enabled(!drawerOpen); scrim has 关闭导航 label/focusable(false)/closeDrawer', page.includes('if (this.drawerOpen && !this.shellFixed())') && page.includes('.enabled(!this.drawerOpen)') && /backgroundColor\(\$r\('app\.color\.scrim'\)\)[\s\S]{0,180}accessibilityText\('关闭导航'\)[\s\S]{0,80}focusable\(false\)[\s\S]{0,80}this\.closeDrawer\(\)/.test(page));
  check('topbar labels/menu accessibility: 打开或关闭导航 / 刷新 / 设置与关于 / 关闭导航', page.includes("'打开或关闭导航'") && page.includes("'刷新'") && page.includes("'设置与关于'") && page.includes("'关闭导航'"));
  check('7 sidebar NavRow calls with a11y labels incl. 会话列表（只读）/原生数据链路自检/P0 entries', (page.match(/this\.NavRow\('/g) || []).length === 7 && page.includes("'会话列表（只读）'") && page.includes("'原生数据链路自检'") && page.includes("'实时流自检（P0-05）'") && page.includes("'原生最小会话自检（P0-06）'") && page.includes("'恢复与故障注入自检（P0-07）'"));
  const topAt = page.indexOf('ShellTopBar() {');
  const topBlock = page.slice(topAt, page.indexOf('@Builder\n  ComposerBar()', topAt));
  check('ShellTopBar has only menu/refresh/settings icon buttons; no 新建/工具 entries; fixed mode replaces menu with brand_mark', !/新建|工具/.test(topBlock) && topBlock.includes("'打开或关闭导航'") && topBlock.includes("'刷新'") && topBlock.includes("'设置与关于'") && topBlock.includes('app.media.brand_mark'));
  check('ComposerBar is a read-only placeholder: no TextInput/TextArea/Input in page; placeholder string + minHeight TOUCH.primary + lock icon', !/TextInput|TextArea|\bInput\(/.test(page) && page.includes("只读预览：原生发送与停止将在 P2 接入") && page.includes('constraintSize({ minHeight: TOUCH.primary })'));
  check('ShellRightRail exists, is width SHELL.rightRailWidth, guarded by showRightRail in build; never rendered at <1200', page.includes('ShellRightRail() {') && page.includes('if (this.shellLayout().showRightRail)') && page.includes('.width(SHELL.rightRailWidth)'));
  check('backToList increments history token, sets screen=list and calls loadSessions; showScreen(list) only loads when !listLoaded', /private backToList\(\): void \{[\s\S]{0,260}this\.screen = 'list';[\s\S]{0,40}this\.loadSessions\(\);/.test(page) && /private showScreen\(next: string\): void \{[\s\S]{0,220}if \(next === 'list' && !this\.listLoaded && !this\.listLoading\)[\s\S]{0,60}this\.loadSessions\(\);/.test(page));
  check('P1-02 feat diff adds no write RPC in NativeWorkspacePage (grep added lines for session/prompt|cancel|create)', !/^\+.*(session\/prompt|session\/cancel|session\/create)/m.test(git('diff', parent + '..' + feat, '--', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets')));
  check('P0 existing overlays still invoked: openStreamProbe/openSessionRun/openRecoveryProbe + showStream/showRun/showRecovery rendered', ['openStreamProbe', 'openSessionRun', 'openRecoveryProbe', 'showStream', 'showRun', 'showRecovery'].every((k) => page.includes(k)));

  // --- 6. README scope findings ---------------------------------------------
  check('README discloses: >=1200/600-839 not device-tested, right rail never shown, input placeholder/keyboard avoidance P2-04, TalkBack/large font/rotation untested, P0 overlay system Back code-only', has(docReadme, '≥1200vp 三栏与 600–839vp overlay 未在设备/模拟器实测') && has(docReadme, 'ShellRightRail` 从未在实际屏宽显示') && has(docReadme, '输入区是只读占位') && has(docReadme, '系统大字体/应用大字体、读屏朗读未测') && has(docReadme, '旋转/横屏未测') && has(docReadme, '三个 P0 overlay 的系统 Back 仅代码路径、未实测'));
  findings.push({ id: 'P1-02-GAP-01', severity: 'MEDIUM (acceptance gap, disclosed)', title: 'Required breakpoints 600–839 overlay and >=1200 three-pane are only unit-tested, not device-rendered; ShellRightRail never appeared on screen; only 440/460 single + 940 fixed were visually verified', evidence: 'README §4.1 and §2.2; design.test.ts assertions only; no tablet/2-in-1/window >=1200 in dumps/screens' });
  findings.push({ id: 'P1-02-GAP-02', severity: 'MEDIUM (requirement not implemented, disclosed)', title: 'Bottom input area is a read-only placeholder; no editable composer and no keyboard avoidance (README assigns to P2-04) - workspace.md §5 says 底部输入区避让键盘', evidence: 'NativeWorkspacePage ComposerBar lines 1641-1665; no TextInput in page; screenshot 03 shows placeholder; README §2.4/§4.2' });
  findings.push({ id: 'P1-02-GAP-03', severity: 'LOW (untested, disclosed)', title: 'TalkBack, system/app large fonts, real rotation/landscape, P0 overlay system Back, and P0 old-page re-audit untested; P0 old self-check pages remain old style', evidence: 'README §4.5-§4.7' });
  findings.push({ id: 'P1-02-OBS-01', severity: 'INFO (behavior, not a bug)', title: 'Returning from history refetches session/list (16:55·28ms -> 16:57·25ms) because backToList() calls loadSessions(); check->list and drawer close do not refetch. Window fold/unfold preserves 16:52·22ms.', evidence: 'back-from-history-list vs back-from-drawer-list dump diff; source backToList()/showScreen()' });
  findings.push({ id: 'P1-02-OBS-02', severity: 'INFO (modal scope)', title: 'Only ShellMain is .enabled(false) while drawer is open; topbar menu/refresh/settings remain focusable (README Tab sequence explicitly goes refresh -> settings -> close -> nav). Modal isolation is partial by design.', evidence: 'NativeWorkspacePage.ets build lines 2120-2128; README §2.3/P1-01 §2.3' });

  facts.docFindings = findings;
  const ok = results.filter((r) => r.ok).length;
  const bad = results.filter((r) => !r.ok);
  for (const r of results) lines.push((r.ok ? 'ok   ' : 'FAIL ') + r.name + (r.detail !== null && !r.ok ? ' :: ' + r.detail : ''));
  lines.push('');
  lines.push('TOTAL: ' + results.length + ' checks; ' + ok + ' ok; ' + bad.length + ' FAIL');
  lines.push('DOC/EVIDENCE/SPEC FINDINGS (reported to lead):');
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
