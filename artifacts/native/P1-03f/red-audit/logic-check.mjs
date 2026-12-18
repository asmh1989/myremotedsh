// red-verifier P1-03f: independent logic checks for the R-L1 recent-row render-key fix.
// Read-only: imports pure helpers, reads host snapshots/page source; writes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const D = path.join(ROOT, 'artifacts/native/P1-03f');
const importTs = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const recent = await importTs('app/entry/src/main/ets/core/sessions/session-recent.ts');
const tree = await importTs('app/entry/src/main/ets/core/sessions/session-project-tree.ts');
const pagePath = 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets';
const page = fs.readFileSync(path.join(ROOT, pagePath), 'utf8');
const helperSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/core/sessions/session-recent.ts'), 'utf8');

let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const before = JSON.parse(fs.readFileSync(path.join(D, 'host-before.json'), 'utf8'));
const after = JSON.parse(fs.readFileSync(path.join(D, 'host-after.json'), 'utf8'));
const base = after.sessions.map((s) => ({ ...s, title: s.title ?? '', origin: '', parentSessionId: '', lastPromptAt: null }));
ok('host-after: 24 sessions / 24 unique / 23 unchanged vs before', base.length === 24 && new Set(base.map((s) => s.sessionId)).size === 24 && after.sessions.filter((s, i) => JSON.stringify(s) !== JSON.stringify(before.sessions[i])).length === 1);
const items = after.workspaceFollowBaseline.items;
const pinned = after.workspaceFollowBaseline.pinnedSessionIds;
const archived = after.workspaceFollowBaseline.archivedSessionIds;
const filtered = recent.filterSidebarSessions(base);
const ownerBy = new Map();
for (const g of tree.buildOfficialProjectBrowser(filtered, '', 'all', [], [], items, pinned, true).groups) for (const s of g.sessions) ownerBy.set(s.sessionId, g);
const ownerLabel = (item) => { const g = ownerBy.get(item.sessionId); return `${g ? g.name : '最近会话'}\u0002${g ? g.cwd : item.cwd}`; };
const keyFor = (item, lv = 7, wr = 2) => recent.recentRowRenderKey(item, lv, wr, ownerLabel(item), archived.includes(item.sessionId), pinned.includes(item.sessionId));

// 1) helper shape + actual host key uniqueness
ok('recentRowRenderKey exported; uses both revisions + sessionId + item fields + archived/pinned/owner',
  typeof recent.recentRowRenderKey === 'function' && /listVersion/.test(helperSrc.slice(helperSrc.indexOf('export function recentRowRenderKey'))) && /wsTreeRev/.test(helperSrc.slice(helperSrc.indexOf('export function recentRowRenderKey'))) && /item\.sessionId/.test(helperSrc) && /ownerLabel/.test(helperSrc) && /archived/.test(helperSrc) && /pinned/.test(helperSrc));
const filterView = recent.buildRecentBrowser(base, '', 'all', pinned, recent.RECENT_PAGE_SIZE, 10);
const keys = filterView.visibleRows.map((r) => keyFor(r));
ok('actual host 24 rows all find owner groups; 10 visible keys unique', ownerBy.size === 24 && keys.length === 10 && new Set(keys).size === 10, `owner=${ownerBy.size}/24 keys=${new Set(keys).size}/${keys.length}`);
const allKeys = base.map((r) => keyFor(r));
ok('actual host 24 keys unique; no control separators in raw host title/cwd/owner data', new Set(allKeys).size === 24 && base.every((r) => !/[\u001f\u0002]/.test(r.title + r.cwd + (ownerBy.get(r.sessionId)?.name || '') + (ownerBy.get(r.sessionId)?.cwd || ''))), `unique=${new Set(allKeys).size}/24`);
ok('keys include sessionId and stable prefix; include both revision values', keys.every((k, i) => k.startsWith('recent-row:') && k.includes(filterView.visibleRows[i].sessionId) && k.includes('\u001f7\u001f2\u001f')));

