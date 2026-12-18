// red-verifier: independent P1-02 ROUND-2 checks (fix commit 3ce864e + docs 900723a).
// Run from repo root: node artifacts/native/P1-02/red-audit/consistency-checks-round2.cjs
// Read-only except own red-audit outputs. Not the round-1 script (kept for audit trail).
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
function gen(text) { const m = (text.match(/Generated\*\*: ([^\n]+)/) || [])[1]; return m ? m.trim() : null; }
function diffLines(a, b) {
  const A = a.split(/\r?\n/), B = b.split(/\r?\n/);
  const sa = new Set(A), sb = new Set(B);
  return { onlyA: A.filter((x) => !sb.has(x)), onlyB: B.filter((x) => !sa.has(x)) };
}
function parseSidebar(text) {
  const lines = text.split(/\r?\n/);
  const nodes = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*-\s+(Button|Text)\s+(.*?)\s+\[id:(\d+)\]\s+\[top:\s*(\d+), left:\s*(\d+), width:\s*(\d+), height:\s*(\d+)\]/);
    if (!m) continue;
    if (+m[5] >= 770) continue;
    let label = m[2].trim();
    if (m[1] === 'Button') { const nm = (lines[i + 1] || '').match(/^\s*-\s+Text\s+(.*?)\s+\[id:/); if (nm) label = nm[1].trim(); }
    nodes.push({ kind: m[1], label, id: +m[3], top: +m[4], left: +m[5], width: +m[6], height: +m[7] });
  }
  const sc = text.match(/^- Scroll \[id:(\d+)\] \[top: (\d+), left: \d+, width: \d+, height: (\d+)\]/m);
  return { nodes, buttons: nodes.filter((n) => n.kind === 'Button'), texts: nodes.filter((n) => n.kind === 'Text'), scroll: sc ? { id: +sc[1], top: +sc[2], height: +sc[3], bottom: +sc[2] + +sc[3] } : null };
}
function inter(a, b) { return { x: Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left), y: Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) }; }

