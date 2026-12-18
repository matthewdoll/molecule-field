import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseStructure } from '../chem/parse.js';
import { inferBonds } from '../chem/bonds.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

const formula = (elements) => {
  const counts = {};
  for (const e of elements) counts[e] = (counts[e] ?? 0) + 1;
  return Object.keys(counts).sort().map((e) => `${e}${counts[e]}`).join('');
};
const bondKey = ([i, j]) => (i < j ? `${i}-${j}` : `${j}-${i}`);
const bondSet = (bonds) => new Set(bonds.map(bondKey));

test('SDF V2000: caffeine reads as C8H10N4O2 with its 25 bonds and 4 double bonds', () => {
  // When the fixed-column V2000 reader slips a column, elements or bond orders come out wrong.
  const s = parseStructure(fixture('caffeine.sdf'), 'caffeine.sdf');
  assert.equal(formula(s.elements), 'C8H10N4O2');
  assert.equal(s.bonds.length, 25);
  assert.equal(s.bonds.filter((b) => b[2] === 2).length, 4);
  assert.equal(s.name, '2519');
  assert.deepEqual(s.positions.slice(0, 3), [0.47, 2.5688, 0.0006]);
});

test('SDF V3000 gives the same molecule as V2000', () => {
  // When the V3000 reader mis-tokenises atom or bond lines, imported V3000 files show the wrong molecule.
  const v2 = parseStructure(fixture('caffeine.sdf'), 'caffeine.sdf');
  const v3 = parseStructure(fixture('caffeine-v3000.mol'), 'caffeine.mol');
  assert.deepEqual(v3.elements, v2.elements);
  assert.deepEqual(v3.bonds, v2.bonds);
  v3.positions.forEach((x, k) => assert.ok(Math.abs(x - v2.positions[k]) < 1e-3, `coordinate ${k}`));
});

test('PDB: HETATM records and CONECT bonds are read, with duplicate CONECT pairs merged', () => {
  // When CONECT pairs are double-counted (each bond is listed from both ends), the engine draws doubled bonds.
  const s = parseStructure(fixture('biotin-1stp.pdb'), 'biotin.pdb');
  assert.equal(formula(s.elements), 'C10N2O3S1');
  assert.equal(s.bonds.length, 17);
  assert.equal(s.warnings.length, 0);
});

test('format is detected from content when the file name gives no hint', () => {
  // When a dropped file has no or a wrong extension, the user still gets their molecule rather than a parse error.
  assert.equal(parseStructure(fixture('caffeine.xyz'), 'paste.txt').elements.length, 24);
  assert.equal(parseStructure(fixture('caffeine.sdf'), '').bonds.length, 25);
  assert.equal(parseStructure(fixture('biotin-1stp.pdb')).elements.length, 16);
});

for (const [label, file] of [
  ['caffeine (PubChem SDF)', 'caffeine.sdf'],
  ['heme with Fe (PDB CCD SDF)', 'HEM_ideal.sdf'],
  ['biotin (crystal structure PDB)', 'biotin-1stp.pdb'],
]) {
  test(`bond perception reproduces the file's own bonds: ${label}`, () => {
    // When the covalent-radius tolerance or the element table is wrong, bond-less imports (XYZ, PDB without CONECT) show missing or phantom bonds.
    const s = parseStructure(fixture(file), file);
    const inferred = inferBonds(s.elements, s.positions);
    assert.deepEqual([...bondSet(inferred)].sort(), [...bondSet(s.bonds)].sort());
  });
}

test('XYZ has no bonds of its own, so the parser infers them', () => {
  // When an XYZ import skips perception, the molecule renders as loose atoms.
  const xyz = parseStructure(fixture('caffeine.xyz'), 'caffeine.xyz');
  const sdf = parseStructure(fixture('caffeine.sdf'), 'caffeine.sdf');
  assert.deepEqual([...bondSet(xyz.bonds)].sort(), [...bondSet(sdf.bonds)].sort());
  assert.ok(xyz.bonds.every((b) => b[2] === 1));
  assert.ok(xyz.warnings.some((w) => /inferred/i.test(w)));
});

test('PDB without CONECT records falls back to inferred bonds', () => {
  // When a PDB has no CONECT section (common for small-molecule exports), it must still get bonds.
  const noConect = fixture('biotin-1stp.pdb').split('\n').filter((l) => !l.startsWith('CONECT')).join('\n');
  assert.equal(parseStructure(noConect, 'x.pdb').bonds.length, 17);
});

test('parse errors name the offending line', () => {
  // When a user drops a broken file, the message must point at the line to fix.
  const lines = fixture('caffeine.xyz').split('\n');
  lines[4] = 'C  1.0  banana  0.0';
  assert.throws(() => parseStructure(lines.join('\n'), 'bad.xyz'), /line 5\b/i);

  const sdf = fixture('caffeine.sdf').split('\n');
  sdf[3] = ' 99 25  0     0  0  0  0  0  0999 V2000';
  assert.throws(() => parseStructure(sdf.join('\n'), 'bad.sdf'), /line \d+/i);

  assert.throws(() => parseStructure('hello world', 'notes.txt'), /format/i);
});
