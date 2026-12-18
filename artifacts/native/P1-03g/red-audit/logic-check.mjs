// red-verifier P1-03g: independent logic/boundary checks for connection-detail helpers.
// Read-only: imports pure helpers; writes nothing.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = process.cwd();
const h = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/connection/connection-detail.ts')).href);
const { buildConnectionDetail, sanitizeOriginForDisplay, formatConnectionClock } = h;
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const base = {
  origin: 'http://2.0.1.2:3092', authority: '2.0.1.2:3092', phase: 'ready', generation: 1,
  listLoaded: true, listLoading: false, listError: '', sessionCount: 24,
  listFetchedAt: new Date(2026, 11, 18, 23, 28, 0).getTime(), listElapsedMs: 39, listVersion: 1,
  wsFollowState: 'ready', projectCount: 2, archivedCount: 0, pinnedCount: 0, wsTreeRev: 2,
};
out.push('== red-verifier P1-03g independent helper logic checks ==');
// --- sanitization ---
const sanit = {
  userinfoQueryFrag: sanitizeOriginForDisplay('http://alice:topsecret@2.0.1.2:3092/a?token=SEC?x=1#frag'),
  httpsUser: sanitizeOriginForDisplay('https://u:p@example.test:8443/x?q=1#h'),
  ipv6User: sanitizeOriginForDisplay('http://u:p@[::1]:3092/p?x#y'),
  noSchemeUser: sanitizeOriginForDisplay('alice:topsecret@2.0.1.2:3092?pairing=CODE#f'),
  noSchemePlain: sanitizeOriginForDisplay('2.0.1.2:3092?code=secret#x'),
  authorityUser: sanitizeOriginForDisplay('alice:topsecret@2.0.1.2:3092?pairing=CODE'),
  pathAt: sanitizeOriginForDisplay('http://2.0.1.2:3092/path@kept?q=SECRET#f'),
  blank: sanitizeOriginForDisplay('   '), empty: sanitizeOriginForDisplay(''),
  queryAt: sanitizeOriginForDisplay('http://2.0.1.2:3092?x=@secret'),
};
ok('userinfo/query/fragment stripped with scheme; scheme+host+path kept', sanit.userinfoQueryFrag === 'http://2.0.1.2:3092/a' && sanit.httpsUser === 'https://example.test:8443/x' && sanit.ipv6User === 'http://[::1]:3092/p');
ok('no-scheme userinfo stripped; plain host kept; authority query stripped', sanit.noSchemeUser === '2.0.1.2:3092' && sanit.noSchemePlain === '2.0.1.2:3092' && sanit.authorityUser === '2.0.1.2:3092');
ok('path is preserved (documented scheme+host+path); query with @ cannot leak; blank -> empty', sanit.pathAt === 'http://2.0.1.2:3092/path@kept' && sanit.queryAt === 'http://2.0.1.2:3092' && sanit.blank === '' && sanit.empty === '');
const markerView = buildConnectionDetail({ ...base, origin: 'http://alice:topsecret@2.0.1.2:3092/?q=SECRET_MARKER#frag', authority: 'alice:topsecret@2.0.1.2:3092?pairing=CODE', listError: 'RAW_ERROR_SECRET_MARKER' });
const mser = JSON.stringify(markerView);
ok('secret markers never appear in view (origin/authority/listError raw text not echoed)', markerView.originText === 'http://2.0.1.2:3092/' && markerView.authorityText === '2.0.1.2:3092' && !mser.includes('SECRET_MARKER') && !mser.includes('topsecret') && !mser.includes('pairing=CODE') && markerView.hasListError === true && !mser.includes('RAW_ERROR'));
// --- ready/state labels ---
const ready = buildConnectionDetail(base);
ok('ready/loaded: labels, counts, generation, clock, version, refresh enabled', ready.statusLabel === '已连通' && ready.statusDetail === '只读链路可用 · 连接代次 #1' && ready.listLabel === '会话：已加载 24 条' && ready.listDetail === '刷新于 12-18 23:28 · 39 ms · 列表版本 #1' && ready.projectLabel === 'Host 项目基线已就绪' && ready.projectDetail === 'Host 项目 2 个 · Host 置顶 0 个 · 已归档 0 个 · 树版本 #2' && ready.canRefresh === true && ready.projectNote === '' && ready.hasListError === false);
const loading = buildConnectionDetail({ ...base, listLoading: true, listLoaded: false, listFetchedAt: 0 });
ok('loading: label/refresh disabled/hasListError false; loading detail mentions existing session/list', loading.listLabel === '会话：正在刷新…' && loading.listDetail.includes('正在刷新') && loading.canRefresh === false && loading.hasListError === false);
const failed = buildConnectionDetail({ ...base, listError: 'network', listLoaded: false, listFetchedAt: 0, listElapsedMs: 9 });
ok('failed: label/flag; manual retry re-enabled when phase ready & not loading; error text not echoed', failed.listLabel === '会话：上次刷新失败' && failed.hasListError === true && failed.canRefresh === true && !JSON.stringify(failed).includes('network'));
const failedLoading = buildConnectionDetail({ ...base, listError: 'network', listLoading: true });
ok('loading + stale error: loading takes precedence, error flag true, refresh disabled', failedLoading.listLabel === '会话：正在刷新…' && failedLoading.hasListError === true && failedLoading.canRefresh === false);
const phases = { probing: '正在校验…', unauthorized: '需要重新配对', forbidden: '访问被拒绝', 'network-error': '网络不可达', 'server-error': '服务暂时不可用', 'protocol-error': '协议异常', idle: '尚未校验', 'bad-media': '链路异常' };
ok('8 non-ready/unknown phase labels map; all refresh disabled; statusDetail says not ready', Object.entries(phases).every(([p, l]) => { const v = buildConnectionDetail({ ...base, phase: p }); return v.statusLabel === l && v.canRefresh === false && v.statusDetail.includes('链路未就绪'); }));
const follow = { connecting: '正在读取 Host 项目基线…', error: 'Host 项目基线读取失败（本机降级显示）', off: 'Host 项目基线未启用', ready: 'Host 项目基线已就绪' };
ok('wsFollowState 4 states map; projectNote only ready+0 projects; 0 projects note explicit', Object.entries(follow).every(([s, l]) => buildConnectionDetail({ ...base, wsFollowState: s, projectCount: 0 }).projectLabel === l) && buildConnectionDetail({ ...base, projectCount: 0 }).projectNote.includes('当前没有 Host 项目') && buildConnectionDetail({ ...base, projectCount: 0 }).projectNote.includes('本机 cwd 降级') && ['connecting', 'error', 'off'].every((s) => buildConnectionDetail({ ...base, wsFollowState: s, projectCount: 0 }).projectNote === ''));
ok('unloaded/zero timestamp: 尚未加载 / 尚未刷新; clock(0)="—"; valid clock format MM-DD HH:mm', buildConnectionDetail({ ...base, listLoaded: false, listFetchedAt: 0, sessionCount: 0 }).listLabel === '会话：尚未加载' && buildConnectionDetail({ ...base, listLoaded: false, listFetchedAt: 0, sessionCount: 0 }).listDetail === '尚未刷新 · 列表版本 #1' && formatConnectionClock(0) === '—' && formatConnectionClock(new Date(2026, 0, 2, 3, 4, 5).getTime()) === '01-02 03:04');
ok('non-zero archived/pinned counts rendered; tree revision shown; generation 0 still shown as #0', (() => { const v = buildConnectionDetail({ ...base, archivedCount: 3, pinnedCount: 5, wsTreeRev: 9, generation: 0 }); return v.projectDetail === 'Host 项目 2 个 · Host 置顶 5 个 · 已归档 3 个 · 树版本 #9' && v.statusDetail.includes('连接代次 #0'); })());
const snap = JSON.stringify(base); const a = buildConnectionDetail(base), b = buildConnectionDetail(base);
ok('pure/stable/no mutation; plain unfrozen object', eq(a, b) && JSON.stringify(base) === snap && Object.isFrozen(a) === false && a !== b);
// --- explicitly-recorded low-risk boundary observations (not failures) ---
const plainPathAt = sanitizeOriginForDisplay('2.0.1.2:3092/path@x');
const nanClock = formatConnectionClock(Number.NaN);
out.push(`LOW-OBS sanitize scheme-less value with @ in path -> ${JSON.stringify(plainPathAt)} (normal origin/authority have no path/@; not a must-fix)`);
out.push(`LOW-OBS formatConnectionClock(NaN) -> ${JSON.stringify(nanClock)} (page supplies Date.now()/0 only; not a must-fix)`);
out.push(''); out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
