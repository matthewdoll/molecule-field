import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBDNA } from '../chem/dna.js';

// Acceptance list from the spec ("DNA"): right-handed; 10 bp per turn; O3'(i)-P(i+1) 1.4-1.9 Å;
// Watson-Crick partners facing each other across the axis. Oracles are computed from the output geometry.

const SEQ = 'GATTACAGATTACAGCGC'; // 18 bp, all four bases
const dna = buildBDNA(SEQ);
const { elements, positions, bonds } = dna.atomic;
const { atoms } = dna;
const xyz = (i) => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const find = (strand, bp, name) => atoms.findIndex((a) => a.strand === strand && a.bp === bp && a.name === name);
const angleY = (p) => Math.atan2(-p[2], p[0]); // azimuth about +y (right-hand rule)

test('the helix is right-handed: each strand turns positively about +y as it rises', () => {
  // When an axis or sign is flipped, the engine shows left-handed (Z-like) DNA, which reads as wrong to any chemist.
  for (const strand of [0, 1]) {
    for (let k = 0; k + 1 < SEQ.length; k++) {
      const a = xyz(find(strand, k, 'P'));
      const b = xyz(find(strand, k + 1, 'P'));
      const cross = a[2] * b[0] - a[0] * b[2]; // (a x b) . y
      assert.ok(b[1] > a[1] && cross > 0, `strand ${strand} step ${k}`);
    }
  }
});

test('ten base pairs make one full turn', () => {
  // When twist is wrong, the "rise" mode column shows a visible seam every period.
  let total = 0;
  for (let k = 0; k < 10; k++) {
    let d = angleY(xyz(find(0, k + 1, "C1'"))) - angleY(xyz(find(0, k, "C1'")));
    d = ((d + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    total += d;
  }
  assert.ok(Math.abs(total - 2 * Math.PI) < 1e-6, `${(total * 180) / Math.PI}°`);
  const rise = xyz(find(0, 10, "C1'"))[1] - xyz(find(0, 0, "C1'"))[1];
  assert.ok(Math.abs(rise - 33.8) < 0.01);
});

test("backbone O3'(i)-P(i+1) distances are 1.4-1.9 Å on both strands, and that bond is in the bond list", () => {
  // When strand direction is wrong, phosphates float off the sugars and the backbone renders broken.
  const bondSet = new Set(bonds.map(([i, j]) => `${Math.min(i, j)}-${Math.max(i, j)}`));
  for (let k = 0; k + 1 < SEQ.length; k++) {
    // strand 0 runs 5'->3' upward; strand 1 runs 5'->3' downward
    for (const [o3, p] of [[find(0, k, "O3'"), find(0, k + 1, 'P')], [find(1, k + 1, "O3'"), find(1, k, 'P')]]) {
      const d = dist(xyz(o3), xyz(p));
      assert.ok(d >= 1.4 && d <= 1.9, `step ${k}: ${d.toFixed(3)} Å`);
      assert.ok(bondSet.has(`${Math.min(o3, p)}-${Math.max(o3, p)}`), `step ${k} bond missing`);
    }
  }
});

test('Watson-Crick partners face each other across the axis at hydrogen-bond distance', () => {
  // When the complement or the dyad is wrong, bases clash or point away from their partner.
  for (let k = 0; k < SEQ.length; k++) {
    const b1 = SEQ[k];
    const purine1 = b1 === 'A' || b1 === 'G';
    const n1 = xyz(find(purine1 ? 0 : 1, k, 'N1'));
    const n3 = xyz(find(purine1 ? 1 : 0, k, 'N3'));
    const d = dist(n1, n3);
    assert.ok(d > 2.6 && d < 3.2, `bp ${k} N1-N3 ${d.toFixed(2)} Å`);
    const c1 = xyz(find(0, k, "C1'"));
    const c2 = xyz(find(1, k, "C1'"));
    const dot = c1[0] * c2[0] + c1[2] * c2[2];
    assert.ok(dot < 0, `bp ${k}: C1' atoms on the same side of the axis`);
  }
  assert.equal(dna.cartoon.rungs.map((r) => r[6]).join(''), SEQ);
});

test('every listed bond has a covalent length (1.2-1.9 Å)', () => {
  // When the template or the bond table drifts, the engine draws stretched or impossible bonds.
  for (const [i, j] of bonds) {
    const d = dist(xyz(i), xyz(j));
    assert.ok(d > 1.2 && d < 1.9, `${elements[i]}${i}-${elements[j]}${j} ${d.toFixed(3)} Å`);
  }
});

test('a 10-multiple sequence tiles seamlessly: the next copy joins the last O3\' at bond length', () => {
  // When periodicity is off, the endless "rise" column shows a gap or overlap at each copy boundary.
  const s = 'GATTACAGAT';
  const built = buildBDNA(s);
  const d = built.atomic;
  const at = (strand, bp, name) => built.atoms.findIndex((a) => a.strand === strand && a.bp === bp && a.name === name);
  const p0 = at(0, 0, 'P');
  const o3 = at(0, s.length - 1, "O3'");
  const n = s.length;
  const th = (n * 36 * Math.PI) / 180; // copy k is turned by k*N*twist about +y and raised k*N*rise
  const [x, y, z] = [d.positions[3 * p0], d.positions[3 * p0 + 1], d.positions[3 * p0 + 2]];
  const next = [x * Math.cos(th) + z * Math.sin(th), y + n * 3.38, -x * Math.sin(th) + z * Math.cos(th)];
  const gap = dist(next, [d.positions[3 * o3], d.positions[3 * o3 + 1], d.positions[3 * o3 + 2]]);
  assert.ok(gap >= 1.4 && gap <= 1.9, `${gap.toFixed(3)} Å`);
});

test('cartoon carries one P per nucleotide per strand and one rung per base pair', () => {
  // When cartoon arrays are mis-sized, the engine's tube or rung drawing indexes out of range.
  assert.equal(dna.cartoon.strands.length, 2);
  for (const s of dna.cartoon.strands) assert.equal(s.length, SEQ.length * 3);
  assert.equal(dna.cartoon.rungs.length, SEQ.length);
  assert.equal(dna.rise, 3.38);
  assert.equal(dna.twist, 36);
});

test('only A/C/G/T sequences of 1-200 bp are accepted', () => {
  // When bad input slips through, the editor builds a broken helix instead of showing a message.
  assert.throws(() => buildBDNA(''), /1.?200/);
  assert.throws(() => buildBDNA('A'.repeat(201)), /200/);
  assert.throws(() => buildBDNA('GATUACA'), /U/);
  assert.equal(buildBDNA(' gattaca ').sequence, 'GATTACA');
});
