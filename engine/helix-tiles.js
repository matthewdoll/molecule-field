import { getElement } from './elements.js';

// Endless "rise" tiling for helices (spec: copy k sits at k·N·rise, turned by k·N·twist).

/**
 * Lay out `count` copies of a helix segment of length `tileLength` (world units) scrolled
 * upward by `offset`. Copies are contiguous and always cover [-count·L/2, count·L/2 - L]; each returns the y of its
 * base and its rotation about +y in degrees (`tileTwist` per copy index, right-handed).
 */
export function riseTiles(offset, tileLength, tileTwist, count) {
  const b = Math.floor(offset / tileLength);
  const frac = offset - b * tileLength;
  const tiles = [];
  for (let j = 0; j < count; j++) {
    const k = j - b;
    tiles.push({ y: (j - 1) * tileLength + frac - (count * tileLength) / 2, angle: k * tileTwist });
  }
  return tiles;
}


/** Position of atom j of the next copy, in this copy's frame: turned n·twist about +y, lifted n·rise. */
export function nextCopyPosition(positions, j, rise, twist, n) {
  const a = (n * twist * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const x = positions[3 * j], y = positions[3 * j + 1], z = positions[3 * j + 2];
  return [x * c + z * s, y + n * rise, -x * s + z * c];
}

/**
 * Covalent bonds that cross from one rise-mode copy to the next (the O3'-P backbone links).
 * Uses the bond-perception rule d < (r_cov,a + r_cov,b) × 1.15 between atoms near the top of
 * this copy and atoms near the bottom of the next. Returns [{ i, j, d }]: atom i of this copy
 * bonds atom j of the next copy.
 */
export function joinBonds(structure, rise, twist, n) {
  const { elements, positions } = structure;
  const count = elements.length, top = n * rise, margin = 2 * rise;
  const upper = [], lower = [];
  for (let i = 0; i < count; i++) {
    const y = positions[3 * i + 1];
    if (y > top - margin - rise) upper.push(i);
    if (y < margin) lower.push(i);
  }
  const out = [];
  for (const j of lower) {
    const pj = nextCopyPosition(positions, j, rise, twist, n), rj = getElement(elements[j]).covalentRadius;
    for (const i of upper) {
      const d = Math.hypot(positions[3 * i] - pj[0], positions[3 * i + 1] - pj[1], positions[3 * i + 2] - pj[2]);
      if (d > 0.4 && d < (getElement(elements[i]).covalentRadius + rj) * 1.15) out.push({ i, j, d });
    }
  }
  return out;
}
