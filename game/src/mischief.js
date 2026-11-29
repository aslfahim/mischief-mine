// The twist. Roughly one block in three refuses to go quietly: it leans out of the hole and
// bounces away, bursts into a swarm of little cubes, or warps across the island and plants itself
// again. The pieces here are pure animation and world edits; the meter is the Quest's business.

import * as THREE from 'three';
import { BLOCK, HUES, WORLD } from './settings.js';

const MINI_SIZE = 0.3;
const BURST_COUNT = 9;

const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const miniGeometry = new THREE.BoxGeometry(MINI_SIZE, MINI_SIZE, MINI_SIZE);

export const MISCHIEF_KINDS = ['bounce', 'burst', 'warp'];

export class Mischief {
  constructor(scene, world, callbacks = {}) {
    this.scene = scene;
    this.world = world;
    this.callbacks = callbacks;
    this.pieces = [];
    this.materials = new Map();
    this.miniMaterials = new Map();
  }

  #material(id) {
    if (!this.materials.has(id)) {
      this.materials.set(id, new THREE.MeshLambertMaterial({ color: HUES[id] ?? 0x8bab5c }));
    }
    return this.materials.get(id);
  }

  #miniMaterial(id) {
    if (!this.miniMaterials.has(id)) {
      this.miniMaterials.set(id, new THREE.MeshLambertMaterial({ color: HUES[id] ?? 0x8bab5c }));
    }
    return this.miniMaterials.get(id);
  }

  /** Choose what a revolting block does. */
  pick() {
    return MISCHIEF_KINDS[Math.floor(Math.random() * MISCHIEF_KINDS.length)];
  }

  setWorld(world) {
    this.world = world;
  }

  /** Fire one of the three reactions for a block that just left the world. */
  play(kind, blockId, x, y, z) {
    if (!this.scene) return;
    if (kind === 'burst') this.#burst(blockId, x, y, z);
    else if (kind === 'warp') this.#warp(blockId, x, y, z);
    else this.#bounce(blockId, x, y, z);
  }

  #bounce(blockId, x, y, z) {
    const mesh = new THREE.Mesh(boxGeometry, this.#material(blockId));
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    mesh.rotation.set(0, (Math.random() - 0.5) * 0.4, 0);
    this.scene.add(mesh);
    const angle = Math.random() * Math.PI * 2;
    const shove = 2.4 + Math.random() * 2.2;
    this.pieces.push({
      kind: 'bounce',
      mesh,
      blockId,
      velocity: new THREE.Vector3(Math.cos(angle) * shove, 7.4 + Math.random() * 2.6, Math.sin(angle) * shove),
      spin: new THREE.Vector3(2.6, 3.4, 2.2),
      bounces: 0,
      age: 0,
      settled: false,
    });
  }

  #burst(blockId, x, y, z) {
    const origin = new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5);
    for (let i = 0; i < BURST_COUNT; i++) {
      const mesh = new THREE.Mesh(miniGeometry, this.#miniMaterial(blockId));
      const spread = Math.random() * Math.PI * 2;
      const lift = 0.4 + Math.random() * 0.9;
      mesh.position.copy(origin);
      this.scene.add(mesh);
      const speed = 2.2 + Math.random() * 3.4;
      this.pieces.push({
        kind: 'mini',
        mesh,
        velocity: new THREE.Vector3(Math.cos(spread) * speed, 3.2 + Math.random() * 3.6, Math.sin(spread) * speed),
        spin: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9),
        age: 0,
        life: 0.85 + Math.random() * 0.45,
        scale: MINI_SIZE + lift * 0.1,
      });
    }
    this.callbacks.onBurst?.({ x, y, z });
  }

  #warp(blockId, x, y, z) {
    const origin = new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5);
    const ghost = new THREE.Mesh(boxGeometry, this.#material(blockId));
    ghost.position.copy(origin);
    this.scene.add(ghost);
    this.pieces.push({ kind: 'vanish', mesh: ghost, age: 0, life: 0.3 });

    const spot = this.#findLanding();
    if (!spot) return;
    this.world.set(spot.x, spot.y, spot.z, blockId);
    this.world.rebuildDirty(4);

    const landing = new THREE.Mesh(boxGeometry, this.#material(blockId));
    landing.position.set(spot.x + 0.5, spot.y + 0.5, spot.z + 0.5);
    landing.scale.setScalar(0.25);
    this.scene.add(landing);
    this.pieces.push({ kind: 'arrive', mesh: landing, age: 0, life: 0.26 });
    this.callbacks.onWarp?.({ x: spot.x, y: spot.y, z: spot.z });
  }

  #findLanding() {
    for (let attempt = 0; attempt < 26; attempt++) {
      const x = 3 + Math.floor(Math.random() * (WORLD.size - 6));
      const z = 3 + Math.floor(Math.random() * (WORLD.size - 6));
      const top = this.world.topSolidY(x, z);
      if (top < 1 || top >= WORLD.height - 2) continue;
      if (this.world.get(x, top + 1, z) !== BLOCK.AIR) continue;
      return { x, y: top + 1, z };
    }
    return null;
  }

  #landed(position) {
    const below = Math.floor(position.y - 0.5 - 0.06);
    return this.world.isSolid(Math.floor(position.x), below, Math.floor(position.z));
  }

  #plant(piece) {
    const x = Math.floor(piece.mesh.position.x);
    const y = Math.floor(piece.mesh.position.y + 0.1);
    const z = Math.floor(piece.mesh.position.z);
    if (this.world.inside(x, y, z) && this.world.get(x, y, z) === BLOCK.AIR) {
      this.world.set(x, y, z, piece.blockId);
      this.world.rebuildDirty(3);
      return true;
    }
    // Wedged in rock: settle just above the surface instead.
    const surface = this.world.topSolidY(x, z);
    if (surface > 0 && surface + 1 < WORLD.height && this.world.get(x, surface + 1, z) === BLOCK.AIR) {
      this.world.set(x, surface + 1, z, piece.blockId);
      this.world.rebuildDirty(3);
      return true;
    }
    return false;
  }

  #remove(piece) {
    this.scene.remove(piece.mesh);
  }

  update(dt) {
    if (!this.pieces.length) return;
    const gravity = 24;
    const survivors = [];
    for (const piece of this.pieces) {
      piece.age += dt;
      if (piece.kind === 'bounce') {
        const mesh = piece.mesh;
        piece.velocity.y -= gravity * dt;
        const next = mesh.position.clone().addScaledVector(piece.velocity, dt);
        if (this.#landed(next) && piece.velocity.y < 0) {
          mesh.position.y = Math.floor(next.y - 0.5) + 1.5;
          piece.velocity.y *= -0.42;
          piece.velocity.x *= 0.62;
          piece.velocity.z *= 0.62;
          piece.bounces++;
          if (piece.bounces >= 3) {
            piece.settled = true;
            mesh.position.copy(next).setY(Math.floor(next.y - 0.5) + 1.5);
          }
        } else {
          mesh.position.copy(next);
        }
        mesh.rotation.x += piece.spin.x * dt;
        mesh.rotation.y += piece.spin.y * dt;
        mesh.rotation.z += piece.spin.z * dt;
        if (piece.settled) {
          if (this.#plant(piece)) {
            this.#remove(piece);
            continue;
          }
          if (piece.age > 3.4) {
            this.#remove(piece);
            continue;
          }
        }
        if (piece.age > 6) {
          this.#remove(piece);
          continue;
        }
      } else if (piece.kind === 'mini') {
        const mesh = piece.mesh;
        piece.velocity.y -= gravity * dt;
        const next = mesh.position.clone().addScaledVector(piece.velocity, dt);
        if (this.#landed(next) && piece.velocity.y < 0) {
          piece.velocity.y *= -0.28;
          piece.velocity.x *= 0.5;
          piece.velocity.z *= 0.5;
          if (Math.abs(piece.velocity.y) < 1.4) piece.velocity.set(0, 0, 0);
        } else {
          mesh.position.copy(next);
        }
        mesh.rotation.x += piece.spin.x * dt;
        mesh.rotation.y += piece.spin.y * dt;
        const fade = Math.min(1, (piece.life - piece.age) / 0.28);
        mesh.scale.setScalar(Math.max(0.02, fade));
        if (piece.age >= piece.life) {
          this.#remove(piece);
          continue;
        }
      } else if (piece.kind === 'vanish') {
        const t = 1 - Math.min(1, piece.age / piece.life);
        piece.mesh.scale.setScalar(Math.max(0.02, t));
        piece.mesh.rotation.y += 7 * dt;
        if (piece.age >= piece.life) {
          this.#remove(piece);
          continue;
        }
      } else if (piece.kind === 'arrive') {
        const t = Math.min(1, piece.age / piece.life);
        piece.mesh.scale.setScalar(0.25 + 0.75 * t);
        if (piece.age >= piece.life) {
          this.#remove(piece);
          continue;
        }
      }
      survivors.push(piece);
    }
    this.pieces = survivors;
  }

  clear() {
    for (const piece of this.pieces) this.scene.remove(piece.mesh);
    this.pieces = [];
  }
}
