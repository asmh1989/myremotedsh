// P1-03a red independent hash/manifest/commit/evidence audit. Read-only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const R=process.cwd(), P13=path.join(R,'artifacts/native/P1-03a'), P4=path.join(R,'artifacts/native/P2-04'), P1=path.join(R,'artifacts/native/P2-01');
const out=[]; const say=(...a)=>out.push(a.join(' ')); const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function walk(d,rel=''){let a=[];for(const e of fs.readdirSync(d,{withFileTypes:true})){const r=rel?rel+'/'+e.name:e.name;if(e.isDirectory())a=a.concat(walk(path.join(d,e.name),r));else a.push(r);}return a;}
function readManifest(p){const s=fs.readFileSync(p,'utf8');const lines=s.split(/\r?\n/);const entries=[];let preamble=[];for(const l of lines){const m=l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);if(m)entries.push({sha:m[1],size:+m[2],rel:m[3].replace(/\\/g,'/')});else preamble.push(l);}return {entries,preamble};}
function manifestAudit(label,dir,excludeRed){
  const {entries,preamble}=readManifest(path.join(dir,'manifest.txt'));
  const files=walk(dir).filter(f=>f!=='manifest.txt'&&!(excludeRed&&f.startsWith('red-audit/')));
  const listed=new Set(entries.map(e=>e.rel)); let bad=0, directBlob=0, lfBlob=0; const crlfWorktree=[];
  for(const e of entries){const f=path.join(dir,e.rel);if(!fs.existsSync(f)){bad++;say('MISSING '+label+' '+e.rel);continue;}const b=fs.readFileSync(f);if(b.length!==e.size||sha(b)!==e.sha){bad++;say('MISMATCH '+label+' '+e.rel);} }
  for(const e of entries){let b;try{b=execFileSync('git',['show',`HEAD:artifacts/native/${label==='P1-03a'?'P1-03a':label==='P2-04'?'P2-04':'P2-01'}/${e.rel}`],{encoding:'buffer',maxBuffer:32*1024*1024});}catch{b=null;} if(!b){say('NO BLOB '+label+' '+e.rel);continue;} if(sha(b)===e.sha) directBlob++; else { const w=fs.readFileSync(path.join(dir,e.rel)); const wlf=Buffer.from(w.toString('utf8').replace(/\r\n/g,'\n')); if(sha(b)===sha(wlf)){lfBlob++;crlfWorktree.push(e.rel);} else say('BLOB MISMATCH '+label+' '+e.rel); }}
  say(`${label} manifest entries=${entries.length}; files(excl manifest${excludeRed?', red-audit':''})=${files.length}; uncovered=${JSON.stringify(files.filter(f=>!listed.has(f)))}; listed-nonexistent=${JSON.stringify([...listed].filter(f=>!files.includes(f)))}; bad sha/size=${bad}; HEAD blob exact=${directBlob}, LF-normalized worktree content matches blob=${lfBlob} (CRLF worktree files: ${crlfWorktree.length}${crlfWorktree.length?': '+crlfWorktree.join(', '):''}), bad=${entries.length-directBlob-lfBlob}`);
  const ga=preamble.find(l=>l.startsWith('generatedAt:'))||''; say(`${label} manifest generatedAt: ${ga}`); say(`${label} manifest mtime=${fs.statSync(path.join(dir,'manifest.txt')).mtime.toISOString()}`);
  return {entries,files};
}
say('== P1-03a red independent manifest/hash/commit audit =='); say('capturedAt: '+new Date().toISOString());
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(); say('HEAD: '+head); say('status: '+JSON.stringify(execFileSync('git',['status','--porcelain=v1'],{encoding:'utf8'}).trim()));
say('HEAD committer date: '+execFileSync('git',['show','-s','--format=%cI','HEAD'],{encoding:'utf8'}).trim()); say('HEAD author date: '+execFileSync('git',['show','-s','--format=%aI','HEAD'],{encoding:'utf8'}).trim());
manifestAudit('P1-03a',P13,true);
manifestAudit('P2-04',P4,false);
manifestAudit('P2-01',P1,false);
// HAP facts
const hp=path.join(R,'app/entry/build/default/outputs/default/entry-default-unsigned.hap');const hb=fs.readFileSync(hp);const hs=sha(hb);
say(`local HAP sha256=${hs} size=${hb.length} mtime=${fs.statSync(hp).mtime.toISOString()}`);
for(const name of ['P1-03a','P2-04']){const t=fs.readFileSync(path.join(R,'artifacts/native',name,'hap-facts.txt'),'utf8'); say(`${name} hap-facts contains sha=${t.includes(hs)} size=${t.includes(String(hb.length))}`);}
say('note: P2-04 hap-facts is historical/frozen for the P2-04a HAP (2421d8b5…); local HAP is now P1-03a c3f2a3c4…, so P2-04 false is expected. P1-03a device-facts carries updateTime/Mission; full HAP sha is in hap-facts.txt.');
const df=fs.readFileSync(path.join(P13,'device-facts.txt'),'utf8'); say('P1-03a device-facts contains updateTime 1797594556064='+df.includes('1797594556064')+'; Mission #124='+df.includes('Mission ID #124')+'; HAP sha='+df.includes(hs)); say('device-facts updateTime line: '+(df.split(/\r?\n/).find(l=>l.includes('updateTime='))||'').trim());
// commits / numstat
say('feat 7e271b5 numstat:\n'+execFileSync('git',['diff','--numstat','9eb92e4','7e271b5'],{encoding:'utf8'}).trim());
say('fix 8d0896e numstat:\n'+execFileSync('git',['diff','--numstat','5b54634','8d0896e'],{encoding:'utf8'}).trim());
say('feat+fix 9eb92e4..8d0896e numstat:\n'+execFileSync('git',['diff','--numstat','9eb92e4','8d0896e'],{encoding:'utf8'}).trim());
for(const f of ['app/entry/src/main/ets/core/sessions/session-browser.ts','tests/unit/session-browser.test.ts']){say(f+' actual lines='+fs.readFileSync(f,'utf8').trimEnd().split(/\r?\n/).length);}
say('session-browser tests='+ (fs.readFileSync('tests/unit/session-browser.test.ts','utf8').match(/^test\(/gm)||[]).length);
// P2-04 evidence changes vs P2-04a closure 9eb92e4
const p4names=execFileSync('git',['diff','--name-status','9eb92e4','HEAD','--','artifacts/native/P2-04'],{encoding:'utf8'}).trim(); say('P2-04 changed 9eb92e4..HEAD:\n'+p4names);
const p4imgs=execFileSync('git',['diff','--name-only','9eb92e4','HEAD','--','artifacts/native/P2-04/final-*.jpeg','artifacts/native/P2-04/ui-*.txt','artifacts/native/P2-04/runtime-*','artifacts/native/P2-04/red-audit'],{encoding:'utf8'}).trim(); say('P2-04 images/dumps/runtime/red-audit changed 9eb92e4..HEAD: '+JSON.stringify(p4imgs));
const p1names=execFileSync('git',['diff','--name-only','9eb92e4','HEAD','--','artifacts/native/P2-01'],{encoding:'utf8'}).trim(); say('P2-01 changed 9eb92e4..HEAD: '+JSON.stringify(p1names));
const p4readmeDiff=execFileSync('git',['diff','--unified=0','9eb92e4','HEAD','--','artifacts/native/P2-04/README.md'],{encoding:'utf8'}); say('P2-04 README diff 9eb92e4..HEAD:\n'+p4readmeDiff.trim()); 
// acceptance history check
const oldA=execFileSync('git',['show','9eb92e4:docs/native-acceptance.md'],{encoding:'utf8'}); const curA=fs.readFileSync('docs/native-acceptance.md','utf8');
function section(s,start,endMarker){const i=s.indexOf(start);if(i<0)return null;const j=s.indexOf(endMarker,i);return j<0?null:s.slice(i,j);}
const old4I=section(oldA,'## 4I.','\n---\n'); const cur4I=section(curA,'## 4I.','\n---\n'); say('acceptance §4I block byte-identical 9eb92e4..HEAD: '+(old4I===cur4I)+' (old len '+old4I?.length+', cur len '+cur4I?.length+')');
const getRow=(s,id)=>{const l=s.split(/\r?\n/).find(x=>x.startsWith('| '+id+' |'));return l||null;}; say('P2-04a status row identical: '+(getRow(oldA,'P2-04a')===getRow(curA,'P2-04a'))); say('P1-03a/04a/05a row present: '+!!getRow(curA,'P1-03a/04a/05a')); say('acceptance diff stat 9eb92e4..HEAD: '+execFileSync('git',['diff','--numstat','9eb92e4','HEAD','--','docs/native-acceptance.md'],{encoding:'utf8'}).trim());
// docs / boxes
const ws=fs.readFileSync('docs/native-workspace.md','utf8'); say('workspace P1-03/04/05 unchecked: '+['P1-03','P1-04','P1-05'].filter(k=>new RegExp('^- \\[ \\] \\*\\*'+k, 'm').test(ws)).join(',')); say('workspace P2 boxes unchecked: '+(ws.match(/^- \[ \] \*\*P2-0/gm)||[]).length);
// README doc checks
const rd=fs.readFileSync(path.join(P13,'README.md'),'utf8'); const dup=(rd.match(/三次候选构建期间均未向 Host 发送/g)||[]).length; say('README duplicate 三次候选构建 bullet count='+dup); say('README mentions 4b2f451c='+(rd.includes('4b2f451c'))+'; mentions c3f2a3c4='+(rd.includes('c3f2a3c4'))+'; old HAP d71661ea still described as superseded='+(rd.includes('`d71661ea…`')));
const here=path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'));fs.writeFileSync(path.join(here,'hash-check.txt'),out.join('\n')+'\n');process.stdout.write(out.join('\n')+'\n');
