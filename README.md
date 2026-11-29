[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/aslfahim/mischief-mine/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/aslfahim/mischief-mine/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

# Mischief Mine

A first-person voxel sandbox on a floating island that has opinions. Eight prism shards are buried
in the rock. Dig them out, build what you need to get around, and try to leave before the island's
temper boils over: about one block in three fights back when you break it.

Built in a single Freebuff session for make.fun's **Make Minecraft (with a twist!)** bounty.

## The twist

The genre assumes the world sits still while you take it apart. Here it doesn't. Every block you
mine has roughly a one-in-three chance of being mischievous, and each kind reacts differently:

| Block reaction | What happens |
| --- | --- |
| **Bounce** | The block leaps out of the hole, bounces down the slope and plants itself somewhere new. |
| **Burst** | It shatters into a swarm of little cubes, costing you the drop and shoving the mischief meter up. |
| **Warp** | It blinks out of your tunnel and reappears across the valley, already placed. |

A clean break drops the block into your bag and costs nothing. A mischievous one still removes the
block, but you lose the drop and the **mischief meter** rises. Fill the meter and the tunnels close
for good — that is the fail state. Bank a shard and the meter calms down a little, so the run is a
push-pull between greed and nerve.

## How to play

- Mine prism shards (bright cyan blocks, and the HUD has a compass to the nearest one) until you
  bank **8**. That wins the run.
- Watch the **mischief meter**. It also acts as your hearts: hits at the top end the run.
- Build freely. Every block you place counts toward the score, and a shelter keeps you from falling
  off the island.
- Fall off the island and the run ends too.

### Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Walk |
| `Space` | Jump |
| `Shift` | Sprint |
| Mouse | Look (click the view to capture the pointer) |
| Left mouse | Mine the highlighted block |
| Right mouse | Place the selected block |
| `1`–`6` | Choose a hotbar block |
| `Esc` | Release the pointer / pause |
| `R` | Restart on a fresh island |
| `M` | Mute or unmute |

Wardenstone — the dark rock at the island's roots — cannot be mined, so there is no digging out
through the bottom.

## How it is built

Static files only: no build step, no framework, no network requests. `game/index.html` is the whole
page, `game/styles.css` the whole look, and `game/src/` is a set of plain ES modules behind an
import map:

- `main.js` — renderer, sky, first-person loop, the voxel ray, mining and placing, run flow, and
  the `?shot=` screenshot staging.
- `terrain.js` — seeded floating-island generation (noise silhouette, strata, caves, trees, buried
  shards), the flat voxel store with its get/set/lookup calls, and chunk meshing with baked
  corner occlusion.
- `avatar.js` — the player body: gravity, coyote-time jumps and swept voxel collision.
- `mischief.js` — the twist's three reactions, as animated block pieces that edit the world back.
- `quest.js` — the rules: shards, score, mischief and win/loss state.
- `hud.js` — the goal pips, meter, hotbar, compass, toasts and the overlay screens.
- `atlas.js` / `rng.js` / `settings.js` / `audio.js` / `shots.js` — the procedurally painted block
  atlas, seeded noise, every tuning number, synthesized sound effects, and the staged scenes.

Three.js is vendored as a minified module under `game/vendor/three/`, so the game runs offline.
Blocks, textures, palette, sounds and world are all original to this entry.

## Running it

Serve the repository and open the game in a desktop browser:

```sh
node serve.ts          # http://localhost:8080
```

Add `?shot=start|play|build|end&seed=N` to stage one of the screenshot scenes; the page sets
`window.__shotReady` once it has rendered.

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` to the output directory and writes `out/dossier.json` with
`vendor/makefun-game.ts`.

## Screenshots

`screenshots/` holds four real renders: the title, the twist at work in a freshly dug hole, a built
tower, and the loss screen. `shots.json` records the scene each was taken from.

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash rewards</sub>
