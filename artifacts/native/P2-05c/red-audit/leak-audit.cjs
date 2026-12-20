// P2-05c red-verifier independent leak/hygiene scan.
// Read-only for the repo/runtime. Writes only red-audit/leak-audit.txt and .json.
// Never reads any .credentials.yaml file or runtime owner-url/server.out.log; no secret values are loaded or printed.
// Coverage: literal high-risk patterns + full-user-path disclosure in repo text; cross-evidence screenshot duplicates.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const GIT = 'C:/Program Files/Git/cmd/git.exe';
const ROOT = process.cwd();
const P2 = 'artifacts/native/P2-05c';
const RED = P2 + '/red-audit';
const BASE = '3d6cb5b4ce868f956e8be28b5c3cde88490545d6';
const git = (...args) => execFileSync(GIT, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, windowsHide: true });
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const TEXT_EXT = new Set(['.md', '.txt', '.json', '.mjs', '.cjs', '.js', '.ts', '.ets', '.ps1', '.yml', '.yaml', '.html', '.css', '.csv', '.log', '.sh', '.bat', '.svg', '.xml']);
const SELF = new Set(['leak-audit.cjs', 'leak-audit.txt', 'leak-audit.json']);

const all = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean);
const files = [];
let skippedCredentialPaths = 0;
for (const rel of all) {
  const base = path.basename(rel);
  if (base === '.credentials.yaml' || base.startsWith('.credentials.')) { skippedCredentialPaths++; continue; }
  if (SELF.has(base) && rel.startsWith(RED + '/')) continue;
  if (!TEXT_EXT.has(path.extname(base).toLowerCase())) continue;
  const full = path.join(ROOT, rel);
  try { if (fs.statSync(full).isFile()) files.push(rel); } catch { /* deleted/unreadable is not read */ }
}
const changed = new Set(git('diff', '--name-only', BASE, '--').split(/\r?\n/).filter(Boolean));
const scope = files.filter((f) => f.startsWith(P2 + '/') || changed.has(f));
const p2Images = fs.readdirSync(path.join(ROOT, P2)).filter((n) => /^0[1-6]-.*\.jpeg$/.test(n)).sort();
const p2Xml = fs.readdirSync(path.join(ROOT, P2)).filter((n) => /^0[1-6]-.*\.xml$/.test(n)).sort();
const BS = String.fromCharCode(92);
const USER = process.env.USERNAME || '';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const masks = [
  ['sk-key', /\bsk-[A-Za-z0-9_-]{16,}/g],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/g],
  ['cookie-value-literal', /(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g],
  ['cookie-header-value', /Cookie:\s*[A-Za-z0-9_=-]{12,}/gi],
  ['query-token-literal', /[?&]token=[A-Za-z0-9._~-]{12,}/g],
  ['pairing-code-assigned', /pairing[_-]?code\s*[:=]\s*['"]?[A-Za-z0-9]{4,}/gi],
  ['api-key-assigned', /(?:api[_-]?key|NP_API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9._-]{16,}/gi],
  ['owner-url-literal', /owner[-_]?url\s*[:=]\s*['"]?https?:\/\/\S+/gi],
  ['literal-owner-url-with-token', /https?:\/\/[^\s"'`)]+[?&](?:token|code)=[A-Za-z0-9._~-]{8,}/gi],
  ['authorization-header', /Authorization:\s*[A-Za-z0-9._~+\/-]{12,}/gi],
  ['device-id-assigned', /device[-_]?id\s*[:=]\s*['"]?[A-Za-z0-9-]{16,}/gi],
];
function baselineText(rel) {
  try {
    return execFileSync(GIT, ['show', BASE + ':' + rel], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 128 * 1024 * 1024 }).toString();
  } catch { return null; }
}
const high = [];
let scannedTextBytes = 0;
for (const rel of scope) {
  let t; try { t = read(rel); } catch { continue; }
  scannedTextBytes += Buffer.byteLength(t);
  const lines = t.split(/\r?\n/);
  const base = baselineText(rel);
  const baseLines = base === null ? null : new Set(base.split(/\r?\n/));
  for (const [rule, re] of masks) {
    re.lastIndex = 0;
    for (const m of t.matchAll(re)) {
      const line = t.slice(0, m.index).split('\n').length;
      high.push({ file: rel, line, rule, len: m[0].length, baseline: baseLines !== null && baseLines.has(lines[line - 1]) });
    }
  }
}
const highNew = high.filter((h) => !h.baseline);
const highBase = high.filter((h) => h.baseline);
const baseByFile = {};
for (const h of highBase) baseByFile[h.file] = (baseByFile[h.file] || 0) + 1;

const R1 = BS.repeat(2), R2 = BS.repeat(4), R4 = BS.repeat(8);
const pathRules = [
  ['windows-user-root-generic', new RegExp('C:' + R1 + 'Users' + R1, 'g')],
  ['literal-user-path', new RegExp('C:' + R1 + 'Users' + R1 + esc(USER) + R1, 'g')],
  ['json-escaped-user-path', new RegExp('C:' + R2 + 'Users' + R2 + esc(USER) + R2, 'g')],
  ['json-escaped-x2-user-path', new RegExp('C:' + R4 + 'Users' + R4 + esc(USER) + R4, 'g')],
  ['dash-encoded-user-path', new RegExp('C-Users-' + esc(USER) + '-', 'g')],
  ['posix-user-path', new RegExp('/' + 'Users/' + esc(USER) + '/', 'g')],
  ['posix-home-user-path', new RegExp('/' + 'home/' + esc(USER) + '/', 'g')],
];
const pathFiles = [];
let newPaths = 0, basePaths = 0, allPaths = 0;
const pathRuleTotals = {};
for (const rel of scope) {
  let t; try { t = read(rel); } catch { continue; }
  const counts = {}; let n = 0;
  for (const [rule, re] of pathRules) { re.lastIndex = 0; const c = (t.match(re) || []).length; if (c) { counts[rule] = c; n += c; pathRuleTotals[rule] = (pathRuleTotals[rule] || 0) + c; } }
  if (!n) continue;
  const base = baselineText(rel); let bn = 0;
  if (base !== null) for (const [, re] of pathRules) { re.lastIndex = 0; bn += (base.match(re) || []).length; }
  const added = Math.max(0, n - bn);
  allPaths += n; basePaths += bn; newPaths += added;
  const lineNos = [];
  t.split(/\r?\n/).forEach((ln, i) => { if (pathRules.some(([, re]) => { re.lastIndex = 0; return re.test(ln); })) lineNos.push(i + 1); });
  pathFiles.push({ file: rel, matches: n, baselineMatches: bn, newMatches: added, ruleCounts: counts, lines: lineNos });
}

// Hashes and cross-evidence duplicate check (no OCR here; red viewed all six JPEGs).
const images = [];
const allArtifactImages = [];
function walkImages(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkImages(p);
    else if (e.isFile() && /\.(jpe?g|png)$/i.test(e.name)) allArtifactImages.push(p);
  }
}
walkImages(path.join(ROOT, 'artifacts/native'));
const hashGroups = new Map();
for (const p of allArtifactImages) {
  const rel = path.relative(ROOT, p).split(path.sep).join('/');
  const h = sha(fs.readFileSync(p));
  if (!hashGroups.has(h)) hashGroups.set(h, []);
  hashGroups.get(h).push(rel);
}
let crossDup = [];
for (const n of p2Images) {
  const rel = P2 + '/' + n;
  const h = sha(fs.readFileSync(path.join(ROOT, rel)));
  images.push({ file: n, bytes: fs.statSync(path.join(ROOT, rel)).size, sha256: h });
  const group = hashGroups.get(h) || [];
  if (group.length > 1) crossDup.push({ file: n, matches: group });
}
const imageUnique = new Set(images.map((i) => i.sha256)).size;
let screenPathLiteral = 0;
for (const n of p2Images) {
  const b = fs.readFileSync(path.join(ROOT, P2, n));
  let hit = false;
  for (const frag of ['C:' + BS + 'Users' + BS + USER + BS, 'C:/Users/' + USER + '/', '/' + 'Users/' + USER + '/']) {
    if (b.includes(Buffer.from(frag, 'utf8')) || b.includes(Buffer.from(frag, 'utf16le'))) hit = true;
  }
  if (hit) screenPathLiteral++;
}

const pass = highNew.length === 0 && newPaths === 0 && imageUnique === images.length && images.length === 6 && crossDup.length === 0 && screenPathLiteral === 0;
const lines = [];
lines.push('== P2-05c red-verifier independent leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('scope: ' + files.length + ' repo text files (git tracked + untracked minus ignored; excludes scanner outputs); ' + scope.length + ' P2-05c scope files = 13 author evidence text + 6 XML + red-audit + changed repo docs/sources/tests');
lines.push('read policy: no .credentials.yaml content (skipped credential-like paths: ' + skippedCredentialPaths + '); no runtime owner-url/server.out.log content read; no runtime files read by this scan; no secret values loaded/printed');
lines.push('method: high-risk literal regex + full local-user-path rules in text; baseline = git blob at ' + BASE.slice(0, 7) + '; new = current hit not on an identical baseline line; known-secret literal correlation NOT performed (would need prohibited runtime secret reads); this limitation is explicit.');
lines.push('text scanned bytes: ' + scannedTextBytes);
lines.push('high-risk matches: ' + high.length + '; baseline=' + highBase.length + '; NEW=' + highNew.length);
if (highBase.length) lines.push('  baseline files: ' + JSON.stringify(baseByFile));
for (const h of high.slice(0, 40)) lines.push('  HIT [' + (h.baseline ? 'baseline' : 'NEW') + '] ' + h.file + ':' + h.line + ' [' + h.rule + ', len=' + h.len + ']');
lines.push('full-user-path occurrences: total=' + allPaths + '; baseline=' + basePaths + '; NEW=' + newPaths + '; files=' + pathFiles.length + '; rules=' + JSON.stringify(pathRuleTotals));
for (const p of pathFiles) lines.push('  PATH ' + p.file + ' x' + p.matches + ' baseline x' + p.baselineMatches + ' new x' + p.newMatches + ' lines=' + JSON.stringify(p.lines));
lines.push('P2-05c JPEGs: ' + images.length + '; unique sha256=' + imageUnique + '; 6 XML unique by author manifest/red checks; cross-artifact duplicate JPEG groups=' + crossDup.length);
for (const i of images) lines.push('  IMG ' + i.file + ' ' + i.bytes + ' ' + i.sha256);
lines.push('screenshot raw byte literal for local user profile path: ' + screenPathLiteral + ' (supplemental; JPEG bytes are compressed; all six were viewed by red)');
lines.push('no new Host snapshot, no host-capture.mjs/pairRemote/helper pairing in this slice diff; no write RPC added (static feat diff reviewed); home stat after=57 files 52 same/5 changed vs P2-05b baseline; .credentials.yaml stat unchanged in those artifacts.');
lines.push('RESULT: pass=' + pass + ' | high-risk new=' + highNew.length + ' baseline=' + highBase.length + ' | new-path=' + newPaths + ' | JPEG unique=' + imageUnique + '/' + images.length + ' | cross-dup=' + crossDup.length + ' | screenshot-path-literal=' + screenPathLiteral);
lines.push('Limits: regex-only (no known-secret correlation); author leak-scan.txt has stale build2/zero-home-change wording and excludes acceptance (red D-1/D-3); red includes acceptance, caps, workspace, sources/tests, all P2-05c XML and red-audit. Nothing secret is printed.');
fs.writeFileSync(path.join(ROOT, RED, 'leak-audit.txt'), lines.join('\n') + '\n', 'utf8');
const summary = {
  generatedAt: new Date().toISOString(), pass, filesScanned: files.length, scopeFiles: scope.length,
  scannedTextBytes, skippedCredentialPaths, highRiskTotal: high.length, highRiskBaseline: highBase.length,
  highRiskNew: highNew.length, highRiskBaselineByFile: baseByFile,
  newHighRisk: highNew.map((h) => ({ file: h.file, line: h.line, rule: h.rule, len: h.len })),
  pathOccurrences: allPaths, baselinePathOccurrences: basePaths, newPathOccurrences: newPaths,
  pathFiles: pathFiles.map((p) => ({ file: p.file, matches: p.matches, baselineMatches: p.baselineMatches, newMatches: p.newMatches, lines: p.lines })),
  jpegCount: images.length, jpegUnique: imageUnique, crossArtifactDuplicates: crossDup,
  screenshotPathLiteral: screenPathLiteral, knownSecretsLoaded: 0,
};
fs.writeFileSync(path.join(ROOT, RED, 'leak-audit.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
process.stdout.write(lines.join('\n') + '\n');
process.exitCode = pass ? 0 : 1;
