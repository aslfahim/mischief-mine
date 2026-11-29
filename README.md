# mischief-mine

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/aslfahim/mischief-mine/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/aslfahim/mischief-mine/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

**Mischief Mine** is a first-person voxel sandbox on a floating island, and the island has a temper.
Mine its rock, raise a shelter, follow the compass down to eight prism shards — but about one block in
three refuses to go quietly into your inventory. It bounces away, bursts into a swarm of mini-blocks,
or warps across the valley and plants itself again. Every escape feeds the mischief meter, and a full
meter ends the run. The twist turns ordinary digging into a gamble and makes shelter, not greed, the
smart build.

Built with Three.js (vendored) as plain static files: no build step, no network requests, all textures
and sounds generated in the browser.

## Run it

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

Open <http://localhost:8080> in desktop Chrome. Any static HTTP server rooted at `game/` works too;
`game/index.html` is the entry point. WebGL and a keyboard and mouse are required.

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` / arrows | walk |
| `Space` | jump |
| `Shift` | sprint |
| Mouse | look (click **Enter the mine** to lock the pointer) |
| Left mouse | mine the block under the crosshair |
| Right mouse | place the selected block against it |
| `1`–`6` / mouse wheel | choose a block in the hotbar |
| `Esc` | pause and release the pointer |
| `R` | restart with a freshly shaped mine |
| `M` | mute or unmute |

## The twist

Every block you mine is rolled: roughly a third of them fight back.

- **Bounce** — the block springs out of the hole and ricochets off the walls before it fades.
- **Burst** — it shatters into angry little cubes, with a flash and a low crunch.
- **Warp** — it blinks across the valley and sets itself down somewhere else on the surface.

A failed mine still breaks the block, costs you the drop, and adds **15% mischief**. Recovering a
prism shard calms the meter by 14%, so the loop is: dig carefully, bank the shards, and build with what
you keep. Score comes from shards, blocks mined, blocks placed and a quiet meter — building counts.
Wardenstone, the dark bedrock at the base of the island, cannot be broken. At 100% mischief the run
ends; eight shards wins it. Both screens restart with `R`.

## Screenshots

`screenshots/` holds four real renders of the game (the first is the cover): the title, the twist at
work beside a shelter, a tower built from mined blocks, and the loss screen. Each was staged with
`?shot=start|play|build|end&seed=N`, which builds the scene from the game's own code and sets
`window.__shotReady`; the exact scenes are recorded in `shots.json`.

## Handing it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with
make.fun's dossier library. `game/src/` is split by job: `settings.js` (tuning), `rng.js` (seeded noise),
`terrain.js` (voxel world, meshing, raycasts), `avatar.js` (movement), `atlas.js` (painted textures),
`mischief.js` (the twist's effects), `quest.js` (rules and score), `hud.js` (interface), `audio.js`
(synthesised sound), `shots.js` (screenshot staging) and `main.js` (boot and frame loop).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash rewards</sub>
