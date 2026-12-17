/**
 * Builds: app icon layers + master, in-app brand marks, icon sets,
 * icon sheet and splash illustrations (SVG sources; PNGs via render-png.mjs).
 * Run: node design/assets/tools/build-brand.mjs
 */
import { ASSETS, FONT, LIGHT, DARK, arcPath, brandMarkSvg, emberDot, esc, f, iconInner, iconSvg, ICON_NAMES, medallionSvg, twinArcs, writeAsset } from './lib.mjs';
import { FILLED_ICONS } from './icons-filled.generated.mjs';

/** Fill-only, single-colour 24x24 icon (ready for Image.fillColor()). */
function filledIconBody(name, color) {
  return FILLED_ICONS[name].replaceAll('__C__', color);
}

function filledIconSvg(name, color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${filledIconBody(name, color)}</svg>\n`;
}

/* ---------------------------------------------------------------- */
/* 1. App icon (1024 x 1024, square, no rounded corners baked in)    */
/* ---------------------------------------------------------------- */

function appIconBackgroundSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#173958"/>
      <stop offset="0.52" stop-color="#0D2238"/>
      <stop offset="1" stop-color="#07131F"/>
    </linearGradient>
    <radialGradient id="haloTeal" cx="50%" cy="47%" r="58%">
      <stop offset="0" stop-color="#3FD3C1" stop-opacity="0.46"/>
      <stop offset="0.52" stop-color="#1B8E8C" stop-opacity="0.20"/>
      <stop offset="1" stop-color="#0B3A44" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="haloWarm" cx="62%" cy="68%" r="42%">
      <stop offset="0" stop-color="#FFB45C" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#FFB45C" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="skyLight" cx="50%" cy="-4%" r="86%">
      <stop offset="0" stop-color="#CFE8FF" stop-opacity="0.22"/>
      <stop offset="0.55" stop-color="#9AC8F0" stop-opacity="0.05"/>
      <stop offset="1" stop-color="#9AC8F0" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette" cx="50%" cy="50%" r="74%">
      <stop offset="0.62" stop-color="#02070D" stop-opacity="0"/>
      <stop offset="1" stop-color="#02070D" stop-opacity="0.34"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <rect width="1024" height="1024" fill="url(#haloTeal)"/>
  <rect width="1024" height="1024" fill="url(#haloWarm)"/>
  <rect width="1024" height="1024" fill="url(#skyLight)"/>
  <rect width="1024" height="1024" fill="url(#vignette)"/>
</svg>
`;
}

