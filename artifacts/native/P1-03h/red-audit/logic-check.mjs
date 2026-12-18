// red-verifier P1-03h: independent logic checks for empty-tree official mode and first-project entry.
// Read-only: imports pure helpers, reads host snapshots; writes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = process.cwd(), D = path.join(ROOT, 'artifacts/native/P1-03h');
const imp = (r) => import(pathToFileURL(path.join(ROOT, r)).href);
const wa = await imp('app/entry/src/main/ets/core/workspaces/workspace-admin.ts');
const tree = await imp('app/entry/src/main/ets/core/sessions/session-project-tree.ts');
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
out.push('== red-verifier P1-03h independent logic checks ==');
const entry = (o = {}) => ({ disposed: false, wsFollowState: 'ready', showArchived: false, createBusy: false, renameBusy: false, renameOpen: false, sessionMenuOpen: false, archiveBusy: false, archiveOpen: false, projectMenuOpen: false, projectAdminBusy: false, projectAdminOpen: false, ...o });
ok('workspaceTreeIsOfficial: only ready true; off/connecting/error/disconnected/unknown/empty false', wa.workspaceTreeIsOfficial('ready') === true && ['off', 'connecting', 'error', 'disconnected', 'ready ', '', 'unknown'].every((s) => wa.workspaceTreeIsOfficial(s) === false));
const base = entry();
ok('canOpenWorkspaceCreate default ready (0 projects/no project count) true; state has no project-count/wsItems field', wa.canOpenWorkspaceCreate(base) === true && !('projectCount' in base) && !('wsItems' in base));
const guards = ['createBusy', 'renameBusy', 'renameOpen', 'sessionMenuOpen', 'archiveBusy', 'archiveOpen', 'projectMenuOpen', 'projectAdminBusy', 'projectAdminOpen'];
ok('all 9 busy/dialog/menu guards block entry individually', guards.length === 9 && guards.every((g) => wa.canOpenWorkspaceCreate(entry({ [g]: true })) === false));
ok('disposed / showArchived / non-ready state block entry', wa.canOpenWorkspaceCreate(entry({ disposed: true })) === false && wa.canOpenWorkspaceCreate(entry({ showArchived: true })) === false && ['off', 'connecting', 'error', 'disconnected', ''].every((s) => wa.canOpenWorkspaceCreate(entry({ wsFollowState: s })) === false));
function oldGuard(s, projectCount) { return !s.disposed && s.wsFollowState === 'ready' && projectCount > 0 && !s.showArchived && !s.createBusy && !s.renameBusy && !s.renameOpen && !s.sessionMenuOpen && !s.archiveBusy && !s.archiveOpen && !s.projectMenuOpen && !s.projectAdminBusy && !s.projectAdminOpen; }
let eqNonEmpty = true, readyZeroMatchesExpected = true, otherDiff = true;
for (const ws of ['ready', 'off', 'connecting', 'error']) for (const flag of [...guards, 'disposed', 'showArchived']) for (const v of [false, true]) {
  const s = entry({ [flag]: v, wsFollowState: ws });
  const n = wa.canOpenWorkspaceCreate(s), o2 = oldGuard(s, 2), o0 = oldGuard(s, 0);
  if (n !== o2) eqNonEmpty = false;
  const expectedReadyZero = !s.disposed && !s.showArchived && guards.every((g) => !s[g]);
  if (ws === 'ready' && n !== expectedReadyZero) readyZeroMatchesExpected = false;
  if (ws !== 'ready' && n !== o0) otherDiff = false;
}
// For ready + non-zero projects new == old for all guard combinations (sampled flags); for ready + 0 projects only intended differences are unguarded cases.
const allGuardsReadyZero = guards.every((g) => wa.canOpenWorkspaceCreate(entry({ [g]: true })) === oldGuard(entry({ [g]: true }), 0));
ok('guard equivalence: with >0 projects new == old for sampled state/guard matrix; non-ready new == old; ready+0 projects opens only when no guard (intended MF-1 fix)', eqNonEmpty && allGuardsReadyZero && otherDiff && readyZeroMatchesExpected, `eqNonEmpty=${eqNonEmpty} otherDiff=${otherDiff} readyZero=${readyZeroMatchesExpected}`);
// --- empty-tree derivation ---
const hb = JSON.parse(fs.readFileSync(path.join(D, 'host-empty-before.json'), 'utf8'));
const ha = JSON.parse(fs.readFileSync(path.join(D, 'host-empty-after.json'), 'utf8'));
const sessions = hb.sessions.map((s) => ({ ...s, title: s.title ?? '', origin: '', parentSessionId: '', lastPromptAt: null }));
const emptyItems = hb.workspaceFollowBaseline.items;
const oneItems = ha.workspaceFollowBaseline.items;
const hostCount = (b) => b.groups.filter((g) => g.key.startsWith('host-project:') || (!g.isNoProject && g.key !== '__host_ungrouped__')).length;
const ungrouped = (b) => { const g = b.groups.find((x) => x.isNoProject); return g ? g.matchedCount : 0; };
const b0 = tree.buildOfficialProjectBrowser(sessions, '', 'all', [], [], emptyItems, [], true);
ok('0 projects: official tree yields exactly one 未分组 group with 24 sessions; host groups 0; groupingModeLabel text 0+24', emptyItems.length === 0 && sessions.length === 24 && b0.groups.length === 1 && b0.groups[0].isNoProject === true && b0.groups[0].matchedCount === 24 && b0.total === 24 && hostCount(b0) === 0 && ungrouped(b0) === 24 && `项目树：Host 项目 ${hostCount(b0)} 个 + 未分组会话 ${ungrouped(b0)} 个（workspace/follow）` === '项目树：Host 项目 0 个 + 未分组会话 24 个（workspace/follow）');
const b1 = tree.buildOfficialProjectBrowser(sessions, '', 'all', [], [], oneItems, [], true);
ok('1 empty project (created, 0 members) + 24 sessions: project group first (0 matched), ungrouped 24; host groups 1; label 1+24', oneItems.length === 1 && oneItems[0].title === 'dsh-native-p103h-fixture' && oneItems[0].sessionIds.length === 0 && b1.groups.length === 2 && !b1.groups[0].isNoProject && b1.groups[0].matchedCount === 0 && b1.groups[1].isNoProject === true && b1.groups[1].matchedCount === 24 && hostCount(b1) === 1 && ungrouped(b1) === 24, `groups=${b1.groups.map((g) => g.key + ':' + g.matchedCount).join(',')}`);
const b1filtered = tree.buildOfficialProjectBrowser(sessions, '', 'all', [], [], oneItems, [], false);
ok('includeEmptyProjects=false (filter/archived-like) hides the 0-session project group, leaves ungrouped 24 (existing P1-03d rule)', b1filtered.groups.length === 1 && b1filtered.groups[0].isNoProject === true && b1filtered.groups[0].matchedCount === 24 && hostCount(b1filtered) === 0);
const b1search = tree.buildOfficialProjectBrowser(sessions, 'no-such-xyz', 'all', [], [], oneItems, [], true);
ok('0 projects/search no match: no groups, hasNoMatch true, no crash; 0 projects/0 sessions: no groups, emptyAll true, hasNoMatch false', tree.buildOfficialProjectBrowser(sessions, 'no-such-xyz', 'all', [], [], emptyItems, [], true).groups.length === 0 && tree.buildOfficialProjectBrowser(sessions, 'no-such-xyz', 'all', [], [], emptyItems, [], true).hasNoMatch === true && tree.buildOfficialProjectBrowser([], '', 'all', [], [], emptyItems, [], true).groups.length === 0 && tree.buildOfficialProjectBrowser([], '', 'all', [], [], emptyItems, [], true).emptyAll === true && tree.buildOfficialProjectBrowser([], '', 'all', [], [], emptyItems, [], true).hasNoMatch === false);
const b0pinned = tree.buildOfficialProjectBrowser(sessions, '', 'all', ['p1'], [], emptyItems, [], true);
ok('0 projects with a collapsed/pinned existing key does not break: still ungrouped 24', b0pinned.groups.length === 1 && ungrouped(b0pinned) === 24);
// --- first create readback ---
const created = oneItems[0];
const mk = (items) => ({ op: 'create', workspaceId: created.workspaceId, expectedTitle: created.title, expectedPath: created.path, expectedOrder: [], created: true });
const other = { workspaceId: 'other-project', title: 'other', path: 'D:\\other', sessionIds: [] };
const r1 = wa.classifyWorkspaceReadback([created], mk());
const r2 = wa.classifyWorkspaceReadback([other, created], mk());
const r3 = wa.classifyWorkspaceReadback([{ ...created, title: 'wrong' }], mk());
const r4 = wa.classifyWorkspaceReadback([{ ...created, path: 'D:\\wrong' }], mk());
const r5 = wa.classifyWorkspaceReadback([], mk());
ok('first create readback: [created] -> verified/index 0/count 1; later index -> order mismatch; title/path mismatch; missing', r1.kind === 'verified' && r1.workspaceIndex === 0 && r1.workspaceCount === 1 && r2.kind === 'mismatch' && r2.detail === 'order' && r3.kind === 'mismatch' && r3.detail === 'title' && r4.kind === 'mismatch' && r4.detail === 'path' && r5.kind === 'missing');
ok('first create args are exactly {request:{path}} trimmed; invalid empty path rejected before RPC', JSON.stringify(wa.buildWorkspaceCreateArgs('  D:\\dsh-native-p103h-fixture  ')) === JSON.stringify({ request: { path: 'D:\\dsh-native-p103h-fixture' } }) && wa.workspaceCreatePathInputError('') !== '' && wa.workspaceCreatePathInputError('D:\\dsh-native-p103h-fixture') === '');
out.push(''); out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
