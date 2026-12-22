// The full editor: live preview filling the page, collapsible control panel on the right.

import { createMoleculeField } from '../engine/v1/molecule-field.js';
import { resolveSettings } from '../engine/v1/settings.js';
import { h, section, selectRow, perFrame } from './controls.js';
import { STORAGE_KEY, serializeState, restoreState, normaliseScene, emptyScene } from './state.js';
import { storage, loadPresets, loadPresetScene } from './storage.js';
import { buildSettingsSections } from './settings-panel.js';
import { buildMoleculesSection } from './molecules-panel.js';
import { buildDnaSection } from './dna-panel.js';
import { buildExportSection } from './export-panel.js';

const quiet = { warn: () => {} };

export async function startEditor({ stage, panel, toggle }) {
  const presets = await loadPresets().catch(() => []);
  const fromPreset = async (p) => normaliseScene(await loadPresetScene(p));
  let state = restoreState(storage.get(STORAGE_KEY));
  if (!state) state = { scene: presets.length ? await fromPreset(presets[0]) : emptyScene(), ui: {} };
  const ui = state.ui;

  // ---- persistence -------------------------------------------------------------------
  let saveTimer = 0;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => storage.set(STORAGE_KEY, serializeState(state)), 250);
  };
  addEventListener('pagehide', () => { clearTimeout(saveTimer); storage.set(STORAGE_KEY, serializeState(state)); });

  // ---- engine ------------------------------------------------------------------------
  let field = createMoleculeField(stage, state.scene);
  window.moleculeField = field; // console access
  if (!field.webgl) stage.append(h('p.no-webgl', {}, 'WebGL is unavailable in this browser, so the preview cannot be drawn. Exports still work.'));
  const pushScene = perFrame(() => { field.setScene(state.scene); exportPanel?.refresh(); });

  const app = {
    ui,
    field: () => field,
    scene: () => state.scene,
    settings: () => state.scene.settings,
    setSettings(partial) {
      state.scene.settings = resolveSettings(partial, { base: state.scene.settings, ...quiet });
      field.setSettings(partial);
      save(); exportPanel?.refresh();
    },
    molecules: () => state.scene.molecules,
    setMolecules(list) { state.scene = { ...state.scene, molecules: list }; pushScene(); save(); settingsUi.refresh(); },
    helices: () => state.scene.helices,
    setHelices(list) { state.scene = { ...state.scene, helices: list }; pushScene(); save(); },
    elementsInScene: () => [...new Set(state.scene.molecules.flatMap((m) => m.elements))].sort(),
    shuffle() {
      field.shuffle();
      const seed = field.settings?.seed ?? ((Math.random() * 2 ** 32) >>> 0);
      state.scene.settings = { ...state.scene.settings, seed };
      save(); exportPanel?.refresh();
    },
    replaceScene(scene) {
      state.scene = normaliseScene(scene);
      field.setScene(state.scene);
      save(); refreshAll();
    },
    importScene(scene) { app.replaceScene(scene); },
    async reset() {
      storage.remove(STORAGE_KEY);
      app.replaceScene(presets.length ? await fromPreset(presets[0]) : emptyScene());
    },
    saveUi: save,
  };

  // ---- panel -------------------------------------------------------------------------
  const presetRow = selectRow({
    label: 'Start from a preset', options: [['', 'Choose…'], ...presets.map((p) => [p.id, p.name])], value: '',
    onChange: async (id) => {
      const p = presets.find((x) => x.id === id);
      if (p && confirm(`Replace the current scene with “${p.name}”?`)) app.replaceScene(await fromPreset(p));
      presetRow.set('');
    },
  });
  const molecules = buildMoleculesSection(app);
  const dna = buildDnaSection(app);
  const settingsUi = buildSettingsSections(app);
  const exportPanel = buildExportSection(app);
  function refreshAll() { molecules.refresh(); dna.refresh(); settingsUi.refresh(); exportPanel.refresh(); }

  panel.append(
    h('header.panel-head', {},
      h('h1', {}, 'molecule-field'),
      h('p.lede', {}, 'Floating ball-and-stick molecules for backgrounds and wallpapers.')),
    section('Presets', { open: false }, presetRow),
    molecules.section, dna.section, ...settingsUi.sections, exportPanel.section,
    h('footer.panel-foot', {}, 'Structures from PubChem, OPSIN and the PDB Chemical Component Dictionary. Files you import stay on your computer.'),
  );

  // Remember which sections are open.
  ui.open ??= ['molecules-section'];
  panel.querySelectorAll('details.section').forEach((d, i) => {
    d.id ||= `section-${i}`;
    d.open = ui.open.includes(d.id);
    d.addEventListener('toggle', () => {
      ui.open = [...panel.querySelectorAll('details.section[open]')].map((x) => x.id);
      save();
    });
  });

  // ---- panel toggle ------------------------------------------------------------------
  const setPanel = (open) => {
    ui.panelOpen = open;
    document.body.classList.toggle('panel-closed', !open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.querySelector('.label').textContent = open ? 'Hide controls' : 'Controls';
    panel.inert = !open;
    save();
  };
  toggle.addEventListener('click', () => setPanel(!ui.panelOpen));
  setPanel(ui.panelOpen ?? true);

  // ---- drag and drop anywhere --------------------------------------------------------
  const isFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  addEventListener('dragover', (e) => { if (isFiles(e)) { e.preventDefault(); document.body.classList.add('dragging'); } });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
  addEventListener('drop', (e) => {
    if (!isFiles(e)) return;
    e.preventDefault();
    document.body.classList.remove('dragging');
    const files = [...e.dataTransfer.files];
    const scenes = files.filter((f) => /\.json$/i.test(f.name));
    const structures = files.filter((f) => !/\.json$/i.test(f.name));
    if (structures.length) { setPanel(true); molecules.section.open = true; molecules.importFiles(structures); }
    for (const f of scenes) f.text().then((t) => app.importScene(JSON.parse(t))).catch((err) => alert(`${f.name}: ${err.message}`));
  });

  return app;
}
