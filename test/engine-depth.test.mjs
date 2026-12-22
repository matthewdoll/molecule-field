import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layerLook } from '../engine/v1/depth.js';

// When focus stops selecting the sharp layer, the depth-of-field effect blurs the wrong layer.
test('focus picks the sharp layer; blur and fade peak at the layer farthest from it', () => {
  const near = layerLook({ focus: 0, blur: 8, fade: 0.5 });
  assert.deepEqual(near.map((l) => l.blur), [0, 4, 8]);
  assert.deepEqual(near.map((l) => l.opacity), [1, 0.75, 0.5]);
  const mid = layerLook({ focus: 0.5, blur: 6, fade: 0 });
  assert.deepEqual(mid.map((l) => l.blur), [6, 0, 6]);
  assert.ok(mid.every((l) => l.opacity === 1));
});
