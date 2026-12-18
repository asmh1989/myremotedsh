import { writeFileSync } from 'node:fs';
import { connectMux } from 'file:///D:/git/myremotedsh/tools/native-probe/lib/ws.mjs';
import { pairRemote, listSessions, sessionSummary } from 'file:///D:/git/myremotedsh/tools/native-p05/prompt.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const outPath = process.argv[2]; if (!outPath) throw new Error('out path required');
const A='session-814ba92c-3295-46fd-9962-ac26d6ae1fa3', B='session-a2962f22-26a1-48ed-9564-266919f1d270';
const paired = await pairRemote({ runtime: process.env.TEMP + '\\dsh-native-p04' });
const client = { async call(endpoint, args) { const res = await fetch(paired.origin + '/api/' + endpoint, { method: 'POST', headers: { 'content-type': 'application/json', origin: paired.origin, 'sec-fetch-site': 'same-origin', cookie: paired.cookie }, body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method: endpoint, payload: { args } }) }); const env = await res.json(); return { ok: env?.result?.ok === true, value: env?.result?.value, error: env?.result?.error }; } };
const list = await listSessions(client); if (!list.ok) throw new Error('session/list failed: ' + JSON.stringify(list.error));
const rows = (list.value.items || []).map(sessionSummary);
const hs = await connectMux(paired.origin, { cookie: paired.cookie, originHeader: paired.origin }); if (hs.kind !== 'upgraded' || !hs.client) throw new Error('mux not upgraded');
const ws = hs.client; ws.open('ws-capture', 'workspace/follow', { args: {} });
let base = null; const started = Date.now(); while (Date.now() - started < 7000) { for (const m of ws.messages) { if (m.json && m.json.streamId === 'ws-capture' && m.json.type === 'item' && m.json.value?.type === 'baseline') base = m.json.value.value; } if (base) break; await sleep(25); }
if (!base) throw new Error('no workspace/follow baseline');
const scrubString = (s) => s
  .replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/"\r\n]+/g, '%USERPROFILE%')
  .replace(/%USERPROFILE%[\\/]+AppData[\\/]+Local[\\/]+Temp/g, '%TEMP%');
const scrub = (value) => {
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) out[key] = scrub(value[key]);
    return out;
  }
  return value;
};
async function detail(sid) {
  const p = await client.call('session/projections', { request: { sessionId: sid } }); if (!p.ok) throw new Error('projections failed ' + JSON.stringify(p.error));
  const v = p.value || {}; const vals = v.values || {};
  const st = await client.call('session/state', { request: { sessionId: sid } });
  const ev = await client.call('session/events', { request: { address: { kind: 'session', sessionId: sid }, maxMessages: 80 } }); if (!ev.ok) throw new Error('events failed ' + JSON.stringify(ev.error));
  const e = ev.value || {}; const recs = (e.records || []).map(r => r.event || r);
  const out = { sessionId: sid, queueState: st.ok ? st.value : { readError: st.error }, projections: { kind: v.kind, asOfSeq: v.asOfSeq, valueKeys: Object.keys(vals).sort(), agentPreset: vals.agentPreset ?? null, agentPresetSelectable: vals.agentPresetSelectable ?? null, modelSelection: vals.modelSelection ?? null, sessionListMetadata: vals.sessionListMetadata ?? null }, eventCount: recs.length, cursor: e.cursor, hasMore: e.hasMore, eventTypes: recs.map(x => x.type), eventSummaries: recs.map(x => ({ seq: x.seq, type: x.type, dataKeys: Object.keys(x.data || {}) })) };
  if (sid === B) { out.events = recs; } else { out.briefs = recs.map(x => { const b = { seq: x.seq, type: x.type }; if (x.type === 'model/selection') b.data = x.data; if (x.type === 'request/header') { const h = x.data?.header || {}; b.config = { provider: h.config?.provider, model: h.config?.model, reasoningEffort: h.config?.reasoningEffort }; b.adapterDefaults = h.adapterDefaults; } if (x.type === 'turn/end') b.data = x.data; if (x.type === 'user/message') b.user = { role: x.data?.role, contentTypes: (x.data?.content || []).map(c => c.type), sourceKind: typeof x.data?.source === 'string' ? 'string' : typeof x.data?.source }; if (x.type === 'assistant/message') b.assistantLength = JSON.stringify(x.data || {}).length; if (x.type === 'session/title') b.title = x.data?.title; return b; }); }
  return scrub(out);
}
const roster = await client.call('agentPresets/list', {}); if (!roster.ok) throw new Error('roster failed');
const catalog = await client.call('models/catalog', {}); if (!catalog.ok) throw new Error('catalog failed');
const doc = scrub({ schema: 'dsh-native-p2-04f/host-snapshot@1', capturedAt: new Date().toISOString(), sanitized: true, origin: paired.origin, count: rows.length, sessions: rows, workspaceFollowBaseline: { items: base.items, archivedSessionIds: base.archivedSessionIds, pinnedSessionIds: base.pinnedSessionIds }, presetRoster: roster.value, catalogDefault: catalog.value?.default ?? null, catalogFailures: catalog.value?.failures ?? null, sessionDetails: { A: await detail(A), B: await detail(B) } });
writeFileSync(outPath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
console.log('captured sessions=' + rows.length + ' workspaces=' + base.items.length + ' presets=' + (roster.value?.presets || []).length + ' out=' + outPath);
ws.close(1000, 'capture done'); await sleep(100); process.exit(0);

