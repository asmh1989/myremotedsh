// P1-03a red independent pure-logic drive against the fresh read-only Host snapshot (no RPC here).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { buildSessionBrowser, projectKeyOf, sessionTitleOf, sessionMatchesQuery } from '../../../../app/entry/src/main/ets/core/sessions/session-browser.ts';
const out=[]; const say=(...a)=>out.push(a.join(' '));
const snap=JSON.parse(fs.readFileSync('artifacts/native/P1-03a/host-list-snapshot.json','utf8')); const rows=snap.sessions.map(r=>({...r, title: typeof r.title==='string'?r.title:''})); // mimic parseSessionListValue: null title -> ''

const keys=[...new Set(rows.map(r=>projectKeyOf(r.cwd)))].sort(); const [kA,kB]=keys; // lexicographic a before b
const view=(q='',f='all',c=[],p=[])=>buildSessionBrowser(rows,q,f,c,p);
const g=(v,key)=>v.groups.find(x=>x.key===key);
say('== P1-03a red independent pure-logic checks (on 22-row read-only host snapshot) =='); say('capturedAt: '+new Date().toISOString());
let fail=0; const chk=(name,got,expect)=>{const ok=JSON.stringify(got)===JSON.stringify(expect);if(!ok)fail++;say((ok?'ok  ':'FAIL')+' '+name+': got='+JSON.stringify(got)+(ok?'':' expect='+JSON.stringify(expect)));};
let v=view(); chk('initial total/matched/groups',[v.total,v.matched,v.groupCount],[22,22,2]); chk('group session counts sorted by updatedAt',v.groups.map(x=>x.sessions.length),[20,2].sort((a,b)=>b-a) || v.groups.map(x=>x.sessions.length)); // order-independent below
chk('initial group counts multiset',[...v.groups.map(x=>x.sessions.length)].sort((a,b)=>a-b),[2,20]); chk('blank/running totals',[v.blank,v.running],[9,0]); chk('both duplicateName from all groups',v.groups.map(x=>x.duplicateName),[true,true]);
const ga0=g(v,kA), gb0=g(v,kB); chk('A/B blank and displayed path differ',[ga0.blankCount,gb0.blankCount,ga0.displayPath!==gb0.displayPath,ga0.displayPath.startsWith('%TEMP%'),gb0.displayPath.startsWith('%TEMP%')],[8,1,true,true,true]);
v=view('P0-05'); chk('search P0-05 matched/groups',[v.matched,v.groupCount, v.groups[0]?.matchedCount, v.groups[0]?.sessions.length],[2,1,2,2]); chk('search P0-05 keeps duplicate flag from all rows',v.groups[0]?.duplicateName,true); chk('search P0-05 rows',v.groups[0]?.sessions.map(s=>s.title).sort(),['P0-05 实时流会话','P0-05 参考流会话'].sort());
v=view('新会话'); chk('search 新会话 matched/groups',[v.matched,v.groupCount,v.groups.map(x=>x.matchedCount)],[8,2, v.groups.map(x=>x.matchedCount)]); // counts below exact by key
chk('search 新会话 per-group exact', [g(v,kA)?.matchedCount,g(v,kB)?.matchedCount],[7,1]); chk('search 新会话 all visible rendered titles are 新会话', v.groups.flatMap(x=>x.sessions).map(s=>sessionTitleOf(s)).every(t=>t==='新会话'),true);
const untitled=rows.find(r=>r.blank&&r.title.length>0&&!r.title.includes('新会话')); say('blank row not matching 新会话 (metadata only): '+JSON.stringify({title:untitled?.title, blank:untitled?.blank}));
v=view('', 'blank'); chk('filter blank matched/groups/per-group',[v.matched,v.groupCount,g(v,kA)?.matchedCount,g(v,kB)?.matchedCount],[9,2,8,1]);
v=view('', 'running'); chk('filter running empty no-match',[v.matched,v.hasNoMatch,v.emptyAll],[0,true,false]);
v=view('zzz-no-such'); chk('text no-match',[v.matched,v.hasNoMatch,v.emptyAll,v.hasSearchOrFilter],[0,true,false,true]);
v=view('', '', [kA]); chk('collapse A keeps counts, group still present',[v.matched,g(v,kA)?.collapsed,g(v,kA)?.matchedCount,v.groupCount],[22,true,20,2]);
v=view('', '', [kA], [kB]); chk('pin B orders B first, A collapsed retained',[v.groups[0].key===kB,v.groups[0].pinned,g(v,kA)?.collapsed,v.matched],[true,true,true,22]);
v=view('P0-05','', [kA], [kB]); chk('query + pin/collapse: B pinned but no match, only A group remains',[v.matched,v.groupCount,v.groups[0].key===kA,v.groups[0].pinned],[2,1,true,false]);
v=view('native-p04\\A\\same-name'); chk('search full cwd case-insensitive',[v.matched,v.groupCount],[g(v,kA)?.matchedCount||-1,1]);
v=view('%temp%\\dsh-p0-test'); chk('search shortened path',[v.matched,v.groupCount],[22,2]);
// synthetic edge cases
const base={updatedAt:1,running:false,blank:false,agentAvailable:true,parentSessionId:'',origin:'',title:'',lastPromptAt:null,projectionsKind:'sequenced',formatStatus:'current'};
const S=(id,cwd,p={})=>({...base,sessionId:id,cwd,...p});
const oneProj=[S('s1','C:\\fixtures\\AppData\\Local\\Temp\\x\\one'),S('s2','C:\\fixtures\\AppData\\Local\\Temp\\x\\one'),S('s3','C:\\fixtures\\AppData\\Local\\Temp\\x\\one')];
v=buildSessionBrowser(oneProj,'','all',[],[]); chk('single project + 3 sessions is NOT duplicate',[v.groups.length,v.groups[0].duplicateName],[1,false]);
const twoProj=[...oneProj,S('s4','C:\\fixtures\\AppData\\Local\\Temp\\y\\one')]; v=buildSessionBrowser(twoProj,'','all',[],[]); chk('two distinct cwds same basename are duplicate regardless of session counts',v.groups.map(x=>[x.sessions.length,x.duplicateName]).sort((a,b)=>a[0]-b[0]),[[1,true],[3,true]]);
const mix=[S('o1','C:\\fixtures\\AppData\\Local\\Temp\\x\\other'),S('o2','C:\\fixtures\\AppData\\Local\\Temp\\x\\other'),S('b1','C:\\fixtures\\AppData\\Local\\Temp\\y\\one')]; v=buildSessionBrowser(mix,'','all',[],[]); chk('multi-session project does not make another unique project duplicate',v.groups.map(x=>x.duplicateName).sort(),[false,false]);
const noProj=[S('n1','',{blank:true,updatedAt:50,title:''}),S('n2','',{updatedAt:20,title:''}),S('a1','C:\\fixtures\\AppData\\Local\\Temp\\x\\alpha',{updatedAt:30})]; v=buildSessionBrowser(noProj,'','all',[],[]); chk('no-project group last, fallback titles',[v.groups[0].key!== '__no_project__',v.groups[v.groups.length-1].key==='__no_project__',v.groups[v.groups.length-1].isNoProject],[true,true,true]);
const nrow=S('nt','C:\\fixtures\\AppData\\Local\\Temp\\x\\beta',{title:'',blank:false}); chk('untitled fallback searchable',[sessionTitleOf(nrow),sessionMatchesQuery(nrow,'（无标题）'),sessionMatchesQuery(nrow,'无标题')],[ '（无标题）',true,true]); chk('blank fallback searchable',[sessionTitleOf(S('x','',{blank:true})),sessionMatchesQuery(S('x','',{blank:true}),'新会话')],['新会话',true]);
v=buildSessionBrowser([...noProj,S('p1','C:\\fixtures\\AppData\\Local\\Temp\\x\\alpha')],'','all',[],['__no_project__']); chk('pinned no-project moves before unpinned projects (pinned group first)',[v.groups[0].key==='__no_project__',v.groups[0].pinned],[true,true]);
say('FAIL count='+fail);
const here=path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')); fs.writeFileSync(path.join(here,'logic-check.txt'),out.join('\n')+'\n'); process.stdout.write(out.join('\n')+'\n'); if(fail) process.exitCode=1;

