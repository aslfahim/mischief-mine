// The mine itself: a seeded floating island carved into voxels, meshed one 16×16 column at a time
// so edits only rebuild a chunk rather than the world, and a voxel raycast precise enough to place
// blocks against a face. Generation is all integer noise, so a seed always produces the same mine.

import * as THREE from 'three';
import { WORLD, BLOCK, BLOCKS } from './settings.js';
import { chance, makeRandom, makeNoise2D, fbm, intRange } from './rng.js';

const CUBE_CORNERS = {
  px: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
  nx: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  py: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
  ny: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]],
  pz: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  nz: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]],
};

// Face order and the shading multiplier each side gets, baked into vertex colours. The +Y face is
// the bright one; the underside sits in shadow. `pick` chooses which atlas tile a face samples.
export const FACES = [
  { key: 'px', dir: [1, 0, 0], corners: CUBE_CORNERS.px, shade: 0.86, pick: 'side' },
  { key: 'nx', dir: [-1, 0, 0], corners: CUBE_CORNERS.nx, shade: 0.72, pick: 'side' },
  { key: 'py', dir: [0, 1, 0], corners: CUBE_CORNERS.py, shade: 1.0, pick: 'top' },
  { key: 'ny', dir: [0, -1, 0], corners: CUBE_CORNERS.ny, shade: 0.5, pick: 'bottom' },
  { key: 'pz', dir: [0, 0, 1], corners: CUBE_CORNERS.pz, shade: 0.81, pick: 'side' },
  { key: 'nz', dir: [0, 0, -1], corners: CUBE_CORNERS.nz, shade: 0.76, pick: 'side' },
];

/**
 * A single cube centred on the origin, with baked face shading and atlas UVs. Used for the block a
 * player carries in the HUD's little previews and for the debris the twist throws around.
 */
