// Hand-in for make.fun's Make Minecraft bounty: copy the playable game and its screenshots into the
// output directory, then write the canonical dossier the scorer compares against. Node 22+ runs this
// file directly (type stripping), Node's standard library only.

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUTPUT = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? './out');
const COPIES = ['game', 'screenshots'] as const;

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
} as const;

function main(): void {
  const output = OUTPUT;
  mkdirSync(output, { recursive: true });

  for (const name of COPIES) {
    const from = join(ROOT, name);
    const to = join(output, name);
    if (!existsSync(from)) throw new Error(`main.ts: missing ${name}/ next to main.ts at ${ROOT}`);
    rmSync(to, { recursive: true, force: true });
    cpSync(from, to, { recursive: true });
  }

  const dossier = buildDossier(output, CAPS);
  const target = join(output, 'dossier.json');
  writeFileSync(target, dossier);

  console.log(`main.ts: copied ${COPIES.join(', ')} to ${output}`);
  console.log(`main.ts: wrote ${target} (${dossier.byteLength} bytes)`);
}

main();
