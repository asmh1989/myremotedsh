/**
 * DSH Remote — design asset generator shared helpers.
 *
 * Everything in design/assets is generated from code in this folder.
 * No third-party art, fonts or trademarks are embedded: every glyph and
 * icon is drawn from simple geometry and rendered with the system's
 * Noto Sans SC fallback (on a HarmonyOS device the UI uses HarmonyOS Sans).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ASSETS = path.resolve(HERE, '..');

export const FONT = "'HarmonyOS Sans SC', 'HarmonyOS Sans', 'Noto Sans SC', 'Microsoft YaHei', sans-serif";
export const FONT_NUM = "'HarmonyOS Sans', 'Noto Sans SC', 'Segoe UI', sans-serif";

export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function f(n) {
  return Math.round(n * 100) / 100;
}

export function polar(cx, cy, r, deg) {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

/** Clockwise arc in SVG coordinates (0deg = 3 o'clock, 90deg = 6 o'clock). */
export function arcPath(cx, cy, r, a0, a1) {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  const sweep = a1 > a0 ? 1 : 0;
  return `M${f(x0)} ${f(y0)}A${r} ${r} 0 ${large} ${sweep} ${f(x1)} ${f(y1)}`;
}

/** Clockwise arc with a filled arrow head at its end. */
export function arcArrow(cx, cy, r, a0, a1, head = 2.4) {
  const [x1, y1] = polar(cx, cy, r, a1);
  const rad = (a1 * Math.PI) / 180;
  const tx = Math.cos(rad + Math.PI / 2);
  const ty = Math.sin(rad + Math.PI / 2);
  const nx = -ty;
  const ny = tx;
  const tip = [x1 + tx * head * 0.85, y1 + ty * head * 0.85];
  const b1 = [x1 - tx * head * 0.4 + nx * head * 0.82, y1 - ty * head * 0.4 + ny * head * 0.82];
  const b2 = [x1 - tx * head * 0.4 - nx * head * 0.82, y1 - ty * head * 0.4 - ny * head * 0.82];
  return {
    arc: arcPath(cx, cy, r, a0, a1),
    head: `M${f(b1[0])} ${f(b1[1])}L${f(tip[0])} ${f(tip[1])}L${f(b2[0])} ${f(b2[1])}Z`,
  };
}

