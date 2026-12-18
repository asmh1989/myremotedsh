// P1-03a red independent evidence/dump/claim cross-check (read-only; no cwd/credentials printed).
import fs from 'node:fs';
import path from 'node:path';
const D='artifacts/native/P1-03a'; const out=[]; const say=s=>out.push(s); let fails=0;
const ok=(name,cond,detail='')=>{say((cond?'ok   ':'FAIL ')+name+(detail?' :: '+detail:''));if(!cond)fails++;};
const dump=n=>fs.readFileSync(path.join(D,n),'utf8');
const lines=n=>dump(n).split(/\r?\n/).map(l=>l.trim());
const has=(n,s)=>dump(n).includes(s);
const gen=n=>(dump(n).match(/Generated\*\*: ([^\n]+)/)||[])[1]||'';
const rowCount=n=>lines(n).filter(l=>l.startsWith('- Row [')||l.startsWith('  - Row [')||l.startsWith('- Row ')).length;
const texts=n=>lines(n).filter(l=>/^(?:  )?- Text /.test(l)).map(l=>l.replace(/^(?:  )?- Text /,'').replace(/ \[id:.*$/,''));
say('== P1-03a red independent evidence / dump / claim checks ==');say('capturedAt: '+new Date().toISOString());
const imgs=fs.readdirSync(D).filter(f=>/^final-.*\.jpeg$/.test(f)).sort(); const dumps=fs.readdirSync(D).filter(f=>/^ui-\d.*\.txt$/.test(f)).sort();
ok('13 retained final screenshots incl 02b/02c', imgs.length===13 && imgs.includes('final-02b-search-p0-05.jpeg') && imgs.includes('final-02c-search-fallback-label.jpeg'), imgs.join(', '));
ok('12 retained ui dumps incl ui-02c', dumps.length===12 && dumps.includes('ui-02c-search-fallback-label.txt'), dumps.join(', '));
const gens=dumps.map(gen); ok('all dump Generated timestamps are 19:49–19:50 final-HAP window', gens.every(g=>/^2026-12-18 19:(49|50):/.test(g)), gens.join(' | '));
ok('no stale old-evidence timestamps (19:39–19:46) in UI dumps', !dumps.some(f=>/19:(39|40|41|42|46):/.test(dump(f))));
// 01 initial
ok('ui-01 initial 22 rows / 22 sessions 2 groups / A 20+8 blank / B 2+1 blank / 2 duplicate labels', rowCount('ui-01-initial.txt')===22 && has('ui-01-initial.txt','共 22 个会话 · 2 个项目') && has('ui-01-initial.txt','共 20 个会话 · 空对话 8') && has('ui-01-initial.txt','共 2 个会话 · 空对话 1') && (dump('ui-01-initial.txt').match(/同名 · 按路径区分/g)||[]).length===2 && has('ui-01-initial.txt','刷新于 12-18 19:49 · 70 ms'));
ok('ui-01 A path precedes B path; both %TEMP% shortened; no full user path in dump', dump('ui-01-initial.txt').indexOf('%TEMP%\\dsh-p0-test\\native-p04\\a\\same-name') < dump('ui-01-initial.txt').indexOf('%TEMP%\\dsh-p0-test\\native-p04\\b\\same-name') && !/Users[\\/]/i.test(dump('ui-01-initial.txt')));
// 02 / 02b search P0-05
ok('ui-02 keyboard state: TextInput P0-05, 匹配 2/22, 1 project', has('ui-02-search-p0-05.txt','TextInput P0-05') && has('ui-02-search-p0-05.txt','匹配 2 / 22 · 1 个项目'));
ok('ui-02b final result only 2 rows, both P0-05 titles, duplicate flag retained, A matched 2', rowCount('ui-02-search-p0-05.txt')===2 && texts('ui-02-search-p0-05.txt').includes('P0-05 实时流会话') && texts('ui-02-search-p0-05.txt').includes('P0-05 参考流会话') && has('ui-02-search-p0-05.txt','同名 · 按路径区分') && has('ui-02-search-p0-05.txt','匹配 2 个会话') && has('ui-02-search-p0-05.txt','状态筛选：全部 · 匹配中运行中 0 · 空对话 0 · 仅当前列表') && !texts('ui-02-search-p0-05.txt').includes('对话阅读器就绪'));
// 02c fallback title search
const t2c=texts('ui-02c-search-fallback-label.txt');
ok('ui-02c 新会话: 匹配 8/22 2 projects, A 7 blank7, B 1 blank1, 8 rows all 新会话, non-matching titled blank excluded', has('ui-02c-search-fallback-label.txt','TextInput 新会话') && has('ui-02c-search-fallback-label.txt','匹配 8 / 22 · 2 个项目') && has('ui-02c-search-fallback-label.txt','匹配 7 个会话 · 空对话 7') && has('ui-02c-search-fallback-label.txt','匹配 1 个会话 · 空对话 1') && rowCount('ui-02c-search-fallback-label.txt')===8 && t2c.filter(x=>x==='新会话').length===8 && !t2c.some(x=>x.includes('P0-04 空对话（未发消息）')) && has('ui-02c-search-fallback-label.txt','状态筛选：全部 · 匹配中运行中 0 · 空对话 8 · 仅当前列表'));
// 03 no match
ok('ui-03 zzz-no-such: no-match card, query retained, 22 scope, clear button', rowCount('ui-03-no-match.txt')===0 && has('ui-03-no-match.txt','TextInput zzz-no-such') && has('ui-03-no-match.txt','没有匹配的会话') && has('ui-03-no-match.txt','没有符合“zzz-no-such” 的会话；搜索/筛选仅作用于当前已加载的 22 个会话。') && has('ui-03-no-match.txt','清除搜索与筛选'));
// 04 blank
ok('ui-04 blank: 匹配 9/22, 2 groups, A 8 blank8, B 1 blank1, 9 rows', rowCount('ui-04-filter-blank.txt')===9 && has('ui-04-filter-blank.txt','匹配 9 / 22 · 2 个项目') && has('ui-04-filter-blank.txt','状态筛选：空对话 · 匹配中运行中 0 · 空对话 9 · 仅当前列表') && has('ui-04-filter-blank.txt','匹配 8 个会话 · 空对话 8') && has('ui-04-filter-blank.txt','匹配 1 个会话 · 空对话 1'));
// 05 running empty
ok('ui-05 running: no-match card with running filter wording, scope 22, clear button', rowCount('ui-05-filter-running.txt')===0 && has('ui-05-filter-running.txt','没有匹配的会话') && has('ui-05-filter-running.txt','当前状态筛选“运行中”下没有会话；筛选仅作用于当前已加载的 22 个会话。') && has('ui-05-filter-running.txt','清除搜索与筛选'));
// 06 collapsed
ok('ui-06 collapse A: header-only A (20/8, 展开), B expanded 2 rows, total 22/2', rowCount('ui-06-collapsed-a.txt')===2 && has('ui-06-collapsed-a.txt','共 22 个会话 · 2 个项目') && has('ui-06-collapsed-a.txt','共 20 个会话 · 空对话 8') && has('ui-06-collapsed-a.txt','共 2 个会话 · 空对话 1') && texts('ui-06-collapsed-a.txt').includes('展开') && texts('ui-06-collapsed-a.txt').includes('P0-04 同名目录 B') && !texts('ui-06-collapsed-a.txt').includes('对话阅读器就绪'));
// 07 pinned B first
const idxA=n=>dump(n).indexOf('%TEMP%\\dsh-p0-test\\native-p04\\a\\same-name'), idxB=n=>dump(n).indexOf('%TEMP%\\dsh-p0-test\\native-p04\\b\\same-name');
ok('ui-07 pin B: B first + 已置顶, A second collapsed, total 22/2, 2 rows', rowCount('ui-07-pinned-b.txt')===2 && idxB('ui-07-pinned-b.txt')<idxA('ui-07-pinned-b.txt') && has('ui-07-pinned-b.txt','共 2 个会话 · 空对话 1 · 已置顶') && texts('ui-07-pinned-b.txt').includes('已置顶') && texts('ui-07-pinned-b.txt').includes('展开') && has('ui-07-pinned-b.txt','共 22 个会话 · 2 个项目'));
ok('ui-08 refresh keeps prefs: 19:50 23ms, B first pinned, A collapsed', has('ui-08-refresh-keeps-prefs.txt','刷新于 12-18 19:50 · 23 ms') && idxB('ui-08-refresh-keeps-prefs.txt')<idxA('ui-08-refresh-keeps-prefs.txt') && has('ui-08-refresh-keeps-prefs.txt','共 2 个会话 · 空对话 1 · 已置顶') && texts('ui-08-refresh-keeps-prefs.txt').includes('展开'));
// 09 history
ok('ui-09 history from B: title/cwd/counts 22/1/1/0/20, live connected, composer visible, no send', has('ui-09-open-history.txt','P0-04 同名目录 B') && has('ui-09-open-history.txt','%TEMP%\\dsh-p0-test\\native-p04\\b\\same-name') && has('ui-09-open-history.txt','事件 22 · 用户 1 · 助手 1 · 工具 0 · 隐藏 20') && has('ui-09-open-history.txt','实时连接') && has('ui-09-open-history.txt','实时流 · 可发送') && has('ui-09-open-history.txt','TextArea [id:64]') && has('ui-09-open-history.txt','Text 发送'));
// 10 back
ok('ui-10 back: 19:50 11ms, B first pinned, A collapsed still, total 22/2', has('ui-10-back-list.txt','刷新于 12-18 19:50 · 11 ms') && idxB('ui-10-back-list.txt')<idxA('ui-10-back-list.txt') && has('ui-10-back-list.txt','共 2 个会话 · 空对话 1 · 已置顶') && texts('ui-10-back-list.txt').includes('展开') && has('ui-10-back-list.txt','共 22 个会话 · 2 个项目'));
// 11 default restored
const t11=texts('ui-11-restored-default.txt');
ok('ui-11 default restored: 22 rows, A first expanded, no pinned labels, total 22/2', rowCount('ui-11-restored-default.txt')===22 && idxA('ui-11-restored-default.txt')<idxB('ui-11-restored-default.txt') && !t11.includes('已置顶') && !t11.includes('展开') && has('ui-11-restored-default.txt','共 22 个会话 · 2 个项目') && has('ui-11-restored-default.txt','共 20 个会话 · 空对话 8'));
// Host snapshot
const snap=JSON.parse(fs.readFileSync(path.join(D,'host-list-snapshot.json'),'utf8')); const rows=snap.sessions||[];
const cwds=[...new Set(rows.map(r=>(r.cwd||'').toLowerCase()))]; const counts={}; for(const r of rows){const k=(r.cwd||'').toLowerCase();counts[k]=(counts[k]||0)+1;}
ok('host-list-snapshot: 22 sessions, 2 distinct cwd, 20/2, 9 blank, 0 running', rows.length===22 && cwds.length===2 && Object.values(counts).sort((a,b)=>a-b).join(',')==='2,20' && rows.filter(r=>r.blank===true).length===9 && rows.filter(r=>r.running===true).length===0);
const snapText=fs.readFileSync(path.join(D,'host-list-snapshot.json'),'utf8'); ok('host-list-snapshot sanitized (no local user-profile literal)', !/Users[\\/]/i.test(snapText));
// Runtime author summary cross-check
const rt=fs.readFileSync(path.join(D,'runtime-readback.txt'),'utf8'); ok('author runtime-readback has 162/18/15/0/123, 163 lines, 59 frames, seq 0..161', rt.includes('162/18/15/0/123') && rt.includes('decoded lines: 163') && rt.includes('zstd frames: 59') && rt.includes('event seq: 0..161; contiguous=true'));
// Claims present in README
const rd=fs.readFileSync(path.join(D,'README.md'),'utf8');
ok('README claims 115 tests/13 session tests/13 imgs/12 dumps/346/347 lines', rd.includes('115 pass / 0 fail') && rd.includes('session-browser.test.ts` **13**') && rd.includes('13 张') && rd.includes('12 份') && rd.includes('346 行') && rd.includes('347 行'));
ok('README keeps full-slice limitations and three intermediate builds disclosure', rd.includes('P1-03/04/05 完整仍未通过') && rd.includes('workspace/follow` 官方项目语义') && rd.includes('待处理/未读未做') && rd.includes('无分页/懒加载') && rd.includes('7e78d8b9') && rd.includes('d71661ea') && rd.includes('4b2f451c') && rd.includes('c3f2a3c4'));
say('low note: README duplicate build bullet count='+(rd.match(/三次候选构建期间均未向 Host 发送/g)||[]).length+'; README still says 源码改动（未提交；相对 HEAD `9eb92e4`）='+rd.includes('源码改动（未提交；相对 HEAD `9eb92e4`）'));
say('FAIL count='+fails);
const here=process.cwd()+'/artifacts/native/P1-03a/red-audit'; fs.writeFileSync(here+'/evidence-check.txt',out.join('\n')+'\n'); process.stdout.write(out.join('\n')+'\n'); if(fails) process.exitCode=1;