function appIconForegroundSvg() {
  const cx = 512;
  const cy = 512;
  const r = 270;
  const sw = 64;
  const glowArcs = twinArcs({
    cx: cx + 4, cy: cy + 10, r, strokeW: sw + 16, gap: 52, rotate: -28,
    a1: '#5FE6D6', a2: '#5FE6D6', b1: '#49D7C7', b2: '#2CB9AB', idPrefix: 'igl',
    extraAttrs: 'filter="url(#arcGlow)" opacity="0.32"',
  });
  const mainArcs = twinArcs({
    cx, cy, r, strokeW: sw, gap: 52, rotate: -28,
    a1: '#F0FFFC', a2: '#6CE9D8', b1: '#86EFE2', b2: '#1E9F93', idPrefix: 'igm',
  });
  // Soft specular stroke riding the top arc.
  const [hx0, hy0] = [cx + r * Math.cos((-62 * Math.PI) / 180), cy + r * Math.sin((-62 * Math.PI) / 180)];
  const [hx1, hy1] = [cx + r * Math.cos((-104 * Math.PI) / 180), cy + r * Math.sin((-104 * Math.PI) / 180)];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
  <defs>
    <filter id="arcGlow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="24"/>
    </filter>
    <filter id="emberGlow" x="-120%" y="-120%" width="340%" height="340%">
      <feGaussianBlur stdDeviation="22"/>
    </filter>
    <radialGradient id="emberHalo" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#FFC46B" stop-opacity="0.55"/>
      <stop offset="0.55" stop-color="#FF9F3D" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#FF9F3D" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="spec" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/>
      <stop offset="0.45" stop-color="#FFFFFF" stop-opacity="0.62"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="embCore" cx="36%" cy="30%" r="78%">
      <stop offset="0" stop-color="#FFF4DB"/>
      <stop offset="0.42" stop-color="#FFD07F"/>
      <stop offset="0.84" stop-color="#FFB44D"/>
      <stop offset="1" stop-color="#E99530"/>
    </radialGradient>
  </defs>
  <!-- halo -->
  ${glowArcs}
  <circle cx="${cx}" cy="${cy}" r="168" fill="url(#emberHalo)"/>
  <!-- main twin arcs -->
  ${mainArcs}
  <path d="M${f(hx0)} ${f(hy0)}A${r} ${r} 0 0 0 ${f(hx1)} ${f(hy1)}" stroke="url(#spec)" stroke-width="14" stroke-linecap="round" fill="none"/>
  <!-- ember light point -->
  <circle cx="${cx}" cy="${cy}" r="86" fill="#FFB455" opacity="0.42" filter="url(#emberGlow)"/>
  <circle cx="${cx}" cy="${cy}" r="56" fill="url(#embCore)"/>
  <ellipse cx="${cx - 17}" cy="${cy - 19}" rx="20" ry="11.5" fill="#FFFFFF" opacity="0.55" transform="rotate(-28 ${cx - 17} ${cy - 19})"/>
</svg>
`;
}

function prefixIds(svg, prefix) {
  return svg.replace(/(id="|url\(#|href="#)([A-Za-z_][\w-]*)/g, (_m, p, n) => `${p}${prefix}${n}`);
}

function appIconMasterSvg() {
  // Compose by re-using the two layer source strings (strip their outer <svg>).
  const strip = (s) => s.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const bg = prefixIds(strip(appIconBackgroundSvg()), 'bg-');
  const fg = prefixIds(strip(appIconForegroundSvg()), 'fg-');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
${bg}
${fg}
</svg>
`;
}

/** 256 x 256 rounded start-window icon built from the same geometry. */
function startWindowIconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" fill="none">
  <defs>
    <clipPath id="sq"><rect x="4" y="4" width="248" height="248" rx="64"/></clipPath>
    <linearGradient id="sbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#173958"/><stop offset="0.55" stop-color="#0D2238"/><stop offset="1" stop-color="#07131F"/></linearGradient>
    <radialGradient id="sc" cx="50%" cy="46%" r="58%"><stop offset="0" stop-color="#3FD3C1" stop-opacity="0.46"/><stop offset="0.55" stop-color="#1B8E8C" stop-opacity="0.18"/><stop offset="1" stop-color="#0B3A44" stop-opacity="0"/></radialGradient>
    <filter id="sglow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="8"/></filter>
  </defs>
  <g clip-path="url(#sq)">
    <rect x="4" y="4" width="248" height="248" fill="url(#sbg)"/>
    <rect x="4" y="4" width="248" height="248" fill="url(#sc)"/>
  <g transform="translate(128 128) scale(0.27)">
      ${twinArcs({ cx: 0, cy: 0, r: 270, strokeW: 82, gap: 52, rotate: -28, a1: '#5FE6D6', a2: '#5FE6D6', b1: '#49D7C7', b2: '#2CB9AB', idPrefix: 'swg', extraAttrs: 'filter="url(#sglow)" opacity="0.32"' })}
      ${twinArcs({ cx: 0, cy: 0, r: 270, strokeW: 64, gap: 52, rotate: -28, a1: '#F0FFFC', a2: '#6CE9D8', b1: '#86EFE2', b2: '#1E9F93', idPrefix: 'swm' })}
    </g>
    <circle cx="128" cy="128" r="28" fill="#FFB455" opacity="0.4" filter="url(#sglow)"/>
    <circle cx="128" cy="128" r="15.2" fill="#FFC46B"/>
    <circle cx="122.6" cy="122.6" r="4.4" fill="#FFF2D8" opacity="0.8"/>
  </g>
  <rect x="4" y="4" width="248" height="248" rx="64" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="2"/>
