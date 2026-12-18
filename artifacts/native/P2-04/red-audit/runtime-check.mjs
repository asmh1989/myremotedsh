// P2-04a red independent read-only runtime audit. Never prints cwd, credentials, owner URL, cookie or raw records.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { zstdDecompressSync } from 'node:zlib';
import { extractHistoryView } from '../../../../app/entry/src/main/ets/core/protocol/history.ts';
function frames(buf){const MAGIC=0xfd2fb528;let off=0;const out=[];while(off<buf.length){const start=off;if(buf.length-off<4||buf.readUInt32LE(off)!==MAGIC)throw new Error('bad magic');off+=4;const d=buf[off++];const fcs=d>>6;const single=(d>>5)&1;const checksum=(d>>2)&1;const dict=d&3;const fcsSize=[single?1:0,2,4,8][fcs];if(!single)off+=1;off+=dict===3?4:dict;off+=fcsSize;for(;;){const bh=buf.readUIntLE(off,3);off+=3;const last=bh&1;const type=(bh>>1)&3;const size=bh>>3;off+=type===1?1:size;if(last)break;}if(checksum)off+=4;out.push(buf.subarray(start,off));}return out;}
const rt=path.join(os.tmpdir(),'dsh-native-p04');const root=path.join(rt,'home','sessions');const cwdKey=fs.readdirSync(root).find(n=>n.includes('dsh-p0-test'));const sid='session-cd93f221-697e-4115-b83d-986506a8bf80';const file=path.join(root,cwdKey,sid,'session.v4.jsonl.zstd');const buf=fs.readFileSync(file);const fr=frames(buf);let text='';for(const f of fr)text+=zstdDecompressSync(f).toString('utf8');const all=text.split('\n').filter(Boolean).map(l=>JSON.parse(l));const header=all[0],raw=all.slice(1);
const out=[];const say=s=>out.push(s);say('== P2-04a red independent runtime audit (read-only snapshot) ==');say('capturedAt: '+new Date().toISOString());say('access: read-only decode of isolated Host JSONL under %TEMP%; no Host RPC, no credentials printed, no cwd printed');say('location: %TEMP%\\dsh-native-p04\\home\\sessions\\<cwd-key>\\<sessionId>\\session.v4.jsonl.zstd');
const typeCounts={};for(const e of raw)typeCounts[e.type]=(typeCounts[e.type]||0)+1;
say('header: type='+header.type+' version='+header.version+' idMatches='+(header.id===sid));
say('zstd frames: '+fr.length+'; decoded lines: '+all.length+' (1 header + '+raw.length+' events)');say('seq: '+raw[0].seq+'..'+raw[raw.length-1].seq+'; contiguous='+raw.every((e,i)=>e.seq===i));say('event types: '+JSON.stringify(typeCounts));
const view=extractHistoryView(raw.map(r=>({...r,isAppendSurface:r.surfaceOp==='append',isReplacementSurface:r.surfaceOp!==undefined&&r.surfaceOp!==null&&typeof r.surfaceOp==='object',ignorable:r.ignorable===true})));
say('extractHistoryView counts: '+JSON.stringify(view.counts));say('entries='+view.entries.length+'; reasoning='+view.entries.filter(e=>e.kind==='reasoning').length+'; notices='+view.entries.filter(e=>e.kind==='notice').length);
const humans=raw.filter(e=>e.type==='user/message'&&e.data&&e.data.source&&e.data.source.kind==='user');const injected=raw.filter(e=>e.type==='user/message'&&!(e.data&&e.data.source&&e.data.source.kind==='user'));const ends=raw.filter(e=>e.type==='turn/end');
const rpc=new Map();for(const h of humans){const id=h.data.source.rpcId;if(!id)throw new Error('human missing rpcId');rpc.set(id,(rpc.get(id)||0)+1);}say('user/message total='+(typeCounts['user/message']||0)+'; human='+humans.length+'; injected/non-human='+injected.length);say('human rpcIds: distinct='+rpc.size+'; all count==1='+[...rpc.values()].every(n=>n===1));say('human rpcId field location check: all have data.source.rpcId='+humans.every(h=>typeof h.data.source.rpcId==='string'&&h.data.source.rpcId.length>0));
const txtOf=h=>Array.isArray(h.data.content)?h.data.content.map(p=>p&&typeof p.text==='string'?p.text:'').join(''):(typeof h.data.content==='string'?h.data.content:'');say('turn/end total='+ends.length);
for(const e of ends.slice(-3))say('turn/end seq='+e.seq+' data='+JSON.stringify(e.data));
say('last human messages:');
for(const h of humans.slice(-3)){const id=h.data.source.rpcId;const nextEnd=ends.find(e=>e.seq>h.seq);const t=txtOf(h);say('  seq='+h.seq+' rpcId='+id+' count='+rpc.get(id)+' chars='+t.length+' singleLine='+(!t.includes('\n'))+' tz='+(h.data.source.clientTimeZone||'')+' nextTurnEnd='+(nextEnd?nextEnd.seq+':'+nextEnd.data.reason.kind:'none'));}
say('offline draft exact 21-char text: humanHits='+humans.filter(h=>txtOf(h).includes('断网发送失败草稿：原文应保留 P2-04C')).length+'; anywhereInDecodedJsonl='+(text.includes('断网发送失败草稿：原文应保留 P2-04C')?'yes':'no'));
say('events after last seq='+raw[raw.length-1].seq+': '+(raw.filter(e=>e.seq>raw[raw.length-1].seq).length));say('last event seq='+raw[raw.length-1].seq+' type='+raw[raw.length-1].type);
// the two final-HAP prompts (last two humans): lengths should be 19 and 89 chars
say('final two human text lengths='+humans.slice(-2).map(h=>txtOf(h).length).join(','));
// historical checkpoints and intermediate-HAP prompts
const humanSeqs=humans.map(h=>h.seq);say('human seqs: '+humanSeqs.join(','));say('intermediate prompts seqs 108/117/125/133/141 are human: '+[108,117,125,133,141].every(q=>humanSeqs.includes(q)));
const mkView=(n)=>{const sub=raw.slice(0,n);return extractHistoryView(sub.map(r=>({...r,isAppendSurface:r.surfaceOp==='append',isReplacementSurface:r.surfaceOp!==undefined&&r.surfaceOp!==null&&typeof r.surfaceOp==='object',ignorable:r.ignorable===true}))).counts;};
for(const n of [104,145,153,162]){const c=mkView(n);say('checkpoint events='+n+': '+c.events+'/'+c.user+'/'+c.assistant+'/'+(c.toolCalls+c.toolResults)+'/'+c.hiddenEvents);}
// author artifact cross-check numbers only
const author=fs.readFileSync(path.join(process.cwd(),'artifacts/native/P2-04/runtime-session-facts.txt'),'utf8');say('author txt contains 162/18/15/0/123: '+/162\/18\/15\/0\/123/.test(author)+'; contains 163 lines: '+/decoded lines: 163/.test(author)+'; contains 59 frames: '+/zstd frames: 59/.test(author));
const here=path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'));fs.writeFileSync(path.join(here,'runtime-check.txt'),out.join('\n')+'\n');process.stdout.write(out.join('\n')+'\n');
