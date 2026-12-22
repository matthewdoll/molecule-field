import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateScene, resolveSettings, DEFAULT_SETTINGS, allocateCounts } from '../engine/v1/settings.js';

const water = {
  id: 'water', name: 'Water', source: { kind: 'file', ref: 'w.xyz' },
  elements: ['O', 'H', 'H'], positions: [0, 0, 0, 0.96, 0, 0, -0.24, 0.93, 0],
  bonds: [[0, 1, 1], [0, 2, 1]], abundance: 1, size: 1,
};
const scene = (extra = {}) => ({ format: 'molecule-field/scene', version: 1, molecules: [water], helices: [], settings: {}, ...extra });

// When a malformed scene reaches the renderer, it fails deep inside WebGL with no clue which key was wrong.
test('validateScene accepts a good scene and names every bad key in one error', () => {
  assert.doesNotThrow(() => validateScene(scene()));
  const bad = scene({
    version: 2,
    molecules: [{ ...water, positions: [0, 0], bonds: [[0, 9, 1], [0, 1, 7]], abundance: -1 }],
  });
  assert.throws(() => validateScene(bad), (e) => {
    for (const key of ['version', 'molecules[0].positions', 'molecules[0].bonds[0]', 'molecules[0].bonds[1]', 'molecules[0].abundance']) {
      assert.ok(e.message.includes(key), `missing ${key} in: ${e.message}`);
    }
    return true;
  });
  assert.throws(() => validateScene(scene({ format: 'nope' })), /format/);
  assert.throws(() => validateScene(scene({ helices: [{ id: 'h', sequence: 'GATC', style: 'wobbly', motion: 'spin', count: 1 }] })), /helices\[0\]\.style/);
});

// When unknown keys are silently kept or out-of-range values pass through, the engine draws nonsense.
test('resolveSettings fills defaults, warns on unknown keys, clamps ranges', () => {
  const warnings = [];
  const s = resolveSettings({ density: 999, bogus: 1, blur: -3, colorMode: 'plaid' }, { warn: (m) => warnings.push(m) });
  assert.equal(s.density, 60);
  assert.equal(s.blur, 0);
  assert.equal(s.colorMode, 'element');
  assert.equal(s.temperature, DEFAULT_SETTINGS.temperature);
  assert.equal(s.bogus, undefined);
  assert.ok(warnings.some((w) => w.includes('bogus')));
  assert.equal(s.layers, 3);
});

// When abundance allocation drifts, a 3:1 mix renders as something else, or the total count is wrong.
test('allocateCounts splits a total by abundance and sums exactly', () => {
  assert.deepEqual(allocateCounts(8, [3, 1]), [6, 2]);
  const c = allocateCounts(150, [1, 1, 1, 0.5, 2]);
  assert.equal(c.reduce((a, b) => a + b, 0), 150);
  assert.deepEqual(allocateCounts(5, [0, 0]), [0, 0]);
});
