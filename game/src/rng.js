// Deterministic randomness for the mine. Everything generated from a seed here keeps its shape
// between frames and between reloads with the same ?seed=, which is what the staged screenshots need.

/** A small, fast, seedable PRNG returning floats in [0, 1). */
export function makeRandom(seed) {
  let state = (Math.floor(seed) | 0) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash, used for the noise lattice and for scattering without order dependence. */
function hash2(ix, iy, seed) {
  let h = Math.imul(ix, 0x1f1f1f1f) ^ Math.imul(iy, 0x85ebca6b) ^ Math.imul(seed, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2d);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

/**
 * A smooth 2D value-noise field in [0, 1). `scale` is how many world units one lattice cell spans,
 * so larger scales give broader hills.
 */
export function makeNoise2D(seed, scale = 12) {
  const s = Math.floor(seed);
  return function noise(x, y) {
    const fx = x / scale;
    const fy = y / scale;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = smooth(fx - x0);
    const ty = smooth(fy - y0);
    const a = hash2(x0, y0, s);
    const b = hash2(x0 + 1, y0, s);
    const c = hash2(x0, y0 + 1, s);
    const d = hash2(x0 + 1, y0 + 1, s);
    return mix(mix(a, b, tx), mix(c, d, tx), ty);
  };
}

/** Fractal sum of a noise field, still in [0, 1). */
export function fbm(noise, x, y, octaves = 4, gain = 0.5) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let scale = 1;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x * scale, y * scale) * amp;
    norm += amp;
    amp *= gain;
    scale *= 2.03;
  }
  return sum / norm;
}

export function pick(random, list) {
  return list[Math.floor(random() * list.length) % list.length];
}

export function chance(random, p) {
  return random() < p;
}

export function range(random, lo, hi) {
  return lo + (hi - lo) * random();
}

export function intRange(random, lo, hi) {
  return lo + Math.floor(random() * (hi - lo + 1));
}
