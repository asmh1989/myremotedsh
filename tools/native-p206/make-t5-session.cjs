// P2-06 T5 synthetic session fixture generator (isolated Host runtime only).
// Usage: node tools/native-p206/make-t5-session.cjs <isolated-runtime-dir> [--unknown]
// It adds session.v4.jsonl.zstd with 500 rounds / 1000 visible messages and prints the new id.
// Requires Node with built-in zlib zstd support; never point this at a real user runtime.
const fs=require('fs'), path=require('path'), z=require('zlib'), crypto=require('crypto');
const runtime=process.argv[2];
const withUnknown=process.argv.includes('--unknown');
const cwd=path.join(runtime,'workspace');
const sessionsRoot=path.join(runtime,'home','sessions');
const dirs=fs.readdirSync(sessionsRoot).filter(n=>fs.statSync(path.join(sessionsRoot,n)).isDirectory());
const root=path.join(sessionsRoot,dirs[0]);
const id='session-'+crypto.randomUUID();
const now=Date.now(); let seq=0; const lines=[]; const push=(o)=>lines.push(JSON.stringify(o));
push({type:'session',version:4,id,createdAt:now-600000,cwd,isSeeded:false,delegationDepth:0,agentPreset:'standard'});
push({type:'permission/preset',seq:seq++,time:now,data:{preset:'workspace-write'}});
push({type:'sandbox/mode',seq:seq++,time:now,data:{mode:'workspace-write'}});
push({type:'approval/policy',seq:seq++,time:now,data:{policy:'ask'}});
const N=500;
for(let n=1;n<=N;n++){
  const base=now-600000+n*1000;
  push({type:'turn/start',seq:seq++,time:base,data:{turn:n}});
  push({type:'step/start',seq:seq++,time:base+50,data:{turn:n,step:1}});
  const uid='t5-user-'+n;
  push({type:'user/message',seq:seq++,time:base+100,data:{content:[{type:'text',text:'P206 T5 合成问题 '+n+'：请简短回答；这是>=1000条可见消息的锚点/翻页测试样本。'}],source:{kind:'user',rpcId:'p206-t5-rpc-'+n,clientTimeZone:'Asia/Shanghai'},role:'user',id:uid},surfaceOp:'append'});
  let text='P206 T5 合成回答 '+n+'：这是第 '+n+' 轮回答，用于长历史分页、锚点、去重与性能测试。';
  if(n===N) text='## P206 T5 长代码与表格\n\n```ts\n'+Array.from({length:420},(_,i)=>('const p206T5_'+i+' = '+i+'; // synthetic long-code line '+(i+1))).join('\n')+'\n```\n\n| 列A | 列B | 列C | 列D | 列E | 列F | 列G | 列H | 列I | 列J | 列K | 列L |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n'+Array.from({length:30},(_,i)=>'| a'+i+' | b'+i+' | c'+i+' | d'+i+' | e'+i+' | f'+i+' | g'+i+' | h'+i+' | i'+i+' | j'+i+' | k'+i+' | l'+i+' |').join('\n')+'\n\n![T5 image placeholder](https://invalid.example.invalid/p206-t5-image.png)\n\nP206 T5 末尾锚点。';
  const aid='t5-assistant-'+n;
  const content=[{type:'text',text}];
  if(withUnknown) content.push({type:'p206-unknown-block',payload:{note:'p206 t5 unknown block'}});
  push({type:'assistant/message',seq:seq++,time:base+200,data:{turn:n,step:1,stream:[],message:{id:aid,role:'assistant',source:{kind:'model',provider:'p206-synthetic',model:'p206-synthetic'},content}},surfaceOp:'append'});
  push({type:'step/end',seq:seq++,time:base+250,data:{turn:n,step:1}});
  push({type:'turn/end',seq:seq++,time:base+300,data:{turn:n,reason:{kind:'completed'}}});
}
push({type:'session/title',seq:seq++,time:now,data:{title:'P206-T5 1000条合成消息',messageSeqs:[5],source:{kind:'fallback'}}});
const dir=path.join(root,id); fs.mkdirSync(dir,{recursive:true});
const buf=Buffer.concat(lines.map(l=>z.zstdCompressSync(Buffer.from(l+'\n'))));
fs.writeFileSync(path.join(dir,'session.v4.jsonl.zstd'),buf);
const out={id,dir,lines:lines.length,seqTail:seq-1,bytes:buf.length,unknown:withUnknown}; fs.writeFileSync(path.join(process.env.TEMP,'p206-t5-session.json'),JSON.stringify(out,null,2));
console.log(JSON.stringify(out));
