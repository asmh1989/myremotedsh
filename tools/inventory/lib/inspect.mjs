/**
 * DOM inspection expressions for the Web workbench inventory.
 * Kept as plain joined strings so nested parentheses in page-side code stay readable.
 */

export const CONTROLS_EXPR = [
  "JSON.stringify([...document.querySelectorAll('button,[role=button],a[href],input,textarea,select,[contenteditable=true],[aria-label],[title],[role=menuitem],[role=option],[role=tab],[role=switch],[role=checkbox],[role=radio]')].map(el => {",
  "  const r = el.getBoundingClientRect();",
  "  const cs = getComputedStyle(el);",
  "  const visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;",
  "  const pluginEl = el.closest('[data-plugin]');",
  "  const slotEl = el.closest('[data-slot]');",
  "  return {",
  "    tag: el.tagName, role: el.getAttribute('role'), type: el.getAttribute('type'),",
  "    aria: el.getAttribute('aria-label'), title: el.getAttribute('title'),",
  "    text: (el.innerText ?? '').trim().replace(/\\s+/g, ' ').slice(0, 160),",
  "    placeholder: el.getAttribute('placeholder'),",
  "    disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',",
  "    expanded: el.getAttribute('aria-expanded'), checked: el.getAttribute('aria-checked') ?? el.getAttribute('aria-selected'),",
  "    value: (el.value ?? '').slice(0, 80),",
  "    plugin: pluginEl ? pluginEl.getAttribute('data-plugin') : null,",
  "    slot: slotEl ? slotEl.getAttribute('data-slot') : null,",
  "    rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], visible",
  "  };",
  "}).filter(c => c.visible))",
].join('\n')

export const OVERLAYS_EXPR = [
  "JSON.stringify([...document.querySelectorAll('[role=listbox],[role=menu],[role=dialog],[role=alertdialog],[role=tooltip]')]",
  ".filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })",
  ".map(el => ({ role: el.getAttribute('role'), aria: el.getAttribute('aria-label'), text: (el.innerText || '').trim().slice(0, 3000), rect: (() => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })() })))",
].join('\n')

export const PAGE_INFO_EXPR = "JSON.stringify({ href: location.origin + location.pathname, search: location.search, title: document.title, lang: document.documentElement.lang, viewport: { w: innerWidth, h: innerHeight }, scroll: { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }, text: document.body.innerText })"

export const ROOT_SCOPES_EXPR = [
  "JSON.stringify([...new Set([...document.querySelectorAll('[data-plugin]')].map(e => e.getAttribute('data-plugin')))])",
].join('\n')

export const SLOT_SCOPES_EXPR = [
  "JSON.stringify([...document.querySelectorAll('[data-slot]')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map(e => ({ slot: e.getAttribute('data-slot'), plugin: (() => { const p = e.closest('[data-plugin]'); return p ? p.getAttribute('data-plugin') : null; })(), text: (e.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 100) })))",
].join('\n')
