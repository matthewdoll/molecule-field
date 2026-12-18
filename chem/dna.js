// buildBDNA(sequence): an ideal B-DNA double helix from the Arnott fiber nucleotide (dna-template.js).
//
// Layout, matching the scene file's helix entry:
// - axis +y; base pair k sits at y ≈ k·rise, starting from y = 0
// - strand 1 is `sequence`, running 5'->3' upward; strand 2 is its complement, 5'->3' downward
// - atomic: { elements, positions, bonds } (heavy atoms, every nucleotide keeps its 5' phosphate so
//   tiled copies join up); positions in Å, 3 dp, not centred
// - cartoon.strands[s]: P xyz for strand s, listed in base-pair order (ascending y) for both strands
// - cartoon.rungs[k]: [C1' strand 1 xyz, C1' strand 2 xyz, base on strand 1]
// Also returns `atoms` ({ strand, bp, name } per atom) for callers that need labels; it is not part of the scene.

import { UNIT, BACKBONE_BONDS, BASE_BONDS, GLYCOSIDIC_N, COMPLEMENT, RISE, TWIST } from './dna-template.js';

export const MAX_BASE_PAIRS = 200;

const r3 = (x) => Math.round(x * 1000) / 1000 || 0;

export function normalizeSequence(sequence) {
  const seq = String(sequence ?? '').replace(/\s+/g, '').toUpperCase();
  if (seq.length < 1 || seq.length > MAX_BASE_PAIRS) throw new RangeError(`A DNA sequence must be 1-${MAX_BASE_PAIRS} bases long (got ${seq.length})`);
  const bad = [...new Set(seq.replace(/[ACGT]/g, ''))];
  if (bad.length) throw new RangeError(`A DNA sequence may only contain A, C, G and T (found ${bad.join(', ')})`);
  return seq;
}

export function buildBDNA(sequence) {
  const seq = normalizeSequence(sequence);
  const n = seq.length;
  const elements = [];
  const positions = [];
  const bonds = [];
  const atoms = [];
  const index = new Map(); // `${strand}:${bp}:${name}` -> atom index

  // Strand 1 uses the dyad image of the unit (so it runs 5'->3' upward), strand 2 the unit itself.
  const place = (strand, bp, [name, r, phi, z]) => {
    const sign = strand === 0 ? -1 : 1;
    const a = ((sign * phi + bp * TWIST) * Math.PI) / 180;
    index.set(`${strand}:${bp}:${name}`, elements.length);
    atoms.push({ strand, bp, name });
    elements.push(name[0]);
    positions.push(r3(r * Math.cos(a)), r3(sign * z + bp * RISE), r3(-r * Math.sin(a)));
  };
  const at = (strand, bp, name) => index.get(`${strand}:${bp}:${name}`);
  const bond = (strand, bp, [a, b, order]) => bonds.push([at(strand, bp, a), at(strand, bp, b), order]);

  for (let bp = 0; bp < n; bp++) {
    for (const [strand, base] of [[0, seq[bp]], [1, COMPLEMENT[seq[bp]]]]) {
      for (const row of UNIT.backbone) place(strand, bp, row);
      for (const row of UNIT[base]) place(strand, bp, row);
      for (const b of BACKBONE_BONDS) bond(strand, bp, b);
      for (const b of BASE_BONDS[base]) bond(strand, bp, b);
      bonds.push([at(strand, bp, "C1'"), at(strand, bp, GLYCOSIDIC_N[base]), 1]);
    }
  }
  for (let bp = 0; bp + 1 < n; bp++) {
    bonds.push([at(0, bp, "O3'"), at(0, bp + 1, 'P'), 1]); // strand 1: 5'->3' upward
    bonds.push([at(1, bp + 1, "O3'"), at(1, bp, 'P'), 1]); // strand 2: 5'->3' downward
  }

  const xyz = (i) => positions.slice(3 * i, 3 * i + 3);
  const strands = [0, 1].map((s) => Array.from({ length: n }, (_, bp) => xyz(at(s, bp, 'P'))).flat());
  const rungs = Array.from({ length: n }, (_, bp) => [...xyz(at(0, bp, "C1'")), ...xyz(at(1, bp, "C1'")), seq[bp]]);

  return {
    sequence: seq,
    rise: RISE,
    twist: TWIST,
    atomic: { elements, positions, bonds: bonds.map(([i, j, o]) => (i < j ? [i, j, o] : [j, i, o])) },
    cartoon: { strands, rungs },
    atoms,
  };
}