export function writeAsset(rel, content) {
  const target = path.join(ASSETS, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
  return target;
}

/**
 * Colour tokens — keep in sync with docs/design.md §4.
 */
export const LIGHT = {
  canvas: '#F2F4F7',
  card: '#FFFFFF',
  subtle: '#F5F7FA',
  border: '#E2E8EE',
  divider: '#EDF0F4',
  text: '#16212C',
  text2: '#55616F',
  text3: '#5F6B79',
  textDisabled: '#9AA5B1',
  brand: '#0A7F74',
  brandText: '#08766C',
  brandPressed: '#086B62',
  brandTint: '#E4F5F2',
  onTint: '#075E57',
  onBrand: '#FFFFFF',
  warning: '#8A5300',
  warningBg: '#FFF4DE',
  warningBorder: '#F1D6A4',
  error: '#B3261E',
  errorBg: '#FCEDEB',
  errorBorder: '#F1C9C5',
  scrim: 'rgba(8, 16, 24, 0.38)',
  inkTop: '#10263F',
  inkBottom: '#091524',
  inkLine: 'rgba(180, 226, 255, 0.16)',
  onInk: '#F2FAFF',
  onInkMuted: '#A8BDD2',
  aurora: '#7FF0DF',
  ember: '#FFC46B',
  shadow: 'rgba(20, 40, 60, 0.10)',
  medallion: 'rgba(255, 255, 255, 0.72)',
  medallionBorder: 'rgba(255, 255, 255, 0.9)',
  glassButton: 'rgba(255, 255, 255, 0.66)',
  hairlineOnCard: '#E9EEF3',
  statusIcon: '#16212C',
  homeBar: 'rgba(22, 33, 44, 0.32)',
  arcA1: '#0B8E82',
  arcA2: '#2FC9B7',
  arcB1: '#1BA99C',
  arcB2: '#77E7D9',
};

export const DARK = {
  canvas: '#080C11',
  card: '#131A22',
  subtle: '#1B242E',
  border: '#28323D',
  divider: '#202933',
  text: '#F2F5F8',
  text2: '#B0BCC8',
  text3: '#8E9AA8',
  textDisabled: '#5B6672',
  brand: '#5FE0CF',
  brandText: '#7BEBDD',
  brandPressed: '#7BEBDD',
  brandTint: '#0E2B29',
  onTint: '#8FF3E6',
  onBrand: '#003A35',
  warning: '#FFD08A',
  warningBg: '#2E2412',
  warningBorder: '#57421E',
  error: '#FF938A',
  errorBg: '#331A18',
  errorBorder: '#5D302C',
  scrim: 'rgba(0, 0, 0, 0.58)',
  inkTop: '#122A43',
  inkBottom: '#091524',
  inkLine: 'rgba(180, 226, 255, 0.14)',
  onInk: '#F2FAFF',
  onInkMuted: '#A8BDD2',
  aurora: '#7FF0DF',
  ember: '#FFC46B',
  shadow: 'rgba(0, 0, 0, 0.5)',
  medallion: 'rgba(24, 38, 54, 0.72)',
  medallionBorder: 'rgba(160, 220, 235, 0.16)',
  glassButton: 'rgba(26, 38, 52, 0.72)',
  hairlineOnCard: '#2A3541',
  statusIcon: '#F2F5F8',
  homeBar: 'rgba(242, 245, 248, 0.42)',
  arcA1: '#C8FFF6',
  arcA2: '#5FE0CF',
  arcB1: '#6FE9DB',
  arcB2: '#2AB9AB',
};

/* ------------------------------------------------------------------ */
/* Icon set — 24 x 24, 1.8 stroke, rounded caps and joins (own work).  */
/* Each icon is a function of (color, strokeWidth, accent) so the same  */
/* geometry can be baked for light / dark / brand / on-ink surfaces.   */
/* ------------------------------------------------------------------ */

function stroke(color, sw = 1.8) {
  return `fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"`;
}

function dot(cx, cy, r, color) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" stroke="none"/>`;
}

export const ICON_NAMES = [
  'logo', 'settings', 'arrow-right', 'back', 'chevron-right', 'chevron-down',
  'shield', 'refresh', 'copy', 'check', 'check-circle', 'close', 'info', 'warning',
  'error', 'clock', 'link', 'globe', 'desktop', 'wifi', 'wifi-off', 'help',
  'lock', 'more', 'trash', 'logout', 'sun', 'moon', 'auto', 'radar',
];

