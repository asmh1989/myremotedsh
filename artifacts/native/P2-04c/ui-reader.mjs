import { readFileSync } from 'node:fs';
const doc=JSON.parse(readFileSync(process.argv[2],'utf8'));
const max=Number(process.argv[3]||160);
const filter=process.argv[4]||'';
let n=0;const out=[];
function walk(node,depth){const a=node.attributes||{};const t=(a.text||'').trim();const id=a.id||'';const show=(t.length>0||id.length>0)&&(!filter||t.includes(filter)||id.includes(filter));if(show){let s=(id?'#'+id+' ':'')+(t.length>110?t.slice(0,110)+'…':t);const extra=[];if(a.enabled==='false')extra.push('disabled');if(a.clickable==='true')extra.push('clickable');if(a.focused==='true')extra.push('focused');if(a.checked==='true')extra.push('checked');if(a.selected==='true')extra.push('selected');if(a.accessibilityText)extra.push('a11y='+a.accessibilityText);out.push(`[${depth}] ${a.type||''} ${s} ${extra.length?'('+extra.join(',')+')':''} ${a.bounds||''}`);}for(const c of node.children||[])walk(c,depth+1);}
walk(doc,0);console.log(out.slice(0,max).join('\n'));console.log('total_nodes_with_text_or_id',out.length);