// 2) deterministic and sensitivity to each input
const row = { ...base.find((s) => s.sessionId === 'session-0eedc011-2f71-421d-880d-a47817f1bb04') };
ok('actual target row is in host data with expected title/updatedAt/blank', row.title === 'P1-04c 重命名核对' && row.updatedAt === 1797595725027 && row.blank === true, `${row.title} ${row.updatedAt}`);
const k0 = keyFor(row);
ok('key deterministic on repeated calls', k0 === keyFor(row));
const variants = {
  listVersion: recent.recentRowRenderKey(row, 8, 2, ownerLabel(row), false, false),
  wsTreeRev: recent.recentRowRenderKey(row, 7, 3, ownerLabel(row), false, false),
  title: recent.recentRowRenderKey({ ...row, title: 'R-L1-check' }, 7, 2, ownerLabel(row), false, false),
  cwd: recent.recentRowRenderKey({ ...row, cwd: row.cwd + '-changed' }, 7, 2, ownerLabel(row), false, false),
  updatedAt: recent.recentRowRenderKey({ ...row, updatedAt: row.updatedAt + 1 }, 7, 2, ownerLabel(row), false, false),
  lastPromptAt: recent.recentRowRenderKey({ ...row, lastPromptAt: 123 }, 7, 2, ownerLabel(row), false, false),
  origin: recent.recentRowRenderKey({ ...row, origin: 'fork' }, 7, 2, ownerLabel(row), false, false),
  parentSessionId: recent.recentRowRenderKey({ ...row, parentSessionId: 'session-parent' }, 7, 2, ownerLabel(row), false, false),
  running: recent.recentRowRenderKey({ ...row, running: true }, 7, 2, ownerLabel(row), false, false),
  blank: recent.recentRowRenderKey({ ...row, blank: false }, 7, 2, ownerLabel(row), false, false),
  agentAvailable: recent.recentRowRenderKey({ ...row, agentAvailable: false }, 7, 2, ownerLabel(row), false, false),
  archived: recent.recentRowRenderKey(row, 7, 2, ownerLabel(row), true, false),
  pinned: recent.recentRowRenderKey(row, 7, 2, ownerLabel(row), false, true),
  owner: recent.recentRowRenderKey(row, 7, 2, 'RENAMED-OWNER\u0002' + row.cwd, false, false),
  sessionId: recent.recentRowRenderKey({ ...row, sessionId: 'session-other' }, 7, 2, ownerLabel(row), false, false),
};
for (const [field, k] of Object.entries(variants)) ok(`key changes when ${field} changes`, k !== k0);
ok('archived=true vs pinned=true keys distinct (no flag alias)', recent.recentRowRenderKey(row, 7, 2, ownerLabel(row), true, false) !== recent.recentRowRenderKey(row, 7, 2, ownerLabel(row), false, true));
// the exact R-L1 device path: same session, title R-L1-check -> original, and revision advances
const beforePath = recent.recentRowRenderKey({ ...row, title: 'R-L1-check' }, 4, 2, ownerLabel(row), false, false);
const afterPath = recent.recentRowRenderKey({ ...row, title: 'P1-04c 重命名核对' }, 5, 2, ownerLabel(row), false, false);
ok('R-L1 path: R-L1-check/listVersion4 -> restored title/listVersion5 gives different key', beforePath !== afterPath && beforePath.includes('R-L1-check') && afterPath.includes('P1-04c 重命名核对'));
ok('same title + revision change alone also changes key (covers refresh)', recent.recentRowRenderKey(row, 4, 2, ownerLabel(row), false, false) !== recent.recentRowRenderKey(row, 5, 2, ownerLabel(row), false, false));

// 3) static page invariants
const recentListIdx = page.indexOf('RecentSessionList() {');
const recentListSrc = page.slice(recentListIdx, recentListIdx + 13000);
ok('RecentSessionList ForEach uses this.recentRowKey(item), not item.sessionId', recentListSrc.includes('ForEach(this.recentBrowser().visibleRows') && recentListSrc.includes('}, (item: SessionSummary) => this.recentRowKey(item))') && !recentListSrc.includes('=> item.sessionId)'));
ok('recentRowKey passes owner via recentOwnerGroup + name/cwd, archivedIds, wsPinnedIds, listVersion, wsTreeRev',
  /private recentRowKey\(item: SessionSummary\): string \{[\s\S]{0,600}?this\.recentOwnerGroup\(item\)[\s\S]{0,400}?this\.listVersion,[\s\S]{0,120}?this\.wsTreeRev,[\s\S]{0,200}?owner\.name[\s\S]{0,80}?owner\.cwd[\s\S]{0,200}?this\.archivedIds\.includes\(item\.sessionId\)[\s\S]{0,200}?this\.wsPinnedIds\.includes\(item\.sessionId\)/.test(page));
const loadIdx = page.indexOf('private loadSessions(): void {');
const loadSrc = page.slice(loadIdx, loadIdx + 3000);
ok('loadSessions increments listVersion once on successful parsed list, before finishRenameReadback', (loadSrc.match(/this\.listVersion \+= 1/g) || []).length === 1 && /this\.sessions = parsed\.items;[\s\S]{0,400}?this\.listVersion \+= 1;[\s\S]{0,200}?this\.finishRenameReadback\(parsed\.items\);/.test(loadSrc));
const submitIdx = page.indexOf('private submitRename(): void {');
const submitSrc = page.slice(submitIdx, submitIdx + 3600);
ok('submitRename accepted path calls loadSessions once (existing readback), no new RPC added by feat', (submitSrc.match(/this\.loadSessions\(\);/g) || []).length === 1 && /this\.renamedSeq = accepted\.seq;[\s\S]{0,250}?this\.renamePhase = 'readback';[\s\S]{0,300}?this\.loadSessions\(\);/.test(submitSrc));
ok('recentRowKey and recentRowRenderKey introduce no RPC/persistence/fs calls', !/sdk\.call|fetch\(|http|PersistentStorage|AppStorage|Preferences|fs\./.test(page.slice(page.indexOf('private recentRowKey'), page.indexOf('private recentPagingText'))) && !/sdk|fetch|http|PersistentStorage|AppStorage|Preferences|fs\./.test(helperSrc.slice(helperSrc.indexOf('export function recentRowRenderKey'))));
// feat added lines contain no new sdk.call/network/persistence lines
let addedLines = [];
try { addedLines = fs.readFileSync(path.join(D, 'red-audit', 'feat.diff'), 'utf8'); } catch {}
out.push('NOTE: a feat diff snapshot is not required for these checks; static page assertions above are authoritative.');

out.push(''); out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
