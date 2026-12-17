/**
 * WCAG 2.x contrast check for the DSH Remote design tokens.
 * Usage: node design/assets/tools/check-contrast.mjs
 * Exits non-zero if any text pairing falls below AA (4.5:1).
 */
import { LIGHT, DARK } from './lib.mjs';

const hexToRgb = (hex) => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const lum = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

const checks = [
  // [scheme, label, fg, bg, minimum]
  ['LIGHT', 'text.primary on card', LIGHT.text, LIGHT.card],
  ['LIGHT', 'text.primary on canvas', LIGHT.text, LIGHT.canvas],
  ['LIGHT', 'text.secondary on card', LIGHT.text2, LIGHT.card],
  ['LIGHT', 'text.secondary on canvas', LIGHT.text2, LIGHT.canvas],
  ['LIGHT', 'text.tertiary on card', LIGHT.text3, LIGHT.card],
  ['LIGHT', 'text.tertiary on canvas', LIGHT.text3, LIGHT.canvas],
  ['LIGHT', 'text.tertiary on subtle', LIGHT.text3, LIGHT.subtle],
  ['LIGHT', 'text.tertiary on brandTint', LIGHT.text3, LIGHT.brandTint],
  ['LIGHT', 'onBrand on brand', LIGHT.onBrand, LIGHT.brand],
  ['LIGHT', 'brandText on card', LIGHT.brandText, LIGHT.card],
  ['LIGHT', 'brandText on canvas', LIGHT.brandText, LIGHT.canvas],
  ['LIGHT', 'brandText on subtle', LIGHT.brandText, LIGHT.subtle],
  ['LIGHT', 'brandText on brandTint', LIGHT.brandText, LIGHT.brandTint],
  ['LIGHT', 'onTint on brandTint', LIGHT.onTint, LIGHT.brandTint],
  ['LIGHT', 'warning on warningBg', LIGHT.warning, LIGHT.warningBg],
  ['LIGHT', 'error on errorBg', LIGHT.error, LIGHT.errorBg],
  ['LIGHT', 'onInk on inkTop', LIGHT.onInk, LIGHT.inkTop],
  ['LIGHT', 'onInk on inkBottom', LIGHT.onInk, LIGHT.inkBottom],
  ['LIGHT', 'onInkMuted on inkTop', LIGHT.onInkMuted, LIGHT.inkTop],
  ['LIGHT', 'onInkMuted on inkBottom', LIGHT.onInkMuted, LIGHT.inkBottom],
  ['LIGHT', 'ember on inkTop', LIGHT.ember, LIGHT.inkTop],
  ['LIGHT', 'ember on inkBottom', LIGHT.ember, LIGHT.inkBottom],
  ['LIGHT', 'aurora on inkBottom', LIGHT.aurora, LIGHT.inkBottom],

  ['DARK', 'text.primary on card', DARK.text, DARK.card],
  ['DARK', 'text.primary on canvas', DARK.text, DARK.canvas],
  ['DARK', 'text.secondary on card', DARK.text2, DARK.card],
  ['DARK', 'text.secondary on canvas', DARK.text2, DARK.canvas],
  ['DARK', 'text.tertiary on card', DARK.text3, DARK.card],
  ['DARK', 'text.tertiary on canvas', DARK.text3, DARK.canvas],
  ['DARK', 'text.tertiary on brandTint', DARK.text3, DARK.brandTint],
  ['DARK', 'onBrand on brand', DARK.onBrand, DARK.brand],
  ['DARK', 'brandText on card', DARK.brandText, DARK.card],
  ['DARK', 'brandText on canvas', DARK.brandText, DARK.canvas],
  ['DARK', 'brandText on brandTint', DARK.brandText, DARK.brandTint],
  ['DARK', 'onTint on brandTint', DARK.onTint, DARK.brandTint],
  ['DARK', 'warning on warningBg', DARK.warning, DARK.warningBg],
  ['DARK', 'error on errorBg', DARK.error, DARK.errorBg],
  ['DARK', 'onInk on inkTop', DARK.onInk, DARK.inkTop],
  ['DARK', 'onInk on inkBottom', DARK.onInk, DARK.inkBottom],
  ['DARK', 'onInkMuted on inkTop', DARK.onInkMuted, DARK.inkTop],
  ['DARK', 'onInkMuted on inkBottom', DARK.onInkMuted, DARK.inkBottom],
  ['DARK', 'ember on inkTop', DARK.ember, DARK.inkTop],
  ['DARK', 'ember on inkBottom', DARK.ember, DARK.inkBottom],
  ['DARK', 'aurora on inkBottom', DARK.aurora, DARK.inkBottom],
];

let failed = 0;
let lastScheme = '';
for (const [scheme, label, fg, bg] of checks) {
  if (scheme !== lastScheme) {
    console.log(`\n${scheme}`);
    lastScheme = scheme;
  }
  const r = ratio(fg, bg);
  const ok = r >= 4.5;
  if (!ok) failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(5)}:1  ${label}`);
}
console.log(`\n${checks.length - failed}/${checks.length} pairings >= 4.5:1 (WCAG AA).`);
process.exit(failed ? 1 : 0);
