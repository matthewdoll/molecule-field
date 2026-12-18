// Scene validation and settings defaults (spec: "Scene file", "Settings reference").

const num = (def, min, max) => ({ kind: 'number', def, min, max });
const oneOf = (def, values) => ({ kind: 'enum', def, values });
const bool = (def) => ({ kind: 'bool', def });
const hex = (def) => ({ kind: 'hex', def });

export const SETTINGS_SCHEMA = {
  // molecules
  density: num(12, 1, 60), scale: num(1, 0.2, 4), trueScale: bool(false), hydrogens: bool(true),
  // look
  colorMode: oneOf('element', ['element', 'tint', 'custom']), tint: hex('#6aa8ff'),
  customColors: { kind: 'colorMap', def: {} },
  bondColor: { kind: 'bondColor', def: 'split' },
  atomRadius: num(0.25, 0.05, 1.5), bondRadius: num(0.12, 0.02, 0.6),
  background: { kind: 'background', def: { mode: 'solid', color: '#0f1218' } },
  // depth
  layers: num(3, 3, 3), depthRange: num(0.6, 0, 1), focus: num(0.3, 0, 1), blur: num(6, 0, 20), fade: num(0.5, 0, 1),
  // motion
  mode: oneOf('thermal', ['thermal', 'manual']), temperature: num(300, 50, 1500),
  speed: num(20, 0, 400), speedSpread: num(0.5, 0, 1), spin: num(12, 0, 360), spinSpread: num(0.5, 0, 1),
  direction: oneOf('random', ['random', 'shared']), angle: num(90, -360, 360), angleSpread: num(30, 0, 360),
  wander: num(0.2, 0, 1),
  // seed
  seed: { kind: 'int', def: 1 }, reshuffleOnLoad: bool(false),
  // performance
  fps: { kind: 'enum', def: 60, values: [30, 60] }, dprCap: num(1.5, 0.5, 4),
  // helix
  helixSpin: num(15, -360, 360), helixRiseSpeed: num(20, -400, 400), helixScale: num(1, 0.2, 4),
};

export const DEFAULT_SETTINGS = Object.freeze(
  Object.fromEntries(Object.entries(SETTINGS_SCHEMA).map(([k, s]) => [k, structuredClone(s.def)])),
);

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function coerce(spec, value) {
  switch (spec.kind) {
    case 'number': return Number.isFinite(value) ? clamp(value, spec.min, spec.max) : undefined;
    case 'int': return Number.isFinite(value) ? Math.trunc(value) >>> 0 : undefined;
    case 'bool': return typeof value === 'boolean' ? value : undefined;
    case 'enum': return spec.values.includes(value) ? value : undefined;
    case 'hex': return typeof value === 'string' && HEX_RE.test(value) ? value : undefined;
    case 'bondColor': return value === 'split' || (typeof value === 'string' && HEX_RE.test(value)) ? value : undefined;
    case 'colorMap':
      if (!value || typeof value !== 'object') return undefined;
      return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === 'string' && HEX_RE.test(v)));
    case 'background':
      if (!value || typeof value !== 'object') return undefined;
      if (value.mode === 'transparent') return { mode: 'transparent', color: HEX_RE.test(value.color ?? '') ? value.color : '#0f1218' };
      if (value.mode === 'solid' && HEX_RE.test(value.color ?? '')) return { mode: 'solid', color: value.color };
      return undefined;
    default: return undefined;
  }
}

/**
 * Merge `partial` over `base` (defaults when omitted). Unknown keys are dropped with a warning;
 * out-of-range numbers are clamped; invalid values fall back to the base value with a warning.
 */
export function resolveSettings(partial = {}, { base = DEFAULT_SETTINGS, warn = console.warn } = {}) {
  const out = structuredClone({ ...DEFAULT_SETTINGS, ...base });
  for (const [key, value] of Object.entries(partial ?? {})) {
    const spec = SETTINGS_SCHEMA[key];
    if (!spec) { warn(`molecule-field: ignoring unknown setting "${key}"`); continue; }
    const v = coerce(spec, value);
    if (v === undefined) warn(`molecule-field: invalid value for "${key}", keeping ${JSON.stringify(out[key])}`);
    else out[key] = v;
  }
  return out;
}

