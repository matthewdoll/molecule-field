// Colour modes (spec "look" group). Returns sRGB hex strings; three.js converts to linear.
import { getElement } from './elements.js';

// Base colours for helix cartoons (rungs take their base's colour on each half).
export const BASE_COLORS = { A: '#3fb950', T: '#f0605a', G: '#f2b33d', C: '#5b8def' };
export const COMPLEMENT = { A: 'T', T: 'A', G: 'C', C: 'G' };

const parse = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const toHex = (rgb) => `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;

function rgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb([h, s, l]) {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}

/** Map any source colour into the tint hue, keeping its perceived lightness ordering. */
export function tintColor(sourceHex, tintHex) {
  const [r, g, b] = parse(sourceHex);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const [h, s] = rgbToHsl(parse(tintHex));
  return toHex(hslToRgb([h, Math.max(s, 0.35), 0.22 + 0.6 * luma]));
}

/** Returns (symbol) => hex for the current colour settings. */
export function atomColorFn(settings) {
  const { colorMode, tint, customColors } = settings;
  return (symbol) => {
    const jmol = getElement(symbol).color;
    if (colorMode === 'custom') return customColors?.[symbol] ?? jmol;
    if (colorMode === 'tint') return tintColor(jmol, tint);
    return jmol;
  };
}

/** Returns (base letter) => hex for helix rungs, following the colour mode. */
export function baseColorFn(settings) {
  return (base) => {
    const c = BASE_COLORS[base] ?? '#cccccc';
    if (settings.colorMode === 'tint') return tintColor(c, settings.tint);
    if (settings.colorMode === 'custom') return settings.customColors?.[base] ?? c;
    return c;
  };
}