async function main() {
  const lines = [];
  lines.push('== red-verifier independent P1-02 ROUND-2 consistency / fix checks ==');
  lines.push('generatedAt: ' + new Date().toISOString());
  lines.push('scope: fix 3ce864e + docs 900723a, final HAP 596a7ace, 940/460 dumps/screenshots, Scroll/no-overlap/recovery click/back/combo/continue, 720/1024/1280 tests, dead-branch removal, lead decisions, remaining gaps');
  lines.push('');

  // --- 1. commit chain / worktree / HAP -------------------------------------
  const head = git('rev-parse', 'HEAD');
  const fix = git('rev-parse', '3ce864e');
  const docs = git('rev-parse', '900723a');
  const fixStat = git('show', '--shortstat', '--format=', '3ce864e');
  const trackedDirtyAll = git('status', '--porcelain').split('\n').filter((l) => l && !l.startsWith('?? '));
  // Our own red-owned ledger edit (docs/native-acceptance.md) is expected on rerun; nothing else may be tracked-dirty.
  const trackedDirty = trackedDirtyAll.filter((l) => l.trim() !== 'M docs/native-acceptance.md');
  facts.commits = { head, fix, docs, fixParent: git('rev-parse', '3ce864e^'), fixStat, trackedDirtyAll, trackedDirty };
  check('HEAD is 900723a464b5aec2d6b5cc8ae0cc5c23c245019b', head === '900723a464b5aec2d6b5cc8ae0cc5c23c245019b', head);
  check('fix 3ce864e parent 06b4b48; docs 900723a parent 3ce864e', facts.commits.fixParent === '06b4b48bbba1bc790156bc2b30f11e6d83f5ab4d' && git('rev-parse', '900723a^') === fix);
  check('fix commit is 72 files +3625/-745; docs 900723a 1 file +82/-3', /72 files changed, 3625 insertions\(\+\), 745 deletions\(-\)/.test(fixStat) && /1 file changed, 82 insertions\(\+\), 3 deletions\(-\)/.test(git('show', '--shortstat', '--format=', '900723a')));
  check('no tracked modifications outside red-owned docs/native-acceptance.md (untracked red-audit allowed)', trackedDirty.length === 0, JSON.stringify(trackedDirty));
  const hap = path.join(ROOT, 'app/entry/build/default/outputs/default/entry-default-unsigned.hap');
  const hs = fs.statSync(hap), hsha = sha(hap);
  facts.hap = { sha256: hsha, size: hs.size, mtime: hs.mtime.toISOString() };
  check('final HAP 596a7ace… / 2,725,156 B / 17:20:18.222 +08', hsha === '596a7ace516727fbb0a4451f0822c798022a67e64f2153607a421c083e4054b9' && hs.size === 2725156 && hs.mtime.getFullYear() === 2026 && hs.mtime.getMonth() === 11 && hs.mtime.getDate() === 18 && hs.mtime.getHours() === 17 && hs.mtime.getMinutes() === 20 && hs.mtime.getSeconds() === 18, hs.mtime.toISOString());
  const readme = fs.readFileSync(path.join(DIR, 'README.md'), 'utf8');
  const hapFacts = fs.readFileSync(path.join(DIR, 'hap-facts.txt'), 'utf8');
  check('README + hap-facts record final HAP sha/size/mtime', readme.includes(hsha) && readme.includes('2,725,156 B') && readme.includes('17:20:18.222') && hapFacts.includes(hsha) && hapFacts.includes('size_bytes: 2725156'));
  const authorBuild = fs.readFileSync(path.join(DIR, 'build.txt'), 'utf8');
  check('author build.txt BUILD SUCCESSFUL + 15 executed/18 up-to-date', authorBuild.includes('BUILD SUCCESSFUL') && authorBuild.includes('15 executed, 18 up-to-date'));
  const myBuild = fs.readFileSync(path.join(DIR1, 'red-audit/build-check-round2.txt'), 'utf8');
  check('red round-2 independent main-repo build exit 0, HAP unchanged, 15 executed/18 up-to-date, before/after sha 596a7ace', /^exit: 0$/m.test(myBuild) && myBuild.includes('HAP unchanged: True') && myBuild.includes('15 executed, 18 up-to-date') && myBuild.split('596A7ACE516727FBB0A4451F0822C798022A67E64F2153607A421C083E4054B9').length - 1 === 2);
  const myUnit = fs.readFileSync(path.join(DIR1, 'red-audit/unit-tests-round2.txt'), 'utf8');
  const myDesign = fs.readFileSync(path.join(DIR1, 'red-audit/design-tests-round2.txt'), 'utf8');
  check('round-2 tests: unit 71/71 pass, design 5/5 pass, 0 fail', /tests 71\b/.test(myUnit) && /pass 71\b/.test(myUnit) && /fail 0\b/.test(myUnit) && /tests 5\b/.test(myDesign) && /pass 5\b/.test(myDesign) && /fail 0\b/.test(myDesign));

  // --- 2. manifest / screenshots -------------------------------------------
  const manifest = fs.readFileSync(path.join(DIR, 'manifest.txt'), 'utf8').trim().split(/\r?\n/).filter(Boolean);
  let okM = 0; const badM = []; const listed = new Set();
  for (const line of manifest) {
    const m = line.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);
    if (!m) { badM.push('unparsable'); continue; }
    listed.add(m[3]); const f = path.join(DIR, m[3]);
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
  check('P1-02 round-2 manifest 28 entries all match; no unlisted evidence file', manifest.length === 28 && okM === 28 && badM.length === 0 && extras.length === 0, JSON.stringify({ n: manifest.length, ok: okM, bad: badM, extras }));
  const shotNames = ['01-phone-440vp-single-light.jpeg', '02-phone-440vp-drawer-dark.jpeg', '03-phone-440vp-history-light.jpeg', '04-phone-440vp-single-dark.jpeg', '05-widefold-940vp-fixed-sidebar.jpeg', '06-widefold-460vp-single-drawer.jpeg', '07-widefold-940vp-unfolded-same-fetch.jpeg', '08-phone-440vp-drawer-focus-after-scroll.jpeg', '09-widefold-940vp-recovery-reachable.jpeg'];
  const shots = {}; for (const f of shotNames) { const p = path.join(DIR, 'screenshots', f); shots[f] = fs.existsSync(p) ? { size: fs.statSync(p).size, sha256: sha(p), ...jpegSize(p) } : null; }
  facts.screenshots = shots;
  check('P1-02 has 9 expected screenshots; 6 phone 1320x2232, widefold 05/07/09 2584x1828, folded 06 1264x1848', Object.values(shots).every(Boolean) && ['01-phone-440vp-single-light.jpeg', '02-phone-440vp-drawer-dark.jpeg', '03-phone-440vp-history-light.jpeg', '04-phone-440vp-single-dark.jpeg', '08-phone-440vp-drawer-focus-after-scroll.jpeg'].every((f) => shots[f].width === 1320 && shots[f].height === 2232) && ['05-widefold-940vp-fixed-sidebar.jpeg', '07-widefold-940vp-unfolded-same-fetch.jpeg', '09-widefold-940vp-recovery-reachable.jpeg'].every((f) => shots[f].width === 2584 && shots[f].height === 1828) && shots['06-widefold-460vp-single-drawer.jpeg'].width === 1264 && shots['06-widefold-460vp-single-drawer.jpeg'].height === 1848);
  check('fixed 05 is no longer the old 249,924 B image; 07 is byte-identical to 05 and README discloses 同字节', shots['05-widefold-940vp-fixed-sidebar.jpeg'].sha256 === shots['07-widefold-940vp-unfolded-same-fetch.jpeg'].sha256 && shots['05-widefold-940vp-fixed-sidebar.jpeg'].sha256.startsWith('9eb49f2883c3') && readme.includes('与 05 同字节'));

  // --- 3. dumps / timestamps / geometry ------------------------------------
  const ui = path.join(DIR, 'ui');
  const d = {}; for (const f of ['widefold-open-940vp', 'widefold-folded-460vp', 'widefold-unfolded-940vp', 'widefold-recovery-click', 'widefold-back-list', 'combo-history-drawer-back', 'after-continue-list', 'phone-list', 'back-from-drawer-list', 'back-from-history-list', 'back-from-list-leave-dialog', 'check-back-to-list', 'keyboard-enter-check']) d[f] = fs.readFileSync(path.join(ui, f + '.txt'), 'utf8');
  const gens = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, gen(v)]));
  facts.generated = gens;
  check('dump timeline matches round-2 flow (open 17:20:24 → folded :35 → unfolded :41 → recovery click :44 → back :21:03; combo 17:22:16; phone list 17:23:30)', gens['widefold-open-940vp'] === '2026-12-18 17:20:24' && gens['widefold-folded-460vp'] === '2026-12-18 17:20:35' && gens['widefold-unfolded-940vp'] === '2026-12-18 17:20:41' && gens['widefold-recovery-click'] === '2026-12-18 17:20:44' && gens['widefold-back-list'] === '2026-12-18 17:21:03' && gens['combo-history-drawer-back'] === '2026-12-18 17:22:16' && gens['phone-list'] === '2026-12-18 17:23:30');

  const openS = parseSidebar(d['widefold-open-940vp']);
  const unfS = parseSidebar(d['widefold-unfolded-940vp']);
  const sb = openS.buttons.map((b) => b.label);
  facts.sidebar = { open: { buttons: sb, count: openS.buttons.length, texts: openS.texts.length, scroll: openS.scroll }, unfolded: { count: unfS.buttons.length, texts: unfS.texts.length, scroll: unfS.scroll } };
  check('sidebar open/unfolded: 7 Button + 15 Text + Scroll viewport [421,1752]', openS.buttons.length === 7 && openS.texts.length === 15 && unfS.buttons.length === 7 && unfS.texts.length === 15 && openS.scroll && openS.scroll.top === 421 && openS.scroll.height === 1331 && openS.scroll.bottom === 1752 && unfS.scroll && unfS.scroll.bottom === 1752);
  check('sidebar Button labels are the 7 expected items (8-item wording gone)', JSON.stringify(sb) === JSON.stringify(['会话', '链路自检', '实时流自检', '会话运行自检', '恢复与注入自检', '设置与关于', '离开工作台']));
  function overlapAudit(S) {
    const bb = [], tt = [], btBad = [];
    for (let i = 0; i < S.buttons.length; i++) for (let j = i + 1; j < S.buttons.length; j++) { const z = inter(S.buttons[i], S.buttons[j]); if (z.x > 0 && z.y > 0) bb.push([S.buttons[i].id, S.buttons[j].id, z.x, z.y]); }
    for (let i = 0; i < S.texts.length; i++) for (let j = i + 1; j < S.texts.length; j++) { const z = inter(S.texts[i], S.texts[j]); if (z.x > 0 && z.y > 0) tt.push([S.texts[i].id, S.texts[j].id, z.x, z.y]); }
    for (const b of S.buttons) for (const t of S.texts) {
      const z = inter(b, t); if (!(z.x > 0 && z.y > 0)) continue;
      const child = t.left >= b.left && t.left + t.width <= b.left + b.width && t.top >= b.top && t.top + t.height <= b.top + b.height;
      if (!child) btBad.push([b.id, t.id, z.x, z.y]);
    }
    return { bb, tt, btBad };
  }
  const oa = overlapAudit(openS), ua = overlapAudit(unfS);
  facts.overlaps = { open: oa, unfolded: ua };
  check('independent sidebar overlap audit: 0 button-button, 0 text-text, 0 button-vs-nonchild-text in both open and unfolded', oa.bb.length === 0 && oa.tt.length === 0 && oa.btBad.length === 0 && ua.bb.length === 0 && ua.tt.length === 0 && ua.btBad.length === 0, JSON.stringify({ open: oa, unfolded: ua }));
  const rec = openS.buttons.find((b) => b.label === '恢复与注入自检'), set = openS.buttons.find((b) => b.label === '设置与关于'), leave = openS.buttons.find((b) => b.label === '离开工作台');
  const scroll = openS.scroll;
  facts.geometry = { recovery: rec, settings: set, leave, scroll, gap: set.top - (rec.top + rec.height), settingsFullyInViewport: set.top >= scroll.top && set.top + set.height <= scroll.bottom, leaveFullyInViewport: leave.top >= scroll.top && leave.top + leave.height <= scroll.bottom };
  check('recovery 1416..1548 vs settings 1594..1726: 46px gap; old 114px overlap gone; settings top moved 1398→1594', rec.top === 1416 && rec.top + rec.height === 1548 && set.top === 1594 && set.top + set.height === 1726 && leave.top === 1743 && set.top - (rec.top + rec.height) === 46);
  check('scroll viewport [421,1752]: 设置与关于 fully visible initially; 离开工作台/脚注 not fully visible (scroll/Disclosure)', set.top + set.height <= scroll.bottom && leave.top + leave.height > scroll.bottom && leave.top === 1743);
  check('open vs unfolded dumps differ only in Generated (same layout/fetch, no new fetch)', JSON.stringify(diffLines(d['widefold-open-940vp'], d['widefold-unfolded-940vp'])) === JSON.stringify({ onlyA: ['- **Generated**: 2026-12-18 17:20:24'], onlyB: ['- **Generated**: 2026-12-18 17:20:41'] }));
  check('open/folded/unfolded all show 22 sessions and 刷新于 12-18 17:20 · 77 ms', ['widefold-open-940vp', 'widefold-folded-460vp', 'widefold-unfolded-940vp'].every((k) => /共 22 个会话/.test(d[k]) && d[k].includes('刷新于 12-18 17:20 · 77 ms')));
  check('open vs folded differs substantially (layout switched 940→460) while fetch stays same', diffLines(d['widefold-open-940vp'], d['widefold-folded-460vp']).onlyA.length > 50 && /- Scroll \[id:23\] \[top: 264, left: 0, width: 1264, height: 1507\]/.test(d['widefold-folded-460vp']));
  let leadCheckExit = 0; let leadCheckOut = '';
  try { leadCheckOut = execFileSync('node', [path.join(DIR, 'sidebar-overlap-check.cjs'), path.join(ui, 'widefold-open-940vp.txt'), path.join(ui, 'widefold-unfolded-940vp.txt')], { encoding: 'utf8' }); } catch (e) { leadCheckExit = e.status || 1; leadCheckOut = String(e.stdout || '') + String(e.stderr || ''); }
  check('author sidebar-overlap-check.cjs reruns exit 0: 0 overlaps and 46px gap', leadCheckExit === 0 && (leadCheckOut.match(/overlaps in sidebar: 0/g) || []).length === 2 && (leadCheckOut.match(/vertical gap: 46px/g) || []).length === 2, leadCheckOut.slice(0, 200));

  // --- 4. source fix -------------------------------------------------------
  const pageSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'), 'utf8');
  const sidebarBlock = (pageSrc.match(/ShellSidebar\(\) \{([\s\S]*?)\n  \}\n\n  @Builder\n  ShellTopBar\(\)/) || [])[1] || '';
  facts.sourceSidebar = { hasScroll: /Scroll\(\) \{/.test(sidebarBlock), hasLayoutWeight: /\.layoutWeight\(1\)/.test(sidebarBlock), hasScrollBarOff: /\.scrollBar\(BarState\.Off\)/.test(sidebarBlock), navRows: (sidebarBlock.match(/this\.NavRow\(/g) || []).length };
  check('ShellSidebar source: single Scroll wraps 工作台/P0/设置/离开/脚注; brand row fixed outside; layoutWeight(1)+scrollBar Off; 7 NavRow', facts.sourceSidebar.hasScroll && facts.sourceSidebar.hasLayoutWeight && facts.sourceSidebar.hasScrollBarOff && facts.sourceSidebar.navRows === 7 && /DSH Remote[\s\S]*?Divider\(\)[\s\S]*?Scroll\(\) \{[\s\S]*?设置与关于[\s\S]*?离开工作台[\s\S]*?只读预览 · 原生写入在 P2 接入/.test(sidebarBlock));
  check('onShellAreaChange still only updates shellWidth/drawer (no loadSessions/new SDK); NativeSessionSdk has one constructor site', /private onShellAreaChange\(width: number\): void \{[\s\S]*?this\.shellWidth = width;[\s\S]*?\n  \}/.test(pageSrc) && (pageSrc.match(/new NativeSessionSdk\(/g) || []).length === 1 && !/onShellAreaChange\(width: number\): void \{[\s\S]{0,700}loadSessions/.test(pageSrc));
  const backBlock = (pageSrc.match(/private handleNativeBack\(\): boolean \{([\s\S]*?)\n  \}/) || [])[1] || '';
  const iDrawer = backBlock.indexOf('if (this.drawerOpen)'), iHist = backBlock.indexOf("screen === 'history'"), iCheck = backBlock.indexOf("screen === 'check'"), iRecovery = backBlock.indexOf('if (this.showRecovery)');
  check('handleNativeBack source order: P0 overlays → drawer → history → check → false (modal priority)', iRecovery >= 0 && iDrawer > iRecovery && iHist > iDrawer && iCheck > iHist && /return false;/.test(backBlock));
  check('composer is still read-only placeholder (no TextInput/TextArea/Input in page) and README discloses P2-04', !/\b(TextInput|TextArea)\s*\(/.test(pageSrc) && /只读预览：原生发送与停止将在 P2 接入/.test(pageSrc) && readme.includes('只读占位') && readme.includes('P2-04'));

  // --- 5. design.test / shell-layout fix -----------------------------------
  const layoutSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/core/design/shell-layout.ts'), 'utf8');
  const testSrc = fs.readFileSync(path.join(ROOT, 'tests/unit/design.test.ts'), 'utf8');
  const tested = [...new Set([...testSrc.matchAll(/resolveShellLayout\(([^)]+)\)/g)].map((m) => m[1].trim()))];
  facts.testedWidths = tested;
  check('design.test.ts now asserts 720, 1024, 1280 in addition to old widths (13 exprs incl bad loop)', ['720', '1024', '1280', '440', '360', '599', '600', '839', '840', '1199', '1200', '1600', 'bad'].every((w) => tested.includes(w)), JSON.stringify(tested));
  check('shell-layout.ts dead w>=1200 drop-right/overlay-fallback branches removed', !/showRightRail\s*=\s*false/.test(layoutSrc) && !/mode:\s*showRightRail\s*\?/.test(layoutSrc) && layoutSrc.includes('From 1200vp up both rails always fit'));
  const layout = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/design/shell-layout.ts')).href);
  const R = layout.resolveShellLayout;
  const table = {}; for (const w of [0, 360, 440, 460, 599, 600, 720, 839, 840, 940, 1024, 1199, 1200, 1280, 1600, 2560, 4000]) { const r = R(w); table[w] = { mode: r.mode, sidebar: r.sidebar, showRightRail: r.showRightRail, sidebarWidth: r.sidebarWidth, rightRailWidth: r.rightRailWidth, contentWidth: r.contentWidth }; }
  facts.layoutTable = table;
  check('resolveShellLayout round-2: 720 overlay(280,720); 1024 sidebar(744,no rail); 1200 three-pane(580,rail); 1280 three-pane(660,rail); 1600 three-pane(980,rail)', table[720].mode === 'overlay' && table[720].contentWidth === 720 && table[720].sidebarWidth === 280 && table[1024].mode === 'sidebar' && table[1024].contentWidth === 744 && table[1024].showRightRail === false && table[1200].mode === 'three-pane' && table[1200].contentWidth === 580 && table[1200].showRightRail === true && table[1280].contentWidth === 660 && table[1280].showRightRail === true && table[1600].contentWidth === 980 && table[1600].showRightRail === true);
  check('w>=1200: showRightRail always true and contentWidth>=580 for 1200..4000 (no unreachable fallback)', Array.from({ length: 57 }, (_, i) => 1200 + i * 50).every((w) => { const r = R(w); return r.mode === 'three-pane' && r.showRightRail === true && r.contentWidth >= 580; }));
  check('boundaries 599/600, 839/840, 1199/1200 switch modes correctly', R(599).mode === 'single' && R(600).mode === 'overlay' && R(839).mode === 'overlay' && R(840).mode === 'sidebar' && R(1199).mode === 'sidebar' && R(1200).mode === 'three-pane');

  // --- 6. Back / continue / recovery click / combo -------------------------
  check('after-continue-list 17:22:02 is list without leave dialog; only Generated differs from leave-dialog 17:21:59 apart from dialog nodes; same 17:21·22ms fetch', /共 22 个会话/.test(d['after-continue-list']) && !d['after-continue-list'].includes('离开 DSH？') && d['after-continue-list'].includes('刷新于 12-18 17:21 · 22 ms') && diffLines(d['back-from-list-leave-dialog'], d['after-continue-list']).onlyB.length === 1 && d['back-from-list-leave-dialog'].includes('离开 DSH？') && d['back-from-list-leave-dialog'].includes('继续使用'));
  check('phone-list vs back-from-drawer-list differ only Generated (drawer close does not refetch)', JSON.stringify(diffLines(d['phone-list'], d['back-from-drawer-list'])) === JSON.stringify({ onlyA: ['- **Generated**: 2026-12-18 17:23:30'], onlyB: ['- **Generated**: 2026-12-18 17:23:55'] }));
  check('back-from-history-list 17:24:00 refetches (17:23·23 vs drawer’s 17:23·24) and is list; matches backToList semantics', d['back-from-history-list'].includes('刷新于 12-18 17:23 · 23 ms') && d['back-from-drawer-list'].includes('刷新于 12-18 17:23 · 24 ms') && /共 22 个会话/.test(d['back-from-history-list']));
  check('combo-history-drawer-back: history page with ‹ 返回会话列表 and no drawer/dialog', d['combo-history-drawer-back'].includes('‹ 返回会话列表') && d['combo-history-drawer-back'].includes('线性一致性定义与示例') && !d['combo-history-drawer-back'].includes('离开 DSH？') && !d['combo-history-drawer-back'].includes('打开或关闭导航'));
  check('widefold recovery click: P0-07 title in dump at 17:20:44; back-list at 17:21:03 is 22-session list with same 17:20·77ms', d['widefold-recovery-click'].includes('恢复与故障注入自检（P0-07）') && d['widefold-back-list'].includes('共 22 个会话') && d['widefold-back-list'].includes('刷新于 12-18 17:20 · 77 ms'));
  check('keyboard-enter-check is 链路自检 page (原生数据链路自检) and byte-identical to P1-01 keyboard dump', d['keyboard-enter-check'].includes('原生数据链路自检') && sha(path.join(ui, 'keyboard-enter-check.txt')) === sha(path.join(DIR1, 'ui/keyboard-enter-activates-check.txt')));
  check('check-back-to-list 17:21:57 is list; back-from-drawer has no leave dialog', /共 22 个会话/.test(d['check-back-to-list']) && !d['back-from-drawer-list'].includes('离开 DSH？') && !d['back-from-history-list'].includes('离开 DSH？'));

  // --- 7. lead decisions / residual gaps / docs ----------------------------
  const capSrc = fs.readFileSync(path.join(ROOT, 'docs/native-capabilities.md'), 'utf8');
  const wsSrc = fs.readFileSync(path.join(ROOT, 'docs/native-workspace.md'), 'utf8');
  const p1Readme = fs.readFileSync(path.join(DIR1, 'README.md'), 'utf8');
  check('lead decisions recorded in README + capabilities + workspace: OPEN-41/42 exceptions, OPEN-43 modal priority, P2-04', readme.includes('OPEN-41 决定') && readme.includes('OPEN-42 决定') && readme.includes('P1-02-SPEC-01 决定') && readme.includes('模态覆盖优先') && capSrc.includes('接受为披露例外') && capSrc.includes('有意模态优先') && wsSrc.includes('有意模态优先') && wsSrc.includes('披露例外'));
  const rightRailVisible = Object.values(d).some((t) => t.includes('工具入口将在 P3 接入') || /ShellRightRail|右栏/.test(t));
  facts.gaps = { deviceWidths: ['440x744', '460x672', '940x665'], hasOverlayDeviceDump: false, hasThreePaneDeviceDump: false, rightRailVisible, composerReadOnly: true, specLiteralOrder: '详情→覆盖栏', actualOrder: '抽屉→历史详情' };
  check('OPEN-41 GAP remains true: no device dump at 600–839 or ≥1200, right rail never rendered (only 440/460/940 device dumps)', !rightRailVisible && !Object.values(d).some((t) => /width: 1600|width: 1200|three-pane/.test(t)));
  check('OPEN-42 GAP remains true: composer is placeholder only, no input/keyboard avoidance; README explicitly says not implemented/claimed', readme.includes('不是可编辑输入框') && readme.includes('未测软键盘避让') && !/\b(TextInput|TextArea)\s*\(/.test(pageSrc));
  check('P1-02 still cannot claim full pass: GAP-01/02 disclosures retained in README §4', readme.includes('不将 P1-02 宣称完整通过') && readme.includes('未设备实测') && readme.includes('P2-04'));

  // residual low docs/evidence findings
  findings.push({ id: 'P1-02-R2-LOW-01', severity: 'LOW (docs nits, non-blocking)', title: 'P1-02 README §3 table cites "screenshots/06/07/08" for focus-ring/Enter evidence, but its own 06/07 are widefold 460/940 images and its 08 is focus on 实时流自检 (not 链路自检); the 链路自检 focus ring is in P1-01/07. It also still says widefold "已停止" although lead restarted it for round-2 read-only fact check.', evidence: 'P1-02 README lines 14, 76, 102; own screenshots 06/07/08 vs P1-01 07; hidumper 5557 reports EXPAND now' });
  findings.push({ id: 'P1-02-R2-LOW-02', severity: 'LOW (evidence form, pre-state not captured)', title: 'combo-history-drawer-back and after-continue-list are post-action dumps only: they prove history-without-drawer / list-without-dialog and timestamps (17:22:16 / 17:22:02) plus the prior dialog dump (17:21:59), but there is no dump showing the drawer actually open on history before Back or a click trace for 继续使用; combined with source order and lead test sequence, acceptable as device-test evidence with an evidence-form caveat.', evidence: 'ui/combo-history-drawer-back.txt (history page only), ui/after-continue-list.txt vs ui/back-from-list-leave-dialog.txt, no pre-state combo screenshot/dump' });
  findings.push({ id: 'P1-02-R2-INFO-01', severity: 'INFO (timeline note)', title: 'Both emulators updateTime precede final HAP mtime: phone 17:20:15.662, widefold 17:20:14.740 vs HAP 17:20:18.222; explainable by identical-source incremental rebuild refreshing HAP mtime 2.5s after install; round-2 build from same tree produced same sha/size/mtime', evidence: 'uiautomator bm dump (read-only) updateTime 1797585615662 / 1797585614740; decoded 17:20:15.662 / 17:20:14.740; build-check-round2.txt' });
  findings.push({ id: 'P1-02-R2-LOW-03', severity: 'LOW (docs sync, non-blocking)', title: 'capabilities §8/workspace P1 note still say 二轮复核待回填 and READMEs title "待二轮复核"; P1-01 README §4 #7 says 设置与关于 below initial viewport although P1-02 dump/README show it fully visible (bottom 1726 <= viewport 1752). Lead to fix in round-2 docs commit.', evidence: 'docs/native-capabilities.md line 275; docs/native-workspace.md line 101; P1-01 README 78; P1-02 README 50/85; actual dump Scroll 421..1752' });
  facts.docs = { capabilitiesPending: /二轮复核待回填|待二轮复核/.test(capSrc), workspacePending: /二轮复核待/.test(wsSrc), readmePending: /待二轮复核/.test(readme), p1ReadmePending: /待二轮复核/.test(p1Readme) };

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
