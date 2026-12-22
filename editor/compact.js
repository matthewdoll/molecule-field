// Compact mode (?compact=1): the preview, a preset picker, density / speed / blur, and a link to
// the full editor. Made to sit in an iframe; its state is kept apart from the full editor's.

import { createMoleculeField } from '../engine/v1/molecule-field.js';
import { h, rangeRow, selectRow } from './controls.js';
import { COMPACT_STORAGE_KEY, normaliseScene } from './state.js';
import { storage, loadPresets, loadPresetScene } from './storage.js';

const read = () => { try { return JSON.parse(storage.get(COMPACT_STORAGE_KEY)) ?? {}; } catch { return {}; } };

export async function startCompact({ stage, panel }) {
  const presets = await loadPresets();
  const saved = read();
  let preset = presets.find((p) => p.id === saved.preset) ?? presets[0];
  let scene = normaliseScene(await loadPresetScene(preset));
  const tweaks = saved.preset === preset.id ? saved.tweaks ?? {} : {};
  const field = createMoleculeField(stage, scene, { settings: tweaks });
  window.moleculeField = field;
  const save = () => storage.set(COMPACT_STORAGE_KEY, JSON.stringify({ preset: preset.id, tweaks }));

  const current = () => ({ ...scene.settings, ...tweaks });
  // Thermal scenes move with temperature; manual scenes with speed. One "Speed" slider drives whichever applies.
  const speedKey = () => (current().mode === 'manual' ? 'speed' : 'temperature');
  const speedSpec = () => (speedKey() === 'speed' ? { min: 0, max: 120, step: 1, unit: ' px/s' } : { min: 50, max: 1500, step: 10, unit: ' K' });

  const set = (key, v) => { tweaks[key] = v; field.setSettings({ [key]: v }); save(); };
  const density = rangeRow({ label: 'Density', min: 1, max: 60, step: 1, value: current().density, onInput: (v) => set('density', v) });
  const blur = rangeRow({ label: 'Blur', min: 0, max: 20, step: 0.5, unit: ' px', value: current().blur, onInput: (v) => set('blur', v) });
  const speedSlot = h('div');
  const buildSpeed = () => speedSlot.replaceChildren(rangeRow({ label: 'Speed', ...speedSpec(), value: current()[speedKey()], onInput: (v) => set(speedKey(), v) }));
  buildSpeed();

  const picker = selectRow({
    label: 'Preset', options: presets.map((p) => [p.id, p.name]), value: preset.id,
    onChange: async (id) => {
      preset = presets.find((p) => p.id === id);
      scene = normaliseScene(await loadPresetScene(preset));
      for (const k of Object.keys(tweaks)) delete tweaks[k];
      field.setScene(scene);
      density.set(current().density); blur.set(current().blur); buildSpeed();
      save();
    },
  });

  const inFrame = window.top !== window.self;
  const link = h('a.open-full', { href: './', target: inFrame ? '_blank' : null, rel: inFrame ? 'noopener' : null }, 'Open full editor ↗');
  panel.append(h('div.compact-controls', { role: 'group', 'aria-label': 'Background controls' }, picker, density, speedSlot, blur, link));
}
