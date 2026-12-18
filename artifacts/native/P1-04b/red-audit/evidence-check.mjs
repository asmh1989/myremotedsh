// P1-04b red independent evidence / dump / claim cross-check (read-only; no cwd/credentials printed).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const D='artifacts/native/P1-04b'; const out=[]; const say=s=>out.push(s); let fails=0;
const ok=(name,cond,detail='')=>{say((cond?'ok   ':'FAIL ')+name+(detail?' :: '+detail:''));if(!cond)fails++;};
const read=n=>fs.readFileSync(path.join(D,n),'utf8'); const dump=n=>read(n); const ls=n=>dump(n).split(/\r?\n/);
const texts=n=>ls(n).map(l=>{const m=l.match(/^\s*- Text (.*?) \[id:/);return m?m[1]:null;}).filter(x=>x!==null);
const generated=n=>(dump(n).match(/\*\*Generated\*\*: ([^\n]+)/)||[])[1]||'';
const ids=n=>{const o=[];for(const t of texts(n)){const m=t.match(/^ · (session-[0-9a-f-]{36})$/);if(m)o.push(m[1]);}return o;};
const totals=n=>{const o=[];for(const t of texts(n)){const m=t.match(/^共 (\d+) 个会话 · (\d+) 个项目$/);if(m)o.push([+m[1],+m[2]]);}return o;};
const groups=n=>texts(n).filter(t=>/^共 \d+ 个会话 · 空对话 \d+$/.test(t));
const NEW='session-0eedc011-2f71-421d-880d-a47817f1bb04', MAIN='session-cd93f221-697e-4115-b83d-986506a8bf80';
say('== P1-04b red independent evidence / dump / claim checks ==');say('capturedAt: '+new Date().toISOString());
const imgs=fs.readdirSync(D).filter(f=>/^final-.*\.jpeg$/.test(f)).sort(); const dumps=fs.readdirSync(D).filter(f=>/^ui-\d.*\.txt$/.test(f)).sort();
ok('7 final screenshots and 7 ui dumps', imgs.length===7 && dumps.length===7, imgs.join(', '));
ok('all dumps LF-normalized (0 CRLF), no full local user path in any dump',
  dumps.every(n=>!dump(n).includes('\r')) && dumps.every(n=>!/Users[\\/]|AppData[\\/]/i.test(dump(n))));
// image metadata: JPEG SOF dimensions 1320x2232, sha/size manifest
function jpegSize(b){if(b[0]!==0xFF||b[1]!==0xD8)return null;let o=2;while(o+9<b.length){if(b[o]!==0xFF){o++;continue;}const m=b[o+1];if(m>=0xC0&&m<=0xC3||m>=0xC5&&m<=0xC7||m>=0xC9&&m<=0xCB||m>=0xCD&&m<=0xCF){return {h:b.readUInt16BE(o+5),w:b.readUInt16BE(o+7)};}const len=b.readUInt16BE(o+2);o+=2+len;}return null;}
const mf=fs.readFileSync(path.join(D,'manifest.txt'),'utf8');const mHas=new Map([...mf.matchAll(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/gm)].map(m=>[m[3].replace(/\\/g,'/'),{sha:m[1],size:+m[2]}]));
let imgOk=true, dims=[];for(const f of imgs){const b=fs.readFileSync(path.join(D,f));const s=jpegSize(b);dims.push(s?s.w+'x'+s.h:'?');const me=mHas.get(f);if(!me||me.sha!==crypto.createHash('sha256').update(b).digest('hex')||me.size!==b.length||!s||s.w!==1320||s.h!==2232)imgOk=false;}
ok('all 7 images are JPEG 1320x2232 and match manifest sha/size', imgOk, dims.join(', '));
const times=['2026-12-18 20:08:36','2026-12-18 20:08:48','2026-12-18 20:09:11','2026-12-18 20:09:17','2026-12-18 20:09:26','2026-12-18 20:09:32','2026-12-18 20:09:40'];
const gens=dumps.map(generated); ok('dump Generated timeline 20:08:36→20:09:40 exactly as read', JSON.stringify(gens)===JSON.stringify(times), gens.join(' | '));
// ui-01 before
ok('ui-01: 22 rows / 22·2 / A20+8 / B2+1 / no new row / no banner / 2 新建 buttons / A 新建 at 1110,699,162x132',
  ids('ui-01-before-create.txt').length===22 && ids('ui-01-before-create.txt')[0]===MAIN && !ids('ui-01-before-create.txt').includes(NEW) && JSON.stringify(totals('ui-01-before-create.txt'))===JSON.stringify([[22,2]]) && JSON.stringify(groups('ui-01-before-create.txt'))===JSON.stringify(['共 20 个会话 · 空对话 8','共 2 个会话 · 空对话 1']) && texts('ui-01-before-create.txt').filter(t=>t==='新建').length===2 && !texts('ui-01-before-create.txt').includes('会话已新建') && !texts('ui-01-before-create.txt').includes('打开新会话') && dump('ui-01-before-create.txt').includes('Text 新建 [id:48] [top: 1110, left: 699, width: 162, height: 132]'));
// ui-02 success
const t2=texts('ui-02-created-readback.txt');
ok('ui-02: 23 rows / 23·2 / A21+9 / B2+1 / new row first then main / banner 107ms / 28ms', ids('ui-02-created-readback.txt').length===23 && ids('ui-02-created-readback.txt')[0]===NEW && ids('ui-02-created-readback.txt')[1]===MAIN && JSON.stringify(totals('ui-02-created-readback.txt'))===JSON.stringify([[23,2]]) && JSON.stringify(groups('ui-02-created-readback.txt'))===JSON.stringify(['共 21 个会话 · 空对话 9','共 2 个会话 · 空对话 1']) && t2.includes('会话已新建') && t2.includes('已新建并回读：新会话 · 项目 same-name · cwd %TEMP%\\dsh-p0-test\\native-p04\\a\\same-name（107 ms）') && t2.includes('打开新会话') && t2.includes('关闭') && t2.includes('刷新于 12-18 20:08 · 28 ms') && t2.filter(t=>t==='新建').length===2);
ok('ui-02: new row has 新会话/空对话, no 冷会话; banner buttons 打开新会话 at top1261 left87 and 关闭 at top1261 left382; A new button at top1543', dump('ui-02-created-readback.txt').includes('Text 打开新会话 [id:45] [top: 1261, left: 87, width: 271, height: 132]') && dump('ui-02-created-readback.txt').includes('Text 关闭 [id:46] [top: 1261, left: 382, width: 163, height: 132]') && dump('ui-02-created-readback.txt').includes('Text 新建 [id:54] [top: 1543, left: 699, width: 162, height: 132]'));
// ui-03 history
const t3=texts('ui-03-created-history.txt');
ok('ui-03 history: 新会话 + path, 事件 3/用户0/助手0/工具0/隐藏3, empty hint, Session ID, live+composer, no send/stop', t3.includes('新会话') && t3.includes('%TEMP%\\dsh-p0-test\\native-p04\\a\\same-name') && t3.includes('事件 3 · 用户 0 · 助手 0 · 工具 0 · 隐藏 3') && t3.includes('此会话还没有消息') && t3.includes('只包含会话初始化事件（3 条），没有可显示的对话内容。') && t3.includes('Session ID：'+NEW) && t3.includes('实时流 · 可发送') && t3.includes('发送') && dump('ui-03-created-history.txt').includes('TextArea [id:38]') && t3.includes('第 1 页 · 35 ms') && !t3.includes('请求已发送') && !t3.includes('取消'));
// ui-04 back
const t4=texts('ui-04-back-list.txt');
ok('ui-04 back: 23 rows, 23/2, A21/9, new first, original 107ms banner, 39ms', ids('ui-04-back-list.txt').length===23 && ids('ui-04-back-list.txt')[0]===NEW && JSON.stringify(totals('ui-04-back-list.txt'))===JSON.stringify([[23,2]]) && JSON.stringify(groups('ui-04-back-list.txt'))===JSON.stringify(['共 21 个会话 · 空对话 9','共 2 个会话 · 空对话 1']) && t4.includes('已新建并回读：新会话 · 项目 same-name · cwd %TEMP%\\dsh-p0-test\\native-p04\\a\\same-name（107 ms）') && t4.includes('打开新会话') && t4.includes('关闭') && t4.includes('刷新于 12-18 20:09 · 39 ms'));
const diff24=ls('ui-02-created-readback.txt').filter(l=>!ls('ui-04-back-list.txt').includes(l)).concat(ls('ui-04-back-list.txt').filter(l=>!ls('ui-02-created-readback.txt').includes(l)));
ok('ui-04 differs from ui-02 only Generated + refresh 28ms→39ms', diff24.length===4 && diff24.every(l=>l.includes('Generated')||l.includes('刷新于 12-18 20:0')));
// ui-05 dismissed
for(const [file,ms,label] of [['ui-05-banner-dismissed.txt','39 ms','ui-05 dismissed'],['ui-06-refreshed.txt','32 ms','ui-06 refreshed'],['ui-07-after-restart.txt','27 ms','ui-07 cold restart']]){
 const t=texts(file);
 ok(label+': 23 rows, 23/2, A21/9, B2/1, new first, no banner, 新建 controls, '+ms, ids(file).length===23 && ids(file)[0]===NEW && JSON.stringify(totals(file))===JSON.stringify([[23,2]]) && JSON.stringify(groups(file))===JSON.stringify(['共 21 个会话 · 空对话 9','共 2 个会话 · 空对话 1']) && t.includes('刷新于 12-18 20:09 · '+ms) && !t.includes('会话已新建') && !t.includes('已新建并回读') && !t.includes('打开新会话') && !t.includes('关闭') && t.filter(x=>x==='新建').length===2 && !t.includes('已置顶') && !t.includes('展开'));
}
// author summary / README / device-facts cross-check
const us=read('ui-evidence-summary.txt'), dev=read('device-facts.txt'), hostrb=read('host-readback.txt'), rr=read('runtime-readback.txt'), hc=read('host-create-readback.json');
ok('ui-evidence-summary + README + host-readback carry key observed numbers', us.includes('已新建并回读：新会话') && us.includes('107 ms') && us.includes('事件 3 · 用户 0 · 助手 0 · 工具 0 · 隐藏 3') && hostrb.includes('added 1, existing rows changed 0, removed 0') && hostrb.includes('162/18/15/0/123') && rr.includes('3 events') && hc.includes('"added": 1') && hc.includes('"changedExisting": 0') && hc.includes('"removed": 0'));
const rd=read('README.md');
ok('README claims: 122/122, 7图/7dump, 23/2 A21/9 B2/1, 107ms, 22→23, 3 hidden events, workspace unchanged, not workspace/follow, limits', rd.includes('122 pass / 0 fail') && rd.includes('7 图')===false && rd.includes('截图 7') && rd.includes('UI dump 7') && rd.includes('共 23 个会话')===false && rd.includes('23 会话') && rd.includes('21 会话 / 空对话 9') && rd.includes('107 ms') && rd.includes('22 → **23 会话**') && rd.includes('3 个隐藏初始化事件') && rd.includes('非 workspace/follow') && rd.includes('待 red 独立复核'));
// Host before/after JSON
const before=JSON.parse(read('host-list-before.json')), after=JSON.parse(read('host-list-after.json')); const b=before.sessions,a=after.sessions;
const validSnap=x=>x&&Array.isArray(x.sessions)&&x.count===x.sessions.length&&x.sanitized===true&&!/Users[\\/]|AppData[\\/]/i.test(JSON.stringify(x));
const cnt=s=>{const m={};for(const r of s){const k=r.cwd;m[k]=(m[k]||0)+1}return m;};
ok('host-list-before sanitized 22 rows/2 cwd 20+2/blank9/running0', validSnap(before)&&b.length===22&&JSON.stringify(Object.values(cnt(b)).sort((x,y)=>x-y))==='[2,20]'&&b.filter(r=>r.blank===true).length===9&&b.filter(r=>r.running===true).length===0);
ok('host-list-after sanitized 23 rows/2 cwd 21+2/blank10/running0', validSnap(after)&&a.length===23&&JSON.stringify(Object.values(cnt(a)).sort((x,y)=>x-y))==='[2,21]'&&a.filter(r=>r.blank===true).length===10&&a.filter(r=>r.running===true).length===0);
const bm=new Map(b.map(r=>[r.sessionId,JSON.stringify(r)])), am=new Map(a.map(r=>[r.sessionId,JSON.stringify(r)]));const added=a.filter(r=>!bm.has(r.sessionId)),removed=b.filter(r=>!am.has(r.sessionId)),changed=a.filter(r=>bm.has(r.sessionId)&&bm.get(r.sessionId)!==JSON.stringify(r));
ok('author snapshot diff added 1 / changed existing 0 / removed 0', added.length===1&&added[0].sessionId===NEW&&changed.length===0&&removed.length===0, 'added='+added.length+' changed='+changed.length+' removed='+removed.length);
const nw=added[0];
ok('new row fields: title null, cwd A sanitized, blank true, running false, agentAvailable true, updatedAt 1797595725027, projections sequenced/2, formatStatus current', nw.title===null&&nw.cwd==='%TEMP%\\dsh-p0-test\\native-p04\\a\\same-name'&&nw.blank===true&&nw.running===false&&nw.agentAvailable===true&&nw.updatedAt===1797595725027&&nw.projectionsKind==='sequenced'&&nw.projectionsAsOfSeq===2&&nw.formatStatus==='current');
ok('new row appears 21 times in A cwd group and not in B', a.filter(r=>r.cwd===nw.cwd).length===21 && a.filter(r=>r.cwd!==nw.cwd).length===2);
const hcr=JSON.parse(hc); ok('host-create-readback JSON matches before/after and added row', hcr.before.count===22&&hcr.after.count===23&&hcr.diff.added===1&&hcr.diff.changedExisting===0&&hcr.diff.removed===0&&hcr.diff.addedSessionIds[0]===NEW&&hcr.addedSanitized[0].sessionId===NEW&&hcr.addedSanitized[0].title===null);
// device-facts: timeline approximate mismatch low note
say('low note: device-facts.txt timeline marks final-03..06 at ~20:08:49/52/54/56, but actual ui-03..06 Generated are 20:09:11/17/26/32 (22–36 s later; screenshots show 08:09 and README refresh/dump values are correct). final-01/02/07 are within ~1–3 s; final-07 ~20:09:43 vs ui-07 20:09:40. Treat timeline ~ labels as approximate; not used as exact evidence.');
say('FAIL count='+fails);fs.writeFileSync(path.join(D,'red-audit','evidence-check.txt'),out.join('\n')+'\n');process.stdout.write(out.join('\n')+'\n');if(fails)process.exitCode=1;
