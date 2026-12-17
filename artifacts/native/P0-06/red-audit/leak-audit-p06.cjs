// red-verifier: independent P0-06 leak / evidence-hygiene audit (read-only; values never printed).
const fs = require('fs');
const path = require('path');
const os = require('os');
const ROOT = process.cwd();
const P06 = path.join(ROOT, 'artifacts/native/P0-06');
const TEXT_EXT = new Set(['.md', '.txt', '.json', '.mjs', '.cjs', '.js', '.ts', '.ets', '.ps1', '.yml', '.yaml', '.html', '.css', '.csv', '.sh', '.bat']);
const SKIP_DIR = new Set(['.git', 'node_modules', 'oh_modules', '.hvigor', '.idea', 'dist']);
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (SKIP_DIR.has(e.name) || p.includes(path.join('entry', 'build'))) continue; walk(p, out); }
    else if (e.isFile()) { const ext = path.extname(e.name).toLowerCase(); if (TEXT_EXT.has(ext) || e.name === '.gitignore' || e.name === 'README') out.push(p); }
  }
  return out;
}
const files = walk(ROOT, []);
console.log('== red-verifier P0-06 independent leak audit ==');
console.log('generatedAt: ' + new Date().toISOString());
console.log('repo text files scanned: ' + files.length + ' (excl .git/node_modules/oh_modules/entry-build/.hvigor; includes red-audit and in-progress P0-07 untracked files)');

