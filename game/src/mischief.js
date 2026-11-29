// The twist, made visible. When a block refuses to be collected it either springs out of its hole and
// rattles off the rock (bounce), shatters into a swarm of little cubes (burst), or blinks to another
// patch of the island and plants itself there (warp). Every effect here is a temporary mesh with its
// own small physics; the world owns the real blocks, this module owns the theatre.

import * as THREE from 'three';
import { BLOCK, MISCHIEF_CHANCE, HUES } from './settings.js';
import { buildBlockGeometry } from './terrain.js';

export class Mischief {
  constructor(scene, atlas, world) {
    this.scene = scene;
    this.atlas = atlas;
    this.world = world;
    this.effects = [];
    this.geometryCache = new Map();
    this.blockMaterials = new Map();
    this.sparkGeometry = new THREE.BoxGeometry(0.26, 0.26, 0.26);
    this.random = Math.random;
  }

  setWorld(world) {
    this.world = world;
  }

  clear() {
    for (const effect of this.effects) this.#remove(effect);
    this.effects.length = 0;
  }

  #geometry(id) {
    if (!this.geometryCache.has(id)) {
      this.geometryCache.set(id, buildBlockGeometry(id, this.atlas));
    }
    return this.geometryCache.get(id);
  }

  #blockMaterial(id) {
    if (!this.blockMaterials.has(id)) {
      this.blockMaterials.set(
        id,
        new THREE.MeshLambertMaterial({
          map: this.atlas.texture,
          vertexColors: true,
        }),
      );
    }
    return this.blockMaterials.get(id);
  }

  /** Roll the dice: should this block misbehave, and if so how? */
  roll() {
    if (Math.random() >= MISCHIEF_CHANCE) return null;
    const options = ['bounce', 'burst', 'warp'];
    return options[Math.floor(Math.random() * options.length)];
  }

  /**
   * Set an effect loose at a block that has just been broken. Returns `{ kind, landed }`, where
   * `landed` is the new block position for a warp, or null.
   */
  play(kind, id, x, y, z) {
    if (kind === 'bounce') {
      this.#bounce(id, x, y, z);
      return { kind, landed: null };
    }
    if (kind === 'burst') {
      this.#burst(id, x, y, z);
      return { kind, landed: null };
    }
    const landed = this.#warp(id, x, y, z);
    return { kind: 'warp', landed };
  }

  #bounce(id, x, y, z) {
    const mesh = new THREE.Mesh(this.#geometry(id), this.#blockMaterial(id));
    mesh.scale.setScalar(0.92);
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.scene.add(mesh);
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * 3;
    this.effects.push({
      kind: 'bounce',
      mesh,
      velocity: new THREE.Vector3(Math.cos(angle) * speed, 6.5 + Math.random() * 3, Math.sin(angle) * speed),
      spin: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
      life: 2.6,
      age: 0,
      bounces: 0,
    });
  }

  #burst(id, x, y, z) {
    const color = HUES[id] ?? 0xd8d4c0;
    const count = 9 + Math.floor(Math.random() * 5);
    for (let i = 0; i < count; i++) {
      const material = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.sparkGeometry, material);
      const scale = 0.6 + Math.random() * 1.1;
      mesh.scale.setScalar(scale);
      mesh.position.set(x + 0.5 + (Math.random() - 0.5) * 0.6, y + 0.5 + (Math.random() - 0.5) * 0.6, z + 0.5 + (Math.random() - 0.5) * 0.6);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.scene.add(mesh);
      const angle = Math.random() * Math.PI * 2;
      const outward = 2.4 + Math.random() * 4.4;
      this.effects.push({
        kind: 'spark',
        mesh,
        ownedMaterial: true,
        velocity: new THREE.Vector3(Math.cos(angle) * outward, 2 + Math.random() * 6, Math.sin(angle) * outward),
        spin: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        life: 1.1 + Math.random() * 0.5,
        age: 0,
      });
    }
  }

  #warp(id, x, y, z) {
    // A ghost of the block collapses where it stood…
    const ghost = new THREE.Mesh(this.#geometry(id), this.#blockMaterial(id));
    ghost.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.scene.add(ghost);
    this.effects.push({ kind: 'ghost', mesh: ghost, life: 0.5, age: 0, velocity: new THREE.Vector3(0, 1.2, 0) });

    // …and it reappears on the surface somewhere else nearby.
    const world = this.world;
    const center = Math.floor(world.size / 2);
    let landed = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 7 + Math.random() * 22;
      const tx = Math.floor(center + Math.cos(angle) * radius);
      const tz = Math.floor(center + Math.sin(angle) * radius);
      const top = world.topSolidY(tx, tz);
      if (top < 1) continue;
      if (Math.abs(tx - x) + Math.abs(tz - z) < 5) continue;
      if (world.get(tx, top, tz) === BLOCK.SHARD || world.get(tx, top, tz) === BLOCK.WARDEN) continue;
      if (world.get(tx, top + 1, tz) !== BLOCK.AIR) continue;
      if (world.set(tx, top + 1, tz, id)) {
        landed = { x: tx, y: top + 1, z: tz };
        break;
      }
    }

    if (landed) {
      for (let i = 0; i < 7; i++) {
        const material = new THREE.MeshBasicMaterial({ color: HUES[BLOCK.SHARD], transparent: true, opacity: 0.9 });
        const mesh = new THREE.Mesh(this.sparkGeometry, material);
        mesh.position.set(landed.x + 0.5, landed.y + 0.5, landed.z + 0.5);
        mesh.scale.setScalar(0.4 + Math.random() * 0.5);
        this.scene.add(mesh);
        const angle = Math.random() * Math.PI * 2;
        this.effects.push({
          kind: 'spark',
          mesh,
          ownedMaterial: true,
          velocity: new THREE.Vector3(Math.cos(angle) * 2.2, 1 + Math.random() * 2.4, Math.sin(angle) * 2.2),
          spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
          life: 0.6,
          age: 0,
        });
      }
    }
    return landed;
  }

  update(dt) {
    const world = this.world;
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i];
      effect.age += dt;
      const mesh = effect.mesh;

      if (effect.kind === 'bounce') {
        effect.velocity.y -= 20 * dt;
        const next = mesh.position.clone().addScaledVector(effect.velocity, dt);
        const below = world.get(Math.floor(next.x), Math.floor(next.y - 0.5), Math.floor(next.z));
        if (below !== BLOCK.AIR && effect.velocity.y < 0) {
          effect.velocity.y = -effect.velocity.y * 0.58;
          effect.velocity.x *= 0.78;
          effect.velocity.z *= 0.78;
          effect.bounces++;
          next.y = Math.floor(next.y - 0.5) + 1.52;
          if (effect.bounces > 2) {
            effect.velocity.x *= 1.4;
            effect.velocity.z *= 1.4;
          }
        }
        const side = world.get(Math.floor(next.x + Math.sign(effect.velocity.x) * 0.5), Math.floor(next.y), Math.floor(next.z));
        if (side !== BLOCK.AIR) effect.velocity.x *= -0.6;
        const depth = world.get(Math.floor(next.x), Math.floor(next.y), Math.floor(next.z + Math.sign(effect.velocity.z) * 0.5));
        if (depth !== BLOCK.AIR) effect.velocity.z *= -0.6;
        mesh.position.copy(next);
      } else if (effect.kind === 'spark') {
        effect.velocity.y -= 17 * dt;
        mesh.position.addScaledVector(effect.velocity, dt);
        const ground = world.get(Math.floor(mesh.position.x), Math.floor(mesh.position.y - 0.1), Math.floor(mesh.position.z));
        if (ground !== BLOCK.AIR) {
          mesh.position.y = Math.floor(mesh.position.y - 0.1) + 0.55;
          effect.velocity.y *= -0.35;
          effect.velocity.x *= 0.7;
          effect.velocity.z *= 0.7;
          effect.spin.multiplyScalar(0.6);
        }
      } else if (effect.kind === 'ghost') {
        mesh.position.addScaledVector(effect.velocity, dt);
      }

      if (effect.spin) {
        mesh.rotation.x += effect.spin.x * dt;
        mesh.rotation.y += effect.spin.y * dt;
        mesh.rotation.z += effect.spin.z * dt;
      }
      if (effect.kind === 'ghost') {
        const t = Math.min(1, effect.age / effect.life);
        mesh.scale.setScalar(Math.max(0.01, 1 - t));
        mesh.rotation.y += dt * 6;
      } else {
        const left = effect.life - effect.age;
        if (left < 0.28) mesh.scale.multiplyScalar(Math.max(0.01, left / 0.28) * 0.96);
        if (mesh.material.transparent && mesh.material.opacity !== undefined) {
          mesh.material.opacity = Math.min(1, Math.max(0, left / 0.28));
        }
      }

      if (effect.age >= effect.life || mesh.position.y < -20) {
        this.#remove(effect);
        this.effects.splice(i, 1);
      }
    }
  }

  #remove(effect) {
    this.scene.remove(effect.mesh);
    // Shared block materials are cached for reuse; only the per-spark materials belong to one effect.
    if (effect.ownedMaterial && effect.mesh.material?.dispose) effect.mesh.material.dispose();
  }
}
