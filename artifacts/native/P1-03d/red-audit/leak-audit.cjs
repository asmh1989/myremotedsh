// red-verifier P1-03d: independent leak / evidence-hygiene scan for the P1-03d
// read-only conversation-reader slice. Read-only with respect to the repository;
// known secret values are loaded only for literal-presence tests and are never
// printed or written. Outputs: leak-audit.txt / leak-audit.json.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const ROOT = process.cwd();
const P13_DIR = path.join(ROOT, 'artifacts/native/P1-03d');
const OUT = path.join(P13_DIR, 'red-audit');
const BASE = '3edf7916cb1a451005c6b4aa005cce7f160560bb';
const CLASSIFY_BASE = '3edf7916cb1a451005c6b4aa005cce7f160560bb';
const TEXT_EXT = new Set(['.md', '.txt', '.json', '.mjs', '.cjs', '.js', '.ts', '.ets', '.ps1', '.yml', '.yaml', '.html', '.css', '.csv', '.log', '.sh', '.bat', '.svg']);
const SKIP_DIR = new Set(['.git', 'node_modules', 'oh_modules', '.hvigor', '.idea', 'dist']);
const SELF_OUTPUTS = new Set(['leak-audit.txt', 'leak-audit.json']);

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
      if (TEXT_EXT.has(ext) || e.name === '.gitignore' || e.name === 'README') out.push(p);
    }
  }
}

const repoFiles = [];
walk(ROOT, repoFiles, { skipEntryBuild: true, excludeSelf: false });
const p13Files = [];
walk(P13_DIR, p13Files, { skipEntryBuild: false, excludeSelf: true });
const p13Screens = fs.readdirSync(P13_DIR)
  .filter((n) => /\.(jpe?g|png)$/i.test(n))
  .sort()
  .map((n) => path.join(P13_DIR, n));

// P1-03d scope text: every P1-03d evidence/red-audit text file plus every file
// changed since the P1 close-out baseline (feat + docs + our ledger).
const changed = execFileSync('git', ['diff', '--name-only', BASE, '--'], { cwd: ROOT, encoding: 'utf8' })
  .split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const scopeFiles = [...new Set([
  ...p13Files,
  ...changed.map((f) => path.join(ROOT, f)).filter((f) => fs.existsSync(f) && fs.statSync(f).isFile()),
])].filter((f) => !SELF_OUTPUTS.has(path.basename(f)));

const lines = [];
lines.push('== red-verifier P1-03d independent P1-03d leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('scope: all repo text files for known-secret literals; P2 scope text (P1-03d evidence+red-audit and files changed since ' + BASE.slice(0, 7) + ') for high-risk patterns and user-path disclosure; P1-03d screenshots for known-secret/path byte literals and visual review; baseline for NEW classification = pre-round2 HEAD ' + CLASSIFY_BASE.slice(0, 7) + ')');
lines.push('repo text files scanned: ' + repoFiles.length + ' (excl .git/node_modules/oh_modules/entry-build/.hvigor; includes P0/P1 evidence and red-audit)');
lines.push('P1-03d text files scanned: ' + p13Files.length + ' (incl. red-audit; excludes this scanner\'s own two outputs)');
lines.push('P2 scope text files: ' + scopeFiles.length + ' (P1-03d + ' + changed.length + ' changed paths since baseline, deduped)');
lines.push('P1-03d screenshots: ' + p13Screens.length + ' (' + p13Screens.map((f) => path.basename(f)).join(', ') + ')');

