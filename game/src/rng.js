// Seeded randomness and value noise for the mine. Everything the terrain does starts here, so a
// seed always grows the same island.

/** Mulberry32: a small deterministic PRNG returning floats in [0, 1). */
export function makeRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fast integer hash of a lattice point, in [-1, 1]. */
function latticeHash(seed, x, y) {
  let h = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
}

const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

/** Smooth 2D value noise in roughly [-1, 1]. */
export function makeNoise2D(seed) {
  return function noise(x, y) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const a = latticeHash(seed, x0, y0);
    const b = latticeHash(seed, x0 + 1, y0);
    const c = latticeHash(seed, x0, y0 + 1);
    const d = latticeHash(seed, x0 + 1, y0 + 1);
    return mix(mix(a, b, fx), mix(c, d, fx), fy);
  };
}

/** Layered noise: octaves of value noise, normalised back to roughly [-1, 1]. */
export function fbm(noise, x, y, octaves = 4, gain = 0.5) {
  let sum = 0;
  let amplitude = 1;
  let total = 0;
  let frequency = 1;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x * frequency, y * frequency) * amplitude;
    total += amplitude;
    amplitude *= gain;
    frequency *= 2;
  }
  return total === 0 ? 0 : sum / total;
}

export function pick(random, list) {
  return list[Math.floor(random() * list.length) % list.length];
}

/** True with probability p; reads the PRNG exactly once, so callers stay seed-stable. */
export function chance(random, p) {
  return random() < p;
}
