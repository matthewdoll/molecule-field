#!/usr/bin/env node
// Bakes the curated molecule library into library/: one scene-format molecule JSON per entry,
// library/index.json, and library/bake-log.json recording every outcome, failures included.
// Nothing is ever substituted: an entry that cannot be fetched or generated is logged and left out.
//
//   node scripts/bake-library.mjs            # all entries
//   node scripts/bake-library.mjs heme atp   # only these ids (index.json is merged, not replaced)

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolveQuery } from '../chem/resolve.js';
import { parseStructure } from '../chem/parse.js';
import { finalizeStructure, toSceneMolecule } from '../chem/structure.js';

const LIBRARY = new URL('../library/', import.meta.url);

// query: resolved through the normal pipeline. ccd: taken from the PDB Chemical Component Dictionary.
const ENTRIES = [
  ['caffeine', 'Caffeine', 'small', { query: 'caffeine' }],
  ['theobromine', 'Theobromine', 'small', { query: 'theobromine' }],
  ['aspirin', 'Aspirin', 'small', { query: 'aspirin' }],
  ['paracetamol', 'Paracetamol', 'small', { query: 'paracetamol' }],
  ['ibuprofen', 'Ibuprofen', 'small', { query: 'ibuprofen' }],
  ['nicotine', 'Nicotine', 'small', { query: 'nicotine' }],
  ['menthol', 'Menthol', 'small', { query: 'menthol' }],
  ['vanillin', 'Vanillin', 'small', { query: 'vanillin' }],
  ['capsaicin', 'Capsaicin', 'small', { query: 'capsaicin' }],
  ['dopamine', 'Dopamine', 'small', { query: 'dopamine' }],
  ['serotonin', 'Serotonin', 'small', { query: 'serotonin' }],
  ['adrenaline', 'Adrenaline', 'small', { query: 'adrenaline' }],
  ['glucose', 'Glucose', 'small', { query: 'glucose' }],
  ['ascorbic-acid', 'Ascorbic acid', 'small', { query: 'ascorbic acid' }],
  ['cholesterol', 'Cholesterol', 'medium', { query: 'cholesterol' }],
  ['testosterone', 'Testosterone', 'medium', { query: 'testosterone' }],
  ['estradiol', 'Estradiol', 'medium', { query: 'estradiol' }],
  ['morphine', 'Morphine', 'medium', { query: 'morphine' }],
  ['quinine', 'Quinine', 'medium', { query: 'quinine' }],
  ['strychnine', 'Strychnine', 'medium', { query: 'strychnine' }],
  ['penicillin-g', 'Penicillin G', 'medium', { query: 'penicillin G' }],
  ['artemisinin', 'Artemisinin', 'medium', { query: 'artemisinin' }],
  ['beta-carotene', 'β-Carotene', 'medium', { query: 'beta-carotene' }],
  ['paclitaxel', 'Paclitaxel', 'large', { query: 'paclitaxel' }],
  ['erythromycin', 'Erythromycin', 'large', { query: 'erythromycin' }],
  ['vancomycin', 'Vancomycin', 'large', { query: 'vancomycin' }],
  ['heme', 'Heme', 'large', { ccd: 'HEM' }],
  ['chlorophyll-a', 'Chlorophyll a', 'large', { ccd: 'CLA' }],
  ['cyanocobalamin', 'Cyanocobalamin (B12)', 'large', { ccd: 'CNC' }],
  ['c60', 'Buckminsterfullerene (C60)', 'large', { ccd: '60C' }],
  ['atp', 'ATP', 'large', { query: 'adenosine triphosphate' }],
];

/** Rejects geometry that is not a real 3D structure (missing CCD ideal coordinates come out as zeros). */
function checkGeometry(s) {
  const p = s.positions;
  const n = s.elements.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = Math.hypot(p[3 * i] - p[3 * j], p[3 * i + 1] - p[3 * j + 1], p[3 * i + 2] - p[3 * j + 2]);
      if (d < 0.5) throw new Error(`atoms ${i} and ${j} are ${d.toFixed(2)} Å apart: not a usable 3D structure`);
    }
  }
  if (!s.bonds.length && n > 1) throw new Error('no bonds');
}

async function bakeCcd(id) {
  const url = `https://files.rcsb.org/ligands/download/${id}_ideal.sdf`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return finalizeStructure({ ...parseStructure(await res.text(), `${id}.sdf`), source: { kind: 'pdb-ccd', ref: id } });
}

async function bakeOne([id, name, group, how]) {
  const started = performance.now();
  const structure = how.ccd ? await bakeCcd(how.ccd) : await resolveQuery(how.query, { signal: AbortSignal.timeout(180_000) });
  checkGeometry(structure);
  const molecule = toSceneMolecule({ ...structure, name }, { id });
  await writeFile(new URL(`${id}.json`, LIBRARY), JSON.stringify(molecule) + '\n');
  return {
    id, name, group, ok: true, source: structure.source, file: `${id}.json`,
    atoms: structure.elements.length,
    heavyAtoms: structure.elements.filter((e) => e !== 'H').length,
    warnings: structure.warnings,
    seconds: Math.round((performance.now() - started) / 100) / 10,
  };
}

const wanted = new Set(process.argv.slice(2));
const entries = ENTRIES.filter(([id]) => !wanted.size || wanted.has(id));
await mkdir(LIBRARY, { recursive: true });

const readJson = async (name, fallback) => {
  try { return JSON.parse(await readFile(new URL(name, LIBRARY), 'utf8')); } catch { return fallback; }
};
const previousLog = wanted.size ? (await readJson('bake-log.json', { entries: [] })).entries : [];
const log = new Map(previousLog.map((e) => [e.id, e]));

for (const entry of entries) {
  process.stdout.write(`${entry[0].padEnd(16)} `);
  try {
    const result = await bakeOne(entry);
    log.set(result.id, { ...result, bakedAt: new Date().toISOString() });
    console.log(`${result.source.kind} ${result.source.ref}  ${result.atoms} atoms  ${result.seconds} s`);
  } catch (e) {
    log.set(entry[0], { id: entry[0], name: entry[1], group: entry[2], ok: false, query: entry[3], reason: e.message, bakedAt: new Date().toISOString() });
    console.log(`FAILED: ${e.message}`);
  }
}

const order = ENTRIES.map(([id]) => id);
const all = [...log.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
await writeFile(new URL('bake-log.json', LIBRARY), JSON.stringify({ entries: all }, null, 2) + '\n');
const index = all.filter((e) => e.ok).map(({ id, name, group, source, atoms, heavyAtoms, file }) => ({ id, name, group, source, atoms, heavyAtoms, file }));
await writeFile(new URL('index.json', LIBRARY), JSON.stringify({ format: 'molecule-field/library', version: 1, molecules: index }, null, 2) + '\n');
const failed = all.filter((e) => !e.ok);
console.log(`\n${index.length} baked, ${failed.length} failed${failed.length ? ': ' + failed.map((f) => f.id).join(', ') : ''}`);
