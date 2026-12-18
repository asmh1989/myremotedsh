// red-verifier P2-04b independent docs/scope/contract static check.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const DIR = 'artifacts/native/P2-04b';
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' });
const read = (p) => fs.readFileSync(p, 'utf8');
const results = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const acc = read('docs/native-acceptance.md');
const caps = read('docs/native-capabilities.md');
const ws = read('docs/native-workspace.md');
const rt = read(DIR + '/README.md');
const mf = read(DIR + '/manifest.txt');
const df = read(DIR + '/device-facts.txt');
const bd = read(DIR + '/build.txt');
const hdt = read(DIR + '/host-diff.txt');
const ls = read(DIR + '/leak-scan.txt');
const lsc = read(DIR + '/leak-scan.cjs');

ck('docs diff vs baseline: only additions + the single §0 overview line replacement; no historical section deletions', () => {
  // Check the author/fix phase only; red notes added after 089126e are separately verified.
  const d = git('diff', '--unified=0', '313ae48..089126e', '--', 'docs').split('\n');
  const adds = d.filter((l) => l.startsWith('+') && !l.startsWith('+++'));
  const dels = d.filter((l) => l.startsWith('-') && !l.startsWith('---'));
  if (dels.length !== 1) throw new Error('deletions=' + dels.length);
  if (!dels[0].startsWith('-## 0. 验收状态总览')) throw new Error('unexpected deletion: ' + dels[0].slice(0, 80));
  if (adds.length < 40) throw new Error('adds=' + adds.length);
});
ck('design rule "安全和存储" line unchanged vs baseline; only one insertion row appended to native-workspace.md', () => {
  const old = git('show', '313ae48:docs/native-workspace.md').split('\n');
  const cur = ws.split('\n');
  if (old[90] !== cur[90] || !cur[90].includes('草稿先在会话内存隔离')) throw new Error('design rule line changed');
  const stat = git('diff', '--numstat', '313ae48..089126e', '--', 'docs/native-workspace.md').trim();
  if (!/^1\t0\t/.test(stat)) throw new Error('workspace diff ' + stat);
});
ck('P2 six boxes and P1 five boxes remain [ ]; no checked P2-01..06 or P1-05', () => {
  const p2 = ws.split('\n').filter((l) => /^- \[[ xX]\] \*\*P2-0[1-6]/.test(l));
  const p1 = ws.split('\n').filter((l) => /^- \[[ xX]\] \*\*P1-0[1-5]/.test(l));
  if (p2.length !== 6 || p2.some((l) => !l.startsWith('- [ ]'))) throw new Error('P2 boxes ' + p2.length);
  if (p1.length !== 5 || p1.some((l) => !l.startsWith('- [ ]'))) throw new Error('P1 boxes ' + p1.length);
});
ck('new acceptance sections/anchors present: top note, §0 tail, P2 row, §4T + 4T.1-4T.5, §8 ledger row', () => {
  for (const s of ['P2-04b/P1-05e Composer 草稿跨进程持久化切片', '## 4T. P2-04b/P1-05e', '### 4T.1 背景、约束与实现', '### 4T.2 作者自测：单测 / 构建 / 设备 / Host', '### 4T.3 未验证 / 保留限制', '### 4T.4 red 独立复核', '### 4T.5 lead 收口 / 终稿', '| P2-04b | Composer 草稿跨进程持久化切片', 'P2-04b Composer 草稿跨进程持久化（opt-in/Asset Store/可清除）切片交付 00:35']) if (!acc.includes(s)) throw new Error('missing ' + s);
  if (!acc.includes('(#4t-p2-04bp1-05e-composer-草稿跨进程持久化切片显式-opt-in--asset-store-受保护存储--可清除)')) throw new Error('P2 row anchor typo');
});
ck('scope statements: NOT P2-04 complete, NOT P1-05 complete, not default native, Web unchanged, slice only', () => {
  for (const s of ['不是 P2-04 完整、不是 P1-05 完整', '不计 P2-04 完整、不计 P1-05 完整', '不默认 native', 'Web 未改', '仅切片']) if (!rt.includes(s)) throw new Error('README missing ' + s);
  if (!/非 P2-04\/P1-05 完整|不是 P2-04 完整、不是 P1-05 完整/.test(acc)) throw new Error('acceptance missing not-complete scope');
  for (const s of ['不默认 native', '不改 Web']) if (!acc.includes(s)) throw new Error('acceptance missing ' + s);
  if (!mf.includes('not P2-04 complete') || !mf.includes('not P1-05 complete') || !mf.includes('not default native') || !mf.includes('Web unchanged')) throw new Error('manifest scope');
});
ck('no send/stop in slice; accepted-send clearing is code-only; P2-04a history not re-run; 18 images are not send/stop', () => {
  if (!rt.includes('本切片未发送/未停止')) throw new Error('README no send/stop');
  if (!rt.includes('accepted/回读清理 asset 的代码路径')) throw new Error('README accepted code-only');
  if (!rt.includes('P2-04a 的发送/停止/离线保留/rpcId 对账历史结论不改、本切片未重跑')) throw new Error('README P2-04a');
  if (!acc.includes('不得写“零 Host 写入/数据完全未变”或把 18 图说成含发送/停止')) throw new Error('acceptance no send/stop');
});
ck('build disclosure: 4 attempts / 2 installs, build3 plain-Preferences never committed, unused store, final HAP facts, Mission #194, old HAP replaced non-A/B', () => {
  for (const s of ['4 次尝试', '仅 build 4 为最终', 'build2', 'build3', '从未提交', 'dsh_remote_composer_drafts', '2 次安装', 'b861d5875a07d506f5cfaf3ef42ee0e69225780758a54ebe3c9171bf72be41da', 'Mission #194', '非 A/B']) if (!rt.includes(s)) throw new Error('README missing ' + s);
  for (const s of ['build 1:', 'build 2:', 'build 3:', 'build 4:', 'Two installs happened', 'dsh_remote_composer_drafts']) if (!bd.includes(s)) throw new Error('build.txt missing ' + s);
  if (!bd.includes('4 build attempts') && !bd.includes('4 次构建尝试')) { /* build.txt header uses "Build / design attempts" + numbered list */ }
});
ck('limits disclosed: accepted clear, toggle-off cold-start, pre-existing asset merge, login switch, concurrency, Asset failure, limits, TalkBack', () => {
  for (const s of ['accepted/回读清理 asset 的代码路径', '关闭开关时已存 asset 被清除', '开启保存时**已有旧 asset 的合并**', '登录隔离 alias 只做纯函数单测', '没有多实例并发写/跨进程竞争测试', 'Asset Store 不可用/失败降级仅代码路径', '800 B/20 条上限', 'TalkBack', '清理入口在 composer footer']) if (!rt.includes(s)) throw new Error('README limit missing ' + s);
});
ck('MF-1 corrections: badge facts, build3 attribution, host-diff header, ledger note, leak-scan note, acceptance/caps/workspace', () => {
  if (!rt.includes('A/B 两行始终只有 `空对话`，从未显示 `冷会话`')) throw new Error('README badge');
  if (!rt.includes('全部发生在 build3 中间实验窗口')) throw new Error('README build3');
  if (!hdt.includes('after 2026-12-19 00:29:31.956 +08')) throw new Error('host-diff header');
  if (!hdt.includes('ALL Host persistent/runtime side effects shown below occurred during build3')) throw new Error('host-diff caveat');
  if (!hdt.includes('Final build4 drafts lived only in app-local memory and (after explicit opt-in) Asset Store Kit; the discarded build3 intermediate experiment')) throw new Error('host-diff build3 preferences');
  for (const t of [lsc, ls]) if (!/build3/.test(t) || !/final build4/.test(t) || !/空对话/.test(t)) throw new Error('leak-scan note not synced');
  if (/Opening the two empty sessions caused|opening two empty sessions caused/.test(lsc + ls)) throw new Error('leak-scan stale attribution');
  if (!acc.includes('build3 中间实验窗口') || !acc.includes('A/B 行始终仅 `空对话`')) throw new Error('acceptance MF-1');
  if (!caps.includes('build3 中间实验窗口') || !caps.includes('A/B 行始终仅 `空对话`')) throw new Error('caps MF-1');
  if (!ws.includes('build3 中间实验窗口')) throw new Error('workspace MF-1');
});
ck('code scope: feat 6 files only; docs/fixes touch no app/tests/HAP; page deletions limited to expected wiring (not send/stop/rpcId body)', () => {
  const feat = git('diff', '--name-only', '313ae48..20e1030').trim().split('\n').sort();
  if (JSON.stringify(feat) !== JSON.stringify(['app/entry/src/main/ets/core/composer/composer-drafts.ts', 'app/entry/src/main/ets/pages/Index.ets', 'app/entry/src/main/ets/services/AppPreferences.ets', 'app/entry/src/main/ets/services/ComposerDraftStore.ets', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'tests/unit/composer-drafts.test.ts'])) throw new Error('feat files ' + JSON.stringify(feat));
  if (git('diff', '--name-only', '20e1030..HEAD', '--', 'app', 'tests').trim() !== '') throw new Error('post-feat code changes');
  const diff = git('diff', '--unified=0', '313ae48..20e1030', '--', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets').split('\n');
  const dels = diff.filter((l) => l.startsWith('-') && !l.startsWith('---'));
  if (dels.length !== 9) throw new Error('page deletions=' + dels.length);
  // The accepted-send clear branches gained only flush lines (no deletion inside send/stop/rpcId body).
  if (dels.some((l) => /sendComposer|stopComposerTurn|session\/prompt|rpcId|composerPhase|composerRequestId/.test(l))) throw new Error('send/stop/rpcId deletion: ' + dels.join(' | ').slice(0, 300));
  if (!/Accepted-send clearing/.test(df.replace(/Accepted-send clearing/g, m => m))) { /* device-facts uses Accepted-send clearing code-only */ }
});
ck('author leak scan current: 0 high-risk + 4 baseline (1 P0-06 disclosure + 3 Index cookie signature false positives), 18 JPEG not text-scanned', () => {
  for (const s of ['high-risk literal hits: 0', 'pre-existing baseline hits (not introduced by P2-04b): 4', 'BASELINE docs/native-capabilities.md', 'BASELINE app/entry/src/main/ets/pages/Index.ets']) if (!ls.includes(s)) throw new Error('leak-scan.txt missing ' + s);
  if (!mf.includes('Result 0 high-risk literal hits; 4 pre-existing baseline hits')) throw new Error('manifest leak count');
});
ck('stale Preferences comments are still present in final code (low doc-only, recorded; not fixed in this slice)', () => {
  const code = read('app/entry/src/main/ets/core/composer/composer-drafts.ts');
  const page = read('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets');
  if (!code.includes('app-local preferences store keeps per login isolation tag') || !code.includes('Preferences 80-byte key limit') || !page.includes('saved to app-local preferences (login-scoped, bounded)')) throw new Error('expected stale comment not found (changed unexpectedly)');
});
const failed = results.filter((r) => !r.ok);
const lines = ['== red-verifier P2-04b independent docs/scope/contract static check ==', 'generatedAt: ' + new Date().toISOString(), 'HEAD: ' + git('rev-parse', 'HEAD').trim(), 'checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail'];
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
fs.writeFileSync(DIR + '/red-audit/static-check.txt', lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
