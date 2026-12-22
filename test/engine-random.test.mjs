import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, sampleRayleigh, sampleMaxwell } from '../engine/v1/random.js';

// When a seed stops reproducing a layout (shared scenes and PNGs drift), this goes red.
test('mulberry32 is deterministic per seed and differs across seeds', () => {
  const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43);
  const sa = Array.from({ length: 5 }, a), sb = Array.from({ length: 5 }, b), sc = Array.from({ length: 5 }, c);
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  // Known-good first output of the reference mulberry32 for seed 1.
  assert.equal(mulberry32(1)(), 0.6270739405881613);
  for (const x of sa) assert.ok(x >= 0 && x < 1);
});

function mean(xs) { return xs.reduce((s, x) => s + x, 0) / xs.length; }

// When thermal speeds stop following the 2D Maxwell-Boltzmann shape, the field's motion stops
// being physically shaped; the analytic Rayleigh mean σ·√(π/2) is the oracle.
test('Rayleigh samples have mean σ√(π/2) and Maxwell samples mean 2σ√(2/π)', () => {
  const rng = mulberry32(7), sigma = 3, n = 40000;
  const r = Array.from({ length: n }, () => sampleRayleigh(rng, sigma));
  const m = Array.from({ length: n }, () => sampleMaxwell(rng, sigma));
  assert.ok(Math.abs(mean(r) / (sigma * Math.sqrt(Math.PI / 2)) - 1) < 0.02, `rayleigh mean ${mean(r)}`);
  assert.ok(Math.abs(mean(m) / (2 * sigma * Math.sqrt(2 / Math.PI)) - 1) < 0.02, `maxwell mean ${mean(m)}`);
  assert.ok(r.every((x) => x >= 0) && m.every((x) => x >= 0));
});
