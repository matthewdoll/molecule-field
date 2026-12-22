// Builds the editor's preset scenes (scenes/<id>.json and scenes/presets.json) from library/
// molecules and chem/dna.js. Re-run after the library is re-baked:  node scripts/build-presets.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { buildBDNA } from '../chem/dna.js';
import { validateScene } from '../engine/v1/settings.js';
import { helixEntry, moleculeEntry } from '../editor/state.js';

const root = new URL('../', import.meta.url);
const lib = async (id) => JSON.parse(await readFile(new URL(`library/${id}.json`, root), 'utf8'));

const PRESETS = [
  {
    id: 'stimulants', name: 'Morning stimulants', description: 'Caffeine and friends in Jmol colours on ink.',
    molecules: [['caffeine', 3], ['theobromine', 2], ['nicotine', 1], ['aspirin', 1]],
    settings: { density: 14 },
  },
  {
    id: 'neurotransmitters', name: 'Neurotransmitters', description: 'Dopamine, serotonin and adrenaline, tinted green on paper.',
    molecules: [['dopamine', 1], ['serotonin', 1], ['adrenaline', 1]],
    settings: { colorMode: 'tint', tint: '#1f5c4a', hydrogens: false, background: { mode: 'solid', color: '#fafaf8' }, bondColor: '#9a9a92', blur: 5, fade: 0.6, density: 16 },
  },
  {
    id: 'natural-products', name: 'Natural products', description: 'Alkaloids, steroids and paclitaxel drifting slowly.',
    molecules: [['strychnine', 1], ['morphine', 1], ['quinine', 1], ['cholesterol', 1], ['artemisinin', 1], ['paclitaxel', 0.4]],
    settings: { density: 9, temperature: 180, scale: 0.9, background: { mode: 'solid', color: '#13201b' }, blur: 8 },
  },
  {
    id: 'double-helix', name: 'Double helix', description: 'Endless B-DNA columns with sugars and ATP rising past.',
    molecules: [['glucose', 2], ['atp', 1]],
    helices: [{ sequence: 'GATTACAGCGCATGCAATCG', style: 'cartoon', motion: 'rise', count: 3 }],
    settings: { density: 7, mode: 'manual', direction: 'shared', angle: 90, angleSpread: 20, speed: 18, background: { mode: 'solid', color: '#0d1320' } },
  },
];

const index = [];
for (const p of PRESETS) {
  const molecules = [];
  for (const [id, abundance] of p.molecules) molecules.push(moleculeEntry({ ...(await lib(id)), abundance }));
  const helices = (p.helices ?? []).map((h, i) => helixEntry(buildBDNA(h.sequence), { id: `dna-${i + 1}`, ...h }));
  const scene = validateScene({ format: 'molecule-field/scene', version: 1, molecules, helices, settings: p.settings });
  await writeFile(new URL(`scenes/${p.id}.json`, root), JSON.stringify(scene));
  index.push({ id: p.id, name: p.name, description: p.description, file: `${p.id}.json` });
}
await writeFile(new URL('scenes/presets.json', root), `${JSON.stringify({ format: 'molecule-field/presets', version: 1, presets: index }, null, 2)}\n`);
console.log(`wrote ${index.length} presets`);
