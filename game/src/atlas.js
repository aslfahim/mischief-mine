// The mine's entire look, painted at boot into one small canvas: a tile atlas of grain, strata and
// crystal facets. No images are fetched; every pixel here is drawn from code and a seed. Terrain
// geometry samples this atlas by tile name and the resulting texture is shared by every chunk.

import * as THREE from 'three';
import { makeRandom } from './rng.js';

const TILE = 32;
const GRID = 8;
const SIZE = TILE * GRID;

const TILES = [
  'loamTop',
  'loamSide',
  'slateTop',
  'slateSide',
  'chalk',
  'bark',
  'barkTop',
  'canopy',
  'shale',
  'warden',
  'shard',
];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const tone = (rgb, delta) => [
  Math.round(clamp01((rgb[0] + delta) / 255) * 255),
  Math.round(clamp01((rgb[1] + delta) / 255) * 255),
  Math.round(clamp01((rgb[2] + delta) / 255) * 255),
];

function fillTile(ctx, col, row, paint) {
  const ox = col * TILE;
  const oy = row * TILE;
  const random = makeRandom(col * 977 + row * 131 + 17);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const c = paint(x, y, random);
      ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      ctx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

function pebbles(ctx, ox, oy, random, count, colors) {
  for (let i = 0; i < count; i++) {
    const x = ox + Math.floor(random() * (TILE - 3));
    const y = oy + Math.floor(random() * (TILE - 2));
    ctx.fillStyle = colors[Math.floor(random() * colors.length)];
    ctx.fillRect(x, y, 2 + Math.floor(random() * 2), 1 + Math.floor(random() * 2));
  }
}

function drawTile(ctx, name, col, row) {
  const ox = col * TILE;
  const oy = row * TILE;
  const random = makeRandom(col * 613 + row * 271 + 101);
  switch (name) {
    case 'loamTop': {
      fillTile(ctx, col, row, (x, y, r) => {
        const speck = r() < 0.16 ? -26 : r() < 0.1 ? 20 : 0;
        return tone([106, 137, 68], (r() - 0.5) * 26 + speck);
      });
      pebbles(ctx, ox, oy, random, 12, ['#7d9c55', '#5d7a3e', '#93ad65']);
      break;
    }
    case 'loamSide': {
      const r0 = makeRandom(col * 71 + row * 17 + 5);
      fillTile(ctx, col, row, (x, y, r) => {
        if (y < 5) return tone([104, 136, 66], (r() - 0.5) * 22);
        if (y < 7) return tone([84, 104, 54], (r() - 0.5) * 18);
        return tone([103, 82, 55], (r() - 0.5) * 24 + (y > 22 ? -8 : 0));
      });
      pebbles(ctx, ox, oy + 8, r0, 16, ['#7a6242', '#8b7150', '#5c4a33', '#6d5739']);
      break;
    }
    case 'slateTop': {
      fillTile(ctx, col, row, (x, y, r) => tone([104, 118, 127], (r() - 0.5) * 22));
      ctx.strokeStyle = 'rgba(58,68,76,.7)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const y = oy + 4 + i * 7;
        ctx.beginPath();
        ctx.moveTo(ox, y);
        ctx.lineTo(ox + TILE, y + (random() < 0.5 ? -2 : 2));
        ctx.stroke();
      }
      break;
    }
    case 'slateSide': {
      fillTile(ctx, col, row, (x, y, r) => {
        const band = Math.sin(y * 0.55 + x * 0.12) * 8;
        return tone([92, 106, 116], (r() - 0.5) * 20 + band);
      });
      ctx.fillStyle = 'rgba(45,55,64,.55)';
      for (let i = 0; i < 5; i++) {
        const y = oy + Math.floor(random() * TILE);
        ctx.fillRect(ox, y, TILE, 1);
      }
      break;
    }
    case 'chalk': {
      fillTile(ctx, col, row, (x, y, r) => {
        const crack = Math.abs(Math.sin(x * 0.6 + y * 0.35)) > 0.985 ? -42 : 0;
        return tone([213, 208, 188], (r() - 0.5) * 18 + crack);
      });
      break;
    }
    case 'bark': {
      fillTile(ctx, col, row, (x, y, r) => {
        const stripe = Math.sin(x * 0.9) * 12 + Math.sin(y * 0.2) * 4;
        return tone([146, 96, 46], (r() - 0.5) * 16 + stripe);
      });
      ctx.fillStyle = 'rgba(70,42,18,.6)';
      for (let i = 0; i < 4; i++) {
        const x = ox + 3 + i * 8 + Math.floor(random() * 2);
        ctx.fillRect(x, oy + Math.floor(random() * 8), 1, TILE - Math.floor(random() * 10));
      }
      break;
    }
    case 'barkTop': {
      fillTile(ctx, col, row, (x, y, r) => {
        const d = Math.hypot(x - 16, y - 16);
        const ring = Math.sin(d * 1.35) * 13;
        return tone([172, 126, 68], (r() - 0.5) * 12 + ring);
      });
      ctx.strokeStyle = 'rgba(96,58,24,.7)';
      ctx.beginPath();
      ctx.arc(ox + 16, oy + 16, 7, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'canopy': {
      fillTile(ctx, col, row, (x, y, r) => {
        const blotch = Math.sin(x * 0.8 + y * 0.5) * 10 + Math.sin(y * 1.3) * 8;
        const dark = r() < 0.12 ? -34 : 0;
        return tone([66, 114, 62], (r() - 0.5) * 24 + blotch + dark);
      });
      break;
    }
    case 'shale': {
      fillTile(ctx, col, row, (x, y, r) => {
        const layer = y % 8 < 2 ? -16 : Math.sin(y * 0.7) * 7;
        return tone([61, 75, 84], (r() - 0.5) * 16 + layer);
      });
      ctx.fillStyle = 'rgba(30,39,46,.6)';
      for (let i = 0; i < 3; i++) ctx.fillRect(ox, oy + 3 + i * 11, TILE, 2);
      break;
    }
    case 'warden': {
      fillTile(ctx, col, row, (x, y, r) => {
        const vein = Math.abs(Math.sin((x + y) * 0.31) * Math.cos(x * 0.17)) > 0.93;
        return vein ? tone([52, 96, 104], (r() - 0.5) * 16) : tone([42, 48, 62], (r() - 0.5) * 12);
      });
      ctx.strokeStyle = 'rgba(84,232,214,.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ox + 3, oy + 29);
      ctx.lineTo(ox + 12, oy + 17);
      ctx.lineTo(ox + 9, oy + 7);
      ctx.lineTo(ox + 21, oy + 2);
      ctx.stroke();
      break;
    }
    case 'shard': {
      fillTile(ctx, col, row, (x, y, r) => {
        const facet = ((x + y) % 11 < 4) ? 26 : 0;
        const glow = Math.abs(x - y) < 2 ? 34 : 0;
        return tone([84, 214, 198], (r() - 0.5) * 20 + facet + glow);
      });
      ctx.fillStyle = 'rgba(232,255,251,.85)';
      ctx.beginPath();
      ctx.moveTo(ox + 16, oy + 4);
      ctx.lineTo(ox + 25, oy + 17);
      ctx.lineTo(ox + 16, oy + 28);
      ctx.lineTo(ox + 8, oy + 17);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(56,186,168,.9)';
      ctx.beginPath();
      ctx.moveTo(ox + 16, oy + 9);
      ctx.lineTo(ox + 21, oy + 17);
      ctx.lineTo(ox + 16, oy + 23);
      ctx.lineTo(ox + 11, oy + 17);
      ctx.closePath();
      ctx.fill();
      break;
    }
    default:
      fillTile(ctx, col, row, (x, y, r) => tone([120, 120, 120], (r() - 0.5) * 12));
  }
}

/**
 * Build the shared terrain atlas. Returns the texture plus `uv(name)`, which hands geometry the
 * normalised rectangle of one 32px tile with a hair of inset so mip bleed never shows a seam.
 */
export function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  const slots = new Map();

  TILES.forEach((name, index) => {
    const col = index % GRID;
    const row = Math.floor(index / GRID);
    slots.set(name, { col, row });
    drawTile(ctx, name, col, row);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  const pad = 0.35 / SIZE;

  function uv(name) {
    const slot = slots.get(name) ?? slots.get('chalk');
    const u0 = (slot.col * TILE) / SIZE + pad;
    const u1 = ((slot.col + 1) * TILE) / SIZE - pad;
    const v1 = 1 - (slot.row * TILE) / SIZE - pad;
    const v0 = 1 - ((slot.row + 1) * TILE) / SIZE + pad;
    return [u0, v0, u1, v1];
  }

  return { texture, uv, canvas, tiles: TILES.slice() };
}
