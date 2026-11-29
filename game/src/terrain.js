// The voxel island: generation, storage, collision, raycasting and chunk meshing. One world per run,
// cut into 16-block chunks so a single placed block rebuilds only a small patch.

import * as THREE from 'three';
import { WORLD, BLOCK, BLOCKS, SHARD_BLOCKS } from './settings.js';
import { chance, makeRandom, makeNoise2D, fbm } from './rng.js';

const { size: SIZE, height: HEIGHT, chunk: CHUNK } = WORLD;
const CHUNKS_PER_AXIS = SIZE / CHUNK;
const EPS = 1e-5;

/** Cube faces: order +x, -x, +y, -y, +z, -z. Corners wind counter-clockwise seen from outside. */
export const FACES = [
  { dir: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.83, slot: 'side' },
  { dir: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.83, slot: 'side' },
  { dir: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0, slot: 'top' },
  { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.48, slot: 'bottom' },
  { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.67, slot: 'side' },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.67, slot: 'side' },
];

const faceTile = (def, slot) => def.tiles[slot];

/** One cube's geometry with the atlas UVs for a block id; used for blocks that fly out of the mine. */
export function buildBlockGeometry(id, atlas) {
  const def = BLOCKS[id] ?? BLOCKS[BLOCK.SLATE];
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  FACES.forEach((face) => {
    const [u0, v0, u1, v1] = atlas.uv(faceTile(def, face.slot));
    const base = positions.length / 3;
    face.corners.forEach((corner, i) => {
      positions.push(corner[0] - 0.5, corner[1] - 0.5, corner[2] - 0.5);
      normals.push(face.dir[0], face.dir[1], face.dir[2]);
      uvs.push(i === 1 || i === 2 ? u1 : u0, i >= 2 ? v1 : v0);
      colors.push(face.shade, face.shade, face.shade);
    });
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export class World {
  constructor(seed, atlas) {
    this.seed = seed >>> 0;
    this.atlas = atlas;
    this.group = new THREE.Group();
    this.group.name = 'mischief-mine-world';
    this.material = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true });
    this.data = new Uint8Array(SIZE * SIZE * HEIGHT);
    this.chunks = new Map();
    this.shards = [];
    this.noise = makeNoise2D(this.seed);
    this.surface = new Uint8Array(SIZE * SIZE);
  }

  index(x, y, z) {
    return (y * SIZE + z) * SIZE + x;
  }

  inBounds(x, y, z) {
    return x >= 0 && x < SIZE && y >= 0 && y < HEIGHT && z >= 0 && z < SIZE;
  }

  get(x, y, z) {
    if (y < 0) return BLOCK.WARDENSTONE;
    if (y >= HEIGHT || x < 0 || x >= SIZE || z < 0 || z >= SIZE) return BLOCK.AIR;
    return this.data[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    return this.get(x, y, z) !== BLOCK.AIR;
  }

  set(x, y, z, id, remesh = true) {
    if (!this.inBounds(x, y, z)) return false;
    const i = this.index(x, y, z);
    if (this.data[i] === id) return false;
    this.data[i] = id;
    if (remesh) this.remeshAround(x, z);
    return true;
  }

  surfaceY(x, z) {
    x = Math.floor(x);
    z = Math.floor(z);
    if (x < 0 || x >= SIZE || z < 0 || z >= SIZE) return 0;
    for (let y = HEIGHT - 1; y >= 0; y--) {
      if (this.get(x, y, z) !== BLOCK.AIR) return y;
    }
    return 0;
  }

  /** Fill the height map and every chunk with terrain, trees, ruins and buried shards. */
  generate() {
    this.roughness();
    this.paintStrata();
    this.plantWoods();
    this.raiseRuins();
    this.buryShards();
    for (let cz = 0; cz < CHUNKS_PER_AXIS; cz++) {
      for (let cx = 0; cx < CHUNKS_PER_AXIS; cx++) {
        this.chunks.set(`${cx},${cz}`, { cx, cz, mesh: null });
      }
    }
    return this;
  }

  roughness() {
    const n = this.noise;
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const broad = fbm(n, x * 0.0062 + 31.7, z * 0.0062 + 12.3, 4);
        const detail = fbm(n, x * 0.021 + 130.5, z * 0.021 + 77.9, 3);
        const ridge = fbm(n, x * 0.013 + 401.1, z * 0.013 + 251.7, 3);
        const peak = Math.max(0, ridge) ** 2.2;
        let h = 21 + broad * 8.5 + detail * 2.4 + peak * 13;
        h = Math.max(7, Math.min(HEIGHT - 9, Math.floor(h)));
        this.surface[z * SIZE + x] = h;
      }
    }
  }

  paintStrata() {
    for (let z = 0; z < SIZE; z++) {
      for (let x = 0; x < SIZE; x++) {
        const h = this.surface[z * SIZE + x];
        const nextH = this.surface[z * SIZE + Math.min(SIZE - 1, x + 2)];
        const nextZ = this.surface[Math.min(SIZE - 1, z + 2) * SIZE + x];
        const cliff = Math.max(Math.abs(h - nextH), Math.abs(h - nextZ));
        const chalkBluff = h > 29 || cliff > 3;

        for (let y = 0; y <= h; y++) {
          let id;
          if (y === 0) id = BLOCK.WARDENSTONE;
          else if (y === h) id = chalkBluff ? BLOCK.CHALK : BLOCK.MOSS;
          else if (y > h - 3) id = chalkBluff ? BLOCK.CHALK : BLOCK.LOAM;
          else if (y > h - 7 && chalkBluff) id = BLOCK.CHALK;
          else id = BLOCK.SLATE;
          this.data[this.index(x, y, z)] = id;
        }
      }
    }
  }

  plantWoods() {
    const random = makeRandom(this.seed ^ 0x9e3779b9);
    for (let z = 5; z < SIZE - 5; z += 4) {
      for (let x = 5; x < SIZE - 5; x += 4) {
        if (!chance(random, 0.5)) continue;
        const px = x + Math.floor(random() * 3);
        const pz = z + Math.floor(random() * 3);
        const ground = this.surfaceY(px, pz);
        if (ground < 13 || ground > HEIGHT - 16) continue;
        if (this.get(px, ground, pz) !== BLOCK.MOSS) continue;
        if (this.get(px, ground + 1, pz) !== BLOCK.AIR) continue;

        const trunk = 3 + Math.floor(random() * 3);
        for (let i = 1; i <= trunk; i++) this.set(px, ground + i, pz, BLOCK.AMBERWOOD, false);
        const crown = ground + trunk;
        for (let dy = -2; dy <= 1; dy++) {
          const radius = dy <= 0 ? 2 : 1;
          for (let dz = -radius; dz <= radius; dz++) {
            for (let dx = -radius; dx <= radius; dx++) {
              if (Math.abs(dx) === radius && Math.abs(dz) === radius && random() > 0.4) continue;
              const gx = px + dx;
              const gy = crown + dy;
              const gz = pz + dz;
              if (this.get(gx, gy, gz) === BLOCK.AIR) this.set(gx, gy, gz, BLOCK.CANOPY, false);
            }
          }
        }
      }
    }
  }

  raiseRuins() {
    const random = makeRandom(this.seed ^ 0x51ed270b);
    for (let i = 0; i < 4; i++) {
      const cx = 12 + Math.floor(random() * (SIZE - 24));
      const cz = 12 + Math.floor(random() * (SIZE - 24));
      const base = this.surfaceY(cx, cz);
      if (base < 10 || base > HEIGHT - 12) continue;
      const width = 4 + Math.floor(random() * 3);
      const height = 2 + Math.floor(random() * 3);
      for (let dx = 0; dx < width; dx++) {
        for (let dy = 0; dy < height; dy++) {
          if (random() > 0.78) continue;
          if (this.get(cx + dx, base + 1 + dy, cz) === BLOCK.AIR) {
            this.set(cx + dx, base + 1 + dy, cz, BLOCK.SHALE, false);
          }
        }
      }
      for (let dz = 1; dz < width; dz++) {
        if (random() > 0.55) continue;
        if (this.get(cx, base + 1, cz + dz) === BLOCK.AIR) {
          this.set(cx, base + 1, cz + dz, BLOCK.SHALE, false);
        }
      }
    }
  }

  buryShards() {
    const random = makeRandom(this.seed ^ 0x2f6e2b1d);
    let placed = 0;
    let tries = 0;
    while (placed < SHARD_BLOCKS && tries < 800) {
      tries++;
      const x = 6 + Math.floor(random() * (SIZE - 12));
      const z = 6 + Math.floor(random() * (SIZE - 12));
      const top = this.surfaceY(x, z);
      const depth = 2 + Math.floor(random() * 11);
      const y = top - depth;
      if (y < 2) continue;
      if (this.get(x, y, z) !== BLOCK.SLATE && this.get(x, y, z) !== BLOCK.CHALK) continue;

      const cluster = 1 + Math.floor(random() * 3);
      for (let i = 0; i < cluster && placed < SHARD_BLOCKS; i++) {
        const dx = Math.floor(random() * 3) - 1;
        const dy = Math.floor(random() * 2);
        const dz = Math.floor(random() * 3) - 1;
        const gx = x + dx;
        const gy = y + dy;
        const gz = z + dz;
        const here = this.get(gx, gy, gz);
        if (here !== BLOCK.SLATE && here !== BLOCK.CHALK) continue;
        this.data[this.index(gx, gy, gz)] = BLOCK.PRISM;
        this.shards.push({ x: gx, y: gy, z: gz });
        placed++;
      }
    }
  }

  /** The nearest buried or exposed shard to a position, for the HUD's direction hint. */
  nearestShard(pos) {
    let best = null;
    let bestDistance = Infinity;
    for (const shard of this.shards) {
      const dx = shard.x + 0.5 - pos.x;
      const dy = shard.y + 0.5 - pos.y;
      const dz = shard.z + 0.5 - pos.z;
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = shard;
      }
    }
    return best ? { shard: best, distance: Math.sqrt(bestDistance) } : null;
  }

  takeShard(x, y, z) {
    const i = this.shards.findIndex((s) => s.x === x && s.y === y && s.z === z);
    if (i >= 0) this.shards.splice(i, 1);
  }

  /** Build every chunk mesh, yielding a little so the loading bar can breathe. */
  async meshAll(onProgress) {
    const keys = [...this.chunks.keys()];
    for (let i = 0; i < keys.length; i++) {
      const { cx, cz } = this.chunks.get(keys[i]);
      this.buildChunk(cx, cz);
      if (onProgress) onProgress((i + 1) / keys.length);
      if (i % 4 === 3) await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  remeshAround(x, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    this.buildChunk(cx, cz);
    const lx = x - cx * CHUNK;
    const lz = z - cz * CHUNK;
    if (lx === 0) this.buildChunk(cx - 1, cz);
    if (lx === CHUNK - 1) this.buildChunk(cx + 1, cz);
    if (lz === 0) this.buildChunk(cx, cz - 1);
    if (lz === CHUNK - 1) this.buildChunk(cx, cz + 1);
  }

  buildChunk(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= CHUNKS_PER_AXIS || cz >= CHUNKS_PER_AXIS) return;
    const key = `${cx},${cz}`;
    const chunk = this.chunks.get(key);
    if (!chunk) return;

    if (chunk.mesh) {
      this.group.remove(chunk.mesh);
      chunk.mesh.geometry.dispose();
      chunk.mesh = null;
    }

    const positions = [];
    const normals = [];
    const uvs = [];
    const colors = [];
    const indices = [];
    const originX = cx * CHUNK;
    const originZ = cz * CHUNK;

    for (let y = 0; y < HEIGHT; y++) {
      for (let lz = 0; lz < CHUNK; lz++) {
        for (let lx = 0; lx < CHUNK; lx++) {
          const id = this.data[this.index(originX + lx, y, originZ + lz)];
          if (id === BLOCK.AIR) continue;
          const def = BLOCKS[id];
          if (!def || !def.tiles) continue;

          for (const face of FACES) {
            const nx = originX + lx + face.dir[0];
            const ny = y + face.dir[1];
            const nz = originZ + lz + face.dir[2];
            if (this.get(nx, ny, nz) !== BLOCK.AIR) continue;

            const [u0, v0, u1, v1] = this.atlas.uv(faceTile(def, face.slot));
            const base = positions.length / 3;
            for (let i = 0; i < 4; i++) {
              const corner = face.corners[i];
              positions.push(originX + lx + corner[0], y + corner[1], originZ + lz + corner[2]);
              normals.push(face.dir[0], face.dir[1], face.dir[2]);
              uvs.push(i === 1 || i === 2 ? u1 : u0, i >= 2 ? v1 : v0);
              colors.push(face.shade, face.shade, face.shade);
            }
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }

    if (indices.length === 0) return;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    chunk.mesh = mesh;
  }

  /** True when any solid block overlaps the box. Used by the avatar and by flying blocks. */
  boxHits(minX, minY, minZ, maxX, maxY, maxZ) {
    const x0 = Math.floor(minX + EPS);
    const x1 = Math.floor(maxX - EPS);
    const y0 = Math.floor(minY + EPS);
    const y1 = Math.floor(maxY - EPS);
    const z0 = Math.floor(minZ + EPS);
    const z1 = Math.floor(maxZ - EPS);
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (this.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  /**
   * Voxel DDA: walk the grid from `origin` along `direction` and return the first non-air cell,
   * the face normal it was entered through, and the distance.
   */
  raycast(origin, direction, maxDistance = 6) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);
    const deltaX = stepX === 0 ? Infinity : Math.abs(1 / direction.x);
    const deltaY = stepY === 0 ? Infinity : Math.abs(1 / direction.y);
    const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / direction.z);

    let maxX = stepX === 0 ? Infinity : stepX > 0 ? (x + 1 - origin.x) / direction.x : (x - origin.x) / direction.x;
    let maxY = stepY === 0 ? Infinity : stepY > 0 ? (y + 1 - origin.y) / direction.y : (y - origin.y) / direction.y;
    let maxZ = stepZ === 0 ? Infinity : stepZ > 0 ? (z + 1 - origin.z) / direction.z : (z - origin.z) / direction.z;

    let normal = { x: 0, y: 0, z: 0 };
    let distance = 0;

    for (let step = 0; step < 256; step++) {
      const id = this.get(x, y, z);
      if (id !== BLOCK.AIR && y >= 0) return { x, y, z, id, normal, distance };

      if (maxX < maxY && maxX < maxZ) {
        if (maxX > maxDistance) break;
        distance = maxX;
        x += stepX;
        maxX += deltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (maxY < maxZ) {
        if (maxY > maxDistance) break;
        distance = maxY;
        y += stepY;
        maxY += deltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        if (maxZ > maxDistance) break;
        distance = maxZ;
        z += stepZ;
        maxZ += deltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }

      if (distance > maxDistance) break;
    }
    return null;
  }

  /** A spot just above the surface near a point, or null if the column is a wall or out of bounds. */
  openSpotNear(x, z, maxRadius = 7) {
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 2 + Math.random() * maxRadius;
      const tx = Math.floor(x + Math.cos(angle) * radius);
      const tz = Math.floor(z + Math.sin(angle) * radius);
      if (tx < 3 || tz < 3 || tx >= SIZE - 3 || tz >= SIZE - 3) continue;
      const top = this.surfaceY(tx, tz);
      const ty = top + 1;
      if (ty < 2 || ty >= HEIGHT - 2) continue;
      if (this.get(tx, ty, tz) !== BLOCK.AIR) continue;
      if (this.get(tx, ty + 1, tz) !== BLOCK.AIR) continue;
      return { x: tx, y: ty, z: tz };
    }
    return null;
  }
}
