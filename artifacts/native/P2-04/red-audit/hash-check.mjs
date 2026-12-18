// P2-04a red independent hash/manifest/commit consistency audit. Read-only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const R=process.cwd(), P4=path.join(R,'artifacts/native/P2-04'), P1=path.join(R,'artifacts/native/P2-01');
const say=(...a)=>out.push(a.join(' '));const out=[];const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function walk(d,rel=''){let a=[];for(const e of fs.readdirSync(d,{withFileTypes:true})){const r=rel?rel+'/'+e.name:e.name;if(e.isDirectory())a=a.concat(walk(path.join(d,e.name),r));else a.push(r);}return a;}
function readManifest(p){const s=fs.readFileSync(p,'utf8');const lines=s.split(/\r?\n/);const entries=[];let preamble=[];for(const l of lines){const m=l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);if(m)entries.push({sha:m[1],size:+m[2],rel:m[3].replace(/\\/g,'/')});else preamble.push(l);}return {entries,preamble};}
say('== P2-04a red independent manifest/hash/commit audit ==');say('capturedAt: '+new Date().toISOString());say('HEAD: '+execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim());
const {entries,preamble}=readManifest(path.join(P4,'manifest.txt'));const files=walk(P4).filter(f=>f!=='manifest.txt'&&!f.startsWith('red-audit/'));const listed=new Set(entries.map(e=>e.rel));let bad=0;for(const e of entries){const f=path.join(P4,e.rel);if(!fs.existsSync(f)){bad++;say('MISSING '+e.rel);continue;}const b=fs.readFileSync(f);if(b.length!==e.size||sha(b)!==e.sha){bad++;say('MISMATCH '+e.rel);}}
say('manifest entries: '+entries.length+'; files(excl manifest, red-audit): '+files.length+'; uncovered: '+JSON.stringify(files.filter(f=>!listed.has(f)))+'; listed-nonexistent: '+JSON.stringify([...listed].filter(f=>!files.includes(f)))+'; bad sha/size: '+bad);
let blobBad=0;for(const e of entries){let b;try{b=execFileSync('git',['show',`HEAD:artifacts/native/P2-04/${e.rel}`],{encoding:'buffer',maxBuffer:20*1024*1024});}catch{b=null;}if(!b||b.length!==e.size||sha(b)!==e.sha){blobBad++;say('BLOB MISMATCH '+e.rel);}}
say('HEAD blob content equals manifest for all entries: '+(blobBad===0)+' (bad='+blobBad+')');
say('manifest generatedAt line: '+(preamble.find(l=>l.startsWith('generatedAt:'))||''));say('HEAD committer date: '+execFileSync('git',['show','-s','--format=%cI','HEAD'],{encoding:'utf8'}).trim()+'; manifest mtime: '+fs.statSync(path.join(P4,'manifest.txt')).mtime.toISOString());
const hp=path.join(R,'app/entry/build/default/outputs/default/entry-default-unsigned.hap');const hb=fs.readFileSync(hp);say('local HAP: sha256='+sha(hb)+' size='+hb.length+' mtime='+fs.statSync(hp).mtime.toISOString());say('hap-facts matches local sha: '+fs.readFileSync(path.join(P4,'hap-facts.txt'),'utf8').includes(sha(hb))+' ; size: '+fs.readFileSync(path.join(P4,'hap-facts.txt'),'utf8').includes(String(hb.length)));
// P2-01 manifest still 66/66 and untouched evidence except docs-side files
const p1=readManifest(path.join(P1,'manifest.txt'));const p1files=walk(P1).filter(f=>f!=='manifest.txt');let p1bad=0;for(const e of p1.entries){const f=path.join(P1,e.rel);if(!fs.existsSync(f)){p1bad++;continue;}const b=fs.readFileSync(f);if(b.length!==e.size||sha(b)!==e.sha)p1bad++;}say('P2-01 manifest entries: '+p1.entries.length+'; files(excl manifest): '+p1files.length+'; bad='+p1bad+'; uncovered='+JSON.stringify(p1files.filter(f=>!p1.entries.some(e=>e.rel===f))));
say('feat 16b69ab numstat:\n'+execFileSync('git',['diff','--numstat','e405b71','16b69ab'],{encoding:'utf8'}).trim());
say('docs claimed source line stats check: composer lines actual='+fs.readFileSync('app/entry/src/main/ets/core/composer/composer.ts','utf8').trimEnd().split(/\r?\n/).length);
say('P2-01 changed names e405b71..HEAD: '+execFileSync('git',['diff','--name-only','e405b71','HEAD','--','artifacts/native/P2-01'],{encoding:'utf8'}).trim().split(/\r?\n/).join(', '));
say('P2-01 image/prompt changes e405b71..HEAD: '+JSON.stringify(execFileSync('git',['diff','--name-only','e405b71','HEAD','--','artifacts/native/P2-01/final*.jpeg','artifacts/native/P2-01/prompt*.json','artifacts/native/P2-01/red-audit'],{encoding:'utf8'}).trim()));
say('P2-04 evidence modified outside red-audit since HEAD: '+execFileSync('git',['status','--porcelain=v1','--','artifacts/native/P2-04'],{encoding:'utf8'}).trim().split(/\r?\n/).filter(Boolean).join(' | '));
// docs/workspace boxes
const ws=fs.readFileSync('docs/native-workspace.md','utf8');say('workspace P2 boxes unchecked: '+(ws.match(/^- \[ \] \*\*P2-0/gm)||[]).length);
const here=path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'));fs.writeFileSync(path.join(here,'hash-check.txt'),out.join('\n')+'\n');process.stdout.write(out.join('\n')+'\n');
