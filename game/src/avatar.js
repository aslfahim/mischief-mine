// The body you walk the mine with: a first-person capsule-ish box, velocity with a little inertia,
// gravity, coyote-time jumps, and axis-by-axis collision that keeps you from clipping through rock.
// It owns yaw and pitch; the camera is simply told where the eyes ended up each frame.

import * as THREE from 'three';
import { COYOTE_TIME, LOOK_SENSITIVITY, PLAYER, WORLD } from './settings.js';

export class Avatar {
  constructor(world) {
    this.world = world;
    this.position = world.spawnPoint();
    this.velocity = new THREE.Vector3();
    this.yaw = Math.PI * 0.25;
    this.pitch = -0.08;
    this.onGround = true;
    this.coyote = COYOTE_TIME;
    this.eyePosition = new THREE.Vector3();
  }

  respawn(world = this.world) {
    this.world = world;
    this.position.copy(world.spawnPoint());
    this.velocity.set(0, 0, 0);
    this.yaw = Math.PI * 0.25;
    this.pitch = -0.08;
    this.onGround = true;
    this.coyote = COYOTE_TIME;
  }

  look(dx, dy) {
    this.yaw -= dx * LOOK_SENSITIVITY;
    this.pitch -= dy * LOOK_SENSITIVITY;
    const limit = Math.PI / 2 - 0.02;
    if (this.pitch > limit) this.pitch = limit;
    if (this.pitch < -limit) this.pitch = -limit;
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }

  forwardVector(out = new THREE.Vector3()) {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  /** Walk direction in world space, ignoring pitch, for the compass and the HUD. */
  heading() {
    const deg = (-this.yaw * 180) / Math.PI;
    return ((deg % 360) + 360) % 360;
  }

  update(dt, keys) {
    const world = this.world;
    const speed = keys.sprint ? PLAYER.sprint : PLAYER.walk;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);

    let ix = 0;
    let iz = 0;
    if (keys.forward) iz -= 1;
    if (keys.back) iz += 1;
    if (keys.left) ix -= 1;
    if (keys.right) ix += 1;

    const wishX = -sin * -iz + cos * ix;
    const wishZ = -cos * -iz - sin * ix;
    const wishLength = Math.hypot(wishX, wishZ);
    const targetX = wishLength > 0 ? (wishX / wishLength) * speed : 0;
    const targetZ = wishLength > 0 ? (wishZ / wishLength) * speed : 0;

    const accel = this.onGround ? 14 : 4.5;
    const blend = Math.min(1, accel * dt);
    this.velocity.x += (targetX - this.velocity.x) * blend;
    this.velocity.z += (targetZ - this.velocity.z) * blend;

    this.velocity.y -= PLAYER.gravity * dt;
    if (this.velocity.y < -46) this.velocity.y = -46;

    if (this.onGround) this.coyote = COYOTE_TIME;
    else this.coyote = Math.max(0, this.coyote - dt);

    if (keys.jump && this.coyote > 0) {
      this.velocity.y = PLAYER.jump;
      this.coyote = 0;
      this.onGround = false;
      keys.jump = false;
    }

    this.onGround = false;
    this.#sweep(this.velocity.x * dt, 0, 0);
    this.#sweep(0, 0, this.velocity.z * dt);
    this.#sweep(0, this.velocity.y * dt, 0, true);

    // The island is a finite place: anything below it is the void.
    if (this.position.y < -12) this.position.y = -12;

    const limit = WORLD.size - PLAYER.halfWidth;
    this.position.x = THREE.MathUtils.clamp(this.position.x, PLAYER.halfWidth, limit);
    this.position.z = THREE.MathUtils.clamp(this.position.z, PLAYER.halfWidth, limit);
  }

  #sweep(dx, dy, dz, vertical = false) {
    const distance = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
    const steps = Math.max(1, Math.ceil(distance / 0.12));
    const sx = dx / steps;
    const sy = dy / steps;
    const sz = dz / steps;
    for (let i = 0; i < steps; i++) {
      const next = this.position.clone();
      next.x += sx;
      next.y += sy;
      next.z += sz;
      if (this.#collides(next)) {
        if (vertical) {
          if (sy < 0) {
            this.onGround = true;
            this.velocity.y = 0;
            // Gently rise until the feet are clear of the block we just met.
            for (let lift = 0; lift < 1.2; lift += 0.04) {
              next.y = this.position.y + lift;
              if (!this.#collides(next)) {
                this.position.y = next.y;
                break;
              }
            }
          } else {
            this.velocity.y = 0;
          }
        } else if (sx !== 0) {
          this.velocity.x = 0;
        } else if (sz !== 0) {
          this.velocity.z = 0;
        }
        return;
      }
      this.position.copy(next);
    }
  }

  #collides(position) {
    const hw = PLAYER.halfWidth;
    const minX = Math.floor(position.x - hw + 0.001);
    const maxX = Math.floor(position.x + hw - 0.001);
    const minY = Math.floor(position.y + 0.001);
    const maxY = Math.floor(position.y + PLAYER.height - 0.001);
    const minZ = Math.floor(position.z - hw + 0.001);
    const maxZ = Math.floor(position.z + hw - 0.001);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (this.world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  eye(out = this.eyePosition) {
    return out.set(this.position.x, this.position.y + PLAYER.eye, this.position.z);
  }

  syncCamera(camera) {
    camera.position.set(this.position.x, this.position.y + PLAYER.eye, this.position.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = this.yaw;
    camera.rotation.x = this.pitch;
    camera.rotation.z = 0;
  }
}
