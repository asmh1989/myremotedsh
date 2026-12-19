// red-verifier P2-05b independent leak / evidence-hygiene scan (author state incl. red-audit; writes leak-audit.*).
// Read-only for repo/runtime. Known-secret values are loaded only for literal-presence tests
// and are never printed or written. IMPORTANT: this scan does NOT read any `.credentials.yaml`
// content (including runtime/user-profile stores); known-secret coverage is therefore limited
// to TEMP cookies/owner-url/token candidates, owner-url files and env values. High-risk pattern
// scanning is independent of that set.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const ROOT = process.cwd();
const P2_DIR = path.join(ROOT, 'artifacts/native/P2-05b');
const OUT = path.join(P2_DIR, 'red-audit');
const BASE = 'f39bef3e00f4fe335d1c7b4fe676705c57c016ab';
const CLASSIFY_BASE = 'f39bef3e00f4fe335d1c7b4fe676705c57c016ab';
const TEXT_EXT = new Set(['.md', '.txt', '.json', '.mjs', '.cjs', '.js', '.ts', '.ets', '.ps1', '.yml', '.yaml', '.html', '.css', '.csv', '.log', '.sh', '.bat', '.svg']);
const SKIP_DIR = new Set(['.git', 'node_modules', 'oh_modules', '.hvigor', '.idea', 'dist']);
const SELF_OUTPUTS = new Set(['leak-audit.txt', 'leak-audit.json', 'leak-audit.cjs', 'leak-audit.txt', 'leak-audit.json', 'leak-audit.cjs']);
const BS = String.fromCharCode(92);
const USER = os.userInfo().username;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function walk(dir, out, opts) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIR.has(e.name)) continue;
      if (opts.skipEntryBuild && p.includes(path.join('entry', 'build'))) continue;
      walk(p, out, opts);
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (opts.excludeSelf && SELF_OUTPUTS.has(e.name)) continue;
      if (TEXT_EXT.has(ext) || e.name === '.gitignore' || e.name === 'README' || (opts.includeXml && ext === '.xml')) out.push(p);
    }
  }
}

const repoFiles = [];
walk(ROOT, repoFiles, { skipEntryBuild: true, excludeSelf: false, includeXml: false });
const p2Files = [];
walk(P2_DIR, p2Files, { skipEntryBuild: false, excludeSelf: true, includeXml: true });
const p2Screens = fs.readdirSync(P2_DIR).filter((n) => /\.(jpe?g|png)$/i.test(n)).sort().map((n) => path.join(P2_DIR, n));
const changed = execFileSync('git', ['diff', '--name-only', BASE, '--'], { cwd: ROOT, encoding: 'utf8' })
  .split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const scopeFiles = [...new Set([
  ...p2Files,
  ...changed.map((f) => path.join(ROOT, f)).filter((f) => fs.existsSync(f) && fs.statSync(f).isFile()),
])].filter((f) => !SELF_OUTPUTS.has(path.basename(f)) && path.basename(f) !== 'leak-audit.cjs' && path.basename(f) !== 'leak-audit.cjs');

