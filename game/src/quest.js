// The rules of the run: how many shards are banked, how angry the mine is, what the score is, and
// which screen should be showing. Nothing here draws anything; the HUD reads this and the frame loop
// asks it whether the run has ended.

import {
  BUILD_SCORE,
  GOAL_SHARDS,
  MINE_SCORE,
  MISCHIEF_GAIN,
  MISCHIEF_MAX,
  SHARD_CALM,
  SHARD_SCORE,
} from './settings.js';

export const MODE = Object.freeze({
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
  WON: 'won',
  LOST: 'lost',
});

export class Quest {
  constructor() {
    this.reset();
  }

  reset() {
    this.mode = MODE.TITLE;
    this.shards = 0;
    this.mined = 0;
    this.placed = 0;
    this.cleanMines = 0;
    this.failedMines = 0;
    this.mischief = 0;
    this.elapsed = 0;
    this.ending = '';
  }

  begin() {
    this.reset();
    this.mode = MODE.PLAYING;
    return this;
  }

  tick(dt) {
    if (this.mode === MODE.PLAYING) this.elapsed += dt;
  }

  get score() {
    const calmBonus = Math.max(0, MISCHIEF_MAX - this.mischief);
    return Math.round(
      this.shards * SHARD_SCORE +
        this.mined * MINE_SCORE +
        this.placed * BUILD_SCORE +
        calmBonus,
    );
  }

  get shardGoal() {
    return GOAL_SHARDS;
  }

  get goal() {
    return GOAL_SHARDS;
  }

  get mischiefPercent() {
    return Math.round(this.mischief);
  }

  get danger() {
    return this.mischief >= 75;
  }

  /** A clean break: the block goes into the bag and the meter doesn't move. */
  mineClean() {
    this.mined++;
    this.cleanMines++;
    return this.#settle();
  }

  /** A block that fought back still breaks, but the drop is lost and the meter climbs. */
  mineRevolted() {
    this.mined++;
    this.failedMines++;
    this.mischief = Math.min(MISCHIEF_MAX, this.mischief + MISCHIEF_GAIN);
    return this.#settle();
  }

  place() {
    this.placed++;
    return this.#settle();
  }

  addShard() {
    this.shards = Math.min(GOAL_SHARDS, this.shards + 1);
    this.mischief = Math.max(0, this.mischief - SHARD_CALM);
    return this.#settle();
  }

  addMischief(amount) {
    this.mischief = Math.min(MISCHIEF_MAX, Math.max(0, this.mischief + amount));
    return this.#settle();
  }

  fellIntoVoid() {
    if (this.mode !== MODE.PLAYING) return this.mode;
    this.mode = MODE.LOST;
    this.ending = 'You stepped off the island and the mine let go.';
    return this.mode;
  }

  pause() {
    if (this.mode === MODE.PLAYING) this.mode = MODE.PAUSED;
  }

  resume() {
    if (this.mode === MODE.PAUSED) this.mode = MODE.PLAYING;
  }

  #settle() {
    if (this.mode !== MODE.PLAYING) return this.mode;
    if (this.shards >= GOAL_SHARDS) {
      this.mode = MODE.WON;
      this.ending = 'Eight shards banked. The mine settles, grumbling.';
    } else if (this.mischief >= MISCHIEF_MAX) {
      this.mode = MODE.LOST;
      this.ending = 'The mischief boiled over and the tunnels closed for good.';
    }
    return this.mode;
  }
}