export function buildBlockGeometry(id, atlas) {
  const info = BLOCKS[id] ?? BLOCKS[1];
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  for (const face of FACES) {
    const tile = info.tex[face.pick] ?? info.tex.side;
    const [u0, v0, u1, v1] = atlas.uv(tile);
    const base = positions.length / 3;
    for (const [cx, cy, cz] of face.corners) {
      positions.push(cx - 0.5, cy - 0.5, cz - 0.5);
      normals.push(face.dir[0], face.dir[1], face.dir[2]);
      colors.push(face.shade, face.shade, face.shade);
    }
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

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
  constructor(seed = 7) {
    this.size = WORLD.size;
    this.height = WORLD.height;
    this.chunkSize = WORLD.chunk;
    this.seed = Math.floor(seed) || 7;
    this.random = makeRandom(this.seed);
    this.voxels = new Uint8Array(this.size * this.height * this.size);
    this.shards = new Set();
    this.chunks = [];
    this.chunkLookup = new Map();
    this.group = new THREE.Group();
    this.group.name = 'island';
    this.material = null;
    this.atlas = null;
    this.dirtyQueue = new Set();

    this.#generate();
  }

  // ---- voxel access -------------------------------------------------------------------------

  index(x, y, z) {
    return (y * this.size + z) * this.size + x;
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.size && y < this.height && z < this.size;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return BLOCK.AIR;
    return this.voxels[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    return this.get(x, y, z) !== BLOCK.AIR;
  }

  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return false;
    const at = this.index(x, y, z);
    if (this.voxels[at] === id) return false;
    this.voxels[at] = id;
    if (id === BLOCK.AIR) this.shards.delete(this.shardKey(x, y, z));
    this.#markDirty(x, z);
    return true;
  }

  shardKey(x, y, z) {
    return `${x},${y},${z}`;
  }

  hasShard(x, y, z) {
    return this.shards.has(this.shardKey(x, y, z));
  }

  #markDirty(x, z) {
    const cs = this.chunkSize;
    const cx = Math.floor(x / cs);
    const cz = Math.floor(z / cs);
    const lx = x - cx * cs;
    const lz = z - cz * cs;
    this.dirtyQueue.add(`${cx},${cz}`);
    if (lx === 0) this.dirtyQueue.add(`${cx - 1},${cz}`);
    if (lx === cs - 1) this.dirtyQueue.add(`${cx + 1},${cz}`);
    if (lz === 0) this.dirtyQueue.add(`${cx},${cz - 1}`);
    if (lz === cs - 1) this.dirtyQueue.add(`${cx},${cz + 1}`);
    if (lx === 0 && lz === 0) this.dirtyQueue.add(`${cx - 1},${cz - 1}`);
    if (lx === cs - 1 && lz === cs - 1) this.dirtyQueue.add(`${cx + 1},${cz + 1}`);
    if (lx === 0 && lz === cs - 1) this.dirtyQueue.add(`${cx - 1},${cz + 1}`);
    if (lx === cs - 1 && lz === 0) this.dirtyQueue.add(`${cx + 1},${cz - 1}`);
  }

  // ---- generation ---------------------------------------------------------------------------

  #generate() {
    const r = this.random;
    const size = this.size;
    const cx = size / 2;
    const cz = size / 2;
    const radius = size * 0.455;
    const wobble = makeNoise2D(this.seed + 31, 15);
    const hills = makeNoise2D(this.seed + 77, 21);
    const baseNoise = makeNoise2D(this.seed + 113, 17);
    const strata = makeNoise2D(this.seed + 211, 5);
    const topAt = new Int16Array(size * size).fill(-1);

    for (let x = 0; x < size; x++) {
      for (let z = 0; z < size; z++) {
        const dx = (x - cx) / radius;
        const dz = (z - cz) / radius;
        let dist = Math.hypot(dx, dz);
        dist += (fbm(wobble, x, z, 3, 0.55) - 0.5) * 0.34;
        if (dist > 1) continue;

        const rim = Math.pow(Math.min(1, dist), 2.1);
        const hilly = fbm(hills, x * 0.6, z * 0.6, 4, 0.5);
        const top = Math.max(8, Math.floor(22 + hilly * 10 - rim * 8));
        const body = 7 + fbm(baseNoise, x * 1.4, z * 1.4, 3, 0.5) * 5 + (1 - dist) * 15;
        const bottom = Math.max(2, Math.floor(top - body));
        topAt[z * size + x] = top;

        for (let y = bottom; y <= top; y++) {
          const depth = top - y;
          let id;
          if (depth <= 1 && y > bottom + 2) {
            id = BLOCK.LOAM;
          } else if (y <= bottom + 1) {
            id = BLOCK.WARDEN;
          } else if (depth <= 4 && y > bottom + 2) {
            id = strata(x * 2, y, z * 2) > 0.68 && depth > 2 ? BLOCK.SLATE : BLOCK.LOAM;
          } else {
            const vein = strata(x * 1.7 + y * 0.8, z * 1.7 - y * 0.6);
            if (vein > 0.8) id = BLOCK.CHALK;
            else if (y < bottom + 10 || depth > 14) id = vein < 0.34 ? BLOCK.SHALE : BLOCK.SLATE;
            else id = vein > 0.47 ? BLOCK.SLATE : BLOCK.SHALE;
          }
          this.voxels[this.index(x, y, z)] = id;
        }
      }
    }

    // A few chalk boulders and slate outcrops scattered on the surface.
    for (let i = 0; i < 18; i++) {
      const x = intRange(r, 8, size - 9);
      const z = intRange(r, 8, size - 9);
      const top = topAt[z * size + x];
      if (top < 0) continue;
      const kind = chance(r, 0.5) ? BLOCK.CHALK : BLOCK.SLATE;
      const radiusBoulder = chance(r, 0.4) ? 2 : 1;
      for (let ox = -radiusBoulder; ox <= radiusBoulder; ox++) {
        for (let oz = -radiusBoulder; oz <= radiusBoulder; oz++) {
          for (let oy = 0; oy <= radiusBoulder; oy++) {
            if (Math.abs(ox) + Math.abs(oz) + oy > radiusBoulder + 1) continue;
            const bx = x + ox;
            const bz = z + oz;
            const by = top + oy;
            if (this.inside(bx, by, bz) && this.get(bx, by, bz) === BLOCK.AIR) {
              this.voxels[this.index(bx, by, bz)] = kind;
            }
          }
        }
      }
    }

    // Amberwood groves: a trunk with a ragged canopy around its crown.
    const groves = 16 + intRange(r, 0, 6);
    for (let i = 0; i < groves; i++) {
      const x = intRange(r, 6, size - 7);
      const z = intRange(r, 6, size - 7);
      const top = topAt[z * size + x];
      if (top < 0) continue;
      if (this.get(x, top, z) !== BLOCK.LOAM) continue;
      const trunk = 3 + intRange(r, 0, 3);
      for (let h = 1; h <= trunk; h++) {
        if (this.inside(x, top + h, z)) this.voxels[this.index(x, top + h, z)] = BLOCK.AMBERWOOD;
      }
      const cy = top + trunk + 1;
      for (let ox = -2; ox <= 2; ox++) {
        for (let oz = -2; oz <= 2; oz++) {
          for (let oy = -1; oy <= 2; oy++) {
            const d = Math.abs(ox) + Math.abs(oz) + Math.abs(oy) * 0.8;
            if (d > 3.2) continue;
            const bx = x + ox;
            const by = cy + oy;
            const bz = z + oz;
            if (this.inside(bx, by, bz) && this.get(bx, by, bz) === BLOCK.AIR) {
              this.voxels[this.index(bx, by, bz)] = BLOCK.CANOPY;
            }
          }
        }
      }
    }

    // Hide the shards deep in the rock, each one at least a few blocks from the next.
    let placed = 0;
    let attempts = 0;
    while (placed < 8 && attempts < 4000) {
      attempts++;
      const x = intRange(r, 10, size - 11);
      const z = intRange(r, 10, size - 11);
      const top = topAt[z * size + x];
      if (top < 4) continue;
      const y = intRange(r, 4, top - 2);
      const current = this.get(x, y, z);
      if (current !== BLOCK.SLATE && current !== BLOCK.SHALE && current !== BLOCK.LOAM) continue;
      if (y <= 5 || this.get(x, y + 1, z) === BLOCK.AIR) continue;
      this.voxels[this.index(x, y, z)] = BLOCK.SHARD;
      this.shards.add(this.shardKey(x, y, z));
      placed++;
    }
  }

  topSolidY(x, z) {
    for (let y = this.height - 1; y >= 0; y--) {
      if (this.get(x, y, z) !== BLOCK.AIR) return y;
    }
    return -1;
  }

  spawnPoint() {
    const c = Math.floor(this.size / 2);
    for (let ring = 0; ring < this.size / 2; ring++) {
      for (let ox = -ring; ox <= ring; ox++) {
        for (let oz = -ring; oz <= ring; oz++) {
          const x = c + ox;
          const z = c + oz;
          const top = this.topSolidY(x, z);
          if (top > 0 && this.get(x, top, z) === BLOCK.LOAM) {
            return new THREE.Vector3(x + 0.5, top + 1.4, z + 0.5);
          }
        }
      }
    }
    return new THREE.Vector3(c + 0.5, 30, c + 0.5);
  }

  shardList() {
    return [...this.shards].map((key) => {
      const [x, y, z] = key.split(',').map(Number);
      return { x, y, z };
    });
  }

  // ---- meshing ------------------------------------------------------------------------------

  attach(scene, atlas) {
    this.atlas = atlas;
    this.material = new THREE.MeshLambertMaterial({
      map: atlas.texture,
      vertexColors: true,
    });
    this.group.children.forEach((child) => {
      child.geometry?.dispose();
    });
    this.group.clear();
    this.chunks = [];
    this.chunkLookup.clear();
    const cs = this.chunkSize;
    for (let cx = 0; cx < this.size; cx += cs) {
      for (let cz = 0; cz < this.size; cz += cs) {
        const chunk = { cx, cz, mesh: null, dirty: true };
        this.chunks.push(chunk);
        this.chunkLookup.set(`${cx / cs},${cz / cs}`, chunk);
      }
    }
    for (const chunk of this.chunks) this.#buildChunk(chunk);
    scene.add(this.group);
    return this.group;
  }

  #buildChunk(chunk) {
    const { positions, normals, uvs, colors, indices } = this.#collectFaces(chunk);
    let geometry = chunk.mesh?.geometry;
    if (geometry) geometry.dispose();
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    if (chunk.mesh) {
      chunk.mesh.geometry = geometry;
    } else {
      chunk.mesh = new THREE.Mesh(geometry, this.material);
      chunk.mesh.frustumCulled = true;
      this.group.add(chunk.mesh);
    }
    chunk.dirty = false;
  }

  #collectFaces(chunk) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const colors = [];
    const indices = [];
    const cs = this.chunkSize;
    const atlas = this.atlas;

    for (let x = chunk.cx; x < Math.min(chunk.cx + cs, this.size); x++) {
      for (let z = chunk.cz; z < Math.min(chunk.cz + cs, this.size); z++) {
        for (let y = 0; y < this.height; y++) {
          const id = this.voxels[this.index(x, y, z)];
          if (id === BLOCK.AIR) continue;
          const info = BLOCKS[id];
          for (const face of FACES) {
            const nx = x + face.dir[0];
            const ny = y + face.dir[1];
            const nz = z + face.dir[2];
            if (this.get(nx, ny, nz) !== BLOCK.AIR) continue;
            const tile = info.tex[face.pick] ?? info.tex.side;
            const [u0, v0, u1, v1] = atlas.uv(tile);
            const base = positions.length / 3;
            for (const [ox, oy, oz] of face.corners) {
              positions.push(x + ox, y + oy, z + oz);
              normals.push(face.dir[0], face.dir[1], face.dir[2]);
              colors.push(face.shade, face.shade, face.shade);
            }
            uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }
    return { positions, normals, uvs, colors, indices };
  }

  rebuildDirty(limit = 3) {
    let done = 0;
    for (const key of this.dirtyQueue) {
      const chunk = this.chunkLookup.get(key);
      this.dirtyQueue.delete(key);
      if (!chunk) continue;
      this.#buildChunk(chunk);
      if (++done >= limit) break;
    }
  }

  // ---- picking ------------------------------------------------------------------------------

  raycast(origin, direction, maxDistance) {
    const dx = direction.x;
    const dy = direction.y;
    const dz = direction.z;
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
    const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
    const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
    const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
    const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

    const boundary = (o, cell, step) => {
      if (step > 0) return cell + 1 - o;
      if (step < 0) return o - cell;
      return Infinity;
    };
    let tMaxX = tDeltaX === Infinity ? Infinity : boundary(origin.x, x, stepX) * tDeltaX;
    let tMaxY = tDeltaY === Infinity ? Infinity : boundary(origin.y, y, stepY) * tDeltaY;
    let tMaxZ = tDeltaZ === Infinity ? Infinity : boundary(origin.z, z, stepZ) * tDeltaZ;

    let normal = { x: 0, y: 0, z: 0 };
    let travelled = 0;
    const guard = 256;
    for (let i = 0; i < guard; i++) {
      const id = this.get(x, y, z);
      if (id !== BLOCK.AIR) {
        return { x, y, z, id, normal, distance: travelled };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        travelled = tMaxX;
        tMaxX += tDeltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        travelled = tMaxY;
        tMaxY += tDeltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        z += stepZ;
        travelled = tMaxZ;
        tMaxZ += tDeltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
      if (travelled > maxDistance) return null;
      if (!this.inside(x, y, z) && y < 0) return null;
    }
    return null;
  }
}
