// red-verifier: independent P0-04 leak audit (read-only; values are never printed).
const fs = require('fs');
const path = require('path');
const os = require('os');
const ROOT = process.cwd();
const P04 = path.join(ROOT, 'artifacts/native/P0-04');
const TEXT_EXT = new Set(['.md','.txt','.json','.mjs','.cjs','.js','.ts','.ets','.ps1','.yml','.yaml','.html','.css','.csv','.log','.sh','.bat']);
const SKIP_DIR = new Set(['.git','node_modules','oh_modules','.hvigor','.idea','dist']);
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIR.has(e.name)) continue;
      if (p.includes(path.join('entry', 'build'))) continue;
      walk(p, out);
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (TEXT_EXT.has(ext) || e.name === '.gitignore' || e.name === 'README') out.push(p);
    }
  }
}
const files = [];
walk(ROOT, files);
console.log('== red-verifier P0-04 independent leak audit ==');
console.log('generatedAt: ' + new Date().toISOString());
console.log('repo text files scanned: ' + files.length + ' (excl .git/node_modules/oh_modules/entry-build/.hvigor)');

// --- collect known secret values (never printed) ---
const secrets = new Map(); // value -> kind
function add(v, kind) { v = String(v || '').trim(); if (v.length >= 12 && !/^[<\[{%]/.test(v)) { if (!secrets.has(v)) secrets.set(v, kind); } }
const temp = os.tmpdir();
const runtimeDirs = fs.readdirSync(temp, { withFileTypes: true }).filter((e) => e.isDirectory() && /dsh-native-p04|dsh-native-p03|dsh-native-probe|dsh-native-inventory|dsh-remote-e2e/.test(e.name)).map((e) => path.join(temp, e.name));
function collectRuntime(dir) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isFile() && /^owner-url.*\.txt$/.test(e.name)) {
      const t = fs.readFileSync(p, 'utf8');
      for (const m of t.matchAll(/[?&]token=([^&\s]+)/g)) add(decodeURIComponent(m[1]), 'owner-token');
    }
    if (e.isDirectory() && (e.name === 'home' || e.name === 'home-isolation' || e.name.includes('home'))) {
      const cred = path.join(p, '.credentials.yaml');
      if (fs.existsSync(cred)) collectCred(cred, 'runtime:' + e.name);
      const anon = path.join(p, '.anonymous-user-id');
      if (fs.existsSync(anon)) add(fs.readFileSync(anon, 'utf8').trim(), 'anonymous-user-id');
    }
  }
  // depth<=2 recursive fallback for credentials
  for (const sub of ['', 'home', 'home-isolation', 'profiles']) {
    const c = path.join(dir, sub, '.credentials.yaml');
    if (fs.existsSync(c)) collectCred(c, 'runtime:' + path.basename(dir));
  }
}
function collectCred(file, src) {
  let lines = [];
  try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch { return; }
  for (const ln of lines) {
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
for (const d of runtimeDirs) collectRuntime(d);
// user profile credentials (values only; never printed)
const userCred = path.join(os.homedir(), '.dsh', '.credentials.yaml');
if (fs.existsSync(userCred)) collectCred(userCred, 'user-profile');
// environment API keys, if present in this process
for (const k of Object.keys(process.env)) { if (/API_KEY|TOKEN|SECRET/i.test(k) && (process.env[k] || '').length >= 16) add(process.env[k], 'env:' + k); }
console.log('runtime dirs discovered: ' + runtimeDirs.length + ' (' + runtimeDirs.map((d) => path.basename(d)).join(', ') + ')');
const kinds = {};
for (const k of secrets.values()) { const kk = k.split(' (')[0]; kinds[kk] = (kinds[kk] || 0) + 1; }
console.log('distinct known secret values loaded: ' + secrets.size + ' ' + JSON.stringify(kinds));

// --- literal scan ---
const hits = [];
for (const f of files) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [v, kind] of secrets) {
    if (t.includes(v)) hits.push({ file: path.relative(ROOT, f), kind });
  }
}
console.log('known-secret literal hits in repo text files: ' + hits.length);
for (const h of hits.slice(0, 20)) console.log('  HIT ' + h.file + ' [' + h.kind + ']');

// --- P0-04 generic pattern scan ---
const p04files = files.filter((f) => f.startsWith(P04));
const masks = [
  ['sk-key', /\bsk-[A-Za-z0-9_-]{16,}/g],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/g],
  ['cookie-pair-literal', /(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g],
  ['query-token-literal', /[?&]token=[A-Za-z0-9._~-]{12,}/g],
  ['pairing-code-assigned', /pairing[_-]?code\s*[:=]\s*['"]?[A-Za-z0-9]{4,}/gi],
  ['api-key-assigned', /(?:api[_-]?key|NP_API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9._-]{16,}/gi],
  ['cookie-header', /Cookie:\s*[A-Za-z0-9_=-]{10,}/gi],
];
const ph = [];
for (const f of p04files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [name, re] of masks) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(t)) !== null) {
      const line = t.slice(0, m.index).split('\n').length;
      ph.push({ file: path.relative(ROOT, f), line, rule: name, sample: m[0].slice(0, 8) + '…(len ' + m[0].length + ')' });
    }
  }
}
console.log('P0-04 high-risk pattern matches: ' + ph.length + ' (scanned ' + p04files.length + ' P0-04 text files)');
for (const h of ph.slice(0, 40)) console.log('  PATTERN ' + h.file + ':' + h.line + ' [' + h.rule + '] ' + h.sample);

// --- environment path occurrences in P0-04 ---
const pathRe = /C:\\Users\\sun|AppData\\Local\\Temp|C:\/Users\/sun/;
const pathFiles = [];
for (const f of p04files) {
  const t = fs.readFileSync(f, 'utf8');
  const n = (t.match(pathRe) || []).length;
  if (n > 0) pathFiles.push(path.relative(ROOT, f) + ' x' + n);
}
console.log('P0-04 files containing C:\\Users\\sun or AppData\\Local\\Temp: ' + pathFiles.length + ' -> ' + pathFiles.join('; '));

// --- binary screenshots cannot be read; report names + sizes only for manual spot-check ---
console.log('screenshots in device: ' + fs.readdirSync(path.join(P04, 'device')).filter((n) => /\.(jpeg|png)$/.test(n)).length);
const ownLeak = path.join(P04, 'fixtures/leak-scan.json');
if (fs.existsSync(ownLeak)) { const j = JSON.parse(fs.readFileSync(ownLeak, 'utf8')); console.log('delivered fixtures/leak-scan.json: pass=' + j.pass + ' fileCount=' + j.fileCount + ' literalsCompared=' + j.literalsCompared + ' literalHits=' + (j.literalHits || []).length); }
const webLeak = path.join(P04, 'web/leak-scan.json');
if (fs.existsSync(webLeak)) { const j = JSON.parse(fs.readFileSync(webLeak, 'utf8')); console.log('delivered web/leak-scan.json: pass=' + j.pass + ' fileCount=' + j.fileCount + ' hits=' + (j.hits || []).length); }

console.log('');
const ok = hits.length === 0 && ph.length === 0;
console.log('RESULT: ' + (ok ? 'NO KNOWN-SECRET OR HIGH-RISK PATTERN HIT' : 'REVIEW REQUIRED (' + hits.length + ' literal hits, ' + ph.length + ' pattern matches)'));
process.exit(ok ? 0 : 2);
