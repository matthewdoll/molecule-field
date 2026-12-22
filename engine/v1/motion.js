// Motion sampling, wander and wrap. Pure: no three.js, no DOM.
import { sampleRayleigh, sampleMaxwell, sampleNormal, sampleUnitVector } from './random.js';

const DEG = Math.PI / 180;

// Calibration (spec "Thermal mode"): a caffeine-sized molecule (M = 194.19 g/mol,
// mean principal moment Ī = 797 amu·Å², from PubChem CID 2519's 3D conformer) moves at
// REF_SPEED px/s and spins at REF_SPIN deg/s on average at REF_T. The distribution shapes and
// the √(T/M), √(T/Ī) dependence are physical; these absolute values are scaled to the screen.
export const REF_T = 300;
export const REF_MASS = 194.19;
export const REF_INERTIA = 797;
export const REF_SPEED = 20; // px/s at the reference depth
export const REF_SPIN = 12; // deg/s

const RAYLEIGH_MEAN = Math.sqrt(Math.PI / 2); // mean / σ
const MAXWELL_MEAN = 2 * Math.sqrt(2 / Math.PI); // mean / σ
export const C_V = REF_SPEED / (RAYLEIGH_MEAN * Math.sqrt(REF_T / REF_MASS));
export const C_OMEGA = (REF_SPIN * DEG) / (MAXWELL_MEAN * Math.sqrt(REF_T / REF_INERTIA));

/** Rayleigh σ for in-plane speed, px/s. */
export const thermalSigmaV = (T, mass) => C_V * Math.sqrt(T / Math.max(mass, 1));
/** Maxwell σ for |ω|, rad/s. */
export const thermalSigmaOmega = (T, inertia) => C_OMEGA * Math.sqrt(T / Math.max(inertia, 1));

function sampleBaseHeading(rng, s) {
  if (s.direction === 'shared') return (s.angle + s.angleSpread * (2 * rng() - 1)) * DEG;
  return 2 * Math.PI * rng();
}

const spread = (rng, value, frac) => value * (1 + frac * (2 * rng() - 1));

/**
 * Draw one molecule's motion. `props.mass` in g/mol, `props.inertia` in amu·Å² (mean principal moment).
 * Returns speed (px/s), heading (rad, 0 = +x, π/2 = up), base heading, spin axis (unit) and ω (rad/s).
 */
export function sampleMotion(rng, s, props) {
  const heading = sampleBaseHeading(rng, s);
  const axis = sampleUnitVector(rng);
  let speed, omega;
  if (s.mode === 'thermal') {
    speed = sampleRayleigh(rng, thermalSigmaV(s.temperature, props.mass));
    omega = sampleMaxwell(rng, thermalSigmaOmega(s.temperature, props.inertia));
  } else {
    speed = spread(rng, s.speed, s.speedSpread);
    omega = spread(rng, s.spin, s.spinSpread) * DEG;
  }
  return { speed, heading, baseHeading: heading, axis, omega };
}

// Wander: heading diffusion, rad/√s at wander = 1. Random direction: free random walk.
// Shared direction: Ornstein-Uhlenbeck pull back to the molecule's base heading, so the
// field keeps its shared drift; stationary spread at wander = 1 is SHARED_STD rad.
const WALK = 1.2;
const PULL = 2;
const SHARED_STD = 0.35;

/** Advance a heading by dt seconds. Speed is untouched (the caller keeps it). */
export function stepHeading(rng, heading, dt, wander, baseHeading) {
  if (wander <= 0 || dt <= 0) return heading;
  if (baseHeading === null || baseHeading === undefined) {
    return heading + wander * WALK * Math.sqrt(dt) * sampleNormal(rng);
  }
  const noise = wander * SHARED_STD * Math.sqrt(2 * PULL);
  return heading - PULL * (heading - baseHeading) * dt + noise * Math.sqrt(dt) * sampleNormal(rng);
}

/** Wrap x into [-half, half] (toroidal). */
export function wrap(x, half) {
  if (x >= -half && x <= half) return x;
  const span = 2 * half;
  return ((((x + half) % span) + span) % span) - half;
}

/** Mean principal moment of inertia (trace/3) about the centre of mass, amu·Å². */
export function meanInertia(masses, positions) {
  let m = 0, cx = 0, cy = 0, cz = 0;
  masses.forEach((w, i) => { m += w; cx += w * positions[3 * i]; cy += w * positions[3 * i + 1]; cz += w * positions[3 * i + 2]; });
  if (m <= 0) return 1;
  cx /= m; cy /= m; cz /= m;
  let trace = 0;
  masses.forEach((w, i) => {
    const dx = positions[3 * i] - cx, dy = positions[3 * i + 1] - cy, dz = positions[3 * i + 2] - cz;
    trace += 2 * w * (dx * dx + dy * dy + dz * dz);
  });
  return trace / 3;
}
