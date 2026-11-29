// The mine's block textures, painted pixel by pixel into one small atlas at boot. No image files,
// no network: every tile here is generated from the seed of a tiny local PRNG.

import * as THREE from 'three';
import { makeRandom } from './rng.js';

const TILE = 16;
const COLUMNS = 4;
const ROWS = 3;

const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
const rgb = (r, g, b) => `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`;

function paint(ctx, ox, oy, base, spread, seed) {
  const random = makeRandom(seed);
  const [r, g, b] = base;
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const n = (random() * 2 - 1) * spread;
      ctx.fillStyle = rgb(r + n, g + n, b + n * 0.8);
      ctx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

function dot(ctx, ox, oy, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y, 1, 1);
}

function mossTop(ctx, ox, oy) {
  paint(ctx, ox, oy, [82, 118, 68], 15, 11);
  const random = makeRandom(12);
  for (let i = 0; i < 34; i++) {
    const x = Math.floor(random() * TILE);
    const y = Math.floor(random() * TILE);
    dot(ctx, ox, oy, x, y, random() > 0.45 ? rgb(112, 152, 88) : rgb(58, 88, 50));
    if (random() > 0.72) dot(ctx, ox, oy, (x + 1) % TILE, y, rgb(132, 172, 96));
  }
}

function loam(ctx, ox, oy) {
  paint(ctx, ox, oy, [116, 84, 56], 13, 21);
  const random = makeRandom(22);
  for (let i = 0; i < 22; i++) {
    const x = Math.floor(random() * TILE);
    const y = Math.floor(random() * TILE);
    dot(ctx, ox, oy, x, y, random() > 0.4 ? rgb(88, 61, 40) : rgb(150, 114, 78));
  }
}

function mossSide(ctx, ox, oy) {
  loam(ctx, ox, oy);
  const random = makeRandom(31);
  for (let x = 0; x < TILE; x++) {
    const depth = 3 + Math.floor(random() * 4);
    for (let y = 0; y < depth; y++) {
      const n = (random() * 2 - 1) * 15;
      dot(ctx, ox, oy, x, y, rgb(84 + n, 124 + n, 66 + n * 0.5));
    }
    dot(ctx, ox, oy, x, depth, rgb(64, 96, 54));
  }
}

function slate(ctx, ox, oy) {
  paint(ctx, ox, oy, [94, 106, 118], 10, 41);
  const random = makeRandom(42);
  for (let y = 2; y < TILE; y += 4) {
    ctx.fillStyle = rgb(72, 82, 94);
    ctx.fillRect(ox, oy + y, TILE, 1);
    for (let i = 0; i < 5; i++) {
      dot(ctx, ox, oy, Math.floor(random() * TILE), y + 1 + Math.floor(random() * 2), rgb(126, 138, 148));
    }
  }
}

function chalk(ctx, ox, oy) {
  paint(ctx, ox, oy, [208, 201, 177], 11, 51);
  const random = makeRandom(52);
  for (let i = 0; i < 7; i++) {
    let x = Math.floor(random() * TILE);
    let y = Math.floor(random() * TILE);
    const steps = 2 + Math.floor(random() * 4);
    for (let s = 0; s < steps; s++) {
      dot(ctx, ox, oy, x, y, rgb(170, 162, 140));
      x = Math.min(TILE - 1, Math.max(0, x + (random() > 0.5 ? 1 : -1)));
      y = (y + 1) % TILE;
    }
  }
}

function amberwoodSide(ctx, ox, oy) {
  paint(ctx, ox, oy, [128, 90, 50], 8, 61);
  const random = makeRandom(62);
  for (let x = 0; x < TILE; x++) {
    const shade = Math.sin(x * 1.9) * 9 + (random() - 0.5) * 5;
    for (let y = 0; y < TILE; y++) {
      if (random() > 0.9) continue;
      dot(ctx, ox, oy, x, y, rgb(124 + shade, 86 + shade * 0.8, 46 + shade * 0.4));
    }
  }
  ctx.fillStyle = rgb(84, 57, 32);
  ctx.fillRect(ox + 5, oy + 3, 1, 4);
  ctx.fillRect(ox + 11, oy + 9, 1, 5);
}

function amberwoodTop(ctx, ox, oy) {
  const random = makeRandom(71);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      const ring = Math.sin(d * 2.1) * 8;
      const n = (random() * 2 - 1) * 5;
      const color = d > 6.4 ? rgb(92, 64, 38 + n) : rgb(176 + ring + n, 134 + ring + n, 80 + ring + n);
      dot(ctx, ox, oy, x, y, color);
    }
  }
}

