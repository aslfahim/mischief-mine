// The island itself: a floating voxel mass generated from a seed, stored as one flat byte array,
// quarried into chunk meshes built from the atlas, and rebuilt lazily as blocks come and go.
// `World` is the only thing in the game that knows where blocks live.

import * as THREE from 'three';
import { BLOCK, BLOCKS as BLOCK_INFO, WORLD } from './settings.js';
import { makeRandom } from './rng.js';

const SIZE = WORLD.size;
const HEIGHT = WORLD.height;
const CHUNK = WORLD.chunk;
const AREA = SIZE * SIZE;

// A block's six faces: outward direction, the four corners in counter-clockwise order seen from
// outside, and the two axes that span the face. Built by hand so winding is never a guess.
const FACES = [
  { dir: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]], face: 'side', shade: 0.88 },
  { dir: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]], face: 'side', shade: 0.88 },
  { dir: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]], face: 'top', shade: 1 },
  { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], face: 'bottom', shade: 0.47 },
  { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], face: 'side', shade: 0.79 },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], face: 'side', shade: 0.79 },
];

// Per corner, the three neighbouring cells whose solidity darkens that corner: one for each
// tangent direction and one for the diagonal between them.
for (const face of FACES) {
  const span = [0, 1, 2].filter((axis) => face.dir[axis] === 0);
  face.ao = face.corners.map((corner) => {
    const side = [...face.dir];
    const other = [...face.dir];
    const diagonal = [...face.dir];
    for (const axis of span) {
      const step = corner[axis] === 1 ? 1 : -1;
      if (axis === span[0]) side[axis] += step;
      else other[axis] += step;
      diagonal[axis] += step;
    }
    return [side, other, diagonal];
  });
}

const AO = [0.52, 0.71, 0.86, 1];

