// Tuning for Mischief Mine: world size, block palette, goal and the twist's numbers.

/** The mine is a voxel island of this many blocks; chunks are meshed separately. */
export const WORLD = { size: 96, height: 56, chunk: 16 };

/** How many prism shards a run asks for. */
export const GOAL_SHARDS = 8;
/** How many shard blocks the terrain hides (more than the goal, so a run can recover). */
export const SHARD_BLOCKS = 40;

/** The chance that a mined block refuses to be collected. */
export const MISCHIEF_CHANCE = 0.34;
/** Mischief added by one escape. */
export const MISCHIEF_GAIN = 15;
/** At or above this the HUD warns: the meter is close to ending the run. */
export const MISCHIEF_WARN = 75;
/** Mischief calmed by recovering one shard. */
export const SHARD_CALM = 14;
/** At 100 the run ends. */
export const MISCHIEF_MAX = 100;

export const REACH = 5.6;
export const MINE_COOLDOWN = 0.22;
export const PLAYER = { halfWidth: 0.3, height: 1.78, eye: 1.6, walk: 5.1, sprint: 7.4, jump: 8.6, gravity: 26 };
export const LOOK_SENSITIVITY = 0.0021;
/** Seconds after walking off a ledge in which a jump still counts. */
export const COYOTE_TIME = 0.12;

/** Score weights: shards are the goal, but a run that builds is worth a little more. */
export const SHARD_SCORE = 120;
export const BUILD_SCORE = 2;

/** Block ids. 0 is air; 9 is the unbreakable floor. */
export const BLOCK = Object.freeze({
  AIR: 0,
  MOSS: 1,
  LOAM: 2,
  SLATE: 3,
  CHALK: 4,
  AMBERWOOD: 5,
  CANOPY: 6,
  SHALE: 7,
  PRISM: 8,
  WARDENSTONE: 9,
});

/**
 * Each block: its name, the atlas tiles for its top, side and bottom faces, whether it can be
 * collected into the hotbar, and whether it glows. Names are the mine's own, not another game's.
 */
export const BLOCKS = [
  { id: 0, name: 'Air', tiles: null, collectable: false },
  { id: 1, name: 'Moss', tiles: { top: 0, side: 1, bottom: 2 }, collectable: true },
  { id: 2, name: 'Loam', tiles: { top: 2, side: 2, bottom: 2 }, collectable: true },
  { id: 3, name: 'Slate', tiles: { top: 3, side: 3, bottom: 3 }, collectable: true },
  { id: 4, name: 'Chalk', tiles: { top: 4, side: 4, bottom: 4 }, collectable: true },
  { id: 5, name: 'Amberwood', tiles: { top: 6, side: 5, bottom: 6 }, collectable: true },
  { id: 6, name: 'Canopy', tiles: { top: 7, side: 7, bottom: 7 }, collectable: true },
  { id: 7, name: 'Shale brick', tiles: { top: 8, side: 8, bottom: 8 }, collectable: true },
  { id: 8, name: 'Prism shard', tiles: { top: 9, side: 9, bottom: 9 }, collectable: false, glow: true },
  { id: 9, name: 'Wardenstone', tiles: { top: 10, side: 10, bottom: 10 }, collectable: false },
];

/** What the hotbar offers, in order (keys 1 to 6). */
export const HOTBAR = [BLOCK.LOAM, BLOCK.SLATE, BLOCK.CHALK, BLOCK.AMBERWOOD, BLOCK.CANOPY, BLOCK.SHALE];

/** Blocks a fresh run starts with, so the first shelter can go up before any mining. */
export const STARTING_BLOCKS = [
  [BLOCK.LOAM, 12],
  [BLOCK.SLATE, 8],
  [BLOCK.CHALK, 3],
  [BLOCK.AMBERWOOD, 0],
  [BLOCK.CANOPY, 0],
  [BLOCK.SHALE, 4],
];

/** Palette shared by particles and the interface. */
export const HUES = {
  shard: 0x6ff5e2,
  shardDeep: 0x1fb9ae,
  ember: 0xff8a5c,
  gold: 0xf2c56b,
  dust: 0xcfc2a4,
};
