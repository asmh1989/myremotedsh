// P1-04c red independent read-only JSONL / workspace audit. Never prints cwd, credentials, owner URL, cookie or raw records.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { zstdDecompressSync } from 'node:zlib';
import { extractHistoryView } from '../../../../app/entry/src/main/ets/core/protocol/history.ts';
function frames(buf){const MAGIC=0xfd2fb528;let off=0;const out=[];while(off<buf.length){const start=off;if(buf.length-off<4||buf.readUInt32LE(off)!==MAGIC)throw new Error('bad magic');off+=4;const d=buf[off++];const fcs=d>>6;const single=(d>>5)&1;const checksum=(d>>2)&1;const dict=d&3;const fcsSize=[single?1:0,2,4,8][fcs];if(!single)off+=1;off+=dict===3?4:dict;off+=fcsSize;for(;;){const bh=buf.readUIntLE(off,3);off+=3;const last=bh&1;const type=(bh>>1)&3;const size=bh>>3;off+=type===1?1:size;if(last)break;}if(checksum)off+=4;out.push(buf.subarray(start,off));}return out;}
const here=path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'));
const rt=path.join(os.tmpdir(),'dsh-native-p04');const root=path.join(rt,'home','sessions');
function findSid(sid){for(const k of fs.readdirSync(root)){const p=path.join(root,k,sid,'session.v4.jsonl.zstd');if(fs.existsSync(p))return p;}throw new Error('session jsonl not found '+sid);}
const MAIN='session-cd93f221-697e-4115-b83d-986506a8bf80', NEW='session-0eedc011-2f71-421d-880d-a47817f1bb04';
function load(sid){const file=findSid(sid);const buf=fs.readFileSync(file);const fr=frames(buf);let text='';for(const f of fr)text+=zstdDecompressSync(f).toString('utf8');const all=text.split('\n').filter(Boolean).map(l=>JSON.parse(l));return {file,buf,fr,text,all,header:all[0],raw:all.slice(1)};}
const out=[];const say=s=>out.push(s);
say('== P1-04c red independent runtime / workspace audit (read-only snapshot) ==');say('capturedAt: '+new Date().toISOString());
say('access: read-only decode of isolated Host JSONL under %TEMP%; no Host RPC, no credentials printed, no cwd printed');
const m=load(MAIN), n=load(NEW);
const viewOf=raw=>extractHistoryView(raw.map(r=>({...r,isAppendSurface:r.surfaceOp==='append',isReplacementSurface:r.surfaceOp!==undefined&&r.surfaceOp!==null&&typeof r.surfaceOp==='object',ignorable:r.ignorable===true})));
const tc=raw=>{const o={};for(const e of raw)o[e.type]=(o[e.type]||0)+1;return o;};
for(const [label,s] of [['P2-04a main',m],['P1-04c new',n]]){
  if(label==='P2-04a main'){
    const raw=s.raw,v=viewOf(raw),cnt=v.counts;const humans=raw.filter(e=>e.type==='user/message'&&e.data&&e.data.source&&e.data.source.kind==='user');const ends=raw.filter(e=>e.type==='turn/end');const rpc=new Map();for(const h of humans){const id=h.data.source.rpcId;if(!id)throw new Error('missing rpcId');rpc.set(id,(rpc.get(id)||0)+1);}const txtOf=h=>Array.isArray(h.data.content)?h.data.content.map(p=>p&&typeof p.text==='string'?p.text:'').join(''):(typeof h.data.content==='string'?h.data.content:'');
    say('['+label+'] header type='+s.header.type+' version='+s.header.version+' idMatches='+(s.header.id===MAIN)+'; file bytes='+s.buf.length+' mtime='+fs.statSync(s.file).mtime.toISOString());
    say('  frames='+s.fr.length+' lines='+s.all.length+' events='+raw.length+' seq='+raw[0].seq+'..'+raw[raw.length-1].seq+' contiguous='+raw.every((e,i)=>e.seq===i));
    say('  view='+JSON.stringify(cnt)+' entries='+v.entries.length);
    say('  user total='+(tc(raw)['user/message']||0)+' humans='+humans.length+' rpcIds distinct='+rpc.size+' allCount1='+[...rpc.values()].every(x=>x===1)+' turnEnd='+ends.length);
    say('  last two humans: '+humans.slice(-2).map(h=>'seq'+h.seq+'/'+h.data.source.rpcId+'/'+txtOf(h).length+'chars').join(' | '));
    say('  last two ends: '+ends.slice(-2).map(e=>'seq'+e.seq+':'+e.data.reason.kind).join(' | '));
    const draft='断网发送失败草稿：原文应保留 P2-04C';say('  offline draft humanHits='+humans.filter(h=>txtOf(h).includes(draft)).length+' anywhere='+(s.text.includes(draft)?'yes':'no'));
    say('  main expected 162/18/15/0/123='+(cnt.events===162&&cnt.user===18&&cnt.assistant===15&&(cnt.toolCalls+cnt.toolResults)===0&&cnt.hiddenEvents===123));
  } else {
    const raw=s.raw,v=viewOf(raw),cnt=v.counts;const typ=tc(raw);const human=raw.filter(e=>e.type==='user/message').length;const title=raw.filter(e=>String(e.type).includes('title')).length;
    say('['+label+'] header type='+s.header.type+' version='+s.header.version+' idMatches='+(s.header.id===NEW)+'; file bytes='+s.buf.length+' mtime='+fs.statSync(s.file).mtime.toISOString());
    say('  frames='+s.fr.length+' lines='+s.all.length+' events='+raw.length+' seq='+(raw[0]&&raw[0].seq)+'..'+(raw[raw.length-1]&&raw[raw.length-1].seq)+' contiguous='+raw.every((e,i)=>e.seq===i));
    say('  event types='+JSON.stringify(typ)+' order='+raw.map(e=>e.seq+':'+e.type).join(', '));
    say('  view='+JSON.stringify(cnt)+' entries='+v.entries.length+' user='+human+' titleEvents='+title);
    const titleEv=raw.find(e=>e.type==='session/title'); const titleData=titleEv&&titleEv.data||{}; say('  session/title event seq='+(titleEv&&titleEv.seq)+' title='+JSON.stringify(titleData.title)+' source='+JSON.stringify(titleData.source)+' messageSeqs='+JSON.stringify(titleData.messageSeqs)); say('  expected 3 init + 1 user session/title seq3 / 0 messages / view 4-0-0-0-4='+(raw.length===4&&typ['permission/preset']===1&&typ['sandbox/mode']===1&&typ['approval/policy']===1&&typ['session/title']===1&&cnt.events===4&&cnt.user===0&&cnt.assistant===0&&(cnt.toolCalls+cnt.toolResults)===0&&cnt.hiddenEvents===4&&v.entries.length===0&&human===0&&title===1&&titleEv&&titleEv.seq===3&&titleData.title==='P1-04c 重命名核对'&&titleData.source&&titleData.source.kind==='user'&&Array.isArray(titleData.messageSeqs)&&titleData.messageSeqs.length===0));
    // compare decoded header cwd (if present) with fresh list new-session cwd; values are never printed
    let rawCwd='';try{const fresh=JSON.parse(fs.readFileSync(path.join(os.tmpdir(),'p1-04c-red-list.json'),'utf8'));const row=(fresh.sessions||[]).find(r=>r.sessionId===NEW);rawCwd=row?row.cwd:'';}catch{}
    const hcwd=typeof s.header.cwd==='string'?s.header.cwd:'';
    say('  header has cwd='+(hcwd.length>0)+' headerCwdEqualsFreshListNewCwd='+(hcwd.length>0&&hcwd===rawCwd));
  }
}
// author runtime summary cross-check (numbers only)
const auth=fs.readFileSync(path.join(process.cwd(),'artifacts/native/P1-04c/runtime-readback.txt'),'utf8');
say('author runtime-readback has main 162/18/15/0/123='+auth.includes('162/18/15/0/123')+' ; new frames3/5lines/4events='+(auth.includes('zstd frames: 3; decoded lines: 5')&&auth.includes('1 header + 4 events'))+' ; title-event='+auth.includes('title event: seq=3 title="P1-04c 重命名核对" source=user messageSeqs=[]')+' ; main 59frames/163lines='+(auth.includes('zstd frames: 59; decoded lines: 163')));
// workspace registry independent check
const wb=fs.readFileSync(path.join(rt,'home','storages','workspace.json'));const w=JSON.parse(wb.toString('utf8'));const workspaces=w.tables&&w.tables.workspaces||{};const members=Object.entries(workspaces).map(([id,v])=>[v.title||id,(v.sessionIds||[]).length]);const memberIds=Object.values(workspaces).flatMap(v=>v.sessionIds||[]);
say('workspace.json size='+wb.length+' sha256='+crypto.createHash('sha256').update(wb).digest('hex')+' mtime='+fs.statSync(path.join(rt,'home','storages','workspace.json')).mtime.toISOString());
say('workspace members='+JSON.stringify(members)+' global.workspaceIds='+(w.global.workspaceIds||[]).length+' archived='+JSON.stringify(w.global.archivedSessionIds)+' pinned='+JSON.stringify(w.global.pinnedSessionIds)+' newSessionInOfficialMembers='+memberIds.includes(NEW)+' mainInOfficialMembers='+memberIds.includes(MAIN));
say('expected workspace sha ae59e6da257da903ed61b6bf064c0ecadb626b7759807dfa8f0a3ed31dfb7517='+(crypto.createHash('sha256').update(wb).digest('hex')==='ae59e6da257da903ed61b6bf064c0ecadb626b7759807dfa8f0a3ed31dfb7517')+' ; expected member counts a/b='+JSON.stringify(members.map(x=>x[1]).sort((a,b)=>a-b))+'='+JSON.stringify([2,3]));
say('note: live JSONL/workspace registry can change if the user later uses Host; this is a point-in-time read-only snapshot; no Host write by red.');
fs.writeFileSync(path.join(here,'runtime-check.txt'),out.join('\n')+'\n');process.stdout.write(out.join('\n')+'\n');
