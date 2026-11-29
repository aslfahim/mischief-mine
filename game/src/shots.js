// Screenshot staging: ?shot=start|play|build|end&seed=N builds a scene from the real game and leaves
// it paused for a moment so a browser can capture it. Every capture is a real render of this code.

import { BLOCK, HOTBAR, PLAYER, STARTING_BLOCKS } from './settings.js';
import { MODE } from './quest.js';

function flatSpot(world, span = 9) {
  const edge = Math.floor(world.surface.length ** 0.5);
  const centre = Math.floor(edge / 2);
  const half = Math.floor(span / 2);
  for (let ring = 0; ring < 20; ring++) {
    for (let dz = -ring; dz <= ring; dz++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const cx = centre + dx * 3;
        const cz = centre + dz * 3;
        if (cx < half + 4 || cz < half + 4 || cx > edge - half - 5 || cz > edge - half - 5) continue;
        let min = Infinity;
        let max = -Infinity;
        let clear = true;
        for (let z = -half; z <= half && clear; z++) {
          for (let x = -half; x <= half; x++) {
            const h = world.surfaceY(cx + x, cz + z);
            min = Math.min(min, h);
            max = Math.max(max, h);
            if (max - min > 1) { clear = false; break; }
            for (let y = h + 1; y <= h + 6; y++) {
              if (world.get(cx + x, y, cz + z) !== BLOCK.AIR) { clear = false; break; }
            }
          }
        }
        if (clear && max - min <= 1) return { x: cx, z: cz, ground: max };
      }
    }
  }
  return { x: centre, z: centre, ground: world.surfaceY(centre, centre) };
}

/** Clear the camp's airspace so the staged camera, shelter and effects are never inside a tree. */
function clearCamp(world, cx, cz, ground) {
  for (let z = -4; z <= 14; z++) {
    for (let x = -10; x <= 10; x++) {
      for (let y = ground + 1; y <= ground + 13; y++) {
        if (world.get(cx + x, y, cz + z) !== BLOCK.AIR) world.set(cx + x, y, cz + z, BLOCK.AIR, false);
      }
    }
  }
}

function clearColumn(world, x, z) {
  const top = world.surfaceY(x, z);
  for (let y = top + 1; y < top + 7; y++) world.set(x, y, z, BLOCK.AIR, false);
}

/** A squat chalk-and-slate shelter facing +z, with a doorway and one glowing window. */
function buildShelter(world, cx, cz, ground, { height = 3, roof = BLOCK.CANOPY, wall = BLOCK.CHALK } = {}) {
  for (let z = -2; z <= 2; z++) {
    for (let x = -2; x <= 2; x++) {
      world.set(cx + x, ground, cz + z, BLOCK.SHALE, false);
      for (let y = 1; y <= height; y++) world.set(cx + x, ground + y, cz + z, BLOCK.AIR, false);
    }
  }

  for (let y = 1; y <= height; y++) {
    for (let x = -2; x <= 2; x++) {
      world.set(cx + x, ground + y, cz - 2, wall, false);
      const front = Math.abs(x) === 2 ? BLOCK.AMBERWOOD : wall;
      world.set(cx + x, ground + y, cz + 2, front, false);
    }
    for (let z = -1; z <= 1; z++) {
      world.set(cx - 2, ground + y, cz + z, wall, false);
      world.set(cx + 2, ground + y, cz + z, wall, false);
    }
  }

  // Doorway in the middle of the front, and a glowing shard set into the wall beside it.
  for (let y = 1; y <= 2; y++) world.set(cx, ground + y, cz + 2, BLOCK.AIR, false);
  world.set(cx + 2, ground + 2, cz + 2, BLOCK.PRISM, false);
  world.set(cx - 2, ground + 2, cz + 2, BLOCK.AIR, false);

  for (let z = -3; z <= 3; z++) {
    for (let x = -3; x <= 3; x++) {
      if (Math.abs(x) === 3 && Math.abs(z) === 3) continue;
      world.set(cx + x, ground + height + 1, cz + z, roof, false);
    }
  }
  world.set(cx, ground + height + 2, cz, BLOCK.CANOPY, false);
}

