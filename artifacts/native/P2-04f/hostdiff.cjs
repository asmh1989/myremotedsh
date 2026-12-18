// P2-04f Host snapshot facts: baseline (P2-04e final) / build1 test after / queued (final HAP) / final HAP after.
const fs=require('fs'); const path=require('path');
const dir=process.argv[2]||'artifacts/native/P2-04f';
const load=(n)=>JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));
const names=['host-before.json','host-build1-after.json','host-queued.json','host-after.json'];
const docs=names.map(load); const [before,b1,q,after]=docs;
const plus8=(s)=>new Date(Date.parse(s)+8*3600*1000).toISOString().replace('Z','+08:00');
const out=[]; const p=(s)=>out.push(s);
const BID='session-a2962f22-26a1-48ed-9564-266919f1d270'; const AID='session-814ba92c-3295-46fd-9962-ac26d6ae1fa3';
const edge=(d)=>d.sessionDetails.B; const aedge=(d)=>d.sessionDetails.A;
const bRow=(d)=>d.sessions.find(x=>x.sessionId===BID);
p('P2-04f Host snapshot diff (baseline P2-04e final / build1 discarded test after / final-HAP queued / final-HAP after)');
p('schema: '+before.schema+' (host-before is a byte-identical copy of P2-04e/host-after.json, captured 02:08:11.239 +08; P2-04e history untouched)');
p('capturedAt (+08): '+names.map((n,i)=>n+' '+plus8(docs[i].capturedAt)).join(' | '));
p('session counts: '+docs.map((d,i)=>names[i]+'='+d.count).join(' -> ')+'; workspace/follow items: '+docs.map((d)=>d.workspaceFollowBaseline.items.length).join(' -> '));
p('workspaceFollowBaseline equal before/after: '+(JSON.stringify(before.workspaceFollowBaseline)===JSON.stringify(after.workspaceFollowBaseline)));
p('presetRoster equal before/after: '+(JSON.stringify(before.presetRoster)===JSON.stringify(after.presetRoster)));
p('catalogDefault equal before/after: '+(JSON.stringify(before.catalogDefault)===JSON.stringify(after.catalogDefault)));
p('A row identical all four: '+docs.every((d)=>JSON.stringify(bRow(d)&&d.sessions.find(x=>x.sessionId===AID))===JSON.stringify(before.sessions.find(x=>x.sessionId===AID)))+'; A detail identical all four: '+docs.every((d)=>JSON.stringify(aedge(d))===JSON.stringify(aedge(before))));
p('A briefs/cursor: '+docs.map((d,i)=>names[i]+'='+(aedge(d).briefs||[]).length+'/'+aedge(d).cursor).join(' | '));
p('');
p('B row changes (before -> after):'); const br0=bRow(before),br1=bRow(after); const keys=['title','blank','running','agentAvailable','projectionsKind','projectionsAsOfSeq','updatedAt','updatedAtIso']; for(const k of keys) if(JSON.stringify(br0[k])!==JSON.stringify(br1[k])) p('  '+k+': '+JSON.stringify(br0[k])+' -> '+JSON.stringify(br1[k])); if(JSON.stringify(br0)===JSON.stringify(br1)) p('  (no row difference)');
p('B projections before/after: '+['agentPresetSelectable','agentPreset','modelSelection','asOfSeq','sessionListMetadata','inbox'].map(k=>{const a=edge(before).projections,b=edge(after).projections;return k+': '+JSON.stringify(a[k])+' -> '+JSON.stringify(b[k]);}).join(' | '));
p('B queueState: '+docs.map((d,i)=>names[i]+' running='+edge(d).queueState.running+' queue='+JSON.stringify((edge(d).queueState.queue||[]).map(x=>({id:x.id,placement:x.placement,rpcId:x.rpcId,text:(x.content||[]).map(c=>c.text||'').join('').slice(0,40)})))).join(' | '));
p('B events/cursor: '+docs.map((d,i)=>names[i]+'='+edge(d).events.length+'/'+edge(d).cursor).join(' | '));
p('');
for(const [label,lo,hi] of [['build1 discarded test (events '+(64)+'..'+(92-1)+')',64,92],['final HAP test (events 92..118)',92,119]]){
  const ev=edge(label.startsWith('build1')?b1:after).events.filter(e=>e.seq>=lo&&e.seq<hi);
  p('=== '+label+' ===');
  for(const e of ev){let s='';const raw=JSON.stringify(e.data||{});if(e.type==='agent/inbox/spliced')s=JSON.stringify(e.data||{}).slice(0,260);if(e.type==='user/message')s='rpc='+(raw.match(/rpcId":"([^"]+)/)||[])[1]+' role='+(raw.match(/"role":"([^"]+)/)||[])[1]+' text='+(raw.match(/"text":"([^"]{0,52})/)||[])[1];if(['turn/start','turn/end','step/start','step/end'].includes(e.type))s=JSON.stringify(e.data||{}).slice(0,120);if(e.type==='assistant/message')s='hasP2-04Freply='+raw.includes('P2-04F');if(['agent/inbox/spliced','user/message','assistant/message','turn/start','turn/end','step/start','step/end'].includes(e.type))p('  '+e.seq+' '+plus8(new Date(e.time).toISOString())+' '+e.type+' '+s);}
  p('');
}
const evAll=edge(after).events;
p('Write/event ledger (derived from host snapshots; app RPC transcript not captured):');
for(const [label,d,lo] of [['build1 test',b1,64],['final HAP test',after,92]]){
  const ev=edge(d).events.filter(e=>e.seq>=lo);
  const userMsgs=ev.filter(e=>e.type==='user/message'&&/rpcId":"/.test(JSON.stringify(e.data||{}))).map(e=>{const raw=JSON.stringify(e.data||{});const r=(raw.match(/rpcId":"([^"]+)/)||[])[1];const t=(raw.match(/"text":"([^"]{0,60})/)||[])[1];return r+' ('+t+')';});
  const userMsgSeq=ev.filter(e=>e.type==='user/message'&&/rpcId":"/.test(JSON.stringify(e.data||{}))).map(e=>e.seq);
  const splices=ev.filter(e=>e.type==='agent/inbox/spliced').map(e=>e.seq+':'+JSON.stringify(e.data||{}).slice(0,200));
  const turns=ev.filter(e=>e.type==='turn/start'||e.type==='turn/end').map(e=>e.seq+':'+e.type+':'+JSON.stringify(e.data||{}));
  p('  ['+label+'] human user/messages ('+userMsgs.length+'): '+userMsgs.join(' ; '));
  p('    user/message seq: '+userMsgSeq.join(',')); p('    turns: '+turns.join(' | '));
  p('    inbox splices: '+splices.join(' | '));
}
p('');
p('Claimed app write RPC ledger for whole P2-04f slice: 4 x session/prompt, all mode=queue (build1 #1 fa577c3e-2159-45ee-84cf-7605724fb8bb; build1 queued #2 c0fe66d6-bb4e-4c41-9957-5b4bad3d7771; final-HAP #1 e8f2b8b2-db06-4ddc-b340-b70cebbcc76d; final-HAP queued #2 22200dc6-4cc4-4280-991c-9eab7b7a2bd6) + 2 x session/updateQueue {kind:steer} (build1 item 31191803-ed53-42f3-9940-3c7e2623a9a3 rpc c0fe66d6...; final item 7f17b3a7-7535-4a77-8a36-1198d6f16ca0 rpc 22200dc6...).');
p('  0 x session/updateQueue remove in this slice; 0 session/cancel, steer prompt mode, edit, selectModel, agentPresets/select, session/create/rename/archive/pin/workspace writes; no automatic retry. No new prompt RPC on steer; each steered message appears as user/message once in the same turn (build1 turn 4 step 3 seq88; final turn 5 step 3 seq115).');
p('B build1 test: turn 4 start 02:38:42.161, end completed 02:39:07.626; prompt #2 user/message seq88 rpc c0fe66d6 at 02:39:07.384 (same turn 4, step 3); assistant reply seq89 02:39:07.625. Final HAP test: turn 5 start 02:40:33.903, end completed 02:41:06.329; prompt #2 user/message seq115 rpc 22200dc6 at 02:41:06.007 (same turn 5, step 3); assistant reply seq116 02:41:06.328. No turn 6; no duplicate user/message for either queued/steered prompt.');
p('Final HAP queue: host-queued 02:40:52.383 running=true events=101 queue=[7f17b3a7-... placement=queued rpc=22200dc6-...]; steer UI tap log 02:40:59.313; Host seq105 02:40:59.268 next-turn removedCount=1 inserted=[] outcome=canceled; seq106 02:40:59.269 next-step inserted same id/rpc; seq113 02:41:05.995 next-step removedCount=1 (consumed); capture 05 (mtime 02:41:01.269) shows 注入当前轮 + 移除 (no 提前注入); host-after 02:41:22.298 running=false queue=[] events=119.');
p('Host credential store .credentials.yaml stat changed (62,671 -> 64,279 B; mtime 02:08:11.186 -> 02:41:22.232 +08): stat only, not read/hashed/parsed; R-L1: +1608 B = 3 x 536 B consistent with 3 official pairRemote helper pairings in host-capture.mjs for 3 new snapshots (host-before copied => 0); session/inbox/workspace reads read-only, helper pairing is a write path, not app/device UI; app/device ledger unchanged; content not read, not byte-attributed; do not claim zero writes. home-stat 57->57 files; only 3 changed (B log 94,129->174,503 B mtime 02:41:06.332; B projcache 30,252->30,916 B mtime 02:41:06.335; .credentials.yaml); other 54 unchanged.');
p('TOTAL across build1+final tests: B events 64 -> 92 -> 101 -> 119; B log 94,129 -> 174,503 B; B projcache 30,252 -> 30,916 B; title unchanged 撰写《排队》中文文章; A unchanged; workspace/roster/catalog unchanged.');
fs.writeFileSync(path.join(dir,'host-diff.txt'),out.join('\n')+'\n','utf8'); console.log('wrote host-diff.txt lines='+out.length);
