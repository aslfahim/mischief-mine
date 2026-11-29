// Hand-in script for Mischief Mine (Node 22, standard library only).
//
// `node main.ts` assembles what make.fun scores: the static game, its screenshots and a
// dossier.json the scorer can rebuild byte for byte. The output directory comes from
// MAKEFUN_OUTPUT_DIR and defaults to ./out; it is created if absent, and both handed-in
// directories are replaced wholesale so a stale file from an earlier run never sneaks in.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

/** The directories copied into the entry, relative to the repository root. */
const HANDED_IN = ['game', 'screenshots'] as const;

/** Caps from the bounty's gate.json: text_max_bytes, screenshots and the game tree's limits. */
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
} as const;

function outputDir(): string {
  const configured = process.env.MAKEFUN_OUTPUT_DIR?.trim();
  return resolve(configured && configured.length > 0 ? configured : 'out');
}

function main(): void {
  const root = import.meta.dirname;
  const out = outputDir();
  mkdirSync(out, { recursive: true });

  for (const name of HANDED_IN) {
    const destination = resolve(out, name);
    rmSync(destination, { recursive: true, force: true });
    cpSync(resolve(root, name), destination, { recursive: true });
  }

  const dossier = buildDossier(out, CAPS);
  writeFileSync(resolve(out, 'dossier.json'), dossier);
  console.log(`wrote ${resolve(out, 'dossier.json')} (${dossier.byteLength} bytes)`);
}

main();
