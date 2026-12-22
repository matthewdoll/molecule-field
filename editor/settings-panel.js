// The settings sections (Molecules, Look, Depth and focus, Motion, Seed, Performance), built from
// one descriptor table over the engine's settings reference.

import { h, uid, section, rangeRow, selectRow, checkRow, colorRow, button } from './controls.js';
import { getElement } from '../engine/v1/elements.js';

const range = (key, label, min, max, step, extra = {}) => ({ type: 'range', key, label, min, max, step, ...extra });
const select = (key, label, options, extra = {}) => ({ type: 'select', key, label, options, ...extra });
const check = (key, label, extra = {}) => ({ type: 'check', key, label, ...extra });
const color = (key, label, extra = {}) => ({ type: 'color', key, label, ...extra });

const manual = (s) => s.mode === 'manual';

export const SETTINGS_GROUPS = [
  {
    title: 'Population', rows: [
      range('density', 'Density', 1, 60, 1, { hint: 'Molecules per 1000 × 1000 CSS px' }),
      range('scale', 'Scale', 0.2, 4, 0.05),
      check('trueScale', 'True relative size'),
      check('hydrogens', 'Show hydrogens'),
    ],
  },
  {
    title: 'Look', rows: [
      select('colorMode', 'Colours', [['element', 'By element (Jmol)'], ['tint', 'One tint'], ['custom', 'Custom palette']]),
      color('tint', 'Tint', { when: (s) => s.colorMode === 'tint' }),
      { type: 'customColors', when: (s) => s.colorMode === 'custom' },
      { type: 'bondColor' },
      range('atomRadius', 'Atom radius', 0.05, 1.5, 0.01, { hint: '× van der Waals radius' }),
      range('bondRadius', 'Bond radius', 0.02, 0.6, 0.01, { unit: ' Å' }),
      { type: 'background' },
    ],
  },
  {
    title: 'Depth and focus', rows: [
      range('depthRange', 'Layer spread', 0, 1, 0.01),
      range('focus', 'Focus', 0, 1, 0.01, { hint: '0 = near layer sharp, 1 = far layer sharp' }),
      range('blur', 'Max blur', 0, 20, 0.5, { unit: ' px' }),
      range('fade', 'Fade', 0, 1, 0.01),
    ],
  },
  {
    title: 'Motion', rows: [
      select('mode', 'Mode', [['thermal', 'Thermal (by mass)'], ['manual', 'Manual']]),
      range('temperature', 'Temperature', 50, 1500, 10, { unit: ' K', when: (s) => !manual(s) }),
      range('speed', 'Speed', 0, 200, 1, { unit: ' px/s', when: manual }),
      range('speedSpread', 'Speed spread', 0, 1, 0.01, { when: manual }),
      range('spin', 'Spin', 0, 180, 1, { unit: '°/s', when: manual }),
      range('spinSpread', 'Spin spread', 0, 1, 0.01, { when: manual }),
      select('direction', 'Direction', [['random', 'Random'], ['shared', 'Shared']]),
      range('angle', 'Angle', -180, 180, 1, { unit: '°', when: (s) => s.direction === 'shared', hint: '90 = rising' }),
      range('angleSpread', 'Angle spread', 0, 180, 1, { unit: '°', when: (s) => s.direction === 'shared' }),
      range('wander', 'Wander', 0, 1, 0.01),
    ],
  },
  {
    title: 'Seed', rows: [{ type: 'seed' }, check('reshuffleOnLoad', 'New layout on every load')],
  },
  {
    title: 'Performance', rows: [
      select('fps', 'Frame rate', [[60, '60 fps'], [30, '30 fps']], { parse: Number }),
      range('dprCap', 'Pixel ratio cap', 0.5, 3, 0.25),
    ],
  },
];

/**
 * @param {{ settings: () => object, setSettings: (p: object) => void, elementsInScene: () => string[], shuffle: () => void }} app
 * @returns {{ sections: HTMLElement[], refresh: () => void }}
 */
