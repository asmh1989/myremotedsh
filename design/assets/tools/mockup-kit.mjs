/**
 * Shared drawing kit for the 390 x 844 vp high-fidelity mockups.
 */
import { FONT, FONT_NUM, LIGHT, DARK, brandMarkSvg, medallionSvg, twinArcs, emberDot, esc, f } from './lib.mjs';
import { FILLED_ICONS } from './icons-filled.generated.mjs';

export const W = 390;
export const H = 844;

export const C = (dark) => (dark ? DARK : LIGHT);

export function icon(name, color, x, y, size = 24) {
  const body = FILLED_ICONS[name].replaceAll('__C__', color);
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(size / 24)})">${body}</g>`;
}

export function T(x, y, text, { size = 14, weight = 400, fill = '#000', anchor = 'start', ls = 0, opacity = 1, family = FONT } = {}) {
  const a = anchor === 'start' ? '' : ` text-anchor="${anchor}"`;
  const l = ls ? ` letter-spacing="${ls}"` : '';
  const o = opacity !== 1 ? ` opacity="${opacity}"` : '';
  return `<text x="${f(x)}" y="${f(y)}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${fill}"${a}${l}${o}>${esc(text)}</text>`;
}

/** Radial "morning mist" field + matching defs. */
export function mesh(dark) {
  if (!dark) {
    return `<defs>
      <radialGradient id="bgTeal" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#6EDFD2" stop-opacity="0.44"/><stop offset="0.55" stop-color="#8BE5DB" stop-opacity="0.18"/><stop offset="1" stop-color="#8BE5DB" stop-opacity="0"/></radialGradient>
      <radialGradient id="bgBlue" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#96B8FF" stop-opacity="0.26"/><stop offset="1" stop-color="#96B8FF" stop-opacity="0"/></radialGradient>
      <radialGradient id="bgWarm" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFD7A0" stop-opacity="0.16"/><stop offset="1" stop-color="#FFD7A0" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="#F2F4F7"/>
    <ellipse cx="404" cy="-16" rx="340" ry="318" fill="url(#bgTeal)"/>
    <ellipse cx="-6" cy="430" rx="286" ry="336" fill="url(#bgBlue)"/>
    <ellipse cx="300" cy="866" rx="328" ry="236" fill="url(#bgWarm)"/>`;
  }
  return `<defs>
      <radialGradient id="bgTeal" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#1BD4BE" stop-opacity="0.28"/><stop offset="0.55" stop-color="#129E95" stop-opacity="0.10"/><stop offset="1" stop-color="#129E95" stop-opacity="0"/></radialGradient>
      <radialGradient id="bgBlue" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#355DFF" stop-opacity="0.20"/><stop offset="1" stop-color="#355DFF" stop-opacity="0"/></radialGradient>
      <radialGradient id="bgWarm" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFB35C" stop-opacity="0.08"/><stop offset="1" stop-color="#FFB35C" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="#080C11"/>
    <ellipse cx="404" cy="-16" rx="340" ry="318" fill="url(#bgTeal)"/>
    <ellipse cx="-6" cy="430" rx="286" ry="336" fill="url(#bgBlue)"/>
    <ellipse cx="300" cy="866" rx="328" ry="236" fill="url(#bgWarm)"/>`;
}

export function statusBar(dark) {
  const c = C(dark);
  const col = c.statusIcon;
  const bars = [[298, 22, 4], [303, 19, 7], [308, 16, 10], [313, 13, 13]]
    .map(([x, y, h]) => `<rect x="${x}" y="${y}" width="3" height="${h}" rx="1.2" fill="${col}"/>`).join('');
  return `<g>
    ${T(26, 24.5, '10:08', { size: 14.5, weight: 600, fill: col, ls: 0.2 })}
    ${bars}
    ${icon('wifi', col, 322, 9.5, 18)}
    <rect x="346" y="13" width="24" height="13" rx="4" fill="none" stroke="${col}" stroke-opacity="0.55" stroke-width="1.3"/>
    <rect x="348.6" y="15.6" width="15.4" height="7.8" rx="2" fill="${col}"/>
    <rect x="371.4" y="17" width="2" height="5" rx="1" fill="${col}" opacity="0.55"/>
  </g>`;
}

export function homeIndicator(dark) {
  return `<rect x="135" y="834" width="120" height="4" rx="2" fill="${C(dark).homeBar}"/>`;
}

