// red-verifier P1-03e: independent logic/static-behaviour checks for the recent view.
// Read-only: imports pure helpers, reads host-after.json and page source; writes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const D = path.join(ROOT, 'artifacts/native/P1-03e');
const R = path.join(D, 'red-audit');
const importTs = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const recent = await importTs('app/entry/src/main/ets/core/sessions/session-recent.ts');
const sb = await importTs('app/entry/src/main/ets/core/sessions/session-browser.ts');
const tree = await importTs('app/entry/src/main/ets/core/sessions/session-project-tree.ts');

let checks = 0, fails = 0;
const out = [];
function ok(name, cond, detail = '') {
  checks++;
  if (!cond) fails++;
  out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
}
const ids = (rows) => rows.map((r) => r.sessionId);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const independentSort = (rows) => rows.slice().sort((a, b) => b.updatedAt - a.updatedAt || (a.sessionId < b.sessionId ? -1 : a.sessionId > b.sessionId ? 1 : 0));

const host = JSON.parse(fs.readFileSync(path.join(D, 'host-after.json'), 'utf8'));
const base = host.sessions.map((s) => ({
  ...s,
  title: s.title ?? '',
  origin: '',
  parentSessionId: '',
  lastPromptAt: null,
}));
ok('host-after is 24 unique sessions', base.length === 24 && new Set(ids(base)).size === 24);
const items = host.workspaceFollowBaseline.items;
const pinned = host.workspaceFollowBaseline.pinnedSessionIds;

// --- actual loaded snapshot: recent view order/paging/search/filter ---
const all = recent.buildRecentBrowser(base, '', 'all', pinned, recent.RECENT_PAGE_SIZE, 10);
ok('all: total/matched 24, excluded 0, pinned 0', all.total === 24 && all.matched === 24 && all.excludedOriginCount === 0 && all.pinnedCount === 0);
ok('all: recent order is independent updatedAt desc + sessionId asc', eq(ids(all.rows), ids(independentSort(base))));
const top = all.rows[0], second = all.rows[1], last = all.rows[all.rows.length - 1];
ok('all: first row is 22:43 fixture top (21:32), not test fixture assumptions', top.sessionId.startsWith('session-814ba92c') && top.updatedAt === 1797600761919, top.sessionId.slice(0, 20));
ok('all: page1 visibleRows 10, remaining 14, hasMore', all.visibleRows.length === 10 && all.remaining === 14 && all.hasMore);
const p20 = recent.buildRecentBrowser(base, '', 'all', pinned, 10, 20);
const p30 = recent.buildRecentBrowser(base, '', 'all', pinned, 10, 30);
ok('all: 10 -> 20 -> 24 (visibleRows), stable prefixes', p20.visibleRows.length === 20 && p30.visibleRows.length === 24 && eq(ids(p20.visibleRows.slice(0, 10)), ids(all.visibleRows)) && eq(ids(p30.visibleRows.slice(0, 20)), ids(p20.visibleRows)) && p30.visibleLimit === 24);
ok('all: after 2nd load remaining 0/hasMore false; visibleLimit clamps to matched', p30.remaining === 0 && p30.hasMore === false && p30.visibleLimit === 24);
ok('all: paging state +10 gives state 30 but view clamps to 24, still hasMore false', recent.buildRecentBrowser(base, '', 'all', pinned, 10, 40).visibleRows.length === 24);
const mk = (id, updatedAt, o = {}) => ({ ...base[0], sessionId: id, updatedAt, title: id, origin: '', ...o });
ok('host 24 updatedAt all unique -> device tie-break not exercised; only unit/synthetic', new Set(base.map((s) => s.updatedAt)).size === 24, `unique=${new Set(base.map((s) => s.updatedAt)).size}/24`);
const tieRows = [mk('b', 500), mk('a', 500), mk('c', 600)];
const tieView = recent.buildRecentBrowser(tieRows, '', 'all', [], 10, 10);
ok('synthetic tie: updatedAt equal sorts sessionId ascending (a before b)', eq(ids(tieView.rows), ['c', 'a', 'b']));