export function buildSettingsSections(app) {
  const rows = []; // { el, def, set? }
  const S = () => app.settings();
  const put = (patch) => { app.setSettings(patch); refreshVisibility(); };

  function control(def) {
    const s = S();
    switch (def.type) {
      case 'range': return rangeRow({ ...def, value: s[def.key], onInput: (v) => put({ [def.key]: v }) });
      case 'select': return selectRow({ ...def, value: s[def.key], onChange: (v) => put({ [def.key]: def.parse ? def.parse(v) : v }) });
      case 'check': return checkRow({ ...def, checked: s[def.key], onChange: (v) => put({ [def.key]: v }) });
      case 'color': return colorRow({ ...def, value: s[def.key], onInput: (v) => put({ [def.key]: v }) });
      case 'bondColor': return bondColorRows(S, put);
      case 'background': return backgroundRows(S, put);
      case 'customColors': return customColorRows(S, put, app.elementsInScene);
      case 'seed': return seedRow(S, put, app.shuffle);
      default: throw new Error(`unknown control ${def.type}`);
    }
  }

  const sections = SETTINGS_GROUPS.map((g) => {
    const els = g.rows.map((def) => { const el = control(def); rows.push({ el, def }); return el; });
    return section(g.title, {}, ...els);
  });

  function refreshVisibility() {
    const s = S();
    for (const { el, def } of rows) el.hidden = def.when ? !def.when(s) : false;
  }
  function refresh() {
    const s = S();
    for (const { el, def } of rows) {
      if (def.key) el.set(s[def.key]);
      else el.set?.(s);
    }
    refreshVisibility();
  }
  refreshVisibility();
  return { sections, refresh };
}

function bondColorRows(S, put) {
  const split = checkRow({ label: 'Bonds take atom colours', checked: S().bondColor === 'split', onChange: (v) => { put({ bondColor: v ? 'split' : pick.querySelector('input').value }); sync(); } });
  const pick = colorRow({ label: 'Bond colour', value: S().bondColor === 'split' ? '#d9d7cf' : S().bondColor, onInput: (v) => put({ bondColor: v }) });
  const wrap = h('div', {}, split, pick);
  const sync = () => { pick.hidden = S().bondColor === 'split'; };
  wrap.set = (s) => { split.set(s.bondColor === 'split'); if (s.bondColor !== 'split') pick.set(s.bondColor); sync(); };
  sync();
  return wrap;
}

function backgroundRows(S, put) {
  const mode = selectRow({
    label: 'Background', options: [['solid', 'Solid colour'], ['transparent', 'Transparent']], value: S().background.mode,
    onChange: (v) => { put({ background: { mode: v, color: S().background.color } }); sync(); },
  });
  const pick = colorRow({ label: 'Colour', value: S().background.color, onInput: (v) => put({ background: { mode: 'solid', color: v } }) });
  const wrap = h('div', {}, mode, pick);
  const sync = () => { pick.hidden = S().background.mode !== 'solid'; document.body.classList.toggle('bg-transparent', S().background.mode === 'transparent'); };
  wrap.set = (s) => { mode.set(s.background.mode); pick.set(s.background.color); sync(); };
  sync();
  return wrap;
}

/** One colour picker per element present in the scene; missing ones fall back to Jmol. */
function customColorRows(S, put, elementsInScene) {
  const wrap = h('div.custom-colors', {});
  wrap.set = () => {
    const custom = S().customColors;
    wrap.replaceChildren(
      h('p.hint', {}, 'Elements in this scene. Unset elements keep their Jmol colour.'),
      ...elementsInScene().map((el) => colorRow({
        label: `${el} · ${getElement(el).name ?? el}`, value: custom[el] ?? getElement(el).color,
        onInput: (v) => put({ customColors: { ...S().customColors, [el]: v } }),
      })),
      button('Clear custom colours', () => { put({ customColors: {} }); wrap.set(); }, { kind: 'quiet' }),
    );
  };
  wrap.set();
  return wrap;
}

/** Seed is any 32-bit integer, so a number field (with Shuffle) rather than a slider. */
function seedRow(S, put, shuffle) {
  const id = uid('seed');
  const input = h('input.seed', { id, type: 'number', min: 0, max: 4294967295, step: 1, value: S().seed, inputMode: 'numeric' });
  input.addEventListener('change', () => { const v = Math.trunc(Number(input.value)); if (Number.isFinite(v) && v >= 0) put({ seed: v }); else input.value = S().seed; });
  const btn = button('Shuffle', () => { shuffle(); input.value = S().seed; }, { title: 'New random layout' });
  const wrap = h('div.row', {}, h('label', { htmlFor: id }, 'Seed'), input, btn);
  wrap.set = (st) => { input.value = st.seed; };
  return wrap;
}
