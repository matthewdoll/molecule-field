// Molecules section: search (name / IUPAC / SMILES), file import, the curated library and the
// chosen list with abundance and size.

import { h, section, rangeRow, button, status } from './controls.js';
import { moleculeEntry, uniqueId } from './state.js';
import { importStructureFile, slugify } from '../chem/structure.js';

const OCL_URL = new URL('https://unpkg.com/openchemlib@9.26.0/dist/openchemlib.js');
const FILE_TYPES = '.xyz,.sdf,.mol,.pdb';

const SOURCE_LABEL = {
  pubchem: (ref) => `PubChem CID ${ref}`,
  'pdb-ccd': (ref) => `PDB Chemical Component ${ref}`,
  generated: () => 'Generated in your browser (OpenChemLib, MMFF94s)',
  file: (ref) => `File ${ref}`,
};
export const sourceLabel = (src) => (SOURCE_LABEL[src?.kind] ?? (() => src?.kind ?? 'unknown'))(src?.ref);

/**
 * @param {{ molecules: () => object[], setMolecules: (list: object[]) => void }} app
 */
export function buildMoleculesSection(app) {
  const list = h('ul.chosen', { 'aria-label': 'Molecules in the scene' });
  const libraryGrid = h('div.library', { role: 'group', 'aria-label': 'Library' });
  let libraryIndex = [];

  const add = (structure, extra = {}) => {
    const taken = app.molecules().map((m) => m.id);
    const id = uniqueId(extra.id ?? slugify(structure.name), taken);
    app.setMolecules([...app.molecules(), moleculeEntry(structure, { id, ...extra })]);
    refresh();
  };
  const remove = (id) => { app.setMolecules(app.molecules().filter((m) => m.id !== id)); refresh(); };
  const patch = (id, p) => app.setMolecules(app.molecules().map((m) => (m.id === id ? { ...m, ...p } : m)));

  // ---- search ------------------------------------------------------------------------
  const query = h('input', { id: 'search-input', type: 'search', placeholder: 'caffeine, an IUPAC name or SMILES', autocomplete: 'off', spellcheck: false });
  const go = button('Add', null, { kind: 'primary', type: 'submit' });
  const cancel = button('Cancel', () => controller?.abort(), { kind: 'quiet' });
  cancel.hidden = true;
  const searchStatus = status();
  const warnings = h('ul.warnings', { 'aria-live': 'polite' });
  let controller = null;

  const form = h('form.search', {
    role: 'search',
    onsubmit: async (e) => {
      e.preventDefault();
      const text = query.value.trim();
      if (!text || controller) return;
      controller = new AbortController();
      go.disabled = true; cancel.hidden = false; warnings.replaceChildren();
      searchStatus.className = 'status busy';
      const started = performance.now();
      let head = 'Starting…', detail = '';
      const show = () => { searchStatus.textContent = `${head}${detail ? ` ${detail}` : ''} (${Math.round((performance.now() - started) / 1000)} s)`; };
      const ticker = setInterval(show, 1000);
      show();
      try {
        const { resolveQuery } = await import('../chem/resolve.js');
        const { generateInWorker } = await import('../chem/generate-client.js');
        const s = await resolveQuery(text, {
          signal: controller.signal,
          onProgress: (p) => { if (p.stage !== 'generate' || p.message.startsWith('Generating')) head = p.message; detail = head === p.message ? '' : p.message; show(); },
          generate: (smiles, opts) => generateInWorker(smiles, { ...opts, oclUrl: OCL_URL.href }),
        });
        add(s);
        searchStatus.className = 'status ok';
        searchStatus.textContent = `Added ${s.name} · ${sourceLabel(s.source)} · ${s.elements.length} atoms`;
        warnings.replaceChildren(...s.warnings.map((w) => h('li', {}, w)));
        query.value = '';
      } catch (err) {
        const cancelled = err?.name === 'AbortError' || controller.signal.aborted;
        searchStatus.className = cancelled ? 'status' : 'status error';
        searchStatus.textContent = cancelled ? 'Cancelled.' : err.message;
      } finally {
        clearInterval(ticker);
        controller = null; go.disabled = false; cancel.hidden = true;
      }
    },
  },
  h('label', { htmlFor: 'search-input' }, 'Find a molecule'),
  h('div.search-line', {}, query, go, cancel), searchStatus, warnings);

  // ---- files -------------------------------------------------------------------------
  const fileInput = h('input', { id: 'file-input', type: 'file', accept: FILE_TYPES, multiple: true, class: 'visually-hidden' });
  const fileStatus = status();
  async function importFiles(files) {
    const notes = [];
    for (const file of files) {
      try {
        const s = importStructureFile(await file.text(), file.name);
        add(s);
        notes.push(h('li.ok', {}, `${file.name}: added ${s.name}, ${s.elements.length} atoms`), ...s.warnings.map((w) => h('li', {}, w)));
      } catch (err) {
        notes.push(h('li.error', {}, `${file.name}: ${err.message}`));
      }
    }
    fileStatus.replaceChildren(h('ul.warnings', {}, notes));
  }
  fileInput.addEventListener('change', () => { importFiles([...fileInput.files]); fileInput.value = ''; });
  const drop = h('div.dropzone', {},
    h('label.button', { htmlFor: 'file-input' }, 'Choose a file'),
    h('span.hint', {}, ' or drop .xyz, .sdf, .mol or .pdb anywhere'), fileInput, fileStatus);

  // ---- library -----------------------------------------------------------------------
  async function loadLibrary() {
    try {
      libraryIndex = (await (await fetch('library/index.json')).json()).molecules;
    } catch (err) {
      libraryGrid.replaceChildren(h('p.status.error', {}, `Could not load the library: ${err.message}`));
      return;
    }
    const groups = [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']];
    libraryGrid.replaceChildren(...groups.map(([g, title]) => h('div.lib-group', {},
      h('h4', {}, title),
      h('div.chips', {}, libraryIndex.filter((m) => m.group === g).map((m) => h('button.chip', {
        type: 'button', dataset: { id: m.id }, 'aria-pressed': 'false', title: `${m.heavyAtoms} heavy atoms · ${sourceLabel(m.source)}`,
        onclick: () => toggleLibrary(m),
      }, m.name))))));
    refresh();
  }
  async function toggleLibrary(m) {
    if (app.molecules().some((x) => x.id === m.id)) return remove(m.id);
    const data = await (await fetch(`library/${m.file}`)).json();
    add(data, { id: m.id });
  }

  // ---- chosen list -------------------------------------------------------------------
  function refresh() {
    const mols = app.molecules();
    const ids = new Set(mols.map((m) => m.id));
    for (const chip of libraryGrid.querySelectorAll('.chip')) chip.setAttribute('aria-pressed', String(ids.has(chip.dataset.id)));
    if (!mols.length) { list.replaceChildren(h('li.empty', {}, 'No molecules yet. Pick from the library or search.')); return; }
    list.replaceChildren(...mols.map((m) => h('li', {},
      h('div.chosen-head', {},
        h('span.name', {}, m.name),
        h('span.meta', {}, `${m.elements.length} atoms · ${sourceLabel(m.source)}`),
        button('Remove', () => remove(m.id), { kind: 'quiet', title: `Remove ${m.name}` })),
      rangeRow({ label: 'Abundance', min: 0, max: 5, step: 0.1, value: m.abundance ?? 1, onInput: (v) => patch(m.id, { abundance: v }) }),
      rangeRow({ label: 'Size', min: 0.2, max: 4, step: 0.05, value: m.size ?? 1, unit: '×', onInput: (v) => patch(m.id, { size: v }) }),
    )));
  }

  loadLibrary();
  refresh();
  const el = section('Molecules', { open: true, id: 'molecules-section' },
    form, drop, h('h4.sub', {}, 'In the scene'), list, h('h4.sub', {}, 'Library'), libraryGrid);
  return { section: el, refresh, importFiles };
}