function canopy(ctx, ox, oy) {
  paint(ctx, ox, oy, [58, 104, 58], 18, 81);
  const random = makeRandom(82);
  for (let i = 0; i < 14; i++) {
    const x = Math.floor(random() * (TILE - 1));
    const y = Math.floor(random() * (TILE - 1));
    dot(ctx, ox, oy, x, y, rgb(34, 68, 42));
    dot(ctx, ox, oy, x + 1, y, rgb(30, 60, 38));
    dot(ctx, ox, oy, x, y + 1, rgb(36, 72, 44));
  }
  for (let i = 0; i < 20; i++) {
    dot(ctx, ox, oy, Math.floor(random() * TILE), Math.floor(random() * TILE), rgb(96, 148, 78));
  }
}

function shale(ctx, ox, oy) {
  paint(ctx, ox, oy, [104, 112, 116], 6, 91);
  const random = makeRandom(92);
  for (let y = 0; y < TILE; y++) {
    const row = Math.floor(y / 4);
    const mortar = y % 4 === 3;
    for (let x = 0; x < TILE; x++) {
      const offset = row % 2 === 0 ? 0 : 4;
      const joint = (x + offset) % 8 === 7;
      if (mortar || joint) {
        dot(ctx, ox, oy, x, y, rgb(58, 64, 68));
      } else {
        const n = (random() * 2 - 1) * 11;
        dot(ctx, ox, oy, x, y, rgb(120 + n, 127 + n, 130 + n));
      }
    }
  }
}

function prism(ctx, ox, oy) {
  paint(ctx, ox, oy, [26, 46, 54], 5, 101);
  const shards = [
    [7, 1, 6], [12, 3, 4], [3, 5, 5], [8, 7, 4], [1, 10, 3], [12, 11, 3],
  ];
  for (const [sx, sy, size] of shards) {
    for (let y = 0; y < size; y++) {
      const width = Math.max(1, size - y);
      for (let x = 0; x < width; x++) {
        const edge = x === 0 || y === 0;
        dot(ctx, ox, oy, sx + x, sy + y, edge ? rgb(158, 255, 242) : rgb(70, 226, 208));
      }
    }
    dot(ctx, ox, oy, sx, sy, rgb(232, 255, 252));
  }
  const random = makeRandom(102);
  for (let i = 0; i < 10; i++) {
    dot(ctx, ox, oy, Math.floor(random() * TILE), Math.floor(random() * TILE), rgb(84, 186, 178));
  }
}

function wardenstone(ctx, ox, oy) {
  paint(ctx, ox, oy, [38, 34, 46], 7, 111);
  const random = makeRandom(112);
  for (let i = 0; i < 8; i++) {
    let x = Math.floor(random() * TILE);
    let y = Math.floor(random() * TILE);
    for (let s = 0; s < 4; s++) {
      dot(ctx, ox, oy, x, y, rgb(72 + random() * 22, 52, 84));
      x = (x + 1) % TILE;
      y = Math.min(TILE - 1, y + Math.round(random()));
    }
  }
}

/**
 * Build the atlas and return it with a few conveniences: `uv(tile)` for meshing and `icon(tile)`
 * for the hotbar, which crops a tile out as a data URL.
 */
export function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * TILE;
  canvas.height = ROWS * TILE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const painters = [mossTop, mossSide, loam, slate, chalk, amberwoodSide, amberwoodTop, canopy, shale, prism, wardenstone];
  painters.forEach((draw, index) => {
    draw(ctx, (index % COLUMNS) * TILE, Math.floor(index / COLUMNS) * TILE);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  // Clamp at the atlas border so mipmaps never sample past the last tile and bleed a neighbouring
  // block's colour onto a face.
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const inset = 0.35 / canvas.width;
  const iconCache = new Map();

  return {
    canvas,
    texture,
    uv(tile) {
      const col = tile % COLUMNS;
      const row = Math.floor(tile / COLUMNS);
      return [
        col / COLUMNS + inset,
        1 - (row + 1) / ROWS + inset,
        (col + 1) / COLUMNS - inset,
        1 - row / ROWS - inset,
      ];
    },
    icon(tile, scale = 4) {
      const key = `${tile}:${scale}`;
      if (iconCache.has(key)) return iconCache.get(key);
      const icon = document.createElement('canvas');
      icon.width = TILE * scale;
      icon.height = TILE * scale;
      const iconCtx = icon.getContext('2d');
      iconCtx.imageSmoothingEnabled = false;
      iconCtx.drawImage(canvas, (tile % COLUMNS) * TILE, Math.floor(tile / COLUMNS) * TILE, TILE, TILE, 0, 0, icon.width, icon.height);
      const url = icon.toDataURL();
      iconCache.set(key, url);
      return url;
    },
  };
}