function hash2(x, z, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function hash3(x, y, z, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 1440662683) + Math.imul(z, 668265263) + Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

/** Smooth lattice noise in [0,1]. */
function noise2(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = smoothstep(x - x0);
  const tz = smoothstep(z - z0);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

function noise3(x, y, z, seed) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const tx = smoothstep(x - x0);
  const ty = smoothstep(y - y0);
  const tz = smoothstep(z - z0);
  const lerp = (a, b, t) => a + (b - a) * t;
  const c00 = lerp(hash3(x0, y0, z0, seed), hash3(x0 + 1, y0, z0, seed), tx);
  const c10 = lerp(hash3(x0, y0 + 1, z0, seed), hash3(x0 + 1, y0 + 1, z0, seed), tx);
  const c01 = lerp(hash3(x0, y0, z0 + 1, seed), hash3(x0 + 1, y0, z0 + 1, seed), tx);
  const c11 = lerp(hash3(x0, y0 + 1, z0 + 1, seed), hash3(x0 + 1, y0 + 1, z0 + 1, seed), tx);
  return lerp(lerp(c00, c10, ty), lerp(c01, c11, ty), tz);
}

/** Layered 2D noise in [-1,1], the island's silhouette. */
function ridged(x, z, seed, octaves = 4) {
  let sum = 0;
  let norm = 0;
  let amp = 1;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += (noise2(x * freq, z * freq, seed + i * 191) * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return sum / norm;
}

export class World {
  constructor(seed = 7) {
    this.seed = seed | 0;
    this.size = SIZE;
    this.height = HEIGHT;
    this.chunk = CHUNK;
    this.data = new Uint8Array(SIZE * HEIGHT * SIZE);
    this.chunks = new Map();
    this.dirty = new Set();
    this.shards = [];
    this.scene = null;
    this.atlas = null;
    this.material = null;
    this.random = makeRandom(this.seed);
    this.generate();
  }

  index(x, y, z) {
    return x + z * SIZE + y * AREA;
  }

  inside(x, y, z) {
    return x >= 0 && x < SIZE && y >= 0 && y < HEIGHT && z >= 0 && z < SIZE;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return BLOCK.AIR;
    return this.data[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    if (y < 0) return false;
    return this.get(x, y, z) !== BLOCK.AIR;
  }

  /** Store a block; reports whether anything changed. Marks the touched chunk (and its edges). */
  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return false;
    const at = this.index(x, y, z);
    if (this.data[at] === id) return false;
    this.data[at] = id;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const nx = x + ox;
        const nz = z + oz;
        const key = `${Math.floor(nx / CHUNK)},${Math.floor(nz / CHUNK)}`;
        if (!this.chunks.has(key)) continue;
        if (nx < 0 || nx >= SIZE || nz < 0 || nz >= SIZE) continue;
        this.dirty.add(key);
      }
    }
    this.dirty.add(`${cx},${cz}`);
    return true;
  }

  topSolidY(x, z) {
    if (x < 0 || x >= SIZE || z < 0 || z >= SIZE) return -1;
    for (let y = HEIGHT - 1; y >= 0; y--) {
      if (this.get(x, y, z) !== BLOCK.AIR) return y;
    }
    return -1;
  }

  spawnPoint() {
    const mid = Math.floor(SIZE / 2);
    const out = new THREE.Vector3(mid + 0.5, 30, mid + 0.5);
    for (let radius = 0; radius < SIZE / 2; radius++) {
      for (let a = 0; a < 12; a++) {
        const angle = (a / 12) * Math.PI * 2;
        const x = Math.floor(mid + Math.cos(angle) * radius);
        const z = Math.floor(mid + Math.sin(angle) * radius);
        const top = this.topSolidY(x, z);
        if (top > 8) {
          out.set(x + 0.5, top + 1.05, z + 0.5);
          return out;
        }
      }
    }
    return out;
  }

  /** The nearest unbanked shard to a point, for the HUD compass. */
  nearestShard(position) {
    let best = null;
    let bestDistance = Infinity;
    for (const shard of this.shards) {
      const dst = Math.hypot(shard.x + 0.5 - position.x, shard.z + 0.5 - position.z);
      if (dst < bestDistance) {
        bestDistance = dst;
        best = shard;
      }
    }
    return best ? { shard: best, distance: bestDistance } : null;
  }

  generate() {
    const seed = this.seed;
    const mid = SIZE / 2;
    const rim = SIZE * 0.44;
    this.data.fill(BLOCK.AIR);

    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const dx = x - mid;
        const dz = z - mid;
        const dist = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        // A wobbly coastline, so the island never reads as a circle.
        const wobble = 1 + ridged(Math.cos(angle) * 1.7, Math.sin(angle) * 1.7, seed + 77, 3) * 0.17;
        const edge = 1 - (dist / (rim * wobble)) ** 2.2;
        if (edge <= 0.015) continue;

        const relief = ridged(x * 0.045, z * 0.045, seed, 4);
        const detail = ridged(x * 0.14, z * 0.14, seed + 13, 2);
        const flat = 1 - Math.min(1, edge * 1.35);
        const top = Math.round(20 + edge * 9 + relief * 6 * (0.45 + flat) + detail * 1.6);
        const depth = Math.round(3 + edge * 17 + relief * 4);
        const bottom = Math.max(1, top - depth);

        for (let y = bottom; y <= top; y++) {
          const relative = (y - bottom) / Math.max(1, top - bottom);
          const cave = noise3(x * 0.085, y * 0.12, z * 0.085, seed + 303);
          const tunnel = noise3(x * 0.035, y * 0.05, z * 0.035, seed + 509);
          if (y < top - 2 && cave > 0.6 && tunnel > 0.34) continue;
          if (y < top - 1 && cave > 0.72) continue;

          let id;
          if (relative < 0.08) id = BLOCK.WARDEN;
          else if (y === top) id = BLOCK.LOAM;
          else if (y > top - 3) id = relief > 0.1 ? BLOCK.LOAM : BLOCK.CHALK;
          else {
            const strata = hash3(x, y, z, seed + 41);
            if (strata < 0.16) id = BLOCK.CHALK;
            else if (strata < 0.34) id = BLOCK.SHALE;
            else if (relief > 0.24 && strata > 0.78) id = BLOCK.CHALK;
            else id = BLOCK.SLATE;
          }
          this.data[this.index(x, y, z)] = id;
        }
      }
    }

    this.#plantTrees();
    this.#buryShards();
  }

  #plantTrees() {
    const random = makeRandom(this.seed + 9001);
    let planted = 0;
    for (let attempt = 0; attempt < 260 && planted < 22; attempt++) {
      const x = 5 + Math.floor(random() * (SIZE - 10));
      const z = 5 + Math.floor(random() * (SIZE - 10));
      const ground = this.topSolidY(x, z);
      if (ground < 18 || this.get(x, ground, z) !== BLOCK.LOAM) continue;
      const trunk = 3 + Math.floor(random() * 4);
      for (let i = 1; i <= trunk; i++) {
        if (this.get(x, ground + i, z) !== BLOCK.AIR) break;
        this.set(x, ground + i, z, BLOCK.AMBERWOOD);
      }
      const crown = ground + trunk;
      for (let oy = -1; oy <= 2; oy++) {
        const radius = oy <= 0 ? 2 : 1;
        for (let ox = -radius; ox <= radius; ox++) {
          for (let oz = -radius; oz <= radius; oz++) {
            if (Math.abs(ox) + Math.abs(oz) > radius + 1) continue;
            if (ox === 0 && oz === 0 && oy < 1) continue;
            if (this.get(x + ox, crown + oy, z + oz) === BLOCK.AIR) {
              this.set(x + ox, crown + oy, z + oz, BLOCK.CANOPY);
            }
          }
        }
      }
      planted++;
    }
  }

  #buryShards() {
    const random = makeRandom(this.seed + 4242);
    this.shards = [];
    for (let attempt = 0; attempt < 2000 && this.shards.length < 40; attempt++) {
      const x = 4 + Math.floor(random() * (SIZE - 8));
      const z = 4 + Math.floor(random() * (SIZE - 8));
      const ground = this.topSolidY(x, z);
      if (ground < 14) continue;
      const y = Math.max(3, ground - 3 - Math.floor(random() * 11));
      const current = this.get(x, y, z);
      if (current === BLOCK.AIR || current === BLOCK.WARDEN || current === BLOCK.SHARD) continue;
      this.data[this.index(x, y, z)] = BLOCK.SHARD;
      this.shards.push({ x, y, z });
    }
  }

  /** Hang the chunk meshes on a scene; the texture atlas supplies every tile. */
  mount(scene, atlas) {
    this.scene = scene;
    this.atlas = atlas;
    this.material = new THREE.MeshLambertMaterial({
      map: atlas.texture,
      vertexColors: true,
    });
    const per = SIZE / CHUNK;
    for (let cz = 0; cz < per; cz++) {
      for (let cx = 0; cx < per; cx++) {
        this.#buildChunk(cx, cz);
      }
    }
  }

  /** Rebuild dirty chunk meshes, spending at most the given milliseconds (a frame's budget). */
  rebuildDirty(budgetMs = 6) {
    if (!this.scene) return;
    const start = performance.now();
    for (const key of [...this.dirty]) {
      this.dirty.delete(key);
      const [cx, cz] = key.split(',').map(Number);
      this.#buildChunk(cx, cz);
      if (performance.now() - start >= budgetMs) break;
    }
  }

  #faceTile(id, face) {
    const info = this.info(id);
    return info.tex[face] ?? info.tex.side;
  }

  info(id) {
    return BLOCK_INFO[id] ?? BLOCK_INFO[0];
  }

  #buildChunk(cx, cz) {
    const key = `${cx},${cz}`;
    const existing = this.chunks.get(key);
    if (existing) {
      this.scene.remove(existing);
      existing.geometry.dispose();
    }

    const positions = [];
    const normals = [];
    const uvs = [];
    const colors = [];
    const indices = [];
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    const atlas = this.atlas;

    for (let y = 0; y < HEIGHT; y++) {
      for (let z = z0; z < z0 + CHUNK; z++) {
        for (let x = x0; x < x0 + CHUNK; x++) {
          const id = this.get(x, y, z);
          if (id === BLOCK.AIR) continue;
          for (const face of FACES) {
            const nx = x + face.dir[0];
            const ny = y + face.dir[1];
            const nz = z + face.dir[2];
            if (this.isSolid(nx, ny, nz)) continue;

            const tile = atlas.uv(this.#faceTile(id, face.face));
            const base = positions.length / 3;
            for (let i = 0; i < 4; i++) {
              const corner = face.corners[i];
              positions.push(x + corner[0], y + corner[1], z + corner[2]);
              normals.push(face.dir[0], face.dir[1], face.dir[2]);
              const uv = face.uv[i];
              uvs.push(tile[0] + uv[0] * (tile[2] - tile[0]), tile[1] + uv[1] * (tile[3] - tile[1]));
              let occ = 0;
              const [a, b, diagonal] = face.ao[i];
              const solidA = this.isSolid(x + a[0], y + a[1], z + a[2]);
              const solidB = this.isSolid(x + b[0], y + b[1], z + b[2]);
              if (solidA) occ++;
              if (solidB) occ++;
              if (solidA && solidB) occ++;
              else if (this.isSolid(x + diagonal[0], y + diagonal[1], z + diagonal[2])) occ++;
              const light = face.shade * AO[Math.min(3, occ)];
              colors.push(light, light, light);
            }
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.name = `chunk:${key}`;
    this.scene.add(mesh);
    this.chunks.set(key, mesh);
  }

  dispose() {
    if (!this.scene) return;
    for (const mesh of this.chunks.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    if (this.material) this.material.dispose();
    this.chunks.clear();
    this.dirty.clear();
  }
}
