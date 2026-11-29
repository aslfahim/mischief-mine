// Screenshot staging. `?shot=start|play|build|end&seed=N` builds one of four readable scenes from the
// game's own pieces (a shelter beside a fresh commotion, a tower of carried blocks, a finished run,
// the title over the island) and leaves the camera pointed at it. main.js sets window.__shotReady
// once the scene has rendered a couple of frames.

import { BLOCK, HOTBAR, PLAYER } from './settings.js';
import { MODE } from './quest.js';

function carve(world, x, y, z) {
  const id = world.get(x, y, z);
  if (id === BLOCK.SHARD || id === BLOCK.WARDEN || id === BLOCK.AIR) return false;
  return world.set(x, y, z, BLOCK.AIR);
}

function put(world, x, y, z, id) {
  if (!world.inside(x, y, z)) return false;
  if (world.get(x, y, z) !== BLOCK.AIR) return false;
  world.set(x, y, z, id);
  return true;
}

function aimAt(avatar, eyeY, tx, ty, tz) {
  const dx = tx - avatar.position.x;
  const dz = tz - avatar.position.z;
  const dy = ty - (avatar.position.y + eyeY);
  avatar.yaw = Math.atan2(-dx, -dz);
  avatar.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}

function shelter(world, x, z) {
  const ground = world.topSolidY(x, z);
  if (ground < 1) return { x, y: 10, z, placed: 0 };
  const base = ground + 1;
  let placed = 0;

  // Hollow the inside first, then wall it in with a doorway facing the camera.
  for (let ix = 1; ix <= 3; ix++) {
    for (let iz = 1; iz <= 3; iz++) {
      for (let iy = 0; iy < 3; iy++) carve(world, x + ix, base + iy, z + iz);
    }
  }
  for (let ix = 0; ix <= 4; ix++) {
    for (let iz = 0; iz <= 4; iz++) {
      const edge = ix === 0 || ix === 4 || iz === 0 || iz === 4;
      if (!edge) continue;
      if (iz === 4 && ix === 2) continue; // doorway
      for (let iy = 0; iy < 3; iy++) {
        if (put(world, x + ix, base + iy, z + iz, iy === 2 ? BLOCK.AMBERWOOD : BLOCK.LOAM)) placed++;
      }
    }
  }
  for (let ix = 0; ix <= 4; ix++) {
    for (let iz = 0; iz <= 4; iz++) {
      if (put(world, x + ix, base + 3, z + iz, BLOCK.CANOPY)) placed++;
    }
  }
  return { x: x + 2, y: base + 1, z: z + 2, placed };
}

function tower(world, x, z, height) {
  const base = world.topSolidY(x, z) + 1;
  if (base < 1) return { x, y: 10, z, placed: 0, top: 10 };
  let placed = 0;
  for (let h = 0; h < height; h++) {
    const radius = Math.max(0, 2 - Math.floor(h / 3));
    for (let ox = -radius; ox <= radius; ox++) {
      for (let oz = -radius; oz <= radius; oz++) {
        if (Math.abs(ox) === radius && Math.abs(oz) === radius && radius > 0) continue;
        const id = h % 4 === 3 ? BLOCK.CHALK : h % 5 === 0 ? BLOCK.AMBERWOOD : BLOCK.SLATE;
        if (put(world, x + ox, base + h, z + oz, id)) placed++;
      }
    }
  }
  // A little landing at the top so it reads as built, not natural.
  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      if (put(world, x + ox, base + height, z + oz, BLOCK.CANOPY)) placed++;
    }
  }
  return { x, y: base, z, placed, top: base + height };
}