/** Common gradients / shadows for a screen. IDs are local to one SVG. */
export function commonDefs(dark) {
  const c = C(dark);
  return `<defs>
    <filter id="cardShadow" x="-30%" y="-30%" width="160%" height="180%">
      <feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="${dark ? '#000000' : '#15304A'}" flood-opacity="${dark ? 0.42 : 0.10}"/>
      <feDropShadow dx="0" dy="1" stdDeviation="2" flood-color="${dark ? '#000000' : '#15304A'}" flood-opacity="${dark ? 0.30 : 0.05}"/>
    </filter>
    <filter id="ctaShadow" x="-30%" y="-40%" width="160%" height="200%">
      <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="${dark ? '#000000' : '#0A7F74'}" flood-opacity="${dark ? 0.45 : 0.26}"/>
    </filter>
    <linearGradient id="ctaFill" x1="0" y1="0" x2="0" y2="1">
      ${dark
        ? '<stop offset="0" stop-color="#86EFE1"/><stop offset="0.55" stop-color="#5FE0CF"/><stop offset="1" stop-color="#48D2C1"/>'
        : '<stop offset="0" stop-color="#0E8D81"/><stop offset="0.55" stop-color="#0B7F74"/><stop offset="1" stop-color="#097268"/>'}
    </linearGradient>
    <linearGradient id="ctaHighlight" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="${dark ? 0.45 : 0.20}"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="codeFill" x1="0" y1="0" x2="0.15" y2="1">
      <stop offset="0" stop-color="${dark ? '#122A43' : '#10263F'}"/>
      <stop offset="1" stop-color="#091524"/>
    </linearGradient>
    <radialGradient id="codeTeal" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#49DDCB" stop-opacity="0.26"/>
      <stop offset="1" stop-color="#49DDCB" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="codeWarm" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#FFB85C" stop-opacity="0.14"/>
      <stop offset="1" stop-color="#FFB85C" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="barFill" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${dark ? '#3ED6C4' : '#0E9D90'}"/>
      <stop offset="1" stop-color="${dark ? '#9BF6EA' : '#34C9B8'}"/>
    </linearGradient>
    <linearGradient id="guideBadge" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${dark ? '#173B38' : '#E9F8F5'}"/>
      <stop offset="1" stop-color="${dark ? '#0E2B29' : '#DDF2EE'}"/>
    </linearGradient>
    <filter id="softBlur" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="16"/></filter>
  </defs>`;
}

export function settingsButton(dark) {
  const c = C(dark);
  return `<g>
    <circle cx="346" cy="64" r="22" fill="${c.glassButton}" stroke="${c.medallionBorder}" stroke-width="1"/>
    ${icon('settings', c.text, 335.5, 53.5, 21)}
  </g>`;
}

export function helpButton(dark) {
  const c = C(dark);
  return `<g>
    <circle cx="348" cy="64" r="22" fill="${c.glassButton}" stroke="${c.medallionBorder}" stroke-width="1"/>
    ${icon('help', c.text, 337, 53, 22)}
  </g>`;
}

export function backButton(dark) {
  const c = C(dark);
  return `<g>
    <circle cx="42" cy="64" r="22" fill="${c.glassButton}" stroke="${c.medallionBorder}" stroke-width="1"/>
    ${icon('back', c.text, 31, 53, 22)}
  </g>`;
}

export function moreButton(dark) {
  const c = C(dark);
  return `<g>
    <circle cx="348" cy="64" r="22" fill="${c.glassButton}" stroke="${c.medallionBorder}" stroke-width="1"/>
    ${icon('more', c.text, 337, 53, 22)}
  </g>`;
}

/** Standard 56 vp secondary-page title bar. */
export function titleBar(dark, title, { back = true, right = null, titleSize = 16 } = {}) {
  const c = C(dark);
  return `<g>
    ${back ? backButton(dark) : ''}
    ${T(195, 69.5, title, { size: titleSize, weight: 500, fill: c.text, anchor: 'middle', ls: 0.2 })}
    ${right === 'help' ? helpButton(dark) : right === 'more' ? moreButton(dark) : ''}
  </g>`;
}

/** Home brand bar: twin-arc mark + DSH Remote / 远程工作台 + settings. */
export function homeBar(dark) {
  const c = C(dark);
  const mark = brandMarkSvg({ mode: dark ? 'dark' : 'light', size: 28 })
    .replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return `<g>
    <g transform="translate(20 50)">${mark}</g>
    ${T(55, 68, 'DSH Remote', { size: 17.5, weight: 700, fill: c.text, ls: 0.1 })}
    ${T(56, 84.5, '远程工作台', { size: 11, weight: 500, fill: c.text3, ls: 1.4 })}
    ${settingsButton(dark)}
  </g>`;
}