const isNumArray = (a) => Array.isArray(a) && a.every(Number.isFinite);

function checkStructure(s, path, errors) {
  if (!s || typeof s !== 'object') { errors.push(path); return; }
  const n = Array.isArray(s.elements) ? s.elements.length : -1;
  if (n < 0 || !s.elements.every((e) => typeof e === 'string')) errors.push(`${path}.elements`);
  if (!isNumArray(s.positions) || s.positions.length !== 3 * Math.max(n, 0)) errors.push(`${path}.positions`);
  if (!Array.isArray(s.bonds)) { errors.push(`${path}.bonds`); return; }
  s.bonds.forEach((b, i) => {
    const ok = Array.isArray(b) && b.length === 3 && b.slice(0, 2).every((x) => Number.isInteger(x) && x >= 0 && x < n)
      && b[0] !== b[1] && [1, 2, 3, 4].includes(b[2]);
    if (!ok) errors.push(`${path}.bonds[${i}]`);
  });
}

/** Throws one Error listing every bad key; returns the scene unchanged when valid. */
export function validateScene(scene) {
  const errors = [];
  if (!scene || typeof scene !== 'object') throw new Error('molecule-field: scene must be an object');
  if (scene.format !== 'molecule-field/scene') errors.push('format');
  if (scene.version !== 1) errors.push('version');
  if (!Array.isArray(scene.molecules)) errors.push('molecules');
  if (scene.helices !== undefined && !Array.isArray(scene.helices)) errors.push('helices');
  if (scene.settings !== undefined && (typeof scene.settings !== 'object' || scene.settings === null)) errors.push('settings');

  (Array.isArray(scene.molecules) ? scene.molecules : []).forEach((m, i) => {
    const p = `molecules[${i}]`;
    if (typeof m?.id !== 'string' || !m.id) errors.push(`${p}.id`);
    checkStructure(m, p, errors);
    if (m?.abundance !== undefined && !(Number.isFinite(m.abundance) && m.abundance >= 0)) errors.push(`${p}.abundance`);
    if (m?.size !== undefined && !(Number.isFinite(m.size) && m.size > 0)) errors.push(`${p}.size`);
  });
  (Array.isArray(scene.helices) ? scene.helices : []).forEach((h, i) => {
    const p = `helices[${i}]`;
    if (typeof h?.id !== 'string' || !h.id) errors.push(`${p}.id`);
    if (typeof h?.sequence !== 'string' || !/^[ACGT]{1,200}$/.test(h.sequence)) errors.push(`${p}.sequence`);
    if (!['cartoon', 'atomic'].includes(h?.style)) errors.push(`${p}.style`);
    if (!['spin', 'rise'].includes(h?.motion)) errors.push(`${p}.motion`);
    if (h?.count !== undefined && !(Number.isInteger(h.count) && h.count >= 0)) errors.push(`${p}.count`);
    for (const k of ['rise', 'twist']) if (h?.[k] !== undefined && !Number.isFinite(h[k])) errors.push(`${p}.${k}`);
    if (h?.style === 'atomic') checkStructure(h.atomic, `${p}.atomic`, errors);
    if (h?.style === 'cartoon') {
      const c = h.cartoon;
      if (!c || !Array.isArray(c.strands) || c.strands.length !== 2 || !c.strands.every((s) => isNumArray(s) && s.length % 3 === 0 && s.length >= 6)) errors.push(`${p}.cartoon.strands`);
      if (!c || !Array.isArray(c.rungs) || !c.rungs.every((r) => Array.isArray(r) && r.length === 7 && isNumArray(r.slice(0, 6)) && /^[ACGT]$/.test(r[6]))) errors.push(`${p}.cartoon.rungs`);
    }
  });
  if (errors.length) throw new Error(`molecule-field: invalid scene, bad keys: ${errors.join(', ')}`);
  return scene;
}

/** Largest-remainder split of `total` in proportion to `weights`. */
export function allocateCounts(total, weights) {
  const sum = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (Math.max(0, w) / sum) * total);
  const counts = exact.map(Math.floor);
  let left = total - counts.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (left-- <= 0) break; counts[i]++; }
  return counts;
}