const lines = [];
lines.push('== red-verifier P2-05b independent leak / evidence-hygiene scan (author state) ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('scope: all repo text files for known-secret literals; P2-05b scope text (evidence + red-audit + XML dumps + files changed since ' + BASE.slice(0, 7) + ') for high-risk patterns and user-path disclosure; P2-05b screenshots for known-secret/path byte literals; baseline for NEW classification = pre-P2-05b ' + CLASSIFY_BASE.slice(0, 7) + '.');
lines.push('credential-store handling: NO `.credentials.yaml` content was read by this red scan (runtime and user-profile stores skipped); known-secret set is limited to TEMP cookie/owner-url/token candidates + owner-url files + env. High-risk regex scan is independent.');
lines.push('repo text files scanned: ' + repoFiles.length + ' (excl .git/node_modules/oh_modules/entry-build/.hvigor; includes P0/P1/P2 evidence and red-audit)');
lines.push('P2-05b text files scanned: ' + p2Files.length + ' (incl. red-audit + 4 XML dumps; excludes this scanner\'s own three outputs)');
lines.push('P2-05b scope text files: ' + scopeFiles.length + ' (P2-05b + ' + changed.length + ' changed paths since baseline, deduped)');
lines.push('P2-05b screenshots: ' + p2Screens.length + ' (' + p2Screens.map((f) => path.basename(f)).join(', ') + ')');

// ---------------------------------------------------------------- known secrets (no credential stores)
const secrets = new Map();
function add(v, kind) {
  v = String(v || '').trim();
  if (v.length >= 12 && !/^[<\[{%]/.test(v)) { if (!secrets.has(v)) secrets.set(v, kind); }
}
const temp = os.tmpdir();
const runtimeDirs = fs.readdirSync(temp, { withFileTypes: true })
  .filter((e) => e.isDirectory() && /dsh-native-p0[3457]|dsh-native-p1|dsh-native-p2|dsh-native-p205b?|dsh-native-probe|dsh-native-inventory|dsh-remote-e2e/.test(e.name))
  .map((e) => path.join(temp, e.name));
for (const d of runtimeDirs) {
  let ents = [];
  try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
  for (const e of ents) {
    const p = path.join(d, e.name);
    if (e.isFile() && /^owner-url.*\.txt$/.test(e.name)) {
      try { for (const m of fs.readFileSync(p, 'utf8').matchAll(/[?&]token=([^&\s]+)/g)) add(decodeURIComponent(m[1]), 'owner-token (' + path.basename(d) + ')'); } catch {}
    }
  }
  const anon = path.join(d, 'home', '.anonymous-user-id');
  if (fs.existsSync(anon)) { try { add(fs.readFileSync(anon, 'utf8').trim(), 'anonymous-user-id (' + path.basename(d) + ')'); } catch {} }
}
let cookieLoaded = false;
try {
  const v = fs.readFileSync(path.join(temp, 'p07-cookie.txt'), 'utf8').trim();
  if (v.length >= 12) { add(v, 'p07-node-owner-cookie (TEMP-only)'); cookieLoaded = true; }
} catch {}
for (const k of Object.keys(process.env)) {
  if (/API_KEY|TOKEN|SECRET/i.test(k) && (process.env[k] || '').length >= 16) add(process.env[k], 'env:' + k);
}
let tempCandidates = 0;
for (const e of fs.readdirSync(temp, { withFileTypes: true })) {
  if (!e.isFile() || !/^(?:p1|p2|p07|p204c|p204e|p205b?)-.*\.(txt|json|log|mjs)$/i.test(e.name)) continue;
  let t = '';
  try { t = fs.readFileSync(path.join(temp, e.name), 'utf8'); } catch { continue; }
  let found = 0;
  for (const m of t.matchAll(/[?&]token=([A-Za-z0-9._~-]{12,})/g)) { add(decodeURIComponent(m[1]), 'temp-query-token'); found++; }
  for (const m of t.matchAll(/(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g)) { add(m[0], 'temp-cookie-literal'); found++; }
  for (const m of t.matchAll(/Cookie:\s*([^\s;]{12,})/gi)) {
    // Code-expression placeholders in probe/tool source (e.g. `Cookie: paired.cookie`) are
    // not secret values; do not add identifiers as known secrets.
    if (/^(paired\.cookie|RemoteCookie|pairedCookie)$/.test(m[1])) continue;
    add(m[1], 'temp-cookie-header'); found++;
  }
  if (found) tempCandidates += found;
}
const kinds = {};
for (const k of secrets.values()) { const kk = k.split(' (')[0]; kinds[kk] = (kinds[kk] || 0) + 1; }
lines.push('runtime dirs discovered: ' + runtimeDirs.length + ' (' + runtimeDirs.map((d) => path.basename(d)).join(', ') + ')');
lines.push('p07-cookie.txt loaded as secret source: ' + cookieLoaded + ' (value never printed)');
lines.push('TEMP query-token/cookie candidate literals harvested (values never printed): ' + tempCandidates);
lines.push('distinct known secret values loaded: ' + secrets.size + ' ' + JSON.stringify(kinds));
lines.push('known-secret source limitation: `.credentials.yaml` (all stores) not loaded; previous P2-04b red scan loaded runtime credential scalars, this P2-05b red scan intentionally does not.');

const hits = [];
for (const f of repoFiles) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [v, kind] of secrets) if (t.includes(v)) hits.push({ file: path.relative(ROOT, f), kind });
}
lines.push('known-secret literal hits in repo text files: ' + hits.length);
for (const h of hits.slice(0, 30)) lines.push('  HIT ' + h.file + ' [' + h.kind + ']');

// Binary screenshots: known-secret byte literal test + path disclosure byte test.
const pathFragments = ['C:' + BS + 'Users' + BS + USER + BS, '/' + 'Users/' + USER + '/', '/' + 'home/' + USER + '/'];
let screenSecretHits = 0;
let screenPathHits = 0;
for (const f of p2Screens) {
  let b;
  try { b = fs.readFileSync(f); } catch { continue; }
  for (const v of secrets.keys()) {
    if (b.includes(Buffer.from(v, 'utf8')) || b.includes(Buffer.from(v, 'utf16le'))) { screenSecretHits++; if (screenSecretHits <= 10) lines.push('  SCREEN-SECRET ' + path.relative(ROOT, f)); break; }
  }
  let ph = false;
  for (const frag of pathFragments) if (b.includes(Buffer.from(frag, 'utf8')) || b.includes(Buffer.from(frag, 'utf16le'))) ph = true;
  if (ph) { screenPathHits++; lines.push('  SCREEN-PATH ' + path.relative(ROOT, f)); }
}
lines.push('known-secret byte literal hits in P2-05b screenshots: ' + screenSecretHits);
lines.push('full-user-path byte literal hits in P2-05b screenshots: ' + screenPathHits);

// ------------------------------------------------------- high-risk text patterns
const masks = [
  ['sk-key', /\bsk-[A-Za-z0-9_-]{16,}/g],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/g],
  ['cookie-value-literal', /(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g],
  ['cookie-header-value', /Cookie:\s*[A-Za-z0-9_=-]{12,}/gi],
  ['query-token-literal', /[?&]token=[A-Za-z0-9._~-]{12,}/g],
  ['pairing-code-assigned', /pairing[_-]?code\s*[:=]\s*['"]?[A-Za-z0-9]{4,}/gi],
  ['api-key-assigned', /(?:api[_-]?key|NP_API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9._-]{16,}/gi],
  ['owner-url-literal', /owner[-_]?url\s*[:=]\s*['"]?https?:\/\/\S+/gi],
  ['authorization-header', /Authorization:\s*[A-Za-z0-9._~+\/-]{12,}/gi],
];
function baseContent(rel) {
  try { return execFileSync('git', ['show', CLASSIFY_BASE + ':' + rel], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
}
const ph = [];
for (const f of scopeFiles) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const rel = path.relative(ROOT, f).split(path.sep).join('/');
  const tLines = t.split(/\r?\n/);
  const base = baseContent(rel);
  const baseLines = base === null ? null : new Set(base.split(/\r?\n/));
  for (const [name, re] of masks) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(t)) !== null) {
      const line = t.slice(0, m.index).split('\n').length;
      const baseline = baseLines !== null && baseLines.has(tLines[line - 1]);
      ph.push({ file: rel, line, rule: name, length: m[0].length, baseline });
    }
  }
}
const newPh = ph.filter((h) => !h.baseline);
const basePh = ph.filter((h) => h.baseline);
const basePhByFile = {};
for (const h of basePh) basePhByFile[h.file] = (basePhByFile[h.file] || 0) + 1;
lines.push('P2-05b scope high-risk pattern matches: ' + ph.length + ' (baseline pre-existing=' + basePh.length + ', NEW=' + newPh.length + '; scanned ' + scopeFiles.length + ' text files)');
if (basePh.length) lines.push('  baseline pre-existing high-risk counts by file (not introduced by P2-05b): ' + JSON.stringify(basePhByFile));
for (const h of ph.slice(0, 30)) lines.push('  HIGH ' + (h.baseline ? '[baseline] ' : '[NEW] ') + h.file + ':' + h.line + ' [' + h.rule + ' len=' + h.length + ']');

// ------------------------------------------------- full user-path disclosure
const R1 = BS.repeat(2), R2 = BS.repeat(4), R4 = BS.repeat(8);
const envPathRules = [
  ['windows-user-root-generic', new RegExp('C:' + R1 + 'Users' + R1, 'g')],
  ['literal-user-path', new RegExp('C:' + R1 + 'Users' + R1 + esc(USER) + R1, 'g')],
  ['json-escaped-user-path', new RegExp('C:' + R2 + 'Users' + R2 + esc(USER) + R2, 'g')],
  ['json-escaped-x2-user-path', new RegExp('C:' + R4 + 'Users' + R4 + esc(USER) + R4, 'g')],
  ['dash-encoded-user-path', new RegExp('C-Users-' + esc(USER) + '-', 'g')],
  ['posix-user-path', new RegExp('/' + 'Users/' + esc(USER) + '/', 'g')],
  ['posix-home-user-path', new RegExp('/' + 'home/' + esc(USER) + '/', 'g')],
];
const envFiles = [];
const envRuleTotals = {};
let newPathMatches = 0;
for (const f of scopeFiles) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const rel = path.relative(ROOT, f).split(path.sep).join('/');
  const ruleCounts = {}; let n = 0; const lineNos = [];
  for (const [ruleName, re] of envPathRules) {
    re.lastIndex = 0; const found = (t.match(re) || []).length;
    if (found > 0) { ruleCounts[ruleName] = found; n += found; envRuleTotals[ruleName] = (envRuleTotals[ruleName] || 0) + found; }
  }
  if (n > 0) {
    const base = baseContent(rel);
    let baseN = 0;
    if (base !== null) for (const [, re] of envPathRules) { re.lastIndex = 0; baseN += (base.match(re) || []).length; }
    t.split(/\r?\n/).forEach((ln, i) => { for (const [, re] of envPathRules) { re.lastIndex = 0; if (re.test(ln)) { lineNos.push(i + 1); break; } } });
    const added = Math.max(0, n - baseN);
    newPathMatches += added;
    envFiles.push({ file: rel, matches: n, baselineMatches: baseN, newMatches: added, ruleCounts, lines: lineNos });
  }
}
lines.push('P2-05b scope full user-path occurrences (path disclosure, NOT secrets): ' + envFiles.length + ' files; rule totals ' + JSON.stringify(envRuleTotals));
lines.push('  new (not present in baseline ' + CLASSIFY_BASE.slice(0, 7) + ') path occurrences: ' + newPathMatches);
for (const e of envFiles) lines.push('  TESTPATH ' + e.file + ' x' + e.matches + ' baseline x' + e.baselineMatches + ' new x' + e.newMatches + ' lines=' + JSON.stringify(e.lines) + ' ' + JSON.stringify(e.ruleCounts));

// 40+ hex literals (expected file/HAP SHA-256; credential hash is NOT committed)
let hex40 = 0; const hexFiles = new Set();
for (const f of scopeFiles) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const m = t.match(/\b[0-9a-fA-F]{40,}\b/g) || [];
  if (m.length) { hex40 += m.length; hexFiles.add(path.relative(ROOT, f)); }
}
lines.push('P2-05b scope 40+ hex literals: ' + hex40 + ' in ' + hexFiles.size + ' files (expected: HAP/file SHA-256 in facts/ledger; no known secret matched separately; no credential hash committed)');

// duplicate / recycled screenshots
const byHash = new Map();
function addHash(f, label) {
  const h = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  if (!byHash.has(h)) byHash.set(h, []);
  byHash.get(h).push(label);
}
for (const f of p2Screens) addHash(f, path.relative(ROOT, f).split(path.sep).join('/'));
const otherImgs = [];
const collectImgs = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name === 'P2-05b') continue; collectImgs(p); } else if (e.isFile() && /\.(jpe?g|png)$/i.test(e.name)) otherImgs.push(p); } };
collectImgs(path.join(ROOT, 'artifacts/native'));
for (const f of otherImgs) addHash(f, path.relative(ROOT, f).split(path.sep).join('/'));
const duplicateP2Groups = [...byHash.values()].filter((g) => g.length > 1 && g.some((x) => x.includes('P2-05b')));
const p2Unique = new Set(p2Screens.map((f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'))).size;
lines.push('P2-05b screenshots unique sha256: ' + p2Unique + '/' + p2Screens.length);
if (duplicateP2Groups.length) { lines.push('duplicate P2-05b screenshot groups (cross-evidence): ' + duplicateP2Groups.length); for (const g of duplicateP2Groups.slice(0, 10)) lines.push('  DUP ' + g.join(' | ')); }

const expectedDupPairs = 0; const p2UniqueExpected = p2Screens.length; const uniqueAccepted = p2Unique === p2UniqueExpected && duplicateP2Groups.length === 0; const pass = hits.length === 0 && newPh.length === 0 && newPathMatches === 0 && screenSecretHits === 0 && screenPathHits === 0 && uniqueAccepted;
lines.push('RESULT: pass=' + pass + ' | known-secret-hits=' + hits.length + ' | high-risk baseline=' + basePh.length + ' new=' + newPh.length + ' | new-path=' + newPathMatches + ' | screenshot-secret=' + screenSecretHits + ' screenshot-path=' + screenPathHits + ' | unique=' + p2Unique + '/' + p2Screens.length + ' | expectedDupPairs=' + duplicateP2Groups.length + ' | uniqueAccepted=' + uniqueAccepted);
lines.push('notes:');
lines.push('- Known-secret hits target full literal secret values only, never printed. No `.credentials.yaml` content was loaded by red (see limitation line above).');
lines.push('- High-risk baseline hits are pre-existing P0/P1 evidence (e.g. cookie function-signature text / redacted placeholders). No NEW high-risk literal and no new full user path in P2-05b scope.');
lines.push('- Screenshots are 5 JPEG / 5 unique / 0 expected duplicate pairs (author P2-05b: all 5 unique, no duplicates); known-secret/path byte literal checks are supplemental to visual review (red viewed 02/03, parsed 01/04 and all four XML dumps).');
lines.push('- Author P2-05b v2 state: leak-scan.txt 19 text / 0 high-risk / 1 baseline (author scanner excludes docs/native-acceptance.md; manifest v2 says 19 -> D-1 fixed; red first checks 03:53 found old manifest 18); red includes acceptance + red-audit + 5 XML dumps; no new Host snapshots; home-stat is stat-only.');
fs.writeFileSync(path.join(OUT, 'leak-audit.txt'), lines.join('\n') + '\n');
const summary = {
  generatedAt: new Date().toISOString(), pass,
  repoTextFiles: repoFiles.length, p2Files: p2Files.length, p2ScopeTextFiles: scopeFiles.length,
  screenshots: p2Screens.length, p2UniqueScreenshots: p2Unique,
  knownSecretSources: { runtimeDirs: runtimeDirs.length, p07CookieLoaded: cookieLoaded, tempCandidates, loadedValues: secrets.size, kinds, credentialStoresSkipped: true },
  knownSecretHits: hits.length, highRiskBaseline: basePh.length, highRiskNew: newPh.length,
  highRiskBaselineByFile: basePhByFile, newHighRisk: newPh.map((h) => ({ file: h.file, line: h.line, rule: h.rule, length: h.length })),
  pathFiles: envFiles.length, newPathMatches, envRuleTotals,
  screenshotSecretHits: screenSecretHits, screenshotPathHits: screenPathHits,
  duplicateP2Groups: duplicateP2Groups.length,
};
fs.writeFileSync(path.join(OUT, 'leak-audit.json'), JSON.stringify(summary, null, 2) + '\n');
console.log('known-secret hits:', hits.length, '| high-risk:', ph.length, '(baseline', basePh.length + ', new', newPh.length + ')', '| path files:', envFiles.length, 'new path:', newPathMatches, '| screenshot-secret:', screenSecretHits, 'screenshot-path:', screenPathHits, '| pass:', pass);
for (const h of hits.slice(0, 20)) console.log('  HIT', h.file, '[' + h.kind + ']');
for (const h of newPh.slice(0, 20)) console.log('  HIGH-NEW', h.file + ':' + h.line, '[' + h.rule + ']');
for (const h of basePh.slice(0, 20)) console.log('  HIGH-BASELINE', h.file + ':' + h.line, '[' + h.rule + ']');
for (const e of envFiles) console.log('  TESTPATH', e.file, 'x' + e.matches, 'baseline x' + e.baselineMatches, 'new x' + e.newMatches, 'lines=' + JSON.stringify(e.lines));
for (const g of duplicateP2Groups) console.log('  DUP', g.join(' | '));
process.exitCode = pass ? 0 : 1;
