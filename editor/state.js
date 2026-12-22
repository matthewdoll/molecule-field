// Editor state: the working scene (with full settings) plus a little UI state.
// Pure functions only; the DOM and localStorage live in the callers.

import { DEFAULT_SETTINGS, resolveSettings, validateScene } from '../engine/v1/settings.js';

export const STORAGE_KEY = 'molecule-field:editor:v1';
export const COMPACT_STORAGE_KEY = 'molecule-field:compact:v1';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const quiet = { warn: () => {} };

/** Only the settings that differ from the engine defaults. */
export function settingsDiff(settings) {
  return Object.fromEntries(Object.entries(settings).filter(([k, v]) => k in DEFAULT_SETTINGS && !same(v, DEFAULT_SETTINGS[k])));
}

export const emptyScene = (settings = {}) => ({
  format: 'molecule-field/scene', version: 1, molecules: [], helices: [], settings: resolveSettings(settings, quiet),
});

/** A scene as published: same content, settings reduced to the non-default keys. */
export function exportScene(scene) {
  return { format: scene.format, version: scene.version, molecules: scene.molecules, helices: scene.helices ?? [], settings: settingsDiff(scene.settings ?? {}) };
}

/**
 * A scene read from a file or storage, normalised for the editor: validated (throws on bad keys),
 * helices defaulted to [], settings resolved to a full set.
 */
export function normaliseScene(scene) {
  validateScene(scene);
  return { format: scene.format, version: scene.version, molecules: scene.molecules, helices: scene.helices ?? [], settings: resolveSettings(scene.settings ?? {}, quiet) };
}

export const serializeState = (state) => JSON.stringify(state);

/** Parsed and validated state, or null when the stored text is missing, corrupt or stale. */
export function restoreState(text) {
  if (typeof text !== 'string') return null;
  try {
    const raw = JSON.parse(text);
    return { scene: normaliseScene(raw.scene), ui: raw.ui && typeof raw.ui === 'object' ? raw.ui : {} };
  } catch {
    return null;
  }
}

/** A scene helix entry from buildBDNA's result (its `atoms` labels are not part of the format). */
export function helixEntry(built, { id, style = 'cartoon', motion = 'spin', count = 1 }) {
  const { sequence, rise, twist, atomic, cartoon } = built;
  return { id, sequence, rise, twist, atomic, cartoon, style, motion, count };
}

export function uniqueId(base, taken) {
  const set = new Set(taken);
  if (!set.has(base)) return base;
  let k = 2;
  while (set.has(`${base}-${k}`)) k++;
  return `${base}-${k}`;
}

/** Scene-format molecule from a library file or a resolved/imported structure. */
export function moleculeEntry(src, { id, abundance = 1, size = 1 } = {}) {
  const { name, source, elements, positions, bonds } = src;
  return { id: id ?? src.id, name, source, elements, positions, bonds, abundance: src.abundance ?? abundance, size: src.size ?? size };
}
