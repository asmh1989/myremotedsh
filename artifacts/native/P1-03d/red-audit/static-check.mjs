// red-verifier P1-03d: independent static / commit / guard / build / manifest checks (read-only).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const D = path.join(ROOT, 'artifacts/native/P1-03d');
const OUT = path.join(D, 'red-audit/static-check.txt');
const L = []; let fail = 0;
const ok = (label, cond, extra = '') => { L.push((cond ? 'ok   ' : 'FAIL ') + label + (extra ? ' :: ' + extra : '')); if (!cond) { fail++; process.exitCode = 1; } };
const note = (label, extra = '') => L.push('note ' + label + (extra ? ' :: ' + extra : ''));
const g = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64e6 }); } catch (e) { return (e.stdout || '') + (e.stderr || ''); } };
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const HEAD = g('rev-parse', 'HEAD').trim(), FEAT = g('rev-parse', '645c8a1').trim(), BASE = g('rev-parse', '3edf791').trim();
L.push('== red-verifier P1-03d independent static / guard / build / manifest checks ==', 'capturedAt: ' + new Date().toISOString(), `HEAD=${HEAD} feat=${FEAT} baseline=${BASE}`);

ok('HEAD == 48ca47afb61f6e301b149431f17687af14b19dd4', HEAD === '48ca47afb61f6e301b149431f17687af14b19dd4');
ok('feat == 645c8a177a63446a65427b8492d0a8a545b628cc', FEAT === '645c8a177a63446a65427b8492d0a8a545b628cc');
ok('baseline == 3edf7916cb1a451005c6b4aa005cce7f160560bb', BASE === '3edf7916cb1a451005c6b4aa005cce7f160560bb');
ok('feat parent == baseline', g('rev-parse', FEAT + '^').trim() === BASE);
ok('HEAD parent == feat', g('rev-parse', 'HEAD^').trim() === FEAT);
const fstat = g('show', '--shortstat', '--format=', FEAT).trim();
ok('feat 5 files +1858/-9', /5 files changed, 1858 insertions\(\+\), 9 deletions\(-\)/.test(fstat), fstat);
const fn = g('show', '--numstat', '--format=', FEAT).trim().split('\n');
const expN = ['6\t1\tapp/entry/src/main/ets/core/sessions/session-project-tree.ts', '417\t0\tapp/entry/src/main/ets/core/workspaces/workspace-admin.ts', '1128\t8\tapp/entry/src/main/ets/workspace/NativeWorkspacePage.ets', '54\t0\ttests/unit/session-project-tree.test.ts', '253\t0\ttests/unit/workspace-admin.test.ts'];
ok('feat numstat exactly 5 expected files/lines', JSON.stringify(fn.slice().sort()) === JSON.stringify(expN.slice().sort()), fn.length + ' rows');
ok('docs commit 86 files +6839/-28', /86 files changed, 6839 insertions\(\+\), 28 deletions\(-\)/.test(g('show', '--shortstat', '--format=', 'HEAD').trim()));
ok('feat..HEAD touches no app/tests', g('diff', '--name-only', FEAT, HEAD, '--', 'app', 'tests').trim() === '');
const allowedWorktree = new Set(['?? artifacts/native/P1-03d/red-audit/', ' M docs/native-acceptance.md', ' M docs/native-capabilities.md', ' M docs/native-workspace.md', ' M artifacts/native/P1-03d/README.md', ' M artifacts/native/P1-03d/leak-scan.txt', ' M artifacts/native/P1-03d/manifest.txt']);
const statuses = g('status', '--porcelain=v1').split('\n').filter(Boolean).map((s) => s.startsWith('M ') ? ' M ' + s.slice(2) : s);
ok('worktree only red-audit + lead doc updates (README/leak-scan/manifest/acceptance/capabilities/workspace; no source/HAP/evidence changes)', statuses.every((s) => allowedWorktree.has(s)), JSON.stringify(statuses));