</svg>
`;
}

/* ---------------------------------------------------------------- */
/* 2. Splash (light + dark) 390 x 844 vp                              */
/* ---------------------------------------------------------------- */

function splashSvg(mode) {
  const dark = mode === 'dark';
  const c = dark ? DARK : LIGHT;
  const bg = dark
    ? `<rect width="390" height="844" fill="#07111C"/>
       <ellipse cx="400" cy="-10" rx="330" ry="300" fill="url(#sGlowTeal)"/>
       <ellipse cx="10" cy="430" rx="260" ry="330" fill="url(#sGlowBlue)"/>
       <ellipse cx="310" cy="860" rx="320" ry="220" fill="url(#sGlowWarm)"/>`
    : `<rect width="390" height="844" fill="#F2F4F7"/>
       <ellipse cx="410" cy="-10" rx="330" ry="300" fill="url(#sGlowTeal)"/>
       <ellipse cx="10" cy="430" rx="270" ry="330" fill="url(#sGlowBlue)"/>
       <ellipse cx="310" cy="860" rx="320" ry="220" fill="url(#sGlowWarm)"/>`;
  const mark = brandMarkSvg({ mode, size: 200 }).replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="390" height="844" viewBox="0 0 390 844" fill="none">
  <defs>
    <radialGradient id="sGlowTeal" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${dark ? '#1BD4BE' : '#6EDFD2'}" stop-opacity="${dark ? 0.30 : 0.42}"/>
      <stop offset="1" stop-color="${dark ? '#1BD4BE' : '#6EDFD2'}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="sGlowBlue" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${dark ? '#355DFF' : '#96B8FF'}" stop-opacity="${dark ? 0.18 : 0.22}"/>
      <stop offset="1" stop-color="${dark ? '#355DFF' : '#96B8FF'}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="sGlowWarm" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${dark ? '#FFB35C' : '#FFD7A0'}" stop-opacity="${dark ? 0.08 : 0.12}"/>
      <stop offset="1" stop-color="${dark ? '#FFB35C' : '#FFD7A0'}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="markHalo" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${dark ? '#45DDCC' : '#22BFB0'}" stop-opacity="${dark ? 0.26 : 0.16}"/>
      <stop offset="1" stop-color="${dark ? '#45DDCC' : '#22BFB0'}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  ${bg}
  <ellipse cx="195" cy="318" rx="178" ry="178" fill="url(#markHalo)"/>
  <g transform="translate(95 228)">${mark}</g>
  <text x="195" y="488" text-anchor="middle" font-family="${FONT}" font-size="26" font-weight="700" letter-spacing="0.4" fill="${dark ? '#F2F5F8' : '#16212C'}">DSH Remote</text>
  <text x="195" y="518" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="500" letter-spacing="3.2" fill="${dark ? '#9FB4C8' : '#5F6B79'}">远程工作台</text>
  <text x="195" y="778" text-anchor="middle" font-family="${FONT}" font-size="11.5" font-weight="400" letter-spacing="0.2" fill="${dark ? 'rgba(168,189,210,0.66)' : 'rgba(95,107,121,0.78)'}">独立第三方 HarmonyOS 客户端</text>
  <rect x="135" y="832" width="120" height="4" rx="2" fill="${dark ? 'rgba(242,245,248,0.42)' : 'rgba(22,33,44,0.28)'}"/>
</svg>
`;
}

/* ---------------------------------------------------------------- */
/* 3. Icon sheet (for review)                                         */
/* ---------------------------------------------------------------- */

