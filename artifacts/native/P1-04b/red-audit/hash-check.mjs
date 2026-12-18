// P1-04b red independent hash / manifest / history-seal audit (read-only; no writes outside red-audit outputs).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const R=process.cwd(), D=path.join(R,'artifacts/native/P1-04b'); const out=[]; const say=s=>out.push(s); let fails=0;
const ok=(name,cond,detail='')=>{say((cond?'ok   ':'FAIL ')+name+(detail?' :: '+detail:'')); if(!cond) fails++;};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'); const git=(...a)=>execFileSync('git',a,{encoding:'utf8',maxBuffer:64e6}); const gitBuf=(...a)=>execFileSync('git',a,{maxBuffer:64e6});
const walk=(d,rel='')=>{let a=[];for(const e of fs.readdirSync(d,{withFileTypes:true})){const r=rel?rel+'/'+e.name:e.name;if(e.isDirectory())a=a.concat(walk(path.join(d,e.name),r));else a.push(r);}return a;};
function readManifest(dir){const s=fs.readFileSync(path.join(dir,'manifest.txt'),'utf8');const es=[];for(const l of s.split(/\r?\n/)){const m=l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);if(m)es.push({sha:m[1],size:+m[2],rel:m[3].replace(/\\/g,'/')});}return {s,es};}
function audit(label,dir,relBase,{excludeRed=false,allowMissing=[]}={}){
  const {s,es}=readManifest(dir);const files=walk(dir).filter(f=>f!=='manifest.txt'&&!(excludeRed&&f.startsWith('red-audit/'))).filter(f=>!allowMissing.includes(f));let bad=0,blob=0,exact=0,norm=0;const changed=[];
  for(const e of es){const b=fs.readFileSync(path.join(dir,e.rel));if(b.length!==e.size||sha(b)!==e.sha){bad++;changed.push(e.rel);}const gb=gitBuf('show','HEAD:'+relBase+'/'+e.rel);if(gb.equals(b)){exact++;continue;}const bl=b.toString('utf8'), glb=gb.toString('utf8');if(bl.includes('\r\n')&&bl.replace(/\r\n/g,'\n')===glb){norm++;continue;}blob++;changed.push('BLOBDIFF:'+e.rel);}
  const listed=new Set(es.map(e=>e.rel));const uncovered=files.filter(f=>!listed.has(f));const missing=[...listed].filter(f=>!files.includes(f));
  say(`${label}: entries=${es.length} files=${files.length} redEntries=${es.filter(e=>e.rel.startsWith('red-audit/')).length} bad=${bad} blobExact=${exact} blobLfNormalized=${norm} blobBad=${blob} uncovered=${JSON.stringify(uncovered)} missing=${JSON.stringify(missing)}`); if(bad||blob||uncovered.length||missing.length)changed.forEach(x=>say('  DIFF '+x));
  return {s,es,changed};
}
say('== P1-04b red independent hash / manifest / history-seal audit ==');say('capturedAt: '+new Date().toISOString());
const head=git('rev-parse','HEAD').trim(), parent=git('rev-parse','HEAD^').trim(), baseline='19581040785c3178fdfc295252cc7fa27ff71231'; say('HEAD='+head+' parent='+parent+' baseline='+baseline); say('status="'+git('status','--porcelain=v1').trim()+'"'); say('commit date='+git('show','-s','--format=%ci',head).trim()+' subject='+git('show','-s','--format=%s',head).trim());
ok('HEAD is 5ad1e4dd58ad70745fd42653b3fe61d18d5bd714; parent is feat d895311d; baseline is 1958104', head==='5ad1e4dd58ad70745fd42653b3fe61d18d5bd714'&&parent==='d895311d8af697e792ca17d4bb5677a14f34f5b7'&&git('rev-parse',parent+'^').trim()===baseline);
const dstat=git('show','--numstat','--format=','HEAD'); const dnames=git('diff','--name-only',baseline,head).trim().split(/\r?\n/).filter(Boolean);
say('HEAD changed files: '+dnames.join(', '));
say('HEAD numstat non-binary: '+dstat.split(/\r?\n/).filter(l=>!l.startsWith('-\t-')).join(' | '));
const hapPath=path.join(R,'app/entry/build/default/outputs/default/entry-default-unsigned.hap');const hb=fs.readFileSync(hapPath), hsh=sha(hb), hm=fs.statSync(hapPath).mtime;
ok('HAP sha256/size/mtime', hsh==='21bd2af263ef9bdbab9cc87b4ba98f903232079d4344c0e842a693f7b3f435fd'&&hb.length===3192926&&Math.abs(hm.getTime()-Date.parse('2026-12-18T20:08:26.540+08:00'))<2, hsh+' '+hb.length+' '+hm.toISOString());
const hf=fs.readFileSync(path.join(D,'hap-facts.txt'),'utf8'), df=fs.readFileSync(path.join(D,'device-facts.txt'),'utf8');
ok('hap-facts and device-facts carry final HAP/updateTime/Mission', hf.includes(hsh)&&hf.includes('3,192,926')&&hf.includes('20:08:26.540')&&df.includes('1797595708834')&&df.includes('20:08:28.834')&&df.includes('Mission #129')&&df.includes('21bd2af2'));
const btxt=fs.readFileSync(path.join(D,'build.txt'),'utf8'); ok('build.txt BUILD SUCCESSFUL in 8 s 976 ms, 33 tasks 17 executed/16 up-to-date', btxt.includes('BUILD SUCCESSFUL in 8 s 976 ms')&&btxt.includes('17 executed')&&btxt.includes('16 up-to-date'));
const ut=fs.readFileSync(path.join(D,'red-audit/unit-tests-red.txt'),'utf8'); ok('red unit run 122 pass / 0 fail', /tests 122/.test(ut)&&/pass 122/.test(ut)&&/fail 0/.test(ut));
// source sizes / diff
const sb=fs.readFileSync('app/entry/src/main/ets/core/sessions/session-create.ts','utf8'), tb=fs.readFileSync('tests/unit/session-create.test.ts','utf8'), pg=fs.readFileSync('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets','utf8');
ok('session-create.ts 89 lines; test 87 lines / 7 tests; page 3354 lines', sb.trimEnd().split(/\r?\n/).length===89&&tb.trimEnd().split(/\r?\n/).length===87&&(tb.match(/^test\(/gm)||[]).length===7&&pg.trimEnd().split(/\r?\n/).length===3354);
const num=git('diff','--numstat',baseline,parent,'--','app/entry/src/main/ets/workspace/NativeWorkspacePage.ets').trim().split(/\s+/); ok('feat page numstat +272/-2', num[0]==='272'&&num[1]==='2', num.join(' '));
const srcNames=git('diff','--name-only',baseline,parent,'--','app','tests').trim().split(/\r?\n/).sort(); ok('feat source diff = 3 intended files', JSON.stringify(srcNames)===JSON.stringify(['app/entry/src/main/ets/core/sessions/session-create.ts','app/entry/src/main/ets/workspace/NativeWorkspacePage.ets','tests/unit/session-create.test.ts'].sort()), srcNames.join(','));
ok('composer/EntryAbility/ConversationView/composer.test unchanged since 1958104', (()=>{try{git('diff','--quiet',baseline,head,'--','app/entry/src/main/ets/core/composer','app/entry/src/main/ets/entryability/EntryAbility.ets','app/entry/src/main/ets/components/ConversationView.ets','tests/unit/composer.test.ts');return true;}catch{return false;}})());
// manifests
const p13=audit('P1-03a (closure, incl red 16)','artifacts/native/P1-03a','artifacts/native/P1-03a');
const p4=audit('P2-04 (closure, incl red 12)','artifacts/native/P2-04','artifacts/native/P2-04');
const p1=audit('P2-01 (sealed)','artifacts/native/P2-01','artifacts/native/P2-01');
const p04=audit('P1-04b (author-only interim; red-audit excluded)',D,'artifacts/native/P1-04b',{excludeRed:true});
ok('P1-03a manifest 52/52; P2-04 48/48; P2-01 66/66; P1-04b author-only 28/28', p13.es.length===52&&p4.es.length===48&&p1.es.length===66&&p04.es.length===28);
say('P1-04b manifest preamble: '+p04.s.split(/\r?\n/).slice(0,7).join(' | '));
// historical evidence unchanged sets
function changedPaths(a,b,prefix){return git('diff','--name-status',a,b,'--',prefix).trim().split(/\r?\n/).filter(Boolean);}
say('P1-03a changed '+baseline+'..HEAD: '+changedPaths(baseline,head,'artifacts/native/P1-03a').join(' ; '));
say('P2-04 changed '+baseline+'..HEAD: '+changedPaths(baseline,head,'artifacts/native/P2-04').join(' ; '));
say('P2-01 changed '+baseline+'..HEAD: "'+changedPaths(baseline,head,'artifacts/native/P2-01').join(' ; ')+'"');
ok('P1-03a only README/leak-scan.txt/manifest changed', changedPaths(baseline,head,'artifacts/native/P1-03a').map(x=>x.split('\t')[1]).sort().join(',')==='artifacts/native/P1-03a/README.md,artifacts/native/P1-03a/leak-scan.txt,artifacts/native/P1-03a/manifest.txt');
ok('P2-04 only README/leak-scan.txt/manifest changed', changedPaths(baseline,head,'artifacts/native/P2-04').map(x=>x.split('\t')[1]).sort().join(',')==='artifacts/native/P2-04/README.md,artifacts/native/P2-04/leak-scan.txt,artifacts/native/P2-04/manifest.txt');
ok('P2-01 untouched', changedPaths(baseline,head,'artifacts/native/P2-01').length===0);
// compare previous closure manifests entries: unchanged evidence
function entriesAtCommit(dir,commit){const s=git('show',commit+':artifacts/native/'+dir+'/manifest.txt');const es=[];for(const l of s.split(/\r?\n/)){const m=l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);if(m)es.push({sha:m[1],size:+m[2],rel:m[3].replace(/\\/g,'/')});}return es;}
for(const [label,dir,rel] of [['P1-03a','P1-03a','artifacts/native/P1-03a'],['P2-04','P2-04','artifacts/native/P2-04']]){const old=entriesAtCommit(label,baseline), cur=readManifest(path.join(R,rel)).es;const oldMap=new Map(old.map(e=>[e.rel,e.sha])), curMap=new Map(cur.map(e=>[e.rel,e.sha]));const changed=cur.filter(e=>oldMap.get(e.rel)!==e.sha).map(e=>e.rel);const added=cur.filter(e=>!oldMap.has(e.rel)).map(e=>e.rel);const removed=old.filter(e=>!curMap.has(e.rel)).map(e=>e.rel);say(label+' manifest vs previous closure (baseline 1958104): changed='+JSON.stringify(changed)+' added='+JSON.stringify(added)+' removed='+JSON.stringify(removed));ok(label+' prior evidence entries (non-README/leak-scan) unchanged', changed.every(r=>r==='README.md'||r==='leak-scan.txt')&&added.length===0&&removed.length===0);}
// acceptance history old blocks
const A=fs.readFileSync('docs/native-acceptance.md','utf8'), oldA=git('show','1958104:docs/native-acceptance.md'), old9=git('show','9eb92e4:docs/native-acceptance.md');
const block=(s,start,end)=>{const i=s.indexOf(start);const j=s.indexOf(end,i);if(i<0||j<0)return null;return s.slice(i,j);};
ok('§4I byte-identical vs 9eb92e4', block(old9,'## 4I.','\n---\n')===block(A,'## 4I.','\n---\n'));
ok('§4J block byte-identical vs 1958104', block(oldA,'## 4J.','\n---\n')===block(A,'## 4J.','\n---\n'));
ok('§4K added after 4J; 4K.6 red review now written; 4K.5/4K.7 closure placeholders remain for lead', A.includes('### 4K.6 red 独立复核（2026-12-18 20:20；通过（有保留，仅切片））')&&A.includes('### 4K.7 lead 收口（待 red 结论后）')&&A.includes('### 4K.5 red 独立复核清单（待执行；结果写入 §4K.6）'));
const row=(s,id)=>s.split('\n').find(l=>l.startsWith('| '+id+' |'))||'';
ok('P2-04a row unchanged; P1-03a P1-row unchanged', row(oldA,'P2-04a')===row(A,'P2-04a')&&row(oldA,'P1-03a/04a/05a')===row(A,'P1-03a/04a/05a'));
// workspace boxes and no stale closure changes
const ws=fs.readFileSync('docs/native-workspace.md','utf8'); ok('P1-03/P1-04/P1-05 and six P2 boxes still unchecked', ['P1-03','P1-04','P1-05'].every(k=>new RegExp('^- \\[ \\] \\*\\*'+k,'m').test(ws))&&(ws.match(/^- \[ \] \*\*P2-0/gm)||[]).length===6);
say('FAIL count='+fails);fs.writeFileSync(path.join(D,'red-audit','hash-check.txt'),out.join('\n')+'\n');process.stdout.write(out.join('\n')+'\n');if(fails)process.exitCode=1;