export function iconInner(name, color, sw = 1.8, accent = color) {
  const s = stroke(color, sw);
  switch (name) {
    case 'logo': {
      // Twin-arc beacon mark, monochrome variant.
      const a = arcPath(12, 12, 7.4, 205, 335);
      const b = arcPath(12, 12, 7.4, 25, 155);
      return `<g transform="rotate(-28 12 12)"><path d="${a}" ${stroke(color, 2.5)}/><path d="${b}" ${stroke(color, 2.5)}/></g>${dot(12, 12, 2.1, accent)}`;
    }
    case 'settings':
      return `<g ${s}><path d="M4 6h2.6M11.4 6H20"/><circle cx="9" cy="6" r="2.2"/><path d="M4 12h8.6M17.4 12H20"/><circle cx="15" cy="12" r="2.2"/><path d="M4 18h2.2M10.8 18H20"/><circle cx="8.5" cy="18" r="2.2"/></g>`;
    case 'arrow-right':
      return `<g ${s}><path d="M4.5 12h14"/><path d="M12.8 6l6 6-6 6"/></g>`;
    case 'back':
      return `<path d="M14.6 5.4L8 12l6.6 6.6" ${s}/>`;
    case 'chevron-right':
      return `<path d="M9.4 5.4L16 12l-6.6 6.6" ${s}/>`;
    case 'chevron-down':
      return `<path d="M5.4 9.4L12 16l6.6-6.6" ${s}/>`;
    case 'shield':
      return `<g ${s}><path d="M12 3.2L18.8 6v5.6c0 4.2-2.7 7.5-6.8 9.2-4.1-1.7-6.8-5-6.8-9.2V6L12 3.2Z"/><path d="M9 12.1l2.1 2.1 3.9-4.2"/></g>`;
    case 'refresh': {
      const r1 = arcArrow(12, 12, 7.5, 196, 318, 3.4);
      const r2 = arcArrow(12, 12, 7.5, 16, 138, 3.4);
      return `<path d="${r1.arc}" ${s}/><path d="${r1.head}" fill="${color}"/><path d="${r2.arc}" ${s}/><path d="${r2.head}" fill="${color}"/>`;
    }
    case 'copy':
      return `<g ${s}><rect x="8.6" y="8.6" width="11.4" height="11.4" rx="2.6"/><path d="M15.4 8.6V6.8a2.3 2.3 0 0 0-2.3-2.3H6.8a2.3 2.3 0 0 0-2.3 2.3v6.3a2.3 2.3 0 0 0 2.3 2.3h1.8"/></g>`;
    case 'check':
      return `<path d="M5 12.6l4.6 4.5L19.2 7.3" ${s}/>`;
    case 'check-circle':
      return `<g ${s}><circle cx="12" cy="12" r="8.6"/><path d="M8 12.2l2.7 2.7 5.3-5.6"/></g>`;
    case 'close':
      return `<g ${s}><path d="M6.2 6.2l11.6 11.6"/><path d="M17.8 6.2L6.2 17.8"/></g>`;
    case 'info':
      return `<g ${s}><circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.5"/></g>${dot(12, 7.8, 1.15, color)}`;
    case 'warning':
      return `<g ${s}><path d="M12 4.4l8.6 14.8H3.4L12 4.4Z"/><path d="M12 9.6v4.6"/></g>${dot(12, 16.9, 1.1, color)}`;
    case 'error':
      return `<g ${s}><circle cx="12" cy="12" r="8.6"/><path d="M12 7.6v5.8"/></g>${dot(12, 16.4, 1.15, color)}`;
    case 'clock':
      return `<g ${s}><circle cx="12" cy="12" r="8.6"/><path d="M12 7.2V12l3.2 2"/></g>`;
    case 'link':
      return `<g ${s}><path d="M9.2 14.8l5.6-5.6"/><path d="M7.8 11.2l-2.2 2.2a3.8 3.8 0 0 0 5.4 5.4l2.2-2.2"/><path d="M16.2 12.8l2.2-2.2a3.8 3.8 0 0 0-5.4-5.4L10.8 7.4"/></g>`;
    case 'globe':
      return `<g ${s}><circle cx="12" cy="12" r="8.6"/><ellipse cx="12" cy="12" rx="3.7" ry="8.6"/><path d="M3.6 12h16.8"/></g>`;
    case 'desktop':
      return `<g ${s}><rect x="3.4" y="4.6" width="17.2" height="11.4" rx="2.2"/><path d="M9 20h6"/><path d="M12 16v4"/></g>`;
    case 'wifi':
      return `<g ${s}><path d="M3.4 9a12.4 12.4 0 0 1 17.2 0"/><path d="M6.5 12.4a8 8 0 0 1 11 0"/><path d="M9.6 15.8a3.6 3.6 0 0 1 4.8 0"/></g>${dot(12, 19.1, 1.15, color)}`;
    case 'wifi-off':
      return `<g ${s}><path d="M3.4 9a12.4 12.4 0 0 1 4.2-2.8"/><path d="M11.6 6.1A12.4 12.4 0 0 1 20.6 9"/><path d="M6.5 12.4a8 8 0 0 1 3.3-2"/><path d="M14.4 10.9a8 8 0 0 1 3.1 1.5"/><path d="M9.6 15.8a3.6 3.6 0 0 1 4.8 0"/><path d="M4 4l16 16"/></g>${dot(12, 19.1, 1.15, color)}`;
    case 'help':
      return `<g ${s}><circle cx="12" cy="12" r="8.6"/><path d="M9.4 9.3a2.7 2.7 0 1 1 4.2 2.3c-.9.6-1.6 1.2-1.6 2.4"/></g>${dot(12, 16.9, 1.15, color)}`;
    case 'lock':
      return `<g ${s}><rect x="5" y="10.4" width="14" height="9.4" rx="2.4"/><path d="M8.2 10.4V8.2a3.8 3.8 0 0 1 7.6 0v2.2"/></g>${dot(12, 15.2, 1.15, color)}`;
    case 'more':
      return `${dot(5.4, 12, 1.55, color)}${dot(12, 12, 1.55, color)}${dot(18.6, 12, 1.55, color)}`;
    case 'trash':
      return `<g ${s}><path d="M4 7h16"/><path d="M9.2 7V5.2h5.6V7"/><path d="M6.4 7l.8 11.7a2 2 0 0 0 2 1.8h5.6a2 2 0 0 0 2-1.8L17.6 7"/><path d="M10.2 11v5.2"/><path d="M13.8 11v5.2"/></g>`;
    case 'logout':
      return `<g ${s}><path d="M9.6 4H6.2A2.2 2.2 0 0 0 4 6.2v11.6A2.2 2.2 0 0 0 6.2 20h3.4"/><path d="M15 8l4 4-4 4"/><path d="M19 12H9.6"/></g>`;
    case 'sun':
      return `<g ${s}><circle cx="12" cy="12" r="3.9"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
        const [x0, y0] = polar(12, 12, 7.5, a);
        const [x1, y1] = polar(12, 12, 9.6, a);
        return `<path d="M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}"/>`;
      }).join('')}</g>`;
    case 'moon':
      return `<path d="M20 13.4A8.2 8.2 0 0 1 10.6 4a8.2 8.2 0 1 0 9.4 9.4Z" ${s}/>`;
    case 'auto':
      return `<g ${s}><circle cx="12" cy="12" r="8.6"/></g><path d="M12 3.4a8.6 8.6 0 0 0 0 17.2Z" fill="${color}"/>`;
    case 'radar':
      return `<g ${s}><path d="M4 17.2a10.4 10.4 0 1 1 16 0"/><path d="M7.4 14.6a6 6 0 1 1 9.2 0"/><path d="M12 12l4.4-4.4"/></g>${dot(12, 13.2, 1.6, color)}`;
    default:
      throw new Error(`Unknown icon: ${name}`);
  }
}