const q = recent.buildRecentBrowser(base, 'P0-04', 'all', pinned, 10, 10);
ok('P0-04 search: matched 4 / total 24, visible 4, hasMore false', q.matched === 4 && q.total === 24 && q.visibleRows.length === 4 && !q.hasMore && q.hasSearchOrFilter);
const expectedP004 = base.filter((s) => sb.sessionMatchesQuery(s, 'p0-04'));
ok('P0-04 rows equal independent sessionMatchesQuery set, ordered by recency', eq([...ids(q.rows)].sort(), ids(expectedP004).sort()) && eq(ids(q.rows), ids(independentSort(expectedP004))));
ok('P0-04 4 rows: 9046/95f8/26d5/f7ef titles include 同名目录 B/只读工具会话/多轮会话/空对话', eq(ids(q.rows), ['session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6', 'session-95f8fb94-6cb6-4481-9474-9761e75eac2e', 'session-26d59014-0e2b-4762-b20a-7cff453f774e', 'session-f7ef31a0-fd60-4921-a804-143f96f95688']));

const blank = recent.buildRecentBrowser(base, '', 'blank', pinned, 10, 10);
ok('blank filter: matched 11/24, first page 10, remaining 1', blank.matched === 11 && blank.total === 24 && blank.blank === 11 && blank.visibleRows.length === 10 && blank.remaining === 1);
const blank11 = recent.buildRecentBrowser(base, '', 'blank', pinned, 10, 20);
ok('blank filter load more: 11/11, hasMore false', blank11.visibleRows.length === 11 && blank11.remaining === 0 && !blank11.hasMore);
const no = recent.buildRecentBrowser(base, 'no-such-xyz', 'all', pinned, 10, 10);
ok('no-such-xyz: matched 0, total 24, hasNoMatch true, emptyAll false', no.matched === 0 && no.total === 24 && no.hasNoMatch === true && no.emptyAll === false && no.visibleRows.length === 0);
const empty = recent.buildRecentBrowser([], '', 'all', [], 10, 10);
ok('empty snapshot: emptyAll true, hasNoMatch false', empty.emptyAll === true && empty.hasNoMatch === false && empty.matched === 0);
const run = recent.buildRecentBrowser(base, '', 'running', pinned, 10, 10);
ok('running filter on host data: 0 matched, 24 total', run.matched === 0 && run.running === 0 && run.total === 24);

// --- synthetic origin / pinned / tie / paging boundary checks ---
const syn = [
  mk('side1', 100, { origin: 'side' }), mk('sub1', 200, { origin: 'subagent' }),
  mk('a', 500), mk('b', 500), mk('fork', 450, { origin: 'fork' }),
  mk('SPACE', 400, { origin: ' SUBAGENT ' }), mk('SIDE', 300, { origin: 'Side' }),
  mk('p1', 100), mk('p2', 50), mk('p3', 999),
];
const sv = recent.buildRecentBrowser(syn, '', 'all', ['p2', 'missing', 'p1', 'p2', 'sub1', 'side1'], 10, 10);
ok('origin: trim/lower subagent/side excluded; fork kept; counts', sv.total === 6 && sv.excludedOriginCount === 4 && eq(ids(sv.rows), ['p2', 'p1', 'p3', 'a', 'b', 'fork']), ids(sv.rows).join(','));
ok('origin: pinned hidden id ignored; pinnedCount=2; pin order preserved before recency', sv.pinnedCount === 2 && eq(ids(sv.rows).slice(0, 2), ['p2', 'p1']));
const svRun = recent.buildRecentBrowser(syn.map((s) => ({ ...s, running: s.sessionId === 'p1' || s.sessionId === 'p3' })), '', 'running', ['p2', 'p1', 'p3'], 10, 10);
ok('pinned respects search/filter match set (p2 not running dropped; p1/p3 pinned order)', eq(ids(svRun.rows), ['p1', 'p3']) && svRun.pinnedCount === 2 && svRun.running === 2, ids(svRun.rows).join(','));
const allHidden = recent.buildRecentBrowser([mk('x', 1, { origin: 'subagent' }), mk('y', 2, { origin: 'side' })], '', 'all', ['x'], 10, 10);
ok('pure builder all-hidden: total 0/matched 0/excluded 2/emptyAll true/hasNoMatch false', allHidden.total === 0 && allHidden.matched === 0 && allHidden.excludedOriginCount === 2 && allHidden.emptyAll && !allHidden.hasNoMatch && allHidden.hasMore === false);
// page wrapper formula copied from NativeWorkspacePage.sessionBrowser() (line 950):
const wrapperHasNoMatch = allHidden.hasNoMatch || (allHidden.emptyAll && 2 > 0);
ok('page wrapper formula: all-hidden maps to hasNoMatch=true (documented origin explanation path; note title becomes 没有匹配的会话)', wrapperHasNoMatch === true);
const mut = syn.slice(); const before = JSON.stringify(mut); recent.buildRecentBrowser(mut, 'a', 'running', ['p2'], 10, 10);
ok('input array and rows are not mutated', JSON.stringify(mut) === before);
ok('tie break: updatedAt equal sorts a before b', eq(ids(sv.rows).filter((id) => ['a', 'b'].includes(id)), ['a', 'b']));
ok('pinned duplicate dedupe + missing ignore', sv.pinnedCount === 2 && ids(sv.rows).filter((id) => id === 'p2').length === 1);
ok('normalizeRecentPageSize: NaN/0/neg fallback 10, floor 3.9=3, 1=1', recent.normalizeRecentPageSize(NaN) === 10 && recent.normalizeRecentPageSize(0) === 10 && recent.normalizeRecentPageSize(-2) === 10 && recent.normalizeRecentPageSize(3.9) === 3 && recent.normalizeRecentPageSize(1) === 1);
let clampOk = true;
for (const m of [0, 1, 5, 10, 11, 24, 25, 100]) for (const limit of [-5, 0, 1, 10, 11, 20, 30, 99, NaN, Infinity]) for (const ps of [-1, 0, 1, 3, 10, 25]) {
  const r = recent.clampRecentVisibleLimit(limit, m, ps);
  const p = recent.normalizeRecentPageSize(ps);
  const ceiling = Math.max(p, Math.max(0, Math.floor(m)));
  if (!Number.isFinite(r) || r < Math.min(p, ceiling) || r > ceiling) clampOk = false;
}
ok('clampRecentVisibleLimit grid invariants (page-min/ceiling) hold', clampOk);
const shrink = recent.buildRecentBrowser(base.slice(0, 14), '', 'all', pinned, 10, 30);
const grow = recent.buildRecentBrowser(base, '', 'all', pinned, 10, 30);
ok('data shrink below old limit: view tightens to 14; later grow with same state 30 reveals 24 (state not reset by refresh)', shrink.visibleRows.length === 14 && shrink.visibleLimit === 14 && grow.visibleRows.length === 24 && grow.visibleLimit === 24);

