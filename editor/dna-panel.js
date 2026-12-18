// DNA section: build a B-DNA helix from a typed sequence; list helices with style, motion, count;
// plus the helix settings (spin, rise speed, scale).

import { h, section, rangeRow, selectRow, button, status } from './controls.js';
import { helixEntry, uniqueId } from './state.js';
import { buildBDNA, normalizeSequence } from '../chem/dna.js';

/**
 * @param {{ helices: () => object[], setHelices: (list: object[]) => void, settings: () => object, setSettings: (p: object) => void }} app
 */
export function buildDnaSection(app) {
  const seq = h('input', { id: 'dna-seq', type: 'text', value: 'GATTACAGCGCATGCAATCG', spellcheck: false, autocomplete: 'off' });
  const msg = status();
  const list = h('ul.chosen', { 'aria-label': 'Helices in the scene' });

  const form = h('form.search', {
    onsubmit: (e) => {
      e.preventDefault();
      try {
        const sequence = normalizeSequence(seq.value);
        const id = uniqueId('dna', app.helices().map((x) => x.id));
        app.setHelices([...app.helices(), helixEntry(buildBDNA(sequence), { id, style: 'cartoon', motion: 'spin', count: 1 })]);
        msg.className = 'status ok';
        msg.textContent = `Added a ${sequence.length} bp helix.${sequence.length % 10 ? ' Lengths that are a multiple of 10 tile seamlessly in rise mode.' : ''}`;
        refresh();
      } catch (err) {
        msg.className = 'status error';
        msg.textContent = err.message;
      }
    },
  },
  h('label', { htmlFor: 'dna-seq' }, 'Sequence (strand 1, 5′→3′)'),
  h('div.search-line', {}, seq, button('Add helix', null, { kind: 'primary', type: 'submit' })), msg);

  const patch = (id, p) => { app.setHelices(app.helices().map((x) => (x.id === id ? { ...x, ...p } : x))); };

  function refresh() {
    const hs = app.helices();
    if (!hs.length) { list.replaceChildren(h('li.empty', {}, 'No helices.')); return; }
    list.replaceChildren(...hs.map((x) => h('li', {},
      h('div.chosen-head', {},
        h('span.name.mono', {}, x.sequence.length > 18 ? `${x.sequence.slice(0, 18)}…` : x.sequence),
        h('span.meta', {}, `${x.sequence.length} bp`),
        button('Remove', () => { app.setHelices(app.helices().filter((y) => y.id !== x.id)); refresh(); }, { kind: 'quiet', title: `Remove helix ${x.id}` })),
      selectRow({ label: 'Style', options: [['cartoon', 'Cartoon'], ['atomic', 'Ball and stick']], value: x.style, onChange: (v) => patch(x.id, { style: v }) }),
      selectRow({ label: 'Motion', options: [['spin', 'Spin in place'], ['rise', 'Rise endlessly']], value: x.motion, onChange: (v) => patch(x.id, { motion: v }) }),
      rangeRow({ label: 'Count', min: 0, max: 8, step: 1, value: x.count ?? 1, onInput: (v) => patch(x.id, { count: v }) }),
    )));
  }

  const S = app.settings;
  const tuning = [
    rangeRow({ label: 'Spin', min: -180, max: 180, step: 1, unit: '°/s', value: S().helixSpin, onInput: (v) => app.setSettings({ helixSpin: v }) }),
    rangeRow({ label: 'Rise speed', min: -200, max: 200, step: 1, unit: ' px/s', value: S().helixRiseSpeed, onInput: (v) => app.setSettings({ helixRiseSpeed: v }) }),
    rangeRow({ label: 'Helix scale', min: 0.2, max: 4, step: 0.05, value: S().helixScale, onInput: (v) => app.setSettings({ helixScale: v }) }),
  ];
  const keys = ['helixSpin', 'helixRiseSpeed', 'helixScale'];
  refresh();
  return {
    section: section('DNA', { id: 'dna-section' }, form, list, h('h4.sub', {}, 'All helices'), ...tuning),
    refresh: () => { refresh(); tuning.forEach((r, i) => r.set(S()[keys[i]])); },
  };
}
