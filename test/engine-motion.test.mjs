import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../engine/v1/random.js';
import { sampleMotion, thermalSigmaV, wrap, stepHeading, REF_MASS, REF_SPEED } from '../engine/v1/motion.js';
import { DEFAULT_SETTINGS } from '../engine/v1/settings.js';

const thermal = { ...DEFAULT_SETTINGS, mode: 'thermal', temperature: 300 };
function meanSpeed(mass, settings = thermal, n = 20000) {
  const rng = mulberry32(3);
  let s = 0;
  for (let i = 0; i < n; i++) s += sampleMotion(rng, settings, { mass, inertia: 100 }).speed;
  return s / n;
}

// When the thermal calibration drifts, caffeine stops moving at the specced ~20 px/s at 300 K.
test('a caffeine-mass molecule averages about 20 px/s at 300 K', () => {
  assert.equal(REF_SPEED, 20);
  const v = meanSpeed(194.19);
  assert.ok(Math.abs(v - 20) < 0.6, `mean speed ${v}`);
});

// When mass stops entering as 1/√M, heavy molecules no longer move visibly slower than light ones.
test('mean thermal speed scales as 1/√M', () => {
  const light = meanSpeed(100), heavy = meanSpeed(400);
  assert.ok(Math.abs(light / heavy - 2) < 0.06, `ratio ${light / heavy}`);
  assert.ok(Math.abs(thermalSigmaV(300, 100) / thermalSigmaV(300, 400) - 2) < 1e-9);
  assert.ok(REF_MASS > 190 && REF_MASS < 200);
});

// When manual mode ignores its spread, every molecule moves at an identical speed.
test('manual speeds stay within speed·(1±spread), shared direction within angle±spread', () => {
  const rng = mulberry32(9);
  const s = { ...DEFAULT_SETTINGS, mode: 'manual', speed: 20, speedSpread: 0.5, direction: 'shared', angle: 90, angleSpread: 30 };
  for (let i = 0; i < 2000; i++) {
    const m = sampleMotion(rng, s, { mass: 200, inertia: 100 });
    assert.ok(m.speed >= 10 && m.speed <= 30, `speed ${m.speed}`);
    const deg = (m.heading * 180) / Math.PI;
    assert.ok(deg >= 60 - 1e-9 && deg <= 120 + 1e-9, `heading ${deg}`);
    assert.ok(Math.abs(Math.hypot(...m.axis) - 1) < 1e-9);
  }
});

// When wrap lets a molecule escape the frustum box (or snaps it into view), molecules vanish or pop.
test('wrap keeps coordinates inside [-h, h] and is identity inside', () => {
  assert.equal(wrap(5, 10), 5);
  assert.equal(wrap(10.5, 10), -9.5);
  assert.equal(wrap(-10.5, 10), 9.5);
  assert.equal(wrap(55, 10), -5);
  for (let x = -100; x <= 100; x += 0.7) { const w = wrap(x, 10); assert.ok(w >= -10 && w <= 10, `${x}->${w}`); }
});

// When wander is 0 the heading must not drift; when shared, wander must not carry molecules off the shared angle.
test('stepHeading: no drift at wander 0; shared direction stays near its base angle', () => {
  const rng = mulberry32(5);
  assert.equal(stepHeading(rng, 1.2, 0.016, 0, null), 1.2);
  let h = Math.PI / 2, worst = 0;
  for (let i = 0; i < 20000; i++) { h = stepHeading(rng, h, 0.016, 1, Math.PI / 2); worst = Math.max(worst, Math.abs(h - Math.PI / 2)); }
  assert.ok(worst < Math.PI / 2, `drifted ${worst}`);
});