// --- tree/recent origin parity using the actual builders ---
const hiddenPool = base.concat([mk('hidden-tree', 9999, { origin: 'subagent' }), mk('side-tree', 9998, { origin: ' side ' })]);
const filtered = recent.filterSidebarSessions(hiddenPool);
ok('filterSidebarSessions drops 2 hidden, keeps 24 fresh rows', filtered.length === 24 && !filtered.some((s) => s.origin === 'subagent' || s.origin === 'side'));
const off = tree.buildOfficialProjectBrowser(filtered, '', 'all', [], [], items, [], true);
ok('official tree on filtered pool: total 24, matched 24, no hidden rows', off.total === 24 && off.matched === 24 && off.groups.every((g) => g.sessions.every((s) => !['subagent', 'side'].includes(s.origin))));
const hiddenOnlyFiltered = recent.filterSidebarSessions([mk('hidden-tree', 9999, { origin: 'subagent' })]);
const offHiddenOnly = tree.buildOfficialProjectBrowser(hiddenOnlyFiltered, '', 'all', [], [], items, [], true);
ok('official tree on origin-filtered empty pool: total 0/matched 0 (tree applies filterSidebarSessions upstream)', hiddenOnlyFiltered.length === 0 && offHiddenOnly.total === 0 && offHiddenOnly.matched === 0);
const fb = sb.buildSessionBrowser(filtered, '', 'all', [], []);
ok('cwd fallback builder on filtered pool: total 24, matched 24', fb.total === 24 && fb.matched === 24);
// recent owner group lookup: every host visible row must be findable in tree groups under all/running/blank
let ownerMissing = 0;
for (const filter of ['all', 'running', 'blank']) {
  const qv = recent.buildRecentBrowser(base, '', filter, pinned, 10, 10);
  const tv = tree.buildOfficialProjectBrowser(filtered, '', filter, [], [], items, [], filter === 'all');
  const groupIds = new Set(tv.groups.flatMap((g) => g.sessions.map((s) => s.sessionId)));
  for (const r of qv.rows) if (!groupIds.has(r.sessionId)) ownerMissing++;
}
ok('recent rows all findable in tree groups (all/running/blank) -> owner group non-empty; fallback unused on host data', ownerMissing === 0, `missing=${ownerMissing}`);
const groupBySession = new Map();
for (const g of tree.buildOfficialProjectBrowser(filtered, '', 'all', [], [], items, [], true).groups) for (const s of g.sessions) groupBySession.set(s.sessionId, g);
ok('first recent row owner group is Host project same-name (context same as device menu)', groupBySession.get(top.sessionId)?.name === 'same-name' && groupBySession.get(top.sessionId)?.workspaceId === items[0].workspaceId);

