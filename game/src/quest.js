// The run's rules: collect the shards, keep the mischief meter under 100, build a score. The quest
// owns the win and loss transitions; main.js and the HUD only read them.

import { BUILD_SCORE, GOAL_SHARDS, MISCHIEF_GAIN, MISCHIEF_MAX, SHARD_CALM, SHARD_SCORE } from './settings.js';

export const MODE = Object.freeze({
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
  WON: 'won',
  LOST: 'lost',
});

export class Quest {
  constructor(goal = GOAL_SHARDS) {
    this.goal = goal;
    this.reset();
  }

  reset() {
    this.mode = MODE.TITLE;
    this.shards = 0;
    this.mischief = 0;
    this.blocksMined = 0;
    this.blocksPlaced = 0;
    this.time = 0;
    this.lastReward = null;
  }

  begin() {
    this.mode = MODE.PLAYING;
  }

  tick(dt) {
    if (this.mode === MODE.PLAYING) this.time += dt;
  }

  mine() {
    this.blocksMined += 1;
  }

  place() {
    this.blocksPlaced += 1;
  }

  /** One shard recovered: score up, a little calm restored. Returns true when the goal is met. */
  recoverShard() {
    this.shards += 1;
    this.mischief = Math.max(0, this.mischief - SHARD_CALM);
    if (this.shards >= this.goal) {
      this.mode = MODE.WON;
      return true;
    }
    return false;
  }

  /** One block escaped: the meter climbs, and a full meter ends the run. */
  addMischief() {
    this.mischief = Math.min(MISCHIEF_MAX, this.mischief + MISCHIEF_GAIN);
    if (this.mischief >= MISCHIEF_MAX) {
      this.mode = MODE.LOST;
      return true;
    }
    return false;
  }

  /** Shards, the blocks you broke, the blocks you placed and a quiet meter all count. */
  get score() {
    const calmBonus = Math.round((MISCHIEF_MAX - this.mischief) * 1.5);
    return this.shards * SHARD_SCORE + this.blocksMined * 3 + this.blocksPlaced * BUILD_SCORE + calmBonus;
  }

  get clock() {
    const total = Math.floor(this.time);
    const minutes = Math.floor(total / 60);
    const seconds = String(total % 60).padStart(2, '0');
    return `${minutes}:${seconds}`;
  }

  get finished() {
    return this.mode === MODE.WON || this.mode === MODE.LOST;
  }
}