const secrets = new Map();
function add(v, kind) { v = String(v || '').trim(); if (v.length >= 12 && !/^[<\[{%]/.test(v)) { if (!secrets.has(v)) secrets.set(v, kind); } }
const temp = os.tmpdir();
const runtimeDirs = fs.readdirSync(temp, { withFileTypes: true }).filter((e) => e.isDirectory() && /dsh-native-p0[3-7]|dsh-native-probe|dsh-native-inventory|dsh-remote-e2e/.test(e.name)).map((e) => path.join(temp, e.name));
function collectCred(file, src) {
  let lines = []; try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch { return; }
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
for (const d of runtimeDirs) {
  let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
  for (const e of ents) {
    const p = path.join(d, e.name);
    if (e.isFile() && /^owner-url.*\.txt$/.test(e.name)) { for (const m of fs.readFileSync(p, 'utf8').matchAll(/[?&]token=([^&\s]+)/g)) add(decodeURIComponent(m[1]), 'owner-token (' + path.basename(d) + ')'); }
  }
  for (const sub of ['home', 'home-isolation', 'profiles']) { const c = path.join(d, sub, '.credentials.yaml'); if (fs.existsSync(c)) collectCred(c, path.basename(d) + '/' + sub); }
  const anon = path.join(d, 'home', '.anonymous-user-id'); if (fs.existsSync(anon)) add(fs.readFileSync(anon, 'utf8').trim(), 'anonymous-user-id (' + path.basename(d) + ')');
}
collectCred(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'user-profile');
for (const k of Object.keys(process.env)) { if (/API_KEY|TOKEN|SECRET/i.test(k) && (process.env[k] || '').length >= 16) add(process.env[k], 'env:' + k); }
const kinds = {}; for (const k of secrets.values()) { const kk = k.split(' (')[0]; kinds[kk] = (kinds[kk] || 0) + 1; }
console.log('runtime dirs discovered: ' + runtimeDirs.length + ' (' + runtimeDirs.map((d) => path.basename(d)).join(', ') + ')');
console.log('distinct known secret values loaded: ' + secrets.size + ' ' + JSON.stringify(kinds));

const hits = [];
for (const f of files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [v, kind] of secrets) if (t.includes(v)) hits.push({ file: path.relative(ROOT, f), kind });
}
console.log('known-secret literal hits in repo text files: ' + hits.length);
for (const h of hits.slice(0, 20)) console.log('  HIT ' + h.file + ' [' + h.kind + ']');

const p06files = files.filter((f) => f.startsWith(P06));
const masks = [
  ['sk-key', /\bsk-[A-Za-z0-9_-]{16,}/g],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/g],
  ['cookie-value-literal', /(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g],
  ['cookie-header-value', /Cookie:\s*[A-Za-z0-9_=-]{12,}/gi],
  ['query-token-literal', /[?&]token=[A-Za-z0-9._~-]{12,}/g],
  ['pairing-code-assigned', /pairing[_-]?code\s*[:=]\s*['"]?[A-Za-z0-9]{4,}/gi],
  ['api-key-assigned', /(?:api[_-]?key|NP_API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9._-]{16,}/gi],
  ['owner-url-literal', /owner[-_]?url\s*[:=]\s*['"]?https?:\/\/\S+/gi],
];
const ph = [];
for (const f of p06files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [name, re] of masks) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(t)) !== null) { const line = t.slice(0, m.index).split('\n').length; ph.push({ file: path.relative(ROOT, f), line, rule: name, len: m[0].length }); }
  }
}
console.log('P0-06 high-risk pattern matches: ' + ph.length + ' (scanned ' + p06files.length + ' P0-06 text files incl red-audit)');
for (const h of ph.slice(0, 40)) console.log('  PATTERN ' + h.file + ':' + h.line + ' [' + h.rule + '] len=' + h.len);

// Isolated test-path occurrences, accounting for JSON-escaped backslashes and encoded dir names.
const rawPath = /C:\\\\?Users\\\\?sun\\\\?AppData\\\\?Local\\\\?Temp\\\\?dsh-p0-test|C:\\\\?Users\\\\?sun|AppData\\\\?Local\\\\?Temp|--C-Users-sun-AppData-Local-Temp-dsh-p0-test/;
const pathHits = [];
for (const f of p06files) { const t = fs.readFileSync(f, 'utf8'); const n = (t.match(new RegExp(rawPath.source, 'g')) || []).length; if (n) pathHits.push([path.relative(P06, f), n]); }
console.log('P0-06 files with isolated test-path / encoded path occurrences (incl JSON-escaped): ' + pathHits.length);
for (const [f, n] of pathHits) console.log('  TESTPATH ' + f + ' x' + n);
const webFiles = p06files.filter((f) => f.startsWith(path.join(P06, 'web')));
const webHits = webFiles.filter((f) => /Users|AppData|dsh-p0-test|dsh-native-p04/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(P06, f));
console.log('web/ text files with Users/AppData/dsh-p0-test/dsh-native-p04: ' + webHits.length + (webHits.length ? ' -> ' + webHits.join(', ') : ''));
const hostHits = p06files.filter((f) => f.startsWith(path.join(P06, 'host')) && rawPath.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(P06, f));
console.log('host/ JSON files with raw/escaped/encoded test path: ' + hostHits.length + ' -> ' + hostHits.join(', '));
const hilogText = fs.readFileSync(path.join(P06, 'device/hap-facts.txt'), 'utf8');
const hl = hilogText.split('\n').filter((l) => /^\d\d-\d\d \d\d:/.test(l));
console.log('hap-facts hilog lines: ' + hl.length + '; sensitive-pattern hits: ' + ((hilogText.match(/dsh-remote-|dsh-auth-|Bearer\s|token=|Cookie:/gi) || []).length));
console.log('red-audit snapshot main-snapshot-readonly.json path-pattern hits: ' + ((fs.readFileSync(path.join(P06, 'red-audit/main-snapshot-readonly.json'), 'utf8').match(new RegExp(rawPath.source, 'g')) || []).length));
console.log('');
const ok = hits.length === 0 && ph.length === 0 && webHits.length === 0;
console.log('RESULT: ' + (ok ? 'NO KNOWN-SECRET OR HIGH-RISK PATTERN HIT; TEST-PATH OCCURRENCES = LOW (see review)' : 'REVIEW REQUIRED'));
process.exit(ok ? 0 : 2);