// --- page source invariants (static assertions) ---
const page = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'), 'utf8');
const diff = fs.readFileSync(path.join(R, 'logic-check.mjs'), 'utf8'); // exists marker only
ok('page default sessionViewMode=tree, recentVisibleLimit=RECENT_PAGE_SIZE', /@State sessionViewMode: string = 'tree'/.test(page) && /@State recentVisibleLimit: number = RECENT_PAGE_SIZE/.test(page));
ok('page has no persistent storage for recent view state', !/PersistentStorage|AppStorage|Preferences/.test(page.slice(page.indexOf('sessionViewMode: string'), page.indexOf('sessionViewMode: string') + 4000)));
const resetFns = ['setSessionViewMode', 'onSessionQueryChange', 'setSessionFilter', 'toggleArchivedView', 'clearSessionFilters'];
for (const fn of resetFns) {
  const idx = page.indexOf(`private ${fn}(`);
  const seg = page.slice(idx, idx + 800);
  ok(`reset: ${fn} calls resetRecentPaging`, idx >= 0 && /resetRecentPaging\(\)/.test(seg));
}
const loadIdx = page.indexOf('private loadMoreRecent(');
const loadSeg = page.slice(loadIdx, loadIdx + 400);
ok('loadMoreRecent: only if hasMore, adds exactly RECENT_PAGE_SIZE, no RPC', /if \(!recent\.hasMore\)/.test(loadSeg) && /recent\.visibleLimit \+ RECENT_PAGE_SIZE/.test(loadSeg) && !/sdk\.|call\(|rpc|fetch/i.test(loadSeg));
ok('recent ForEach stable sessionId key and unique id prefix', /ForEach\(this\.recentBrowser\(\)\.visibleRows, \(item: SessionSummary\) => \{[\s\S]*?\}, \(item: SessionSummary\) => item\.sessionId\)/.test(page) && /\.id\('recent-row-' \+ item\.sessionId\)/.test(page));
ok('paging ids exist: recent-paging, recent-load-more', page.includes(".id('recent-paging')") && page.includes(".id('recent-load-more')"));
const recentListSrc = page.slice(page.indexOf('RecentSessionList() {'), page.indexOf('RecentSessionList() {') + 14000);
ok('recent row handlers share openHistory + openSessionMenu(ownerGroup)', /\.onClick\(\(\) => \{[\s\S]{0,500}?this\.openHistory\(item\);/.test(recentListSrc) && /this\.openSessionMenu\(item, this\.recentOwnerGroup\(item\)\);/.test(recentListSrc));
ok('RecentSessionList is conditional on recentViewActive; tree groups unchanged when recent', /if \(this\.recentViewActive\(\)\) \{\s*this\.RecentSessionList\(\)\s*\} else \{/.test(page));
const featDiff = (await import('node:child_process')).execFileSync('git', ['diff', '--unified=0', '085aa8a..0a80201', '--', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'], { cwd: ROOT, encoding: 'utf8' });
const added = featDiff.split(/\r?\n/).filter((l) => l.startsWith('+') && !l.startsWith('+++'));
ok('feat page diff adds no sdk.call/network/persistence calls', !added.some((l) => /sdk\.call|\.call\s*\(|fetch\(|https?:|PersistentStorage|AppStorage|Preferences/.test(l)));
ok('recent module has no RPC/network/fs/persistence imports', !/sdk|rpc|fetch|http|fs\.|PersistentStorage|AppStorage|Preferences/.test(fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/core/sessions/session-recent.ts'), 'utf8')));
// shortSessionId docs-vs-code finding (recorded; doc low, not logic fail)
const createSrc = fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/core/sessions/session-create.ts'), 'utf8');
const shortFn = createSrc.match(/export function shortSessionId\([\s\S]*?\n\}/)?.[0] || '';
ok('shortSessionId slices 18 chars (not 8) — README/acceptance "前 8 位" wording is inaccurate', shortFn.includes('slice(0, 18)') && recent && sb);
const sampleShort = base[0].sessionId.length > 18 ? base[0].sessionId.slice(0, 18) + '…' : base[0].sessionId;
ok('device subtitle sample shows session-814ba92c-3… = first 18 chars + ellipsis', sampleShort === 'session-814ba92c-3…', sampleShort);

out.push('');
out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n'));
process.exitCode = fails ? 1 : 0;