const src = {
  page: read('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'),
  admin: read('app/entry/src/main/ets/core/workspaces/workspace-admin.ts'),
  tree: read('app/entry/src/main/ets/core/sessions/session-project-tree.ts'),
  test: read('tests/unit/workspace-admin.test.ts'),
  treeTest: read('tests/unit/session-project-tree.test.ts'),
};
const nlines = (s) => s.split('\n').length - (s.endsWith('\n') ? 1 : 0);
ok('line counts: admin 417, admin test 253, page 5898, tree 338, tree test 286', nlines(src.admin) === 417 && nlines(src.test) === 253 && nlines(src.page) === 5898 && nlines(src.tree) === 338 && nlines(src.treeTest) === 286, [nlines(src.admin), nlines(src.test), nlines(src.page), nlines(src.tree), nlines(src.treeTest)].join('/'));

// HAP / build
const hapPath = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const hb = fs.readFileSync(path.join(ROOT, hapPath)); const hst = fs.statSync(path.join(ROOT, hapPath));
ok('HAP sha/size/mtime == cc36d5ee... / 3,604,230 / 22:00:29.221 +08', sha(hb) === 'cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18' && hb.length === 3604230 && hst.mtime.toISOString() === '2026-12-18T14:00:29.221Z', `${sha(hb).slice(0, 16)} ${hb.length} ${hst.mtime.toISOString()}`);
const haps = fs.readdirSync(path.join(ROOT, 'app/entry/build/default/outputs/default')).filter((x) => x.endsWith('.hap'));
ok('only final HAP remains at build output (no first/failed HAP)', haps.length === 1 && haps[0] === 'entry-default-unsigned.hap', JSON.stringify(haps));
const build = read('artifacts/native/P1-03d/build.txt');
ok('build record: 2 successful builds / 0 failed; build1 679fc159 3,604,202 not installed; build2 final installed once', /2 successful builds, 0 failed builds, 1 install/.test(build) && /679fc15957009503d06f79799d4bf3f9604d19c59b63d6460f7e7f1166e82351/.test(build) && /3,604,202 B/.test(build) && /This HAP was NOT installed/.test(build) && /BUILD SUCCESSFUL in 10 s 795 ms/.test(build));