function iconSheetSvg(mode) {
  const dark = mode === 'dark';
  const c = dark ? DARK : LIGHT;
  const cols = 8;
  const cell = 122;
  const pad = 36;
  const rows = Math.ceil(ICON_NAMES.length / cols);
  const w = pad * 2 + cols * cell;
  const h = 120 + rows * cell + 20;
  const parts = [];
  ICON_NAMES.forEach((name, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * cell;
    const y = 108 + row * cell;
    parts.push(`<rect x="${x + 14}" y="${y + 8}" width="72" height="72" rx="20" fill="${dark ? '#151E28' : '#FFFFFF'}" stroke="${c.border}" stroke-width="1"/>
      <g transform="translate(${x + 38} ${y + 32})">${filledIconBody(name, c.text)}</g>
      <text x="${x + 50}" y="${y + 100}" text-anchor="middle" font-family="${FONT}" font-size="11.5" fill="${c.text3}">${esc(name)}</text>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none">
  <rect width="${w}" height="${h}" fill="${dark ? '#0A0F15' : '#F2F4F7'}"/>
  <text x="${pad}" y="56" font-family="${FONT}" font-size="26" font-weight="700" fill="${c.text}">DSH Remote · 图标集</text>
  <text x="${pad}" y="82" font-family="${FONT}" font-size="13" fill="${c.text2}">24 × 24 网格 · 1.8 描边 · 圆头端点 · 自绘，无第三方素材 · ${dark ? '深色 / on-ink 使用' : '浅色使用'}</text>
  ${parts.join('\n')}
</svg>
`;
}

/* ---------------------------------------------------------------- */
/* Build all                                                          */
/* ---------------------------------------------------------------- */
const files = [];
function emit(rel, content) { writeAsset(rel, content); files.push(rel); }

emit('app-icon/app-icon-background.svg', appIconBackgroundSvg());
emit('app-icon/app-icon-foreground.svg', appIconForegroundSvg());
emit('app-icon/app-icon.svg', appIconMasterSvg());
emit('app-icon/start-window-icon.svg', startWindowIconSvg());

emit('brand/brand-mark-light.svg', brandMarkSvg({ mode: 'light', size: 240 }));
emit('brand/brand-mark-dark.svg', brandMarkSvg({ mode: 'dark', size: 240 }));
emit('brand/brand-mark-ink.svg', brandMarkSvg({ mode: 'dark', size: 240 }));

// Inline wordmark lockup (optional use in About / docs).
for (const mode of ['light', 'dark']) {
  const c = mode === 'dark' ? DARK : LIGHT;
  emit(`brand/wordmark-${mode}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="336" height="72" viewBox="0 0 336 72" fill="none">
    <text x="92" y="36" font-family="${FONT}" font-size="25" font-weight="700" letter-spacing="0.2" fill="${c.text}">DSH Remote</text>
    <text x="94" y="58" font-family="${FONT}" font-size="12" font-weight="500" letter-spacing="2.6" fill="${c.text3}">远程工作台</text>
  </svg>`);
}

for (const mode of ['light', 'dark']) {
  const c = mode === 'dark' ? DARK : LIGHT;
  for (const name of ICON_NAMES) {
    emit(`icons/${mode}/ic_${name.replace(/-/g, '_')}.svg`, filledIconSvg(name, c.text));
  }
}
// On-ink set (for the dark pairing-code plate and other ink surfaces).
for (const name of ICON_NAMES) {
  emit(`icons/ink/ic_${name.replace(/-/g, '_')}.svg`, filledIconSvg(name, '#F2FAFF'));
}
emit('icons/icon-sheet-light.svg', iconSheetSvg('light'));
emit('icons/icon-sheet-dark.svg', iconSheetSvg('dark'));

emit('splash/splash-light.svg', splashSvg('light'));
emit('splash/splash-dark.svg', splashSvg('dark'));

console.log(files.length + ' brand / icon / splash SVG files written');
