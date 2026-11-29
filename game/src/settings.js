// Every number that decides how Mischief Mine feels lives here, in one place: world size, the
// player's body, the shard goal, the odds that a block fights back, and the block palette itself.
// Nothing in this file touches the DOM or Three.js, so it is safe to import from anywhere.

export const WORLD = { size: 96, height: 56, chunk: 16 };

// The mine wants eight shards back; each lies inside a solid block, so you have to dig for them.
export const GOAL_SHARDS = 8;
export const SHARD_BLOCKS = 40;

// Roughly one block in three has opinions about being mined.
export const MISCHIEF_CHANCE = 0.34;
export const MISCHIEF_GAIN = 15;
export const MISCHIEF_WARN = 75;
export const SHARD_CALM = 14;
export const MISCHIEF_MAX = 100;

// Reach, rhythm, body.
export const REACH = 5.6;
export const MINE_COOLDOWN = 0.22;
export const PLAYER = {
  halfWidth: 0.3,
  height: 1.78,
  eye: 1.6,
  walk: 5.1,
  sprint: 7.4,
  jump: 8.6,
  gravity: 26,
};
export const LOOK_SENSITIVITY = 0.0021;
export const COYOTE_TIME = 0.12;

// Scoring: shards dominate, building still counts, a calm meter pays a small dividend.
export const SHARD_SCORE = 120;
export const BUILD_SCORE = 2;
export const MINE_SCORE = 4;

export const BLOCK = Object.freeze({
  AIR: 0,
  LOAM: 1,
  SLATE: 2,
  CHALK: 3,
  AMBERWOOD: 4,
  CANOPY: 5,
  SHALE: 6,
  WARDEN: 7,
  SHARD: 8,
});

// Indexed by block id so callers can read BLOCKS[id] directly. `tex` names atlas tiles;
// `color` is the hotbar swatch and the colour of that block's debris.
export const BLOCKS = [
  {
    id: BLOCK.AIR,
    name: 'Air',
    glyph: '·',
    color: '#1b222b',
    placeable: false,
    tex: { top: 'loamTop', side: 'loamSide', bottom: 'loamSide' },
  },
  {
    id: BLOCK.LOAM,
    name: 'Loam',
    glyph: '▚',
    color: '#7c9b52',
    placeable: true,
    tex: { top: 'loamTop', side: 'loamSide', bottom: 'loamSide' },
  },
  {
    id: BLOCK.SLATE,
    name: 'Slate',
    glyph: '▨',
    color: '#67757f',
    placeable: true,
    tex: { top: 'slateTop', side: 'slateSide', bottom: 'slateSide' },
  },
  {
    id: BLOCK.CHALK,
    name: 'Chalk',
    glyph: '▧',
    color: '#d9d4bf',
    placeable: true,
    tex: { top: 'chalk', side: 'chalk', bottom: 'chalk' },
  },
  {
    id: BLOCK.AMBERWOOD,
    name: 'Amberwood',
    glyph: '▮',
    color: '#a9722f',
    placeable: true,
    tex: { top: 'barkTop', side: 'bark', bottom: 'barkTop' },
  },
  {
    id: BLOCK.CANOPY,
    name: 'Canopy',
    glyph: '❦',
    color: '#4f8a4e',
    placeable: true,
    tex: { top: 'canopy', side: 'canopy', bottom: 'canopy' },
  },
  {
    id: BLOCK.SHALE,
    name: 'Shale',
    glyph: '▩',
    color: '#3f4b53',
    placeable: true,
    tex: { top: 'shale', side: 'shale', bottom: 'shale' },
  },
  {
    id: BLOCK.WARDEN,
    name: 'Wardenstone',
    glyph: '✦',
    color: '#272c3a',
    placeable: false,
    tex: { top: 'warden', side: 'warden', bottom: 'warden' },
  },
  {
    id: BLOCK.SHARD,
    name: 'Prism shard',
    glyph: '◆',
    color: '#5be8d6',
    placeable: false,
    tex: { top: 'shard', side: 'shard', bottom: 'shard' },
  },
];

export const HOTBAR = [BLOCK.LOAM, BLOCK.SLATE, BLOCK.CHALK, BLOCK.AMBERWOOD, BLOCK.CANOPY, BLOCK.SHALE];

// [blockId, how many] — enough to build a first shelter without mining a single thing.
export const STARTING_BLOCKS = [
  [BLOCK.LOAM, 14],
  [BLOCK.SLATE, 10],
  [BLOCK.CHALK, 8],
  [BLOCK.AMBERWOOD, 6],
  [BLOCK.CANOPY, 6],
  [BLOCK.SHALE, 4],
];

// Effects use these as raw hex so Three can take them straight.
export const HUES = {
  [BLOCK.LOAM]: 0x8bab5c,
  [BLOCK.SLATE]: 0x75838d,
  [BLOCK.CHALK]: 0xe4dfca,
  [BLOCK.AMBERWOOD]: 0xb87f38,
  [BLOCK.CANOPY]: 0x5da05a,
  [BLOCK.SHALE]: 0x4b5860,
  [BLOCK.WARDEN]: 0x323a4c,
  [BLOCK.SHARD]: 0x5be8d6,
};

export const SKY = {
  top: '#122435',
  bottom: '#436479',
  fog: 0x223444,
  star: 0xbfe9ff,
};

export function blockInfo(id) {
  return BLOCKS[id] ?? BLOCKS[0];
}