/** A thin lookout tower of shale and amberwood with a canopy roof. */
function buildTower(world, cx, cz, ground) {
  for (let y = 0; y <= 8; y++) {
    world.set(cx - 1, ground + y, cz - 1, y % 3 === 0 ? BLOCK.AMBERWOOD : BLOCK.SHALE, false);
    world.set(cx + 1, ground + y, cz - 1, y % 3 === 0 ? BLOCK.AMBERWOOD : BLOCK.SHALE, false);
    world.set(cx - 1, ground + y, cz + 1, y % 3 === 0 ? BLOCK.AMBERWOOD : BLOCK.SHALE, false);
    world.set(cx + 1, ground + y, cz + 1, y % 3 === 0 ? BLOCK.AMBERWOOD : BLOCK.SHALE, false);
  }
  for (let y = 0; y <= 2; y++) {
    for (let x = -1; x <= 1; x++) world.set(cx + x, ground + y, cz - 1, BLOCK.SHALE, false);
    world.set(cx - 1, ground + y, cz, BLOCK.SHALE, false);
  }
  for (let y = 0; y <= 1; y++) world.set(cx + 1, ground + 5 + y, cz - 1, BLOCK.PRISM, false);
  for (let z = -2; z <= 2; z++) {
    for (let x = -2; x <= 2; x++) {
      world.set(cx + x, ground + 9, cz + z, BLOCK.CANOPY, false);
    }
  }
  world.set(cx, ground + 10, cz, BLOCK.AMBERWOOD, false);
}

function stage() {
  return {
    mode: MODE.PLAYING,
    shards: 0,
    mischief: 0,
    blocksMined: 0,
    blocksPlaced: 0,
    time: 0,
  };
}

function applyQuest(quest, state) {
  quest.reset();
  quest.mode = state.mode;
  quest.shards = state.shards;
  quest.mischief = state.mischief;
  quest.blocksMined = state.blocksMined;
  quest.blocksPlaced = state.blocksPlaced ?? 0;
  quest.time = state.time;
}

function inventoryFrom(list) {
  const inventory = {};
  for (const [id, amount] of list) inventory[id] = amount;
  return inventory;
}

function faceCamera(ctx, yaw, pitch = -0.08) {
  ctx.avatar.yaw = yaw;
  ctx.avatar.pitch = pitch;
  ctx.applyCamera();
}

function faceTarget(ctx, target) {
  const eye = ctx.avatar.eyePos;
  const dx = target.x - eye.x;
  const dz = target.z - eye.z;
  const dy = target.y - eye.y;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  faceCamera(ctx, yaw, pitch);
}

function stand(ctx, x, y, z) {
  ctx.avatar.pos.set(x, y, z);
  ctx.avatar.vel.set(0, 0, 0);
  ctx.avatar.eyePos.set(x, y + PLAYER.eye, z);
}

/** Put the avatar's feet on open ground near a column, clearing headroom first. */
function standNear(ctx, x, z, ground) {
  for (let y = ground + 1; y < ground + 4; y++) {
    ctx.world.set(x, y, z, BLOCK.AIR, false);
  }
  stand(ctx, x + 0.5, ground + 1.02, z + 0.5);
}

