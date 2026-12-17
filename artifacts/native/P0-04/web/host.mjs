/**
 * Read-only Host-side readbacks taken from the same authenticated Web page
 * (same-origin official RPC) for the P0-04 Web comparison.
 *
 * These calls are read-only: session/list, session/events, workspace/follow.
 * Nothing here writes, prompts, creates, cancels, or deletes.
 */

export async function rpc(page, method, args) {
  const body = JSON.stringify({
    type: 'client-request',
    rpcId: `p04-web-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    method,
    payload: { args },
  })
  return page.evaluate(`(async () => {
    const res = await fetch(${JSON.stringify('/api/' + method)}, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: ${JSON.stringify(body)},
    });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { httpStatus: res.status, bodyBytes: text.length, json };
  })()`)
}

/** Read session/list ({_request:{}}) exactly as the Web client sends it. */
export async function readSessionList(page) {
  const response = await rpc(page, 'session/list', { _request: {} })
  const ok = response.json?.result?.ok === true
  return { ...response, ok, items: ok ? (response.json.result.value?.items ?? []) : null, error: ok ? null : (response.json?.result?.error ?? null) }
}

/** Read session/events (maxMessages large) for one session. */
export async function readSessionEvents(page, sessionId, { maxMessages = 1000 } = {}) {
  const response = await rpc(page, 'session/events', { request: { address: { kind: 'session', sessionId }, maxMessages } })
  const ok = response.json?.result?.ok === true
  return { ...response, ok, value: ok ? response.json.result.value : null, error: ok ? null : (response.json?.result?.error ?? null) }
}

/** Open workspace/follow over the same-origin mux, read the baseline, cancel the stream. */
export async function readWorkspaceBaseline(page, timeoutMs = 5000) {
  return page.evaluate(`new Promise((resolve) => {
    const frames = [];
    let finished = false;
    const finish = (extra) => {
      if (finished) return; finished = true;
      try { ws.send(JSON.stringify({ type: 'cancel', streamId: 'p04-web-workspace-follow' })); } catch {}
      try { ws.close(); } catch {}
      resolve({ frames: frames.slice(0, 12), ...extra });
    };
    let ws;
    try {
      ws = new WebSocket((location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + '/api/remote.mux');
    } catch (error) { resolve({ frames, error: String(error) }); return; }
    ws.onopen = () => ws.send(JSON.stringify({ type: 'open', streamId: 'p04-web-workspace-follow', endpoint: 'workspace/follow', payload: { args: {} } }));
    ws.onmessage = (ev) => {
      let frame; try { frame = JSON.parse(ev.data); } catch { return; }
      frames.push(frame);
      if (frame.type === 'item' && frame.value && frame.value.type === 'baseline') finish({ baseline: frame.value.value });
      if (frame.type === 'error') finish({ error: frame.error ?? frame });
    };
    ws.onerror = () => finish({ error: 'websocket error' });
    ws.onclose = (ev) => finish({ closeCode: ev.code });
    setTimeout(() => finish({ timedOut: true }), ${Number(timeoutMs)});
  })`)
}

function blocksText(blocks) {
  if (!Array.isArray(blocks)) return ''
  return blocks.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('')
}

function oneLine(text, max = 500) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max) + '…' : s
}

/**
 * Condense a session/events page into the fields P0-04 compares.
 * Input is the response object returned by readSessionEvents (already JSON).
 */
export function summarizeEvents(response, { label = null, sessionId = null } = {}) {
  if (!response?.ok || !response.value) {
    return {
      label, sessionId, ok: false, httpStatus: response?.httpStatus ?? null,
      error: response?.error ?? null,
      cursor: null, recordCount: 0, hasMore: null,
    }
  }
  // session/events returns SessionEventEntry[]: {type:'event', event:{type,seq,time,data,...}}.
  const rawRecords = Array.isArray(response.value.records) ? response.value.records : []
  const records = rawRecords.map((entry) => (entry && entry.type === 'event' && entry.event ? entry.event : entry))
  const eventCounts = {}
  for (const ev of records) eventCounts[ev.type] = (eventCounts[ev.type] ?? 0) + 1

  const userMessages = []
  const assistantMessages = []
  const toolCalls = []
  const toolResults = []
  const turnEnds = []
  const titles = []
  const timeline = []

  for (const ev of records) {
    const type = ev.type
    const data = ev.data ?? {}
    if (type === 'user/message') {
      const text = blocksText(data.content)
      const sourceKind = data.source?.kind ?? null
      const item = {
        seq: ev.seq, time: ev.time ?? null, messageId: data.id ?? null,
        sourceKind, rpcId: data.source?.rpcId ?? null,
        text, textPreview: oneLine(text, 200),
        blockTypes: Array.isArray(data.content) ? data.content.map((b) => b?.type ?? null) : [],
      }
      userMessages.push(item)
      if (sourceKind === 'user') timeline.push({ seq: ev.seq, role: 'user', text })
    } else if (type === 'assistant/message') {
      const message = data.message ?? {}
      const blocks = Array.isArray(message.content) ? message.content : []
      const textBlocks = blocks.filter((b) => b?.type === 'text')
      const reasoningBlocks = blocks.filter((b) => b?.type === 'reasoning')
      const callBlocks = blocks.filter((b) => b?.type === 'tool-call')
      const item = {
        seq: ev.seq, time: ev.time ?? null, turn: data.turn ?? null, step: data.step ?? null,
        messageId: message.id ?? null,
        text: blocksText(textBlocks), reasoningChars: reasoningBlocks.map((b) => b.text ?? '').join('').length,
        toolCallIds: callBlocks.map((b) => b.id ?? null),
        blockTypes: blocks.map((b) => b?.type ?? null),
        interrupted: data.interrupted === true,
        textPreview: oneLine(blocksText(textBlocks), 200),
      }
      assistantMessages.push(item)
      timeline.push({ seq: ev.seq, role: 'assistant', text: item.text, turn: item.turn, step: item.step, toolCallIds: item.toolCallIds })
    } else if (type === 'tool/call') {
      const item = { seq: ev.seq, time: ev.time ?? null, turn: data.turn ?? null, step: data.step ?? null, callId: data.callId ?? null, name: data.name ?? null, argumentsRaw: data.arguments ?? null, argumentsPreview: oneLine(data.arguments ?? '', 300) }
      toolCalls.push(item)
      timeline.push({ seq: ev.seq, role: 'tool-call', callId: item.callId, name: item.name, argumentsPreview: item.argumentsPreview })
    } else if (type === 'tool/result') {
      const message = data.message ?? {}
      const text = blocksText(message.content)
      const item = {
        seq: ev.seq, time: ev.time ?? null, turn: data.turn ?? null, step: data.step ?? null,
        messageId: message.id ?? null, toolCallId: message.toolCallId ?? null,
        isError: message.isError === true,
        error: data.error ?? null,
        text, textPreview: oneLine(text, 300),
        metaKeys: data.meta && typeof data.meta === 'object' && !Array.isArray(data.meta) ? Object.keys(data.meta) : (data.meta === undefined ? [] : [typeof data.meta]),
      }
      toolResults.push(item)
      timeline.push({ seq: ev.seq, role: 'tool-result', toolCallId: item.toolCallId, isError: item.isError, text })
    } else if (type === 'turn/end') {
      const reason = data.reason ?? {}
      const item = { seq: ev.seq, turn: data.turn ?? null, kind: reason.kind ?? null, error: reason.error ? { message: reason.error.message ?? null, code: reason.error.code ?? null, status: reason.error.status ?? null } : null, abortedReason: reason.reason ?? null }
      turnEnds.push(item)
      if (item.kind === 'error') timeline.push({ seq: ev.seq, role: 'error', text: item.error?.message ?? 'turn error', kind: item.kind })
    } else if (type === 'session/title') {
      titles.push({ seq: ev.seq, time: ev.time ?? null, title: data.title ?? null })
    }
  }

  // Every user/message in seq order (human + injected) for the injection note.
  const injectedUserMessages = userMessages.filter((m) => m.sourceKind !== 'user')

  return {
    label, sessionId, ok: true, httpStatus: response.httpStatus ?? null,
    cursor: response.value.cursor ?? null,
    recordCount: records.length,
    hasMore: response.value.hasMore ?? null,
    eventCounts,
    userMessages, injectedUserMessages, assistantMessages, toolCalls, toolResults, turnEnds, titles,
    timeline,
    humanUserMessages: userMessages.filter((m) => m.sourceKind === 'user'),
  }
}