// ---------------------------------------------------------------- known secrets
const secrets = new Map();
function add(v, kind) {
  v = String(v || '').trim();
  if (v.length >= 12 && !/^[<\[{%]/.test(v)) {
    if (!secrets.has(v)) secrets.set(v, kind);
  }
}
const temp = os.tmpdir();
const runtimeDirs = fs.readdirSync(temp, { withFileTypes: true })
  .filter((e) => e.isDirectory() && /dsh-native-p0[3457]|dsh-native-p1|dsh-native-p2|dsh-native-probe|dsh-native-inventory|dsh-remote-e2e/.test(e.name))
  .map((e) => path.join(temp, e.name));
function collectCred(file, src) {
  let ls = [];
  try { ls = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch { return; }
  for (const ln of ls) {
    let m = ln.match(/^\s*(?:secret|token|apiKey|api_key|accessToken|password)\s*:\s*['"]?([A-Za-z0-9._~+\/-]{16,})/);
    if (m) add(m[1], 'credential-secret (' + src + ')');
    m = ln.match(/^\s*deviceId\s*:\s*['"]?([0-9a-fA-F-]{36})/);
    if (m) add(m[1], 'deviceId (' + src + ')');
    m = ln.match(/^\s{8}([A-Za-z0-9_-]{43}):\s*$/);
    if (m) add(m[1], 'cookie-fingerprint-key (' + src + ')');
    m = ln.match(/^\s*[A-Za-z0-9_-]+\s*:\s*['"]?([A-Za-z0-9._~+\/-]{20,})['"]?\s*$/);
    if (m && !/^https?:/.test(m[1])) add(m[1], 'generic-credential-scalar (' + src + ')');
  }
}
for (const d of runtimeDirs) {
  let ents = [];
  try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
  for (const e of ents) {
    const p = path.join(d, e.name);
    if (e.isFile() && /^owner-url.*\.txt$/.test(e.name)) {
      try {
        for (const m of fs.readFileSync(p, 'utf8').matchAll(/[?&]token=([^&\s]+)/g)) {
          add(decodeURIComponent(m[1]), 'owner-token (' + path.basename(d) + ')');
        }
      } catch {}
    }
  }
  for (const sub of ['home', 'home-isolation', 'profiles']) {
    const c = path.join(d, sub, '.credentials.yaml');
    if (fs.existsSync(c)) collectCred(c, path.basename(d) + '/' + sub);
  }
  const anon = path.join(d, 'home', '.anonymous-user-id');
  if (fs.existsSync(anon)) {
    try { add(fs.readFileSync(anon, 'utf8').trim(), 'anonymous-user-id (' + path.basename(d) + ')'); } catch {}
  }
}
try { collectCred(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'user-profile'); } catch {}
let cookieLoaded = false;
try {
  const v = fs.readFileSync(path.join(temp, 'p07-cookie.txt'), 'utf8').trim();
  if (v.length >= 12) { add(v, 'p07-node-owner-cookie (TEMP-only)'); cookieLoaded = true; }
} catch {}
for (const k of Object.keys(process.env)) {
  if (/API_KEY|TOKEN|SECRET/i.test(k) && (process.env[k] || '').length >= 16) add(process.env[k], 'env:' + k);
}
// Short-lived P1/P2 temp dumps may carry tokens/cookies. Harvest literal-looking
// candidates only; never echo a value or a file's contents.
let tempCandidates = 0;
for (const e of fs.readdirSync(temp, { withFileTypes: true })) {
  if (!e.isFile() || !/^(?:p1|p2|p07)-.*\.(txt|json|log)$/i.test(e.name)) continue;
  let t = '';
  try { t = fs.readFileSync(path.join(temp, e.name), 'utf8'); } catch { continue; }
  let found = 0;
  for (const m of t.matchAll(/[?&]token=([A-Za-z0-9._~-]{12,})/g)) { add(decodeURIComponent(m[1]), 'temp-query-token'); found++; }
  for (const m of t.matchAll(/(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g)) { add(m[0], 'temp-cookie-literal'); found++; }
  for (const m of t.matchAll(/Cookie:\s*([^\s;]{12,})/gi)) { add(m[1], 'temp-cookie-header'); found++; }
  if (found) tempCandidates += found;
}
const kinds = {};
for (const k of secrets.values()) { const kk = k.split(' (')[0]; kinds[kk] = (kinds[kk] || 0) + 1; }
lines.push('runtime dirs discovered: ' + runtimeDirs.length + ' (' + runtimeDirs.map((d) => path.basename(d)).join(', ') + ')');
lines.push('p07-cookie.txt loaded as secret source: ' + cookieLoaded + ' (value never printed)');
lines.push('P1/P2-temp query-token/cookie candidate literals harvested (values never printed): ' + tempCandidates);
lines.push('distinct known secret values loaded: ' + secrets.size + ' ' + JSON.stringify(kinds));

const hits = [];
for (const f of repoFiles) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [v, kind] of secrets) if (t.includes(v)) hits.push({ file: path.relative(ROOT, f), kind });
}
lines.push('known-secret literal hits in repo text files: ' + hits.length);
for (const h of hits.slice(0, 30)) lines.push('  HIT ' + h.file + ' [' + h.kind + ']');

// Binary screenshots: known-secret byte literal test + a path-disclosure byte test.
const BS = String.fromCharCode(92);
const pathFragments = [
  'C:' + BS + 'Users' + BS + 'sun' + BS,
  '/' + 'Users/' + 'sun' + '/',
  '/' + 'home/' + 'sun' + '/',
];
let screenSecretHits = 0;
let screenPathHits = 0;
for (const f of p13Screens) {
  let b;
  try { b = fs.readFileSync(f); } catch { continue; }
  for (const v of secrets.keys()) {
    if (b.includes(Buffer.from(v, 'utf8')) || b.includes(Buffer.from(v, 'utf16le'))) {
      screenSecretHits++;
      if (screenSecretHits <= 10) lines.push('  SCREEN-SECRET ' + path.relative(ROOT, f));
      break;
    }
  }
  let ph = false;
  for (const frag of pathFragments) {
    if (b.includes(Buffer.from(frag, 'utf8')) || b.includes(Buffer.from(frag, 'utf16le'))) ph = true;
  }
  if (ph) { screenPathHits++; lines.push('  SCREEN-PATH ' + path.relative(ROOT, f) + ' (extra info: expected 0; screenshots manually reviewed too)'); }
}
lines.push('known-secret byte literal hits in P1-03d screenshots: ' + screenSecretHits);
lines.push('full-user-path byte literal hits in P1-03d screenshots: ' + screenPathHits);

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
lines.push('P1-03d scope high-risk pattern matches: ' + ph.length + ' (baseline pre-existing=' + basePh.length + ', NEW=' + newPh.length + '; scanned ' + scopeFiles.length + ' text files)');
if (basePh.length) lines.push('  baseline pre-existing high-risk counts by file (not introduced by P2): ' + JSON.stringify(basePhByFile));
for (const h of ph.slice(0, 30)) lines.push('  HIGH ' + (h.baseline ? '[baseline] ' : '[NEW] ') + h.file + ':' + h.line + ' [' + h.rule + ' len=' + h.length + ']');

// ------------------------------------------------- full user-path disclosure
// Built from fragments so this scanner does not self-match. Never print the
// matched path literal in output; only file, line, rule and baseline/new class.
const R1 = BS.repeat(2), R2 = BS.repeat(4), R4 = BS.repeat(8);
const envPathRules = [
  // Any Windows user-root path (also catches the pre-existing redacted
  // P0-06 disclosure noted by the author scanner).
  ['windows-user-root-generic', new RegExp('C:' + R1 + 'Users' + R1, 'g')],
  ['literal-user-path', new RegExp('C:' + R1 + 'Users' + R1 + 'sun' + R1, 'g')],
  ['json-escaped-user-path', new RegExp('C:' + R2 + 'Users' + R2 + 'sun' + R2, 'g')],
  ['json-escaped-x2-user-path', new RegExp('C:' + R4 + 'Users' + R4 + 'sun' + R4, 'g')],
  ['dash-encoded-user-path', new RegExp('C-Users-' + 'sun-', 'g')],
  ['posix-user-path', new RegExp('/' + 'Users/' + 'sun/', 'g')],
  ['posix-home-user-path', new RegExp('/' + 'home/' + 'sun/', 'g')],
];
function baseContent(rel) {
  try {
    return execFileSync('git', ['show', CLASSIFY_BASE + ':' + rel], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { return null; }
}
const envFiles = [];
const envRuleTotals = {};
let newPathMatches = 0;
for (const f of scopeFiles) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const rel = path.relative(ROOT, f).split(path.sep).join('/');
  const ruleCounts = {}; let n = 0;
  const lineNos = [];
  for (const [ruleName, re] of envPathRules) {
    re.lastIndex = 0; const found = (t.match(re) || []).length;
    if (found > 0) { ruleCounts[ruleName] = found; n += found; envRuleTotals[ruleName] = (envRuleTotals[ruleName] || 0) + found; }
  }
  if (n > 0) {
    // Baseline classification: count the same rules in the baseline version.
    const base = baseContent(rel);
    let baseN = 0;
    if (base !== null) {
      for (const [, re] of envPathRules) { re.lastIndex = 0; baseN += (base.match(re) || []).length; }
    }
    // Line numbers (never the line text) for the ledger; baseline counts suffice
    // to classify when the pre-existing disclosure line is unchanged.
    t.split(/\r?\n/).forEach((ln, i) => {
      for (const [, re] of envPathRules) { re.lastIndex = 0; if (re.test(ln)) { lineNos.push(i + 1); break; } }
    });
    const added = Math.max(0, n - baseN);
    newPathMatches += added;
    envFiles.push({ file: rel, matches: n, baselineMatches: baseN, newMatches: added, ruleCounts, lines: lineNos });
  }
}
lines.push('P1-03d scope full user-path occurrences (path disclosure, NOT secrets): ' + envFiles.length + ' files; rule totals ' + JSON.stringify(envRuleTotals));
lines.push('  new (not present in baseline ' + CLASSIFY_BASE.slice(0, 7) + ') path occurrences: ' + newPathMatches);
for (const e of envFiles) {
  lines.push('  TESTPATH ' + e.file + ' x' + e.matches + ' baseline x' + e.baselineMatches + ' new x' + e.newMatches + ' lines=' + JSON.stringify(e.lines) + ' ' + JSON.stringify(e.ruleCounts));
}

// Count only expected long hashes (HAP/file SHA-256 and session UUID-derived ids).
let hex40 = 0; const hexFiles = new Set();
for (const f of scopeFiles) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const m = t.match(/\b[0-9a-fA-F]{40,}\b/g) || [];
  if (m.length) { hex40 += m.length; hexFiles.add(path.relative(ROOT, f)); }
}
lines.push('P1-03d scope 40+ hex literals: ' + hex40 + ' in ' + hexFiles.size + ' files (expected: HAP/file SHA-256 in facts/ledger; no known secret matched separately)');

// --------------------------------------------- duplicate / recycled screenshots
const byHash = new Map();
function addHash(f, label) {
  const h = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  if (!byHash.has(h)) byHash.set(h, []);
  byHash.get(h).push(label);
}
for (const f of p13Screens) addHash(f, path.relative(ROOT, f).split(path.sep).join('/'));
const otherImgs=[]; const collectImgs=(d)=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name); if(e.isDirectory()){if(e.name==='P1-03d')continue; collectImgs(p);} else if(e.isFile()&&/\.(jpe?g|png)$/i.test(e.name)) otherImgs.push(p);}}; collectImgs(path.join(ROOT,'artifacts/native'));
for (const f of otherImgs) addHash(f, path.relative(ROOT, f).split(path.sep).join('/'));
const duplicateP13Groups = [...byHash.entries()].filter(([, v]) => v.length > 1 && v.some((x) => x.startsWith('artifacts/native/P1-03d/'))).map(([h, v]) => ({ sha256: h, files: v }));
lines.push('byte-identical P1-03d screenshot groups (incl. cross-check against P1 screenshots): ' + duplicateP13Groups.length);
for (const g of duplicateP13Groups) lines.push('  DUP ' + g.sha256.slice(0, 12) + ' ' + g.files.join(' | '));

// Removed unsafe evidence names: verify no such files remain in P1-03d.
const expectedImgs=["final-01-baseline-24-2-18.jpeg","final-02-create-dialog.jpeg","final-03-create-path-filled-keyboard.jpeg","final-04-create-ready.jpeg","final-05-created-alpha.jpeg","final-06-project-menu.jpeg","final-07-rename-dialog.jpeg","final-08-rename-filled-keyboard.jpeg","final-09-rename-ready.jpeg","final-10-renamed.jpeg","final-11-project-menu-after-rename.jpeg","final-12-move-down-dialog.jpeg","final-13-moved-down.jpeg","final-14-scrolled-order.jpeg","final-15-project-menu-second.jpeg","final-16-move-up-dialog.jpeg","final-17-moved-up.jpeg","final-18-delete-dialog.jpeg","final-19-deleted.jpeg","final-20-restored-top.jpeg","final-21-cold-restart.jpeg","final-22-invalid-path-error.jpeg"];
const actualImgs=fs.readdirSync(P13_DIR).filter((n)=>/\.(jpe?g|png)$/i.test(n)).sort();
const extraImgs=actualImgs.filter((n)=>!expectedImgs.includes(n)); const missingImgs=expectedImgs.filter((n)=>!actualImgs.includes(n));
lines.push('P1-03d screenshot set: expected 22, actual '+actualImgs.length+'; extra='+JSON.stringify(extraImgs)+'; missing='+JSON.stringify(missingImgs));
const pass = hits.length === 0 && newPh.length === 0 && newPathMatches === 0 && screenSecretHits === 0 && screenPathHits === 0 && extraImgs.length === 0 && missingImgs.length === 0;
lines.push('pass (0 known-secret hits, 0 NEW high-risk matches, 0 NEW user-path occurrences, 0 screenshot secret/path byte hits): ' + pass);
lines.push('note: baseline pre-existing matches are those whose exact line also exists in the pre-P1-03d HEAD ' + CLASSIFY_BASE.slice(0, 7) + '; they are reported for transparency and are not attributed to P1-03d.');

const outJson = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  classifyBase: CLASSIFY_BASE,
  scannedRepoTextFiles: repoFiles.length,
  p13TextFiles: p13Files.length,
  scopeTextFiles: scopeFiles.length,
  p13ScreenshotFiles: p13Screens.map((f) => path.basename(f)),
  runtimeDirs: runtimeDirs.map((d) => path.basename(d)),
  knownSecrets: secrets.size,
  knownSecretKinds: kinds,
  knownSecretHits: hits.length,
  screenshotSecretHits: screenSecretHits,
  screenshotPathHits: screenPathHits,
  highRiskMatches: ph.length,
  baselineHighRiskMatches: basePh.length,
  newHighRiskMatches: newPh.length,
  baselineHighRiskByFile: basePhByFile,
  highRiskDetail: ph,
  pathRuleTotals: envRuleTotals,
  scopePathFiles: envFiles,
  newPathMatches,
  hex40Literals: hex40,
  hex40Files: [...hexFiles].map((f) => f.split(path.sep).join('/')),
  duplicateP13ScreenshotGroups: duplicateP13Groups,
  extraScreens: extraImgs, missingScreens: missingImgs,
  pass,
};
fs.writeFileSync(path.join(OUT, 'leak-audit.txt'), lines.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'leak-audit.json'), JSON.stringify(outJson, null, 2) + '\n');
console.log(lines.slice(0, 12).join('\n'));
console.log('known-secret hits:', hits.length, '| high-risk:', ph.length, '(baseline', basePh.length + ', new', newPh.length + ')', '| path files:', envFiles.length, 'new path matches:', newPathMatches, '| screenshot-secret:', screenSecretHits, 'screenshot-path:', screenPathHits, '| pass:', pass);
for (const h of hits.slice(0, 20)) console.log('  HIT', h.file, '[' + h.kind + ']');
for (const h of newPh.slice(0, 20)) console.log('  HIGH-NEW', h.file + ':' + h.line, '[' + h.rule + ']');
for (const h of basePh.slice(0, 20)) console.log('  HIGH-BASELINE', h.file + ':' + h.line, '[' + h.rule + ']');
for (const e of envFiles) console.log('  TESTPATH', e.file, 'x' + e.matches, 'baseline x' + e.baselineMatches, 'new x' + e.newMatches, 'lines=' + JSON.stringify(e.lines));
for (const g of duplicateP13Groups) console.log('  DUP', g.files.join(' | '));
process.exitCode = pass ? 0 : 1;