/** Complete standalone SVG for one icon. */
export function iconSvg(name, color, sw = 1.8, size = 24, accent = color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" role="img" aria-label="${esc(name)}">${iconInner(name, color, sw, accent)}</svg>\n`;
}

/* ------------------------------------------------------------------ */
/* Brand: twin-arc beacon mark                                         */
/* ------------------------------------------------------------------ */

/**
 * Twin arcs + ember dot. Coordinates live in a unit box centred at (cx, cy).
 * `gap` controls how open the ring is (deg on each side); 0 gives a closed ring.
 */
export function twinArcs({ cx, cy, r, strokeW, gap = 50, rotate = -28, a1 = '#0B8E82', a2 = '#2FC9B7', b1 = '#1BA99C', b2 = '#77E7D9', idPrefix = 'arc', extraAttrs = '' }) {
  const half = 90 - gap / 2; // arc span from right/left axis
  const topStart = 180 + (gap / 2);
  const topEnd = 360 - (gap / 2);
  const botStart = gap / 2;
  const botEnd = 180 - gap / 2;
  const p1 = arcPath(cx, cy, r, topStart, topEnd);
  const p2 = arcPath(cx, cy, r, botStart, botEnd);
  return `
    <defs>
      <linearGradient id="${idPrefix}g1" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="${a1}"/><stop offset="1" stop-color="${a2}"/>
      </linearGradient>
      <linearGradient id="${idPrefix}g2" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/>
      </linearGradient>
    </defs>
    <g transform="rotate(${rotate} ${cx} ${cy})" ${extraAttrs}>
      <path d="${p1}" fill="none" stroke="url(#${idPrefix}g1)" stroke-width="${strokeW}" stroke-linecap="round"/>
      <path d="${p2}" fill="none" stroke="url(#${idPrefix}g2)" stroke-width="${strokeW}" stroke-linecap="round"/>
    </g>`;
}

