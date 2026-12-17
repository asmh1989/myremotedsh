/**
 * Converts the 24x24 stroke icons from lib.mjs into *fill-only* single-colour
 * shapes so that ArkUI Image.fillColor() can tint them reliably
 * (fillColor replaces fills; it does NOT recolour strokes).
 *
 * Each stroke is sampled along its centre line and emitted as a chain of
 * small filled circles (round caps / joins come for free). At 24 vp the
 * scallop is below 0.08 px, far under antialiasing.
 *
 * Run: node outline-icons.mjs
 * Output: icons-filled.generated.mjs (checked in; no runtime dependency).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { svgPathProperties } from 'svg-path-properties';
import { iconInner, ICON_NAMES, f } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const STEP = 0.62; // centre-line sampling in the 24x24 grid

function attrsOf(str) {
  const o = {};
  for (const m of str.matchAll(/([\w-]+)="([^"]*)"/g)) o[m[1]] = m[2];
  return o;
}

function rotatePoint(p, transform) {
  if (!transform) return p;
  const m = /rotate\(\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+)[\s,]+(-?[\d.]+))?\s*\)/.exec(transform);
  if (!m) return p;
  const a = (parseFloat(m[1]) * Math.PI) / 180;
  const cx = m[2] === undefined ? 0 : parseFloat(m[2]);
  const cy = m[3] === undefined ? 0 : parseFloat(m[3]);
  const dx = p.x - cx;
  const dy = p.y - cy;
  return { x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a) };
}

function samplePath(d) {
  const prop = new svgPathProperties(d);
  const len = prop.getTotalLength();
  if (!(len > 0)) return [];
  const n = Math.max(8, Math.ceil(len / STEP));
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(prop.getPointAtLength((i / n) * len));
  return pts;
}

function sampleCircle(cx, cy, r) {
  const n = Math.max(16, Math.ceil((2 * Math.PI * r) / STEP));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}

function sampleEllipse(cx, cy, rx, ry) {
  const n = Math.max(20, Math.ceil((Math.PI * (rx + ry)) / STEP * 2));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  }
  return pts;
}

function sampleRoundRect(x, y, w, h, rx) {
  const r = Math.min(rx, w / 2, h / 2);
  const d = `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  return samplePath(d);
}

/** Filled circle sub-path, clockwise so all subpaths union under nonzero. */
function discSubpath(cx, cy, r) {
  return `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
}

function outlineIcon(name) {
  const raw = iconInner(name, '#000000', 1.8, '#000000');
  const tokens = [...raw.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)];
  const stack = [];
  let inherited = { fill: '#000000', stroke: 'none', strokeWidth: '1.8', transform: '' };
  const strokeSubpaths = []; // circle-chain subpaths, all clockwise
  const filledParts = []; // standalone filled paths / circles copied from source

  for (const m of tokens) {
    const closing = m[1] === '/';
    const tag = m[2];
    const attrs = attrsOf(m[3] || '');
    if (tag === 'svg') continue;
    if (tag === 'g') {
      if (closing) {
        const prev = stack.pop();
        inherited = prev || inherited;
      } else {
        stack.push(inherited);
        inherited = {
          fill: attrs.fill ?? inherited.fill,
          stroke: attrs.stroke ?? inherited.stroke,
          strokeWidth: attrs['stroke-width'] ?? inherited.strokeWidth,
          transform: attrs.transform ?? inherited.transform,
        };
      }
      continue;
    }
    // Leaf element.
    const fill = attrs.fill ?? inherited.fill;
    const stroke = attrs.stroke ?? inherited.stroke;
    const sw = parseFloat(attrs['stroke-width'] ?? inherited.strokeWidth ?? '1.8');
    const transform = attrs.transform ?? inherited.transform;
    const isFilled = fill && fill !== 'none';
    const isStroked = stroke && stroke !== 'none';

    if (tag === 'circle' && isFilled && !isStroked) {
      filledParts.push(`<circle cx="${attrs.cx}" cy="${attrs.cy}" r="${attrs.r}" fill="__C__"/>`);
      continue;
    }
    if (tag === 'path' && isFilled && !isStroked) {
      filledParts.push(`<path d="${attrs.d}" fill="__C__"/>`);
      continue;
    }
    if (!isStroked) continue;

    let pts = [];
    if (tag === 'path') pts = samplePath(attrs.d);
    else if (tag === 'circle') pts = sampleCircle(parseFloat(attrs.cx), parseFloat(attrs.cy), parseFloat(attrs.r));
    else if (tag === 'ellipse') pts = sampleEllipse(parseFloat(attrs.cx), parseFloat(attrs.cy), parseFloat(attrs.rx), parseFloat(attrs.ry));
    else if (tag === 'rect') pts = sampleRoundRect(parseFloat(attrs.x), parseFloat(attrs.y), parseFloat(attrs.width), parseFloat(attrs.height), parseFloat(attrs.rx || '0'));
    else continue;

    pts = pts.map((p) => rotatePoint(p, transform));
    const r = sw / 2;
    for (const p of pts) strokeSubpaths.push(discSubpath(p.x, p.y, r));
  }

  const parts = [];
  if (strokeSubpaths.length) parts.push(`<path d="${strokeSubpaths.join('')}" fill="__C__"/>`);
  parts.push(...filledParts);
  return parts.join('');
}

const out = {};
for (const name of ICON_NAMES) out[name] = outlineIcon(name);

const banner = `/**
 * AUTO-GENERATED by outline-icons.mjs — do not edit by hand.
 * Fill-only 24x24 icon geometry; "__C__" is replaced with the surface colour.
 * Each icon is monochrome so ArkUI Image.fillColor() can tint it.
 */\n`;
fs.writeFileSync(
  path.join(HERE, 'icons-filled.generated.mjs'),
  `${banner}export const FILLED_ICONS = ${JSON.stringify(out, null, 0)};\n`,
  'utf8',
);
const sizes = Object.entries(out).map(([k, v]) => `${k}:${Math.round(v.length / 102.4) / 10}KB`).join(' ');
console.log('outlined ' + ICON_NAMES.length + ' icons');
console.log(sizes);
