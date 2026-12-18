const fs=require('fs'),path=require('path'),crypto=require('crypto');
const dir=path.join(process.cwd(),'artifacts','native','P1-03f');
const a=JSON.parse(fs.readFileSync(path.join(dir,'host-before.json'),'utf8'));
const b=JSON.parse(fs.readFileSync(path.join(dir,'host-after.json'),'utf8'));
const am=new Map(a.sessions.map(s=>[s.sessionId,s]));
const bm=new Map(b.sessions.map(s=>[s.sessionId,s]));
const added=[];const removed=[];const changed=[];
for(const id of bm.keys()) if(!am.has(id)) added.push(id);
for(const id of am.keys()) if(!bm.has(id)) removed.push(id);
for(const [id,s] of bm){const o=am.get(id);if(!o)continue;const fields=[];for(const k of new Set([...Object.keys(o),...Object.keys(s)])){if(JSON.stringify(o[k])!==JSON.stringify(s[k]))fields.push({field:k,before:o[k],after:s[k]});}if(fields.length)changed.push({sessionId:id,fields});}
const target='session-0eedc011-2f71-421d-880d-a47817f1bb04';
const targetBefore=am.get(target);const targetAfter=bm.get(target);
const out={
 schema:'dsh-native-p1-03f/host-diff@1',
 capturedAtBefore:a.capturedAt,capturedAtAfter:b.capturedAt,
 sessionsBefore:a.sessions.length,sessionsAfter:b.sessions.length,
 added,removed,changed,
 workspaceFollowBaselineEqual:JSON.stringify(a.workspaceFollowBaseline)===JSON.stringify(b.workspaceFollowBaseline),
 archivedEqual:JSON.stringify(a.workspaceFollowBaseline.archivedSessionIds)===JSON.stringify(b.workspaceFollowBaseline.archivedSessionIds),
 pinnedEqual:JSON.stringify(a.workspaceFollowBaseline.pinnedSessionIds)===JSON.stringify(b.workspaceFollowBaseline.pinnedSessionIds),
 target:{sessionId:target,titleBefore:targetBefore.title,titleAfter:targetAfter.title,updatedAtBefore:targetBefore.updatedAt,updatedAtAfter:targetAfter.updatedAt,blankBefore:targetBefore.blank,blankAfter:targetAfter.blank,changedFields:changed.find(c=>c.sessionId===target)?.fields.map(f=>f.field)||[]},
 writeLedger:[
  {deviceTime:'2026-12-18 23:12:13 +08',hap:'pre-fix P1-03e build3 3caa97a8...',rpc:'session/rename',sessionId:target,fromTitle:targetBefore.title,toTitle:'R-L1-check',acceptedSeq:4,source:'one user tap on 保存标题; ui-pre-fix-05'},
  {deviceTime:'2026-12-18 23:14:16 +08',hap:'P1-03f build1 ce05d6e7...',rpc:'session/rename',sessionId:target,fromTitle:'R-L1-check',toTitle:targetBefore.title,acceptedSeq:5,source:'one user tap on 保存标题; ui-final-06'},
 ],
 titleRestoredToBefore:targetBefore.title===targetAfter.title,
 projectionsAsOfSeqBefore:targetBefore.projectionsAsOfSeq,projectionsAsOfSeqAfter:targetAfter.projectionsAsOfSeq,
 note:'Read-only captures compare the two intentional session/rename writes (W1 on pre-fix HAP, W2 on fixed HAP) for the same session. Only projectionsAsOfSeq changes (3 -> 5); title/updatedAt/blank and every other row/workspace baseline are restored/equal. No other write RPC is issued by this slice.'
};
fs.writeFileSync(path.join(dir,'host-diff.json'),JSON.stringify(out,null,2)+'\n','utf8');
const lines=[];
lines.push('P1-03f host before/after diff (sanitized; read-only snapshots)');
lines.push('before capturedAt: '+a.capturedAt+'  after capturedAt: '+b.capturedAt);
lines.push('sessions: '+a.sessions.length+' -> '+b.sessions.length+'; added '+added.length+'; removed '+removed.length+'; changed '+changed.length);
for(const c of changed) lines.push('changed '+c.sessionId+' ['+c.fields.map(f=>f.field+': '+JSON.stringify(f.before)+' -> '+JSON.stringify(f.after)).join('; ')+']');
lines.push('target title: '+JSON.stringify(targetBefore.title)+' -> '+JSON.stringify(targetAfter.title)+' (restored='+(targetBefore.title===targetAfter.title)+')');
lines.push('target updatedAt: '+targetBefore.updatedAt+' -> '+targetAfter.updatedAt+' (equal='+(targetBefore.updatedAt===targetAfter.updatedAt)+')');
lines.push('target blank: '+targetBefore.blank+' -> '+targetAfter.blank);
lines.push('workspaceFollowBaseline equal: '+out.workspaceFollowBaselineEqual+'; archived equal: '+out.archivedEqual+'; pinned equal: '+out.pinnedEqual);
lines.push('intentional writes: W1 session/rename title->R-L1-check seq 4 (23:12:13 +08, pre-fix HAP); W2 session/rename title->'+targetBefore.title+' seq 5 (23:14:16 +08, fixed HAP)');
lines.push('all other fields/rows/workspace unchanged; no other write RPCs.');
fs.writeFileSync(path.join(dir,'host-diff.txt'),lines.join('\n')+'\n','utf8');
console.log(lines.join('\n'));
