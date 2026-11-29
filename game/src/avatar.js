// The player's body and camera rig: a 1.78-block capsule that walks, sprints, jumps and is stopped
// by the voxels it would otherwise walk through.

import * as THREE from 'three';
import { COYOTE_TIME, LOOK_SENSITIVITY, PLAYER, WORLD } from './settings.js';

const EPS = 1e-4;

export class Avatar {
  constructor(world) {
    this.world = world;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.eyePos = new THREE.Vector3();
    this.yaw = 0.6;
    this.pitch = -0.1;
    this.onGround = false;
    this.walking = false;
    this.sprinting = false;
    this.bob = 0;
    this.bobPhase = 0;
    this.airTime = 0;
    this.spawn();
  }

  /** Place the body on the highest solid block near the middle of the island. */
  spawn() {
    const cx = Math.floor(WORLD.size / 2);
    const cz = Math.floor(WORLD.size / 2);
    let best = null;
    for (let radius = 0; radius < 10 && !best; radius++) {
      for (let dz = -radius; dz <= radius && !best; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const x = cx + dx;
          const z = cz + dz;
          const top = this.world.surfaceY(x, z);
          if (top < 4) continue;
          const head = this.world.get(x, top + 1, z);
          const head2 = this.world.get(x, top + 2, z);
          if (head === 0 && head2 === 0) {
            best = { x: x + 0.5, y: top + 1.02, z: z + 0.5 };
            break;
          }
        }
      }
    }
    const point = best ?? { x: cx + 0.5, y: this.world.surfaceY(cx, cz) + 1.02, z: cz + 0.5 };
    this.pos.set(point.x, point.y, point.z);
    this.vel.set(0, 0, 0);
    this.eyePos.set(this.pos.x, this.pos.y + PLAYER.eye, this.pos.z);
  }

  look(dx, dy, sensitivity = LOOK_SENSITIVITY) {
    this.yaw -= dx * sensitivity;
    this.pitch -= dy * sensitivity;
    this.pitch = Math.max(-1.52, Math.min(1.52, this.pitch));
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }

  update(dt, input) {
    let moveX = 0;
    let moveZ = 0;
    if (input.forward) { moveX -= Math.sin(this.yaw); moveZ -= Math.cos(this.yaw); }
    if (input.back) { moveX += Math.sin(this.yaw); moveZ += Math.cos(this.yaw); }
    if (input.left) { moveX -= Math.cos(this.yaw); moveZ += Math.sin(this.yaw); }
    if (input.right) { moveX += Math.cos(this.yaw); moveZ -= Math.sin(this.yaw); }

    const length = Math.hypot(moveX, moveZ);
    if (length > 0) {
      moveX /= length;
      moveZ /= length;
    }
    this.walking = length > 0;
    this.sprinting = !!input.sprint && this.walking;

    const speed = this.sprinting ? PLAYER.sprint : PLAYER.walk;
    const control = this.onGround ? 13 : 4;
    const blend = Math.min(1, control * dt);
    this.vel.x += (moveX * speed - this.vel.x) * blend;
    this.vel.z += (moveZ * speed - this.vel.z) * blend;

    // Coyote time: a jump pressed just after stepping off an edge still fires, so walking off a
    // terrace is forgiving instead of a free fall.
    if (input.jump && (this.onGround || this.airTime <= COYOTE_TIME)) {
      this.vel.y = PLAYER.jump;
      this.onGround = false;
      this.airTime = COYOTE_TIME + 1;
    }
    this.vel.y = Math.max(-42, this.vel.y - PLAYER.gravity * dt);

    this.moveAxis('x', this.vel.x * dt);
    this.moveAxis('z', this.vel.z * dt);
    this.onGround = false;
    this.moveAxis('y', this.vel.y * dt);
    this.airTime = this.onGround ? 0 : this.airTime + dt;

    const horizontal = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && horizontal > 0.5) {
      this.bobPhase += dt * (this.sprinting ? 12 : 8.4);
      this.bob += (Math.sin(this.bobPhase) * 0.032 - this.bob) * Math.min(1, dt * 16);
    } else {
      this.bob += (0 - this.bob) * Math.min(1, dt * 10);
    }

    this.eyePos.set(this.pos.x, this.pos.y + PLAYER.eye + this.bob, this.pos.z);
    if (this.pos.y < -8) this.spawn();
  }

  bounds() {
    return {
      minX: this.pos.x - PLAYER.halfWidth,
      maxX: this.pos.x + PLAYER.halfWidth,
      minY: this.pos.y,
      maxY: this.pos.y + PLAYER.height,
      minZ: this.pos.z - PLAYER.halfWidth,
      maxZ: this.pos.z + PLAYER.halfWidth,
    };
  }

  moveAxis(axis, amount) {
    if (amount === 0) return;
    this.pos[axis] += amount;
    const b = this.bounds();
    if (!this.world.boxHits(b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ)) return;

    // Movement per step is under a fifth of a block, so reverting the axis is enough: the body
    // stops flush against the voxel and gravity settles it on the next step.
    this.pos[axis] -= amount;
    if (axis === 'y') {
      if (amount < 0) this.onGround = true;
      this.vel.y = 0;
    } else {
      this.vel[axis] = 0;
    }
  }

  intersectsBlock(x, y, z) {
    const b = this.bounds();
    return b.maxX > x && b.minX < x + 1 && b.maxY > y && b.minY < y + 1 && b.maxZ > z && b.minZ < z + 1;
  }

  /** The block under the crosshair, or null. */
  aim(world, reach) {
    const direction = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    return world.raycast(this.eyePos, direction, reach);
  }
}