export function emberDot(cx, cy, r, idPrefix = 'ember', core = '#FFE9C4', mid = '#FFC46B', edge = '#F2A33A') {
  return `
    <defs>
      <radialGradient id="${idPrefix}g" cx="38%" cy="32%" r="75%">
        <stop offset="0" stop-color="${core}"/>
        <stop offset="0.52" stop-color="${mid}"/>
        <stop offset="1" stop-color="${edge}"/>
      </radialGradient>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${idPrefix}g)"/>`;
}

export function brandMarkSvg({ mode = 'light', size = 240 } = {}) {
  const dark = mode === 'dark';
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.285;
  const sw = size * 0.068;
  const dotR = size * 0.060;
  const arcs = twinArcs({
    cx, cy, r, strokeW: sw, gap: 52, rotate: -28,
    a1: dark ? '#D8FFF8' : '#0A8A7E',
    a2: dark ? '#5FE0CF' : '#2FC9B7',
    b1: dark ? '#7BEBDD' : '#138E82',
    b2: dark ? '#2CB5A7' : '#5EDDCD',
    idPrefix: 'bm',
  });
  const dot = emberDot(cx, cy, dotR, 'bme');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" role="img" aria-label="DSH Remote 双弧信标">
${arcs}
${dot}
</svg>
`;
}

/**
 * Mini "beacon medallion" used on the home hero (92 vp at 390 artboard).
 * Unit coordinates, scale with the `size` parameter.
 */
export function medallionSvg({ cx, cy, size = 92, dark = false, idPrefix = 'med' }) {
  const r = size * 0.288;
  const sw = size * 0.070;
  const dotR = size * 0.060;
  const half = size / 2;
  const arcs = twinArcs({
    cx: 0, cy: 0, r, strokeW: sw, gap: 52, rotate: -28,
    a1: dark ? '#D8FFF8' : '#0A8A7E',
    a2: dark ? '#5FE0CF' : '#2FC9B7',
    b1: dark ? '#7BEBDD' : '#138E82',
    b2: dark ? '#2CB5A7' : '#5EDDCD',
    idPrefix,
  });
  const dot = emberDot(0, 0, dotR, idPrefix + 'e');
  const ring = size * 0.43;
  return `<g transform="translate(${f(cx)} ${f(cy)})">
    <circle r="${half}" fill="${dark ? 'rgba(24,38,54,0.66)' : 'rgba(255,255,255,0.74)'}" stroke="${dark ? 'rgba(160,220,235,0.18)' : 'rgba(255,255,255,0.95)'}" stroke-width="1"/>
    <circle r="${ring}" fill="none" stroke="${dark ? 'rgba(127,240,223,0.18)' : 'rgba(10,127,116,0.16)'}" stroke-width="1"/>
    <circle r="${ring + 4}" fill="none" stroke="${dark ? 'rgba(127,240,223,0.09)' : 'rgba(10,127,116,0.08)'}" stroke-width="1" stroke-dasharray="1 7" stroke-linecap="round"/>
    ${arcs}
    ${dot}
  </g>`;
}
