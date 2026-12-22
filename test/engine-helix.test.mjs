import { test } from 'node:test';
import assert from 'node:assert/strict';
import { riseTiles } from '../engine/v1/helix-tiles.js';

const norm = (a) => ((a % 360) + 360) % 360;

// When rise tiling breaks, the endless DNA column shows a seam or a jump each time a copy wraps.
test('rise tiles join end to end, continue the twist and cover the bottom edge', () => {
  const L = 10 * 3.38, twist = 10 * 36 + 7, count = 5; // non-multiple of 360 to expose wrong rotation
  for (const s of [0, 3.1, 33.79, 120.5, -50]) {
    const tiles = riseTiles(s, L, twist, count).sort((a, b) => a.y - b.y);
    assert.equal(tiles.length, count);
    for (let j = 1; j < count; j++) {
      assert.ok(Math.abs(tiles[j].y - tiles[j - 1].y - L) < 1e-9, 'tiles must be contiguous');
      assert.ok(Math.abs(norm(tiles[j].angle - tiles[j - 1].angle - twist)) < 1e-6 || Math.abs(norm(tiles[j].angle - tiles[j - 1].angle - twist) - 360) < 1e-6, 'each tile continues the twist');
    }
    assert.ok(tiles[0].y <= -count * L / 2 + 1e-9 && tiles[0].y >= -count * L / 2 - L - 1e-9, 'bottom tile covers the bottom edge');
  }
});

// When a tile's position jumps as the offset advances a little, the column visibly stutters.
test('a small offset step moves every tile by that step when no copy wraps', () => {
  const L = 33.8, count = 4;
  const a = riseTiles(5, L, 360, count), b = riseTiles(5.5, L, 360, count);
  const moved = a.filter((t) => b.some((u) => Math.abs(u.y - t.y - 0.5) < 1e-9 && Math.abs(norm(u.angle) - norm(t.angle)) < 1e-9));
  assert.equal(moved.length, count);
});

import { joinBonds } from '../engine/v1/helix-tiles.js';
import { buildBDNA } from '../chem/dna.js';

// When rise-mode copies are drawn without their join bonds, the atomic DNA column shows a break
// in both backbones at every copy boundary. Oracle: buildBDNA's own in-copy O3'-P links.
test('joinBonds finds exactly one O3\'-P link per strand between consecutive copies', () => {
  const dna = buildBDNA('GATTACAGATTACAGCGCAT');
  const { elements, positions } = dna.atomic;
  const n = dna.sequence.length;
  const joins = joinBonds(dna.atomic, dna.rise, dna.twist, n);
  assert.equal(joins.length, 2);
  const a = (i) => dna.atoms[i];
  const names = joins.map(({ i, j }) => [a(i), a(j)]);
  // strand 1 runs up: last bp's O3' (this copy) -> first bp's P (next copy)
  assert.ok(names.some(([x, y]) => x.strand === 0 && x.bp === n - 1 && x.name === "O3'" && y.strand === 0 && y.bp === 0 && y.name === 'P'));
  // strand 2 runs down: next copy's first-bp O3' -> this copy's last-bp P
  assert.ok(names.some(([x, y]) => x.strand === 1 && x.bp === n - 1 && x.name === 'P' && y.strand === 1 && y.bp === 0 && y.name === "O3'"));
  for (const { d } of joins) assert.ok(d > 1.4 && d < 1.9, `join length ${d}`);
  assert.ok(elements.length * 3 === positions.length);
});
