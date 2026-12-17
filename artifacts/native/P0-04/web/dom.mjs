/**
 * In-page DOM extraction for the P0-04 Web comparison evidence.
 * Only reads the rendered official Web UI; never clicks, types, or calls a
 * remote method. Returned JSON is raw and is redacted before it reaches disk.
 */

export const EXTRACT_APP_STATE = `(() => {
  const norm = (s) => String(s ?? '').replace(/\\r\\n/g, '\\n').split('\\n').map((l) => l.replace(/[ \\t]+$/g, '')).join('\\n').replace(/^\\n+|\\n+$/g, '');
  const textOf = (el) => norm(el ? el.innerText : '');
  const vis = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    // checkVisibility() also catches elements clipped/hidden inside a collapsed
    // process group whose own box still measures > 0 (e.g. [data-tool] before
    // the step-process group is expanded).
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility()) return false;
    return true;
  };
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
  const attrsOf = (el, names) => { const o = {}; for (const n of names) { const v = el.getAttribute(n); if (v !== null) o[n] = v; } return o; };

  // ---- sidebar rows, in DOM order -----------------------------------------
  let currentGroup = null;
  const rows = [...document.querySelectorAll('[data-row-key]')].map((el, i) => {
    const key = el.getAttribute('data-row-key') || '';
    const isWorkspace = key.startsWith('workspace:');
    const isSession = key.startsWith('session:');
    if (isWorkspace) currentGroup = key;
    const titleEl = el.querySelector('[class*="_title"]');
    return {
      domIndex: i,
      rowKey: key,
      kind: isWorkspace ? 'workspace' : isSession ? 'session' : 'other',
      id: isWorkspace ? key.slice('workspace:'.length) : isSession ? key.slice('session:'.length) : key,
      groupKey: isWorkspace ? key : (isSession ? currentGroup : null),
      role: el.getAttribute('role'),
      ariaExpanded: el.getAttribute('aria-expanded'),
      ariaSelected: el.getAttribute('aria-selected'),
      ariaDescription: el.getAttribute('aria-description'),
      titleText: titleEl ? norm(titleEl.innerText) : null,
      rowText: textOf(el),
      visible: vis(el),
      rect: rectOf(el),
    };
  });
  const sidebarEl = document.querySelector('[data-slot="sidebar"]');
  const sidebarText = textOf(sidebarEl);

  // ---- conversation / chat nodes ------------------------------------------
  const convEl = document.querySelector('[data-conversation-content]');
  const convRoot = convEl || document.body;
  const nodes = [...convRoot.querySelectorAll('[data-chat-node-key]')].map((el, i) => {
    const bubble = el.querySelector('[data-message-bubble]');
    const tools = [...el.querySelectorAll('[data-tool]')].map((t) => ({
      tool: t.getAttribute('data-tool'),
      state: t.getAttribute('data-state'),
      variant: t.getAttribute('data-variant'),
      text: textOf(t),
    }));
    return {
      domIndex: i,
      nodeKey: el.getAttribute('data-chat-node-key'),
      kind: el.getAttribute('data-chat-flow-kind'),
      turn: el.getAttribute('data-chat-turn'),
      part: el.getAttribute('data-chat-group-part'),
      hidden: el.hasAttribute('data-turn-process-hidden'),
      processMember: el.hasAttribute('data-turn-process-member'),
      visible: vis(el),
      rect: rectOf(el),
      text: textOf(el),
      bubbleText: bubble ? textOf(bubble) : null,
      tools,
    };
  });
  const bubbles = [...convRoot.querySelectorAll('[data-message-bubble]')].map((el, i) => ({ i, visible: vis(el), text: textOf(el), rect: rectOf(el) }));
  const userNodes = [...convRoot.querySelectorAll('[data-chat-flow-kind="user"],[data-chat-flow-kind="steering"]')].map((el, i) => ({
    i, kind: el.getAttribute('data-chat-flow-kind'), visible: vis(el), nodeKey: el.getAttribute('data-chat-node-key'),
    turn: el.getAttribute('data-chat-turn'), bubbleText: el.querySelector('[data-message-bubble]') ? textOf(el.querySelector('[data-message-bubble]')) : null,
    text: textOf(el),
  }));
  const assistantNodes = [...convRoot.querySelectorAll('[data-chat-flow-kind="assistant-step"]')].map((el, i) => ({
    i, visible: vis(el), hidden: el.hasAttribute('data-turn-process-hidden'), part: el.getAttribute('data-chat-group-part'),
    turn: el.getAttribute('data-chat-turn'), nodeKey: el.getAttribute('data-chat-node-key'), text: textOf(el),
    markdownHtml: (() => { const m = el.querySelector('[class*="_markdown"]'); return m ? m.outerHTML.slice(0, 2000) : null; })(),
  }));
  const toolRows = [...convRoot.querySelectorAll('[data-tool]')].map((el, i) => {
    const clickable = el.querySelector('[aria-expanded]');
    return {
      i,
      tool: el.getAttribute('data-tool'),
      state: el.getAttribute('data-state'),
      variant: el.getAttribute('data-variant'),
      visible: vis(el),
      rect: rectOf(el),
      clickableAriaExpanded: clickable ? clickable.getAttribute('aria-expanded') : null,
      outerHTML: el.outerHTML.slice(0, 4000),
      text: textOf(el),
    };
  });
  const callNodes = [...convRoot.querySelectorAll('[data-chat-call-id]')].map((el) => ({
    callId: el.getAttribute('data-chat-call-id'), nodeKey: el.getAttribute('data-chat-node-key'), kind: el.getAttribute('data-chat-flow-kind'),
    turn: el.getAttribute('data-chat-turn'), visible: vis(el), text: textOf(el),
  }));

  // ---- message sequence, in visible DOM order -----------------------------
  const messages = [];
  for (const n of nodes) {
    if (!n.visible) continue;
    if (n.kind === 'user' || n.kind === 'steering') {
      messages.push({ role: 'user', kind: n.kind, text: n.bubbleText !== null ? n.bubbleText : n.text, turn: n.turn, nodeKey: n.nodeKey });
    } else if (n.kind === 'assistant-step' && n.part !== 'reasoning') {
      messages.push({ role: 'assistant', kind: n.kind, text: n.text, turn: n.turn, part: n.part, nodeKey: n.nodeKey });
    } else if (n.kind === 'tool-call') {
      messages.push({ role: 'tool', kind: n.kind, text: n.text, turn: n.turn, nodeKey: n.nodeKey });
    } else if (n.kind === 'turn-error') {
      messages.push({ role: 'error', kind: n.kind, text: n.text, turn: n.turn, nodeKey: n.nodeKey });
    }
  }

  // ---- session panel (环境) ------------------------------------------------
  const panelEl = document.querySelector('[data-session-panel]');
  const projectEl = document.querySelector('[data-session-panel-project]');
  const projectLines = projectEl ? textOf(projectEl).split('\\n').filter(Boolean) : [];
  const panel = panelEl ? {
    text: textOf(panelEl),
    ariaLabel: panelEl.getAttribute('aria-label'),
    projectText: projectEl ? textOf(projectEl) : null,
    projectLines,
    // ProjectRow renders <name> + <parent> with the full path in the tooltip.
    cwdDerivedFromProjectRow: projectLines.length >= 2 ? projectLines[1].replace(/[\\\\/]+$/, '') + '\\\\' + projectLines[0] : null,
  } : null;

  // ---- conversation header / composer / hero --------------------------------
  const headerLeading = document.querySelector('[data-conversation-header-leading]');
  const composer = document.querySelector('[data-lexical-editor="true"]');
  const heroCandidates = [...document.querySelectorAll('[data-slot^="conversation.hero"]')].map((el) => ({
    slot: el.getAttribute('data-slot'), text: textOf(el), visible: vis(el),
  }));
  const scrollEl = document.querySelector('[data-conversation-scroll]');
  const bodyText = norm(document.body.innerText);
  const heroHits = [...document.querySelectorAll('span,div,h1,h2,h3')].filter((el) => {
    if (!vis(el)) return false;
    const txt = textOf(el);
    return txt === '探索未至之境' || txt === '预览版';
  }).slice(0, 10).map((el) => ({ tag: el.tagName, text: textOf(el), rect: rectOf(el), cls: String(el.className || '').slice(0, 80) }));

  return JSON.stringify({
    extractedAt: new Date().toISOString(),
    title: document.title,
    pathname: location.pathname,
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    overflowX: document.documentElement.scrollWidth > innerWidth,
    sidebarText,
    rows,
    heroHits,
    conversation: {
      present: Boolean(convEl),
      sessionAttr: convEl ? convEl.getAttribute('data-conversation-session') : null,
      contentPhase: convEl ? convEl.getAttribute('data-content-phase') : null,
      headerText: headerLeading ? textOf(headerLeading) : null,
      nodes,
      bubbles,
      userNodes,
      assistantNodes,
      toolRows,
      callNodes,
      messages,
      panel,
      composer: composer ? { placeholder: composer.getAttribute('data-placeholder'), ariaLabel: composer.getAttribute('aria-label') } : null,
      heroCandidates,
      scroll: scrollEl ? { top: scrollEl.scrollTop, height: scrollEl.scrollHeight, client: scrollEl.clientHeight } : null,
    },
    bodyText,
  });
})()`;

/** Read the open hover card (if any), only after the caller hovered a row. */
export const EXTRACT_HOVERCARD = `(() => {
  const cards = [...document.querySelectorAll('[class*="_hoverContent"]')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  return JSON.stringify(cards.map((el) => {
    const lines = String(el.innerText || '').split(/\\n+/).map((s) => s.trim()).filter(Boolean);
    return { lines, text: lines.join('\\n'), rect: (() => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })() };
  }));
})()`;

/** Dump the view-options menu items (opened via the 视图选项 button) to verify the active modes. */
export const EXTRACT_MENU = `(() => {
  const items = [...document.querySelectorAll('[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }).map((el) => ({
    role: el.getAttribute('role'), text: String(el.innerText || '').replace(/\\s+/g, ' ').trim(),
    checked: el.getAttribute('aria-checked'), expanded: el.getAttribute('aria-expanded'),
    cls: String(el.className || '').slice(0, 100),
  }));
  return JSON.stringify(items);
})()`;
