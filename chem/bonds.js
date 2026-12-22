// Distance-based bond perception for structures that carry no bonds (XYZ, PDB without CONECT).
// Atoms a and b are bonded when d < (r_cov,a + r_cov,b) * tolerance, where tolerance is 1.15,
// or 1.25 when either partner is a transition metal (spec, "Structure pipeline").

import { getElement } from '../engine/v1/elements.js';

const TOLERANCE = 1.15;
const METAL_TOLERANCE = 1.25;
const MIN_DISTANCE = 0.4; // Å; closer pairs are overlapping duplicates, not bonds

/**
 * @param {string[]} elements
 * @param {ArrayLike<number>} positions flat xyz in Å
 * @returns {Array<[number, number, number]>} [i, j, 1] with i < j, sorted
 */
export function inferBonds(elements, positions) {
  const n = elements.length;
  const info = elements.map(getElement);
  const maxRadius = Math.max(0, ...info.map((e) => e.covalentRadius));
  const cell = 2 * maxRadius * METAL_TOLERANCE;
  if (n === 0 || cell === 0) return [];

  // Uniform grid so large structures stay linear rather than quadratic.
  const grid = new Map();
  const keyOf = (cx, cy, cz) => `${cx},${cy},${cz}`;
  const cellOf = (i) => [0, 1, 2].map((k) => Math.floor(positions[3 * i + k] / cell));
  for (let i = 0; i < n; i++) {
    const key = keyOf(...cellOf(i));
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  }

  const bonds = [];
  for (let i = 0; i < n; i++) {
    const [cx, cy, cz] = cellOf(i);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const j of grid.get(keyOf(cx + dx, cy + dy, cz + dz)) ?? []) {
        if (j <= i) continue;
        const d = Math.hypot(
          positions[3 * i] - positions[3 * j],
          positions[3 * i + 1] - positions[3 * j + 1],
          positions[3 * i + 2] - positions[3 * j + 2],
        );
        const tol = info[i].transitionMetal || info[j].transitionMetal ? METAL_TOLERANCE : TOLERANCE;
        if (d > MIN_DISTANCE && d < (info[i].covalentRadius + info[j].covalentRadius) * tol) bonds.push([i, j, 1]);
      }
    }
  }
  return bonds.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