// sdk.call / endpoints / single send / retry / guards
const callLines = src.page.split('\n').map((s, i) => ({ n: i + 1, s: s.trim() })).filter((x) => /sdk\.call\(/.test(x.s));
ok('page sdk.call occurrences == 6 (5 existing + 1 projectAdmin dynamic)', callLines.length === 6, callLines.map((x) => x.n).join(','));
ok('existing calls remain session/create, endpoint(archive), session/rename, session/prompt, session/cancel', callLines.some((x) => x.s.includes("sdk.call('session/create'")) && callLines.some((x) => x.s.includes('sdk.call(endpoint, buildArchiveSessionArgs')) && callLines.some((x) => x.s.includes("sdk.call('session/rename'")) && callLines.some((x) => x.s.includes("sdk.call('session/prompt'")) && callLines.some((x) => x.s.includes("sdk.call('session/cancel'")) && callLines.filter((x) => x.s.includes('sdk.call(endpoint, args, 15000)')).length === 1);
const adminEndpoints = [...src.page.matchAll(/endpoint = '(workspace\/[a-zA-Z]+)'/g)].map((m) => m[1]);
ok('projectAdmin endpoint assignments exactly 4: workspace/create|rename|insertBefore|delete', JSON.stringify(adminEndpoints) === JSON.stringify(['workspace/create', 'workspace/rename', 'workspace/insertBefore', 'workspace/delete']), adminEndpoints.join(','));
ok('no other workspace RPC endpoint literals called outside those four', !/'(workspace\/(?:pickDirectory|insertSessionBefore|reorder|pin|unpin|set))'/.test(src.page) && !/sdk\.call\('workspace\//.test(src.page));
const adminBlock = src.page.split('\n').slice(1514, 2156).join('\n');
ok('admin block has exactly one sdk.call, no setTimeout/setInterval/for-retry loop', (adminBlock.match(/sdk\.call\(/g) || []).length === 1 && !/setTimeout|setInterval/.test(adminBlock) && !/for\s*\([^)]*\)\s*\{[^}]*sdk\.call/.test(adminBlock));
ok('admin block performs no optimistic wsItems/wsPinnedIds/archivedIds assignment', !/this\.(wsItems|wsPinnedIds|archivedIds)\s*=/.test(adminBlock));
ok('submitProjectAdmin sets busy=true before the single call; primary/cancel/scrim guarded by busy', /this\.projectAdminBusy = true;[\s\S]{0,600}sdk\.call\(endpoint, args, 15000\)/.test(adminBlock) && /\.enabled\(this\.projectAdminPrimaryEnabled\(\)\)/.test(src.page) && /private projectAdminPrimaryEnabled\(\): boolean \{\s*\n\s*if \(this\.projectAdminBusy\) \{\s*\n\s*return false;/.test(src.page) && /if \(this\.projectAdminBusy\) \{\s*\n\s*return;\s*\n\s*\}\s*\n\s*this\.clearProjectAdminDialog\(\);/.test(src.page) && /\.enabled\(!this\.projectAdminBusy\)/.test(src.page));
ok('finishProjectAdminReadback uses classifyWorkspaceReadback(fresh this.wsFollow.items) and only baseline/replace triggers it', /classifyWorkspaceReadback\(this\.wsFollow\.items, target\)/.test(adminBlock) && /\(applied\.kind === 'baseline' \|\| applied\.kind === 'replace'\) && this\.projectAdminBusy && this\.projectAdminPhase === 'readback'/.test(src.page) && /this\.finishProjectAdminReadback\(\)/.test(src.page));
ok('readback-only retry only startWorkspaceFollow, no write call in retryProjectAdminReadback', /private retryProjectAdminReadback\(\): void \{[\s\S]*?this\.startWorkspaceFollow\(\);[\s\S]*?\n  \}/.test(adminBlock) && !/sdk\.call/.test(adminBlock.slice(adminBlock.indexOf('private retryProjectAdminReadback'))));
ok('all 4 args builders used; no cwd/idempotency fields', /buildWorkspaceCreateArgs\(path\)/.test(adminBlock) && /buildWorkspaceRenameArgs\(this\.projectAdminWorkspaceId, check\.title\)/.test(adminBlock) && /buildWorkspaceDeleteArgs\(this\.projectAdminWorkspaceId\)/.test(adminBlock) && /plan\.args/.test(adminBlock) && !/idempoten|clientRequestId|requestId/.test(adminBlock));
ok('overlay mutual exclusion: isCreateBlocked/openSessionMenu/history-row/canOpenProjectMenu/canOpenProjectCreate include project-admin guards', /private isCreateBlocked\(\): boolean \{[\s\S]*?projectMenuOpen \|\| this\.projectAdminBusy \|\| this\.projectAdminOpen/.test(src.page) && /private openSessionMenu\([\s\S]*?projectMenuOpen \|\| this\.projectAdminBusy \|\| this\.projectAdminOpen/.test(src.page) && /this\.sessionMenuOpen \|\| this\.renameOpen \|\| this\.archiveOpen \|\| this\.archiveBusy[\s\S]{0,100}projectMenuOpen \|\| this\.projectAdminBusy \|\| this\.projectAdminOpen/.test(src.page) && /private canOpenProjectMenu\(\): boolean \{[\s\S]*?projectAdminBusy \|\| this\.projectAdminOpen/.test(src.page) && /private canOpenProjectCreate\(\): boolean \{[\s\S]*?projectAdminBusy \|\| this\.projectAdminOpen/.test(src.page));
ok('overlay stack places projectMenu then projectAdmin after session/rename/archive overlays', /if \(this\.projectMenuOpen\) \{\s*\n\s*this\.ProjectMenuOverlay\(\);?\s*\n\s*\}\s*\n\s*if \(this\.projectAdminOpen\) \{\s*\n\s*this\.ProjectAdminDialogOverlay\(\);?/.test(src.page) && src.page.indexOf('if (this.projectMenuOpen) {') > src.page.indexOf('if (this.archiveOpen) {'));

// empty-project rule / old 7-param
ok('tree helper adds optional includeEmptyProjects=false; skips empty only when !includeEmptyProjects', /includeEmptyProjects: boolean = false,/.test(src.tree) && /if \(matched\.length === 0 && !includeEmptyProjects\) \{\s*\n\s*continue;/.test(src.tree));
ok('page passes includeEmptyProjects only when active+not archived+query empty+filter all', /private officialTreeIncludeEmptyProjects\(\): boolean \{\s*\n\s*return !this\.showArchived && this\.sessionQuery\.trim\(\)\.length === 0\s*\n\s*&& normalizeStatusFilter\(this\.sessionFilter\) === 'all';/.test(src.page) && /this\.wsTreeRev,\s*\n\s*this\.wsPinnedIds\.join\(','\),\s*\n\s*this\.wsItems,\s*\n\s*this\.wsItems\.length,?/.test(src.page) === false && /this\.wsPinnedIds,\s*\n\s*this\.officialTreeIncludeEmptyProjects\(\),/.test(src.page));
ok('empty group hint / Host group header click only for ws: keys / 新项目 header button exists', /该项目暂无会话；点「新建」可按此 Host 项目 workspaceId 创建会话。/.test(src.page) && /if \(isHostProjectGroupKey\(group\.key\)\) \{\s*\n\s*this\.openProjectMenu\(group\);/.test(src.page) && /id\('project-create-open'\)/.test(src.page));
ok('workspace-admin is pure (only type import; no sdk/fs/http/fetch/arkui/ohos)', /^import type \{ WorkspaceProjectSummary \} from '\.\.\/sessions\/session-archive';/m.test(src.admin) && !/from ['"](?:@ohos|@kit|node:|fs|http|\.\.\/\.\.\/)/.test(src.admin.replace(/^import type[^\n]*\n/m, '')) && !/\b(sdk|fetch|XMLHttpRequest|setTimeout|setInterval|require|process|Deno)\b/.test(src.admin.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')));

// notes / review findings grounded in code (not pass/fail assertions)
note('R-F1 / red MF-1 zero-project lockout: canOpenProjectCreate requires officialTreeActive() i.e. wsFollowState=ready AND wsItems.length>0; with 0 registered projects the 新项目 button is disabled and no other create entry exists. Lead 22:21 decision: do NOT change code/HAP; disclosed as explicit slice limitation in README §0/§1.1/§1.2/§5/L18 + acceptance; NOT fixed; follow-up slice.');
note('R-F2 / red R-L13 create uncertain/protocol-invalid recovery: projectAdminWorkspaceId is only filled after parseWorkspaceCreateValue succeeds; projectAdminReadbackOnly() primary is enabled only when workspaceId.length>0, so on create transport/uncertain/invalid-response the 重新读取项目状态 button is disabled while the error text asks the user to tap it. Kept as low item in review/acceptance §4O.5; not device-injected; no code change.');
note('R-F3 / red R-L14 delete dialog copy: ProjectAdminDialogOverlay hides projectAdminHintText() for delete (if op !== delete); ui-18 shows only title/target/empty-member note, not the delete safety copy (menu footer has it). Lead 22:19 corrected README §1.5 to actual UI; no UI/HAP/evidence change; red verified text.');
note('R-F4 / red R-L15 delete classify only checks target absent (returns verified regardless of other list changes / expected count); create/rename/move check title/path/order only as documented; single-client assumption L13; kept as low/boundary in review.');
note('R-F5 / red R-L16 created:false notice wording is 已注册 Host 项目并回读 with created:false (minor; created:false only unit-tested); kept as low item in review/acceptance §4O.5.');
note('R-F6 / red R-L17 retryProjectAdminReadback does not reset projectAdminStartedAt (retry success elapsed includes previous attempt wait); not device tested; kept as low item in review/acceptance §4O.5.');
note('R-F7 accepted disclosures: device-facts / README L4-5 clearly disclose W1 hilog line missing, no raw RPC frames, only invalid-path negative path, non-empty delete untested; W1 cross-supported by ui-05 + host-after-create + independent snapshots/readback.');

// author manifest / files
const man = read('artifacts/native/P1-03d/manifest.txt');
const entries = man.split(/\r?\n/).map((l) => l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/)).filter(Boolean).map((m) => ({ sha: m[1], size: +m[2], rel: m[3].replace(/\\/g, '/') }));
let bad = 0; for (const e of entries) { const b = fs.readFileSync(path.join(D, e.rel)); if (b.length !== e.size || sha(b) !== e.sha) bad++; }
const walk = (dir, rel = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name), rel + e.name + '/') : [rel + e.name]);
const actual = walk(D).filter((f) => f !== 'manifest.txt');
const redFiles = actual.filter((f) => f.startsWith('red-audit/'));
ok('author manifest 64/64 worktree bytes, bad=0; uncovered only red-audit (not yet in author manifest)', entries.length === 64 && entries.filter((e) => !e.rel.startsWith('red-audit/')).length === 64 && bad === 0 && actual.length === 64 + redFiles.length && actual.filter((f) => !entries.some((e) => e.rel === f)).length === redFiles.length, `entries=${entries.length} bad=${bad} actual=${actual.length} red=${redFiles.length}`);
ok('author files: 22 JPEG + 23 dump + 8 Host snapshots + manifest + README/etc (64 author + manifest)', actual.filter((f) => /^final-\d\d-.*\.jpeg$/.test(f)).length === 22 && actual.filter((f) => /^ui-\d\d-.*\.txt$/.test(f)).length === 23 && actual.filter((f) => /^host-(before|after-).*\.json$/.test(f)).length === 8);
ok('P1-03d author manifest does not include docs/native-acceptance.md', !entries.some((e) => e.rel.includes('acceptance')) && !man.includes('native-acceptance'));

// boxes / completeness claims
const ws = read('docs/native-workspace.md');
ok('P1 three boxes [ ] / P2 six boxes [ ], zero [x]', (ws.match(/^- \[ \] \*\*P1-0[345]/gm) || []).length === 3 && (ws.match(/^- \[ \] \*\*P2-0/gm) || []).length === 6 && (ws.match(/^- \[x\] \*\*(P1-0[345]|P2-0)/gm) || []).length === 0);
const rd = read('artifacts/native/P1-03d/README.md');
ok('README says slice only / P1-03/04/05 incomplete / boxes unchecked / not default native / Web unchanged', /不是 P1-03 完整交付/.test(rd) && /P1-03\/04\/05 完整仍未通过/.test(rd) && /P1 三框 `\[ \]`、P2 六框 `\[ \]`/.test(rd) && /不默认切 native/.test(rd) && /Web 未改/.test(rd) && /待 red/.test(rd));

L.unshift('== red-verifier P1-03d independent static / guard / build / manifest checks ==', 'capturedAt: ' + new Date().toISOString(), `HEAD=${HEAD} feat=${FEAT} baseline=${BASE}`);
L.push('FAIL count=' + fail, 'notes: R-F1..R-F7 are review observations, not script failures.');
fs.writeFileSync(OUT, L.join('\n') + '\n');
console.log(L.filter((x) => x.startsWith('FAIL ') || x.startsWith('FAIL count') || x.startsWith('note ')).join('\n') || 'ALL OK');
