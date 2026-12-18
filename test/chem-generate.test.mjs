import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from 'openchemlib';
import { generate3D } from '../chem/generate.js';

const OCL = m.default ?? m;
OCL.Resources.registerFromNodejs();

test('generated caffeine has explicit hydrogens and chemically sensible bond lengths', () => {
  // When the OCL conformer or MMFF call sequence breaks (resources missing, minimise not applied, H not added),
  // generated molecules come out flat, unbonded or with stretched bonds.
  const s = generate3D(OCL, 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C');
  assert.equal(s.elements.length, 24);
  assert.equal(s.elements.filter((e) => e === 'H').length, 10);
  const p = s.positions;
  const d = (i, j) => Math.hypot(p[3 * i] - p[3 * j], p[3 * i + 1] - p[3 * j + 1], p[3 * i + 2] - p[3 * j + 2]);
  for (const [i, j] of s.bonds) {
    const pair = [s.elements[i], s.elements[j]].sort().join('');
    const [lo, hi] = pair.includes('H') ? [0.95, 1.15] : [1.15, 1.55];
    assert.ok(d(i, j) > lo && d(i, j) < hi, `${pair} bond ${d(i, j).toFixed(3)} Å`);
  }
  const zs = p.filter((_, k) => k % 3 === 2);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 0.5, 'methyl hydrogens leave the ring plane, so the structure is 3D');
});