/** Primary capsule CTA. */
export function primaryButton(dark, x, y, w, h, label, { arrow = true, iconName = null } = {}) {
  const c = C(dark);
  const cy = y + h / 2;
  const labelSize = 16;
  const arrowW = arrow ? 18 + 7 : 0;
  // Approximate label width for centring a text + icon group.
  const approx = [...label].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e80 ? labelSize : labelSize * 0.58), 0);
  const total = approx + arrowW;
  const startX = x + w / 2 - total / 2;
  let out = `<g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="url(#ctaFill)" filter="url(#ctaShadow)"/>
    <rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="${h - 2}" rx="${h / 2 - 1}" fill="none" stroke="url(#ctaHighlight)" stroke-width="1.2"/>
    ${T(startX, cy + 5.6, label, { size: labelSize, weight: 500, fill: c.onBrand, ls: 0.2 })}
  `;
  if (arrow) out += icon('arrow-right', c.onBrand, startX + approx + 7, cy - 9, 18);
  out += `</g>`;
  return out;
}

/** Outline capsule (cancel / secondary danger-neutral). */
export function outlineButton(dark, x, y, w, h, label, { color = null, border = null } = {}) {
  const c = C(dark);
  return `<g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${dark ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.55)'}" stroke="${border || (dark ? 'rgba(255,255,255,0.17)' : '#CFD9E1')}" stroke-width="1.2"/>
    ${T(x + w / 2, y + h / 2 + 5.3, label, { size: 15.5, weight: 500, fill: color || c.text, anchor: 'middle', ls: 0.2 })}
  </g>`;
}

export function wrapScreen(dark, inner, title) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <title>${esc(title)}</title>
  ${mesh(dark)}
  ${commonDefs(dark)}
  ${statusBar(dark)}
  ${inner}
  ${homeIndicator(dark)}
</svg>
`;
}

/** Decorative soft light behind the code plate, clipped from the mesh. */
export function plateDecoration(dark, x, y, w, h, rx) {
  const id = 'plateClip';
  return `<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath></defs>
  <g clip-path="url(#${id})">
    <ellipse cx="${x + 54}" cy="${y + 4}" rx="210" ry="170" fill="url(#codeTeal)"/>
    <ellipse cx="${x + w - 18}" cy="${y + h - 4}" rx="180" ry="150" fill="url(#codeWarm)"/>
    <g opacity="0.10" transform="rotate(-28 ${x + w - 26} ${y + 22})">
      <path d="${arc(cx(x + w - 26), cy(y + 22), 120, 200, 338)}" fill="none" stroke="#7FF0DF" stroke-width="18" stroke-linecap="round"/>
      <path d="${arc(cx(x + w - 26), cy(y + 22), 120, 22, 160)}" fill="none" stroke="#FFC46B" stroke-width="18" stroke-linecap="round"/>
    </g>
    <g opacity="0.07" transform="rotate(-28 ${x + 30} ${y + h - 8})">
      <path d="${arc(x + 30, y + h - 8, 104, 200, 338)}" fill="none" stroke="#7FF0DF" stroke-width="16" stroke-linecap="round"/>
    </g>
  </g>`;
}

function cx(v) { return v; }
function cy(v) { return v; }
function arc(x, y, r, a0, a1) {
  const p0 = [x + r * Math.cos((a0 * Math.PI) / 180), y + r * Math.sin((a0 * Math.PI) / 180)];
  const p1 = [x + r * Math.cos((a1 * Math.PI) / 180), y + r * Math.sin((a1 * Math.PI) / 180)];
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  return `M${f(p0[0])} ${f(p0[1])}A${r} ${r} 0 ${large} 1 ${f(p1[0])} ${f(p1[1])}`;
}

/** Tiny pulsing status dot. */
export function liveDot(x, y, r, color, { halo = true } = {}) {
  return `${halo ? `<circle cx="${x}" cy="${y}" r="${r * 2.6}" fill="${color}" opacity="0.16"/>` : ''}<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
}

export { FONT, FONT_NUM, LIGHT, DARK, twinArcs, emberDot, medallionSvg, brandMarkSvg, f };
