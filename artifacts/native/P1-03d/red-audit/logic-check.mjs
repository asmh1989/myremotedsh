// red-verifier P1-03d: independent helper checks + real 8-stage Host snapshot replay.
import fs from 'node:fs';
import path from 'node:path';
import {
  buildWorkspaceCreateArgs, buildWorkspaceRenameArgs, buildWorkspaceDeleteArgs, buildWorkspaceInsertBeforeArgs,
  workspaceCreatePathInputError, workspaceRenameInputCheck, planWorkspaceMove,
  parseWorkspaceCreateValue, parseWorkspaceValue, parseWorkspaceDeleteValue, parseWorkspaceOrderValue,
  classifyWorkspaceReadback, describeWorkspaceAdminFailure,
} from '../../../../app/entry/src/main/ets/core/workspaces/workspace-admin.ts';
import {
  HOST_UNGROUPED_KEY, buildOfficialProjectBrowser, isHostProjectGroupKey,
} from '../../../../app/entry/src/main/ets/core/sessions/session-project-tree.ts';

const ROOT = process.cwd();
const D = path.join(ROOT, 'artifacts/native/P1-03d');
const OUT = path.join(D, 'red-audit/logic-check.txt');
const L = []; let fails = 0;
const ok = (label, cond, extra = '') => { L.push((cond ? 'ok   ' : 'FAIL ') + label + (extra ? ' :: ' + extra : '')); if (!cond) { fails++; process.exitCode = 1; } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ALPHA = '0e71a541-f01e-4e3a-96a3-6522a429ab83';
const B = '0dc16202-9c2b-4968-8b92-f829ab296e62';
const A = '74bf1a10-0c11-4a26-9ed1-4f6b95305bac';

L.push('== red-verifier P1-03d independent logic check (workspace-admin + empty-project tree + 8 Host snapshots) ==', 'capturedAt: ' + new Date().toISOString());

// ---------- args builders: exact wire shapes ----------
const c = buildWorkspaceCreateArgs('  D:/dsh-fixtures/p1-03d/alpha  ');
ok('create args exact {request:{path}} and trims', eq(c, { request: { path: 'D:/dsh-fixtures/p1-03d/alpha' } }) && Object.keys(c.request).length === 1);
const r = buildWorkspaceRenameArgs(ALPHA, '  P1-03d 临时项目  ');
ok('rename args exact {request:{workspaceId,title}} and trims title only', eq(r, { request: { workspaceId: ALPHA, title: 'P1-03d 临时项目' } }));
const d = buildWorkspaceDeleteArgs(ALPHA);
ok('delete args exact {request:{workspaceId}}', eq(d, { request: { workspaceId: ALPHA } }));
const mAnchor = buildWorkspaceInsertBeforeArgs(ALPHA, A);
ok('insertBefore with anchor exact {request:{workspaceId,beforeWorkspaceId}}', eq(mAnchor, { request: { workspaceId: ALPHA, beforeWorkspaceId: A } }));
const mAppend = buildWorkspaceInsertBeforeArgs(ALPHA);
const mEmpty = buildWorkspaceInsertBeforeArgs(ALPHA, '');
ok('insertBefore omitted/empty anchor omits beforeWorkspaceId (append)', eq(mAppend, { request: { workspaceId: ALPHA } }) && eq(mEmpty, { request: { workspaceId: ALPHA } }) && !('beforeWorkspaceId' in mAppend.request));

// ---------- input checks ----------
ok('create path precheck: blank/whitespace error; nonblank ok', workspaceCreatePathInputError('   ').length > 0 && workspaceCreatePathInputError('D:/x') === '' && workspaceCreatePathInputError('  D:/x ') === '');
const rc1 = workspaceRenameInputCheck('   ', 'alpha', ['same-name']);
const rc2 = workspaceRenameInputCheck(' alpha ', 'alpha', ['same-name']);
const rc3 = workspaceRenameInputCheck('same-name', 'alpha', ['same-name']);
const rc4 = workspaceRenameInputCheck(' 新名 ', 'alpha', ['same-name']);
ok('rename precheck: blank error, unchanged, duplicate error, trimmed fresh ok', rc1.error.length > 0 && rc2.unchanged === true && rc3.error.includes('name-conflict') && rc3.error.length > 0 && rc4.error === '' && rc4.unchanged === false && rc4.title === '新名');

// ---------- move planning ----------
const P = (id, title) => ({ workspaceId: id, path: 'p-' + id, title, sessionIds: [], createdAt: '', updatedAt: '' });
const seq = (...ids) => ids.map((id, i) => P(id, 't' + i));
const pDown = planWorkspaceMove(seq(ALPHA, B, A), ALPHA, 'down');
ok('move-down first of 3: anchor=A, expected [B,alpha,A]', pDown && pDown.beforeWorkspaceId === A && eq(pDown.expectedOrder, [B, ALPHA, A]) && eq(pDown.args, { request: { workspaceId: ALPHA, beforeWorkspaceId: A } }));
const pUp = planWorkspaceMove(seq(B, ALPHA, A), ALPHA, 'up');
ok('move-up middle of 3: anchor=B, expected [alpha,B,A]', pUp && pUp.beforeWorkspaceId === B && eq(pUp.expectedOrder, [ALPHA, B, A]) && eq(pUp.args, { request: { workspaceId: ALPHA, beforeWorkspaceId: B } }));
const pBdown = planWorkspaceMove(seq(B, ALPHA, A), B, 'down');
ok('move-down B: anchor=A, expected [alpha,B,A]', pBdown && pBdown.beforeWorkspaceId === A && eq(pBdown.expectedOrder, [ALPHA, B, A]));
const pAppend = planWorkspaceMove(seq('a', 'b', 'c', 'd', 'e'), 'c', 'down');
ok('move-down middle 5: index+2 exists -> anchor e, expected [a,b,d,c,e]', pAppend && pAppend.beforeWorkspaceId === 'e' && eq(pAppend.expectedOrder, ['a', 'b', 'd', 'c', 'e']));
const pLastAppend = planWorkspaceMove(seq('a', 'b', 'c'), 'b', 'down');
ok('move-down penultimate 3: no index+2 -> append (no anchor), expected [a,c,b]', pLastAppend && pLastAppend.beforeWorkspaceId === '' && pLastAppend.args.request.beforeWorkspaceId === undefined && eq(pLastAppend.expectedOrder, ['a', 'c', 'b']));
ok('move end/unknown/duplicate/single/bad-direction => null', planWorkspaceMove(seq('a', 'b'), 'a', 'up') === null && planWorkspaceMove(seq('a', 'b'), 'b', 'down') === null && planWorkspaceMove(seq('a', 'b'), 'z', 'up') === null && planWorkspaceMove(seq('a', 'a'), 'a', 'down') === null && planWorkspaceMove(seq('a'), 'a', 'up') === null && planWorkspaceMove(seq('a', 'b'), 'a', 'left') === null);
const imm = seq('a', 'b', 'c'); const beforeImm = JSON.stringify(imm); planWorkspaceMove(imm, 'b', 'up');
ok('planWorkspaceMove does not mutate input', JSON.stringify(imm) === beforeImm);

// ---------- strict parsers ----------
const wv = { workspaceId: ALPHA, path: 'D:/x', title: 'alpha', sessionIds: [], createdAt: 't', updatedAt: 'u' };
const pc1 = parseWorkspaceCreateValue({ workspace: wv, created: true });
const pc2 = parseWorkspaceCreateValue({ workspace: wv, created: false });
ok('create parser accepts created true/false and returns fresh copy', pc1 && pc1.created === true && pc2 && pc2.created === false && pc1.workspace.workspaceId === ALPHA && pc1.workspace.sessionIds !== wv.sessionIds);
ok('create parser rejects missing/non-boolean created / malformed workspace', parseWorkspaceCreateValue({ workspace: wv }) === null && parseWorkspaceCreateValue({ workspace: wv, created: 'true' }) === null && parseWorkspaceCreateValue({ workspace: { ...wv, title: '' }, created: true }) === null && parseWorkspaceCreateValue({ workspace: { ...wv, path: '' }, created: true }) === null && parseWorkspaceCreateValue({ workspace: { ...wv, sessionIds: null }, created: true }) === null && parseWorkspaceCreateValue(null) === null);
ok('rename parser requires valid workspace', parseWorkspaceValue({ workspace: wv })?.workspaceId === ALPHA && parseWorkspaceValue({ workspace: { ...wv, workspaceId: '' } }) === null && parseWorkspaceValue({}) === null);
ok('delete parser accepts only {deleted:true}', parseWorkspaceDeleteValue({ deleted: true }) === true && parseWorkspaceDeleteValue({ deleted: false }) === false && parseWorkspaceDeleteValue({ deleted: 1 }) === false && parseWorkspaceDeleteValue(null) === false);
ok('order parser: nonempty unique nonempty strings', eq(parseWorkspaceOrderValue({ workspaceIds: [ALPHA, B, A] }), [ALPHA, B, A]) && parseWorkspaceOrderValue({ workspaceIds: [] }) === null && parseWorkspaceOrderValue({ workspaceIds: ['a', 'a'] }) === null && parseWorkspaceOrderValue({ workspaceIds: ['a', ''] }) === null && parseWorkspaceOrderValue({ workspaceIds: ['a', 1] }) === null && parseWorkspaceOrderValue({ workspaceIds: 'a' }) === null);

// ---------- readback classifier ----------
const T = (op, extra = {}) => ({ op, workspaceId: ALPHA, expectedTitle: 'alpha', expectedPath: 'D:/x', created: true, expectedOrder: [], ...extra });
const itemsOf = (...ids) => ids.map((id) => ({ ...P(id, id === ALPHA ? 'alpha' : 'same-name'), path: id === ALPHA ? 'D:/x' : 'p-' + id }));
const cl = (items, t) => classifyWorkspaceReadback(items, t);
ok('create verified only when first+title+path match (created:true)', cl(itemsOf(ALPHA, B, A), T('create')).kind === 'verified' && cl(itemsOf(B, ALPHA, A), T('create')).detail === 'order' && cl(itemsOf(ALPHA, B, A), T('create', { expectedTitle: 'wrong' })).detail === 'title' && cl(itemsOf(ALPHA, B, A), T('create', { expectedPath: 'D:/y' })).detail === 'path');
ok('create created:false does not require index 0 (documented idempotent case)', cl(itemsOf(B, ALPHA, A), T('create', { created: false })).kind === 'verified' && cl(itemsOf(B, A), T('create', { created: false })).kind === 'missing');
ok('rename requires title+path at same id, otherwise mismatch/missing', cl(itemsOf(B, ALPHA, A), T('rename')).kind === 'verified' && cl(itemsOf(B, ALPHA, A), T('rename', { expectedTitle: 'new' })).detail === 'title' && cl(itemsOf(B, ALPHA, A), T('rename', { expectedPath: 'D:/y' })).detail === 'path' && cl(itemsOf(B, A), T('rename')).kind === 'missing');
const expected = [ALPHA, B, A];
ok('move verified only on complete exact order; wrong order/count is mismatch', cl(itemsOf(ALPHA, B, A), T('move-up', { expectedOrder: expected })).kind === 'verified' && cl(itemsOf(B, ALPHA, A), T('move-up', { expectedOrder: expected })).detail === 'order' && cl(itemsOf(ALPHA, B), T('move-up', { expectedOrder: expected })).detail === 'order' && cl(itemsOf(B, A), T('move-up', { expectedOrder: expected })).kind === 'missing');
ok('delete verified only when id absent; still-present mismatch', cl(itemsOf(B, A), T('delete')).kind === 'verified' && cl(itemsOf(ALPHA, B, A), T('delete')).detail === 'still-present');
ok('failure mapping mentions no auto retry and covers invalid-path/name-conflict/not-found', ['invalid-path', 'name-conflict', 'not-found', 'gateway/internal', 'unknown/code'].every((code) => describeWorkspaceAdminFailure('create', 'workspace/' + code, 'x').includes('未自动重试') || describeWorkspaceAdminFailure('create', 'workspace/' + code, 'x').includes('未自动重试')) && describeWorkspaceAdminFailure('create', 'workspace/invalid-path', 'x').includes('未注册项目') && describeWorkspaceAdminFailure('rename', 'workspace/name-conflict', 'x').includes('name-conflict'));

// ---------- independent parsing of 8 author snapshots (not trusting the author summary) ----------
const files = ['before', 'after-create', 'after-rename', 'after-move-down', 'after-move-up', 'after-delete', 'after-restart', 'after-invalid'];
const docs = {}; for (const f of files) docs[f] = JSON.parse(fs.readFileSync(path.join(D, 'host-' + f + '.json'), 'utf8'));
const stage = { before: 'before', create: 'after-create', rename: 'after-rename', moveDown: 'after-move-down', moveUp: 'after-move-up', delete: 'after-delete', restart: 'after-restart', invalid: 'after-invalid' };
const orderOf = (x) => x.workspaceFollowBaseline.items.map((w) => w.workspaceId);
const expOrders = { before: [B, A], create: [ALPHA, B, A], rename: [ALPHA, B, A], moveDown: [B, ALPHA, A], moveUp: [ALPHA, B, A], delete: [B, A], restart: [B, A], invalid: [B, A] };
const expTitles = { before: ['same-name', 'same-name'], create: ['alpha', 'same-name', 'same-name'], rename: ['P1-03d 临时项目', 'same-name', 'same-name'], moveDown: ['same-name', 'P1-03d 临时项目', 'same-name'], moveUp: ['P1-03d 临时项目', 'same-name', 'same-name'], delete: ['same-name', 'same-name'], restart: ['same-name', 'same-name'], invalid: ['same-name', 'same-name'] };
let orderOk = true, titleOk = true, sessionsOk = true, baOk = true, apOk = true, countOk = true;
const baseSessions = JSON.stringify(docs.before.sessions);
const baseB = docs.before.workspaceFollowBaseline.items[0], baseA = docs.before.workspaceFollowBaseline.items[1];
for (const k of Object.keys(stage)) {
  const doc = docs[stage[k]];
  orderOk = orderOk && eq(orderOf(doc), expOrders[k]);
  titleOk = titleOk && eq(doc.workspaceFollowBaseline.items.map((w) => w.title), expTitles[k]);
  sessionsOk = sessionsOk && JSON.stringify(doc.sessions) === baseSessions;
  countOk = countOk && doc.count === 24 && doc.sessions.length === 24;
  apOk = apOk && eq(doc.workspaceFollowBaseline.archivedSessionIds, []) && eq(doc.workspaceFollowBaseline.pinnedSessionIds, []);
  const bRow = doc.workspaceFollowBaseline.items.find((w) => w.workspaceId === B), aRow = doc.workspaceFollowBaseline.items.find((w) => w.workspaceId === A);
  baOk = baOk && eq(bRow, baseB) && eq(aRow, baseA);
  if (k === 'create') { const al = doc.workspaceFollowBaseline.items[0]; ok('create stage alpha first: id/path/title/0 members', al.workspaceId === ALPHA && al.path === 'D:\\dsh-fixtures\\p1-03d\\alpha' && al.title === 'alpha' && eq(al.sessionIds, [])); }
  if (k === 'rename') { const al = doc.workspaceFollowBaseline.items[0]; ok('rename stage alpha title kept at index 0, path/sessionIds unchanged, 0 members', al.workspaceId === ALPHA && al.title === 'P1-03d 临时项目' && al.path === 'D:\\dsh-fixtures\\p1-03d\\alpha' && eq(al.sessionIds, [])); }
}
ok('8 snapshots: orders exact across 8 stages', orderOk);
ok('8 snapshots: titles exact across 8 stages', titleOk);
ok('8 snapshots: 24 sessions byte-identical to before at all 8 stages', sessionsOk && countOk);
ok('8 snapshots: B/A full workspace rows stable in all 8 stages', baOk);
ok('8 snapshots: archived/pinned [] at all stages', apOk);
ok('after-delete/restart/invalid stripped (count+sessions+baseline) == before; alpha absent', ['delete', 'restart', 'invalid'].every((k) => JSON.stringify({ count: docs[stage[k]].count, sessions: docs[stage[k]].sessions, workspaceFollowBaseline: docs[stage[k]].workspaceFollowBaseline }) === JSON.stringify({ count: docs.before.count, sessions: docs.before.sessions, workspaceFollowBaseline: docs.before.workspaceFollowBaseline })));
ok('after-invalid capturedAt differs from before (disclosed L16); same state', docs['after-invalid'].capturedAt !== docs.before.capturedAt && docs['after-invalid'].sanitized === true);
const capTimes = Object.values(docs).map((x) => x.capturedAt); ok('8 capturedAt distinct/monotonic', new Set(capTimes).size === 8 && capTimes.every((t, i) => i === 0 || t > capTimes[i - 1]));
const alphaAfter = Object.fromEntries(['after-create', 'after-rename', 'after-move-down', 'after-move-up'].map((f) => [f, docs[f].workspaceFollowBaseline.items.find((w) => w.workspaceId === ALPHA)]));
ok('alpha stages: 0 members throughout; after-delete/restart/invalid absent; fixture path exact', Object.values(alphaAfter).every((w) => w && eq(w.sessionIds, []) && w.path === 'D:\\dsh-fixtures\\p1-03d\\alpha') && ['after-delete', 'after-restart', 'after-invalid'].every((f) => !docs[f].workspaceFollowBaseline.items.some((w) => w.workspaceId === ALPHA)));
const beforeIds = new Set([...baseB.sessionIds, ...baseA.sessionIds]);
const ungBefore = docs.before.sessions.filter((s) => !beforeIds.has(s.sessionId)).map((s) => s.sessionId).sort();
const ungAfter = docs['after-create'].sessions.filter((s) => !new Set([...docs['after-create'].workspaceFollowBaseline.items.flatMap((w) => w.sessionIds)]).has(s.sessionId)).map((s) => s.sessionId).sort();
ok('ungrouped id set 18 identical before vs after-create; alpha empty adds no member', ungBefore.length === 18 && ungAfter.length === 18 && eq(ungBefore, ungAfter));
ok('all 24 rows have origin empty/undefined; blank 11; running 0', docs.before.sessions.every((s) => s.origin === undefined || s.origin === null || s.origin === '') && docs.before.sessions.filter((s) => s.blank).length === 11 && docs.before.sessions.filter((s) => s.running).length === 0);

// ---------- replay real snapshots through buildOfficialProjectBrowser ----------
const toProj = (w) => ({ workspaceId: w.workspaceId, path: w.path, title: w.title, sessionIds: w.sessionIds.slice(), createdAt: '', updatedAt: '' });
const replay = (f, extra = {}) => {
  const doc = docs[f]; const items = doc.workspaceFollowBaseline.items.map(toProj);
  // Raw snapshots keep title:null; the page's SessionSummary normalizes title to '' before helper use.
  const rows = doc.sessions.map((s) => ({ ...s, title: s.title === null ? '' : s.title }));
  return buildOfficialProjectBrowser(rows, extra.query || '', extra.filter || 'all', [], [], items, [], extra.includeEmpty === true);
};
const rb = replay('before', { includeEmpty: true }), rc = replay('after-create', { includeEmpty: true }), rd = replay('after-rename', { includeEmpty: true }), rmd = replay('after-move-down', { includeEmpty: true }), rmu = replay('after-move-up', { includeEmpty: true }), rdel = replay('after-delete', { includeEmpty: true }), rr = replay('after-restart', { includeEmpty: true }), ri = replay('after-invalid', { includeEmpty: true });
ok('replay before: B,A,ungrouped; 24 matched/total; blank 11; running 0', eq(rb.groups.map((g) => g.key), ['ws:' + B, 'ws:' + A, HOST_UNGROUPED_KEY]) && rb.matched === 24 && rb.total === 24 && rb.blank === 11 && rb.running === 0);
ok('replay after-create: alpha(empty),B,A,ungrouped; 24/18; alpha 0 rows; Host group count 3', eq(rc.groups.map((g) => g.key), ['ws:' + ALPHA, 'ws:' + B, 'ws:' + A, HOST_UNGROUPED_KEY]) && rc.matched === 24 && rc.groups[0].sessions.length === 0 && rc.groups[0].matchedCount === 0 && rc.groups[rc.groups.length - 1].matchedCount === 18);
ok('replay after-rename: alpha group name changed, count/order unchanged', eq(rd.groups.map((g) => g.key), ['ws:' + ALPHA, 'ws:' + B, 'ws:' + A, HOST_UNGROUPED_KEY]) && rd.groups[0].name === 'P1-03d 临时项目' && rd.groups[0].matchedCount === 0 && rd.matched === 24);
ok('replay after-move-down: B -> alpha -> A -> ungrouped; alpha empty', eq(rmd.groups.map((g) => g.key), ['ws:' + B, 'ws:' + ALPHA, 'ws:' + A, HOST_UNGROUPED_KEY]) && rmd.groups[1].sessions.length === 0 && rmd.groups[1].matchedCount === 0);
ok('replay after-move-up: alpha -> B -> A -> ungrouped', eq(rmu.groups.map((g) => g.key), ['ws:' + ALPHA, 'ws:' + B, 'ws:' + A, HOST_UNGROUPED_KEY]) && rmu.groups[0].sessions.length === 0);
ok('replay after-delete/restart/invalid: B,A,ungrouped; 24/18; identical group keys', ['after-delete', 'after-restart', 'after-invalid'].every((f) => eq(replay(f, { includeEmpty: true }).groups.map((g) => g.key), ['ws:' + B, 'ws:' + A, HOST_UNGROUPED_KEY]) && replay(f, { includeEmpty: true }).matched === 24));
ok('replay includeEmpty=false (legacy 7-arg) hides alpha on after-create', eq(replay('after-create', { includeEmpty: false }).groups.map((g) => g.key), ['ws:' + B, 'ws:' + A, HOST_UNGROUPED_KEY]));
ok('replay search/filter around empty alpha: query alpha -> 0 groups/hasNoMatch; filter blank -> hides alpha', replay('after-create', { includeEmpty: false, query: 'alpha' }).groups.length === 0 && replay('after-create', { includeEmpty: false, query: 'alpha' }).hasNoMatch === true && eq(replay('after-create', { includeEmpty: false, filter: 'blank' }).groups.map((g) => g.key), ['ws:' + B, 'ws:' + A, HOST_UNGROUPED_KEY]));
ok('replay archived-empty pool: includeEmpty=false -> no groups/emptyAll; includeEmpty=true not passed in archived view', buildOfficialProjectBrowser([], '', 'all', [], [], docs['after-create'].workspaceFollowBaseline.items.map(toProj), [], false).groups.length === 0 && buildOfficialProjectBrowser([], '', 'all', [], [], docs['after-create'].workspaceFollowBaseline.items.map(toProj), [], false).emptyAll === true);
ok('host group key helper works for ws:alpha; ungrouped not host key', isHostProjectGroupKey('ws:' + ALPHA) === true && isHostProjectGroupKey(HOST_UNGROUPED_KEY) === false);

L.push('FAIL count=' + fails + ' ; checks=' + L.filter((x) => x.startsWith('ok   ') || x.startsWith('FAIL ')).length);
fs.writeFileSync(OUT, L.join('\n') + '\n');
console.log(L.filter((x) => x.startsWith('FAIL ') || x.startsWith('FAIL count')).join('\n') || 'ALL OK ' + (L.length - 2));
