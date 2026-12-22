// Final shape shared by every route into the pipeline (resolve, file import, library bake):
// positions centred on the geometric centroid and rounded to 3 dp, as the scene format requires.

import { isTransitionMetal } from '../engine/v1/elements.js';
import { parseStructure } from './parse.js';

const round3 = (x) => Math.round(x * 1000) / 1000 || 0; // `|| 0` turns -0 into 0

export function centreAndRound(positions) {
  const n = positions.length / 3;
  const c = [0, 0, 0];
  for (let i = 0; i < positions.length; i++) c[i % 3] += positions[i] / n;
  return Array.from(positions, (x, i) => round3(x - c[i % 3]));
}

/** @returns {{ name: string, source: {kind: string, ref: string}, elements: string[], positions: number[], bonds: number[][], warnings: string[] }} */
export function finalizeStructure({ name, source, elements, positions, bonds, warnings = [] }) {
  if (!elements.length || positions.length !== elements.length * 3) throw new Error('Structure has no atoms or mismatched coordinates');
  return { name, source, elements: [...elements], positions: centreAndRound(positions), bonds: bonds.map((b) => [...b]), warnings: [...warnings] };
}

export const hasTransitionMetal = (elements) => elements.some(isTransitionMetal);

/** A dropped or picked file, read locally, as a finished structure. */
export function importStructureFile(text, filename) {
  const parsed = parseStructure(text, filename);
  const base = filename.replace(/\.[^.]+$/, '');
  return finalizeStructure({
    name: parsed.name && !/^\d+$/.test(parsed.name) ? parsed.name : base || 'Imported molecule',
    source: { kind: 'file', ref: filename },
    elements: parsed.elements,
    positions: parsed.positions,
    bonds: parsed.bonds,
    warnings: parsed.warnings,
  });
}

/** Scene-file molecule entry (spec, "Scene file"), from a finished structure. */
export function toSceneMolecule(structure, { id, abundance = 1, size = 1 } = {}) {
  const { name, source, elements, positions, bonds } = structure;
  return { id: id ?? slugify(name), name, source, elements, positions, bonds, abundance, size };
}

export const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'molecule';
