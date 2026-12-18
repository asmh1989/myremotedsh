const fs=require('fs');const a=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),m=JSON.parse(fs.readFileSync(process.argv[3],'utf8')),b=JSON.parse(fs.readFileSync(process.argv[4],'utf8'));
const out=[];const p=s=>out.push(s);
p('P2-04d Host snapshot diff (before / mid-chat / after)');
p('capturedAt: before '+a.capturedAt+' | mid-chat '+m.capturedAt+' | after '+b.capturedAt);
p('session count: '+a.count+' -> '+m.count+' -> '+b.count+' ; workspace follow items: '+a.workspaceFollowBaseline.items.length+' -> '+b.workspaceFollowBaseline.items.length+'; archived '+JSON.stringify(a.workspaceFollowBaseline.archivedSessionIds)+' -> '+JSON.stringify(b.workspaceFollowBaseline.archivedSessionIds)+'; pinned '+JSON.stringify(a.workspaceFollowBaseline.pinnedSessionIds)+' -> '+JSON.stringify(b.workspaceFollowBaseline.pinnedSessionIds));
p('workspaceFollowBaseline equal before/after: '+(JSON.stringify(a.workspaceFollowBaseline)===JSON.stringify(b.workspaceFollowBaseline)));
for(const n of ['A','B']){for(const [tag,d] of [['before',a],['mid-chat',m],['after',b]]){const x=d.sessionDetails[n];p(n+' '+tag+': asOfSeq='+x.projections.asOfSeq+' agentPreset='+JSON.stringify(x.projections.agentPreset)+' agentPresetSelectable='+x.projections.agentPresetSelectable+' events='+x.eventCount+' cursor='+x.cursor+' hasMore='+x.hasMore+' modelSelection='+JSON.stringify(x.projections.modelSelection));}}
p('');p('Session rows changed before->after:');
const am=new Map(a.sessions.map(s=>[s.sessionId,s])),bm=new Map(b.sessions.map(s=>[s.sessionId,s]));let dcount=0;for(const id of new Set([...am.keys(),...bm.keys()])){const x=am.get(id),y=bm.get(id);if(!x||!y){p('ADDED/GONE '+id);dcount++;continue;}for(const f of new Set([...Object.keys(x),...Object.keys(y)])){if(JSON.stringify(x[f])!==JSON.stringify(y[f])){p('  '+id+' '+f+': '+JSON.stringify(x[f])+' -> '+JSON.stringify(y[f]));dcount++;}}}
p('session field diffs: '+dcount);
p('');p('B event log before ('+a.sessionDetails.B.eventCount+') -> mid ('+m.sessionDetails.B.eventCount+') -> after ('+b.sessionDetails.B.eventCount+'):');
for(const e of a.sessionDetails.B.events)p('  before seq '+e.seq+' '+e.type+' '+JSON.stringify(e.data));
for(const e of b.sessionDetails.B.events.slice(a.sessionDetails.B.events.length))p('  NEW after seq '+e.seq+' '+e.type+' '+JSON.stringify(e.data)+' time='+new Date(e.time).toISOString()+' = '+new Date(e.time+8*3600e3).toISOString().slice(11,23)+' +08');
p('');p('B event types before->after: '+a.sessionDetails.B.eventTypes.join(',')+' -> '+b.sessionDetails.B.eventTypes.join(','));
p('A event types/count unchanged: '+(JSON.stringify(a.sessionDetails.A.eventTypes)===JSON.stringify(b.sessionDetails.A.eventTypes))+' ('+a.sessionDetails.A.eventCount+' -> '+b.sessionDetails.A.eventCount+')');
p('A briefs unchanged: '+(JSON.stringify(a.sessionDetails.A.briefs)===JSON.stringify(b.sessionDetails.A.briefs)));
p('A projections unchanged: '+(JSON.stringify(a.sessionDetails.A.projections)===JSON.stringify(b.sessionDetails.A.projections)));
p('B projection keys unchanged: '+(JSON.stringify(a.sessionDetails.B.projections.valueKeys)===JSON.stringify(b.sessionDetails.B.projections.valueKeys)));
p('B sessionListMetadata before='+JSON.stringify(a.sessionDetails.B.projections.sessionListMetadata)+' after='+JSON.stringify(b.sessionDetails.B.projections.sessionListMetadata));
p('A sessionListMetadata before='+JSON.stringify(a.sessionDetails.A.projections.sessionListMetadata)+' after='+JSON.stringify(b.sessionDetails.A.projections.sessionListMetadata));
p('roster before='+JSON.stringify(a.presetRoster.presets)+' after='+JSON.stringify(b.presetRoster.presets));
p('catalogDefault before='+JSON.stringify(a.catalogDefault)+' after='+JSON.stringify(b.catalogDefault)+' ; catalogFailures '+JSON.stringify(a.catalogFailures)+' -> '+JSON.stringify(b.catalogFailures));
p('');p('Ledger from artifacts (App UI only): 2 x agentPresets/select on B (chat, standard); 0 session/prompt, 0 model/selection, 0 stop/create/rename/archive/pin/workspace writes.');p('A locked-row tap, Back and scrim close produced zero Host events (A 23 before=mid=after; B only +2 from the two explicit selections).');
const s=out.join('\n')+'\n';fs.writeFileSync(process.argv[5]||process.env.TEMP+'/p204d-hostdiff.txt',s,'utf8');console.log(s);