export function stageShot(name, ctx) {
  if (!name) return false;
  const { world, avatar, quest, hud, mischief, camera } = ctx;
  if (!world || !avatar || !quest) return false;

  const midpoint = Math.floor(world.size / 2);
  const spawn = world.spawnPoint();
  const sx = Math.floor(spawn.x);
  const sz = Math.floor(spawn.z);
  const surface = world.topSolidY(sx, sz) + 1;

  if (name === 'start') {
    quest.reset();
    avatar.position.set(midpoint - 58, surface + 32, midpoint + 64);
    aimAt(avatar, PLAYER.eye, midpoint - 2, surface - 8, midpoint);
    hud.show(MODE.TITLE, { loading: false });
    hud.setReady();
    hud.setShards(0, quest.shardGoal);
    hud.setMischief(0);
    hud.setScore(0);
  } else if (name === 'play') {
    quest.begin();
    const house = shelter(world, sx + 3, sz - 7);
    quest.placed += house.placed;

    // A fresh hole beside the shelter with the twist still in the air.
    for (let ox = 0; ox < 5; ox++) {
      for (let oz = 0; oz < 4; oz++) {
        for (let oy = 0; oy < 3; oy++) carve(world, sx + 8 + ox, surface - oy, sz + 2 + oz);
      }
    }
    mischief.play('bounce', BLOCK.SLATE, sx + 9, surface + 1, sz + 3);
    mischief.play('burst', BLOCK.LOAM, sx + 11, surface, sz + 4);
    mischief.play('warp', BLOCK.CHALK, sx + 10, surface - 1, sz + 5);

    quest.mined = 27;
    quest.shards = 3;
    quest.addMischief(52);
    avatar.position.set(house.x - 8.5, surface + 2.4, house.z + 10.5);
    aimAt(avatar, PLAYER.eye, house.x + 1, house.y + 0.8, house.z);
    hud.hide();
    hud.setShards(quest.shards, quest.shardGoal);
    hud.setMischief(quest.mischief);
    hud.setScore(quest.score);
    hud.setInventory({ [BLOCK.LOAM]: 9, [BLOCK.SLATE]: 6, [BLOCK.CHALK]: 4, [BLOCK.AMBERWOOD]: 2, [BLOCK.CANOPY]: 3, [BLOCK.SHALE]: 1 });
    hud.setSelected(HOTBAR[1]);
    hud.setCompass(38, 14);
    hud.toast('Warp! It planted itself across the valley.', 'bad');
  } else if (name === 'build') {
    quest.begin();
    const built = tower(world, sx + 6, sz - 9, 7);
    quest.placed += built.placed;
    quest.mined = 38;
    quest.shards = 4;
    quest.addMischief(22);
    avatar.position.set(built.x - 8.5, Math.max(built.y, world.topSolidY(built.x - 8, built.z) + 1), built.z + 8.5);
    aimAt(avatar, PLAYER.eye, built.x, built.y + 4, built.z);
    hud.hide();
    hud.setShards(quest.shards, quest.shardGoal);
    hud.setMischief(quest.mischief);
    hud.setScore(quest.score);
    hud.setInventory({ [BLOCK.LOAM]: 5, [BLOCK.SLATE]: 2, [BLOCK.CHALK]: 3, [BLOCK.AMBERWOOD]: 1, [BLOCK.CANOPY]: 2, [BLOCK.SHALE]: 0 });
    hud.setSelected(HOTBAR[2]);
    hud.setCompass(12, 8);
    hud.toast('Every block you place counts toward the score.', 'good');
  } else if (name === 'end') {
    quest.begin();
    quest.mined = 58;
    quest.placed = 24;
    quest.shards = 5;
    quest.elapsed = 263;
    quest.addMischief(100);
    quest.ending = 'The mischief boiled over and the tunnels closed for good.';
    avatar.position.set(midpoint - 18, surface + 12, midpoint + 22);
    aimAt(avatar, PLAYER.eye, midpoint, surface, midpoint);
    hud.show(MODE.LOST, quest);
    hud.setShards(quest.shards, quest.shardGoal);
    hud.setMischief(100);
    hud.setScore(quest.score);
  } else {
    return false;
  }

  world.rebuildDirty(9999);
  avatar.syncCamera(camera);
  return true;
}
