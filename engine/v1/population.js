// Seeded population of molecule instances. Pure: plain numbers and arrays, no three.js.
import { mulberry32 } from './random.js';
import { sampleMotion } from './motion.js';
import { allocateCounts } from './settings.js';
import { LAYERS } from './depth.js';

/** Molecule count for a viewport: density is per 1000×1000 CSS px. */
export const moleculeCount = (density, width, height) => Math.max(1, Math.round((density * width * height) / 1e6));

function randomQuat(rng) {
  // Shoemake's uniform random rotation.
  const u1 = rng(), u2 = 2 * Math.PI * rng(), u3 = 2 * Math.PI * rng();
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  return [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)];
}

/**
 * types: [{ mass, inertia, abundance }]. Returns instances with a type, a layer, a depth jitter
 * (-1..1), a box-relative position (-1..1 per axis), an orientation and a motion.
 * Layout and motion come from separate streams of the same seed, so motion-only setting
 * changes can redraw motion without moving anything.
 */
export function createPopulation(types, settings, width, height) {
  if (!types.length) return [];
  const counts = allocateCounts(moleculeCount(settings.density, width, height), types.map((t) => t.abundance ?? 1));
  const layout = mulberry32(settings.seed), motionRng = mulberry32(settings.seed ^ 0x9e3779b9);
  const out = [];
  counts.forEach((n, type) => {
    for (let k = 0; k < n; k++) {
      out.push({
        type,
        layer: Math.min(LAYERS - 1, Math.floor(layout() * LAYERS)),
        jitter: 2 * layout() - 1,
        u: 2 * layout() - 1, v: 2 * layout() - 1,
        quat: randomQuat(layout),
        motion: sampleMotion(motionRng, settings, types[type]),
      });
    }
  });
  return out;
}

/** Redraw only the motion of an existing population (positions and orientations stay). */
export function resampleMotion(population, types, settings) {
  const rng = mulberry32(settings.seed ^ 0x9e3779b9);
  for (const m of population) m.motion = sampleMotion(rng, settings, types[m.type]);
}
