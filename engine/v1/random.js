// Seeded randomness. mulberry32 so a seed reproduces a layout exactly.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal via Box-Muller. */
export function sampleNormal(rng) {
  const u = 1 - rng(); // (0, 1]
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** 2D Maxwell-Boltzmann speed (Rayleigh), scale σ. */
export function sampleRayleigh(rng, sigma) {
  return sigma * Math.sqrt(-2 * Math.log(1 - rng()));
}

/** 3D Maxwell-Boltzmann speed, scale σ. */
export function sampleMaxwell(rng, sigma) {
  const x = sampleNormal(rng), y = sampleNormal(rng), z = sampleNormal(rng);
  return sigma * Math.hypot(x, y, z);
}

/** Uniformly random unit vector. */
export function sampleUnitVector(rng) {
  const z = 2 * rng() - 1, phi = 2 * Math.PI * rng(), r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
}