export function stageShot(name, ctx) {
  const { world, quest, hud, mischief, avatar } = ctx;
  const spot = flatSpot(world);
  const ground = spot.ground;
  const baseX = spot.x;
  const baseZ = spot.z;
  clearCamp(world, baseX, baseZ, ground);

  ctx.inventory = inventoryFrom(STARTING_BLOCKS);
  ctx.hud.setGoal(quest.goal);
  ctx.hud.setInventory(ctx.inventory);
  ctx.hud.hideOverlay();
  ctx.hud.dim(false);
  hud.select(0);

  if (name === 'start') {
    applyQuest(quest, { ...stage(), mode: MODE.TITLE, time: 0 });
    for (let y = ground + 1; y < ground + 4; y++) world.set(baseX, y, baseZ + 9, BLOCK.AIR, false);
    stand(ctx, baseX + 0.5, ground + 1.02, baseZ + 9.5);
    faceCamera(ctx, Math.PI * 0.05, 0.02);
    hud.setOverlay('title');
    world.buildChunk(0, 0);
    ctx.syncAuras();
    ctx.refreshHud();
  } else if (name === 'play') {
    buildShelter(world, baseX, baseZ, ground);
    // A shallow dig in front of the camp reveals a pair of shards so the goal is visible.
    for (let z = -1; z <= 1; z++) {
      for (let x = -1; x <= 1; x++) {
        for (let y = ground - 2; y < ground; y++) world.set(baseX - 4 + x, y, baseZ + 6 + z, BLOCK.AIR, false);
      }
    }
    world.set(baseX - 4, ground - 2, baseZ + 6, BLOCK.PRISM, false);
    world.set(baseX - 5, ground - 2, baseZ + 7, BLOCK.PRISM, false);
    world.set(baseX - 3, ground - 1, baseZ + 5, BLOCK.PRISM, false);
    world.shards.push(
      { x: baseX - 4, y: ground - 2, z: baseZ + 6 },
      { x: baseX - 5, y: ground - 2, z: baseZ + 7 },
      { x: baseX - 3, y: ground - 1, z: baseZ + 5 },
    );
    const standZ = baseZ + 10;
    standNear(ctx, baseX, standZ, world.surfaceY(baseX, standZ));
    faceTarget(ctx, { x: baseX + 0.5, y: ground + 1.8, z: baseZ });
    applyQuest(quest, { ...stage(), shards: 3, mischief: 46, blocksMined: 17, time: 96 });
    ctx.inventory = inventoryFrom([
      [BLOCK.LOAM, 9], [BLOCK.SLATE, 5], [BLOCK.CHALK, 2], [BLOCK.AMBERWOOD, 3], [BLOCK.CANOPY, 1], [BLOCK.SHALE, 6],
    ]);
    mischief.force('burst', baseX + 1, ground + 1, baseZ + 4, BLOCK.SLATE, avatar.pos);
    mischief.force('bounce', baseX - 6, ground + 4, baseZ + 3, BLOCK.CHALK, avatar.pos);
    for (let i = 0; i < 6; i++) mischief.update(0.045);
    hud.toast('The Slate burst into angry little cubes!', 'burst');
  } else if (name === 'build') {
    buildTower(world, baseX, baseZ, ground);
    buildShelter(world, baseX + 5, baseZ + 1, ground, { height: 2, wall: BLOCK.SLATE });
    const standX = baseX - 4;
    const standZ = baseZ + 8;
    standNear(ctx, standX, standZ, world.surfaceY(standX, standZ));
    faceTarget(ctx, { x: baseX + 0.5, y: ground + 5, z: baseZ });
    applyQuest(quest, { ...stage(), shards: 6, mischief: 68, blocksMined: 31, blocksPlaced: 24, time: 188 });
    ctx.inventory = inventoryFrom([
      [BLOCK.LOAM, 4], [BLOCK.SLATE, 2], [BLOCK.CHALK, 0], [BLOCK.AMBERWOOD, 5], [BLOCK.CANOPY, 7], [BLOCK.SHALE, 9],
    ]);
    hud.toast('Shale brick placed \u2014 the mine lets you build in peace.', 'shard');
  } else if (name === 'end') {
    buildShelter(world, baseX, baseZ, ground);
    for (let i = 0; i < 7; i++) {
      world.set(baseX - 2 + (i % 3), ground + 1 + (i % 2), baseZ + 2, BLOCK.AIR, false);
      world.set(baseX + 2, ground + 1 + (i % 3), baseZ - 1 + (i % 2), BLOCK.AIR, false);
    }
    const standX = baseX + 1;
    const standZ = baseZ + 8;
    standNear(ctx, standX, standZ, world.surfaceY(standX, standZ));
    faceTarget(ctx, { x: baseX + 0.5, y: ground + 1.8, z: baseZ + 1 });
    applyQuest(quest, { ...stage(), mode: MODE.LOST, shards: 2, mischief: 100, blocksMined: 23, time: 214 });
    ctx.inventory = inventoryFrom([
      [BLOCK.LOAM, 1], [BLOCK.SLATE, 0], [BLOCK.CHALK, 0], [BLOCK.AMBERWOOD, 0], [BLOCK.CANOPY, 0], [BLOCK.SHALE, 1],
    ]);
    mischief.force('burst', baseX + 0.5, ground + 2, baseZ + 2.5, BLOCK.SLATE, avatar.pos);
    mischief.force('burst', baseX - 2.5, ground + 2.4, baseZ + 3, BLOCK.CHALK, avatar.pos);
    for (let i = 0; i < 5; i++) mischief.update(0.05);
    hud.toast('The mine\u2019s mischief is overflowing\u2026', 'burst');
    hud.setOverlay('lost', quest);
  } else {
    return false;
  }

  // Rebuild only the chunks the staging touched, then bring the auras and HUD up to date.
  for (let cz = 0; cz < world.surface.length ** 0.5; cz += 16) {
    for (let cx = 0; cx < world.surface.length ** 0.5; cx += 16) {
      world.buildChunk(Math.floor(cx / 16), Math.floor(cz / 16));
    }
  }
  ctx.applyCamera();
  ctx.refreshHud();
  hud.setInventory(ctx.inventory);

  if (name !== 'start' && name !== 'end') {
    hud.hideOverlay();
    hud.select(0);
  } else if (name === 'start') {
    hud.dim(true);
  }
  return true;
}
