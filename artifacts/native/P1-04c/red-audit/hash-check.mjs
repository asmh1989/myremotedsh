// P1-04c red independent hash / manifest / history-seal audit (read-only; writes only its own txt).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const R=process.cwd(), D=path.join(R,'artifacts/native/P1-04c'); const out=[]; const say=s=>out.push(s); let fails=0;
const ok=(name,cond,detail='')=>{say((cond?'ok   ':'FAIL ')+name+(detail?' :: '+detail:'')); if(!cond) fails++;};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'); const git=(...a)=>execFileSync('git',a,{encoding:'utf8',maxBuffer:64e6}); const gitBuf=(...a)=>execFileSync('git',a,{maxBuffer:64e6});
const walk=(d,rel='')=>{let a=[];for(const e of fs.readdirSync(d,{withFileTypes:true})){const r=rel?rel+'/'+e.name:e.name;if(e.isDirectory())a=a.concat(walk(path.join(d,e.name),r));else a.push(r);}return a;};
function readManifest(dir){const s=fs.readFileSync(path.join(dir,'manifest.txt'),'utf8');const es=[];for(const l of s.split(/\r?\n/)){const m=l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);if(m)es.push({sha:m[1],size:+m[2],rel:m[3].replace(/\\/g,'/')});}return {s,es};}
function audit(label,dir,relBase,{excludeRed=false}={}){const {s,es}=readManifest(dir);const files=walk(dir).filter(f=>f!=='manifest.txt'&&!(excludeRed&&f.startsWith('red-audit/')));let bad=0,blob=0,exact=0,norm=0;const changed=[];for(const e of es){const b=fs.readFileSync(path.join(dir,e.rel));if(b.length!==e.size||sha(b)!==e.sha){bad++;changed.push(e.rel);}const gb=gitBuf('show','HEAD:'+relBase+'/'+e.rel);if(gb.equals(b)){exact++;continue;}const bl=b.toString('utf8'),glb=gb.toString('utf8');if(bl.includes('\r\n')&&bl.replace(/\r\n/g,'\n')===glb){norm++;continue;}blob++;changed.push('BLOBDIFF:'+e.rel);}const listed=new Set(es.map(e=>e.rel));const uncovered=files.filter(f=>!listed.has(f)),missing=[...listed].filter(f=>!files.includes(f));say(`${label}: entries=${es.length} files=${files.length} redEntries=${es.filter(e=>e.rel.startsWith('red-audit/')).length} bad=${bad} blobExact=${exact} blobLfNormalized=${norm} blobBad=${blob} uncovered=${JSON.stringify(uncovered)} missing=${JSON.stringify(missing)}`);if(bad||blob||uncovered.length||missing.length)changed.forEach(x=>say('  DIFF '+x));return {s,es,changed};}
say('== P1-04c red independent hash / manifest / history-seal audit ==');say('capturedAt: '+new Date().toISOString());
const head=git('rev-parse','HEAD').trim(), parent=git('rev-parse','HEAD^').trim(), base='fba640bc8838b8ba75bc2e19cac38ab918f0b638'; say('HEAD='+head+' parent='+parent+' baseline='+base); say('status="'+git('status','--porcelain=v1').trim()+'"'); say('commit date='+git('show','-s','--format=%ci',head).trim()+' subject='+git('show','-s','--format=%s',head).trim());
ok('HEAD 4d8fab9; parent feat 894fb52; baseline fba640b', head==='4d8fab9420ac3e542b8b6e73c62e681c2269e77d'&&parent==='894fb52e8910e765b45afde1047215fedc6fda48'&&git('rev-parse',parent+'^').trim()===base);
const dnames=git('diff','--name-only',base,head).trim().split(/\r?\n/).filter(Boolean); say('baseline..HEAD changed files ('+dnames.length+'): '+dnames.join(', '));
ok('baseline..HEAD changes only P1-04c author files + 3 source/test + docs (acceptance/capabilities/workspace); no prior evidence', dnames.every(f=>f.startsWith('artifacts/native/P1-04c/')||f==='docs/native-acceptance.md'||f==='docs/native-capabilities.md'||f==='docs/native-workspace.md'||f==='app/entry/src/main/ets/core/sessions/session-rename.ts'||f==='app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'||f==='tests/unit/session-rename.test.ts'));
const hapPath=path.join(R,'app/entry/build/default/outputs/default/entry-default-unsigned.hap');const hb=fs.readFileSync(hapPath), hsh=sha(hb), hm=fs.statSync(hapPath).mtime;
ok('HAP sha256/size/mtime', hsh==='86b647dc4cb71d75004dd0ac6a6cdca4a70a190b3c2276b7cab3b17643893369'&&hb.length===3281324&&Math.abs(hm.getTime()-Date.parse('2026-12-18T20:30:40.544+08:00'))<2, hsh+' '+hb.length+' '+hm.toISOString());
const hf=fs.readFileSync(path.join(D,'hap-facts.txt'),'utf8'), df=fs.readFileSync(path.join(D,'device-facts.txt'),'utf8');
ok('hap-facts/device-facts carry HAP/updateTime/Mission #130/build/133', hf.includes(hsh)&&hf.includes('3,281,324')&&hf.includes('20:30:40.544')&&df.includes('1797597059052')&&df.includes('20:30:59.052')&&df.includes('Mission #130')&&df.includes('86b647dc')&&hf.includes('133 pass / 0 fail'));
const btxt=fs.readFileSync(path.join(D,'build.txt'),'utf8'); ok('build.txt BUILD SUCCESSFUL in 9 s 229 ms; 33 tasks 17 executed/16 up-to-date', btxt.includes('BUILD SUCCESSFUL in 9 s 229 ms')&&btxt.includes('17 executed')&&btxt.includes('16 up-to-date'));
const ut=fs.readFileSync(path.join(D,'red-audit/unit-tests-red.txt'),'utf8'); ok('red unit run 133 pass / 0 fail', /tests 133/.test(ut)&&/pass 133/.test(ut)&&/fail 0/.test(ut));
const sb=fs.readFileSync('app/entry/src/main/ets/core/sessions/session-rename.ts','utf8'), tb=fs.readFileSync('tests/unit/session-rename.test.ts','utf8'), pg=fs.readFileSync('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets','utf8');
ok('session-rename.ts 122 lines; test 132 lines / 11 tests; page 3946 lines', sb.trimEnd().split(/\r?\n/).length===122&&tb.trimEnd().split(/\r?\n/).length===132&&(tb.match(/^test\(/gm)||[]).length===11&&pg.trimEnd().split(/\r?\n/).length===3946);
const num=git('diff','--numstat',base,parent,'--','app/entry/src/main/ets/workspace/NativeWorkspacePage.ets').trim().split(/\s+/); ok('feat page numstat +597/-5', num[0]==='597'&&num[1]==='5', num.join(' '));
const srcNames=git('diff','--name-only',base,parent,'--','app','tests').trim().split(/\r?\n/).sort(); ok('feat source diff = 3 intended files', JSON.stringify(srcNames)===JSON.stringify(['app/entry/src/main/ets/core/sessions/session-rename.ts','app/entry/src/main/ets/workspace/NativeWorkspacePage.ets','tests/unit/session-rename.test.ts'].sort()), srcNames.join(','));
ok('composer/EntryAbility/ConversationView/composer.test/deps unchanged since baseline', (()=>{try{git('diff','--quiet',base,head,'--','app/entry/src/main/ets/core/composer','app/entry/src/main/ets/entryability/EntryAbility.ets','app/entry/src/main/ets/components/ConversationView.ets','tests/unit/composer.test.ts','oh-package.json5','package.json','app/entry/oh-package.json5');return true;}catch{return false;}})());
// manifests
const p13=audit('P1-03a (closure, incl red 16)','artifacts/native/P1-03a','artifacts/native/P1-03a');
const p4=audit('P2-04 (closure, incl red 12)','artifacts/native/P2-04','artifacts/native/P2-04');
const p1=audit('P2-01 (sealed)','artifacts/native/P2-01','artifacts/native/P2-01');
const p04b=audit('P1-04b (closure, incl red 16)','artifacts/native/P1-04b','artifacts/native/P1-04b');
const p04c=audit('P1-04c (author-only interim; red-audit excluded)',D,'artifacts/native/P1-04c',{excludeRed:true});
ok('P1-03a 52/52; P2-04 48/48; P2-01 66/66; P1-04b 44/44; P1-04c author-only 39/39', p13.es.length===52&&p4.es.length===48&&p1.es.length===66&&p04b.es.length===44&&p04c.es.length===39);
say('P1-04c manifest preamble: '+p04c.s.split(/\r?\n/).slice(0,8).join(' | '));
// historical unchanged sets vs baseline fba640b
function changedPaths(a,b,prefix){return git('diff','--name-status',a,b,'--',prefix).trim().split(/\r?\n/).filter(Boolean);}
for(const [lab,dir] of [['P1-03a','artifacts/native/P1-03a'],['P2-04','artifacts/native/P2-04'],['P1-04b','artifacts/native/P1-04b'],['P2-01','artifacts/native/P2-01']]){const c=changedPaths(base,head,dir);say(lab+' changed '+base.slice(0,7)+'..HEAD: '+JSON.stringify(c));ok(lab+' historical files byte-unchanged at author delivery (closure may later append README/leak-scan/manifest only)', c.length===0);}
// P1-04b historical 20:08 snapshot still 3 init events in frozen evidence; live 4 in P1-04c runtime
const p04bRt=fs.readFileSync('artifacts/native/P1-04b/runtime-readback.txt','utf8'), p04cRt=fs.readFileSync(path.join(D,'runtime-readback.txt'),'utf8');
ok('P1-04b historical runtime text remains 3 init events/no title; P1-04c current runtime is 4 events with title; P1-04b README/manifest unchanged', p04bRt.includes('zstd frames: 2; decoded lines: 4')&&p04bRt.includes('3 events')&&p04cRt.includes('zstd frames: 3; decoded lines: 5 (1 header + 4 events)')&&p04cRt.includes('title event: seq=3')&&p04cRt.includes('that evidence is historical and unchanged'));
// acceptance history old blocks
const A=fs.readFileSync('docs/native-acceptance.md','utf8'), oldA=git('show',base+':docs/native-acceptance.md'), old9=git('show','9eb92e4:docs/native-acceptance.md');
const block=(s,start,end)=>{const i=s.indexOf(start);const j=s.indexOf(end,i);if(i<0||j<0)return null;return s.slice(i,j);};
ok('§4I byte-identical vs 9eb92e4', block(old9,'## 4I.','\n---\n')===block(A,'## 4I.','\n---\n'));
ok('§4J byte-identical vs 1958104 (must compare to old block)', block(oldA,'## 4J.','\n---\n')===block(A,'## 4J.','\n---\n')&&block(A,'## 4J.','\n---\n')!==null);
ok('§4K.6/§4K.7 P1-04b closure blocks unchanged from baseline acceptance', block(A,'### 4K.6 red 独立复核','\n## 4L.').trimEnd()===block(oldA,'### 4K.6 red 独立复核','\n---\n').trimEnd());
ok('§4L added after §4K; §4L.6 red review written at 20:50; §4L.5 pending and §4L.7 lead placeholder remain', A.includes('## 4L. P1-04c 长按会话菜单与 session/rename 重命名切片')&&A.includes('### 4L.5 red 独立复核清单（待执行；结果写入 §4L.6）')&&A.includes('### 4L.6 red 独立复核（2026-12-18 20:50 +08；通过（有保留，仅切片）；无未决 must-fix）')&&A.includes('### 4L.7 lead 收口（待 red 结论后）'));
const row=(s,id)=>s.split('\n').find(l=>l.startsWith('| '+id+' |'))||'';
ok('P2-04a / P1-03a / P1-04b rows unchanged vs baseline; P1-04c row now red-reviewed pass-with-reservations', row(oldA,'P2-04a')===row(A,'P2-04a')&&row(oldA,'P1-03a/04a/05a')===row(A,'P1-03a/04a/05a')&&row(oldA,'P1-04b')===row(A,'P1-04b')&&/^\| P1-04c \|/.test(row(A,'P1-04c'))&&row(A,'P1-04c').includes('通过（有保留，仅切片；red 独立复核）')&&row(A,'P1-04c').includes('red review'));
const ws=fs.readFileSync('docs/native-workspace.md','utf8'); ok('P1-03/P1-04/P1-05 and six P2 boxes still unchecked', ['P1-03','P1-04','P1-05'].every(k=>new RegExp('^- \\[ \\] \\*\\*'+k,'m').test(ws))&&(ws.match(/^- \[ \] \*\*P2-0/gm)||[]).length===6);
ok('worktree clean apart from expected P1-04c red-audit (+ optional acceptance red backfill)', /^(?: M docs\/native-acceptance\.md\s*)?(?:\?\? artifacts\/native\/P1-04c\/red-audit\/\s*)?$/.test(git('status','--porcelain=v1')));
say('FAIL count='+fails);fs.writeFileSync(path.join(D,'red-audit','hash-check.txt'),out.join('\n')+'\n');process.stdout.write(out.join('\n')+'\n');if(fails)process.exitCode=1;
