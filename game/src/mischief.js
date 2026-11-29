// The twist: blocks that will not be collected. One in three mined blocks either springs away,
// bursts into mini-blocks, or warps to another patch of ground and plants itself again.

import * as THREE from 'three';
import { BLOCK, MISCHIEF_CHANCE, HUES } from './settings.js';
import { buildBlockGeometry } from './terrain.js';

// The effects module owns no sound: main.js plays each reaction's cue once, beside its toast and
// shake. Calling sfx here too made every bounce, burst and warp play twice.

const GRAVITY = 24;
const CRUMB_CAP = 190;

export class Mischief {
  constructor(scene, world, atlas) {
    this.world = world;
    this.atlas = atlas;
    this.group = new THREE.Group();
    this.group.name = 'mischief-effects';
    scene.add(this.group);
    this.material = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true });
    this.geometryCache = new Map();
    this.flying = [];
    this.crumbs = [];
    this.flashes = [];
    this.time = 0;
    this.flashGeometry = new THREE.SphereGeometry(1, 12, 8);
  }

  /** Wipe every effect and reset kind counters between runs. */
  clear() {
    for (const item of this.flying) this.group.remove(item.mesh);
    for (const crumb of this.crumbs) this.group.remove(crumb.mesh);
    for (const flash of this.flashes) {
      this.group.remove(flash.mesh);
      flash.mesh.material.dispose();
    }
    this.flying.length = 0;
    this.crumbs.length = 0;
    this.flashes.length = 0;
  }

  geometryFor(id) {
    if (this.geometryCache.has(id)) return this.geometryCache.get(id);
    const geometry = buildBlockGeometry(id, this.atlas);
    this.geometryCache.set(id, geometry);
    return geometry;
  }

  /**
   * Roll for mischief on a freshly mined block. Returns the kind that happened, or null when the
   * block behaved and can be collected.
   */
  attempt(x, y, z, id, playerPosition) {
    if (id === BLOCK.PRISM || id === BLOCK.WARDENSTONE) return null;
    if (Math.random() > MISCHIEF_CHANCE) return null;
    const roll = Math.random();
    if (roll < 0.4) {
      this.bounce(x, y, z, id, playerPosition);
      return 'bounce';
    }
    if (roll < 0.73) {
      this.burst(x, y, z, id);
      return 'burst';
    }
    if (this.warp(x, y, z, id, playerPosition)) return 'warp';
    this.burst(x, y, z, id);
    return 'burst';
  }

  /** Force a specific reaction; the screenshot stages use this so a scene always shows the twist. */
  force(kind, x, y, z, id, playerPosition) {
    if (kind === 'bounce') this.bounce(x, y, z, id, playerPosition);
    else if (kind === 'warp') {
      if (!this.warp(x, y, z, id, playerPosition)) this.burst(x, y, z, id);
    } else this.burst(x, y, z, id);
  }

  blockMesh(id) {
    const mesh = new THREE.Mesh(this.geometryFor(id), this.material);
    mesh.scale.setScalar(0.96);
    this.group.add(mesh);
    return mesh;
  }

  bounce(x, y, z, id, playerPosition) {
    const mesh = this.blockMesh(id);
    mesh.position.set(x + 0.5, y + 0.55, z + 0.5);

    let awayX = x + 0.5 - playerPosition.x;
    let awayZ = z + 0.5 - playerPosition.z;
    const length = Math.hypot(awayX, awayZ);
    if (length < 0.01) {
      const angle = Math.random() * Math.PI * 2;
      awayX = Math.cos(angle);
      awayZ = Math.sin(angle);
    } else {
      awayX /= length;
      awayZ /= length;
    }

    this.flying.push({
      kind: 'bounce',
      mesh,
      velocity: new THREE.Vector3(
        awayX * 3.4 + (Math.random() - 0.5) * 1.5,
        5.2 + Math.random() * 1.6,
        awayZ * 3.4 + (Math.random() - 0.5) * 1.5,
      ),
      spin: new THREE.Vector3(
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 10,
      ),
      life: 3.4,
      maxLife: 3.4,
    });
  }

  burst(x, y, z, id) {
    this.spawnCrumbs(x + 0.5, y + 0.5, z + 0.5, id, 17, 5.2, 0.3);
    const material = new THREE.MeshBasicMaterial({
      color: HUES.ember,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flash = new THREE.Mesh(this.flashGeometry, material);
    flash.position.set(x + 0.5, y + 0.5, z + 0.5);
    flash.scale.setScalar(0.5);
    this.group.add(flash);
    this.flashes.push({ mesh: flash, life: 0.3, maxLife: 0.3 });
  }

  warp(x, y, z, id, playerPosition) {
    const destination = this.world.openSpotNear(x, z);
    if (!destination) return false;

    const mesh = this.blockMesh(id);
    const from = new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5);
    mesh.position.copy(from);
    this.spawnCrumbs(from.x, from.y, from.z, id, 6, 1.7, 0.1);

    this.flying.push({
      kind: 'warp',
      mesh,
      id,
      from,
      to: new THREE.Vector3(destination.x + 0.5, destination.y + 0.5, destination.z + 0.5),
      destination,
      playerPosition,
      elapsed: 0,
      duration: 0.55,
      trailClock: 0,
    });
    return true;
  }

  spawnCrumbs(x, y, z, id, count, power, size) {
    if (this.crumbs.length > CRUMB_CAP) return;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.geometryFor(id), this.material);
      const angle = Math.random() * Math.PI * 2;
      const spread = Math.random() * power;
      const scale = size * (0.55 + Math.random() * 0.8);
      mesh.position.set(x + (Math.random() - 0.5) * 0.5, y + (Math.random() - 0.5) * 0.5, z + (Math.random() - 0.5) * 0.5);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      mesh.scale.setScalar(scale);
      this.group.add(mesh);

      const life = 0.65 + Math.random() * 0.65;
      this.crumbs.push({
        mesh,
        baseScale: scale,
        velocity: new THREE.Vector3(
          Math.cos(angle) * spread,
          power * (0.35 + Math.random() * 0.9),
          Math.sin(angle) * spread,
        ),
        spin: new THREE.Vector3((Math.random() - 0.5) * 13, (Math.random() - 0.5) * 13, (Math.random() - 0.5) * 13),
        life,
        maxLife: life,
      });
    }
  }

  update(dt) {
    this.time += dt;
    this.updateFlying(dt);
    this.updateCrumbs(dt);
    this.updateFlashes(dt);
  }

  updateFlying(dt) {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const item = this.flying[i];
      item.life -= dt;

      if (item.kind === 'warp') {
        item.elapsed += dt;
        const k = Math.min(1, item.elapsed / item.duration);
        const eased = k * k * (3 - 2 * k);
        item.mesh.position.lerpVectors(item.from, item.to, eased);
        item.mesh.position.y += Math.sin(Math.PI * k) * 2.7;
        item.mesh.rotation.y += dt * 10;
        item.mesh.rotation.x += dt * 6;
        item.mesh.scale.setScalar(0.96 * (1 - k * 0.35));

        item.trailClock -= dt;
        if (item.trailClock <= 0 && k < 0.9) {
          item.trailClock = 0.045;
          this.spawnCrumbs(item.mesh.position.x, item.mesh.position.y, item.mesh.position.z, item.id, 1, 0.6, 0.08);
        }

        if (k >= 1) {
          this.group.remove(item.mesh);
          this.flying.splice(i, 1);
          const dest = item.destination;
          if (this.world.get(dest.x, dest.y, dest.z) === BLOCK.AIR) {
            this.world.set(dest.x, dest.y, dest.z, item.id, true);
            this.spawnCrumbs(dest.x + 0.5, dest.y + 0.5, dest.z + 0.5, item.id, 6, 1.5, 0.1);
          }
        }
        continue;
      }

      if (item.life <= 0) {
        this.group.remove(item.mesh);
        this.flying.splice(i, 1);
        continue;
      }

      const vel = item.velocity;
      vel.y -= GRAVITY * dt;
      const mesh = item.mesh;
      const radius = 0.44;

      mesh.position.x += vel.x * dt;
      if (this.world.boxHits(mesh.position.x - radius, mesh.position.y - radius, mesh.position.z - radius, mesh.position.x + radius, mesh.position.y + radius, mesh.position.z + radius)) {
        mesh.position.x -= vel.x * dt;
        vel.x *= -0.4;
      }
      mesh.position.z += vel.z * dt;
      if (this.world.boxHits(mesh.position.x - radius, mesh.position.y - radius, mesh.position.z - radius, mesh.position.x + radius, mesh.position.y + radius, mesh.position.z + radius)) {
        mesh.position.z -= vel.z * dt;
        vel.z *= -0.4;
      }
      mesh.position.y += vel.y * dt;
      if (this.world.boxHits(mesh.position.x - radius, mesh.position.y - radius, mesh.position.z - radius, mesh.position.x + radius, mesh.position.y + radius, mesh.position.z + radius)) {
        mesh.position.y -= vel.y * dt;
        if (vel.y < 0) {
          vel.y = Math.max(2.2, Math.abs(vel.y) * 0.55);
          vel.x *= 0.82;
          vel.z *= 0.82;
        } else {
          vel.y *= -0.35;
        }
      }

      mesh.rotation.x += item.spin.x * dt;
      mesh.rotation.y += item.spin.y * dt;
      mesh.rotation.z += item.spin.z * dt;
      if (item.life < 0.7) mesh.scale.setScalar(Math.max(0.02, 0.96 * (item.life / 0.7)));
    }
  }

  updateCrumbs(dt) {
    for (let i = this.crumbs.length - 1; i >= 0; i--) {
      const crumb = this.crumbs[i];
      crumb.life -= dt;
      if (crumb.life <= 0) {
        this.group.remove(crumb.mesh);
        this.crumbs.splice(i, 1);
        continue;
      }
      crumb.velocity.y -= 26 * dt;
      const pos = crumb.mesh.position;
      const radius = crumb.baseScale * 0.5;

      pos.x += crumb.velocity.x * dt;
      if (this.world.boxHits(pos.x - radius, pos.y - radius, pos.z - radius, pos.x + radius, pos.y + radius, pos.z + radius)) {
        pos.x -= crumb.velocity.x * dt;
        crumb.velocity.x *= -0.3;
      }
      pos.z += crumb.velocity.z * dt;
      if (this.world.boxHits(pos.x - radius, pos.y - radius, pos.z - radius, pos.x + radius, pos.y + radius, pos.z + radius)) {
        pos.z -= crumb.velocity.z * dt;
        crumb.velocity.z *= -0.3;
      }
      pos.y += crumb.velocity.y * dt;
      if (this.world.boxHits(pos.x - radius, pos.y - radius, pos.z - radius, pos.x + radius, pos.y + radius, pos.z + radius)) {
        pos.y -= crumb.velocity.y * dt;
        crumb.velocity.y *= -0.25;
        crumb.velocity.x *= 0.78;
        crumb.velocity.z *= 0.78;
      }

      crumb.mesh.rotation.x += crumb.spin.x * dt;
      crumb.mesh.rotation.y += crumb.spin.y * dt;
      crumb.mesh.rotation.z += crumb.spin.z * dt;
      const fade = Math.min(1, crumb.life / 0.4);
      crumb.mesh.scale.setScalar(crumb.baseScale * Math.max(0.02, fade));
    }
  }

  updateFlashes(dt) {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const flash = this.flashes[i];
      flash.life -= dt;
      if (flash.life <= 0) {
        this.group.remove(flash.mesh);
        flash.mesh.material.dispose();
        this.flashes.splice(i, 1);
        continue;
      }
      const k = 1 - flash.life / flash.maxLife;
      flash.mesh.scale.setScalar(0.5 + k * 2.8);
      flash.mesh.material.opacity = (1 - k) * 0.7;
    }
  }
}
